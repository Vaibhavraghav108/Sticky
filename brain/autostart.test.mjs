// Start at login: only installed copies; the system's own record decides what the switch shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { getAutostart, setAutostart, linuxEntry, linuxFile } = createRequire(import.meta.url)('./autostart.js');

test('npm start cannot be started at login', () => {
  const app = { isPackaged: false, setLoginItemSettings: () => assert.fail('must not register a bare Electron') };
  assert.equal(setAutostart(app, true, { platform: 'win32' }).supported, false);
});

test('Windows and macOS use the login item and read it back', () => {
  let item = { openAtLogin: false };
  const app = { isPackaged: true, setLoginItemSettings: (s) => { item = { ...s }; }, getLoginItemSettings: () => item };
  assert.deepEqual(setAutostart(app, true, { platform: 'win32' }), { supported: true, on: true, note: '' });
  item = { openAtLogin: true, status: 'requires-approval' };
  assert.match(getAutostart(app, { platform: 'darwin' }).note, /Login Items/);
});

test('Linux writes and removes an autostart entry', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-autostart-'));
  const env = { XDG_CONFIG_HOME: dir, APPIMAGE: '/home/a b/Sticky.AppImage' };
  const app = { isPackaged: true };
  try {
    assert.equal(setAutostart(app, true, { platform: 'linux', env }).on, true);
    assert.match(fs.readFileSync(linuxFile(env), 'utf8'), /^Exec="\/home\/a b\/Sticky.AppImage" --ozone-platform=x11$/m);
    assert.equal(setAutostart(app, false, { platform: 'linux', env }).on, false);
    assert.equal(fs.existsSync(linuxFile(env)), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a plain path is not quoted', () => {
  assert.match(linuxEntry({ execPath: '/opt/Sticky/sticky' }), /^Exec=\/opt\/Sticky\/sticky --ozone-platform=x11$/m);
});
