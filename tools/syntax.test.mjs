// Every app file parses (I-255: a broken renderer/app.js passed npm test, which never loads the
// page, and the app did not start). Run: node --test tools/syntax.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function files(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((d) => {
    const f = path.join(dir, d.name);
    if (d.isDirectory()) return files(f);
    return /\.js$/.test(d.name) && !/\.min\.js$/.test(d.name) ? [f] : [];
  });
}

test('every app file parses', () => {
  const bad = [];
  const list = ['main.js', 'preload.js', ...files('brain'), ...files('renderer'), ...files('profile')];
  assert.ok(list.length > 50);
  for (const f of list) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    // Read from stdin with the file's own kind: browser files are ES modules, the rest CommonJS.
    const esm = /^\s*(import\s|import\{|export\s)/m.test(src);
    const r = spawnSync(process.execPath, ['--check', `--input-type=${esm ? 'module' : 'commonjs'}`, '-'], { input: src, encoding: 'utf8' });
    if (r.status !== 0) bad.push(`${f}: ${r.stderr.split('\n').slice(0, 5).join(' ')}`);
  }
  assert.deepEqual(bad, []);
});
