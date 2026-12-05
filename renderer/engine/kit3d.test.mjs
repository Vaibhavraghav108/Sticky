// node --test renderer/engine/kit3d.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { makePart, layoutModel, modelRadius, flowPath, alongPath, kindOf, colorHex, partSamples } from './kit3d.js';

const model = (layout, specs) => ({ layout, parts: specs.map((s, i) => makePart(s, i)) });
const jet = () => model('axis', [
  { name: 'fan', kind: 'fan', r: 1 },
  { name: 'compressor', kind: 'fan', stages: 5, r: 0.72 },
  { name: 'burner', kind: 'ring', r: 0.55 },
  { name: 'fire', kind: 'flame', inside: 'burner' },
  { name: 'turbine', kind: 'turbine', stages: 2, r: 0.7 },
  { name: 'nozzle', kind: 'cone', r: 0.65, r2: 0.42 },
  { name: 'shaft', kind: 'shaft' },
  { name: 'case', kind: 'casing' },
]);
const byId = (m, id) => m.parts.find((p) => p.id === id);

test('everyday words map onto kit kinds; unknown ones fall back to a cylinder', () => {
  assert.equal(kindOf('turbine'), 'fan');
  assert.equal(kindOf('nozzle'), 'cone');
  assert.equal(kindOf('Sphere'), 'ball');
  assert.equal(kindOf('wing'), null);
  const p = makePart({ name: 'w', kind: 'wing' });
  assert.equal(p.kind, 'cylinder');
  assert.equal(p.known, false);
  assert.equal(colorHex('light blue'), colorHex('lightblue'));
  assert.equal(colorHex('#ABC'), '#aabbcc');
  assert.equal(colorHex('nonsense', '#123456'), '#123456');
});

test('axis layout: parts in order, front to back, centred; no overlaps along the axis', () => {
  const m = jet();
  layoutModel(m);
  const line = ['fan', 'compressor', 'burner', 'turbine', 'nozzle'].map((id) => byId(m, id));
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    assert.ok(b.pos[0] > a.pos[0], `${b.id} after ${a.id}`);
    assert.ok(b.pos[0] - b.len / 2 >= a.pos[0] + a.len / 2 - 1e-9, `${a.id} and ${b.id} do not overlap`);
  }
  const lo = line[0].pos[0] - line[0].len / 2, hi = line[4].pos[0] + line[4].len / 2;
  assert.ok(Math.abs(lo + hi) < 1e-9, 'centred on the origin');
  assert.ok(byId(m, 'compressor').len > byId(m, 'fan').len, 'five stages make a longer compressor');
});

test('casing and shaft span the line; casing is wider than every part; flame sits in the burner', () => {
  const m = jet();
  layoutModel(m);
  const c = byId(m, 'case'), s = byId(m, 'shaft');
  const line = m.parts.filter((p) => !p.span && !p.inside);
  const lo = Math.min(...line.map((p) => p.pos[0] - p.len / 2)), hi = Math.max(...line.map((p) => p.pos[0] + p.len / 2));
  for (const sp of [c, s]) assert.ok(sp.pos[0] - sp.len / 2 <= lo && sp.pos[0] + sp.len / 2 >= hi, `${sp.id} spans`);
  assert.ok(c.r > 1 && c.shell, 'casing round the 1.0 fan, and cut away in a cutaway');
  assert.deepEqual(byId(m, 'fire').pos, byId(m, 'burner').pos);
});

test('explode pulls parts apart; the model radius grows', () => {
  const m = jet();
  layoutModel(m);
  assert.ok(modelRadius(m, 1) > modelRadius(m, 0));
  assert.ok(byId(m, 'fan').explode[0] < 0 && byId(m, 'nozzle').explode[0] > 0, 'front goes forward, back goes back');
  assert.ok(byId(m, 'case').explode[1] > 0, 'casing lifts off');
});

test('nest, ring and row layouts', () => {
  const earth = model('nest', [{ name: 'crust', kind: 'shell', r: 1 }, { name: 'mantle', kind: 'shell', r: 0.8 }, { name: 'core', kind: 'ball', r: 0.35 }]);
  layoutModel(earth);
  for (const p of earth.parts) assert.deepEqual(p.pos, [0, 0, 0]);
  const radial = model('ring', Array.from({ length: 5 }, (_, i) => ({ name: `c${i}`, kind: 'cylinder' })));
  layoutModel(radial);
  const d = radial.parts.map((p) => Math.hypot(...p.pos));
  assert.ok(d.every((x) => Math.abs(x - d[0]) < 1e-9 && x > 0), 'all on one circle');
  const row = model('row', [{ name: 'a', kind: 'box' }, { name: 'b', kind: 'ball' }]);
  layoutModel(row);
  assert.ok(row.parts[1].pos[0] > row.parts[0].pos[0]);
  assert.deepEqual(row.parts[0].dir, [0, 1, 0], 'row parts stand upright');
});

test('a pipe arcs from one part to another', () => {
  const m = model('row', [{ name: 'heart', kind: 'ball' }, { name: 'lungs', kind: 'ball' }, { name: 'vein', kind: 'pipe', from: 'heart', to: 'lungs' }]);
  layoutModel(m);
  const v = byId(m, 'vein');
  assert.deepEqual(v.points[0], byId(m, 'heart').pos);
  assert.deepEqual(v.points[v.points.length - 1], byId(m, 'lungs').pos);
  assert.ok(v.points[8][1] > 0, 'arcs above');
  assert.equal(partSamples(v).length, 17);
});

test('flows: through the whole axis, or through named parts; nonsense gives none', () => {
  const m = jet();
  layoutModel(m);
  const all = flowPath(m, 'on');
  assert.ok(all.stops.length >= 6);
  assert.ok(all.stops[0].p[0] < byId(m, 'fan').pos[0] && all.stops.at(-1).p[0] > byId(m, 'nozzle').pos[0], 'enters before the fan, leaves after the nozzle');
  const named = flowPath(m, 'fan,burner,nozzle');
  assert.equal(named.stops.length, 3);
  const mid = alongPath(named, named.length / 2);
  assert.ok(mid.p[0] > byId(m, 'fan').pos[0] && mid.p[0] < byId(m, 'nozzle').pos[0]);
  assert.equal(flowPath(m, 'nothing,here'), null);
});
