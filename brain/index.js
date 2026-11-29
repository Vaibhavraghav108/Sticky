// The "brain": input → context → (cache or Claude) → script lines streamed to
// the overlay. One request at a time; a new request cancels the old one.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildContext, approxTokens } = require('./context');
const { runClaude, startClaude } = require('./claude');
const { SYSTEM_PROMPT, PROMPT_VERSION, buildUserMessage } = require('./prompt');

const CACHE_MAX_FILES = 400;
// A pre-started Claude process waits at most this long for a question, then it is
// stopped (it has sent nothing to the API yet, so it cost nothing but memory).
const WARM_MAX_MS = 60000;

class Brain {
  /**
   * @param {string} dataDir  per-user app data folder (cache, logs, settings)
   * @param {(event: object) => void} emit  sends events to the overlay
   */
  constructor(dataDir, emit) {
    this.dataDir = dataDir;
    this.emit = emit;
    this.cacheDir = path.join(dataDir, 'cache');
    // Claude runs in an empty, private temp dir: no project files, and no username in
    // the path (the old <userData>/claude-workdir path contained it; an actor was once
    // named after the username). mkdtemp makes it 0700 with a random name.
    try { this.workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-')); } catch { this.workDir = path.join(dataDir, 'claude-workdir'); }
    this.warm = null; // a pre-started Claude process (see prewarm)
    this.usageLog = path.join(dataDir, 'usage.jsonl');
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.current = null;
    this.reqId = 0;
  }

  // Start Claude before the question is known (the ask box just opened), so the CLI's
  // ~1 s start-up overlaps the user's typing. Sends nothing to the API until used.
  prewarm(tier = 'fast') {
    const w = this.warm;
    if (w && w.alive() && w.tier === tier && Date.now() - w.at < WARM_MAX_MS - 10000) return;
    this.dropWarm();
    const proc = startClaude({ system: SYSTEM_PROMPT, tier, cwd: this.workDir });
    if (!proc) return;
    proc.timer = setTimeout(() => { if (this.warm === proc) this.dropWarm(); }, WARM_MAX_MS);
    this.warm = proc;
  }

  takeWarm(tier) {
    const w = this.warm;
    this.warm = null;
    if (w) clearTimeout(w.timer);
    if (w && w.alive() && w.tier === tier) return w;
    w?.kill();
    return null;
  }

  dropWarm() {
    if (!this.warm) return;
    clearTimeout(this.warm.timer);
    this.warm.kill();
    this.warm = null;
  }

  // On quit: stop Claude and remove our temp dir (only the one we made: checked).
  dispose() {
    this.cancel();
    this.dropWarm();
    const dir = this.workDir;
    if (path.dirname(dir) === os.tmpdir() && /^sticky-[A-Za-z0-9]+$/.test(path.basename(dir))) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  }

  cancel() {
    if (this.current) {
      this.current.cancelled = true;
      this.current.run?.cancel();
      this.current.warm?.kill();
      this.current = null;
    }
  }

  // depth: 'simple' (short, for a 10-year-old) or 'deep' (every part, inside out).
  async explain(input, { tier = 'fast', depth = 'simple' } = {}) {
    this.cancel();
    const req = { id: ++this.reqId, cancelled: false };
    this.current = req;
    const t0 = Date.now();
    this.emit({ type: 'start', id: req.id });
    // Start Claude now (or take the one started when the ask box opened), so its start-up
    // overlaps reading the page/PDF. Killed again on a cache hit or an error.
    req.warm = this.takeWarm(tier) || startClaude({ system: SYSTEM_PROMPT, tier, cwd: this.workDir });
    const dropReqWarm = () => { req.warm?.kill(); req.warm = null; };

    let ctx;
    try {
      ctx = await buildContext(input);
    } catch (err) {
      dropReqWarm();
      if (req.cancelled) return;
      const nothing = err.message === 'nothing to explain';
      this.emit({ type: nothing ? 'empty' : 'error', id: req.id, message: nothing ? '' : err.message });
      this.current = null;
      return;
    }
    if (req.cancelled) return dropReqWarm();

    ctx.depth = depth === 'deep' ? 'deep' : 'simple';
    const user = buildUserMessage(ctx);
    const key = crypto.createHash('sha256').update(`${PROMPT_VERSION}\n${tier}\n${user}`).digest('hex').slice(0, 32);
    const cacheFile = path.join(this.cacheDir, `${key}.json`);
    const log = { at: new Date().toISOString(), kind: ctx.kind, tier, depth: ctx.depth, contentTokensApprox: approxTokens(ctx.text) };

    // 1) Cache hit: instant and free.
    if (fs.existsSync(cacheFile)) {
      try {
        const { lines } = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        fs.utimesSync(cacheFile, new Date(), new Date());
        for (const line of lines) this.emit({ type: 'line', id: req.id, line });
        this.emit({ type: 'end', id: req.id, cached: true });
        dropReqWarm();
        this.logUsage({ ...log, cached: true, ms: Date.now() - t0 });
        this.current = null;
        return;
      } catch {}
    }

    // 2) Ask Claude and forward each complete line the moment it arrives.
    let pending = '';
    const lines = [];
    let firstLineMs = null;
    const flush = (final) => {
      let nl;
      while ((nl = pending.indexOf('\n')) >= 0 || (final && pending.trim())) {
        const line = (nl >= 0 ? pending.slice(0, nl) : pending).trim();
        pending = nl >= 0 ? pending.slice(nl + 1) : '';
        if (!line || line.startsWith('```')) continue;
        if (firstLineMs === null) firstLineMs = Date.now() - t0;
        lines.push(line);
        if (!req.cancelled) this.emit({ type: 'line', id: req.id, line });
      }
    };
    // How long Claude had been starting when the question was ready (≥ ~1000 = fully warm).
    const warmAgeMs = req.warm?.alive() ? Date.now() - req.warm.at : 0;
    req.run = runClaude({
      system: SYSTEM_PROMPT,
      user,
      tier,
      cwd: this.workDir,
      warm: req.warm,
      onText: (t) => { pending += t; flush(false); },
    });
    req.warm = null;
    const res = await req.run.done;
    if (req.cancelled) return;
    flush(true);

    if (!res.ok) {
      this.emit({ type: 'error', id: req.id, message: friendlyError(res.error) });
    } else {
      this.emit({ type: 'end', id: req.id, cached: false });
      if (lines.length >= 3) this.saveCache(cacheFile, lines);
    }
    this.logUsage({
      ...log,
      cached: false,
      ok: res.ok,
      error: res.ok ? undefined : res.error,
      model: res.model,
      warmAgeMs,
      lines: lines.length,
      firstLineMs,
      ms: Date.now() - t0,
      usage: res.usage && {
        input: res.usage.input_tokens,
        cacheWrite: res.usage.cache_creation_input_tokens,
        cacheRead: res.usage.cache_read_input_tokens,
        output: res.usage.output_tokens,
      },
      costUsd: res.costUsd,
    });
    if (this.current === req) this.current = null;
  }

  saveCache(file, lines) {
    try {
      fs.writeFileSync(file, JSON.stringify({ v: PROMPT_VERSION, lines }));
      const files = fs.readdirSync(this.cacheDir).map((f) => path.join(this.cacheDir, f));
      if (files.length > CACHE_MAX_FILES) {
        files
          .map((f) => ({ f, t: fs.statSync(f).mtimeMs }))
          .sort((a, b) => a.t - b.t)
          .slice(0, files.length - CACHE_MAX_FILES)
          .forEach(({ f }) => fs.rmSync(f, { force: true }));
      }
    } catch {}
  }

  clearCache() {
    for (const f of fs.readdirSync(this.cacheDir)) fs.rmSync(path.join(this.cacheDir, f), { force: true });
  }

  logUsage(entry) {
    console.log('[brain]', JSON.stringify(entry));
    try { fs.appendFileSync(this.usageLog, JSON.stringify(entry) + '\n'); } catch {}
  }
}

function friendlyError(err = '') {
  if (/not installed|not found|ENOENT/i.test(err)) return 'I need Claude Code installed to think. Install it, then tap me again.';
  if (/log ?in|auth|credential|401/i.test(err)) return 'Please log in to Claude Code first (run: claude).';
  if (/rate|limit|429|overloaded/i.test(err)) return 'Claude is busy or out of usage right now. Try again soon.';
  if (/HTTP|open the link|fetch|ENOTFOUND|abort/i.test(err)) return "I couldn't open that link.";
  return err.length < 140 ? err : 'Something went wrong while thinking.';
}

module.exports = { Brain };
