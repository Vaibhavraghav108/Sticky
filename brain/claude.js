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

const { spawn, execFile } = require('child_process');
const fs = require('fs');
const { findBin } = require('./providers');
const { stripBoundary } = require('./prompt');

const TIERS = {
  fast: { model: 'haiku', effort: 'low' },
  smart: { model: 'sonnet', effort: 'low' },
  // Measured on "how the internet works": clearer lessons than Haiku, ~40x the cost.
  best: { model: 'opus', effort: 'low' },
};

// Apps launched from a desktop icon often don't have the shell's PATH: brain/providers.js
// also looks in the usual install locations.
const findClaude = () => findBin('claude');

// The cache line in system prompts (prompt.js CACHE_BOUNDARY) needs Claude Code 2.1.275 or later:
// an older CLI would pass it to the model as text. It is taken out until `claude --version` (run
// once, in the background, when this file loads at app start: ~15 ms) shows a CLI that understands
// it. Asked on the first request instead, that request always went out without the line, and a
// first question after the app started never shared the core with other variants (2026-12-06).
let boundaryOk = false;
let versionAsked = false;
function askVersion(bin) {
  if (versionAsked) return;
  versionAsked = true;
  execFile(bin, ['--version'], { timeout: 8000, env: process.env, windowsHide: true }, (err, out) => {
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(out || ''));
    if (!m) return;
    const v = m.slice(1).map(Number);
    boundaryOk = v[0] > 2 || (v[0] === 2 && (v[1] > 1 || (v[1] === 1 && v[2] >= 275)));
  });
}

setImmediate(() => { const bin = findClaude(); if (bin) askVersion(bin); });

// Prompt cache lifetime. Unset, Claude Code uses 1 hour on a subscription and bills each cache
// write at 2x the input price (5 minutes: 1.25x). Opus lessons came 5-60 minutes apart in the
// usage log, so the 1-hour write rarely paid off: 9 of 12 were cold; a 5-minute lifetime costs
// about 18% less there. Callers pass '5m' for calls that are rarely repeated within the hour
// (drawn pictures, photo checks). Not the 3D modeller: 13 of 15 of its calls read the cache,
// 5 of them more than 5 minutes after the last. Needs Claude Code 2.1.242+; older ones ignore it.
const ttlFor = (tier, cacheTtl) => (cacheTtl === '5m' || cacheTtl === '1h' ? cacheTtl : tier === 'best' ? '5m' : null);

function buildArgs(system, tier) {
  const { model, effort: tierEffort } = TIERS[tier] || TIERS.fast;
  // Test switch: STICKY_EFFORT=low|medium|high overrides the tier's effort (bench comparisons only).
  const effort = /^(low|medium|high)$/.test(process.env.STICKY_EFFORT || '') ? process.env.STICKY_EFFORT : tierEffort;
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
function startClaude({ system, tier = 'fast', cwd, cacheTtl }) {
  const bin = findClaude();
  if (!bin) return null;
  askVersion(bin);
  fs.mkdirSync(cwd, { recursive: true });
  const ttl = ttlFor(tier, cacheTtl);
  const env = ttl ? { ...process.env, CLAUDE_CODE_PROMPT_CACHE_TTL: ttl } : process.env;
  const child = spawn(bin, buildArgs(boundaryOk ? system : stripBoundary(system), tier), { cwd, stdio: ['pipe', 'pipe', 'pipe'], env });
  const proc = { child, tier, system, ttl, at: Date.now(), exited: false, early: [] };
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
function runClaude({ system, user, tier = 'fast', cwd, onText, warm, images, cacheTtl }) {
  const useWarm = warm && warm.alive() && warm.tier === tier && warm.system === system && warm.ttl === ttlFor(tier, cacheTtl);
  if (warm && !useWarm) warm.kill();
  const proc = useWarm ? warm : startClaude({ system, tier, cwd, cacheTtl });
  if (!proc) {
    return { cancel() {}, done: Promise.resolve({ ok: false, error: 'Claude Code is not installed (claude command not found).' }) };
  }
  const { child } = proc;
  // images: [{ mediaType, data (base64) }] go before the text (page screenshot mode).
  const content = images?.length
    ? [...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType || 'image/jpeg', data: i.data } })), { type: 'text', text: user }]
    : user;
  child.stdin.end(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n');
  // When the API's first event arrived, from the question being written (I-164): the wait before
  // Claude writes anything is mostly this, and it is the service's, not the prompt's.
  const askedAt = Date.now();
  let apiStartMs = null;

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
        if (ev?.type === 'message_start') {
          modelUsed = ev.message?.model || modelUsed;
          if (apiStartMs === null) apiStartMs = Date.now() - askedAt;
        }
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
        apiStartMs,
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

module.exports = { runClaude, startClaude, TIERS };
