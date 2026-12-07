import test from 'node:test';
import assert from 'node:assert/strict';
import { placeSides, spread } from './label-sides.js';

const cross = (ax, ay, bx, by, cx, cy, dx, dy) => {
  const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return o(ax, ay, bx, by, cx, cy) !== o(ax, ay, bx, by, dx, dy) && o(cx, cy, dx, dy, ax, ay) !== o(cx, cy, dx, dy, bx, by);
};
const overlap = (A, B) => Math.abs(A.x - B.x) < (A.w + B.w) / 2 && Math.abs(A.y - B.y) < (A.h + B.h) / 2;
const chip = (x, y, w = 90) => ({ a: { x, y }, w, h: 24 });

// A flat board seen at an angle (the owner's Pi): parts all over it, a cluster near the bottom.
const mr = { x0: -200, y0: -90, x1: 200, y1: 90 };
const view = { L: -330, T: -190, R: 330, B: 190 };
const pi = () => [chip(-150, -40), chip(-160, 10), chip(-120, 40), chip(-20, 70), chip(10, 75), chip(40, 72), chip(150, -30), chip(160, 20), chip(0, -70)];

test('each name goes to the side nearest its part', () => {
  const items = placeSides([chip(-190, 0), chip(190, 0), chip(0, -85), chip(0, 85)], mr, view);
  assert.deepEqual(items.map((i) => i.side), ['left', 'right', 'top', 'bottom']);
  assert.ok(items[0].x < mr.x0 && items[1].x > mr.x1 && items[2].y < mr.y0 && items[3].y > mr.y1);
});

test('no two leaders cross and no two names overlap (Pi board)', () => {
  const items = placeSides(pi(), mr, view);
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i], B = items[j];
    assert.ok(!overlap(A, B), `names ${i} and ${j} overlap`);
    assert.ok(!cross(A.x, A.y, A.a.x, A.a.y, B.x, B.y, B.a.x, B.a.y), `leaders ${i} and ${j} cross`);
  }
});

test('a crowded cluster spreads along its side instead of piling on one spot', () => {
  const items = placeSides([chip(-10, 80), chip(0, 82), chip(10, 80), chip(5, 84)], mr, view);
  const below = items.filter((i) => i.side === 'bottom');
  assert.ok(below.length >= 3);
  const xs = below.map((i) => i.x).sort((a, b) => a - b);
  for (let k = 1; k < xs.length; k++) assert.ok(xs[k] - xs[k - 1] >= 90, 'spread at least a chip apart');
  // In the same order as their parts.
  const byPart = [...below].sort((p, q) => p.a.x - q.a.x).map((i) => i.x);
  assert.deepEqual(byPart, [...byPart].sort((a, b) => a - b));
});

test('a side with no room is not used', () => {
  const items = placeSides([chip(-195, 0)], mr, { L: -205, T: -190, R: 330, B: 190 });
  assert.notEqual(items[0].side, 'left');
});

test('spread keeps order and stays inside', () => {
  const out = {};
  spread([{ it: 'a', want: 0, size: 20 }, { it: 'b', want: 1, size: 20 }, { it: 'c', want: 2, size: 20 }], 0, 100, 4, (k, c) => { out[k] = c; });
  assert.ok(out.a >= 10 && out.b - out.a >= 24 && out.c - out.b >= 24 && out.c <= 90);
});
