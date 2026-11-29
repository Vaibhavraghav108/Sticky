// Ready-made body animations: 2,349 moves (dances, gestures, emotions, daily life, acrobatics,
// sport, fighting, ways of walking) from Mascotte Stickman (MIT, assets/moves/LICENSE), built
// into assets/moves.js by tools/build-moves.js. Only the motion is used: our stickman keeps its
// own look and face. 0 tokens: Claude names a move in a word ("anim who=me what=backflip"),
// idle life picks them at random, and everything is matched here, locally.
//
// The data (~1.7 MB) is loaded the first time a move is needed, not at start-up.


let lib = null; // { moves, frames }
let loading = null;

export function loadMoves() {
  if (lib) return Promise.resolve(lib);
  if (!loading) {
    loading = import('../assets/moves.js').then(({ MOVES, DUOS, DATA }) => {
      const bin = atob(DATA);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      lib = { moves: MOVES, duos: DUOS || [], frames: new Int16Array(bytes.buffer) };
      for (const m of MOVES) m.words = words(m.n);
      return lib;
    }).catch((e) => { loading = null; throw e; });
  }
  return loading;
}
export const movesLoaded = () => lib;

const STOP = new Set(['a', 'an', 'the', 'and', 'of', 'his', 'her', 'its', 'in', 'on', 'at', 'to', 'with', 'into', 'up', 'down', 'like', 'from', 'out', 'for', 'some', 'something', 'slow', 'motion']);
const stem = (w) => w.replace(/(ing|es|s)$/, '');
function words(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w && !STOP.has(w)).map(stem);
}

// Words that mean a whole family ("dance" → any dance) or a mood ("celebrate" → a happy move).
const FAMILY_WORDS = {
  dance: 'dance', danc: 'dance', boogie: 'dance', groove: 'dance', party: 'dance',
  gesture: 'gesture', emotion: 'emotion', feel: 'emotion', daily: 'daily', chore: 'daily',
  acrobatic: 'acrobatic', acrobat: 'acrobatic', stunt: 'acrobatic', trick: 'acrobatic', gymnastic: 'acrobatic',
  sport: 'sport', exercise: 'sport', workout: 'sport', train: 'sport',
  fight: 'fight', combat: 'fight', martial: 'fight', karate: 'fight', kungfu: 'fight', attack: 'fight', battle: 'fight',
};
const ALIASES = { // a word Claude may use → words in the move names
  celebrate: 'joy', celebration: 'joy', happy: 'joy', win: 'victory', won: 'victory', yay: 'joy',
  sad: 'sadness', cry: 'cries', idea: 'eureka', aha: 'eureka', relieved: 'relief', bored: 'bored', proud: 'proud', shy: 'shy', confused: 'confused', surprised: 'surprise', scared: 'fear', afraid: 'fear', angry: 'anger', mad: 'anger',
  hello: 'wave', hi: 'wave', bye: 'wave', goodbye: 'wave', greet: 'wave',
  backflip: 'backflip', flip: 'flip', somersault: 'flip', cartwheel: 'cartwheel', handstand: 'handstand',
  bow: 'bow', clap: 'claps', applause: 'applause', laugh: 'laugh', think: 'think', yoga: 'yoga',
  pushup: 'push', 'push-up': 'push', situp: 'sit', punch: 'punch', kick: 'kick',
  sleep: 'sleep', nap: 'nap', eat: 'eat', read: 'read', code: 'code', type: 'type', phone: 'phone',
};

// Score how well a move matches a request; 0 = not at all.
function score(m, want) {
  let n = 0;
  for (const w of want) if (m.words.includes(w)) n += 2;
  if (!n) return 0;
  // Fewer extra words = closer ("Backflip" beats "Front flip + Backflip"); a dance only when a
  // dance is asked for ("wave" means waving, not the "Wave + heels" dance).
  const extra = m.words.length - want.length;
  return n - Math.max(0, extra) * 0.3 - (/slow motion/i.test(m.n) ? 0.6 : 0) - (/\+/.test(m.n) ? 0.4 : 0)
    - (m.f === 'dance' && !want.some((w) => w.startsWith('danc')) ? 1 : 0);
}

/**
 * Find a move for a word or phrase ("backflip", "happy dance", "wave", "fight").
 * Returns a move or null. Picks at random among the best matches, so it doesn't repeat.
 */
export function findMove(what, { exclude = null } = {}) {
  if (!lib) return null;
  const raw = words(what);
  if (!raw.length) return null;
  const want = raw.map((w) => stem(ALIASES[w] || w));
  const pool = lib.moves.filter((m) => !m.m && m.f !== 'land' && m.f !== 'getup' && m.f !== 'stand' && m !== exclude);
  let best = [], top = 0;
  for (const m of pool) {
    const s = score(m, want);
    if (s > top) top = s;
    if (s > 0) best.push([m, s]);
  }
  // Among the closest matches (within a hair of the best), pick one at random.
  best = best.filter(([, s]) => s >= top - 0.15).map(([m]) => m);
  if (best.length && top > 0.5) return best[Math.floor(Math.random() * Math.min(best.length, 12))];
  const fam = raw.map((w) => FAMILY_WORDS[w]).find(Boolean);
  return fam ? pickMove({ [fam]: 1 }, { exclude }) : null;
}

/** A random move from the families given as weights, e.g. { dance: 1, gesture: 2 }. */
export function pickMove(weights, { exclude = null, maxSeconds = 9, noProps = false } = {}) {
  if (!lib) return null;
  const fams = Object.entries(weights).filter(([, w]) => w > 0);
  let r = Math.random() * fams.reduce((s, [, w]) => s + w, 0);
  let fam = fams[fams.length - 1]?.[0];
  for (const [f, w] of fams) { if ((r -= w) <= 0) { fam = f; break; } }
  const pool = lib.moves.filter((m) => m.f === fam && !m.m && m !== exclude && m.d * (m.t || 1) <= maxSeconds && (!noProps || !m.o || SYMBOLS.has(m.o)));
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

/** The two-player moves (32): { n, dist, a, b, say, end, sounds, random?, dance? }. */
export const duoList = () => lib?.duos || [];
/** One side of a duo as a move the player can play. */
export const duoSide = (d, side) => ({ n: d.n, f: 'duo', d: d[side].d, t: 1, s: d[side].s, c: d[side].c });

// Categories people can ask for (right-click → "Show me something fun"), chosen by the prop a
// move uses or by its family. Also used by idle life so these show up often enough.
const KINDS = {
  sword: (m) => m.o === 'epee',
  ball: (m) => ['ballonpied', 'ballonmain', 'ballontir', 'ballonroule', 'ballonjongle'].includes(m.o),
  laser: (m) => ['rayon', 'boule', 'onde', 'aura'].includes(m.o),
  archery: (m) => ['arc', 'shuriken', 'javelot'].includes(m.o),
  sports: (m) => ['corde', 'raquette', 'club', 'haltere', 'cerceau', 'barre', 'planche'].includes(m.o),
  martial: (m) => m.f === 'fight' && !m.o,
  acrobatics: (m) => m.f === 'acrobatic' && !m.o,
  dance: (m) => m.f === 'dance',
};
export const FUN_KINDS = Object.keys(KINDS);
/** A random move of one of those categories ('surprise' = any of them). */
export function pickKind(kind, { exclude = [] } = {}) {
  if (!lib) return null;
  const k = KINDS[kind] ? kind : FUN_KINDS[Math.floor(Math.random() * FUN_KINDS.length)];
  const pool = lib.moves.filter((m) => KINDS[k](m) && !m.m && m.d * (m.t || 1) <= 9 && !exclude.includes(m.n));
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

/** The library's own landing ('land'), getting up from lying down ('getup') and stands. */
export function baseMove(kind) { return lib?.moves.find((m) => m.f === kind) || null; }

const SYMBOLS = new Set(['note', 'exclam', 'question', 'heart', 'zzz']);

// The face that goes with a move, from its name (and family).
const MOOD_WORDS = [
  [/joy|happy|cheer|celebrat|victory|hooray|laugh|giggl|snigger|delight|yes!|thumbs up|kiss|love|heart|proud|excited/i, 'happy'],
  [/sad|cries|crying|sob|tears|sulk|disappoint/i, 'sad'],
  [/anger|angry|furious|rage|stomps|tantrum/i, 'angry'],
  [/fear|scared|trembl|afraid|panic|dodges|startled|surprise|shock|gasp/i, 'surprised'],
  [/think|ponder|wonder|hesitat|doubt|chin/i, 'think'],
  [/confus|shrug|disgust|puzzl|lost/i, 'confused'],
  [/sleep|nap|yawn|tired/i, 'sleep'],
  [/ouch|hurt|pain|stubs|bumps|chilli/i, 'ouch'],
  [/idea|eureka|aha/i, 'aha'],
];
export function moodFor(m) {
  for (const [re, mood] of MOOD_WORDS) if (re.test(m.n)) return mood;
  if (m.f === 'dance' || m.f === 'acrobatic') return 'happy';
  if (m.f === 'fight') return 'angry';
  return null;
}

/** Play a move on an actor (loads the library if needed). Returns when it ends. */
export async function playMove(actor, m, opts = {}) {
  const { frames } = await loadMoves();
  return actor.playMove(m, frames, { mood: moodFor(m), ...opts });
}
