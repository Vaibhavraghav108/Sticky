// I-1: the folder the AI CLIs run in must not name the user (the CLI shows it to the model).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const { makeWorkDir, namesUser, isWorkDir } = createRequire(import.meta.url)('./workdir.js');

test('a path is caught when it holds the login name or the home folder, not a name inside a word', () => {
  const who = { user: 'al', home: '/home/al' };
  assert.equal(namesUser('C:\\Users\\Al\\AppData\\Local\\Temp\\sticky-x', who), true);
  assert.equal(namesUser('/home/al/.config/Sticky', who), true);
  assert.equal(namesUser('/tmp/sticky-alpha1', who), false);
  assert.equal(namesUser('C:\\ProgramData\\Sticky\\w-abc123', who), false);
});

test('Windows: the work folder goes in ProgramData, locked to the user, not in the named temp folder', () => {
  const made = []; const locked = [];
  const dir = makeWorkDir('C:\\Users\\Al\\AppData\\Roaming\\Sticky', {
    platform: 'win32', user: 'Al', home: 'C:\\Users\\Al', tmp: 'C:\\Users\\Al\\AppData\\Local\\Temp',
    programData: path.join(os.tmpdir(), `sticky-wd-test-${process.pid}`, 'ProgramData'),
    mkdtemp: (p) => { const d = `${p}abc123`; made.push(d); return d; }, lock: (d) => locked.push(d),
  });
  assert.match(dir, /ProgramData[\\/]Sticky[\\/]w-abc123$/);
  assert.deepEqual(locked, [dir]);
  assert.equal(namesUser(dir, { user: 'Al', home: 'C:\\Users\\Al' }), false);
  fs.rmSync(path.join(os.tmpdir(), `sticky-wd-test-${process.pid}`), { recursive: true, force: true });
});

test('Windows: if the folder cannot be locked, the next one is used', () => {
  const dir = makeWorkDir('D:\\data', {
    platform: 'win32', user: 'Al', home: 'C:\\Users\\Al', tmp: 'D:\\Temp',
    programData: path.join(os.tmpdir(), `sticky-wd-test2-${process.pid}`, 'ProgramData'),
    mkdtemp: (p) => `${p}abc123`, lock: () => { throw new Error('icacls failed'); },
  });
  assert.equal(dir, 'D:\\Temp\\sticky-abc123');
  fs.rmSync(path.join(os.tmpdir(), `sticky-wd-test2-${process.pid}`), { recursive: true, force: true });
});

test('a temp folder under the home folder is skipped for /tmp', () => {
  const dir = makeWorkDir('/home/al/.config/Sticky', {
    platform: 'linux', user: 'al', home: '/home/al', tmp: '/home/al/tmp', mkdtemp: (p) => `${p}abc123`,
  });
  assert.equal(dir, '/tmp/sticky-abc123');
});

test('the real work folder is private and is the only kind removed on quit', () => {
  const dir = makeWorkDir(os.tmpdir());
  try {
    assert.equal(isWorkDir(dir), true);
    if (process.platform !== 'win32') assert.equal(fs.statSync(dir).mode & 0o077, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.equal(isWorkDir(os.homedir()), false);
  assert.equal(isWorkDir(path.join(os.tmpdir(), 'sticky-')), false);
  assert.equal(isWorkDir('/tmp'), false);
  assert.equal(isWorkDir('C:\\ProgramData\\Sticky'), false);
});
