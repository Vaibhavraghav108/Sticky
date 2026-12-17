// brain/changegrid.js: the Windows/macOS port of guidance's change detector (brain/changegrid.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { GW, GH, Detector } = createRequire(import.meta.url)('./changegrid.js');

const W = 1920, H = 1200; // window px; one cell is 8x8
const page = () => new Uint8Array(GW * GH).fill(240);
const paint = (g, x0, y0, x1, y1, v = 40) => { const o = Uint8Array.from(g); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o[y * GW + x] = v; return o; };

test('a typed word is seen, with its box in window px', () => {
  const d = new Detector();
  const a = page();
  d.feed(a, 0, W, H);
  const ev = d.feed(paint(a, 70, 37, 78, 38), 0.1, W, H);
  assert.ok(ev);
  assert.deepEqual(ev.act[0], [560, 296, 632, 312, 18]);
  assert.equal(ev.nb, 18);
});

test('a caret blinking on and off is not activity', () => {
  const d = new Detector();
  const off = page(), on = paint(off, 70, 37, 70, 39);
  d.feed(off, 0, W, H);
  assert.ok(d.feed(on, 0.5, W, H), 'the first appearance counts once (it may be a letter)');
  assert.equal(d.feed(off, 1.0, W, H), null);
  assert.equal(d.feed(on, 1.5, W, H), null);
});

test('a scroll is one big box', () => {
  const d = new Detector();
  const a = page();
  d.feed(a, 0, W, H);
  const ev = d.feed(paint(a, 0, 20, GW - 1, 120, 90), 0.1, W, H);
  assert.equal(ev.act.length, 1);
  assert.ok(ev.frac > 0.5);
});

test('progress is measured from the base set when the step picture was taken', () => {
  const d = new Detector();
  const a = page();
  d.feed(a, 0, W, H);
  const b = paint(a, 10, 10, 20, 20);
  d.feed(b, 0.1, W, H);
  d.setBase(b);
  const ev = d.feed(paint(b, 100, 100, 104, 104), 0.2, W, H);
  assert.equal(ev.nb, 25, 'only the new change differs from the base');
});
