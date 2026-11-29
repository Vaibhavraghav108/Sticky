// Page mode brain (§3.8o): a question about the web page the user is reading arrives
// from the browser extension (brain/pagebridge.js); script lines stream back to it.
// Same pipeline as Brain (cache → one lean `claude -p` call → line by line), with the
// page-mode prompt and the page's numbered text blocks. Kept separate from Brain so a
// page lesson and a desktop lesson never cancel each other.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { runClaude } = require('./claude');
const { PAGE_SYSTEM_PROMPT, PAGE_PROMPT_VERSION, buildPageMessage } = require('./pageprompt');

class PageBrain {
  // workDir: () => the desktop Brain's private temp dir (§3.8n; it's made a moment after
  // start-up), so the CLI never runs in a path that contains the username.
  constructor(dataDir, { workDir } = {}) {
    this.cacheDir = path.join(dataDir, 'cache');
    this.getWorkDir = typeof workDir === 'function' ? workDir : () => workDir;
    this.fallbackDir = path.join(dataDir, 'claude-workdir');
    this.usageLog = path.join(dataDir, 'usage.jsonl');
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.current = null;
    this.reqId = 0;
  }

  cancel() {
    if (this.current) {
      this.current.cancelled = true;
      this.current.run?.cancel();
      this.current = null;
    }
  }

  async explain(msg, { tier = 'fast', depth = 'simple' } = {}, emit) {
    this.cancel();
    const req = { id: ++this.reqId, cancelled: false };
    this.current = req;
    const t0 = Date.now();
    emit({ type: 'start', id: req.id });
    const { user, contentTokens } = buildPageMessage(msg, depth);
    const key = crypto.createHash('sha256').update(`${PAGE_PROMPT_VERSION}\n${tier}\n${user}`).digest('hex').slice(0, 32);
    const cacheFile = path.join(this.cacheDir, `${key}.json`);
    const log = { at: new Date().toISOString(), kind: 'page', tier, depth, contentTokensApprox: contentTokens };

    if (fs.existsSync(cacheFile)) {
      try {
        const { lines } = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        for (const line of lines) emit({ type: 'line', id: req.id, line });
        emit({ type: 'end', id: req.id, cached: true });
        this.logUsage({ ...log, cached: true, ms: Date.now() - t0 });
        if (this.current === req) this.current = null;
        return { cached: true, lines };
      } catch {}
    }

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
        if (!req.cancelled) emit({ type: 'line', id: req.id, line });
      }
    };
    req.run = runClaude({ system: PAGE_SYSTEM_PROMPT, user, tier, cwd: this.getWorkDir() || this.fallbackDir, onText: (t) => { pending += t; flush(false); } });
    const res = await req.run.done;
    if (req.cancelled) return { cancelled: true };
    flush(true);
    if (!res.ok) emit({ type: 'error', id: req.id, message: friendly(res.error) });
    else {
      emit({ type: 'end', id: req.id, cached: false });
      if (lines.length >= 3) try { fs.writeFileSync(cacheFile, JSON.stringify({ v: PAGE_PROMPT_VERSION, lines })); } catch {}
    }
    const entry = {
      ...log, cached: false, ok: res.ok, error: res.ok ? undefined : res.error, model: res.model, lines: lines.length, firstLineMs, ms: Date.now() - t0,
      usage: res.usage && { input: res.usage.input_tokens, cacheWrite: res.usage.cache_creation_input_tokens, cacheRead: res.usage.cache_read_input_tokens, output: res.usage.output_tokens },
      costUsd: res.costUsd,
    };
    this.logUsage(entry);
    if (this.current === req) this.current = null;
    return { ...entry, lines };
  }

  logUsage(entry) {
    console.log('[page-brain]', JSON.stringify(entry));
    try { fs.appendFileSync(this.usageLog, JSON.stringify(entry) + '\n'); } catch {}
  }
}

function friendly(err = '') {
  if (/not installed|not found|ENOENT/i.test(err)) return 'I need Claude Code installed to think.';
  if (/log ?in|auth|credential|401/i.test(err)) return 'Please log in to Claude Code first (run: claude).';
  if (/rate|limit|429|overloaded/i.test(err)) return 'Claude is busy or out of usage right now. Try again soon.';
  return err.length < 140 ? err : 'Something went wrong while thinking.';
}

module.exports = { PageBrain };
