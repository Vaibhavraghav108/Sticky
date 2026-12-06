// Growth: the stickman gets better for THIS user the more they use it (owner: "it should keep
// growing with the user, like Hermes"). The pattern: a user model (brain/memory.js: levels per
// field), skills that are learned from experience and reused (here: recipes), and learning from
// what happened (here: how each lesson ended). Three rules from AGENTS.md:
//   - no extra Claude calls: everything is learned from what already happens, so cost stays flat;
//   - local only: <userData>/growth.json, never synced, facts only (never lesson text);
//   - visible, never silent: every change is a chip with Undo (same chips as memory).
//
// What it keeps:
//   lessons  a short journal: question (≤80 chars), domain, how it ended (finished / stopped and
//            how far), Go deeper or not, which learned recipes it used. ≤200, oldest dropped.
//   recipes  moves Claude defined in a lesson (`recipe NAME …` … `end`). A move is kept only
//            if the user watched that lesson to the end (the quality gate); later lessons get the
//            ones that match their words under YOUR RECIPES, so Claude can reuse them in 1 line.
//   prefs    pace=short when the user keeps stopping long lessons; deep per domain when they keep
//            pressing Go deeper. The user can undo either (an override sticks).
//
// What it adds to the user message (hints()): ASKED BEFORE / PACE / PREFERS / YOUR RECIPES lines,
// only when they apply (usually none or one line, ≤ ~60 tokens with recipes).

const fs = require('fs');
const path = require('path');

const MAX_LESSONS = 200;
const MAX_RECIPES = 40;
const MAX_OFFER = 2;      // recipes offered per lesson (fewer = less for Haiku to weigh, I-15)
const BATCH = 3;          // watched lessons per move call: one small call learns from 3 lessons
const BATCH_LINES = 60;   // script lines per lesson sent to that call
const MAX_LOG = 50;
const DAY = 86400000;
const WATCHED = 0.85;     // played this much of a lesson = watched to the end
const STOPPED_EARLY = 0.6;

// Engine actions and built-in recipe names a learned recipe may not shadow.
const RESERVED = new Set(('spawn despawn walk run jump pose point face say think write text token box icon arrow ' +
  'highlight cross circle pickup drop throw set move shoot fall rise fly hold measure shock shake draw remove clear ' +
  'wait together title send zoom table lookup closeup wide mood row group attack act links bars grid vector ' +
  'example_move battle trade journey growth cycle meta learn recipe end mark pluck scroll page note underline march charge fight build eat').split(' '));

const STOP = new Set(('a an the and or of to in on at for is are was were be how what why does do did can could ' +
  'it its this that these those with from by as into about explain me my i you your please tell show work works ' +
  'happen happens like just').split(' '));
const words = (s) => [...new Set(String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
  .filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ies)$/, 'y').replace(/s$/, '')))];
const similar = (a, b) => {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  // The shorter question inside the longer one counts ("how does a bank queue work?" vs the
  // same with more words), but a single shared word never does.
  if (n < 2 && Math.min(A.size, B.size) > 1) return n / Math.max(A.size, B.size);
  return n / Math.min(A.size, B.size);
};
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

// Parse one `recipe NAME params` … `end` block written by Claude. null = not usable.
function parseBlock(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines[lines.length - 1] === 'end') lines.pop();
  const head = lines[0] || '';
  const m = head.match(/^recipe\s+([a-z_]{3,30})(\s.*)?$/i);
  if (!m) return null;
  const name = m[1].toLowerCase();
  if (RESERVED.has(name)) return null;
  const descLine = lines.find((l) => l.startsWith('|'));
  const body = lines.slice(1).filter((l) => !l.startsWith('|') && !/^recipe\s/i.test(l));
  if (body.length < 2 || body.length > 12) return null;
  if (body.some((l) => /^\+?\s*(title|clear|zoom|meta|learn|say|think)\b/.test(l))) return null; // moves, not scenes or speech
  // Every line must be key=value after its action (`walk {person} to {desk}` would not play).
  const TOK = /("(?:[^"\\]|\\.)*"|\S)+/g;
  if (body.some((l) => (l.replace(/^\+?\s*(\[[^\]]*\]\s*)?/, '').match(TOK) || []).slice(1).some((t) => !t.includes('=')))) return null;
  // A move must be general: at least one {param} in its lines (else it's one lesson replayed).
  if (!body.some((l) => /\{[a-z_]+[^}]*\}/i.test(l))) return null;
  const params = (m[2] || '').trim();
  const desc = clip(descLine ? descLine.slice(1) : '', 90);
  return { name, params, desc, lines: body, text: [`recipe ${name}${params ? ` ${params}` : ''}`, `| ${desc}`, ...body].join('\n') };
}

class Growth {
  constructor(file, { now = () => Date.now() } = {}) {
    this.file = file;
    this.now = now;
    this.s = { v: 1, lessons: [], recipes: {}, prefs: { pace: null, deep: {} }, overrides: { pace: false, deep: {} }, log: [] };
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (raw && raw.v === 1) this.s = { ...this.s, ...raw, prefs: { ...this.s.prefs, ...raw.prefs }, overrides: { ...this.s.overrides, ...raw.overrides } };
    } catch (e) { if (e?.code !== 'ENOENT') console.warn('[growth] cannot read growth.json, starting fresh:', e?.message || e); }
    this.open = new Map(); // lessonId → { pending: [recipe], used: Set } while a lesson plays
    this.seq = 0;
    // Watched lessons waiting for the move call (memory only: lesson text is never saved).
    this.batch = []; // [{ lines, q, domain }]
  }

  // --- before a lesson -----------------------------------------------------------------------
  /**
   * A new lesson is about to be asked. Returns { id, lines, recipesText, changes }.
   * lines go into the user message; recipesText (learned recipes offered) goes to the renderer.
   */
  prepare({ question = '', text = '', domain = 'general', deeper = false } = {}) {
    const now = this.now();
    const q = clip(question || String(text).slice(0, 80), 80);
    const id = `L${now.toString(36)}${++this.seq}`;
    const lines = [];
    const changes = [];

    // Asked this before (and the lesson didn't help enough to remember it)? Explain it another way.
    const prev = q && this.s.lessons.slice().reverse().find((l) => now - l.at < 60 * DAY && similar(l.q, q) >= 0.7);
    if (prev && !deeper) {
      const days = Math.max(0, Math.round((now - prev.at) / DAY));
      lines.push(`ASKED BEFORE: "${prev.q}" ${days === 0 ? 'today' : `${days} day${days > 1 ? 's' : ''} ago`}`);
      changes.push(this.change(`🔁 You asked this before: I'll explain it a different way`, null));
    }
    // Shorter lessons: the DEPTH line itself changes (Haiku ignored a separate PACE line).
    const pace = this.s.prefs.pace === 'short' && !this.s.overrides.pace && !deeper ? 'short' : null;
    if (this.s.prefs.deep[domain] && !this.s.overrides.deep[domain] && !deeper) lines.push(`PREFERS: deep (this user often asks to go deeper in ${domain}: show the inner parts)`);

    // Learned recipes that CLEARLY match this lesson: 2+ shared words, or a word of the move's own
    // name ("queue" for queue_served). The field alone never counts. A weak offer made Haiku stop
    // and weigh it: first line ~2 s → 7-8 s (I-15).
    const qw = new Set(words(`${q} ${String(text).slice(0, 2000)}`));
    const offer = Object.entries(this.s.recipes)
      .map(([name, r]) => {
        const shared = r.words.filter((w) => qw.has(w));
        const named = words(name.replace(/_/g, ' ')).some((w) => qw.has(w));
        return { name, r, strong: shared.length >= 2 || named, hit: shared.length + (named ? 1 : 0) + (r.domain === domain && domain !== 'general' ? 0.5 : 0) };
      })
      .filter((o) => o.strong)
      .sort((a, b) => b.hit - a.hit || b.r.uses - a.r.uses)
      .slice(0, MAX_OFFER);
    if (offer.length) {
      lines.push('YOUR RECIPES (moves this user has seen; use one when it fits):');
      for (const { name, r } of offer) lines.push(`${name}${r.params ? ` ${r.params}` : ''}   ${r.desc}`);
    }
    this.open.set(id, { q, domain, deeper: !!deeper, pending: [], used: new Set(), offered: new Set(offer.map((o) => o.name)), at: now });
    this.save();
    return { id, lines, pace, recipesText: offer.map((o) => o.r.text).join('\n\n'), changes: changes.filter(Boolean) };
  }

  // --- while it plays ------------------------------------------------------------------------
  setDomain(id, domain) { const L = this.open.get(id); if (L && domain) L.domain = String(domain); }

  // Claude defined a move in this lesson. Returns the parsed recipe (the renderer needs its
  // text now, to play it) or null. It is only KEPT if the lesson is watched to the end.
  define(id, block) {
    const r = parseBlock(block);
    const L = this.open.get(id);
    if (!r || !L) return r;
    if (!L.pending.some((p) => p.name === r.name)) L.pending.push(r);
    return r;
  }

  // A line of the script: does it use a learned recipe?
  noteLine(id, line) {
    const L = this.open.get(id);
    if (!L) return;
    const name = String(line).replace(/^\+\s*/, '').split(/\s/)[0].toLowerCase();
    if (this.s.recipes[name] || L.pending.some((p) => p.name === name)) L.used.add(name);
  }

  // --- after it ends -------------------------------------------------------------------------
  /**
   * outcome: { stopped: bool, played: 0..1 }. Returns changes[] (chips).
   * Watched to the end → its new moves are kept, used moves count up. Stopped early → noted;
   * twice in the last four → lessons get shorter (pace). Go deeper twice in a field → deeper there.
   */
  finish(id, { stopped = false, played = 1 } = {}) {
    const L = this.open.get(id);
    if (!L) return [];
    this.open.delete(id);
    const now = this.now();
    const p = Math.max(0, Math.min(1, Number(played) || 0));
    const watched = !stopped || p >= WATCHED;
    const outcome = watched ? 'finished' : 'stopped';
    this.lastFinished = { watched, q: L.q, domain: L.domain };
    this.s.lessons.push({ at: now, q: L.q, domain: L.domain, outcome, played: Math.round(p * 100) / 100, deeper: L.deeper, used: [...L.used] });
    this.s.lessons = this.s.lessons.slice(-MAX_LESSONS);
    const changes = [];

    if (watched) {
      // Claude writes the move after the lesson (writing it first made Haiku plan: first line
      // 2 s → 12-18 s), so it isn't called yet; the gates are: watched to the end + it parses.
      for (const r of L.pending) changes.push(...this.keep(r, L));
      for (const name of L.used) {
        const r = this.s.recipes[name];
        if (r && !L.pending.some((x) => x.name === name)) { r.uses++; r.lastUsed = now; }
      }
      this.capRecipes();
    }

    // Pace: stopped early in 2 of the last 4 lessons → shorter lessons; 3 watched in a row → back.
    const last = this.s.lessons.slice(-4);
    const early = last.filter((l) => l.outcome === 'stopped' && l.played < STOPPED_EARLY).length;
    if (this.s.prefs.pace !== 'short' && early >= 2 && !this.s.overrides.pace) {
      this.s.prefs.pace = 'short';
      changes.push(this.change("🐢 You often stop long lessons: I'll keep them shorter", { op: 'pace', was: null }));
    } else if (this.s.prefs.pace === 'short' && this.s.lessons.slice(-3).length === 3 && this.s.lessons.slice(-3).every((l) => l.outcome === 'finished')) {
      this.s.prefs.pace = null;
      changes.push(this.change('🐇 You watch whole lessons again: back to full length', { op: 'pace', was: 'short' }));
    }
    // Go deeper twice in the last 10 lessons of a field → that field gets deeper lessons.
    const dom = L.domain;
    if (L.deeper && dom && dom !== 'general' && !this.s.prefs.deep[dom] && !this.s.overrides.deep[dom]) {
      const n = this.s.lessons.slice(-10).filter((l) => l.deeper && l.domain === dom).length;
      if (n >= 2) {
        this.s.prefs.deep[dom] = true;
        changes.push(this.change(`🔍 You like going deeper in ${dom}: I'll show more of the inside`, { op: 'deep', domain: dom }));
      }
    }
    this.save();
    return changes.filter(Boolean);
  }

  // Keep a move (parsed recipe) learned from a lesson. Returns changes[].
  keep(r, { q = '', domain = 'general' } = {}) {
    const now = this.now();
    if (this.s.recipes[r.name]) { this.s.recipes[r.name].uses++; this.s.recipes[r.name].lastUsed = now; return []; }
    // The same lines under another name: not a new move.
    const body = r.lines.join('\n');
    if (Object.values(this.s.recipes).some((x) => x.text.split('\n').slice(2).join('\n') === body)) return [];
    this.s.recipes[r.name] = { text: r.text, params: r.params, desc: r.desc, domain, words: words(`${r.name.replace(/_/g, ' ')} ${r.desc} ${q}`).slice(0, 12), uses: 1, made: now, lastUsed: now, from: q };
    this.capRecipes();
    this.save();
    return [this.change(`📘 Learned a new move: ${r.name.replace(/_/g, ' ')}${r.desc ? ` (${r.desc})` : ''}`, { op: 'dropRecipe', name: r.name })];
  }

  // The move a separate small call made from a lesson the user watched (brain.learnMove).
  learn(block, lesson = this.lastFinished) {
    if (!lesson?.watched) return [];
    const r = parseBlock(block);
    return r ? this.keep(r, lesson) : [];
  }

  // Batching: instead of one move call after every watched lesson (~$0.0005 each, as much as a
  // whole lesson with the prompt cache warm), scripts wait here and one call reads 3 of them.
  queueForMove({ lines, q = '', domain = 'general' } = {}) {
    if (!Array.isArray(lines) || lines.length < 8) return false;
    const clean = lines.filter((l) => !/^\+?\s*(meta|learn)\b/.test(l)).slice(0, BATCH_LINES);
    this.batch.push({ lines: clean, q, domain });
    this.batch = this.batch.slice(-BATCH);
    return true;
  }
  batchReady() { return this.batch.length >= BATCH; }
  takeBatch() { const b = this.batch; this.batch = []; return b; }

  // The reply of the batched move call: optional `from N` (which script, 1-based), then the move.
  learnFromBatch(reply, batch) {
    if (!reply || !Array.isArray(batch) || !batch.length) return [];
    const m = String(reply).match(/^\s*from\s+(\d+)/im);
    const r = parseBlock(String(reply).replace(/^\s*from\s+\d+\s*$/im, ''));
    if (!r) return [];
    let lesson = batch[(m ? Number(m[1]) : 0) - 1];
    if (!lesson) { // no or a bad `from`: the lesson sharing most words with the move
      const rw = new Set(words(`${r.name.replace(/_/g, ' ')} ${r.desc}`));
      lesson = batch.map((b) => ({ b, n: words(b.q).filter((w) => rw.has(w)).length })).sort((a, b) => b.n - a.n)[0].b;
    }
    return this.keep(r, lesson);
  }

  takenNames() { return Object.keys(this.s.recipes); }

  // Lesson ended without the app knowing how (window closed, a new lesson replaced it).
  abandon(id) { this.open.delete(id); }

  // A conversation was deleted: its questions leave the lesson journal (I-110). keys come from
  // Threads.footprint (lower case, 90 characters); the journal keeps 80.
  forgetQuestions(keys = []) {
    const known = new Set(keys.map((k) => String(k).slice(0, 80)));
    const before = this.s.lessons.length;
    this.s.lessons = this.s.lessons.filter((l) => !known.has(String(l.q || '').replace(/\s+/g, ' ').trim().slice(0, 80).toLowerCase()));
    const n = before - this.s.lessons.length;
    if (n) this.save();
    return n;
  }

  // --- tidy (start-up): drop moves nobody used for 60 days, keep the list small ---------------
  tidy() {
    const now = this.now();
    let n = 0;
    for (const [name, r] of Object.entries(this.s.recipes)) {
      if (r.uses <= 1 && now - (r.lastUsed || r.made) > 60 * DAY) { delete this.s.recipes[name]; n++; }
    }
    // Same lines under two names: keep the more used one.
    const seen = new Map();
    for (const [name, r] of Object.entries(this.s.recipes)) {
      const key = r.text.split('\n').slice(2).join('\n');
      const other = seen.get(key);
      if (other) {
        const keep = this.s.recipes[other].uses >= r.uses ? other : name;
        const drop = keep === name ? other : name;
        this.s.recipes[keep].uses += this.s.recipes[drop].uses;
        delete this.s.recipes[drop];
        seen.set(key, keep);
        n++;
      } else seen.set(key, name);
    }
    this.capRecipes();
    if (n) this.save();
    return n;
  }

  capRecipes() {
    const list = Object.entries(this.s.recipes);
    if (list.length <= MAX_RECIPES) return;
    list.sort((a, b) => (a[1].uses - b[1].uses) || ((a[1].lastUsed || 0) - (b[1].lastUsed || 0)));
    for (const [name] of list.slice(0, list.length - MAX_RECIPES)) delete this.s.recipes[name];
  }

  // --- chips + undo --------------------------------------------------------------------------
  change(text, undo) {
    const c = { id: `g-${this.now().toString(36)}-${++this.seq}`, text, at: this.now(), ...(undo ? {} : { noUndo: true }) };
    if (undo) { this.s.log.push({ ...c, undo }); this.s.log = this.s.log.slice(-MAX_LOG); }
    return c;
  }

  undo(changeId) {
    const i = this.s.log.findIndex((e) => e.id === changeId);
    if (i < 0) return false;
    const { undo } = this.s.log[i];
    this.s.log.splice(i, 1);
    if (undo.op === 'dropRecipe') delete this.s.recipes[undo.name];
    if (undo.op === 'pace') { this.s.prefs.pace = undo.was; if (undo.was === null) this.s.overrides.pace = true; }
    if (undo.op === 'deep') { delete this.s.prefs.deep[undo.domain]; this.s.overrides.deep[undo.domain] = true; }
    this.save();
    return true;
  }

  // For a panel / tests.
  snapshot() {
    return {
      lessons: this.s.lessons.length,
      recipes: Object.entries(this.s.recipes).map(([name, r]) => ({ name, desc: r.desc, uses: r.uses, domain: r.domain })),
      prefs: this.s.prefs,
      last: this.s.lessons.slice(-5),
    };
  }

  forget() {
    this.s = { v: 1, lessons: [], recipes: {}, prefs: { pace: null, deep: {} }, overrides: { pace: false, deep: {} }, log: [] };
    this.open.clear();
    this.save();
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.s));
      fs.renameSync(tmp, this.file);
    } catch (e) { console.warn('[growth] save failed:', e.message); }
  }
}

module.exports = { Growth, parseBlock, similar, words };
