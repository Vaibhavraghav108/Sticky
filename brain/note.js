// The THREAD SO FAR note: what a follow-up hears of the conversation, within a fixed budget
// (docs/working/short-term-memory.md, M3). The newest turns go in full. Older ones shrink to a
// line each plus the exact values they carried. Everything is taken from the saved turns without
// an AI call, so it cannot drift from them and a deleted conversation leaves nothing behind.
// Pure functions: the same turns and question always give the same note.

const { tokens, normalize, isRecap } = require('./retrieval');

const NOTE_TOKENS = 1250;   // the whole note: what was 5,000 characters before M3
const RECENT_TOKENS = 900;  // newest turns in full; what they leave unused goes to older facts
const RECAP_RECENT = 450;   // "everything we studied" wants the whole timeline more than the end
const FULL_MEMO = 260;
const FULL_SAID = 420;

const UNFINISHED = { stopped: 'stopped before the answer finished', failed: 'the answer failed', asked: 'not answered yet' };
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const cost = (s) => tokens(s) + 1;

const words = (s) => normalize(s).match(/[\p{L}\p{M}\p{N}_.]*[\p{L}\p{M}\p{N}_]/gu) || [];

// Haiku writes nearly the same memo on every follow-up (I-107). A memo is repeated in the note
// only when it brings a new number or mostly new words.
function freshMemos(turns) {
  const seen = new Set();
  return turns.map((x) => {
    const list = words(x.memo).filter((w) => w.length > 2 || /\d/.test(w));
    if (!list.length) return String(x.memo || '');
    const unseen = list.filter((w) => !seen.has(w));
    const keep = unseen.some((w) => /\d/.test(w)) || unseen.length / list.length >= 0.5;
    for (const w of list) seen.add(w);
    return keep ? x.memo : '';
  });
}

const asked = (x) => (x.kind === 'screen' ? 'circled part' : x.kind || 'question');
const full = (x, i, memo) => [
  `[${i + 1}] ${asked(x)}: ${clip(x.q, 200) || '(no words, just "explain")'}`,
  memo ? `    it showed: ${clip(memo, FULL_MEMO)}` : '',
  x.said ? `    you said: ${clip(x.said, FULL_SAID)}` : '',
  x.cards ? `    on cards: ${clip(x.cards, FULL_SAID)}` : '',
  x.board ? '    (you explained it on the whiteboard)' : '',
  UNFINISHED[x.status] ? `    (${UNFINISHED[x.status]})` : '',
].filter(Boolean).join('\n');

// One line for an older turn, about `width` characters.
// Without a memo the answer's first words name the topic: "explain this" alone says nothing.
const line = (x, i, memo, width) => {
  const about = memo || String(x.said || '').split(' / ')[0];
  const q = clip(x.q, Math.max(20, Math.round(width * (about ? 0.4 : 1)))) || 'explain';
  return `[${i + 1}] ${x.kind === 'screen' ? 'circled: ' : ''}${q}${about ? `: ${clip(about, Math.max(24, width - q.length))}` : ''}${UNFINISHED[x.status] ? ` (${UNFINISHED[x.status]})` : ''}`;
};

// A line for every older question, narrower as there are more of them. Only when even narrow
// lines do not fit are some left out, spread evenly, the first and the newest always kept.
function timeline(older, memos, budget) {
  for (const width of [170, 120, 90, 64, 44]) {
    const lines = older.map((x, i) => line(x, i, memos[i], width));
    if (lines.reduce((a, l) => a + cost(l), 0) <= budget) return lines;
  }
  const lines = older.map((x, i) => line(x, i, memos[i], 44));
  for (let n = lines.length - 1; n > 1; n--) {
    const some = Array.from({ length: n }, (_, k) => lines[Math.round(k * (lines.length - 1) / (n - 1))]);
    if (some.reduce((a, l) => a + cost(l), 0) <= budget) return [...some, `(${lines.length - n} other questions not listed)`];
  }
  return lines.slice(0, 1);
}

// A number with the word after it ("14 seconds"): what makes a detail worth writing again.
const figures = (s) => normalize(s).match(/\p{N}[\p{N}.]*(?:\s*[\p{L}\p{M}]{1,3})?/gu) || [];

// Pieces of what was shown or answered that carry a number the note does not have yet: the
// details a short line loses.
function values(older, already, budget) {
  const per = older.map((x) => [x.memo, x.said, x.cards].join(' / ')
    .split(/ \/ | \| |;\s|(?<=[.!?।])\s+/)
    .map((p) => clip(p, 90))
    .filter((p) => figures(p).length));
  const seen = new Set(figures(already));
  // One from each turn before a second from any, so early turns are not crowded out.
  const picked = [];
  let used = 0;
  for (let round = 0; per.some((p) => p.length > round); round++) {
    per.forEach((p, i) => {
      if (p.length <= round) return;
      const found = figures(p[round]);
      const entry = `[${i + 1}] ${p[round]}`;
      if (found.every((f) => seen.has(f)) || used + cost(entry) > budget) return;
      for (const f of found) seen.add(f);
      used += cost(entry);
      picked.push({ i, round, entry });
    });
  }
  return picked.sort((a, b) => a.i - b.i || a.round - b.round).map((p) => p.entry);
}

/** turns: oldest first. Returns the lines for the request ([] for a new conversation). */
function threadNote(turns, question = '') {
  if (!turns?.length) return [];
  // No times in here: the message must stay the same for the same conversation, so a repeat
  // replays from the cache for free.
  const head = `THREAD SO FAR (this conversation, oldest first; ${turns.length} earlier ${turns.length === 1 ? 'question' : 'questions'}):`;
  const memos = freshMemos(turns);
  const parts = turns.map((x, i) => full(x, i, memos[i]));
  const all = parts.reduce((a, p) => a + cost(p), 0);
  if (all <= NOTE_TOKENS) return [head, ...parts];
  const limit = isRecap(question) ? RECAP_RECENT : RECENT_TOKENS;
  let from = parts.length - 1; // the newest turn always goes in full
  let used = cost(parts[from]);
  while (from > 0 && used + cost(parts[from - 1]) <= limit) used += cost(parts[--from]);
  const recent = parts.slice(from);
  if (!from) return [head, ...recent];
  const room = Math.max(NOTE_TOKENS - RECENT_TOKENS, NOTE_TOKENS - used) - 30; // 30: the two headings
  const older = turns.slice(0, from);
  const lines = timeline(older, memos, Math.round(room * 0.65));
  const left = room - lines.reduce((a, l) => a + cost(l), 0);
  const facts = values(older, lines.join('\n'), left);
  return [
    head,
    'EARLIER, IN SHORT ([n] = which question):',
    ...lines,
    ...(facts.length ? [`EXACT DETAILS FROM EARLIER: ${facts.join('; ')}`] : []),
    'LATEST, IN FULL:',
    ...recent,
  ];
}

module.exports = { threadNote, freshMemos, NOTE_TOKENS, RECENT_TOKENS };
