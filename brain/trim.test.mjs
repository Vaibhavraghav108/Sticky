import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { trimBox } = createRequire(import.meta.url)('./trim.js');

// W×H image of one colour with a rect of another (and some "text" in it).
function img(W, H, bg, rect, fg) {
  const b = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inR = rect && x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
    const c = inR ? ((x + y) % 17 === 0 ? [20, 20, 20] : fg) : bg;
    const i = (y * W + x) * 4; b[i] = c[0]; b[i + 1] = c[1]; b[i + 2] = c[2]; b[i + 3] = 255;
  }
  return b;
}

test('a white page on a grey viewer: the grey is cut', () => {
  const r = trimBox(img(800, 600, [43, 45, 49], { x: 200, y: 40, w: 400, h: 520 }, [255, 255, 255]), 800, 600);
  assert.deepEqual(r, { x: 200, y: 40, width: 400, height: 520 });
});

test('a picture with no border is left alone', () => {
  assert.equal(trimBox(img(400, 300, [255, 255, 255], { x: 0, y: 0, w: 400, h: 300 }, [200, 220, 255]), 400, 300), null);
});

test('a thin edge is not a border', () => {
  assert.equal(trimBox(img(400, 300, [0, 0, 0], { x: 5, y: 5, w: 390, h: 290 }, [255, 255, 255]), 400, 300), null);
});

test('one flat colour: nothing to keep, no crop', () => {
  assert.equal(trimBox(img(300, 300, [80, 80, 80], null, null), 300, 300), null);
});
