// Runs one request through the user's installed Claude Code CLI and streams the
// answer text back as it is generated.
//
// Token/latency choices (measured, see AGENTS.md):
//   --system-prompt     replaces Claude Code's large default prompt with ours
//   --tools ""          no tools at all: smaller prompt, and page content can't make it act
//   --strict-mcp-config, --setting-sources "", --disable-slash-commands
//                       don't load the user's MCP servers, CLAUDE.md files, or skills
//   --no-session-persistence  nothing is written to the user's session history
//   --include-partial-messages  text arrives token by token (first step after ~1.5 s)
// It runs in an empty working directory so no project files leak into context.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TIERS = {
  fast: { model: 'haiku', effort: 'low' },
  smart: { model: 'sonnet', effort: 'low' },
  // Measured on "how the internet works": clearer lessons than Haiku, ~40x the cost.
  best: { model: 'opus', effort: 'low' },
};

// Apps launched from a desktop icon often don't have the shell's PATH, so look
// in the usual install locations too.
function findClaude() {
  if (process.env.CLAUDE_BIN && fs.existsSync(process.env.CLAUDE_BIN)) return process.env.CLAUDE_BIN;
  const home = os.homedir();
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter),
    path.join(home, '.local', 'bin'),
    path.join(home, '.claude', 'local'),
    path.join(home, '.npm-global', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
  ];
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  for (const d of dirs) {
    for (const n of names) {
      const p = path.join(d, n);
      try { if (fs.statSync(p).isFile()) return p; } catch {}
    }
  }
  return null;
}

/**
 * @returns {{ cancel: () => void, done: Promise<{ ok: boolean, error?: string, usage?: object, costUsd?: number, model?: string }> }}
 */
function runClaude({ system, user, tier = 'fast', cwd, onText }) {
  const bin = findClaude();
  if (!bin) {
    return { cancel() {}, done: Promise.resolve({ ok: false, error: 'Claude Code is not installed (claude command not found).' }) };
  }
  const { model, effort } = TIERS[tier] || TIERS.fast;
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--system-prompt', system,
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--model', model,
    '--effort', effort,
  ];
  fs.mkdirSync(cwd, { recursive: true });
  const child = spawn(bin, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
  child.stdin.end(user);

  let buf = '';
  let stderr = '';
  let result = null;
  let modelUsed = null;
  let gotText = false;

  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.type === 'stream_event') {
        const ev = msg.event;
        if (ev?.type === 'message_start') modelUsed = ev.message?.model || modelUsed;
        if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
          gotText = true;
          onText(ev.delta.text);
        }
      } else if (msg.type === 'assistant' && !gotText) {
        // Fallback if partial messages are unavailable: take the full text.
        for (const c of msg.message?.content || []) if (c.type === 'text' && c.text) onText(c.text);
        gotText = true;
      } else if (msg.type === 'result' || ('total_cost_usd' in msg && 'usage' in msg)) {
        result = msg;
      }
    }
  });
  child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });

  const done = new Promise((resolve) => {
    child.on('error', (err) => resolve({ ok: false, error: err.message }));
    child.on('close', (code, signal) => {
      if (signal) return resolve({ ok: false, error: 'cancelled', cancelled: true });
      const isErr = code !== 0 || result?.is_error;
      resolve({
        ok: !isErr,
        error: isErr ? (result?.result || stderr.trim().split('\n').pop() || `claude exited with code ${code}`) : undefined,
        usage: result?.usage,
        costUsd: result?.total_cost_usd,
        model: modelUsed,
      });
    });
  });

  return { cancel: () => child.kill('SIGTERM'), done };
}

module.exports = { runClaude, findClaude, TIERS };
