// node --test brain/model3d.test.mjs
// The 3D modeller (brain/model3d.js): which lines it builds, how its streamed answer is split
// into parts, and that the example in its own prompt really builds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as THREE from '../node_modules/three/build/three.core.js';
import { makeBuilder } from '../renderer/engine/model3d-build.js';
import { checkPart } from '../renderer/engine/sandbox3d.js';

const require = createRequire(import.meta.url);
const { parseModelLine, SectionSplitter, buildModel, repairPart, MODEL3D_SYSTEM } = require('./model3d.js');

test('only a model3d line that says what to make is built by the AI', () => {
  const s = parseModelLine('model3d id=jet make="a jet airliner, cut away" parts="fuselage, combustion chamber,fan" label="jet"');
  assert.deepEqual(s.parts, ['fuselage', 'combustion_chamber', 'fan']);
  assert.equal(s.labels.combustion_chamber, 'combustion chamber');
  assert.equal(s.id, 'jet');
  assert.equal(s.title, 'jet');
  assert.equal(parseModelLine('model3d heart of="a human heart"').id, 'heart');
  assert.equal(parseModelLine('model3d id=jet cut=on'), null);
  assert.equal(parseModelLine('model3d id=jet layout=axis label="jet engine"'), null);
  assert.equal(parseModelLine('say who=me text="model3d"'), null);
});

test('the streamed answer splits into common, parts (label, flags) and paths', () => {
  const out = [];
  const sp = new SectionSplitter((x) => out.push(x));
  const text = '```js\n@common\nconst a = 1;\n@part Fan Blades | the fan | spin=x, skin\nreturn H.ball(a);\n@part empty | nothing |\n@path Air\nreturn [[0,0,0],[1,0,0]];\n```\n';
  // Arrives in small pieces, cut anywhere.
  for (let i = 0; i < text.length; i += 7) sp.push(text.slice(i, i + 7));
  sp.finish();
  assert.deepEqual(out, [
    { common: 'const a = 1;' },
    { part: 'fan_blades', label: 'the fan', skin: true, spin: 'x', code: 'return H.ball(a);' },
    { path: 'air', code: 'return [[0,0,0],[1,0,0]];' },
  ]);
});

test('buildModel streams pieces as events and reports what it built', async () => {
  const evs = [];
  const answer = '@part body | the body | skin\nreturn H.ball(1);\n@part wheel | |spin=z\nreturn H.cyl(0.3,0.3,0.1,0x333333,{axis:"z"});\n';
  const modelImpl = ({ onText }) => ({ cancel() {}, done: Promise.resolve().then(() => { onText(answer.slice(0, 20)); onText(answer.slice(20)); return { ok: true, model: 'stand-in', costUsd: 0.01 }; }) });
  const spec = parseModelLine('model3d id=car make="a toy car" parts="body,wheel"');
  const run = buildModel(spec, { emit: (e) => evs.push(e), modelImpl });
  const r = await run.done;
  assert.equal(r.ok, true);
  assert.equal(r.pieces.length, 2);
  assert.equal(evs[0].head, 'm3d');
  assert.ok(evs.every((e) => e.type === 'pic' && e.pic === 'car' && e.m3d));
  assert.equal(evs[2].label, 'wheel'); // no label written: the lesson's name for it
  assert.deepEqual(evs.at(-1), { type: 'pic', pic: 'car', m3d: true, done: true, ok: true });
});

test('an answer with no parts is a failure', async () => {
  const modelImpl = ({ onText }) => ({ cancel() {}, done: Promise.resolve().then(() => { onText('Sorry, I cannot.'); return { ok: true }; }) });
  const r = await buildModel(parseModelLine('model3d id=x make="a thing"'), { emit: () => {}, modelImpl }).done;
  assert.equal(r.ok, false);
});

test('the example in the modeller prompt builds in the sandbox builder', () => {
  const ex = MODEL3D_SYSTEM.slice(MODEL3D_SYSTEM.indexOf('EXAMPLE'));
  const secs = [];
  const sp = new SectionSplitter((x) => secs.push(x));
  sp.push(ex.slice(ex.indexOf('@common')));
  sp.finish();
  const B = makeBuilder(THREE);
  const common = secs.find((x) => x.common != null).common;
  const parts = secs.filter((x) => x.part);
  assert.deepEqual(parts.map((p) => p.part), ['base', 'housing', 'coil', 'blades']);
  for (const p of parts) assert.equal(checkPart(B.buildPart({ common, code: p.code })).ok, true, p.part);
  assert.equal(B.buildPath({ common, code: secs.find((x) => x.path).code }).points.length, 4);
});

// I-88: a part whose code did not build is asked for once more, with its error.
test('repairPart sends the error and the old code, and emits the fixed part under the same name', async () => {
  const evs = [];
  let asked = '';
  const answer = '@part casing | outer casing | skin\nreturn H.lathe([[0.5,-2],[0.6,0],[0.5,2]], 0xadb5bd, { axis: "x" });\n';
  const modelImpl = ({ user, onText }) => { asked = user; return { cancel() {}, done: Promise.resolve().then(() => { onText(answer); return { ok: true, model: 'stand-in', costUsd: 0.004 }; }) }; };
  const spec = parseModelLine('model3d id=jet make="a jet engine" parts="casing,fan"');
  const piece = { part: 'casing', label: 'outer casing', skin: true, spin: null, code: 'return H.lathe([], 0x adb5bd);' };
  const r = await repairPart(spec, { common: 'const L = 4;', piece, error: 'Invalid or unexpected token' }, { emit: (e) => evs.push(e), modelImpl }).done;
  assert.equal(r.ok, true);
  assert.match(asked, /did not build: Invalid or unexpected token/);
  assert.match(asked, /0x adb5bd/);
  assert.match(asked, /@part casing \| outer casing \| skin/);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].part, 'casing');
  assert.equal(evs[0].skin, true);
  assert.equal(evs[0].repair, true);
  assert.match(evs[0].code, /H\.lathe/);
});

test('repairPart takes a bare code answer too, and reports a failed call without emitting', async () => {
  const evs = [];
  const spec = parseModelLine('model3d id=jet make="a jet engine" parts="casing"');
  const piece = { part: 'casing', label: 'casing', code: 'return (' };
  const bare = ({ onText }) => ({ cancel() {}, done: Promise.resolve().then(() => { onText('return H.box(1,1,1,0x888888);'); return { ok: true }; }) });
  const r = await repairPart(spec, { piece, error: 'x' }, { emit: (e) => evs.push(e), modelImpl: bare }).done;
  assert.equal(r.ok, true);
  assert.equal(evs[0].code, 'return H.box(1,1,1,0x888888);');
  const failed = () => ({ cancel() {}, done: Promise.resolve({ ok: false, error: 'rate limit' }) });
  const f = await repairPart(spec, { piece, error: 'x' }, { emit: (e) => evs.push(e), modelImpl: failed }).done;
  assert.equal(f.ok, false);
  assert.equal(evs.length, 1);
});

test('with a stored base, its parts come at once and the modeller writes only the missing ones', async () => {
  const base = [{ common: 'const s = 1;' }, { part: 'body', label: 'body', skin: true, spin: null, code: 'return H.box(2,1,1);' }];
  let asked = '';
  // A modeller that ignores the instruction and writes @common and body again: both are dropped.
  const answer = '@common\nconst s = 9;\n@part body | body |\nreturn H.ball(1);\n@part wheel | wheel | spin=z\nreturn H.cyl(0.3,0.3,0.1);\n';
  const modelImpl = ({ user, onText }) => { asked = user; return { cancel() {}, done: Promise.resolve().then(() => { onText(answer); return { ok: true, costUsd: 0.002 }; }) }; };
  const evs = [];
  const spec = parseModelLine('model3d id=car make="a toy car" parts="body,wheel"');
  const r = await buildModel(spec, { emit: (e) => evs.push(e), modelImpl, base }).done;
  assert.match(asked, /ALREADY BUILT[\s\S]*Write ONLY the missing parts[^\n]*wheel/);
  assert.doesNotMatch(asked.split('Write ONLY')[1], /body/);
  assert.deepEqual(evs.slice(1, 3), base.map((p) => ({ type: 'pic', pic: 'car', m3d: true, ...p })));
  assert.deepEqual(evs.filter((e) => e.part).map((e) => e.part), ['body', 'wheel']);
  assert.equal(evs.filter((e) => typeof e.common === 'string').length, 1);
  assert.ok(r.ok);
  assert.deepEqual(r.adapted, { kept: 1, added: 1 });
  assert.equal(r.pieces.length, 3);
});
