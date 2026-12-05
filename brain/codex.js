// Runs through the user's installed Codex CLI (ChatGPT login). App Server streams
// the answer. Older or incompatible installations fall back to isolated codex exec.

const { spawn } = require('child_process');
const { randomUUID } = require('crypto');
const fs = require('fs');
const path = require('path');
const { findBin } = require('./providers');
const { startServer, streamTurn } = require('./codex-server');
// The Claude Code cache line (prompt.js CACHE_BOUNDARY) means nothing to Codex: it is taken out.
const { stripBoundary } = require('./prompt');

const ANSWER_ONLY = 'Do not run commands or read files. Answer only in the requested lesson format.';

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

function runExec(bin, { system, user, tier, cwd, onText }, files) {
  const child = spawn(bin, buildArgs(tier, files), { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
  child.stdin.on('error', () => {});
  child.stdin.end(`${stripBoundary(system)}\n\n---\nDo not run commands or read files. Answer only in the format above.\n\n${user}\n`);

  let buf = '', stderr = '', error = null, usage = null;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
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
    child.on('error', (err) => resolve({ ok: false, error: err.message }));
    child.on('close', (code, signal) => {
      if (signal) return resolve({ ok: false, error: 'cancelled', cancelled: true });
      const bad = code !== 0 || error;
      resolve({
        ok: !bad,
        error: bad ? (error || stderr.trim().split('\n').pop() || `codex exited with code ${code}`) : undefined,
        usage: usage && { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens, cache_read_input_tokens: usage.cached_input_tokens },
      });
    });
  });
  return { cancel: () => child.kill('SIGTERM'), done };
}

function startCodex({ system, tier = 'fast', cwd }) {
  const bin = findBin('codex');
  if (!bin) return null;
  fs.mkdirSync(cwd, { recursive: true });
  const server = startServer(bin, cwd);
  return { bin, server, system, tier, at: Date.now(), alive: server.alive, kill: server.kill };
}

function runCodex({ system, user, tier = 'fast', cwd, onText, warm, images }) {
  const useWarm = !!(warm?.server && warm.alive() && warm.system === system && warm.tier === tier);
  if (!useWarm) warm?.kill();
  const proc = useWarm ? warm : startCodex({ system, tier, cwd });
  if (!proc) return { cancel() {}, done: Promise.resolve({ ok: false, error: 'Codex is not installed (codex command not found).' }) };
  const { bin, server } = proc;
  const files = [];
  let fallback;
  let cancelled = false;
  const done = (async () => {
    try {
      for (const img of images || []) {
        const file = path.join(cwd, `img-${randomUUID()}.${img.mediaType === 'image/png' ? 'png' : 'jpg'}`);
        try { fs.writeFileSync(file, Buffer.from(img.data, 'base64')); files.push(file); } catch (e) { console.warn('[codex] image not attached:', e?.message || e); }
      }
      const mcpServers = await server.ready;
      let threadId;
      if (!cancelled && mcpServers) {
        try {
          const result = await server.call('thread/start', {
            cwd, ephemeral: true, sandbox: 'read-only', approvalPolicy: 'never',
            baseInstructions: stripBoundary(system), developerInstructions: ANSWER_ONLY,
            config: { mcp_servers: mcpServers },
          });
          if (result.thread?.ephemeral && result.approvalPolicy === 'never' &&
              result.sandbox?.type === 'readOnly' && result.sandbox.networkAccess === false &&
              result.instructionSources?.length === 0) threadId = result.thread.id;
        } catch {
          // Try the older command only before submitting a turn.
        }
      }
      if (cancelled) return { ok: false, error: 'cancelled', cancelled: true, model: 'codex' };
      if (threadId) {
        const input = [...files.map((file) => ({ type: 'localImage', path: file })), { type: 'text', text: user }];
        const effort = (TIERS[tier] || TIERS.fast).effort;
        const result = await streamTurn(server, threadId, input, effort, onText);
        return { ...result, model: 'codex', warm: useWarm, transport: 'app-server' };
      }
      server.kill();
      fallback = runExec(bin, { system, user, tier, cwd, onText }, files);
      return { ...await fallback.done, model: 'codex', warm: false, transport: 'exec' };
    } catch (err) {
      return { ok: false, error: cancelled ? 'cancelled' : err.message, cancelled, model: 'codex' };
    } finally {
      server.kill();
      for (const file of files) try { fs.unlinkSync(file); } catch { /* already gone */ }
    }
  })();
  return { cancel: () => { cancelled = true; server.kill(); fallback?.cancel(); }, done };
}

module.exports = { runCodex, startCodex, buildArgs, TIERS };
