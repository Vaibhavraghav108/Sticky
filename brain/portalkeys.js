// Shortcuts that work from any app on Linux Wayland (I-253).
//
// Electron's globalShortcut is an X11 grab: on GNOME Wayland it only sees a key while one of the
// XWayland windows has the keyboard (I-14). The desktop's GlobalShortcuts portal reports a key
// whichever app is focused, through the helper brain/talkkey-portal.py.
//
// GNOME keeps ONE list of shortcuts per app id and each bind replaces it, so every group of keys
// has its own id and always binds the same list: GNOME then asks to allow it only once (I-151).
const fs = require('fs');
const { spawn } = require('child_process');
const { ensureDesktopFile, PORTAL_PY } = require('./talkkey');

const SYSTEM_PYTHON = ['/usr/bin/python3', '/bin/python3'].find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || 'python3';
const isWayland = () => process.platform === 'linux' && (process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY);

// Raw "down" (repeated while held) and "up" events → one press each. GNOME 50 sometimes sends no
// "up" (2 of 5 holds, 2026-12-06), and waiting for it left a key dead after its first press
// (I-254): a down after a gap longer than the repeat delay is a new press too.
const GAP_MS = 700; // GNOME repeats a held key first after 500 ms, then about every 30 ms
function pressFilter(onPress, now = () => Date.now()) {
  const last = new Map(); // id → time of its last down while held
  return (m) => {
    const id = m.id || '';
    if (m.type === 'up') { last.delete(id); return; }
    if (m.type !== 'down') return;
    const t = now(), fresh = !last.has(id) || t - last.get(id) > GAP_MS;
    last.set(id, t);
    if (fresh) onPress(id);
  };
}

// start({ appId, comment, keys: [{ id, trigger, description }], onPress(id), tag, onFail }) → stop().
// Does nothing outside Wayland (globalShortcut works there). onFail(message): the desktop has no
// portal, or the user refused.
function startPortalKeys({ appId, comment, keys, onPress, tag = 'keys', onFail = () => {} }) {
  if (!isWayland()) return () => {};
  if (!ensureDesktopFile(appId, comment)) { onFail('no .desktop file'); return () => {}; }
  const child = spawn(SYSTEM_PYTHON, [PORTAL_PY, appId, JSON.stringify(keys)], { stdio: ['pipe', 'pipe', 'pipe'] });
  const press = pressFilter(onPress);
  let buf = '', err = '', stopped = false;
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      let m;
      try { m = JSON.parse(line); } catch { continue; }
      if (m.type === 'ready') console.log(`[${tag}] portal ready (${Object.values(m.triggers || {}).join(', ')})`);
      else if (m.type === 'error') err = m.message;
      else press(m);
    }
  });
  child.stderr.on('data', (d) => { err ||= String(d).trim().split('\n').pop(); });
  child.on('error', (e) => { err = e.message; });
  child.stdin.on('error', () => { /* the helper is gone */ });
  child.on('close', () => { if (!stopped) { console.warn(`[${tag}] portal:`, err || 'closed'); onFail(err || 'closed'); } });
  return () => {
    if (stopped) return;
    stopped = true;
    try { child.stdin.end(); } catch { /* gone */ }
    child.kill();
  };
}

module.exports = { startPortalKeys, pressFilter };
