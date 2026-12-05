// Lesson quality check (I-72): scores a whiteboard script WITHOUT any AI call, so every
// lesson can be measured for free. It answers one question: does the board SHOW the idea,
// or does the stickman mostly TALK while things sit still?
//
// The score is a heuristic for comparing prompt/engine changes on the same questions
// (tools/lesson-bench.js), not a judgement of correctness. Rules:
//   - talk lines: say, think, write, text (words on the board)
//   - change lines: something moves, transforms or is computed (walk, send, set, scan…);
//     a recipe call counts as change (it expands into actions)
//   - static lines: things appear (icon, box, grid, arrow, picture reveals…)
// Flags per scene: "talky" (more than 2 talk lines per change line), "still" (less than one
// real change), plus whole-lesson flags for rebuilt objects (photo, photo2,
// photo3: a fresh copy each scene instead of one world) and picture-reveal-heavy lessons.
// Measured, not scored (so bench scores stay comparable): bubbles over the level's word limit,
// objects written out again with the same id in a later scene (a title clears the board, but any
// line that names the id brings it back, so the full line is wasted output), objects nothing
// refers to again, and spoken lines that only repeat their bubble (voice on: output for nothing).

const TALK = new Set(['say', 'think', 'write', 'text']);
const CHANGE = new Set([
  'walk', 'run', 'jump', 'move', 'fly', 'send', 'throw', 'pickup', 'hold', 'drop', 'lookup', 'set',
  'bars', 'links', 'scan', 'reduce', 'swap', 'compare', 'attack', 'act', 'fall', 'rise', 'shock', 'zoom', 'closeup',
  'battle', 'trade', 'journey', 'growth', 'cycle', 'shoot', 'flow', 'molecule', 'model3d', 'part3d', 'glow', 'angle', 'cut', 'explode', 'spin', 'view',
]);
// `set` only rewrites a value in place: the eye barely notices, so it counts a quarter.
const WEAK = { set: 0.25 };
// Not part of the picture: metadata and control lines.
const IGNORE = new Set(['meta', 'learn', 'memo', 'board', 'wait', 'end', 'wide', 'clear', 'remove', 'despawn', 'mood', 'pose', 'anim', 'face', 'point']);

// Bubble word limits per LEVEL (prompt.js AUDIENCE_RULES).
const SAY_MAX = { new: 12, learning: 12, comfortable: 14, expert: 16 };
// Lines that make a named thing on the board.
const MAKES = /^(icon|box|token|spawn|grid|vector|row|table|bars|note|picture|photo|model3d|molecule)$/;
const wordsOf = (t) => String(t || '').toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
// A spoken line that adds (almost) nothing to its bubble: at most 3 new words.
function echoes(text, speak) {
  const bubble = new Set(wordsOf(text));
  const said = wordsOf(speak);
  return said.length > 0 && said.filter((w) => !bubble.has(w)).length <= 3;
}

const KV = /([A-Za-z_]\w*)=("(?:[^"\\]|\\.)*"|\S+)/g;

// Minimal line reader: action word and key=value pairs. JSON steps use "do".
function readLine(raw) {
  let line = String(raw || '').trim();
  if (!line || /^(#|\/\/|```|\|)/.test(line)) return null;
  line = line.replace(/^\+\s*/, '');
  if (line.startsWith('{')) {
    try { const s = JSON.parse(line); return s?.do ? { action: String(s.do).toLowerCase(), args: s } : null; } catch { return null; }
  }
  const action = (line.match(/^([A-Za-z_][\w-]*)/) || [])[1];
  if (!action) return null;
  const args = {};
  for (const m of line.matchAll(KV)) args[m[1]] = m[2].replace(/^"|"$/g, '');
  // Bare id after the action (icon photo kind=…).
  const bare = line.slice(action.length).trim().match(/^([A-Za-z_][\w-]*)(?=\s|$)/);
  if (bare && !args.id) args.id = bare[1];
  return { action: action.toLowerCase(), args };
}

/**
 * @param {string[]} lines  script lines as the model wrote them (meta/learn are skipped)
 * @param {{ recipes?: string[], level?: string }} [opts]  extra recipe names that count as change
 *   (learned recipes); the learner's LEVEL (new|learning|comfortable|expert) for bubble length
 */
function checkLesson(lines, { recipes = [], level = 'learning' } = {}) {
  const sayMax = SAY_MAX[level] || SAY_MAX.learning;
  let longSays = 0, echoed = 0;
  const made = new Map(); // id → { scene, at (line index) } for the measured unused/remade counts
  const remade = new Set();
  const read = [];
  const change = new Set([...CHANGE, ...recipes.map((r) => String(r).toLowerCase())]);
  const scenes = [];
  let scene = null;
  const newScene = (title) => { scene = { title, talk: 0, change: 0, weight: 0, shown: 0, reveals: 0 }; scenes.push(scene); };
  const firstSeen = new Map(); // id → scene index where it was made
  const rebuilt = [];
  let inCode = false, total = 0, talk = 0, changes = 0, reveals = 0, words = 0;
  // The teacher as a character (measured, not scored): different feelings shown, and lines where
  // me takes part in the story (carries, walks it, acts) instead of only talking about it.
  const moods = new Set();
  let meActs = 0;
  let mySays = 0, spoken = 0; // me's says, and how many have a spoken line (speak=, voice on)
  for (const raw of lines || []) {
    const t = String(raw).trim();
    if (/^\+?\s*code\b/.test(t)) inCode = true;
    if (inCode) { if (/^end\b/.test(t)) inCode = false; continue; }
    const r = readLine(t);
    if (r) read.push({ r, scene: scenes.length - (r.action === 'title' ? 0 : 1) });
    if (r && (r.action === 'say' || r.action === 'think') && wordsOf(r.args.text).length > sayMax) longSays++;
    if (r && r.action === 'say' && r.args.speak && echoes(r.args.text, r.args.speak)) echoed++;
    if (r && r.args.mood && /^(me|)$/.test(String(r.args.who ?? 'me'))) moods.add(String(r.args.mood));
    if (r && (r.args.who === 'me' && /^(walk|run|act|pickup|hold|drop|throw|jump|push|pull|fly)$/.test(r.action) || r.args.holder === 'me' || (r.action === 'send' && (r.args.from === 'me' || r.args.to === 'me')))) meActs++;
    if (r && r.action === 'say' && /^(me|)$/.test(String(r.args.who ?? 'me'))) { mySays++; if (r.args.speak) spoken++; }
    if (!r || IGNORE.has(r.action)) continue;
    if (r.action === 'title') { newScene(r.args.text || ''); continue; }
    if (!scene) newScene('');
    total++;
    if (TALK.has(r.action)) {
      talk++; scene.talk++;
      words += String(r.args.text || '').split(/\s+/).filter(Boolean).length;
    } else if (change.has(r.action)) {
      changes++; scene.change++; scene.weight += WEAK[r.action] ?? 1;
    } else if (r.action === 'show') {
      reveals++; scene.reveals++; // a part of a generated picture fades in: a still image
    } else {
      scene.shown++;
    }
    // Rebuilt objects: "photo2" when "photo" was made in an earlier scene.
    const id = r.args.id;
    if (id && /^(icon|box|token|spawn|grid|vector|row|table|bars)$/.test(r.action)) {
      const base = id.replace(/\d+$/, '');
      const si = scenes.length - 1;
      if (base !== id && base.length > 1 && firstSeen.has(base) && firstSeen.get(base) < si) rebuilt.push(id);
      if (!firstSeen.has(id)) firstSeen.set(id, si);
      if (!firstSeen.has(base)) firstSeen.set(base, si);
    }
  }
  // Made again with the same id in a later scene, and made but never named again.
  read.forEach(({ r, scene: si }, i) => {
    const id = r.args.id;
    if (!id || !MAKES.test(r.action)) return;
    if (made.has(id) && made.get(id).scene < si) remade.add(id);
    if (!made.has(id)) made.set(id, { scene: si, at: i });
  });
  const named = (id, from) => read.slice(from + 1).some(({ r }) => Object.entries(r.args).some(([k, v]) => k !== 'text' && k !== 'speak' && String(v).split(/[\s,.;=]+/).includes(id)));
  const unused = [...made].filter(([id, m]) => !named(id, m.at)).map(([id]) => id);
  const flags = [];
  let score = 100;
  scenes.forEach((s, i) => {
    const name = s.title || `scene ${i + 1}`;
    // Set-up before the first title (picture definitions, the board opening) is not a scene.
    if (!s.title && i === 0 && s.talk === 0) return;
    if (s.weight < 1 && s.talk + s.shown + s.reveals > 0) { flags.push(`still: "${name}" (nothing moves or changes)`); score -= 12; }
    else if (s.talk > 2 * s.weight) { flags.push(`talky: "${name}" (${s.talk} talk, ${s.change} change${s.weight < s.change ? `, mostly set` : ''})`); score -= 8; }
  });
  if (rebuilt.length) { flags.push(`rebuilt: ${rebuilt.join(', ')} (same thing made again instead of kept)`); score -= Math.min(20, 5 * rebuilt.length); }
  if (reveals > changes) { flags.push(`picture-heavy: ${reveals} picture reveals vs ${changes} changes`); score -= 10; }
  if (total && talk / total > 0.5) { flags.push(`mostly talk: ${talk}/${total} lines are words`); score -= 10; }
  return {
    lines: total,
    scenes: scenes.length,
    talk,
    change: changes,
    reveals,
    words,
    showRatio: talk ? +(changes / talk).toFixed(2) : changes ? 9 : 0, // change lines per talk line
    rebuilt: rebuilt.length,
    moods: moods.size,
    meActs,
    spoken: mySays ? +(spoken / mySays).toFixed(2) : 0, // share of me's says with a spoken line
    longSays, // says/thinks over the level's word limit
    remade: remade.size, // ids written out again in a later scene (naming them would do)
    unused: unused.length, // things made and never named again (moved, pointed at, shown…)
    echoes: echoed, // spoken lines that only repeat their bubble
    score: Math.max(0, score),
    flags,
  };
}

// A short form for usage.jsonl.
function checkSummary(lines, opts) {
  const c = checkLesson(lines, opts);
  return { score: c.score, scenes: c.scenes, talk: c.talk, change: c.change, reveals: c.reveals, rebuilt: c.rebuilt, moods: c.moods, meActs: c.meActs, flags: c.flags.length, longSays: c.longSays, remade: c.remade, unused: c.unused, echoes: c.echoes };
}

module.exports = { checkLesson, checkSummary };
