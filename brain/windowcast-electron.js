// Guidance (D-030) on Windows and macOS: the ONE window the user picked, streamed with Electron's
// own capture (desktopCapturer + a hidden page, renderer/cast.html). Same interface as the Linux
// WindowCast (brain/windowcast.js), so brain/guidance.js does not care which one runs:
//
//   const cast = new ElectronWindowCast(userDataDir, { onChange, onEnd, log, pick });
//   const { w, h } = await cast.start();     // may wait while the user picks
//   const { data, w, h } = await cast.shot(); // raw BGRA of the latest frame
//   cast.stop();
//
// There is no system window picker here (Linux has the desktop portal's), so pick(sources) asks
// the overlay: sources are { id, name, thumb (data URL) } and it resolves to an id, or null if
// the user cancelled. The choice is remembered in <userData>/guide-window ({ id, name }, this
// user only) while that window still exists, so the next guide starts without asking.
// macOS: capturing another app's window needs Screen Recording permission (System Settings).
const fs = require('fs');
const path = require('path');
const { BrowserWindow, desktopCapturer, ipcMain, systemPreferences } = require('electron');
const { Detector } = require('./changegrid');

const IS_MAC = process.platform === 'darwin';

class ElectronWindowCast {
  constructor(dataDir, { onChange = () => {}, onEnd = () => {}, log = (l) => console.warn('[guide] windowcast:', l), pick = async () => null } = {}) {
    Object.assign(this, { onChange, onEnd, log, pick });
    this.memFile = path.join(dataDir, 'guide-window');
    this.win = null;
    this.size = null;
    this.detector = new Detector();
    this.waiting = new Map(); // shot reqId → resolve
    this.reqId = 0;
    this.handlers = null;
  }

  static supported() { return process.platform === 'win32' || process.platform === 'darwin'; }

  // Windows the user may share: not Sticky's own (its overlay is a screen-sized window too).
  async sources() {
    const own = new Set(BrowserWindow.getAllWindows().map((w) => { try { return w.getMediaSourceId(); } catch { return ''; } }));
    const list = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false });
    return list.filter((s) => s.name && !own.has(s.id) && !/^Sticky( window share)?$/.test(s.name));
  }

  remembered() {
    try { const m = JSON.parse(fs.readFileSync(this.memFile, 'utf8')); return m && typeof m.id === 'string' ? m : null; } catch { return null; }
  }

  remember(src) {
    try { fs.writeFileSync(this.memFile, JSON.stringify({ id: src.id, name: src.name }), { mode: 0o600 }); } catch { /* the picker shows again next time */ }
  }

  async choose() {
    if (IS_MAC) {
      const st = systemPreferences.getMediaAccessStatus('screen');
      this.log(`macOS screen recording: ${st}`);
      if (st === 'denied' || st === 'restricted') throw new Error('Sticky needs Screen Recording: System Settings, Privacy & Security, Screen Recording, turn on Sticky, then reopen Sticky');
    }
    const list = await this.sources();
    const mem = this.remembered();
    const again = mem && list.find((s) => s.id === mem.id);
    if (again) { this.log(`using the remembered window: ${again.name}`); return again; }
    if (!list.length) throw new Error(IS_MAC ? 'no windows to share: check Screen Recording for Sticky in System Settings' : 'no windows to share');
    const id = await this.pick(list.map((s) => ({ id: s.id, name: s.name.slice(0, 120), thumb: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL() })));
    if (!id) throw new Error('the window picker was closed without picking a window');
    const src = list.find((s) => s.id === id);
    if (!src) throw new Error('that window is gone');
    this.remember(src);
    return src;
  }

  start({ timeoutMs = 180000 } = {}) {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const src = await this.choose();
      this.log(`sharing: ${src.name}`);
      return await this.open(src.id, timeoutMs);
    })();
    this.ready.catch(() => this.stop());
    return this.ready;
  }

  open(id, timeoutMs) {
    // A separate session: nothing else of Sticky's shares this page's storage or permissions.
    const win = new BrowserWindow({
      show: false, width: 200, height: 120, skipTaskbar: true, focusable: false,
      webPreferences: { preload: path.join(__dirname, 'cast-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, partition: 'sticky-cast' },
    });
    this.win = win;
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    const from = (e) => this.win === win && !win.isDestroyed() && e.sender === win.webContents;
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (fn, v) => { if (!settled) { settled = true; clearTimeout(timer); fn(v); } };
      const timer = setTimeout(() => settle(reject, new Error('the window share did not start in time')), Math.min(timeoutMs, 30000));
      const h = {
        'cast:ready': (e, size) => { if (!from(e)) return; this.size = { w: Number(size?.w) || 0, h: Number(size?.h) || 0 }; settle(resolve, this.size); },
        'cast:grid': (e, m) => {
          if (!from(e) || !m?.grid) return;
          this.size = { w: Number(m.w) || this.size?.w || 0, h: Number(m.h) || this.size?.h || 0 };
          const ev = this.detector.feed(Uint8Array.from(m.grid), performance.now() / 1000, this.size.w, this.size.h);
          if (ev) this.onChange(ev);
        },
        'cast:frame': (e, m) => {
          if (!from(e)) return;
          const done = this.waiting.get(m?.reqId);
          this.waiting.delete(m?.reqId);
          if (m?.grid) this.detector.setBase(Uint8Array.from(m.grid)); // progress is measured from here on
          done?.(m);
        },
        'cast:ended': (e) => { if (from(e)) this.end(); },
        'cast:error': (e, message) => {
          if (!from(e)) return;
          this.log(String(message));
          if (!settled) settle(reject, new Error(String(message) || 'window sharing failed'));
          else this.end();
        },
      };
      for (const [ch, fn] of Object.entries(h)) ipcMain.on(ch, fn);
      this.handlers = h;
      win.webContents.on('render-process-gone', () => { settle(reject, new Error('window sharing stopped')); this.end(); });
      win.loadFile(path.join(__dirname, '..', 'renderer', 'cast.html'))
        .then(() => { if (this.win === win) win.webContents.send('cast:open', id); })
        .catch((err) => settle(reject, err));
    });
  }

  // The latest frame as raw BGRA rows (what the Linux helper gives).
  async shot() {
    if (!this.win || this.win.isDestroyed()) throw new Error('no window is shared');
    const reqId = ++this.reqId;
    const m = await new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.waiting.delete(reqId); reject(new Error('no frame came back')); }, 5000);
      this.waiting.set(reqId, (v) => { clearTimeout(t); resolve(v); });
      this.win.webContents.send('cast:shot', reqId);
    });
    if (m.error) throw new Error(m.error);
    const w = Number(m.w), h = Number(m.h);
    const data = Buffer.from(m.data.buffer || m.data, m.data.byteOffset || 0, m.data.byteLength);
    if (data.length !== w * h * 4) throw new Error('a frame came back the wrong size');
    for (let o = 0; o < data.length; o += 4) { const r = data[o]; data[o] = data[o + 2]; data[o + 2] = r; } // RGBA → BGRA
    return { data, w, h };
  }

  end() {
    const was = this.win;
    this.stop();
    if (was) this.onEnd();
  }

  stop() {
    const win = this.win;
    this.win = null;
    if (this.handlers) { for (const [ch, fn] of Object.entries(this.handlers)) ipcMain.removeListener(ch, fn); this.handlers = null; }
    for (const done of this.waiting.values()) done({ error: 'window sharing ended' });
    this.waiting.clear();
    if (win && !win.isDestroyed()) {
      try { win.webContents.send('cast:stop'); } catch { /* gone */ }
      setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 200);
    }
  }
}

module.exports = { ElectronWindowCast };
