// node --test brain/guide.test.mjs — guidance: the message sent, and reading the model's one line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { parseGuideReply, buildGuideMessage } = createRequire(import.meta.url)('./guide.js');

test('a first step with a plan', () => {
  const r = parseGuideReply('step n=1 of=3 box="100,40,300,80" say="Tap the search bar" plan="Search|Add to cart|Checkout"', { w: 1280, h: 800 });
  assert.deepEqual(r, { kind: 'step', say: 'Tap the search bar', n: 1, of: 3, plan: ['Search', 'Add to cart', 'Checkout'], box: [100, 40, 300, 80] });
});

test('boxes are ordered and kept inside the picture', () => {
  const r = parseGuideReply('step n=2 of=3 box="1300,90,1200,40" say="Tap Cart"', { w: 1280, h: 800 });
  assert.deepEqual(r.box, [1200, 40, 1280, 90]);
});

test('talk before the line, code fences and a broken step are skipped', () => {
  const r = parseGuideReply('Sure!\n```\nstep n=1 say="Tap it"\nprivate n=4 of=5 say="Enter your UPI PIN yourself, then say done"\n```', { w: 800, h: 600 });
  assert.deepEqual(r, { kind: 'private', say: 'Enter your UPI PIN yourself, then say done', n: 4, of: 5 });
});

test('done and lost need no box', () => {
  assert.equal(parseGuideReply('done say="Order placed!"').kind, 'done');
  assert.deepEqual(parseGuideReply('lost'), { kind: 'lost', say: "I can't see how from here." });
  assert.equal(parseGuideReply('nothing useful here'), null);
});

test('the message names the goal, the size and the steps so far', () => {
  const m = buildGuideMessage({ goal: 'order biryani', w: 1280, h: 800, history: ['Tap the search bar', 'Type biryani'], same: true, language: 'hi' });
  assert.match(m, /Goal: order biryani/);
  assert.match(m, /1280×800/);
  assert.match(m, /You: Type biryani/);
  assert.match(m, /looks the same/);
  assert.match(m, /Hinglish/);
});

test('a typing step keeps its box', () => {
  const r = parseGuideReply('type n=2 of=4 box="562,289,884,328" say="Type pizza in the search bar"', { w: 1280, h: 800 });
  assert.deepEqual(r, { kind: 'type', say: 'Type pizza in the search bar', n: 2, of: 4, box: [562, 289, 884, 328] });
});

test('"tap the field and type" given as a tap step becomes a type step', () => {
  assert.equal(parseGuideReply('step n=1 of=3 box="562,289,884,328" say="Tap the search bar and type pizza."').kind, 'type');
  assert.equal(parseGuideReply('step n=1 of=3 box="562,289,884,328" say="Search bar mein pizza likho"').kind, 'type');
  assert.equal(parseGuideReply('step n=2 of=3 box="562,289,884,328" say="Tap Pizza Hut"').kind, 'step');
});

test('a secret is always private: no box, so it never moves on by itself', () => {
  for (const say of ['Type your password here', 'Enter the OTP you got', 'Tap the field and type your UPI PIN']) {
    const r = parseGuideReply(`type n=4 of=5 box="100,100,300,140" say="${say}"`, { w: 1280, h: 800 });
    assert.equal(r.kind, 'private', say);
    assert.equal(r.box, undefined, say);
  }
});

test('the prompt makes typing its own step and moves on from what is done', async () => {
  const { GUIDE_PROMPT, GUIDE_VERSION } = createRequire(import.meta.url)('./guide.js');
  assert.equal(GUIDE_VERSION, 'g3');
  assert.match(GUIDE_PROMPT, /ONE type/);
  assert.match(GUIDE_PROMPT, /Never repeat what the picture shows done/);
});

test('a conversation: what they said is in the message, and say/ask replies are read', async () => {
  const { buildGuideMessage, parseGuideReply } = createRequire(import.meta.url)('./guide.js');
  const m = buildGuideMessage({ goal: 'open Instagram', w: 1280, h: 800, history: [{ who: 'you', text: 'Type instagram.com in the address bar' }, { who: 'them', text: 'done' }], said: 'okay I typed it, now what?' });
  assert.match(m, /You: Type instagram\.com/);
  assert.match(m, /Them: done/);
  assert.match(m, /just said: "okay I typed it, now what\?"/);
  assert.deepEqual(parseGuideReply('ask say="What do you want to open?"', { w: 1280, h: 800 }), { kind: 'ask', say: 'What do you want to open?' });
  const s = parseGuideReply('say box="100,100,200,140" say="That is the login button"', { w: 1280, h: 800 });
  assert.equal(s.kind, 'say'); assert.deepEqual(s.box, [100, 100, 200, 140]);
  assert.equal(parseGuideReply('ask box="1,1,90,90" say="Which one?"', { w: 1280, h: 800 }).box, undefined);
});

test('a box with no height or width is grown round its centre; all zeros is no box', () => {
  assert.deepEqual(parseGuideReply('step n=1 box="55,163,320,163" say="Tap Search"', { w: 1280, h: 800 }).box, [55, 155, 320, 171]);
  assert.deepEqual(parseGuideReply('step n=1 box="600,90,600,90" say="Tap it"', { w: 1280, h: 800 }).box, [592, 82, 608, 98]);
  assert.equal(parseGuideReply('step n=1 box="0,0,0,0" say="Tap it"', { w: 1280, h: 800 }), null);
  assert.equal(parseGuideReply('step n=1 box="1400,90,1500,120" say="Tap it"', { w: 1280, h: 800 }), null, 'all outside the picture');
});

test('the zoomed look: crop round the box, read the box back', () => {
  const { zoomRect, parseZoomReply, buildZoomMessage } = createRequire(import.meta.url)('./guide.js');
  assert.deepEqual(zoomRect([1732, 383, 1832, 419], 1920, 1200), { x: 1440, y: 251, w: 480, h: 300 });
  assert.deepEqual(zoomRect([100, 100, 900, 200], 1920, 1200), { x: 0, y: 0, w: 1280, h: 300 });
  assert.deepEqual(parseZoomReply('box="200,130,300,166"', { w: 480, h: 300 }), [200, 130, 300, 166]);
  assert.equal(parseZoomReply('none', { w: 480, h: 300 }), null);
  assert.match(buildZoomMessage({ say: 'Tap ADD', w: 480, h: 300, at: [292, 150] }), /x=292, y=150/);
});

test('a point in the top-left corner is a placeholder, not a box', () => {
  assert.equal(parseGuideReply('step n=1 box="1,1,1,1" say="Click Extensions"', { w: 1280, h: 800 }), null);
});
