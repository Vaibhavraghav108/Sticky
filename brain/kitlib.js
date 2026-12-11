// The kit lesson library (D-032 step 4): kit lessons that played well are kept, and a later
// question about the same thing, worded differently, replays one at once with no AI call. The
// exact-match cache (brain/index.js) only knows the very same question and settings.
//
// What counts as "the same thing": the question's content words (question words, articles and
// "explain / tell me" dropped, plurals folded) are all among the stored question's words (a lesson
// is never offered for a word it did not cover: "why does the heart pump blood fast?" is not
// "how does the heart pump blood?") and share at least ALIKE of all words (Jaccard), at the same
// depth and audience level, written for the same kit code. Only plain questions: a lesson
// about selected text, a file, or a follow-up in a conversation depends on more than its words.
// Stored as one JSON file in <userData>; local only, like the lesson cache.
const fs = require('fs');
const path = require('path');

const MAX_LESSONS = 300;
const ALIKE = 0.75;
const STOP = new Set(('a an the of and or in on at for to from by with into its it this that these those is are was were be been being do does did done ' +
  'how why what when where which who whom whose can could would should will shall may might must ' +
  'i me my we our you your please explain explained explaining tell show teach help understand know learn about ' +
  'work works working worked happen happens really actually exactly simply simple basically').split(' '));
const stem = (w) => (w.length > 4 && /ies$/.test(w) ? `${w.slice(0, -3)}y` : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);

// "How does the heart pump blood?" -> "blood heart pump"
function wordsOf(question) {
  const words = String(question || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/)
    .filter((w) => w && !STOP.has(w)).map(stem).filter((w) => !STOP.has(w));
  return [...new Set(words)].sort().join(' ');
}

function likeness(a, b) {
  const A = new Set(a.split(' ').filter(Boolean)), B = new Set(b.split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  const both = [...A].filter((w) => B.has(w)).length;
  return both / (A.size + B.size - both);
}

// Every word of `asked` is among the words of `stored`.
function covers(stored, asked) {
  const S = new Set(stored.split(' ').filter(Boolean));
  return asked.split(' ').filter(Boolean).every((w) => S.has(w));
}

class KitLibrary {
  constructor(dataDir, kitVersion) {
    this.file = path.join(dataDir, 'kit-library.json');
    this.kitVersion = String(kitVersion || '');
    this.lessons = null; // loaded on first use
  }

  load() {
    if (this.lessons) return this.lessons;
    try {
      const all = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      // Lessons written for another kit may call parts that changed: they are not kept.
      this.lessons = (Array.isArray(all?.lessons) ? all.lessons : []).filter((l) => l && l.kit === this.kitVersion && Array.isArray(l.lines) && l.words);
    } catch { this.lessons = []; }
    return this.lessons;
  }

  save() {
    const tmp = `${this.file}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify({ lessons: this.lessons }));
      fs.renameSync(tmp, this.file);
    } catch (e) { console.log('[kitlib] not saved:', e.message); }
  }

  // { lesson, likeness } for the closest stored lesson about the same thing, or null.
  find({ question, depth, level }) {
    const words = wordsOf(question);
    if (!words) return null;
    let best = null;
    for (const l of this.load()) {
      if (l.depth !== depth || l.level !== level) continue;
      const k = covers(l.words, words) ? likeness(words, l.words) : 0;
      if (k >= ALIKE && (!best || k > best.likeness || (k === best.likeness && l.at > best.lesson.at))) best = { lesson: l, likeness: k };
    }
    return best;
  }

  // Keep a lesson that played well. One per subject (same words, depth, level): the newer wins.
  add({ question, depth, level, lines }) {
    const words = wordsOf(question);
    if (!words || !Array.isArray(lines) || !lines.length) return null;
    const lessons = this.load().filter((l) => !(l.words === words && l.depth === depth && l.level === level));
    const lesson = { id: `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, q: String(question).slice(0, 200), words, depth, level, kit: this.kitVersion, lines, at: Date.now(), plays: 0 };
    lessons.push(lesson);
    // Full: the least played (then oldest) go first.
    lessons.sort((a, b) => (b.plays - a.plays) || (b.at - a.at));
    this.lessons = lessons.slice(0, MAX_LESSONS);
    this.save();
    return lesson;
  }

  played(id) {
    const l = this.load().find((x) => x.id === id);
    if (!l) return;
    l.plays = (l.plays || 0) + 1;
    this.save();
  }

  // Settings → Clear saved explanations.
  clear() {
    this.lessons = [];
    try { fs.rmSync(this.file, { force: true }); } catch (e) { console.log('[kitlib] not cleared:', e.message); }
  }

  // A stored lesson that broke (the overlay fell back to the engine): never offered again.
  remove(id) {
    const before = this.load().length;
    this.lessons = this.lessons.filter((l) => l.id !== id);
    if (this.lessons.length !== before) this.save();
  }
}

// Is a kit lesson that played on stage good enough to keep (main.js 'lesson-outcome')? Watched
// to the end, at least 3 kit steps, and no step that failed, warned about a missing object
// (`K: tween needs an object and props`) or lost code lines to the parser: a drawing with its cup
// and straw missing was kept and replayed for reworded questions (UI review R-3, 2026-12-11).
function kitKeepable(o) {
  if (!o || o.stopped || !o.ended) return false;
  if ((Number(o.kitFails) || 0) > 0 || (Number(o.kitWarned) || 0) > 0 || (Number(o.skipped) || 0) > 0) return false;
  return (Number(o.kitSteps) || 0) >= 3;
}

module.exports = { KitLibrary, wordsOf, likeness, covers, ALIKE, kitKeepable };
