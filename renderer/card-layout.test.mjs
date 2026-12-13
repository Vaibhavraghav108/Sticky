// The answer card's places (renderer/card-layout.js): the card beside the stickman, the drawing
// patch beside the card, the screenshot beside the card, and a kit step's answer line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardSpot, cardWidth, patchLayout, patchGain, pictureLayout, stepLine, standSpot, repeatsLine, kitHoldMs, KIT_HOLD_MS, KIT_HOLD_PICTURE_MS, overlaps, TOP, BOTTOM, PATCH_W } from './card-layout.js';

test('the card stands beside the stickman on the side with more room, above the bottom gap', () => {
  // The stickman in the bottom-right corner: the card on its left.
  const a = cardSpot({ W: 1920, H: 1080, meX: 1850, meW: 60 });
  assert.equal(a.side, -1);
  assert.equal(a.x + 420 <= 1850 - 30, true);
  assert.equal(a.bottom, BOTTOM);
  // Near the left edge: on its right.
  const b = cardSpot({ W: 1920, H: 1080, meX: 100, meW: 60 });
  assert.equal(b.side, 1);
  assert.ok(b.x >= 130);
  // A small screen: the card stays on it.
  const c = cardSpot({ W: 420, H: 480, meX: 380, meW: 60, w: cardWidth(420) });
  assert.ok(c.x >= 0 && c.x + cardWidth(420) <= 420);
  // Where the learner dragged it wins.
  assert.equal(cardSpot({ W: 1000, H: 800, meX: 900, saved: { fx: 0.1, fb: 0.2 } }).x, 100);
});

test('the patch goes beside the card with room for the stickman, never on the card', () => {
  const card = { x: 1380, y: 640, w: 420, h: 424 };
  const p = patchLayout({ W: 1920, H: 1080, card });
  assert.equal(p.side, -1);
  assert.equal(p.rect.w, PATCH_W, 'a big screen: the patch fills the room up to its widest default (R-9)');
  assert.ok(p.rect.w >= 800);
  assert.equal(Math.round(p.rect.h), Math.round(PATCH_W * 9 / 16));
  assert.ok(!overlaps(p.rect, card));
  assert.ok(p.spot[0] > p.rect.x + p.rect.w && p.spot[0] < card.x, 'the stickman stands between them');
  assert.equal(p.rect.y + p.rect.h, card.y + card.h, 'bottom-aligned with the card');
  // Bigger: as big as that side allows, still off the card.
  const big = patchLayout({ W: 1920, H: 1080, card, big: true });
  assert.ok(big.rect.w > p.rect.w && !overlaps(big.rect, card) && big.rect.y >= TOP);
  // A screenshot view where the patch would go: it moves off it.
  const pic = { x: 600, y: 500, w: 600, h: 560 };
  const q = patchLayout({ W: 1920, H: 1080, card, avoid: [pic] });
  assert.ok(!overlaps(q.rect, pic));
});

test('the screenshot view goes beside the card, no bigger than the picture', () => {
  const card = { x: 1380, y: 640, w: 420, h: 424 };
  const r = pictureLayout({ W: 1920, H: 1080, card, img: { w: 1280, h: 800 } });
  assert.ok(r.x + r.w <= card.x && r.w <= 1280 && r.y >= TOP);
  const small = pictureLayout({ W: 1920, H: 1080, card, img: { w: 300, h: 200 } });
  assert.deepEqual([small.w, small.h], [300, 200]);
});

test('a kit step goes with the n-th numbered answer line, else the n-th point', () => {
  const lines = [{ kind: 'head', text: 'How the heart pumps' }, { kind: 'item', text: '1. Blood comes in' }, { kind: 'tip', text: 'x' }, { kind: 'item', text: '2. It is pushed out' }];
  assert.equal(stepLine(lines, 0), 1);
  assert.equal(stepLine(lines, 1), 3);
  assert.equal(stepLine(lines, 2), -1);
  const plain = [{ kind: 'head', text: 'Parts' }, { kind: 'item', text: 'Atria: receive' }, { kind: 'item', text: 'Ventricles: push' }];
  assert.equal(stepLine(plain, 1), 2);
  assert.equal(stepLine(plain, null), -1);
});

test('the patch uses the free room on a laptop, and ⤢ is worth showing only when it grows 20 % (R-9)', () => {
  const card = { x: 736, y: 360, w: 420, h: 424 };
  const p = patchLayout({ W: 1280, H: 800, card });
  assert.ok(p.rect.w > 560 && p.rect.w <= card.x - 120 - 16, `width ${p.rect.w}`);
  assert.ok(patchGain({ W: 1280, H: 800, card }) < 1.2, 'no point in Bigger at 1280x800');
  assert.ok(patchGain({ W: 1920, H: 1080, card: { x: 1380, y: 640, w: 420, h: 424 } }) >= 1.2);
});

test('repeatsLine: a caption that copies its card line is left out, his own narration is shown (D-040)', () => {
  const line = '2. Pen: when the pen is down, each move draws a line; when up, it moves silently.';
  assert.equal(repeatsLine('When the pen is down, each move draws a line', line), true);
  assert.equal(repeatsLine("See the pen? It's down, so every step leaves a mark.", line), false);
  assert.equal(repeatsLine('Watch this.', line), false);
  assert.equal(repeatsLine('', line), false);
  assert.equal(repeatsLine('Anything', ''), false);
});

test('kitHoldMs: a step stays up longer when it shows a photo, picture or 3D model (I-234)', () => {
  assert.equal(kitHoldMs("S.b = K.box('Beak', { x: 1, y: 2 });"), KIT_HOLD_MS);
  assert.equal(kitHoldMs("S.p = K.photo('p1', { x: 400 });"), KIT_HOLD_PICTURE_MS);
  assert.equal(kitHoldMs("await S.p.ring('head', 'Head');"), KIT_HOLD_PICTURE_MS);
  assert.equal(kitHoldMs(''), KIT_HOLD_MS);
});

test('where the stickman stands to explain a thing on the screen (I-250)', () => {
  const S = { W: 1600, H: 900, me: [800, 540] };
  // The whole screen: no place beside it; he stays (it used to be the top right edge).
  assert.equal(standSpot({ ...S, rect: { x: 0, y: 0, w: 1600, h: 900 } }), null);
  // Room on the right, then only on the left.
  assert.equal(standSpot({ ...S, rect: { x: 300, y: 560, w: 120, h: 40 } })[0], 466);
  assert.equal(standSpot({ ...S, rect: { x: 1500, y: 300, w: 80, h: 40 } })[0], 1454);
  // Beside a tall part he keeps his height; a short one he stands level with.
  assert.deepEqual(standSpot({ ...S, rect: { x: 100, y: 20, w: 600, h: 860 } }), [746, 540]);
  assert.deepEqual(standSpot({ ...S, rect: { x: 100, y: 300, w: 600, h: 40 } }), [746, 410]);
  // As wide as the screen: under it, else on top of it, where he already is across.
  assert.deepEqual(standSpot({ ...S, rect: { x: 0, y: 100, w: 1600, h: 200 } }), [800, 402]);
  assert.deepEqual(standSpot({ ...S, rect: { x: 0, y: 500, w: 1600, h: 390 } }), [800, 488]);
});
