// The model library: 3D models the AI built (brain/model3d.js) kept for later lessons, so a heart
// or a jet engine is not written again (~$0.03 to $0.06 and 20 to 30 s each) every time a new
// lesson asks for one. Before this, a model was only cached inside its own lesson's replay.
//
// A model is stored only after the overlay built every part and its free checks found nothing
// wrong (renderer/engine/model3d-check.js, `model3d:report`). A later `model3d make="…"` line
// whose subject matches, and whose parts are all in the stored model, replays it: no AI call,
// the first part at once. The stored code still runs only in the 3D sandbox (D-019): this file
// only reads and writes text. Settings → About → "Forget saved explanations" empties it.
//
// One JSON file per model in <userData>/models/: { version, subject, make, parts, labels, title,
// pieces, at, uses }. The version is MODEL3D_VERSION: a new modeller contract starts afresh.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { MODEL3D_VERSION } = require('./model3d');

const MAX_MODELS = 200; // the oldest unused ones go first

// Words that do not change what is being built: "a jet airliner, cut away to show the engines"
// and "jet airliners" are the same model; how it is shown (cut away, labelled) is the lesson's
// business. Only the words before the first comma or "showing/with/to show…" name the thing.
const STOP = new Set('a an the of and in on for its it simple simplified basic typical detailed 3d model cutaway cut away cross section view inside labelled labeled'.split(' '));
const stem = (w) => (w.length > 4 && /ies$/.test(w) ? `${w.slice(0, -3)}y` : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);
function subjectOf(make) {
  const head = String(make || '').toLowerCase()
    .split(/[,;:(]|\s(?:showing|show|shows|with|that|which|where|so|to|cut|cutaway|opened|open)\s/)[0];
  const words = head.replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter((w) => w && !STOP.has(w)).map(stem);
  return [...new Set(words)].sort().join(' ');
}

// How alike two subjects are: shared words over all words (Jaccard). The modeller words the same
// thing differently from lesson to lesson ("turbofan jet engine", then "high-bypass turbofan jet
// engine": 0.6), while different things share at most a word ("jet engine" and "jet airliner":
// 0.33; "frog heart" and "human heart": 0.33).
function likeness(a, b) {
  const A = new Set(a.split(' ').filter(Boolean)), B = new Set(b.split(' ').filter(Boolean));
  const both = [...A].filter((w) => B.has(w)).length;
  return both / (A.size + B.size - both || 1);
}
const ALIKE = 0.6;

class ModelLibrary {
  constructor(dataDir) {
    this.dir = path.join(dataDir, 'models');
  }

  fileFor(subject, parts) {
    const h = crypto.createHash('sha256').update(`${MODEL3D_VERSION}\n${subject}\n${[...parts].sort().join(',')}`).digest('hex').slice(0, 24);
    return path.join(this.dir, `${h}.json`);
  }

  list() {
    let names = [];
    try { names = fs.readdirSync(this.dir).filter((f) => f.endsWith('.json')); } catch { return []; }
    const out = [];
    for (const f of names) {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8'));
        if (m.version === MODEL3D_VERSION && Array.isArray(m.pieces)) out.push({ ...m, file: path.join(this.dir, f) });
      } catch { /* a broken file is skipped */ }
    }
    return out;
  }

  // The stored model for spec ({ make, parts }) as { model, missing }, or null. A subject alike
  // enough (likeness; the very same one when no parts are asked), and at least half the
  // requested parts in it, by name (two lessons on one thing rarely ask for exactly the
  // same parts: 7 of 8 matched in the first live test). missing = requested parts it lacks,
  // which the modeller then adds (buildModel base). No parts asked: the most complete one.
  find(spec) {
    const subject = subjectOf(spec.make);
    if (!subject) return null;
    const want = spec.parts || [];
    const lacks = (m) => want.filter((p) => !m.parts.includes(p));
    const fits = this.list().filter((m) => (want.length ? likeness(m.subject, subject) >= ALIKE : m.subject === subject) && lacks(m).length <= Math.floor(want.length / 2));
    if (!fits.length) return null;
    // The closest: fewest missing parts, then the most alike subject, then fewest parts the
    // lesson did not ask for, then the most used.
    fits.sort((a, b) => (lacks(a).length - lacks(b).length) || (likeness(b.subject, subject) - likeness(a.subject, subject)) || (a.parts.length - b.parts.length) || ((b.uses || 0) - (a.uses || 0)));
    const m = fits[0];
    try { m.uses = (m.uses || 0) + 1; const { file, ...keep } = m; fs.writeFileSync(file, JSON.stringify(keep)); } catch { /* read-only: still usable */ }
    return { model: m, missing: lacks(m) };
  }

  // The stored pieces a lesson keeps: the requested parts it has, its own extras (a stand), its
  // shared code and paths; parts the lesson did not ask for stay out. Labels: the lesson's.
  static keep(spec, stored) {
    const want = spec.parts.length ? spec.parts : stored.parts;
    return stored.pieces
      .filter((p) => !p.part || want.includes(p.part) || !stored.parts.includes(p.part))
      .map((p) => (p.part && spec.labels[p.part] ? { ...p, label: spec.labels[p.part] } : p));
  }

  // spec: { make, parts, labels, title }; pieces: the modeller's sections ({ common } |
  // { part, label, skin, spin, code } | { path, code }), repaired ones already in place.
  save(spec, pieces) {
    const subject = subjectOf(spec.make);
    const built = pieces.filter((p) => p.part).map((p) => p.part);
    const parts = (spec.parts?.length ? spec.parts : built).filter((p) => built.includes(p));
    if (!subject || !parts.length || (spec.parts?.length && parts.length < spec.parts.length)) return false;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const file = this.fileFor(subject, parts);
      const m = { version: MODEL3D_VERSION, subject, make: String(spec.make).slice(0, 400), parts, labels: spec.labels || {}, title: spec.title || '', pieces, at: Date.now(), uses: 0 };
      fs.writeFileSync(file, JSON.stringify(m));
      this.prune();
      return true;
    } catch (e) { console.warn('[models] not saved:', e?.message || e); return false; }
  }

  prune() {
    const all = this.list();
    if (all.length <= MAX_MODELS) return;
    all.sort((a, b) => (a.uses || 0) - (b.uses || 0) || a.at - b.at);
    for (const m of all.slice(0, all.length - MAX_MODELS)) fs.rmSync(m.file, { force: true });
  }

  clear() {
    let names = [];
    try { names = fs.readdirSync(this.dir); } catch { return; }
    for (const f of names) if (f.endsWith('.json')) fs.rmSync(path.join(this.dir, f), { force: true });
  }
}

// Replays a stored model as if the modeller were writing it: the same events buildModel sends,
// at once and free. Only the requested parts and the stored model's own extras (a stand, a tail
// fin) come: parts it has that the lesson did not ask for stay out. Returns what buildModel's
// `done` gives, so the lesson treats both alike.
function replayModel(spec, stored, { emit, isCancelled } = {}) {
  const send = (ev) => { if (!isCancelled?.()) emit({ type: 'pic', pic: spec.id, m3d: true, ...ev }); };
  const want = spec.parts.length ? spec.parts : stored.parts;
  const pieces = ModelLibrary.keep(spec, stored);
  send({ head: 'm3d', parts: want, title: spec.title || stored.title });
  for (const p of pieces) send(p);
  emit({ type: 'pic', pic: spec.id, m3d: true, done: true, ok: true });
  const res = { ok: true, head: 'm3d', m3d: true, parts: want, pieces, ms: 0, firstPartMs: 0, fromLibrary: true, costUsd: 0 };
  return { cancel: () => {}, done: Promise.resolve(res), pieces, fromLibrary: true };
}

module.exports = { ModelLibrary, replayModel, subjectOf, likeness };
