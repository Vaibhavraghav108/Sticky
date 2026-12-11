// node --test brain/snap.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { snapLine, snapBox, snapPath } = createRequire(import.meta.url)('./snap.js');

// A made-up image: white, with painted rectangles and discs (RGBA).
function image(w, h, paint) {
  const data = new Uint8Array(w * h * 4).fill(255);
  const set = (x, y, [r, g, b]) => { if (x >= 0 && y >= 0 && x < w && y < h) { const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; } };
  paint({
    rect: (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c); },
    disc: (cx, cy, r, c) => { for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) set(x, y, c); },
  });
  return { data, w, h };
}
const BLACK = [20, 20, 20], RED = [220, 50, 50], PINK = [255, 200, 200];
// "word": five letters 10 px wide, 2 px apart (like real text), at x 100..157, y 50..65.
const word = (g) => { for (let i = 0; i < 5; i++) g.rect(100 + i * 12, 50, 109 + i * 12, 65, BLACK); };

test('a box that misses the last letters grows to the whole word', () => {
  const p = image(300, 200, word);
  const b = snapBox(p, [96, 47, 140, 67]); // cuts letters 4 and 5
  assert.ok(b, 'snapped');
  assert.ok(Math.abs(b[0] - 99) <= 1 && Math.abs(b[2] - 157) <= 1, `x ${b}`);
  assert.ok(Math.abs(b[1] - 49) <= 1 && Math.abs(b[3] - 66) <= 1, `y ${b}`);
});

test('a loose box shrinks onto the word; the next word stays out', () => {
  const p = image(300, 200, (g) => { word(g); g.rect(175, 50, 183, 65, BLACK); }); // next word 17 px away
  const b = snapBox(p, [92, 42, 166, 72]);
  assert.ok(b && b[2] <= 160, `stopped at the word gap: ${b}`);
});

test('a coloured part inside a bigger shape: the box snaps to the part, not the shape', () => {
  const p = image(400, 300, (g) => { g.rect(40, 40, 360, 260, PINK); g.rect(80, 80, 180, 160, [120, 180, 250]); });
  const b = snapBox(p, [86, 74, 190, 150]);
  assert.ok(b, 'snapped');
  assert.deepEqual(b.map((v) => Math.round(v / 3)), [79, 79, 181, 161].map((v) => Math.round(v / 3)));
});

test('a box over a busy, photo-like area is left alone', () => {
  const p = image(200, 200, (g) => { for (let y = 0; y < 200; y += 2) for (let x = (y / 2) % 2; x < 200; x += 2) g.rect(x, y, x, y, [(x * 37) % 255, (y * 53) % 255, 90]); });
  assert.equal(snapBox(p, [50, 50, 120, 120]), null);
});

test('a flow beside a vessel slides into its middle, along a curve', () => {
  // A quarter-circle vessel 16 px thick, centre (60,60), radius 140.
  const p = image(320, 320, (g) => { for (let a = 0; a <= 90; a += 0.5) { const t = a * Math.PI / 180; g.disc(Math.round(60 + 140 * Math.cos(t)), Math.round(60 + 140 * Math.sin(t)), 8, RED); } });
  // Claude gave 4 points along it, 10 px off to the outside (straight lines between them cut the curve).
  const out = snapPath(p, [0, 30, 60, 90].map((a) => [60 + 150 * Math.cos(a * Math.PI / 180), 60 + 150 * Math.sin(a * Math.PI / 180)].map(Math.round)));
  assert.ok(out && out.length > 6, 'cut into steps');
  const worst = Math.max(...out.map(([x, y]) => Math.abs(Math.hypot(x - 60, y - 60) - 140)));
  assert.ok(worst <= 4, `stays in the middle of the 16 px vessel (worst ${worst.toFixed(1)} px)`);
  const ends = [out[0], out[out.length - 1]].map(([x, y]) => Math.abs(Math.hypot(x - 60, y - 60) - 140));
  assert.ok(ends.every((d) => d <= 3), `ends in the middle of the vessel ${ends}`);
});

test('snapLine rewrites only mark boxes and flow/draw points', () => {
  const p = image(300, 200, (g) => { word(g); g.rect(40, 0, 52, 199, RED); });
  assert.match(snapLine('mark id=w box="96,47,140,67" style=underline label="x"', p), /box="99,49,158,66"/);
  // An answer line's box= (the page row its note is about) snaps the same; its text stays.
  assert.equal(snapLine('answer kind=row box="96,47,140,67" text="Spot | Swap now | Pay a bill today"', p), 'answer kind=row box="99,49,158,66" text="Spot | Swap now | Pay a bill today"');
  assert.equal(snapLine('answer text="no box here"', p), 'answer text="no box here"');
  const f = snapLine('+flow id=f points="px:58,20 px:58,180" color=red', p);
  assert.match(f, /^\+flow id=f points="px:46,20 /);
  assert.match(f, /px:46,180" color=red$/);
  const closed = 'draw id=d points="px:58,20 px:58,180 px:90,180" closed=1';
  assert.equal(snapLine(closed, p), closed);
  for (const l of ['say who=me text="mark box="', 'point who=me at=px:10,10', 'mark id=m target=w', '| mark box="1,2,3,4"']) assert.equal(snapLine(l, p), l);
  assert.equal(snapLine('mark id=w box="96,47,140,67"', null), 'mark id=w box="96,47,140,67"');
});

test('soft (anti-aliased) letters: a too-wide box keeps to its word, not a sliver of the next', () => {
  // Letters with grey soft edges; 2 px between letters, 6 px between words.
  const soft = (g, x0) => { g.rect(x0 - 1, 49, x0 + 9, 66, [170, 170, 170]); g.rect(x0, 50, x0 + 8, 65, BLACK); };
  const p = image(320, 120, (g) => { soft(g, 60); [100, 112, 124].forEach((x) => soft(g, x)); soft(g, 146); });
  // "word" = letters at 100..133; one letter word at 60 and at 146 on either side.
  const b = snapBox(p, [94, 44, 141, 72]);
  assert.ok(b, 'snapped');
  assert.ok(Math.abs(b[0] - 98) <= 1 && Math.abs(b[2] - 135) <= 1, `${b}`);
});

test('a large box on a large image is fast enough to run on every line', () => {
  const p = image(1280, 900, (g) => { for (let y = 0; y < 900; y += 30) for (let x = 0; x < 1280; x += 14) g.rect(x, y, x + 9, y + 16, BLACK); });
  // The best of 3 timed runs after a warm-up: one cold run under the parallel test load took 204 ms
  // now and then (I-157), though the work itself is far quicker.
  snapBox(p, [100, 100, 760, 560]);
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    snapBox(p, [100, 100, 760, 560]);
    best = Math.min(best, performance.now() - t0);
  }
  assert.ok(best < 200, `${Math.round(best)} ms`);
});
