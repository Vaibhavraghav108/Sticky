// The hold-to-talk key (setting `talk`): hold Ctrl+Alt+V, speak, let go. Electron's
// globalShortcut only reports a key going down, never up, so the key is read another way:
//   Linux Wayland → the desktop's GlobalShortcuts portal (brain/talkkey-portal.py). An X11 key
//                   hook only sees keys while an X11 window is focused (the I-14 limit).
//   elsewhere     → uiohook-napi, a keyboard hook (X11, macOS, Windows). macOS asks for
//                   Accessibility permission. Neither macOS nor Windows has been tried.
//   neither works → globalShortcut as a toggle: press once to start, once more to stop.
// Every backend's events go through HoldKey, which turns them into one down and one up.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const APP_ID = 'stickman-tutor';
const LABEL = process.platform === 'darwin' ? '⌘+⌥+V' : 'Ctrl+Alt+V';

// Turns raw "down" (repeated while held: key repeat) and "up" events into one down and one up.
// GNOME 50 sometimes sent no Deactivated when the key was let go (2 of 5 holds in a 2026-12-06
// test), so once key repeat has been seen, a gap in the repeats also means "let go". Before the
// first repeat (about 0.5 s) there is no such clock: a missing up then ends at `maxMs`.
class HoldKey {
  constructor({ onDown, onUp, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout, repeatGapMs = 300, maxMs = 30000 }) {
    Object.assign(this, { onDown, onUp, now, setTimer, clearTimer, repeatGapMs, maxMs });
    this.held = false;
    this.timer = null;
    this.repeats = 0;
    this.since = 0;
  }
  down() {
    if (!this.held) {
      this.held = true;
      this.repeats = 0;
      this.since = this.now();
      this.arm(this.maxMs);
      this.onDown();
      return;
    }
    this.repeats++;
    this.arm(Math.min(this.repeatGapMs, Math.max(0, this.maxMs - (this.now() - this.since))));
  }
  up() {
    if (!this.held) return;
    this.held = false;
    this.clearTimer(this.timer);
    this.timer = null;
    this.onUp();
  }
  arm(ms) {
    this.clearTimer(this.timer);
    this.timer = this.setTimer(() => { this.timer = null; this.up(); }, ms);
  }
}

// The portal knows an unsandboxed app by a .desktop file named after its id. Hidden
// (NoDisplay): it is not a launcher, only the app's name for the portal's permission dialog.
function ensureDesktopFile(appId = APP_ID, comment = 'Stickman Tutor: hold Ctrl+Alt+V to talk') {
  const dir = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'applications');
  const file = path.join(dir, `${appId}.desktop`);
  const text = ['[Desktop Entry]', 'Type=Application', 'Name=Sticky', `Comment=${comment}`, `Exec=${JSON.stringify(process.execPath)}`, 'NoDisplay=true', ''].join('\n');
  try {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return true;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, text);
    return true;
  } catch (e) {
    console.warn('[talk] could not write', file, e.message);
    return false;
  }
}

// The installed app's files are in app.asar, which python cannot read: *.py lies beside it (asarUnpack).
const PORTAL_PY = path.join(__dirname, 'talkkey-portal.py').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
const SYSTEM_PYTHON = ['/usr/bin/python3', '/bin/python3'].find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || 'python3';
const isWayland = () => process.platform === 'linux' && (process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY);

// start({ onDown, onUp, onStatus, globalShortcut }) → stop(). onStatus gets
// { state:'ready', how:'portal'|'hook'|'toggle', key } or { state:'error', message }.
function startTalkKey({ onDown, onUp, onStatus = () => {}, globalShortcut }) {
  const hold = new HoldKey({ onDown, onUp });
  let stopped = false;
  let stopNow = () => {};

  function viaToggle(why) {
    if (stopped) return;
    if (why) console.warn('[talk] hold key unavailable:', why);
    const ok = globalShortcut?.register('CommandOrControl+Alt+V', () => (hold.held ? hold.up() : hold.down()));
    if (!ok) { onStatus({ state: 'error', message: `${LABEL} is taken by another app` }); return; }
    // No key repeat reaches a toggle: only the press again (or maxMs) ends it.
    stopNow = () => { globalShortcut.unregister('CommandOrControl+Alt+V'); hold.up(); };
    onStatus({ state: 'ready', how: 'toggle', key: LABEL });
  }

  function viaHook() {
    let hook;
    try { hook = require('uiohook-napi'); } catch (e) { viaToggle(e.message); return; }
    const { uIOhook, UiohookKey: K } = hook;
    // macOS: Cmd+Option+V, like the app's other shortcuts (CommandOrControl).
    const mac = process.platform === 'darwin';
    const ctrl = new Set(mac ? [K.Meta, K.MetaRight] : [K.Ctrl, K.CtrlRight]), alt = new Set([K.Alt, K.AltRight]);
    const down = (e) => { if (e.keycode === K.V && (mac ? e.metaKey : e.ctrlKey) && e.altKey) hold.down(); };
    const up = (e) => { if (hold.held && (e.keycode === K.V || ctrl.has(e.keycode) || alt.has(e.keycode))) hold.up(); };
    try {
      uIOhook.on('keydown', down);
      uIOhook.on('keyup', up);
      uIOhook.start();
    } catch (e) { viaToggle(e.message); return; }
    stopNow = () => { uIOhook.off('keydown', down); uIOhook.off('keyup', up); try { uIOhook.stop(); } catch { /* already stopped */ } hold.up(); };
    onStatus({ state: 'ready', how: 'hook', key: LABEL });
  }

  function viaPortal() {
    if (!ensureDesktopFile()) { viaHook(); return; }
    const child = spawn(SYSTEM_PYTHON, [PORTAL_PY, APP_ID, 'CTRL+ALT+v'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let buf = '', ready = false, err = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let m;
        try { m = JSON.parse(line); } catch { continue; }
        if (m.type === 'down') hold.down();
        else if (m.type === 'up') hold.up();
        else if (m.type === 'ready') { ready = true; onStatus({ state: 'ready', how: 'portal', key: prettyTrigger(m.trigger) || LABEL }); }
        else if (m.type === 'error') err = m.message;
      }
    });
    child.stderr.on('data', (d) => { err ||= String(d).trim().split('\n').pop(); });
    child.on('error', (e) => { err = e.message; });
    child.on('close', () => {
      hold.up();
      if (stopped) return;
      // No portal (or refused) before it was ready: try the hook, then the toggle.
      if (!ready) { console.warn('[talk] portal:', err || 'closed'); viaHook(); return; }
      onStatus({ state: 'error', message: err || 'the shortcut stopped working' });
    });
    stopNow = () => { try { child.stdin.end(); } catch { /* gone */ } child.kill(); hold.up(); };
  }

  if (isWayland()) viaPortal(); else viaHook();
  return () => { stopped = true; stopNow(); };
}

// "Press <Control><Alt>v" → "Ctrl+Alt+V" (the desktop may have given another key).
function prettyTrigger(s) {
  const t = String(s || '').replace(/^Press\s+/i, '').trim();
  if (!t) return '';
  const mods = [...t.matchAll(/<(\w+)>/g)].map((m) => ({ control: 'Ctrl', primary: 'Ctrl', alt: 'Alt', shift: 'Shift', super: 'Super', meta: 'Super' }[m[1].toLowerCase()] || m[1]));
  const key = t.replace(/<\w+>/g, '').trim();
  return [...mods, key.length === 1 ? key.toUpperCase() : key].join('+');
}

module.exports = { startTalkKey, HoldKey, prettyTrigger, ensureDesktopFile, PORTAL_PY };
