// The "brain": input → context → (cache or Claude) → script lines streamed to
// the overlay. One request at a time; a new request cancels the old one.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { buildContext, approxTokens, trimToBudget } = require('./context');
const { runClaude } = require('./claude');
const { SYSTEM_PROMPT, PROMPT_VERSION, buildUserMessage, READER_PROMPT, READER_PROMPT_VERSION, buildReaderUserMessage, CHAT_PROMPT, CHAT_PROMPT_VERSION, buildChatUserMessage } = require('./prompt');

const CACHE_MAX_FILES = 400;

class Brain {
  /**
   * @param {string} dataDir  per-user app data folder (cache, logs, settings)
   * @param {(event: object) => void} emit  sends events to the overlay
   */
  constructor(dataDir, emit) {
    this.dataDir = dataDir;
    this.emit = emit;
    this.cacheDir = path.join(dataDir, 'cache');
    this.workDir = path.join(dataDir, 'claude-workdir'); // empty dir, so no project files load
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

  // depth: 'simple' (short, for a 10-year-old) or 'deep' (every part, inside out).
  // input.reader = { file, page, pageText, question? } (+ input.depth) is the PDF reader:
  // the reader window already extracted the page text, so nothing is parsed here.
  // input.chat = { page, pageText, question, depth, topic, history } is a doubt asked while
  // reading (reader chat); main.js has already sanitised it.
  async explain(input, { tier = 'fast', depth = 'simple' } = {}) {
    this.cancel();
    const req = { id: ++this.reqId, cancelled: false };
    this.current = req;
    const t0 = Date.now();
    this.emit({ type: 'start', id: req.id });

    let ctx;
    try {
      ctx = input?.chat ? chatContext(input.chat) : input?.reader ? readerContext(input.reader) : await buildContext(input);
    } catch (err) {
      if (req.cancelled) return;
      const nothing = err.message === 'nothing to explain';
      this.emit({ type: nothing ? 'empty' : 'error', id: req.id, message: nothing ? '' : err.message });
      this.current = null;
      return;
    }
    if (req.cancelled) return;

    if ((input?.reader || input?.chat) && input.depth) depth = input.depth;
    ctx.depth = depth === 'deep' ? 'deep' : 'simple';
    const isReader = !!ctx.reader;
    const isChat = !!ctx.chat;
    const system = isChat ? CHAT_PROMPT : isReader ? READER_PROMPT : SYSTEM_PROMPT;
    const version = isChat ? CHAT_PROMPT_VERSION : isReader ? READER_PROMPT_VERSION : PROMPT_VERSION;
    const user = isChat ? buildChatUserMessage(ctx) : isReader ? buildReaderUserMessage(ctx) : buildUserMessage(ctx);
    // Reader: version, file, page, question, depth and tier are all in the key (the user
    // message repeats most of them, along with the page text). Chat: the user message already
    // holds topic, history, question, page text and depth, so the key is version + tier + message.
    const keyParts = isChat ? [version, tier, 'chat', user] : isReader ? [version, tier, 'reader', ctx.file, ctx.page, ctx.question, ctx.depth, user] : [version, tier, user];
    const key = crypto.createHash('sha256').update(isReader || isChat ? keyParts.join('\n') : `${version}\n${tier}\n${user}`).digest('hex').slice(0, 32);
    const cacheFile = path.join(this.cacheDir, `${key}.json`);
    const log = { at: new Date().toISOString(), kind: ctx.kind, ...(isReader ? { file: ctx.file, page: ctx.page } : isChat ? { page: ctx.page } : {}), tier, depth: ctx.depth, contentTokensApprox: approxTokens(ctx.text) };

    // 1) Cache hit: instant and free.
    if (fs.existsSync(cacheFile)) {
      try {
        const { lines } = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        fs.utimesSync(cacheFile, new Date(), new Date());
        for (const line of lines) this.emit({ type: 'line', id: req.id, line });
        this.emit({ type: 'end', id: req.id, cached: true });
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
    req.run = runClaude({
      system,
      user,
      tier,
      cwd: this.workDir,
      onText: (t) => { pending += t; flush(false); },
    });
    const res = await req.run.done;
    if (req.cancelled) return;
    flush(true);

    if (!res.ok) {
      this.emit({ type: 'error', id: req.id, message: friendlyError(res.error) });
    } else {
      this.emit({ type: 'end', id: req.id, cached: false });
      if (lines.length >= 3) this.saveCache(cacheFile, lines, version);
    }
    this.logUsage({
      ...log,
      cached: false,
      ok: res.ok,
      error: res.ok ? undefined : res.error,
      model: res.model,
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

  saveCache(file, lines, version = PROMPT_VERSION) {
    try {
      fs.writeFileSync(file, JSON.stringify({ v: version, lines }));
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

// The reader sends { file, page, pageText, question? }; trim the page like any other content.
function readerContext(r) {
  const question = String(r.question || '').trim().slice(0, 500);
  const raw = String(r.pageText || '').replace(/[ \t]+/g, ' ').trim();
  if (raw.length < 20 && !question) throw new Error("I can't find any text on this page (is it a scan?)");
  return {
    reader: true, kind: 'pdf page', file: String(r.file || ''), page: Number(r.page) || 1, question,
    text: raw ? trimToBudget(raw, question, 1100) : '(no text on this page)',
  };
}

// A doubt asked in the reader: trim the page around the question (smaller budget than a
// full explain, the answer should be short).
function chatContext(c) {
  const question = String(c.question || '').trim().slice(0, 500);
  if (!question) throw new Error('nothing to explain');
  const raw = String(c.pageText || '').replace(/[ \t]+/g, ' ').trim();
  return {
    chat: true, kind: 'chat', page: Number(c.page) || 1, question, depth: c.depth,
    topic: c.topic || null, history: c.history || [],
    text: raw ? trimToBudget(raw, question, 900) : '(no text on this page)',
  };
}

function friendlyError(err = '') {
  if (/not installed|not found|ENOENT/i.test(err)) return 'I need Claude Code installed to think. Install it, then tap me again.';
  if (/log ?in|auth|credential|401/i.test(err)) return 'Please log in to Claude Code first (run: claude).';
  if (/rate|limit|429|overloaded/i.test(err)) return 'Claude is busy or out of usage right now. Try again soon.';
  if (/HTTP|open the link|fetch|ENOTFOUND|abort/i.test(err)) return "I couldn't open that link.";
  return err.length < 140 ? err : 'Something went wrong while thinking.';
}

module.exports = { Brain };
