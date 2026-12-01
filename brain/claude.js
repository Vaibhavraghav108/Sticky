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
//   --input-format stream-json  the question is written as one JSON line. This lets a
//                       process be started EARLY (pre-warm, see startClaude) and wait for
//                       the question: with plain text input the CLI gives up after 3 s of
//                       empty stdin. Measured (session 7): the CLI needs ~1.0 s to start;
//                       a warm process answers ~0.9 s sooner.
// It runs in an empty, private temp directory (no username in the path, no project
// files) so nothing about the user's machine leaks into context.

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

function buildArgs(system, tier) {
  const { model, effort } = TIERS[tier] || TIERS.fast;
  return [
    '-p',
    '--input-format', 'stream-json',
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
}

/**
 * Starts a Claude process that waits for its question (nothing is sent to the API
 * until ask() writes it, so an unused warm process costs no tokens).
 * @returns {{ tier, system, at, alive: () => boolean, kill: () => void, child } | null}
 */
function startClaude({ system, tier = 'fast', cwd }) {
  const bin = findClaude();
  if (!bin) return null;
  fs.mkdirSync(cwd, { recursive: true });
  const child = spawn(bin, buildArgs(system, tier), { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
  const proc = { child, tier, system, at: Date.now(), exited: false, early: [] };
  // Keep anything printed before the question is attached (normally nothing).
  child.stdout.on('data', (c) => { if (proc.early) proc.early.push(c); });
  child.stdin.on('error', () => {}); // killed before the question was written
  child.on('exit', () => { proc.exited = true; });
  child.on('error', () => { proc.exited = true; });
  proc.alive = () => !proc.exited && child.exitCode === null && !child.killed;
  proc.kill = () => { if (proc.alive()) child.kill('SIGTERM'); };
  return proc;
}

/**
 * @param warm  a process from startClaude() (same system + tier), or nothing to start one now
 * @returns {{ cancel: () => void, done: Promise<{ ok: boolean, error?: string, usage?: object, costUsd?: number, model?: string, warm?: boolean }> }}
 */
function runClaude({ system, user, tier = 'fast', cwd, onText, warm, images }) {
  const useWarm = warm && warm.alive() && warm.tier === tier && warm.system === system;
  if (warm && !useWarm) warm.kill();
  const proc = useWarm ? warm : startClaude({ system, tier, cwd });
  if (!proc) {
    return { cancel() {}, done: Promise.resolve({ ok: false, error: 'Claude Code is not installed (claude command not found).' }) };
  }
  const { child } = proc;
  // images: [{ mediaType, data (base64) }] go before the text (page screenshot mode).
  const content = images?.length
    ? [...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType || 'image/jpeg', data: i.data } })), { type: 'text', text: user }]
    : user;
  child.stdin.end(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n');

  let buf = '';
  let stderr = '';
  let result = null;
  let modelUsed = null;
  let gotText = false;

  const onData = (chunk) => {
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
  };
  const early = proc.early || [];
  proc.early = null;
  for (const c of early) onData(c);
  child.stdout.on('data', onData);
  child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });

  const done = new Promise((resolve) => {
    const finish = (code, signal) => {
      if (signal) return resolve({ ok: false, error: 'cancelled', cancelled: true });
      const isErr = code !== 0 || result?.is_error;
      resolve({
        ok: !isErr,
        error: isErr ? (result?.result || stderr.trim().split('\n').pop() || `claude exited with code ${code}`) : undefined,
        usage: result?.usage,
        costUsd: result?.total_cost_usd,
        model: modelUsed,
        warm: !!useWarm,
      });
    };
    child.on('error', (err) => resolve({ ok: false, error: err.message }));
    // A warm process that died while waiting (rare): report it like any failed run.
    if (child.exitCode !== null || child.signalCode) finish(child.exitCode, child.signalCode);
    else child.on('close', finish);
  });

  return { cancel: () => child.kill('SIGTERM'), done };
}

module.exports = { runClaude, startClaude, findClaude, TIERS };
