// Per-user memory (AGENTS.md §3.8r): what the user knows, per domain, so lessons are pitched at
// their level. Local JSON file, no Electron, no network, no extra model calls.
// Everything that comes in (renderer, model output, page text) is untrusted: it is type-checked,
// clipped, and prototype keys are refused. Dictionaries are null-prototype objects.

const fs = require('fs');
const path = require('path');

const LEVELS = ['new', 'learning', 'comfortable', 'expert'];
const CENTRE = [12, 37, 62, 87];  // score a level is set to when chosen explicitly
const BOUND = [25, 50, 75];       // boundary between level i and i+1
const HYST = 5;                   // a level changes only when the score passes a boundary by this much

// seeds: distinctive lowercase words for the cold-start keyword guess (whole-word match)
const DOMAINS = [
  { id: 'tech', label: 'Tech & software', seeds: ['software', 'code', 'api', 'javascript', 'python', 'function', 'database', 'server', 'compiler', 'algorithm', 'framework', 'frontend', 'backend', 'git', 'linux', 'browser', 'programming', 'bug'] },
  { id: 'engineering', label: 'Engineering', seeds: ['circuit', 'voltage', 'torque', 'load', 'stress', 'beam', 'thermodynamics', 'turbine', 'mechanical', 'electrical', 'schematic', 'tolerance', 'actuator', 'sensor', 'hydraulic', 'welding', 'cad'] },
  { id: 'law', label: 'Law', seeds: ['court', 'statute', 'contract', 'plaintiff', 'defendant', 'liability', 'tort', 'jurisdiction', 'clause', 'judgment', 'legal', 'verdict', 'constitution', 'attorney', 'appeal', 'precedent', 'negligence', 'breach'] },
  { id: 'health', label: 'Health & medicine', seeds: ['patient', 'disease', 'symptom', 'diagnosis', 'clinical', 'treatment', 'medication', 'surgery', 'infection', 'vaccine', 'doctor', 'therapy', 'anatomy', 'dose', 'syndrome', 'chronic', 'immune'] },
  { id: 'fitness', label: 'Fitness & sport', seeds: ['workout', 'exercise', 'muscle', 'cardio', 'reps', 'squat', 'marathon', 'training', 'stretching', 'protein', 'deadlift', 'endurance', 'athlete', 'yoga', 'gym', 'calories'] },
  { id: 'business', label: 'Business & money', seeds: ['revenue', 'profit', 'market', 'investor', 'stock', 'equity', 'startup', 'budget', 'inflation', 'interest', 'portfolio', 'accounting', 'marketing', 'customers', 'valuation', 'loan', 'tax', 'finance'] },
  { id: 'science', label: 'Science', seeds: ['atom', 'molecule', 'cell', 'energy', 'experiment', 'hypothesis', 'gravity', 'chemical', 'species', 'evolution', 'physics', 'chemistry', 'biology', 'quantum', 'particle', 'ecosystem', 'dna'] },
  { id: 'maths', label: 'Maths & statistics', seeds: ['theorem', 'proof', 'equation', 'integral', 'derivative', 'matrix', 'probability', 'variance', 'algebra', 'geometry', 'calculus', 'vector', 'polynomial', 'lemma', 'statistics', 'regression', 'prime'] },
  { id: 'art', label: 'Art & design', seeds: ['painting', 'colour', 'color', 'canvas', 'sketch', 'typography', 'composition', 'palette', 'illustration', 'sculpture', 'brush', 'layout', 'perspective', 'gallery', 'artist', 'design', 'pigment'] },
  { id: 'music', label: 'Music', seeds: ['melody', 'chord', 'rhythm', 'harmony', 'scale', 'tempo', 'guitar', 'piano', 'song', 'notes', 'bass', 'orchestra', 'composer', 'beat', 'lyrics', 'key signature', 'octave'] },
  { id: 'history', label: 'History & society', seeds: ['empire', 'war', 'revolution', 'dynasty', 'colonial', 'treaty', 'government', 'election', 'ancient', 'medieval', 'century', 'politics', 'democracy', 'society', 'culture', 'monarchy', 'civilization'] },
  { id: 'languages', label: 'Languages', seeds: ['grammar', 'vocabulary', 'verb', 'noun', 'pronunciation', 'tense', 'sentence', 'translation', 'syntax', 'dialect', 'alphabet', 'conjugation', 'linguistics', 'phrase', 'fluent', 'idiom'] },
  { id: 'cooking', label: 'Cooking & food', seeds: ['recipe', 'ingredients', 'bake', 'simmer', 'sauce', 'dough', 'oven', 'flavour', 'flavor', 'roast', 'chef', 'cuisine', 'saute', 'whisk', 'marinade', 'tablespoon', 'boil'] },
  { id: 'teaching', label: 'Teaching & learning', seeds: ['curriculum', 'pedagogy', 'classroom', 'lesson', 'teacher', 'students', 'assessment', 'syllabus', 'tutor', 'homework', 'exam', 'literacy', 'learners', 'education', 'school', 'rubric'] },
  { id: 'general', label: 'Everyday & other', seeds: [] },
];
const DOMAIN_IDS = new Set(DOMAINS.map((d) => d.id));
const LABEL = Object.fromEntries(DOMAINS.map((d) => [d.id, d.label]));

const MAX_TOPICS = 50, MAX_KNOWN = 60, MAX_STRUGGLED = 30, MAX_NOTES = 5, MAX_DOCS = 300, MAX_LOG = 50;
const SEL_TOPICS = 3, SEL_TERMS = 8, SEL_NOTES = 2, BUDGET_CHARS = 240;
const DAY = 86400000, FADE_PERIOD = 30 * DAY, FADE_STEP = 3;
const MAX_LEVEL_LEARNS = 3; // learn lines applied per reply

// words too common to prove a learn line came from the user's own words
const STOP = new Set('the and for are but not you your with from that this what when how why who can does did has have was were will would could should about into than then them they their there here just like some any all out one two its it\'s his her our been being also more most much many very over under again only own same too use used using'.split(' '));
const sigWords = (s) => (String(s || '').toLowerCase().match(/[\p{L}\p{N}_+#]{3,}/gu) || []).filter((w) => !STOP.has(w));

const dict = () => Object.create(null);
const badKey = (k) => k === '__proto__' || k === 'constructor' || k === 'prototype';
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

// Untrusted string → one short line: no quotes, no control chars/newlines, collapsed spaces.
function clean(s, max) {
  if (typeof s !== 'string') return '';
  return s.replace(/["\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
const validDomain = (d) => typeof d === 'string' && DOMAIN_IDS.has(d);
const validLevel = (l) => typeof l === 'string' && LEVELS.includes(l);

// level after a score change, with hysteresis
function levelFor(level, score) {
  let i = Math.max(0, LEVELS.indexOf(level));
  while (i < 3 && score >= BOUND[i] + HYST) i++;
  while (i > 0 && score <= BOUND[i - 1] - HYST) i--;
  return LEVELS[i];
}
// lowest score a topic may fade to, given the level the user set
const floorFor = (explicit) => (validLevel(explicit) ? [0, ...BOUND][LEVELS.indexOf(explicit)] : 0);

// ---- parse "meta domain=law" / "learn topic="mens rea" status=known" lines ----------------------
// Returns null unless the line (optional leading "+" or "- ") starts with meta/learn.
function parseMemoryLine(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^(?:\+|-\s)\s*/, '');
  const m = /^(meta|learn)(?:\s+|$)/.exec(s);
  if (!m) return null;
  const out = {};
  const re = /([A-Za-z_][\w-]*)=("((?:[^"\\]|\\.)*)"|\S*)/g;
  const rest = s.slice(m[0].length);
  let a;
  while ((a = re.exec(rest))) {
    const key = a[1];
    if (badKey(key) || key === 'do') continue;
    out[key] = a[3] !== undefined ? a[3].replace(/\\(["\\])/g, '$1') : a[2];
  }
  out.do = m[1];
  return out;
}

// ---- state validation (used on load and undo) ------------------------------------------------
function cleanDomain(d, defLevel) {
  const level = validLevel(d?.level) ? d.level : defLevel;
  const o = {
    level,
    score: clamp(num(d?.score, CENTRE[LEVELS.indexOf(level)]), 0, 100),
    explicit: validLevel(d?.explicit) ? d.explicit : null,
    focus: clean(d?.focus, 40),
    topics: dict(), known: dict(), struggled: dict(), notes: [],
    seen: num(d?.seen, 0),
  };
  if (d && typeof d.topics === 'object' && d.topics) {
    for (const k of Object.keys(d.topics)) {
      const t = d.topics[k], name = clean(k, 40);
      if (!name || badKey(name) || !t || typeof t !== 'object' || Object.keys(o.topics).length >= MAX_TOPICS) continue;
      const tl = validLevel(t.level) ? t.level : level;
      o.topics[name] = { level: tl, score: clamp(num(t.score, CENTRE[LEVELS.indexOf(tl)]), 0, 100), explicit: validLevel(t.explicit) ? t.explicit : null, seen: num(t.seen, 0) };
    }
  }
  if (d && typeof d.known === 'object' && d.known) {
    for (const k of Object.keys(d.known)) { const n = clean(k, 40).toLowerCase(); if (n && !badKey(n) && Object.keys(o.known).length < MAX_KNOWN) o.known[n] = num(d.known[k], 0); }
  }
  if (d && typeof d.struggled === 'object' && d.struggled) {
    for (const k of Object.keys(d.struggled)) { const n = clean(k, 40).toLowerCase(); if (n && !badKey(n) && Object.keys(o.struggled).length < MAX_STRUGGLED) o.struggled[n] = Math.max(1, Math.floor(num(d.struggled[k], 1))); }
  }
  if (Array.isArray(d?.notes)) for (const n of d.notes) { const c = clean(n, 60); if (c && o.notes.length < MAX_NOTES) o.notes.push(c); }
  return o;
}

function freshState() {
  return { v: 1, enabled: true, onboarded: false, profile: { about: '', language: '' }, defaultLevel: 'learning', domains: dict(), docs: dict(), log: [] };
}

function cleanState(raw) {
  const s = freshState();
  if (!raw || typeof raw !== 'object') return s;
  if (typeof raw.enabled === 'boolean') s.enabled = raw.enabled;
  if (typeof raw.onboarded === 'boolean') s.onboarded = raw.onboarded;
  if (validLevel(raw.defaultLevel)) s.defaultLevel = raw.defaultLevel;
  s.profile.about = clean(raw.profile?.about, 80);
  s.profile.language = clean(raw.profile?.language, 20);
  if (raw.domains && typeof raw.domains === 'object') {
    for (const id of DOMAIN_IDS) if (Object.prototype.hasOwnProperty.call(raw.domains, id) && raw.domains[id] && typeof raw.domains[id] === 'object') s.domains[id] = cleanDomain(raw.domains[id], s.defaultLevel);
  }
  if (raw.docs && typeof raw.docs === 'object') {
    const keys = Object.keys(raw.docs).slice(-MAX_DOCS);
    for (const k of keys) if (k.length <= 200 && !badKey(k) && validDomain(raw.docs[k])) s.docs[k] = raw.docs[k];
  }
  if (Array.isArray(raw.log)) {
    for (const e of raw.log.slice(-MAX_LOG)) {
      if (e && typeof e.id === 'string' && typeof e.text === 'string' && e.u && typeof e.u === 'object') s.log.push({ id: e.id.slice(0, 40), text: e.text.slice(0, 200), at: num(e.at, 0), u: e.u });
    }
  }
  return s;
}

// least-recently-seen key of a dict of {seen} objects, optionally filtered
function oldest(d, filter) {
  let best = null, bs = Infinity;
  for (const k of Object.keys(d)) {
    if (filter && !filter(d[k])) continue;
    if (d[k].seen < bs) { bs = d[k].seen; best = k; }
  }
  return best;
}
const findKey = (d, name) => { const l = name.toLowerCase(); return Object.keys(d).find((k) => k.toLowerCase() === l) ?? null; };

// ---- Memory ------------------------------------------------------------------------------------
class Memory {
  /**
   * @param {string} filePath  e.g. <userData>/memory.json (parent dir is created on save)
   * @param {{ now?: () => number }} [opts]  injectable clock for tests
   */
  constructor(filePath, opts = {}) {
    this.file = filePath;
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this._seq = 0;
    this._learnCount = 0;
    this._replyDomain = null;
    this.s = this._load();
  }

  get enabled() { return this.s.enabled; }
  get onboarded() { return this.s.onboarded; }

  // ---- persistence: corrupt/missing → fresh; saves are atomic (tmp file + rename) and never throw
  _load() {
    try { return cleanState(JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { return freshState(); }
  }
  _save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.s));
      fs.renameSync(tmp, this.file);
    } catch { /* disk problems must never crash a lesson */ }
  }

  // ---- read path ----------------------------------------------------------------------------
  /** Pick the domain, matching topics/terms and notes for this request → { domain, topics, lines } */
  select({ text, question, docKey } = {}) {
    const s = this.s, on = s.enabled;
    const lower = ((typeof text === 'string' ? text : '') + ' ' + (typeof question === 'string' ? question : '')).toLowerCase();
    const words = new Set(lower.match(/[\p{L}\p{N}_+#]+/gu) || []);
    const WORD = /^[\p{L}\p{N}_+#]+$/u, FIRST = /^[\p{L}\p{N}_+#]+/u;
    // single word: set lookup; multi-word/odd names: cheap first-word check, then includes
    const has = (name) => {
      if (WORD.test(name)) return words.has(name) || words.has(name + 's');
      const f = FIRST.exec(name);
      return f ? words.has(f[0]) && lower.includes(name) : lower.includes(name);
    };

    // 1. domain: saved for this doc → keyword guess (≥2 hits, best wins) → general
    let domain = null, unknown = false;
    if (on && typeof docKey === 'string' && validDomain(s.docs[docKey])) domain = s.docs[docKey];
    if (!domain) {
      let bestN = 1;
      domain = 'general';
      for (const d of DOMAINS) {
        let n = 0;
        for (const w of d.seeds) if (has(w)) n++;
        const sd = on && s.domains[d.id];
        if (sd) for (const dd of [sd.topics, sd.known, sd.struggled]) for (const k of Object.keys(dd)) if (has(k.toLowerCase())) n++;
        if (n > bestN) { bestN = n; domain = d.id; }
      }
      // Nothing found locally: when the user has domains saved, let the model name it in line 1
      // (meta domain=) and pick the level from the LEVELS list instead of guessing 'general'.
      unknown = on && bestN === 1 && Object.keys(s.domains).length > 0;
    }

    const dom = on && !unknown ? s.domains[domain] : null;
    if (dom) this._fade(dom);
    const level = dom ? dom.level : s.defaultLevel;
    const aud = unknown ? [] : ['domain=' + domain, 'level=' + level];
    if (unknown) {
      const mine = Object.keys(s.domains).sort((a, b) => s.domains[b].seen - s.domains[a].seen).slice(0, 8);
      if (!mine.includes('general')) mine.push('general');
      aud.push('domain=? (line 1 must be meta domain=<id>; use that domain\'s level) LEVELS: ' + mine.map((id) => id + '=' + (s.domains[id] ? s.domains[id].level : s.defaultLevel)).join(' '));
    }
    if (!unknown && dom?.focus) aud.push('focus=' + q(dom.focus));
    if (s.profile.about) aud.push('about=' + q(s.profile.about));

    const topics = [];  // [name, level]
    let known = [], struggled = [], notes = [];
    if (dom) {
      topics.push(...Object.keys(dom.topics).filter((k) => has(k.toLowerCase())).sort((a, b) => dom.topics[b].seen - dom.topics[a].seen).slice(0, SEL_TOPICS).map((k) => [k, dom.topics[k].level]));
      struggled = Object.keys(dom.struggled).filter(has).slice(0, SEL_TERMS);
      known = Object.keys(dom.known).filter(has).slice(0, SEL_TERMS - struggled.length);
      notes = dom.notes.slice(-SEL_NOTES);
    }

    // render; if over budget drop notes, then terms, then topics (the AUDIENCE line is always kept)
    const render = () => {
      const lines = ['AUDIENCE: ' + aud.join(' ')];
      if (topics.length) lines.push('TOPICS: ' + topics.map(([n, l]) => q(n) + '=' + l).join(', '));
      const kt = [];
      if (known.length) kt.push('KNOWS: ' + known.join(', '));
      if (struggled.length) kt.push('STRUGGLED: ' + struggled.join(', '));
      if (kt.length) lines.push(kt.join(' | '));
      if (notes.length) lines.push('NOTES: ' + notes.join('; '));
      return lines;
    };
    let lines = render();
    while (lines.join('\n').length > BUDGET_CHARS && (notes.length || known.length || struggled.length || topics.length)) {
      if (notes.length) notes.pop();
      else if (known.length) known.pop();
      else if (struggled.length) struggled.pop();
      else topics.pop();
      lines = render();
    }
    return { domain, topics: topics.map(([n]) => n), lines, unknown };
  }

  // lazy fading: a topic unused for 30 days loses 3 score per 30 days, never below its explicit level
  _fade(dom) {
    const now = this.now();
    let changed = false;
    for (const k of Object.keys(dom.topics)) {
      const t = dom.topics[k];
      const periods = Math.floor((now - t.seen) / FADE_PERIOD);
      if (periods <= 0) continue;
      t.score = Math.max(floorFor(t.explicit), t.score - FADE_STEP * periods);
      t.seen += periods * FADE_PERIOD;
      t.level = levelFor(t.level, t.score);
      changed = true;
    }
    if (changed) this._save();
  }

  // ---- write path: lines the model emits, and local signals -----------------------------------
  /** Call once at the start of every reply: resets the 3-learn-lines cap and the reply's domain. */
  beginReply() { this._learnCount = 0; this._replyDomain = null; }

  /**
   * Apply one intercepted line (a parseMemoryLine() result, or the raw string) → changes[].
   * `meta` always applies (even cached); `learn` needs userAsked, is skipped when cached,
   * and only the first 3 per reply (see beginReply) count.
   */
  applyLine(step, { docKey, userAsked, cached, question } = {}) {
    if (typeof step === 'string') step = parseMemoryLine(step);
    if (!step || typeof step !== 'object' || !this.s.enabled) return [];
    if (step.do === 'meta') {
      if (!validDomain(step.domain)) return [];
      this._replyDomain = step.domain;
      if (typeof docKey === 'string' && docKey && docKey.length <= 200 && !badKey(docKey)) {
        delete this.s.docs[docKey];                 // re-insert so it counts as newest
        this.s.docs[docKey] = step.domain;
        const keys = Object.keys(this.s.docs);
        for (let i = 0; i < keys.length - MAX_DOCS; i++) delete this.s.docs[keys[i]];
        this._save();
      }
      return [];
    }
    if (step.do !== 'learn' || cached || !userAsked || this._learnCount >= MAX_LEVEL_LEARNS) return [];
    const dId = validDomain(step.domain) ? step.domain
      : this._replyDomain || (typeof docKey === 'string' && validDomain(this.s.docs[docKey]) ? this.s.docs[docKey] : 'general');

    let r = null;
    const topic = clean(step.topic, 40), term = clean(step.term, 40).toLowerCase(), note = clean(step.note, 60);
    // I-8: a topic named after its own domain adds nothing
    const lt = topic.toLowerCase();
    if (topic && (lt === dId || lt === LABEL[dId].toLowerCase())) return [];
    // Gate: a claim must be traceable to the user's own words. `question` = the user's question or
    // chat text; when a caller does not pass one (undefined) the gate is off (old behaviour).
    if (typeof question === 'string') {
      const uw = new Set(sigWords(question));
      const traced = (v) => sigWords(v).some((w) => uw.has(w));
      if (topic && !traced(topic)) return [];
      if (!topic && term && !traced(term)) return [];
      if (!topic && !term && note && (question.match(/[\p{L}\p{N}]+/gu) || []).length < 4) return [];
    }
    if (topic && !badKey(topic) && validLevel(step.level)) r = this._learnTopic(dId, topic, step.level);
    else if (topic && !badKey(topic) && step.signal === 'fluent') r = this._event(dId, topic, 5);
    else if (term && !badKey(term) && (step.status === 'known' || step.status === 'struggled')) r = this._learnTerm(dId, term, step.status);
    else if (note) r = this._learnNote(dId, note);
    if (!r) return [];
    this._learnCount++;
    return r;
  }

  /** User/UI signals: kind = tooSimple | tooHard | doubt | lessonDone → changes[] */
  signal(kind, { domain, topic } = {}) {
    if (!this.s.enabled) return [];
    const dId = validDomain(domain) ? domain : 'general';
    const name = typeof topic === 'string' ? clean(topic, 40) : '';
    if (kind === 'tooSimple') return this._shift(dId, name, +1);
    if (kind === 'tooHard') return this._shift(dId, name, -1);
    if (kind === 'doubt') return this._event(dId, name, -1, true);
    if (kind === 'lessonDone') return this._event(dId, name, 4, true);
    return [];
  }

  _dom(id) {
    return this.s.domains[id] || (this.s.domains[id] = cleanDomain({ level: this.s.defaultLevel, seen: this.now() }, this.s.defaultLevel));
  }
  // what undo needs: previous domain scalars + previous topic (JSON), null = did not exist
  _capture(id, topic) {
    const d = this.s.domains[id];
    const u = { d: id, dp: d ? JSON.stringify({ level: d.level, score: d.score, explicit: d.explicit, focus: d.focus }) : null };
    if (topic) { u.t = topic; u.tp = d && d.topics[topic] ? JSON.stringify(d.topics[topic]) : null; }
    return u;
  }
  // log visible changes (undoable) and save
  _finish(u, texts) {
    const out = texts.map((text) => ({ id: this.now().toString(36) + '-' + (++this._seq), text: '🧠 Memory updated: ' + text, at: this.now() }));
    for (const c of out) this.s.log.push({ ...c, u });
    this.s.log = this.s.log.slice(-MAX_LOG);
    this._save();
    return out;
  }
  // move a domain's score; true if its level changed
  _bump(dom, delta) {
    dom.score = clamp(dom.score + delta, 0, 100);
    const l = levelFor(dom.level, dom.score);
    const ch = l !== dom.level;
    dom.level = l;
    return ch;
  }
  _addTopic(dom, name, t) {
    if (Object.keys(dom.topics).length >= MAX_TOPICS) {
      // prune: least recently seen topic at the domain level without an explicit level, else any non-explicit, else any
      const k = oldest(dom.topics, (x) => x.level === dom.level && !x.explicit) ?? oldest(dom.topics, (x) => !x.explicit) ?? oldest(dom.topics);
      if (k !== null) delete dom.topics[k];
    }
    dom.topics[name] = t;
  }
  _newTopic(dom, level, explicit) {
    return { level, score: CENTRE[LEVELS.indexOf(level)], explicit, seen: this.now() };
  }

  // learn topic="X" level=L → explicit level for that topic
  _learnTopic(dId, name, level) {
    // restating the level the AUDIENCE line already shows (this topic's, or the domain's for a new
    // topic) is not news: ignore it, log nothing, create nothing
    const d0 = this.s.domains[dId], k0 = d0 ? findKey(d0.topics, name) : null;
    if ((k0 !== null ? d0.topics[k0].level : d0 ? d0.level : this.s.defaultLevel) === level) return [];
    const u = this._capture(dId, name), dom = this._dom(dId), now = this.now();
    const key = findKey(dom.topics, name) ?? name, old = dom.topics[key];
    const texts = [];
    if (old) {
      const delta = CENTRE[LEVELS.indexOf(level)] - old.score;
      if (old.level !== level) texts.push(key + ' → ' + level);
      Object.assign(old, { level, score: CENTRE[LEVELS.indexOf(level)], explicit: level, seen: now });
      if (this._bump(dom, delta / 2)) texts.push(LABEL[dId] + ' → ' + dom.level);
    } else {
      this._addTopic(dom, name, this._newTopic(dom, level, level));
      texts.push(name + ' → ' + level);
    }
    dom.seen = now;
    return this._finish(u, texts);
  }
  // topic event (delta on the topic if it exists, half of it on the domain); createTopic false = never create
  _event(dId, name, delta, existingOnly = false) {
    const u = this._capture(dId, name || null), dom = this._dom(dId), now = this.now();
    const key = name ? findKey(dom.topics, name) : null;
    const texts = [];
    let t = key !== null ? dom.topics[key] : null;
    if (!t && name && !existingOnly) {
      t = this._newTopic(dom, dom.level, null);
      this._addTopic(dom, name, t);
      texts.push(name + ' → ' + t.level);
    }
    if (t) {
      t.score = clamp(t.score + delta, 0, 100);
      const l = levelFor(t.level, t.score);
      if (l !== t.level && !texts.length) texts.push((key ?? name) + ' → ' + l);
      t.level = l; t.seen = now;
      if (this._bump(dom, delta / 2)) texts.push(LABEL[dId] + ' → ' + dom.level);
    } else if (this._bump(dom, delta)) texts.push(LABEL[dId] + ' → ' + dom.level);
    dom.seen = now;
    return this._finish(u, texts);
  }
  // Too simple (+1) / too hard (-1): that topic (or the domain) moves a level, explicit
  _shift(dId, name, dir) {
    const u = this._capture(dId, name || null), dom = this._dom(dId), now = this.now();
    const key = name ? findKey(dom.topics, name) : null;
    const target = key !== null ? dom.topics[key] : dom;
    const i = LEVELS.indexOf(target.level) + dir;
    if (i < 0 || i > 3) return [];
    const old = target.score;
    Object.assign(target, { level: LEVELS[i], score: CENTRE[i], explicit: LEVELS[i], seen: now });
    const texts = [(key ?? LABEL[dId]) + ' → ' + LEVELS[i]];
    if (target !== dom && this._bump(dom, (CENTRE[i] - old) / 2)) texts.push(LABEL[dId] + ' → ' + dom.level);
    dom.seen = now;
    return this._finish(u, texts);
  }
  // terms are silent: stored, but no chip
  _learnTerm(dId, term, status) {
    const dom = this._dom(dId), now = this.now();
    if (status === 'known') {
      delete dom.struggled[term];
      dom.known[term] = now;
      if (Object.keys(dom.known).length > MAX_KNOWN) delete dom.known[Object.keys(dom.known).reduce((a, b) => (dom.known[a] <= dom.known[b] ? a : b))];
    } else {
      delete dom.known[term];
      dom.struggled[term] = (dom.struggled[term] || 0) + 1;
      if (Object.keys(dom.struggled).length > MAX_STRUGGLED) {
        const ks = Object.keys(dom.struggled).filter((k) => k !== term);
        delete dom.struggled[ks.reduce((a, b) => (dom.struggled[a] <= dom.struggled[b] ? a : b))];
      }
    }
    dom.seen = now;
    this._save();
    return [];
  }
  _learnNote(dId, note) {
    const u = this._capture(dId, null), dom = this._dom(dId);
    u.note = note;
    if (dom.notes.some((n) => n.toLowerCase() === note.toLowerCase())) return [];
    dom.notes.push(note);
    if (dom.notes.length > MAX_NOTES) dom.notes.shift();
    dom.seen = this.now();
    return this._finish(u, ['noted “' + note + '”']);
  }

  /** Revert one logged change → true if it was found and reverted */
  undo(changeId) {
    const i = this.s.log.findIndex((e) => e.id === changeId);
    if (i < 0) return false;
    const u = this.s.log[i].u;
    // Out-of-order undo is refused (simplest safe choice): the snapshot restores the domain's
    // scalars (and a whole-profile snapshot restores everything), so reverting an older change
    // would also wipe a later change on the same domain. Only the latest change per domain can go.
    // (entries of the same change share one snapshot and do not count as "later")
    const mine = JSON.stringify(u);
    if (this.s.log.slice(i + 1).some((e) => (u.all || e.u.all || e.u.d === u.d) && JSON.stringify(e.u) !== mine)) return false;
    this.s.log = this.s.log.filter((e) => JSON.stringify(e.u) !== mine); // the whole change batch goes
    try {
      if (u.all) {
        const old = cleanState(JSON.parse(u.all));
        this.s.domains = old.domains; this.s.profile = old.profile; this.s.onboarded = old.onboarded; this.s.defaultLevel = old.defaultLevel;
      } else if (validDomain(u.d)) {
        if (u.dp === null) delete this.s.domains[u.d];
        else {
          const dom = this.s.domains[u.d] || this._dom(u.d), p = JSON.parse(u.dp);
          const c = cleanDomain(p, this.s.defaultLevel);
          Object.assign(dom, { level: c.level, score: c.score, explicit: c.explicit, focus: c.focus });
          if (typeof u.t === 'string' && !badKey(u.t)) {
            if (u.tp === null) delete dom.topics[u.t];
            else dom.topics[u.t] = cleanDomain({ topics: { [u.t]: JSON.parse(u.tp) } }, c.level).topics[u.t];
          }
          if (typeof u.note === 'string') dom.notes = dom.notes.filter((n) => n !== u.note);
        }
      }
    } catch { /* bad log entry: drop it */ }
    this._save();
    return true;
  }

  // ---- onboarding & panel --------------------------------------------------------------------
  /** First-run setup: picks [{domain, level, focus}] + about → one change */
  onboard({ picks, about } = {}) {
    const before = JSON.stringify({ domains: this.s.domains, profile: this.s.profile, onboarded: this.s.onboarded, defaultLevel: this.s.defaultLevel });
    for (const p of Array.isArray(picks) ? picks.slice(0, 15) : []) {
      if (!p || !validDomain(p.domain) || !validLevel(p.level)) continue;
      const dom = this._dom(p.domain);
      Object.assign(dom, { level: p.level, score: CENTRE[LEVELS.indexOf(p.level)], explicit: p.level, focus: clean(p.focus, 40) || dom.focus || '', seen: this.now() });
    }
    if (typeof about === 'string') this.s.profile.about = clean(about, 80); // no field = keep the saved one
    this.s.onboarded = true;
    return this._finish({ all: before }, ['set up your profile']);
  }
  skipOnboarding() { this.s.onboarded = true; this._save(); }

  /** Everything the memory panel shows */
  snapshot() {
    const s = this.s;
    return {
      enabled: s.enabled, onboarded: s.onboarded, about: s.profile.about, defaultLevel: s.defaultLevel,
      levels: LEVELS.slice(), allDomains: DOMAINS.map(({ id, label }) => ({ id, label })),
      domains: DOMAINS.filter((d) => s.domains[d.id]).sort((a, b) => a.label.localeCompare(b.label)).map((d) => {
        const x = s.domains[d.id];
        return {
          id: d.id, label: d.label, level: x.level, explicit: x.explicit, focus: x.focus,
          topics: Object.keys(x.topics).map((name) => ({ name, level: x.topics[name].level })),
          known: Object.keys(x.known).sort((a, b) => x.known[b] - x.known[a]),
          struggled: Object.keys(x.struggled),
          notes: x.notes.slice(),
        };
      }),
    };
  }

  /** Panel edits; anything invalid is a no-op. Returns snapshot(). */
  edit(op) {
    const s = this.s;
    if (!op || typeof op !== 'object') return this.snapshot();
    const dom = validDomain(op.domain) ? s.domains[op.domain] : null;
    switch (op.op) {
      case 'setLevel':
        if (!validLevel(op.level) || !validDomain(op.domain)) break;
        if (typeof op.topic === 'string' && op.topic) {
          const k = dom ? findKey(dom.topics, op.topic) : null;
          if (k !== null) Object.assign(dom.topics[k], { level: op.level, score: CENTRE[LEVELS.indexOf(op.level)], explicit: op.level, seen: this.now() });
        } else Object.assign(this._dom(op.domain), { level: op.level, score: CENTRE[LEVELS.indexOf(op.level)], explicit: op.level });
        break;
      case 'addDomain':
        if (validDomain(op.domain) && validLevel(op.level)) Object.assign(this._dom(op.domain), { level: op.level, score: CENTRE[LEVELS.indexOf(op.level)], explicit: op.level });
        break;
      case 'removeTopic': { const k = dom && typeof op.topic === 'string' ? findKey(dom.topics, op.topic) : null; if (k !== null) delete dom.topics[k]; break; }
      case 'removeTerm':
        if (dom && typeof op.term === 'string') { const t = clean(op.term, 40).toLowerCase(); delete dom.known[t]; delete dom.struggled[t]; }
        break;
      case 'removeNote': if (dom && Number.isInteger(op.index) && op.index >= 0 && op.index < dom.notes.length) dom.notes.splice(op.index, 1); break;
      case 'removeDomain':
        if (dom) {
          delete s.domains[op.domain];
          for (const k of Object.keys(s.docs)) if (s.docs[k] === op.domain) delete s.docs[k];
        }
        break;
      case 'setAbout': if (typeof op.about === 'string') s.profile.about = clean(op.about, 80); break;
      case 'setFocus': if (dom && typeof op.focus === 'string') dom.focus = clean(op.focus, 40); break;
      case 'setEnabled': if (typeof op.on === 'boolean') s.enabled = op.on; break;
      default: return this.snapshot();
    }
    this._save();
    return this.snapshot();
  }

  /** Wipe everything (back to first-run) */
  forget() {
    this.s = freshState();
    this._save();
  }
}

// quote a value only when it has spaces or separators
function q(v) { return /[\s,;|=]/.test(v) ? '"' + v + '"' : v; }

module.exports = { Memory, DOMAINS, LEVELS, parseMemoryLine };
