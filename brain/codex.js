// Runs one request through the user's installed Codex CLI (ChatGPT login). Same contract
// as runClaude (brain/claude.js): { cancel, done }, with onText(chunk) for the answer.
//
// Differences from the Claude path, all of them CLI limits:
//   - Codex has no "replace the system prompt" flag, so our system prompt is put in front of
//     the question inside one prompt (sent on stdin).
//   - `codex exec --json` prints a finished message, not token deltas: the lesson starts
//     when the answer is complete (slower first step than Claude's streaming).
//   - There is no pre-warm (startCodex returns null).
//   - It cannot turn tools off, so it runs read-only in an empty private temp dir with the
//     user's config and exec rules ignored.
// Quality tiers map to reasoning effort (the model stays the account's default, because
// model names a ChatGPT login accepts differ per account).

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findBin } = require('./providers');

const TIERS = {
  fast: { effort: 'low' },
  smart: { effort: 'medium' },
  best: { effort: 'high' },
};

function buildArgs(tier, imageFiles) {
  const { effort } = TIERS[tier] || TIERS.fast;
  return [
    'exec', '--json', '--skip-git-repo-check', '--ephemeral',
    '--ignore-user-config', '--ignore-rules',
    '-s', 'read-only',
    '-c', `model_reasoning_effort="${effort}"`,
    ...imageFiles.flatMap((f) => ['-i', f]),
    '-', // prompt on stdin
  ];
}

// Pure: turns one JSONL event into { text?, error?, usage?, done? } (tested without Codex).
function parseEvent(ev) {
  if (!ev || typeof ev !== 'object') return {};
  if (ev.type === 'item.completed' && ev.item?.type === 'agent_message' && typeof ev.item.text === 'string') return { text: ev.item.text };
  if (ev.type === 'turn.completed') return { done: true, usage: ev.usage };
  if (ev.type === 'turn.failed') return { error: ev.error?.message || 'Codex failed' };
  return {};
}

function runCodex({ system, user, tier = 'fast', cwd, onText, images }) {
  const bin = findBin('codex');
  if (!bin) return { cancel() {}, done: Promise.resolve({ ok: false, error: 'Codex is not installed (codex command not found).' }) };
  fs.mkdirSync(cwd, { recursive: true });
  const files = [];
  for (const [i, img] of (images || []).entries()) {
    const f = path.join(cwd, `img-${Date.now()}-${i}.${img.mediaType === 'image/png' ? 'png' : 'jpg'}`);
    try { fs.writeFileSync(f, Buffer.from(img.data, 'base64')); files.push(f); } catch {}
  }
  const child = spawn(bin, buildArgs(tier, files), { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
  child.stdin.on('error', () => {});
  child.stdin.end(`${system}\n\n---\nDo not run commands or read files. Answer only in the format above.\n\n${user}\n`);

  let buf = '', stderr = '', error = null, usage = null;
  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let ev; try { ev = JSON.parse(line); } catch { continue; }
      const r = parseEvent(ev);
      if (r.text) onText(r.text);
      if (r.error) error = r.error;
      if (r.usage) usage = r.usage;
    }
  });
  child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });

  const done = new Promise((resolve) => {
    const cleanup = () => { for (const f of files) try { fs.unlinkSync(f); } catch {} };
    child.on('error', (err) => { cleanup(); resolve({ ok: false, error: err.message }); });
    child.on('close', (code, signal) => {
      cleanup();
      if (signal) return resolve({ ok: false, error: 'cancelled', cancelled: true });
      const bad = code !== 0 || error;
      resolve({
        ok: !bad,
        error: bad ? (error || stderr.trim().split('\n').pop() || `codex exited with code ${code}`) : undefined,
        usage: usage && { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens, cache_read_input_tokens: usage.cached_input_tokens },
        model: 'codex',
        warm: false,
      });
    });
  });
  return { cancel: () => child.kill('SIGTERM'), done };
}

const startCodex = () => null; // no pre-warm for Codex

module.exports = { runCodex, startCodex, parseEvent, buildArgs, TIERS };
