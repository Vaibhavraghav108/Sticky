// node --test brain/prompt.test.mjs   (no AI: the prompts are static text)
// One system prompt per answer form (I-101), the language line (I-97), the photo example (I-86).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('./prompt.js');

test('a quick answer\'s prompt leaves out the board, recipes, pictures and photos', () => {
  const q = P.systemFor({ answer: 'quick' }).text;
  for (const board of ['RECIPES:', 'HOW TO EXPLAIN ON THE WHITEBOARD', 'YOUR OWN PICTURES', 'REAL PICTURES', 'EXAMPLE (whiteboard', 'table id rows=']) assert.ok(!q.includes(board), board);
  for (const kept of ['note id=n1', 'CODE (quick answer', 'THIS CONVERSATION', 'meta domain=', 'model3d id make=', 'molecule id name=', 'LANGUAGE:']) assert.ok(q.includes(kept), kept);
  assert.ok(q.length < P.SYSTEM_PROMPT.length * 0.45, `${q.length} vs ${P.SYSTEM_PROMPT.length}`);
  // The spoken-teacher rules only with the voice on.
  assert.ok(!q.includes('ME TALKS LIKE A TEACHER'));
  assert.ok(P.systemFor({ answer: 'quick', voice: true }).text.includes('ME TALKS LIKE A TEACHER'));
});

test('a whiteboard prompt carries pictures and photos only when they are on', () => {
  const fast = P.systemFor({ answer: 'board', photos: true }).text;
  assert.ok(fast.includes('HOW TO EXPLAIN ON THE WHITEBOARD') && fast.includes('RECIPES:') && fast.includes('REAL PICTURES'));
  assert.ok(!fast.includes('YOUR OWN PICTURES'));
  assert.ok(!P.systemFor({ answer: 'board' }).text.includes('REAL PICTURES'));
  assert.ok(P.systemFor({ answer: 'board', pictures: true, photos: true }).text.includes('YOUR OWN PICTURES'));
  assert.ok(!fast.includes('QUICK EXAMPLE'));
});

test('Circle prompts add the screen rules; quick Circle has no board line', () => {
  const q = P.systemFor({ answer: 'quick', screen: true });
  const b = P.systemFor({ answer: 'board', screen: true, photos: true });
  assert.ok(q.text.includes('CIRCLE MODE') && b.text.includes('CIRCLE MODE'));
  assert.ok(!q.text.includes('board   (ONLY when ANSWER: board)'));
  assert.ok(b.text.includes('FIRST animate the page itself'));
  assert.match(q.version, /^s2-/);
});

test('versions: static per variant, desktop ones start with v (My lessons), all different', () => {
  const vs = ['quick', 'board', 'auto'].map((answer) => P.systemFor({ answer, photos: true }).version);
  assert.ok(vs.every((v) => /^v\d/.test(v)));
  assert.equal(new Set(vs).size, 3);
  assert.equal(P.systemFor({ answer: 'quick' }).version, P.systemFor({ answer: 'quick' }).version);
  for (const v of [{ answer: 'quick' }, { answer: 'board', photos: true, pictures: true }]) {
    const t = P.systemFor(v).text;
    assert.ok(!/\d{4}-\d{2}-\d{2}/.test(t), 'no dates in a cached prompt');
  }
});

test('the photo example names no real subject (it was copied word for word)', () => {
  const t = P.systemFor({ answer: 'board', photos: true }).text;
  const line = t.split('\n').find((l) => l.startsWith('photo id=ph1'));
  assert.ok(line && !/heart/i.test(line), line);
});

test('Hinglish questions get a LANGUAGE line and a last-line reminder; others do not', () => {
  assert.equal(P.languageOf('photosynthesis samjhao simple mein'), 'Hinglish');
  assert.equal(P.languageOf('aur oxygen kahan se aati hai?'), 'Hinglish');
  for (const q of ['How does a binary search work?', 'que es la fotosintesis', 'what is a kya', 'नमस्ते कैसे हो', '']) assert.equal(P.languageOf(q), null, q);
  const m = P.buildUserMessage({ kind: 'question', question: 'photosynthesis samjhao simple mein', answer: 'quick' });
  assert.match(m, /^LANGUAGE: Hinglish/m);
  assert.match(m.split('\n').at(-1), /Answer in Hinglish/);
  assert.ok(!/LANGUAGE:/.test(P.buildUserMessage({ kind: 'question', question: 'How do vaccines work?', answer: 'quick' })));
  assert.match(P.buildScreenMessage({ question: 'ye kya hai, samjhao', screenshot: { w: 100, h: 80 }, answer: 'quick' }), /LANGUAGE: Hinglish/);
});

test('a question asked out loud in Hindi (Devanagari) gets a Hinglish answer; typed Devanagari does not', () => {
  const q = 'प्रकाश संश्लेषण कैसे काम करता है';
  const spoken = P.buildUserMessage({ kind: 'question', question: q, answer: 'quick', spoken: 'hi' });
  assert.match(spoken, /^LANGUAGE: Hinglish.*ASKED OUT LOUD in Hindi/m);
  assert.match(spoken.split('\n').at(-1), /Answer in Hinglish/);
  assert.match(P.buildScreenMessage({ question: q, screenshot: { w: 100, h: 80 }, answer: 'quick', spoken: 'hi' }), /LANGUAGE: Hinglish/);
  const en = P.buildUserMessage({ kind: 'question', question: 'Why do they swap?', answer: 'quick', spoken: 'en', thread: ['Q: ye kya hai', 'A: Ye ek router hai'] });
  assert.match(en, /^LANGUAGE: English\. The user ASKED OUT LOUD in English/m);
  assert.ok(!/Answer in Hinglish/.test(en));
  const typed = P.buildUserMessage({ kind: 'question', question: q, answer: 'quick' });
  assert.ok(!/LANGUAGE:|Answer in Hinglish/.test(typed));
});

test('with the voice on, a Hindi or Hinglish answer speaks in Devanagari', () => {
  assert.match(P.systemFor({ answer: 'quick', voice: true }).text, /speak= is ALWAYS in Devanagari/);
  assert.ok(!P.systemFor({ answer: 'quick' }).text.includes('ALWAYS in Devanagari'));
  const last = (ctx) => P.buildUserMessage({ kind: 'question', answer: 'quick', ...ctx }).split('\n').at(-1);
  assert.match(last({ question: 'photosynthesis samjhao simple mein', voice: true }), /Only speak= is in Devanagari/);
  assert.match(last({ question: 'प्रकाश संश्लेषण कैसे काम करता है', spoken: 'hi', voice: true }), /Only speak= is in Devanagari/);
  assert.ok(!/Devanagari/.test(last({ question: 'photosynthesis samjhao simple mein' })));
});

test('a 3D lesson asks for no picture and no photo', () => {
  const m = P.buildUserMessage({ kind: 'question', question: 'Show me how a jet engine works in 3d', answer: 'board', pictures: 'one', photos: true });
  assert.match(m, /the model is its picture, so write no picture line/);
  assert.ok(!/REAL PHOTOS: on:/.test(m.split('\n').at(-1)));
});

test('cache line: one per prompt, a core no setting changes above it, something always below it', () => {
  const B = `\n${P.CACHE_BOUNDARY}\n`;
  const core = (o) => P.systemFor(o).text.split(B)[0];
  const forms = { quick: [{}, { voice: true }, { screen: true }, { voice: true, screen: true }],
    board: [{}, { voice: true }, { pictures: true }, { photos: true }, { pictures: true, photos: true, voice: true }, { screen: true, photos: true }],
    auto: [{}, { screen: true }] };
  for (const [answer, opts] of Object.entries(forms)) {
    const first = core({ answer });
    for (const o of opts) {
      const t = P.systemFor({ answer, ...o }).text;
      assert.equal(t.split(B).length, 2, `${answer} ${JSON.stringify(o)}: exactly one cache line`);
      assert.equal(core({ answer, ...o }), first, `${answer} ${JSON.stringify(o)}: same core`);
      assert.ok(t.split(B)[1].trim().length > 0, 'never empty below the line');
    }
  }
  // What settings add sits below the line, so changing them keeps the cached core.
  for (const [o, rule] of [[{ answer: 'board', voice: true }, 'ME TALKS LIKE A TEACHER'], [{ answer: 'board', pictures: true }, 'YOUR OWN PICTURES'],
    [{ answer: 'board', photos: true }, 'REAL PICTURES'], [{ answer: 'quick', voice: true }, 'ME TALKS LIKE A TEACHER'], [{ answer: 'board', screen: true }, 'CIRCLE MODE']]) {
    assert.ok(P.systemFor(o).text.split(B)[1].includes(rule), rule);
    assert.ok(!core(o).includes(rule), `${rule} not in the core`);
  }
  // Codex and an older Claude Code get the prompt without the line.
  const plain = P.stripBoundary(P.systemFor({ answer: 'board', voice: true, screen: true }).text);
  assert.ok(!plain.includes(P.CACHE_BOUNDARY) && plain.includes('CIRCLE MODE') && plain.includes('ME TALKS LIKE A TEACHER'));
});
