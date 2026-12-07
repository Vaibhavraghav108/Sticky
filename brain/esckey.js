// Esc that works from any app on Linux Wayland, only while a lesson or a guide runs.
//
// Electron's globalShortcut is an X11 grab: on GNOME Wayland it only sees Esc while one of the
// XWayland windows has the keyboard (I-14). During guidance the user is clicking in their
// browser all the time, so Esc never reached Sticky (owner, 2026-12-07: "bro esc not working").
// The desktop's GlobalShortcuts portal reports a key whichever app is focused (the talk key uses
// it, brain/talkkey.js), so Escape is bound there too, through the same helper, in its own
// portal session that exists ONLY while something plays: closing the session gives Esc back to
// the other apps at once.
//
// Its own app id (stickman-tutor-esc), not the talk key's: GNOME keeps ONE list of shortcuts per
// app, and each BindShortcuts replaces it. Binding Esc and the talk key under the same id in two
// sessions swapped the list every lesson, so GNOME asked to allow Ctrl+Alt+V and Esc again and
// again (owner, 2026-12-07). With an id each, each list stays the same and is allowed once.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { ensureDesktopFile } = require('./talkkey');
const ESC_APP_ID = 'stickman-tutor-esc';

const SYSTEM_PYTHON = ['/usr/bin/python3', '/bin/python3'].find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || 'python3';
const isWayland = () => process.platform === 'linux' && (process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY);

// start(onPress) → stop(). onPress runs once per press (key repeat is ignored).
function startEscKey(onPress, { appId = ESC_APP_ID } = {}) {
  if (!isWayland()) return () => {};
  if (!ensureDesktopFile(appId, 'Sticky: Esc stops a lesson or a guide')) return () => {};
  const child = spawn(SYSTEM_PYTHON, [path.join(__dirname, 'talkkey-portal.py'), appId, 'Escape', 'stop', 'Stop the lesson or guide (Esc)'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', held = false, stopped = false;
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      let m;
      try { m = JSON.parse(line); } catch { continue; }
      if (m.type === 'down' && !held) { held = true; onPress(); }
      else if (m.type === 'up') held = false;
      else if (m.type === 'ready') console.log(`[esc] portal ready (${m.trigger || 'Escape'})`);
      else if (m.type === 'error') console.warn('[esc] portal:', m.message);
    }
  });
  child.stderr.on('data', (d) => { const t = String(d).trim(); if (t) console.warn('[esc] portal:', t.split('\n').pop()); });
  child.on('error', (e) => console.warn('[esc] portal:', e.message));
  return () => {
    if (stopped) return;
    stopped = true;
    try { child.stdin.end(); } catch { /* gone */ }
    child.kill();
  };
}

module.exports = { startEscKey };
