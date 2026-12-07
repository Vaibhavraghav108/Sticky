// node --test brain/winlocate.test.mjs — finding a shared window on a screenshot (guidance, D-030).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { locateWindow } = createRequire(import.meta.url)('./winlocate.js');

// A "screen" with a busy pattern, so every spot looks different.
function makeScreen(w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, v = ((x * 7) ^ (y * 13) ^ ((x * y) >> 5)) & 255;
    data[o] = v; data[o + 1] = (v * 3) & 255; data[o + 2] = 255 - v; data[o + 3] = 255;
  }
  return { data, w, h };
}
function crop(img, x0, y0, w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.data.copy(data, y * w * 4, ((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x0 + w) * 4);
  return { data, w, h };
}

test('finds a window at an odd position', () => {
  const screen = makeScreen(640, 400);
  const r = locateWindow(screen, crop(screen, 123, 57, 300, 200));
  assert.deepEqual([r.x, r.y], [123, 57]);
  assert.ok(r.score < 1, `score ${r.score}`);
});

test('a maximized window (as big as the screen) is at 0,0', () => {
  const screen = makeScreen(320, 200);
  const r = locateWindow(screen, crop(screen, 0, 0, 320, 200));
  assert.deepEqual([r.x, r.y, r.score], [0, 0, 0]);
});

test('a window that is not on the screen scores badly', () => {
  const screen = makeScreen(320, 200);
  // A different picture altogether: seeded noise, not the screen's pattern.
  const other = { data: Buffer.alloc(100 * 80 * 4), w: 100, h: 80 };
  let seed = 7;
  for (let i = 0; i < other.data.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; other.data[i] = seed >> 23; }
  const r = locateWindow(screen, other);
  assert.ok(r.score > 18, `score ${r.score}`);
});

test('a window bigger than the screen gives null', () => {
  assert.equal(locateWindow(makeScreen(100, 100), makeScreen(120, 90)), null);
});

test('a window streamed inside a bigger transparent frame is trimmed to the window', async () => {
  const { contentBox, cropFrame } = await import('./winlocate.js');
  const W = 200, H = 120, data = Buffer.alloc(W * H * 4); // all transparent
  for (let y = 10; y < 100; y++) for (let x = 0; x < 170; x++) { const o = (y * W + x) * 4; data[o] = x; data[o + 1] = y; data[o + 2] = 9; data[o + 3] = 255; }
  const box = contentBox({ data, w: W, h: H });
  assert.deepEqual(box, { x: 0, y: 10, w: 170, h: 90 });
  const c = cropFrame({ data, w: W, h: H }, box);
  assert.equal(c.w, 170); assert.equal(c.data[0], 0); assert.equal(c.data[1], 10); assert.equal(c.data[3], 255);
  // An opaque frame stays as it is.
  const full = Buffer.alloc(40 * 30 * 4, 255);
  assert.deepEqual(contentBox({ data: full, w: 40, h: 30 }), { x: 0, y: 0, w: 40, h: 30 });
});
