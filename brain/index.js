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
const { makeCodeCollector } = require('./codeblock');
const { summarizeScript } = require('./threads');
const { recallBlock, wantsShorter } = require('./retrieval');
const { checkSummary } = require('./lessoncheck');
// `memo text="…"`: what the content showed, for the thread (brain/threads.js); never drawn.
const isMemo = (line) => /^\+?\s*memo\b/i.test(String(line).trim());
const { runModel, startModel, getProvider } = require('./ai');
const { parseBlock } = require('./growth');
const { drawPicture, parsePictureLine, COMPACT_PICTURE_VERSION } = require('./picture');
const { findPhoto, parsePhotoLine, photoFits } = require('./photo');
const { buildModel, repairPart, parseModelLine, modelTier, MODEL3D_VERSION } = require('./model3d');
const { ModelLibrary, replayModel } = require('./modellib');
let parseMemoryLine;
try { ({ parseMemoryLine } = require('./memory')); } catch { parseMemoryLine = (raw) => (/^\+?\s*(meta|learn)\b/.test(raw) ? { do: 'ignored' } : null); }
const { snapLine, validPixels } = require('./snap');
const { KitLibrary } = require('./kitlib');
const { KIT_PROMPT, KIT_PROMPT_VERSION, KIT_SCREEN_PROMPT, KIT_SCREEN_PROMPT_VERSION, KIT_CODE_VERSION, buildKitMessage, BOARD_WORDS, QUICK_WORDS, DRAW_WORDS, systemFor, buildScreenMessage, MOVE_PROMPT, buildMoveMessage, buildUserMessage, READER_PROMPT, READER_PROMPT_VERSION, buildReaderUserMessage, CHAT_PROMPT, CHAT_PROMPT_VERSION, buildChatUserMessage } = require('./prompt');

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
  constructor(dataDir, emit, { memory, growth, threads } = {}) {
    this.dataDir = dataDir;
    this.emit = emit;
    this.memory = memory || null;
    this.threads = threads || null; // brain/threads.js: this conversation so far (overlay only)
    this.lastCircle = null;         // the last circled image, for "Previous circle" (memory only)
    this.growth = growth || null; // brain/growth.js: journal, learned recipes, pace (overlay lessons)
    this.lessonId = null;         // growth id of the lesson playing now (finished by main.js)
    this.lastAudience = null; // { domain, topics, docKey } of the last request, for Too simple/hard

    this.cacheDir = path.join(dataDir, 'cache');
    this.kitLib = new KitLibrary(dataDir, KIT_CODE_VERSION); // D-032 step 4
    this.kitPending = null; // a kit lesson that may join the library once watched to the end
    this.modelLib = new ModelLibrary(dataDir); // 3D models kept for later lessons (brain/modellib.js)
    this.lastModels = new Map();               // the latest lesson's made models, for modelReport
    // Claude runs in an empty, private temp dir: no project files, and no username in
    // the path (the old <userData>/claude-workdir path contained it; an actor was once
    // named after the username). mkdtemp makes it 0700 with a random name.
    try { this.workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-')); } catch { this.workDir = path.join(dataDir, 'claude-workdir'); }
    this.warm = null; // a pre-started provider process (see prewarm)
    this.usageLog = path.join(dataDir, 'usage.jsonl');
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.current = null;
    this.reqId = 0;
  }

  // Start the provider when the ask box opens so CLI startup overlaps typing.
  // Prewarming does not submit a model request.
  // opts = { answer, photos, voice } from Settings: the same system prompt the question will use.
  prewarm(tier = 'fast', kind = '', opts = {}) {
    // A circle question uses the circle prompt (on the user's model, Haiku too: owner 2026-12-02).
    const answer = ['quick', 'board', 'auto'].includes(opts.answer) ? opts.answer : 'quick';
    const system = kitLessonFor({ answer, screen: kind === 'screen', tier }) ? (kind === 'screen' ? KIT_SCREEN_PROMPT : KIT_PROMPT) : overlaySystem({ answer, screen: kind === 'screen', tier, photos: opts.photos !== false, voice: !!opts.voice }).text;
    const w = this.warm;
    if (w && w.alive() && w.tier === tier && w.system === system && Date.now() - w.at < WARM_MAX_MS - 10000) return;
    this.dropWarm();
    const proc = startModel({ system, tier, cwd: this.workDir });
    if (!proc) return;
    proc.timer = setTimeout(() => { if (this.warm === proc) this.dropWarm(); }, WARM_MAX_MS);
    this.warm = proc;
  }

  // How a kit lesson ended on stage (main.js 'lesson-outcome'): watched to the end, all its kit
  // steps played (at least 3), none failed → it joins the kit library (D-032 step 4).
  kitOutcome(o) {
    const p = this.kitPending;
    if (!p || !o || Number(o.id) !== p.id) return null;
    this.kitPending = null;
    const good = !o.stopped && o.ended && (Number(o.kitFails) || 0) === 0 && (Number(o.kitSteps) || 0) >= 3;
    if (!good) return null;
    const l = this.kitLib.add(p);
    if (l) console.log(`[kitlib] kept "${l.q}" (${l.words})`);
    return l;
  }

  // The overlay found this kit lesson broken (D-032 step 3): never keep it (still streaming: it
  // will not be saved; saved, from this run or the cache: deleted). True if it was the last kit lesson.
  dropKitLesson(id) {
    const k = this.lastKit;
    if (!k || k.id !== id) return false;
    k.req.noCache = true;
    if (k.libId) this.kitLib.remove(k.libId); // a stored lesson that broke is never offered again
    if (this.kitPending?.id === id) this.kitPending = null;
    // The engine's lesson (fallback, no turn of its own) answers this turn: record it as answered
    // now, before the new request cancels this one (which would record it as stopped).
    k.req.settle?.('answered');
    if (k.cacheFile) { try { fs.rmSync(k.cacheFile, { force: true }); } catch (e) { console.log('[brain] kit lesson not removed from the cache:', e.message); } }
    this.lastKit = null;
    return true;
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
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort: the OS clears its temp folder too */ }
    }
  }

  // Temporary conversation: a memory-only thread store, no profile, no lesson journal, no saved
  // lessons. Nothing is written anywhere; switching it off (store = null) puts the real ones back.
  setTemporary(store) {
    if (store) {
      if (!this.temp) this.temp = { threads: this.threads, memory: this.memory, growth: this.growth };
      this.threads = store; this.memory = null; this.growth = null;
    } else if (this.temp) {
      ({ threads: this.threads, memory: this.memory, growth: this.growth } = this.temp);
      this.temp = null;
    }
    this.lastAudience = null;
    this.lastCircle = null; // the circled picture of one mode never reaches the other
  }
  // Is the circled image of this conversation still held? (The ask box then offers it.)
  hasCrop(threadId) { return !!threadId && this.lastCircle?.threadId === threadId; }
  forgetCrop(threadId) { if (this.hasCrop(threadId)) this.lastCircle = null; }
  // A mid-lesson question runs on its own Brain: it sees what the main one holds (or no longer holds).
  shareCrop(from) { this.lastCircle = from?.lastCircle || null; }

  cancel() {
    if (this.current) {
      this.current.cancelled = true;
      this.current.settle?.('stopped'); // keep the question and what was written by now
      this.current.run?.cancel();
      this.current.warm?.kill();
      for (const p of this.current.pics || []) p.run.cancel();
      for (const r of this.current.repairRuns || []) r.cancel();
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
    // How to answer (desktop only): 'auto' = Claude picks a quick answer next to the stickman or
    // a whiteboard lesson; the renderer starts without the board unless it is 'board'.
    const answer = input?.reader || input?.chat ? null : answerMode(input);
    const kitLesson = !input?.chat && !input?.reader && !input?.noKit && kitLessonFor({ answer, screen: !!input?.screenshot, tier });
    if (kitLesson) this.lastKit = { id: req.id, req, cacheFile: null };
    this.emit({ type: 'start', id: req.id, ...(answer ? { answer } : {}), ...(kitLesson ? { kit: true } : {}) });
    // Start the provider now (or take the one started when the ask box opened), so startup
    // overlaps reading the page/PDF. Killed again on a cache hit or an error.
    // Reader and chat use their own system prompt; a warm process with another prompt is useless.
    // input.screenshot = { data, mediaType, w, h, area } (main.js prepareShot): screen mode.
    const shot = input?.screenshot && typeof input.screenshot.data === 'string' && input.screenshot.data.length < 4_000_000 ? input.screenshot : null;
    // Threads (desktop only): the last circled image of a conversation is held in memory, never on
    // disk, and sent again only when the user switches on "Previous circle" (I-36, D-024).
    // A kit lesson's engine replay (input.fallback, D-032) answers the same turn: not a new one.
    const useThread = !!this.threads && !input?.reader && !input?.chat && !input?.fallback;
    const curThread = useThread ? this.threads.current() : null;
    const held = !shot && curThread && this.hasCrop(curThread.id) ? this.lastCircle : null;
    const ctxImage = input?.usePrevious ? held : null;
    // The question is saved now, before anything can fail or be stopped. settle() records how it
    // ended, once: here, in cancel(), or when the script is complete.
    const thread = useThread ? this.threads.prepare(String(input?.question || '')) : null;
    const turnId = thread ? this.threads.begin(thread.id, { q: input?.question, kind: shot ? 'screen' : 'question' }) : null;
    let ctx;
    let script = []; // the answer's lines so far
    if (turnId != null) {
      req.settle = (status, error = '') => {
        req.settle = null;
        const c = makeCodeCollector();
        const sum = summarizeScript([...script.flatMap((l) => c.push(l)), ...c.finish()]);
        this.threads.finish(turnId, { status, error, q: ctx?.question, kind: ctx?.kind, title: ctx?.title, script, ...sum });
        this.emit({ type: 'thread', id: req.id, thread: this.threads.info() });
      };
      this.emit({ type: 'thread', id: req.id, thread: this.threads.info() });
    }
    // Screenshots used to be forced onto Sonnet (Haiku marked little on them, 2026-11-30). Owner,
    // 2026-12-02: the model slider decides for everything, Low = Haiku also for Circle it.
    // Desktop and Circle: one system prompt per answer form and settings (brain/prompt.js systemFor).
    const overlay = input?.chat || input?.reader ? null : kitLesson ? (shot ? { text: KIT_SCREEN_PROMPT, version: KIT_SCREEN_PROMPT_VERSION } : { text: KIT_PROMPT, version: KIT_PROMPT_VERSION }) : overlaySystem({ answer, screen: !!shot, tier, photos: !!input?.photos, voice: !!input?.voice });
    const earlySystem = input?.chat ? CHAT_PROMPT : input?.reader ? READER_PROMPT : overlay.text;
    const taken = this.takeWarm(tier);
    if (taken && taken.system !== earlySystem) taken.kill();
    req.warm = (taken && taken.system === earlySystem ? taken : null) || startModel({ system: earlySystem, tier, cwd: this.workDir });
    const dropReqWarm = () => { req.warm?.kill(); req.warm = null; };

    try {
      ctx = input?.chat ? chatContext(input.chat) : input?.reader ? readerContext(input.reader) : shot ? screenContext(input, shot) : await buildContext(input);
    } catch (err) {
      dropReqWarm();
      if (req.cancelled) return;
      const nothing = err.message === 'nothing to explain';
      if (nothing) { this.threads?.drop(turnId); req.settle = null; } else req.settle?.('failed', err.message);
      this.emit({ type: nothing ? 'empty' : 'error', id: req.id, message: nothing ? '' : err.message });
      this.current = null;
      return;
    }
    if (req.cancelled) return dropReqWarm();

    if ((input?.reader || input?.chat) && input.depth) depth = input.depth;
    ctx.depth = depth === 'deep' ? 'deep' : 'simple';
    const isReader = !!ctx.reader;
    const isChat = !!ctx.chat;
    const isScreen = !!ctx.screen;
    // Own pictures by the model slider (owner 2026-12-02): Medium one, High one per scene, Low none.
    // Whiteboard off: never (owner 2026-12-04: "teach on the website itself, not with images").
    if (kitLesson) ctx.kit = true; // a Circle message asks for the kit lesson (buildScreenMessage)
    // Kit lessons: one picture on Medium, up to two on High (K.picture); KIT_PICTURES=0 turns them off.
    if (!isReader && !isChat) ctx.pictures = answer === 'quick' ? null : kitLesson ? (process.env.KIT_PICTURES === '0' || tier === 'fast' ? null : tier === 'best' ? 'two' : 'one') : tier === 'best' ? 'each' : tier === 'smart' ? 'one' : null;
    // Real pictures from Wikimedia Commons (brain/photo.js): any model, whiteboard lessons only,
    // unless Settings → Lessons → Real pictures is off.
    if (!isReader && !isChat && answer !== 'quick' && input?.photos) ctx.photos = true; // kit lessons show them with K.photo
    const compactPicture = ctx.pictures === 'one' && getProvider() === 'codex';
    ctx.compactPicture = compactPicture;
    if (answer) ctx.answer = answer;
    // Voice on: Claude also writes the spoken lines (speak=); off, it writes none (no tokens spent).
    if (!isReader && !isChat && input?.voice) ctx.voice = true;
    if (thread) ctx.thread = thread.lines;
    // Saved source text (M2). A question that brought text keeps a copy of all of it; one that
    // did not gets the parts of the earlier text it needs, chosen here without an AI call.
    if (thread) {
      const brought = isScreen ? (ctx.selection ? { kind: 'selected text', title: '', text: String(input.text || '') } : null) : ctx.source;
      if (brought) this.threads.addSource(thread.id, turnId, brought);
      if (!ctx.text) {
        const chosen = this.threads.recall(thread.id, ctx.question);
        if (chosen) { ctx.recall = recallBlock(chosen); req.recall = { mode: chosen.mode, tokensApprox: approxTokens(ctx.recall) }; }
      }
    }
    // A question about the user's own past chats ("what did we study last week?") also gets a
    // short list of those chats, found locally. Other questions never see other chats.
    if (thread) { const eps = this.threads.episodes(ctx.question, { exclude: thread.id }); if (eps) ctx.episodes = eps; }
    if (ctxImage) ctx.contextImage = { w: ctxImage.w, h: ctxImage.h };
    else if (held) ctx.circleHeld = true;
    if (thread && curThread?.turns.length && !ctx.text && wantsShorter(ctx.question)) ctx.shorter = true;
    if (shot && thread) this.lastCircle = { data: shot.data, mediaType: shot.mediaType, w: shot.w, h: shot.h, threadId: thread.id };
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
      if (step.do === 'meta' && step.domain) req.domain = step.domain; // photoFits
      if (step.do === 'meta' && step.domain && this.lastAudience && step.domain !== this.lastAudience.domain) this.lastAudience.domain = step.domain;
      if (step.do === 'meta' && step.domain && lessonId) growth?.setDomain(lessonId, step.domain);
      if (memory && step.do !== 'ignored') {
        let changes = [];
        try { changes = memory.applyLine(step, { docKey, userAsked, cached }) || []; } catch (e) { console.log('[brain] memory.applyLine failed', e.message); }
        if (!req.cancelled) for (const change of changes) this.emit({ type: 'memory', id: req.id, change });
      }
      return true;
    };
    const system = isChat ? CHAT_PROMPT : isReader ? READER_PROMPT : overlay.text;
    const promptVersion = isChat ? CHAT_PROMPT_VERSION : isReader ? READER_PROMPT_VERSION : overlay.version;
    // The 3D modeller's prompt is part of a lesson's cache key: a cached lesson replays its model.
    const baseVersion = isReader || isChat ? promptVersion : `${promptVersion}-${MODEL3D_VERSION}`;
    const version = compactPicture ? `${baseVersion}-${COMPACT_PICTURE_VERSION}` : baseVersion;
    const user = isChat ? buildChatUserMessage(ctx) : isReader ? buildReaderUserMessage(ctx) : isScreen ? buildScreenMessage(ctx) : kitLesson ? buildKitMessage(ctx) : buildUserMessage(ctx);
    // Reader: version, file, page, question, depth and tier are all in the key (the user
    // message repeats most of them, along with the page text). Chat: the user message already
    // holds topic, history, question, page text and depth, so the key is version + tier + message.
    // A tier means different models per provider, so other providers get their own cache entries (Claude keys are unchanged).
    const ktier = getProvider() === 'claude' ? tier : `${getProvider()}:${tier}`;
    const keyParts = isChat ? [version, ktier, 'chat', user] : isReader ? [version, ktier, 'reader', ctx.file, ctx.page, ctx.question, ctx.depth, user] : [version, ktier, user];
    const key = crypto.createHash('sha256').update(isReader || isChat ? keyParts.join('\n') : `${version}\n${ktier}\n${user}${shot ? `\n${sha(shot.data)}` : ''}${ctxImage ? `\nctx:${sha(ctxImage.data)}` : ''}`).digest('hex').slice(0, 32);
    const cacheFile = path.join(this.cacheDir, `${key}.json`);
    if (kitLesson && this.lastKit?.id === req.id) this.lastKit.cacheFile = cacheFile;
    // The kit library (brain/kitlib.js) serves plain questions only: no selected text or file,
    // not a follow-up in a conversation, no saved earlier text. Same depth and audience level.
    const kitLevel = (String((Array.isArray(ctx.audience) && ctx.audience[0]) || '').match(/level=([\w-]+)/) || [])[1] || 'learning';
    const kitLibOk = kitLesson && !isScreen && !ctx.text && !ctx.focus && !ctx.recall && !ctx.episodes && !(Array.isArray(ctx.thread) && ctx.thread.length) && !!String(ctx.question || '').trim();
    const log = { at: new Date().toISOString(), kind: ctx.kind, ...(kitLesson ? { kit: true } : {}), ...(shot ? { screenshot: `${shot.w}x${shot.h}${shot.area ? ' circled' : ''}` } : {}), ...(isReader ? { file: ctx.file, page: ctx.page } : isChat ? { page: ctx.page } : {}), tier, depth: ctx.depth, contentTokensApprox: approxTokens(ctx.text), ...(req.recall ? { recall: req.recall } : {}) };

    // 0) The kit library: a well-played kit lesson about the same thing, worded differently.
    const libHit = kitLibOk && !(!this.temp && fs.existsSync(cacheFile)) ? this.kitLib.find({ question: ctx.question, depth: ctx.depth, level: kitLevel }) : null;
    if (libHit) {
      const { lines } = libHit.lesson;
      const code = makeCodeCollector();
      for (const line of [...lines.flatMap((l) => code.push(l)), ...code.finish()]) {
        if (takeRecipeLine(line) || takeMemoryLine(line, true) || isMemo(line)) continue;
        this.emit({ type: 'line', id: req.id, line });
      }
      this.emit({ type: 'end', id: req.id, cached: true });
      script = lines;
      req.settle?.('answered');
      if (this.lastKit?.id === req.id) this.lastKit.libId = libHit.lesson.id;
      this.kitLib.played(libHit.lesson.id);
      dropReqWarm();
      this.logUsage({ ...log, cached: true, library: { id: libHit.lesson.id, q: libHit.lesson.q, likeness: Math.round(libHit.likeness * 100) / 100 }, ms: Date.now() - t0 });
      this.current = null;
      return;
    }

    // 1) Cache hit: instant and free.
    if (!this.temp && fs.existsSync(cacheFile)) {
      try {
        const { lines, pics } = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        fs.utimesSync(cacheFile, new Date(), new Date());
        if (thread) this.tagLesson(cacheFile, thread.id);
        const code = makeCodeCollector();
        for (const line of [...lines.flatMap((l) => code.push(l)), ...code.finish()]) {
          if (takeRecipeLine(line) || takeMemoryLine(line, true) || isMemo(line)) continue;
          if (lessonId) growth.noteLine(lessonId, line);
          this.emit({ type: 'line', id: req.id, line });
        }
        // Pictures Claude drew for this lesson come back from the cache too (free).
        // A 3D model the AI built (brain/model3d.js) is cached the same way (m3d: its code).
        for (const p of pics || []) {
          const m3d = p.m3d ? { m3d: true } : p.svgPic ? { svgPic: true } : {};
          this.emit({ type: 'pic', id: req.id, pic: p.pic, ...m3d, head: p.head, parts: p.parts, title: p.title, ...(p.boxes ? { boxes: p.boxes, w: p.w, h: p.h } : {}) });
          for (const piece of p.pieces) this.emit({ type: 'pic', id: req.id, pic: p.pic, ...m3d, ...piece });
          this.emit({ type: 'pic', id: req.id, pic: p.pic, ...m3d, done: true, ok: true });
        }
        this.emit({ type: 'end', id: req.id, cached: true });
        script = lines;
        req.settle?.('answered');
        if (lessonId) this.lessonLines = { lines, cached: true };
        dropReqWarm();
        this.logUsage({ ...log, cached: true, ms: Date.now() - t0 });
        this.current = null;
        return;
      } catch (e) { console.warn('[brain] cached lesson unreadable, asking the AI instead:', e?.message || e); }
    }

    // 2) Ask the provider and forward each complete line the moment it arrives.
    // Circle: marks and flows are snapped onto the circled image's real words, shapes and strokes.
    const snapPx = shot ? validPixels(shot.pixels) : null;
    let pending = '';
    const lines = [];
    script = lines;
    let firstLineMs = null;
    let scriptLines = 0;
    let textChars = 0; // every visible character the model wrote (see textChars in the usage log)
    // A `picture` line starts the illustrator at once, in parallel with the rest of the script.
    req.pics = [];
    req.models = new Map();   // made 3D models by id: { spec, run, tier, tried } (repairModelPart)
    this.lastModels = new Map();
    req.repairs = [];         // follow-up calls fixing a part that did not build (I-88)
    req.repairRuns = [];
    // Each picture or model is logged as soon as its own call ends, so a lesson that is stopped
    // or replaced early still records what its pictures and models cost.
    const logPic = (kind, spec, t) => (r) => {
      this.logUsage({ at: new Date().toISOString(), kind, tier: t, ok: r.ok, error: r.error, ...(req.cancelled ? { cancelled: true } : {}), what: spec.id, ...(spec.make ? { make: String(spec.make).slice(0, 120) } : {}), model: r.model, parts: spec.parts.length, pieces: r.pieces?.length || 0, firstPartMs: r.firstPartMs, ms: r.ms, usage: r.usage, costUsd: r.costUsd, ...(r.fromLibrary ? { library: true } : {}), ...(r.adapted ? { adapted: r.adapted } : {}) });
      return r;
    };
    const startPicture = (line) => {
      if (isReader || isChat) return false;
      const spec = parsePictureLine(line);
      const max = ctx.pictures === 'each' ? 4 : ctx.pictures === 'two' ? 2 : ctx.pictures === 'one' ? 1 : 0;
      if (!spec || req.pics.filter((p) => p.kind === 'picture').length >= max || req.pics.some((p) => p.spec.id === spec.id)) return false;
      // The one picture of a lesson that already builds a 3D model would draw the same thing
      // again (~$0.03 to $0.04 of a ~$0.09 Smart lesson; tester 2026-12-05, I-94): the model is
      // the picture. On High (a picture per scene) the other scenes still get theirs.
      if (ctx.pictures === 'one' && req.pics.some((p) => p.kind === 'model3d')) { console.log('[brain] picture skipped: the lesson has a 3D model', spec.id); return false; }
      const run = drawPicture(spec, { tier, cwd: this.workDir, compact: compactPicture, emit: (ev) => this.emit({ ...ev, id: req.id, svgPic: true }), isCancelled: () => req.cancelled });
      run.done = run.done.then(logPic('picture', spec, tier));
      req.pics.push({ spec, run, kind: 'picture' });
      return true;
    };
    // A `photo` line looks for a real picture at once (2 a lesson at most). None found: the
    // illustrator draws it instead if this model draws pictures, else the card goes away.
    const startPhoto = (line) => {
      if (isReader || isChat || !ctx.photos) return false;
      const spec = parsePhotoLine(line);
      if (!spec || req.pics.filter((p) => p.kind === 'photo').length >= 2 || req.pics.some((p) => p.spec.id === spec.id)) return false;
      // Not with a 3D model of the lesson (I-93), and only of what the lesson is about (I-86).
      if (req.pics.some((p) => p.kind === 'model3d')) { console.log('[brain] photo skipped: the lesson has a 3D model', spec.id); return false; }
      const said = lines.map((l) => (/^\+?\s*(title|say|think|icon|label|write|text|memo|kit)\b/.test(l) ? l : '')).join(' ');
      const fit = photoFits(spec, { domain: req.domain, context: `${ctx.question || ''} ${ctx.title || ''} ${String(ctx.text || '').slice(0, 4000)} ${said}` });
      if (!fit.ok) { console.log('[brain] photo skipped:', fit.why); return false; }
      const emit = (ev) => this.emit({ ...ev, id: req.id });
      const isCancelled = () => req.cancelled;
      const find = findPhoto(spec, { tier, cwd: this.workDir, emit, isCancelled });
      let draw = null;
      const done = find.done.then(async (r) => {
        this.logUsage({ at: new Date().toISOString(), kind: 'photo', tier, ok: r.ok, why: r.why, tries: r.tries, source: r.source, model: r.model, parts: spec.parts.length, found: r.parts?.length || 0, ms: r.ms, costUsd: r.costUsd });
        if (r.ok) { emit({ type: 'pic', pic: spec.id, done: true, ok: true }); return r; }
        const max = ctx.pictures === 'each' ? 4 : ctx.pictures === 'two' ? 2 : ctx.pictures === 'one' ? 1 : 0;
        // Not in a kit lesson: its K.photo cannot show a drawing (the script carries on with its own drawings).
        if (!kitLesson && !req.cancelled && req.pics.filter((p) => p.kind === 'picture').length < max) {
          const about = `${spec.query}${spec.parts.length ? ` (show: ${spec.parts.map((p) => spec.labels[p] || p).join(', ')})` : ''}`;
          draw = drawPicture({ id: spec.id, about, parts: spec.parts, title: spec.title }, { tier, cwd: this.workDir, compact: compactPicture, emit, isCancelled });
          return { ...logPic('picture', spec, tier)(await draw.done), drawn: true };
        }
        emit({ type: 'pic', pic: spec.id, done: true, ok: false });
        return r;
      });
      req.pics.push({ spec, kind: 'photo', run: { cancel: () => { find.cancel(); draw?.cancel(); }, done } });
      return true;
    };
    // A `model3d … make="…"` line starts the modeller at once (brain/model3d.js, D-019), in
    // parallel with the rest of the script: 2 models a lesson at most.
    const startModel3d = (line) => {
      if (isReader || isChat) return false;
      const spec = parseModelLine(line);
      if (!spec) return true; // a kit or option line (cut=on, layout=axis): not built by the AI
      if (req.pics.filter((p) => p.kind === 'model3d').length >= 2 || req.pics.some((p) => p.spec.id === spec.id)) return false;
      const mt = modelTier(tier);
      const emit = (ev) => this.emit({ ...ev, id: req.id });
      // Built well in an earlier lesson: replayed from the library, free and at once.
      // Most of it built in an earlier lesson: those parts at once, the modeller writes the rest.
      const found = this.modelLib.find(spec);
      const stored = found && !found.missing.length ? found.model : null;
      const base = found?.missing.length ? ModelLibrary.keep(spec, found.model) : null;
      const run = stored ? replayModel(spec, stored, { emit, isCancelled: () => req.cancelled }) : buildModel(spec, { tier: mt, cwd: this.workDir, emit, isCancelled: () => req.cancelled, base });
      run.done = run.done.then(logPic('model3d', spec, mt));
      req.pics.push({ spec, run, kind: 'model3d', tier: mt });
      const m = { spec, run, tier: mt, tried: new Set(), fromLibrary: !!stored, saved: false };
      req.models.set(spec.id, m);
      this.lastModels.set(spec.id, m);
      return true;
    };
    const flush = (final) => {
      let nl;
      while ((nl = pending.indexOf('\n')) >= 0 || (final && pending.trim())) {
        let line = (nl >= 0 ? pending.slice(0, nl) : pending).trim();
        pending = nl >= 0 ? pending.slice(nl + 1) : '';
        if (!line || line.startsWith('```')) continue;
        line = snapPx ? snapLine(line, snapPx) : line; // Circle: onto the real thing (cached snapped)
        lines.push(line);
        for (const l of code.push(line)) playLine(l);
      }
      if (final) for (const l of code.finish()) playLine(l);
    };
    // The first kit step's head: the overlay opens the kit card while that step is still written.
    let kitHeadMs = null;
    const onKitHead = kitLesson ? ({ caption, title }) => {
      if (kitHeadMs !== null || req.cancelled) return;
      kitHeadMs = Date.now() - t0;
      this.emit({ type: 'kithead', id: req.id, caption, title });
    } : undefined;
    const code = makeCodeCollector({ onKitHead }); // `code` … `| line` … `end` → one step
    const playLine = (line) => {
      if (takeRecipeLine(line) || isMemo(line)) return;
      if (!req.cancelled && takeMemoryLine(line, false)) return;
      // A picture the illustrator won't draw (Low model, or over the limit) never reaches the
      // renderer: an empty card would wait for parts that never come. Its show lines do nothing.
      if (/^\+?\s*(picture|illustration)\b/i.test(line) && !startPicture(line)) return;
      if (/^\+?\s*photo\b/i.test(line) && !startPhoto(line)) return;
      if (/^\+?\s*model3d\b/i.test(line) && !startModel3d(line)) return;
      if (lessonId) growth.noteLine(lessonId, line);
      scriptLines++;
      if (firstLineMs === null) firstLineMs = Date.now() - t0;
      if (!req.cancelled) this.emit({ type: 'line', id: req.id, line });
    };
    // How long Claude had been starting when the question was ready (≥ ~1000 = fully warm).
    const warmAgeMs = req.warm?.alive() ? Date.now() - req.warm.at : 0;
    req.run = runModel({
      system,
      user,
      tier,
      cwd: this.workDir,
      warm: req.warm,
      images: shot || ctxImage ? [{ mediaType: (shot || ctxImage).mediaType === 'image/png' ? 'image/png' : 'image/jpeg', data: (shot || ctxImage).data }] : undefined,
      onText: (t) => { textChars += t.length; pending += t; flush(false); },
    });
    req.warm = null;
    // Low kit lessons (STICKY_KIT_LOW, I-159): Haiku sometimes thinks for 7-32 s before its first
    // kit step and no setting stops it. No text after KIT_LOW_WAIT_MS (it writes at ~1.3 s when it
    // does not think): the overlay drops the kit lesson and the engine answers (kit:failed path).
    const slowTimer = kitLesson && tier === 'fast'
      ? setTimeout(() => {
        if (textChars || req.cancelled) return;
        console.log(`[brain] Low kit lesson silent after ${KIT_LOW_WAIT_MS} ms: the engine's lesson instead`);
        this.emit({ type: 'kitslow', id: req.id });
      }, KIT_LOW_WAIT_MS)
      : null;
    const res = await req.run.done;
    if (slowTimer) clearTimeout(slowTimer);
    if (req.cancelled) return;
    flush(true);
    // The turn is complete once the script is: pictures may take much longer, or be stopped.
    req.settle?.(res.ok ? 'answered' : 'failed', res.ok ? '' : res.error);
    // The script is done; its pictures may still be drawing. 'end' waits for them.
    const picResults = await Promise.all(req.pics.map(async (p) => ({ spec: p.spec, kind: p.kind, ptier: p.tier, r: await p.run.done })));
    // A part being fixed (repairModelPart) goes into the cached model too.
    for (let n = 0; n < req.repairs.length; n = req.repairs.length) await Promise.all(req.repairs.slice(n));
    if (req.cancelled) return;
    const pics = picResults.filter(({ r }) => r.ok && r.head).map(({ spec, kind, r }) => ({ pic: spec.id, ...(r.m3d ? { m3d: true } : {}), ...(kind === 'picture' ? { svgPic: true } : {}), head: r.head, parts: r.parts || spec.parts, title: spec.title, ...(r.boxes ? { boxes: r.boxes, w: r.w, h: r.h } : {}), pieces: r.pieces }));

    if (!res.ok) {
      this.emit({ type: 'error', id: req.id, message: friendlyError(res.error) });
    } else {
      this.emit({ type: 'end', id: req.id, cached: false });
      // Desktop lessons keep what was asked, for "My lessons" (listLessons): local only.
      const meta = isReader || isChat || isScreen ? {} : { ...(thread ? { threads: [thread.id] } : {}), q: String(ctx.question || ctx.title || ctx.text || '').replace(/\s+/g, ' ').trim().slice(0, 90), kind: ctx.kind, depth: ctx.depth, tier, at: Date.now() };
      // A picture or photo that never came is left out of the replay (its card would wait empty).
      const gotPic = (l) => { const s = parsePhotoLine(l) || parsePictureLine(l) || parseModelLine(l); return !s || pics.some((p) => p.pic === s.id); };
      // A kit lesson for the library, kept once the overlay reports it watched to the end (kitOutcome).
      // Not with pictures or photos: the library keeps script lines only, and they would wait for nothing.
      if (kitLibOk && !req.pics.length && !this.temp && !req.noCache) this.kitPending = { id: req.id, question: ctx.question, depth: ctx.depth, level: kitLevel, lines: lines.slice() };
      if (scriptLines >= 3 && !this.temp && !req.noCache) this.saveCache(cacheFile, lines.filter(gotPic), version, { ...meta, ...(pics.length ? { pics } : {}) });
      if (lessonId) this.lessonLines = { lines, cached: false };
    }
    this.logUsage({
      ...log,
      cached: false,
      ok: res.ok,
      error: res.ok ? undefined : res.error,
      model: res.model,
      transport: res.transport,
      warmAgeMs,
      lines: scriptLines,
      // Visible output next to billed output tokens: the gap is thinking the 5.5 models do and
      // never show (the research estimate was 25-40% of output). Measured, not used.
      textChars,
      firstLineMs,
      ...(res.apiStartMs != null ? { apiStartMs: res.apiStartMs } : {}), // the API's first event (I-164)
      ...(kitHeadMs !== null ? { kitHeadMs } : {}),
      // Whiteboard lessons: how much the board shows vs talks (brain/lessoncheck.js; no AI call).
      check: res.ok && lines.some((l) => /^\+?\s*title\b/.test(l)) ? checkSummary(lines, { level: (String(ctx.audience?.[0] || '').match(/\blevel=(\w+)/) || [])[1] }) : undefined,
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

  // The page's sandbox could not build one part of a made 3D model (renderer: buildMadePart).
  // At most 2 parts a model are asked for again, once each, and only while that lesson's request
  // is still the current one (never for replays: no request, so no call and no cost).
  // The overlay's free checks on a finished model (renderer/engine/model3d-check.js): with no
  // problems the model goes into the library; a flagged part is sent back to the modeller once
  // (the same budget as a part that did not build). After a fix the overlay reports again.
  modelReport({ pic, problems = [] } = {}) {
    const m = this.lastModels.get(String(pic));
    if (!m || m.fromLibrary) return;
    if (!problems.length) {
      if (!m.saved && m.run.pieces.some((p) => p.part)) {
        m.saved = this.modelLib.save(m.spec, m.run.pieces);
        if (m.saved) console.log(`[models] kept "${m.spec.make.slice(0, 60)}" for later lessons`);
      }
      return;
    }
    console.log('[models] checks found:', problems.map((p) => `${p.part}: ${p.why}`).join(' | ').slice(0, 400));
    for (const p of problems) if (p.why !== 'it did not build') this.repairModelPart({ pic, part: p.part, error: `it built, but ${p.why}` });
  }

  repairModelPart({ pic, part, error } = {}) {
    const req = this.current;
    const m = req && !req.cancelled ? req.models?.get(String(pic)) : null;
    const name = String(part || '');
    if (!m || m.tried.has(name) || m.tried.size >= 2) return false;
    const piece = m.run.pieces.find((p) => p.part === name);
    if (!piece) return false;
    m.tried.add(name);
    const common = m.run.pieces.find((p) => typeof p.common === 'string')?.common || '';
    const run = repairPart(m.spec, { common, piece, error: String(error || '').slice(0, 200) }, { tier: m.tier, cwd: this.workDir, emit: (ev) => this.emit({ ...ev, id: req.id }), isCancelled: () => req.cancelled });
    req.repairRuns.push(run);
    req.repairs.push(run.done.then((r) => {
      this.logUsage({ at: new Date().toISOString(), kind: 'model3d-fix', tier: m.tier, ok: r.ok, error: r.error, ...(req.cancelled ? { cancelled: true } : {}), what: `${m.spec.id}.${name}`, model: r.model, ms: r.ms, usage: r.usage, costUsd: r.costUsd });
      // The cache keeps the fixed code in place of the broken one, so a replay builds it.
      if (r.ok) { const i = m.run.pieces.indexOf(piece); if (i >= 0) m.run.pieces[i] = r.piece; }
      return r;
    }));
    return true;
  }

  // Learn one reusable move from a batch of watched lessons (brain/growth.js queueForMove):
  // one small Haiku call for 3 lessons instead of one per lesson. Returns the reply text
  // (`from N` + the recipe block) or null.
  async learnMove(batch = [], taken = []) {
    if (!batch.length) return null;
    const t0 = Date.now();
    let text = '';
    const run = runModel({ system: MOVE_PROMPT, user: buildMoveMessage({ scripts: batch.map((b) => b.lines), taken }), tier: 'fast', cwd: this.workDir, onText: (t) => { text += t; } });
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

  saveCache(file, lines, version, meta = {}) {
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
    } catch (e) { console.warn('[brain] lesson not cached:', e?.message || e); }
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

  // A saved lesson remembers which conversations used it, so deleting one can remove it (I-110).
  tagLesson(file, threadId) {
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(d?.lines) || d.threads?.includes(threadId)) return;
      d.threads = [...(Array.isArray(d.threads) ? d.threads : []), threadId];
      const mtime = fs.statSync(file).mtime;
      fs.writeFileSync(file, JSON.stringify(d));
      fs.utimesSync(file, mtime, mtime);
    } catch { /* an unreadable lesson is simply not tagged */ }
  }
  // A conversation was deleted: drop the saved lessons made only for it. Lessons from before the
  // tags existed are matched on their question or text start (a lost lesson only costs a re-ask).
  purgeThread({ id, keys = [] } = {}) {
    let removed = 0;
    let files = [];
    try { files = fs.readdirSync(this.cacheDir).filter((f) => /^[0-9a-f]{32}\.json$/.test(f)); } catch { return 0; }
    const known = new Set(keys);
    for (const f of files) {
      const file = path.join(this.cacheDir, f);
      try {
        const d = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (Array.isArray(d.threads) && d.threads.length) {
          if (!d.threads.includes(id)) continue;
          d.threads = d.threads.filter((t) => t !== id);
          if (d.threads.length) { fs.writeFileSync(file, JSON.stringify(d)); continue; }
        } else if (!known.has(String(d.q || '').replace(/\s+/g, ' ').trim().slice(0, 90).toLowerCase())) continue;
        fs.rmSync(file, { force: true });
        removed++;
      } catch { /* leave a file we cannot read */ }
    }
    return removed;
  }

  clearCache() {
    for (const f of fs.readdirSync(this.cacheDir)) fs.rmSync(path.join(this.cacheDir, f), { force: true });
    this.modelLib.clear();
    this.kitLib.clear();
    this.kitPending = null;
  }

  logUsage(entry) {
    console.log('[brain]', JSON.stringify(entry));
    if (entry.kind === 'model3d' || entry.kind === 'model3d-fix') { // a readable line too: these are the costly calls
      const u = entry.usage || {};
      if (entry.library) console.log(`[cost] 3D model "${entry.what}": from the model library · free`);
      else if (entry.adapted) console.log(`[cost] 3D model "${entry.what}": ${entry.adapted.kept} parts from the model library, ${entry.adapted.added} new · ${u.output ?? '?'} output tokens · $${(Number(entry.costUsd) || 0).toFixed(4)} · ${Math.round((entry.ms || 0) / 1000)} s`);
      else console.log(`[cost] 3D model "${entry.what}": ${entry.ok ? 'built' : `failed${entry.cancelled ? ' (lesson stopped)' : ''}`} · ${u.output ?? '?'} output tokens, ${u.input ?? 0} in + ${u.cacheWrite ?? 0} cache write + ${u.cacheRead ?? 0} cache read · $${(Number(entry.costUsd) || 0).toFixed(4)} · ${Math.round((entry.ms || 0) / 1000)} s`);
    }
    try { fs.appendFileSync(this.usageLog, JSON.stringify(entry) + '\n'); } catch (e) { console.warn('[brain] usage not logged:', e?.message || e); }
  }
}

// Kit lessons (D-032): a desktop whiteboard lesson on Medium or High is drawn by Claude with the
// animation kit (Haiku with the kit judged 3.4, below the engine: Low keeps the engine). Circle
// keeps the engine for now (it marks the real page first). STICKY_KIT=0 turns them off (tests).
// How long a Low kit lesson may stay silent before the engine answers instead (I-159).
const KIT_LOW_WAIT_MS = Number(process.env.STICKY_KIT_LOW_WAIT_MS) || 4000;

function kitLessonFor({ answer, screen, tier }) {
  // Circle too (I-156) when the Whiteboard is on; STICKY_KIT_CIRCLE=0 keeps Circle on the engine.
  // Low (Haiku) only with STICKY_KIT_LOW=1 while it is being tried (2026-12-09).
  return answer === 'board' && (!screen || process.env.STICKY_KIT_CIRCLE !== '0') && (tier !== 'fast' || process.env.STICKY_KIT_LOW === '1') && process.env.STICKY_KIT !== '0';
}

// The overlay's system prompt for this answer form and settings: own pictures come with Medium
// and High (not for quick answers), real photos with whiteboard lessons when Settings allow them.
function overlaySystem({ answer, screen, tier, photos, voice }) {
  const board = answer !== 'quick';
  return systemFor({ answer, screen, pictures: board && (tier === 'smart' || tier === 'best'), photos: board && !!photos, voice });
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

// The ask box's Whiteboard banner (settings.answer): 'board' = a whiteboard lesson, anything else
// = on the screen only (owner 2026-12-02: the board comes only when the user turns it on, also for
// Go deeper). 'auto' (Claude picks) is left only for test runs (SHOT_ANSWER=auto).
function answerMode(input) {
  if (input?.answer === 'board') return 'board';
  if (input?.answer !== 'auto') return 'quick';
  const q = String(input?.question || '');
  if (input?.deeper || BOARD_WORDS.test(q) || DRAW_WORDS.test(q)) return 'board';
  const set = ['auto', 'quick', 'board'].includes(input?.answer) ? input.answer : 'auto';
  return set === 'auto' && QUICK_WORDS.test(q) ? 'quick' : set;
}

// Screen mode: the screenshot is the content; selected text (if any) goes along.
function screenContext(input, shot) {
  const question = String(input.question || '').trim().slice(0, 500);
  const selection = String(input.text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  return { screen: true, kind: 'screen', question, selection, text: selection, screenshot: { w: shot.w, h: shot.h, area: !!shot.area } };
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
  const codex = getProvider() === 'codex';
  const name = codex ? 'Codex' : 'Claude Code';
  if (/not installed|not found|ENOENT/i.test(err)) return `I need ${name} installed to think. Install it from Settings → AI, then tap me again.`;
  if (/log ?in|auth|credential|401/i.test(err)) return `Please log in to ${name} first (Settings → AI).`;
  if (/rate|limit|429|overloaded|spend cap/i.test(err)) return `${codex ? 'Codex' : 'Claude'} is busy or out of usage right now. Try again soon.`;
  if (/HTTP|open the link|fetch|ENOTFOUND|abort/i.test(err)) return "I couldn't open that link.";
  return err.length < 140 ? err : 'Something went wrong while thinking.';
}

module.exports = { Brain };
