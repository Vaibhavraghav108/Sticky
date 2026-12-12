// Which installs update themselves, which only say a new version is out, and which never check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { updateMode, startUpdater } = createRequire(import.meta.url)('./updater.js');

test('npm start never checks for updates', () => {
  for (const platform of ['win32', 'darwin', 'linux']) assert.equal(updateMode({ isPackaged: false, platform }), 'off');
});

test('Windows installs and Linux AppImages update themselves', () => {
  assert.equal(updateMode({ isPackaged: true, platform: 'win32' }), 'auto');
  assert.equal(updateMode({ isPackaged: true, platform: 'linux', appImage: '/home/u/Sticky.AppImage' }), 'auto');
});

test('unsigned macOS builds and .deb installs only say a new version is out', () => {
  assert.equal(updateMode({ isPackaged: true, platform: 'darwin' }), 'notify');
  assert.equal(updateMode({ isPackaged: true, platform: 'linux' }), 'notify');
});

test('the Settings switch turns checking off', () => {
  assert.equal(updateMode({ isPackaged: true, platform: 'win32', enabled: false }), 'off');
});

test('off loads nothing and reports the current version', async () => {
  const states = [];
  const u = startUpdater({ app: { getVersion: () => '0.1.1' }, mode: 'off', onState: (s) => states.push(s) });
  assert.deepEqual(await u.check(), { status: 'idle', mode: 'off', current: '0.1.1' });
  u.restart(); u.stop();
  assert.equal(states.length, 0);
});
