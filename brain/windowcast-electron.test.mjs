// brain/windowcast-electron.js: choosing the window on Windows and macOS (the list, Sticky's own
// windows left out, the remembered choice). Electron is replaced by a stand-in: no capture runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';

const fake = {
  sources: [],
  own: ['window:1:0'],
  screen: 'granted',
  BrowserWindow: { getAllWindows: () => fake.own.map((id) => ({ getMediaSourceId: () => id })) },
  desktopCapturer: { getSources: async () => fake.sources },
  systemPreferences: { getMediaAccessStatus: () => fake.screen },
  ipcMain: { on() {}, removeListener() {} },
};
const resolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'electron' ? 'electron-stand-in' : resolve.call(this, req, ...rest); };
Module._cache['electron-stand-in'] = { id: 'electron-stand-in', filename: 'electron-stand-in', loaded: true, exports: fake };
const { ElectronWindowCast } = createRequire(import.meta.url)('./windowcast-electron.js');

const src = (id, name) => ({ id, name, thumbnail: { isEmpty: () => true, toDataURL: () => '' } });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-cast-test-'));

test('the picker lists other apps, never Sticky itself, and the choice is remembered', async () => {
  const dir = tmp();
  fake.sources = [src('window:1:0', 'Sticky'), src('window:2:0', 'Chrome'), src('window:3:0', 'Excel')];
  let shown = null;
  const cast = new ElectronWindowCast(dir, { log() {}, pick: async (list) => { shown = list.map((s) => s.name); return 'window:3:0'; } });
  const chosen = await cast.choose();
  assert.deepEqual(shown, ['Chrome', 'Excel']);
  assert.equal(chosen.name, 'Excel');
  // Next time the same window is used without asking.
  const again = new ElectronWindowCast(dir, { log() {}, pick: async () => assert.fail('picker shown again') });
  assert.equal((await again.choose()).name, 'Excel');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a remembered window that is gone shows the picker again', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'guide-window'), JSON.stringify({ id: 'window:9:0', name: 'Old' }));
  fake.sources = [src('window:2:0', 'Chrome')];
  let asked = false;
  const cast = new ElectronWindowCast(dir, { log() {}, pick: async () => { asked = true; return 'window:2:0'; } });
  assert.equal((await cast.choose()).name, 'Chrome');
  assert.equal(asked, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('cancelling the picker, or no windows at all, ends with a clear reason', async () => {
  const dir = tmp();
  fake.sources = [src('window:2:0', 'Chrome')];
  await assert.rejects(new ElectronWindowCast(dir, { log() {}, pick: async () => null }).choose(), /closed without picking/);
  fake.sources = [];
  await assert.rejects(new ElectronWindowCast(dir, { log() {}, pick: async () => 'x' }).choose(), /no windows to share/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('macOS without Screen Recording says where to turn it on', { skip: process.platform !== 'darwin' }, async () => {
  fake.screen = 'denied';
  await assert.rejects(new ElectronWindowCast(tmp(), { log() {} }).choose(), /Screen Recording/);
  fake.screen = 'granted';
});
