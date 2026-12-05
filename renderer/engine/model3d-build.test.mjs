// node --test renderer/engine/model3d-build.test.mjs
// The builder that runs AI-written part code (inside the sandbox in the app), and the overlay's
// check of what comes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../node_modules/three/build/three.core.js';
import { makeBuilder } from './model3d-build.js';
import { checkPart, checkPath } from './sandbox3d.js';

const B = makeBuilder(THREE);

test('a part made with the helpers comes back as centred triangles with its colour', () => {
  const r = B.buildPart({ common: 'const L = 4;', code: 'return H.lathe([[0,-L/2],[0.4,-1.6],[0.45,0],[0.3,1.8],[0,L/2]], 0xdee2e6, { axis: "x" });' });
  assert.equal(r.meshes.length, 1);
  const m = r.meshes[0];
  assert.equal(m.color, 0xdee2e6);
  assert.equal(m.double, true);
  assert.ok(m.pos.length > 300 && m.pos.length % 3 === 0);
  assert.ok(m.idx.length % 3 === 0);
  // Lying along x: about 4 long, 0.9 across; centred on itself.
  assert.ok(Math.abs(r.size[0] - 4) < 0.01 && r.size[1] < 1 && r.size[2] < 1, String(r.size));
  assert.ok(r.center.every((c) => Math.abs(c) < 0.05), String(r.center));
  assert.ok(r.samples.length > 10);
  assert.equal(checkPart(r).ok, true);
});

test('a group placed off-centre keeps its place; mirrored pieces keep outward faces', () => {
  const code = 'const w = H.extrude([[0,0],[1.2,0.3],[1.3,0.5],[0,0.4]], 0.06, "#74c0fc"); H.at(w, 0.5, 0, 0.6, Math.PI/2, 0, 0); return H.mirror(w, "z");';
  const r = B.buildPart({ common: '', code });
  assert.equal(r.meshes.length, 2);
  // Both wings: one at z 0.6..1.1, its mirror at -1.1..-0.6; the part sits round x≈1.15.
  assert.ok(Math.abs(r.size[2] - 2.2) < 0.1, String(r.size));
  assert.ok(Math.abs(r.center[0] - 1.15) < 0.2, String(r.center));
  // The mirrored copy's triangles were flipped: its normals still point away from the middle.
  const twin = r.meshes[1];
  let outward = 0, n = 0;
  for (let i = 0; i < twin.idx.length; i += 3 * 7) {
    const [a, b, c] = [twin.idx[i], twin.idx[i + 1], twin.idx[i + 2]].map((k) => new THREE.Vector3(twin.pos[k * 3], twin.pos[k * 3 + 1], twin.pos[k * 3 + 2]));
    const face = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const nor = new THREE.Vector3(twin.nor[twin.idx[i] * 3], twin.nor[twin.idx[i] * 3 + 1], twin.nor[twin.idx[i] * 3 + 2]);
    if (face.lengthSq() > 1e-12) { n++; if (face.dot(nor) > 0) outward++; }
  }
  assert.ok(outward / n > 0.9, `${outward}/${n}`);
});

test('plain THREE code, instanced copies and blobs work', () => {
  const code = `
    const seat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), H.mat("#ff8787"), 12);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 12; i++) { m.makeTranslation(i * 0.2, 0, 0); seat.setMatrixAt(i, m); }
    return H.group(seat, H.blob([0.5, 0.4, 0.3], 0xff8787, { bumps: 0.1 }));`;
  const r = B.buildPart({ code });
  assert.equal(r.meshes.length, 13);
  assert.equal(checkPart(r).ok, true);
});

test('broken, empty or oversized parts fail with a reason instead of crashing', () => {
  assert.throws(() => B.buildPart({ code: 'return 5;' }), /no 3D object/);
  assert.throws(() => B.buildPart({ code: 'return new THREE.Group();' }), /no visible meshes/);
  // Too detailed even at the lowest helper detail (core geometry is not reduced): it fails.
  assert.throws(() => B.buildPart({ code: 'return new THREE.Mesh(new THREE.SphereGeometry(1, 600, 400), H.mat(0xff0000));' }), /too detailed/);
  assert.throws(() => B.buildPart({ code: 'return (' }), SyntaxError);
  assert.throws(() => B.buildPart({ common: 'throw new Error("boom")', code: 'return H.ball(1)' }), /boom/);
});

test('paths: arrays or Vector3s, bad points dropped', () => {
  assert.deepEqual(B.buildPath({ code: 'return [[0,0,0],[1,2,3],[NaN,1,1]];' }).points, [[0, 0, 0], [1, 2, 3]]);
  const r = B.buildPath({ code: 'return [new THREE.Vector3(1,0,0), new THREE.Vector3(2,0,0)];' });
  assert.deepEqual(checkPath(r), { ok: true, points: [[1, 0, 0], [2, 0, 0]] });
  assert.throws(() => B.buildPath({ code: 'return [[0,0,0]];' }), /at least 2/);
});

test('the overlay refuses results that are not plain, sane arrays', () => {
  const good = B.buildPart({ code: 'return H.box(1,1,1,0x00ff00);' });
  assert.equal(checkPart(good).ok, true);
  assert.equal(checkPart({ ...good, meshes: [{ ...good.meshes[0], pos: Array.from(good.meshes[0].pos) }] }).ok, false);
  const bad = { ...good.meshes[0], idx: Uint32Array.from([0, 1, 99999]) };
  assert.equal(checkPart({ ...good, meshes: [bad] }).ok, false);
  const far = { ...good.meshes[0], pos: good.meshes[0].pos.map((v, i) => (i === 0 ? 1e9 : v)) };
  assert.equal(checkPart({ ...good, meshes: [far] }).ok, false);
  assert.equal(checkPart({ ...good, center: [0, 0, 'x'] }).ok, false);
  const c = checkPart({ ...good, meshes: [{ ...good.meshes[0], color: 0x12345678, opacity: 7 }] });
  assert.equal(c.part.meshes[0].color, 0x345678);
  assert.equal(c.part.meshes[0].opacity, 1);
});

// I-88: a part over the vertex budget is built again with fewer segments instead of being lost
// (a DNA backbone: two long tubes and 64 balls at full detail came to ~84k vertices).
test('a part over the vertex budget is rebuilt at lower detail, not dropped', () => {
  const code = `const g = new THREE.Group();
[[1, 0x1c7ed6], [-1, 0xc2255c]].forEach(([s, c]) => {
  const pts = [];
  for (let i = 0; i <= 100; i++) pts.push([-2 + 0.04 * i, s * 0.4 * Math.cos(i / 6), s * 0.4 * Math.sin(i / 6)]);
  g.add(H.tube(pts, 0.062, c));
  for (let i = 0; i < 32; i++) g.add(H.ball(0.082, c, { at: pts[i * 3] }));
});
return g;`;
  const r = B.buildPart({ code });
  assert.equal(r.detail, 0.5);
  const verts = r.meshes.reduce((s, m) => s + m.pos.length / 3, 0);
  assert.ok(verts < 60000 && verts > 5000, String(verts));
  assert.equal(checkPart(r).ok, true);
  // A part within the budget keeps full detail (no detail field).
  assert.equal(B.buildPart({ code: 'return H.ball(1, 0xff0000, { segments: 64 });' }).detail, undefined);
  // The same helper call afterwards is back at full detail.
  const n = B.buildPart({ code: 'return H.ball(1);' }).meshes[0].pos.length / 3;
  assert.equal(n, 33 * 25);
});

test('the sweep, shell, roundBox and bladeRing helpers build, and thin pieces are two-sided', () => {
  const b = makeBuilder(THREE);
  const build = (code) => b.buildPart({ common: '', code });
  assert.equal(build('return H.sweep([[0.1,0],[0,0.05],[-0.1,0],[0,-0.05]], [[0,0,0],[1,0.5,0],[2,0,0.5]], 0xff0000)').meshes.length, 1);
  const shell = build('return H.shell([[0.5,-1],[0.6,0],[0.5,1]], 0.05, 0x00ff00, { axis: "x" })');
  assert.ok(Math.abs(shell.size[0] - 2) < 0.01 && shell.meshes[0].double);
  const rb = build('return H.roundBox(1, 0.5, 0.3, 0.08, 0x0000ff)');
  assert.deepEqual(rb.size.map((v) => +v.toFixed(2)), [1, 0.5, 0.3]);
  const fan = build('return H.bladeRing(12, 0.1, 0.6, 0x888888, { axis: "x" })');
  assert.equal(fan.meshes.length, 12);
  assert.ok(fan.size[1] > 1.1 && fan.size[0] < 0.3); // a disc across y and z, thin along x
  const sheet = build('return H.box(2, 2, 0.01, 0xcccccc)');
  assert.equal(sheet.meshes[0].double, true);
  assert.equal(build('return H.box(1, 1, 1, 0xcccccc)').meshes[0].double, false);
});
