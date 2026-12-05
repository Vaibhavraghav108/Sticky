// node --test renderer/engine/molecule-shape.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { findMolecule, parseTopology, shape, bondAngle } from './molecule-shape.js';

const build = (name) => { const m = findMolecule(name); const t = parseTopology(m.atoms, m.bonds); return { t, P: shape(t) }; };
const angle = (name, a, b, c) => { const { P } = build(name); return bondAngle(P, a, b, c); };
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got.toFixed(1)} (want ${want}±${tol})`);

test('textbook bond angles come out of atoms and bonds alone', () => {
  near(angle('water', 1, 0, 2), 104.5, 1.5, 'water H-O-H');
  near(angle('NH3', 1, 0, 2), 107, 1.5, 'ammonia H-N-H');
  near(angle('methane', 1, 0, 2), 109.5, 1, 'methane H-C-H');
  near(angle('ozone', 0, 1, 2), 117, 2, 'ozone O-O-O');
  near(angle('ethene', 2, 0, 1), 120, 2, 'ethene H-C=C');
});

test('straight molecules are straight', () => {
  near(angle('CO2', 1, 0, 2), 180, 1, 'CO2');
  near(angle('HCN', 0, 1, 2), 180, 1, 'HCN');
  near(angle('ethyne', 2, 0, 1), 180, 1, 'ethyne');
});

test('benzene is a flat hexagon; ethene is flat', () => {
  for (const name of ['benzene', 'ethene']) {
    const { P } = build(name);
    // orient() turns the thinnest direction to z.
    assert.ok(Math.max(...P.map((p) => Math.abs(p[2]))) < 0.1, `${name} flat`);
  }
  near(angle('benzene', 0, 1, 2), 120, 1.5, 'benzene C-C-C');
});

test('a big ring molecule keeps its bond lengths and no atoms overlap', () => {
  const { t, P } = build('glucose');
  const d = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1], P[i][2] - P[j][2]);
  for (const b of t.bonds) assert.ok(d(b.a, b.b) > 0.85 && d(b.a, b.b) < 1.7, `bond ${t.atoms[b.a].id}-${t.atoms[b.b].id} ${d(b.a, b.b).toFixed(2)}`);
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) assert.ok(d(i, j) > 0.85, `${t.atoms[i].id}/${t.atoms[j].id} overlap`);
});

test('atoms and bonds by number or by id; bad input is refused', () => {
  const a = parseTopology('C O O', '1=2 1=3');
  const b = parseTopology('c o o', 'C1=O1 C1=O2');
  assert.deepEqual(a, b);
  assert.equal(a.bonds[0].order, 2);
  assert.equal(parseTopology('C Xx', '1-2'), null);
  assert.equal(parseTopology('', ''), null);
  assert.equal(findMolecule('H₂O').name, 'water');
  assert.equal(findMolecule('unobtainium'), null);
});

test('every library molecule builds quickly', () => {
  const t0 = performance.now();
  for (const n of ['water', 'co2', 'methane', 'ammonia', 'o2', 'n2', 'ethanol', 'acetic acid', 'benzene', 'glucose', 'sulfuric acid', 'glycine', 'urea']) build(n);
  assert.ok(performance.now() - t0 < 1500, `${Math.round(performance.now() - t0)} ms`);
});
