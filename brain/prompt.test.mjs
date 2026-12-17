// node --test brain/prompt.test.mjs   (no AI: the prompts are static text)
// One system prompt per answer form (I-101), the language line (I-97), the photo example (I-86).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('./prompt.js');

test('a quick answer\'s prompt leaves out the board, recipes, pictures and photos', () => {
  const q = P.systemFor({ answer: 'quick' }).text;
  for (const board of ['RECIPES:', 'HOW TO EXPLAIN ON THE WHITEBOARD', 'YOUR OWN PICTURES', 'REAL PICTURES', 'EXAMPLE (whiteboard', 'table id rows=']) assert.ok(!q.includes(board), board);
  for (const kept of ['answer text=', 'CODE (quick answer', 'THIS CONVERSATION', 'meta domain=', 'model3d id make=', 'molecule id name=', 'LANGUAGE:']) assert.ok(q.includes(kept), kept);
  assert.ok(q.length < P.SYSTEM_PROMPT.length * 0.45, `${q.length} vs ${P.SYSTEM_PROMPT.length}`);
  // The spoken voice is gone (2026-12-11): no spoken-teacher rules, no speak=.
  assert.ok(!q.includes('ME TALKS LIKE A TEACHER') && !q.includes('speak='));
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
  assert.match(q.version, /^s3-/);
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

test('English only: every prompt says so, and no message carries another language', () => {
  for (const answer of ['quick', 'board', 'auto']) {
    const t = P.systemFor({ answer }).text;
    assert.match(t, /LANGUAGE: ENGLISH ONLY/, answer);
    assert.ok(!/Hindi|Hinglish|Devanagari/.test(t), answer);
    assert.ok(!/ME TALKS LIKE A TEACHER|speak=/.test(t), answer);
  }
  for (const question of ['photosynthesis samjhao simple mein', 'प्रकाश संश्लेषण कैसे काम करता है', 'How do vaccines work?']) {
    const m = P.buildUserMessage({ kind: 'question', question, answer: 'quick' });
    assert.ok(!/LANGUAGE:|Hinglish|Devanagari/.test(m), question);
    assert.ok(!/LANGUAGE:|Hinglish/.test(P.buildScreenMessage({ question, screenshot: { w: 100, h: 80 }, answer: 'quick' })), question);
  }
  assert.equal(P.languageOf, undefined);
});

test('a 3D lesson asks for no picture and no photo', () => {
  const m = P.buildUserMessage({ kind: 'question', question: 'Show me how a jet engine works in 3d', answer: 'board', pictures: 'one', photos: true });
  assert.match(m, /the model is its picture, so write no picture line/);
  assert.ok(!/REAL PHOTOS: on:/.test(m.split('\n').at(-1)));
});

test('cache line: one per prompt, a core no setting changes above it, something always below it', () => {
  const B = `\n${P.CACHE_BOUNDARY}\n`;
  const core = (o) => P.systemFor(o).text.split(B)[0];
  const forms = { quick: [{}, { screen: true }],
    board: [{}, { pictures: true }, { photos: true }, { pictures: true, photos: true }, { screen: true, photos: true }],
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
  for (const [o, rule] of [[{ answer: 'board', pictures: true }, 'YOUR OWN PICTURES'],
    [{ answer: 'board', photos: true }, 'REAL PICTURES'], [{ answer: 'quick', screen: true }, 'CIRCLE MODE'], [{ answer: 'board', screen: true }, 'CIRCLE MODE']]) {
    assert.ok(P.systemFor(o).text.split(B)[1].includes(rule), rule);
    assert.ok(!core(o).includes(rule), `${rule} not in the core`);
  }
  // Codex and an older Claude Code get the prompt without the line.
  const plain = P.stripBoundary(P.systemFor({ answer: 'board', photos: true, screen: true }).text);
  assert.ok(!plain.includes(P.CACHE_BOUNDARY) && plain.includes('CIRCLE MODE') && plain.includes('REAL PICTURES'));
});

test('kit lessons (D-032): own prompt and version, message without engine asks', () => {
  const { KIT_PROMPT, KIT_PROMPT_VERSION, buildKitMessage } = P;
  assert.match(KIT_PROMPT_VERSION, /^k3-[0-9a-f]{8}$/);
  assert.match(KIT_PROMPT, /K\.clear/);
  assert.match(KIT_PROMPT, /kit caption=/);
  const msg = buildKitMessage({ kind: 'question', question: 'how does a heart pump?', depth: 'simple', text: 'The heart has four chambers.' });
  assert.match(msg, /THE USER ASKS: how does a heart pump\?/);
  assert.match(msg, /CONTENT:\nThe heart has four chambers\./);
  assert.match(msg, /Write the kit lesson\.$/);
  assert.doesNotMatch(msg, /WHITEBOARD LESSON|OWN PICTURES|VOICE/);
});

test('Circle kit lessons (I-156): page marks then kit steps, own version', () => {
  const { KIT_SCREEN_PROMPT, KIT_SCREEN_PROMPT_VERSION, KIT_PROMPT, buildScreenMessage } = P;
  assert.match(KIT_SCREEN_PROMPT_VERSION, /^ks3-[0-9a-f]{8}$/);
  assert.ok(KIT_SCREEN_PROMPT.startsWith(KIT_PROMPT.split('\n')[0]));
  assert.match(KIT_SCREEN_PROMPT, /PART 1, ON THE REAL PAGE/);
  assert.match(KIT_SCREEN_PROMPT, /mark id=m1 box=/);
  const msg = buildScreenMessage({ kit: true, answer: 'board', question: 'explain this', screenshot: { w: 800, h: 600 } });
  assert.match(msg, /Write the kit lesson about the circled part/);
  assert.doesNotMatch(msg, /then board, then explain it on the board/);
  assert.match(buildScreenMessage({ answer: 'board', question: 'explain this', screenshot: { w: 800, h: 600 } }), /then board, then explain it on the board/);
});

test('the learner\'s own wishes become a WISHES line in the kit message (owner, 2026-12-09)', () => {
  assert.deepEqual(P.wishesFor('How does backpropagation work?'), []);
  const easy = P.wishesFor('Teach me fork() and exec() with ease, with pictures');
  assert.ok(easy.some((w) => w.startsWith('as easy as possible')) && easy.some((w) => w.startsWith('with pictures')), easy.join('|'));
  assert.ok(P.wishesFor('show me the heart in 3D').some((w) => w.startsWith('a 3D model')));
  const m = (q, extra = {}) => P.buildKitMessage({ kind: 'question', question: q, depth: 'simple', ...extra });
  assert.match(m('explain TLBs step by step'), /DEPTH: deep/);
  assert.match(m('quick: what is a TLB'), /DEPTH: short/);
  assert.match(m('what is a TLB'), /DEPTH: simple/);
  assert.ok(!/WISHES/.test(m('what is a TLB')));
  // A photo wish with photos off in Settings is dropped (nothing is searched).
  assert.ok(!/WISHES.*real photo/.test(m('a real photo of a heart')));
  assert.match(m('a real photo of a heart', { photos: true }), /WISHES.*a real photo/);
  // The Picture it chip: a picture is required, and only when one is allowed.
  assert.match(m('a fridge', { pictures: 'one', ownPicture: true }), /OWN PICTURES: 1\nPICTURE ASKED/);
  assert.ok(!/PICTURE ASKED/.test(m('a fridge', { pictures: 'one' })));
  assert.ok(!/PICTURE ASKED/.test(m('a fridge', { ownPicture: true })));
});

// THE ANSWER TEXT (D-034): every desktop and Circle form writes the plain answer as answer lines,
// and the user's prompt decides its length and style (no fixed note-card or bubble counts).
test('every desktop, Circle and kit prompt asks for the answer text', () => {
  const forms = [P.systemFor({ answer: 'quick' }), P.systemFor({ answer: 'quick', screen: true }), P.systemFor({ answer: 'board' }), P.systemFor({ answer: 'board', screen: true }), { text: P.KIT_PROMPT }, { text: P.KIT_SCREEN_PROMPT }];
  for (const f of forms) {
    assert.ok(f.text.includes('THE ANSWER TEXT (every answer has it)'), f.version);
    assert.ok(f.text.includes('THE PROMPT DECIDES THE TEXT'), f.version);
  }
  // The quick forms no longer cap the answer at a note card of short items or 1 to 3 says.
  const q = P.systemFor({ answer: 'quick', screen: true }).text;
  assert.ok(!q.includes('2 to 6 items split by'));
  assert.ok(!q.includes('at most 5 marks'));
  assert.ok(!q.includes('1 to 3 short says'));
  // Good notes, not vague ones (owner, 2026-12-09: the first live answers merged terms into one line).
  assert.ok(q.includes('ONE term or idea per line'));
  assert.ok(q.includes('Quick revision'));
  // A page row's box rides on its answer line (tester, 2026-12-09: separate highlight marks
  // drifted a line off, or were written all at once before the rows).
  assert.ok(!q.includes('its own tight highlight mark'));
  assert.ok(q.includes('its answer line with box= round exactly that row'));
  assert.match(q, /answer kind=row box="10,40,520,62" text=/);
  assert.match(P.KIT_SCREEN_PROMPT, /answer \[kind=row\|item\] box=/);
  assert.match(P.KIT_SCREEN_PROMPT, /PART 1 IS QUICK/);
  // answer rows are not the board's rows and tables, which the quick form skips.
  assert.ok(q.includes('board rows and tables'));
  assert.ok(!/never board, title, icons, arrows, boxes, rows,/.test(P.systemFor({ answer: 'quick' }).text));
  // The reference bar for notes: real examples, lists as tables, the revision header, exam notes.
  for (const t of [q, P.KIT_PROMPT]) {
    assert.ok(t.includes('"Term | Remember it as"'));
    assert.ok(!t.includes('in 2 to 5 words"'));
    assert.ok(t.includes('never the meaning said again'));
    assert.ok(t.includes('A list of 3 or more items on the page'));
    assert.ok(t.includes('Likely exam questions'));
  }
  assert.ok(q.includes('KEEP IT QUICK: at most one say per section'));
  // Kit lessons: the text first, then steps that animate it.
  assert.ok(P.KIT_PROMPT.includes('ALL its lines come first'));
  assert.ok(P.KIT_PROMPT.includes('The kit steps ANIMATE THE ANSWER TEXT'));
});

test('the learner\'s wishes reach quick answers and Circle, not only kit lessons', () => {
  const question = 'help me understand the whole page with ease and simple like a kid';
  const w = P.wishesFor(question);
  assert.ok(w.some((x) => x.startsWith('as easy')));
  assert.ok(w.some((x) => x.startsWith('all of it')));
  const quick = P.buildUserMessage({ kind: 'question', question, answer: 'quick' });
  assert.match(quick, /WISHES \(the learner asked for this: it comes first\): as easy.*all of it/);
  assert.match(quick, /Write THE ANSWER TEXT in answer lines exactly as THE USER ASKS/);
  const shot = P.buildScreenMessage({ question, answer: 'quick', screenshot: { w: 800, h: 900 } });
  assert.match(shot, /WISHES .*all of it/);
  // Kit-only wishes (K.math, pictures, 3D) stay out of a quick answer.
  assert.doesNotMatch(P.buildUserMessage({ kind: 'question', question: 'show the formula with pictures', answer: 'quick' }), /K\.math|every step is mostly drawing/);
  // A kit Circle gets every wish, a photo wish only with photos on.
  const kit = P.buildScreenMessage({ question: 'show me a real photo, like a kid', answer: 'board', kit: true, screenshot: { w: 10, h: 10 } });
  assert.match(kit, /WISHES .*as easy/);
  assert.doesNotMatch(kit, /a real photo of the thing/);
  assert.equal(P.wishesFor('what is DNS?').length, 0);
});

test('QUESTION TYPE: in every message form when the brain gives one, after THE USER ASKS', () => {
  const forms = [
    P.buildUserMessage({ kind: 'question', question: 'what is a turtle?', answer: 'quick', qtype: 'define' }),
    P.buildKitMessage({ kind: 'question', question: 'how does DNS work?', depth: 'simple', qtype: 'how' }),
    P.buildScreenMessage({ question: 'explain this page', answer: 'quick', qtype: 'page', screenshot: { w: 10, h: 10 } }),
    P.buildScreenMessage({ question: 'how does this work', answer: 'board', kit: true, qtype: 'how', screenshot: { w: 10, h: 10 } }),
  ];
  for (const m of forms) assert.match(m, /THE USER ASKS: [^\n]*\nQUESTION TYPE: (define|how|page)\n/);
  assert.doesNotMatch(P.buildUserMessage({ kind: 'question', question: 'x', answer: 'quick' }), /QUESTION TYPE/);
});

test('answer shapes per type and kind=alt in the quick, board and kit prompts', () => {
  for (const sys of [P.systemFor({ answer: 'quick' }).text, P.systemFor({ answer: 'board' }).text, P.KIT_PROMPT, P.KIT_SCREEN_PROMPT]) {
    assert.ok(sys.includes('[kind=head|item|row|tip|alt]'));
    assert.ok(sys.includes('SHAPE BY QUESTION TYPE'));
    for (const t of ['- define:', '- how:', '- compare:', '- page:', '- solve:']) assert.ok(sys.includes(t), t);
  }
  // Kit: one kit step per numbered answer line for how questions (the card highlights note n while step n plays).
  assert.match(P.KIT_PROMPT, /QUESTION TYPE: how = exactly one kit step per numbered answer line, in the same order/);
  assert.match(P.systemFor({ answer: 'quick' }).version, /^v53-/);
});

test('a written answer may ask for one real photo, never about a screenshot (2026-12-11)', () => {
  assert.ok(P.systemFor({ answer: 'quick', photos: true }).text.includes('A REAL PHOTO'));
  assert.ok(!P.systemFor({ answer: 'quick', photos: false }).text.includes('A REAL PHOTO'));
  assert.ok(!P.systemFor({ answer: 'quick', photos: true, screen: true }).text.includes('A REAL PHOTO'));
});

test('every prompt the user hears answers as Sticky, never as Claude (owner 2026-12-15)', () => {
  const G = createRequire(import.meta.url)('./guide.js');
  const prompts = {
    quick: P.systemFor({ answer: 'quick' }).text,
    board: P.systemFor({ answer: 'board' }).text,
    circle: P.systemFor({ answer: 'quick', screen: true }).text,
    full: P.SYSTEM_PROMPT,
    kit: P.KIT_PROMPT,
    kitScreen: P.KIT_SCREEN_PROMPT,
    exact: P.EXACT_SYSTEM,
    guide: G.GUIDE_PROMPT,
  };
  for (const [name, text] of Object.entries(prompts)) {
    assert.match(text, /You are Sticky|you are Sticky/, name);
    assert.match(text, /never call yourself Claude|Never call yourself Claude/, name);
  }
  // It does not deny the AI underneath when asked: it names the app chosen in Settings.
  assert.ok(P.IDENTITY.includes('Claude Code, Codex, or their own API key'));
});
