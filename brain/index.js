// The "brain": input → context → (cache or Claude) → script lines streamed to
// the overlay. One request at a time; a new request cancels the old one.
//
// Memory (brain/memory.js, optional): before the call, memory.select() adds AUDIENCE/TOPICS/...
// lines to the user message (so the cache key changes with the audience). `meta` / `learn`
// lines the model writes are applied to memory, emitted as { type:'memory' } and never as
// `line`; they stay in the cached lines so a replay re-applies `meta` (learn is ignored when cached).

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildContext, approxTokens, trimToBudget } = require('./context');
const { runClaude, startClaude } = require('./claude');
const { parseBlock } = require('./growth');
let parseMemoryLine;
try { ({ parseMemoryLine } = require('./memory')); } catch { parseMemoryLine = (raw) => (/^\+?\s*(meta|learn)\b/.test(raw) ? { do: 'ignored' } : null); }
const { MOVE_PROMPT, buildMoveMessage, SYSTEM_PROMPT, PROMPT_VERSION, buildUserMessage, READER_PROMPT, READER_PROMPT_VERSION, buildReaderUserMessage, CHAT_PROMPT, CHAT_PROMPT_VERSION, buildChatUserMessage } = require('./prompt');

const CACHE_MAX_FILES = 400;
// A pre-started Claude process waits at most this long for a question, then it is
// stopped (it has sent nothing to the API yet, so it cost nothing but memory).
const WARM_MAX_MS = 60000;

const sha = (s, n = 16) => crypto.createHash('sha256').update(s).digest('hex').slice(0, n);

// Key for "which document is this" so memory can remember its domain. null = unknown.
function docKeyFor(ctx, input) {
  if (ctx.chat) return input?.chat?.docKey ? String(input.chat.docKey) : null;
  if (ctx.reader) return ctx.file ? sha(ctx.file) : null;
  const t = String(ctx.text || '').slice(0, 200);
  return t ? sha(`${ctx.title || ''}${t}`) : null;
}

class Brain {
  /**
   * @param {string} dataDir  per-user app data folder (cache, logs, settings)
   * @param {(event: object) => void} emit  sends events to the overlay
   * @param {{ memory?: object }} [opts]  memory: brain/memory.js Memory instance (optional)
   */
  constructor(dataDir, emit, { memory, growth } = {}) {
    this.dataDir = dataDir;
    this.emit = emit;
    this.memory = memory || null;
    this.growth = growth || null; // brain/growth.js: journal, learned recipes, pace (overlay lessons)
    this.lessonId = null;         // growth id of the lesson playing now (finished by main.js)
    this.lastAudience = null; // { domain, topics, docKey } of the last request, for Too simple/hard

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

  // depth: 'simple' (short) or 'deep' (every part, inside out).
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
    // Start Claude now (or take the one started when the ask box opened), so its start-up
    // overlaps reading the page/PDF. Killed again on a cache hit or an error.
    // Reader and chat use their own system prompt; a warm process with another prompt is useless.
    const earlySystem = input?.chat ? CHAT_PROMPT : input?.reader ? READER_PROMPT : SYSTEM_PROMPT;
    const taken = this.takeWarm(tier);
    if (taken && taken.system !== earlySystem) taken.kill();
    req.warm = (taken && taken.system === earlySystem ? taken : null) || startClaude({ system: earlySystem, tier, cwd: this.workDir });
    const dropReqWarm = () => { req.warm?.kill(); req.warm = null; };

    let ctx;
    try {
      ctx = input?.chat ? chatContext(input.chat) : input?.reader ? readerContext(input.reader) : await buildContext(input);
    } catch (err) {
      dropReqWarm();
      if (req.cancelled) return;
      const nothing = err.message === 'nothing to explain';
      this.emit({ type: nothing ? 'empty' : 'error', id: req.id, message: nothing ? '' : err.message });
      this.current = null;
      return;
    }
    if (req.cancelled) return dropReqWarm();

    if ((input?.reader || input?.chat) && input.depth) depth = input.depth;
    ctx.depth = depth === 'deep' ? 'deep' : 'simple';
    const isReader = !!ctx.reader;
    const isChat = !!ctx.chat;
    const memory = this.memory;
    const docKey = docKeyFor(ctx, input);
    const userAsked = isChat || !!ctx.question;
    if (memory) {
      const sel = memory.select({ text: ctx.text, question: ctx.question, docKey });
      ctx.audience = sel.lines;
      this.lastAudience = { domain: sel.domain, topics: sel.topics, docKey };
      memory.beginReply();
    }
    // Growth (overlay lessons only): history lines for the message, learned recipes to offer.
    const growth = !isReader && !isChat ? this.growth : null;
    let lessonId = null;
    if (growth) {
      if (this.lessonId) growth.abandon(this.lessonId);
      try {
        const g = growth.prepare({ question: ctx.question || ctx.title || '', text: ctx.text, domain: this.lastAudience?.domain || 'general', deeper: !!input?.deeper });
        lessonId = g.id;
        ctx.growth = g.lines;
        if (g.pace) ctx.pace = g.pace;
        if (g.recipesText) this.emit({ type: 'recipes', id: req.id, text: g.recipesText });
        for (const change of g.changes) this.emit({ type: 'memory', id: req.id, change });
      } catch (e) { console.log('[brain] growth.prepare failed', e.message); }
      this.lessonId = lessonId;
      this.lessonReq = req.id; // the overlay reports the outcome by request id
      this.lessonLines = null; // the script, for learnMove() once it has been watched
    }
    // `recipe NAME …` … `end`: a new move Claude defines. Collected, sent to the renderer as a
    // whole (it must know the recipe before the line that uses it), never drawn as lines.
    let block = null;
    const takeRecipeLine = (line) => {
      if (block === null) {
        if (!/^recipe\s+[a-z_]+/i.test(line)) return false;
        block = [line];
        return true;
      }
      block.push(line);
      const done = line === 'end' || block.length > 14;
      if (!done) return true;
      const text = block.join('\n');
      block = null;
      const r = growth ? growth.define(lessonId, text) : parseBlock(text); // reader/chat: play it, don't keep it
      if (r && !req.cancelled) this.emit({ type: 'recipes', id: req.id, text: r.text });
      return true;
    };
    // Memory lines (meta/learn) are applied here and never reach the stage. True = swallowed.
    const takeMemoryLine = (line, cached) => {
      const step = parseMemoryLine(line);
      if (!step) return false;
      if (step.do === 'meta' && step.domain && this.lastAudience && step.domain !== this.lastAudience.domain) this.lastAudience.domain = step.domain;
      if (step.do === 'meta' && step.domain && lessonId) growth?.setDomain(lessonId, step.domain);
      if (memory && step.do !== 'ignored') {
        let changes = [];
        try { changes = memory.applyLine(step, { docKey, userAsked, cached }) || []; } catch (e) { console.log('[brain] memory.applyLine failed', e.message); }
        if (!req.cancelled) for (const change of changes) this.emit({ type: 'memory', id: req.id, change });
      }
      return true;
    };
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
        for (const line of lines) {
          if (takeRecipeLine(line) || takeMemoryLine(line, true)) continue;
          if (lessonId) growth.noteLine(lessonId, line);
          this.emit({ type: 'line', id: req.id, line });
        }
        this.emit({ type: 'end', id: req.id, cached: true });
        if (lessonId) this.lessonLines = { lines, cached: true };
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
    let scriptLines = 0;
    const flush = (final) => {
      let nl;
      while ((nl = pending.indexOf('\n')) >= 0 || (final && pending.trim())) {
        const line = (nl >= 0 ? pending.slice(0, nl) : pending).trim();
        pending = nl >= 0 ? pending.slice(nl + 1) : '';
        if (!line || line.startsWith('```')) continue;
        lines.push(line);
        if (takeRecipeLine(line)) continue;
        if (!req.cancelled && takeMemoryLine(line, false)) continue;
        if (lessonId) growth.noteLine(lessonId, line);
        scriptLines++;
        if (firstLineMs === null) firstLineMs = Date.now() - t0;
        if (!req.cancelled) this.emit({ type: 'line', id: req.id, line });
      }
    };
    // How long Claude had been starting when the question was ready (≥ ~1000 = fully warm).
    const warmAgeMs = req.warm?.alive() ? Date.now() - req.warm.at : 0;
    req.run = runClaude({
      system,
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
      // Desktop lessons keep what was asked, for "My lessons" (listLessons): local only.
      const meta = isReader || isChat ? {} : { q: String(ctx.question || ctx.title || ctx.text || '').replace(/\s+/g, ' ').trim().slice(0, 90), kind: ctx.kind, depth: ctx.depth, tier, at: Date.now() };
      if (scriptLines >= 3) this.saveCache(cacheFile, lines, version, meta);
      if (lessonId) this.lessonLines = { lines, cached: false };
    }
    this.logUsage({
      ...log,
      cached: false,
      ok: res.ok,
      error: res.ok ? undefined : res.error,
      model: res.model,
      warmAgeMs,
      lines: scriptLines,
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

  // Learn one reusable move from a batch of watched lessons (brain/growth.js queueForMove):
  // one small Haiku call for 3 lessons instead of one per lesson. Returns the reply text
  // (`from N` + the recipe block) or null.
  async learnMove(batch = [], taken = []) {
    if (!batch.length) return null;
    const t0 = Date.now();
    let text = '';
    const run = runClaude({ system: MOVE_PROMPT, user: buildMoveMessage({ scripts: batch.map((b) => b.lines), taken }), tier: 'fast', cwd: this.workDir, onText: (t) => { text += t; } });
    const res = await run.done;
    this.logUsage({ at: new Date().toISOString(), kind: 'move', tier: 'fast', cached: false, ok: res.ok, model: res.model, ms: Date.now() - t0, lessons: batch.length,
      usage: res.usage && { input: res.usage.input_tokens, cacheRead: res.usage.cache_read_input_tokens, output: res.usage.output_tokens }, costUsd: res.costUsd });
    if (!res.ok) return null;
    // The last `recipe … end` block in the reply (Haiku sometimes thinks out loud first),
    // with the `from N` line just before it if there is one.
    const clean = text.replace(/```\w*/g, '');
    const blocks = clean.match(/^(?:from\s+\d+\s*\n)?recipe\s+[a-z_]+[^\n]*\n[\s\S]*?^end\s*$/gim) || [];
    return blocks.length ? blocks[blocks.length - 1].trim() : null;
  }

  saveCache(file, lines, version = PROMPT_VERSION, meta = {}) {
    try {
      fs.writeFileSync(file, JSON.stringify({ v: version, lines, ...meta }));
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

  // "My lessons": the saved desktop lessons, newest watched first. Replaying one is free (no
  // Claude call). Reader, chat and page-mode lessons are left out: they need their page.
  listLessons(limit = 40) {
    let files = [];
    try { files = fs.readdirSync(this.cacheDir).filter((f) => /^[0-9a-f]{32}\.json$/.test(f)); } catch { return []; }
    const rows = files.map((f) => { try { return { f, t: fs.statSync(path.join(this.cacheDir, f)).mtimeMs }; } catch { return null; } })
      .filter(Boolean).sort((a, b) => b.t - a.t);
    const out = [];
    for (const { f, t } of rows) {
      if (out.length >= limit) break;
      let d;
      try { d = JSON.parse(fs.readFileSync(path.join(this.cacheDir, f), 'utf8')); } catch { continue; }
      if (!/^v\d/.test(String(d?.v || '')) || !Array.isArray(d.lines)) continue;
      const titles = d.lines.map((l) => /^\+?\s*title\b/.test(l) && (l.match(/text="([^"]*)"/) || [])[1]).filter(Boolean);
      // Lessons saved before the question was kept: named after their first scene, else their
      // first sentence.
      const said = d.lines.map((l) => /^\+?\s*(say|think)\b/.test(l) && (l.match(/text="([^"]*)"/) || [])[1]).find(Boolean);
      const name = d.q || (titles[0] || '').replace(/^\d+[.)]\s*/, '') || said || 'A lesson';
      out.push({ id: f.slice(0, 32), q: name.slice(0, 90), guessed: !d.q, scenes: titles.length, lines: d.lines.length, depth: d.depth || null, made: d.at || t, seen: t });
    }
    return out;
  }

  // The lines of one saved lesson (and mark it as just watched), or null.
  getLesson(id) {
    if (!/^[0-9a-f]{32}$/.test(String(id))) return null;
    const file = path.join(this.cacheDir, `${id}.json`);
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!/^v\d/.test(String(d?.v || '')) || !Array.isArray(d.lines)) return null;
      fs.utimesSync(file, new Date(), new Date());
      return d.lines;
    } catch { return null; }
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
