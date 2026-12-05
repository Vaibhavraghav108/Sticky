// node --test brain/modellib.test.mjs
// The model library (brain/modellib.js): which stored model a new lesson gets, and its replay.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ModelLibrary, replayModel, subjectOf } = require('./modellib.js');
const { parseModelLine } = require('./model3d.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-models-'));
const pieces = [
  { common: 'const k = 1;' },
  { part: 'chamber', label: 'chambers', skin: false, spin: null, code: 'return H.ball(1);' },
  { part: 'valve', label: 'valves', skin: false, spin: null, code: 'return H.ball(0.2);' },
  { part: 'vessel', label: 'big vessels', skin: false, spin: null, code: 'return H.tube([[0,0,0],[1,1,0]], 0.1);' },
  { part: 'stand', label: 'stand', skin: false, spin: null, code: 'return H.box(1,0.1,1);' }, // an extra the modeller added
  { path: 'blood', code: 'return [[0,0,0],[1,1,1]];' },
];

test('the subject ignores articles, plurals and how the model is shown', () => {
  assert.equal(subjectOf('a human heart, cut away to show the four chambers'), subjectOf('Human hearts'));
  assert.equal(subjectOf('A jet airliner showing the engines'), subjectOf('jet airliner'));
  assert.notEqual(subjectOf('a jet engine'), subjectOf('a jet airliner'));
});

test('a stored model is found for the same subject with at least half the requested parts', () => {
  const lib = new ModelLibrary(tmp());
  const spec = parseModelLine('model3d id=h make="a human heart" parts="chamber,valve,vessel"');
  assert.ok(lib.save(spec, pieces));
  assert.deepEqual(lib.find(parseModelLine('model3d id=x make="the human heart, cut open" parts="valve,chamber"')).missing, []);
  assert.deepEqual(lib.find(parseModelLine('model3d id=x make="a human heart" parts="chamber,valve,septum"')).missing, ['septum']);
  assert.deepEqual(lib.find(parseModelLine('model3d id=x make="a human heart" parts="chamber,artery"')).missing, ['artery']);
  assert.equal(lib.find(parseModelLine('model3d id=x make="a human heart" parts="chamber,artery,septum"')), null);
  assert.equal(lib.find(parseModelLine('model3d id=x make="a frog heart" parts="chamber"')), null);
});

test('a differently worded subject still matches, a different thing does not', () => {
  const lib = new ModelLibrary(tmp());
  const jet = [{ common: '' }, ...['casing', 'fan', 'compressor', 'turbine'].map((part) => ({ part, label: part, skin: false, spin: null, code: 'return H.ball(1);' }))];
  lib.save(parseModelLine('model3d id=j make="a turbofan jet engine, cut away" parts="casing,fan,compressor,turbine"'), jet);
  assert.ok(lib.find(parseModelLine('model3d id=x make="a high-bypass turbofan jet engine with its casing open" parts="casing,fan,turbine"')));
  assert.equal(lib.find(parseModelLine('model3d id=x make="a jet airliner" parts="casing,fan"')), null);
  assert.equal(lib.find(parseModelLine('model3d id=x make="a steam engine" parts="casing,fan"')), null);
});

test('a model missing a requested part is not kept', () => {
  const lib = new ModelLibrary(tmp());
  const spec = parseModelLine('model3d id=h make="a human heart" parts="chamber,valve,septum"');
  assert.equal(lib.save(spec, pieces), false);
  assert.equal(lib.list().length, 0);
});

test('the replay sends the requested parts and the extras, not the parts left out', async () => {
  const lib = new ModelLibrary(tmp());
  lib.save(parseModelLine('model3d id=h make="a human heart" parts="chamber,valve,vessel"'), pieces);
  const spec = parseModelLine('model3d id=hh make="human heart" parts="valve,chamber" label="Your heart"');
  const evs = [];
  const run = replayModel(spec, lib.find(spec).model, { emit: (e) => evs.push(e) });
  const res = await run.done;
  assert.ok(res.ok && res.fromLibrary && res.costUsd === 0);
  assert.deepEqual(evs[0].parts, ['valve', 'chamber']);
  assert.deepEqual(evs.filter((e) => e.part).map((e) => e.part), ['chamber', 'valve', 'stand']);
  assert.ok(evs.some((e) => typeof e.common === 'string') && evs.some((e) => e.path === 'blood'));
  assert.ok(evs.every((e) => e.pic === 'hh') && evs.at(-1).done);
});

test('clear empties the library', () => {
  const lib = new ModelLibrary(tmp());
  lib.save(parseModelLine('model3d id=h make="a human heart" parts="chamber"'), pieces);
  lib.clear();
  assert.equal(lib.list().length, 0);
});
