import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { splitHitRects, shouldIgnore } = createRequire(import.meta.url)('./pass-through.js');

// Stage.reportHitRects is checked with a stand-in stage: no canvas needed for it.
globalThis.document ??= { createElement: () => ({ getContext: () => ({ measureText: (t) => ({ width: String(t).length * 8 }) }) }) };
const { Stage } = await import('../renderer/engine/stage.js');
function report({ dim, board = false, through = false }) {
  let sent = null;
  const fake = {
    W: 1920, H: 1080, dim, backdrop: { alpha: board ? 1 : 0 }, bs: 1, bx: 400, by: 200,
    clickThrough: () => through,
    onHitRects: (m) => { sent = m; }, _hitFrame: 1,
    allBounds: () => [{ x: 100, y: 800, w: 60, h: 120 }], // the stickman
    toScreenRect: (b, pad = 0) => ({ x: b.x - pad, y: b.y - pad, width: b.w + pad * 2, height: b.h + pad * 2 }),
    freeScreenRects: () => [], camIdentity: () => true,
    extraScreenRects: () => [{ x: 1500, y: 1000, width: 300, height: 50 }], // the lesson bar
  };
  Stage.prototype.reportHitRects.call(fake);
  return sent;
}

test('not dimmed: the shape is just Sticky\'s things (as before)', () => {
  const m = report({ dim: 0 });
  assert.ok(Array.isArray(m));
  const { shape, hit } = splitHitRects(m);
  assert.equal(hit, null);
  assert.equal(shape.length, 2);
});

test('dimmed: drawn on the whole screen, clicks only on Sticky\'s things', () => {
  const m = report({ dim: 0.6 });
  const { shape, hit } = splitHitRects(m);
  assert.deepEqual(shape, [{ x: 0, y: 0, width: 1920, height: 1080 }]);
  assert.equal(hit.length, 2);
  const win = { x: 0, y: 0 };
  assert.equal(shouldIgnore(hit, { x: 960, y: 400 }, win), true, 'an empty spot on the dim: through to the app');
  assert.equal(shouldIgnore(hit, { x: 120, y: 850 }, win), false, 'the stickman takes the click');
  assert.equal(shouldIgnore(hit, { x: 1600, y: 1020 }, win), false, 'the lesson bar takes the click');
  assert.equal(shouldIgnore(hit, { x: 960, y: 400 }, win, true), false, 'a drag in progress keeps the mouse');
});

test('window offset (a second screen): the cursor is taken relative to the window', () => {
  const hit = [{ x: 0, y: 0, width: 100, height: 100 }];
  assert.equal(shouldIgnore(hit, { x: 1970, y: 50 }, { x: 1920, y: 0 }), false);
  assert.equal(shouldIgnore(hit, { x: 50, y: 50 }, { x: 1920, y: 0 }), true);
});

test('malformed messages are forgiving', () => {
  assert.deepEqual(splitHitRects(null), { shape: [], hit: null });
  assert.deepEqual(splitHitRects({ shape: [] }), { shape: [], hit: [] });
  assert.equal(shouldIgnore(null, { x: 0, y: 0 }, { x: 0, y: 0 }), false);
});

test('guiding: clicks go through the stickman, dim or not; the badge and card keep theirs (I-257)', () => {
  for (const dim of [0, 0.6]) {
    const { shape, hit } = splitHitRects(report({ dim, through: true }));
    const win = { x: 0, y: 0 };
    assert.equal(shape.length, dim ? 1 : 2, 'he is still drawn');
    assert.equal(shouldIgnore(hit, { x: 120, y: 850 }, win), true, 'the stickman lets the click through');
    assert.equal(shouldIgnore(hit, { x: 1600, y: 1020 }, win), false, 'the badge takes the click');
  }
});
