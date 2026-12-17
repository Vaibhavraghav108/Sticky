// Guidance (D-030): the ONE window the user shared, streamed by brain/windowcast.py (ScreenCast
// portal + PipeWire, Linux). The first time, the desktop shows its window picker; the choice is
// remembered in <userData>/guide-window (a portal restore token, readable by this user only)
// until the user revokes it, so later guides start without asking.
//
//   const cast = new WindowCast(userDataDir, { onChange({ frac, act, base, nb }) {} });
//   const { w, h } = await cast.start();   // may wait while the user picks
//   const { data, w, h } = await cast.shot(); // raw BGRA of the latest frame
//   cast.stop();
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const SYSTEM_PYTHON = ['/usr/bin/python3', '/bin/python3'].find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || 'python3';

class WindowCast {
  constructor(dataDir, { onChange = () => {}, onEnd = () => {}, log = (l) => console.warn('[guide] windowcast:', l) } = {}) {
    this.log = log;
    this.tokenFile = path.join(dataDir, 'guide-window');
    this.onChange = onChange;
    this.onEnd = onEnd;
    this.child = null;
    this.waiting = []; // shot() calls waiting for their answer, in order
    this.size = null;
  }

  static supported() { return process.platform === 'linux'; }

  // Guidance on every system: this class on Linux, brain/windowcast-electron.js on Windows and macOS.
  static create(dataDir, opts) {
    if (process.platform === 'linux') return new WindowCast(dataDir, opts);
    const { ElectronWindowCast } = require('./windowcast-electron');
    return new ElectronWindowCast(dataDir, opts);
  }
  static supportedAnywhere() {
    return WindowCast.supported() || require('./windowcast-electron').ElectronWindowCast.supported();
  }

  start({ timeoutMs = 180000 } = {}) {
    if (this.child) return this.ready;
    if (!WindowCast.supported()) return Promise.reject(new Error('sharing one window works on Linux only for now'));
    // -I: never import from the current directory or a user site (the repo's myenv has no gi).
    this.child = spawn(SYSTEM_PYTHON, ['-I', path.join(__dirname, 'windowcast.py'), this.tokenFile], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdin.on('error', () => {});
    let buf = '';
    let settle;
    this.ready = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    const timer = setTimeout(() => { settle?.reject(new Error('no window was shared in time')); this.stop(); }, timeoutMs);
    this.child.stdout.on('data', (c) => {
      buf += c.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        let m;
        try { m = JSON.parse(line); } catch { continue; }
        if (m.type === 'ready') { this.size = { w: m.w, h: m.h }; clearTimeout(timer); settle?.resolve(this.size); settle = null; }
        // A real change (never a blinking caret): frac = share of grid cells that changed since
        // the last look, act/base = boxes in window px (now vs. a moment ago / vs. the last shot).
        else if (m.type === 'change') this.onChange({ frac: Number(m.frac) || 0, act: Array.isArray(m.act) ? m.act : [], base: Array.isArray(m.base) ? m.base : [], nb: Number(m.nb) || 0 });
        else if (m.type === 'shot') this.waiting.shift()?.(m);
        else if (m.type === 'error') {
          if (settle) { clearTimeout(timer); settle.reject(new Error(m.message || 'window sharing failed')); settle = null; }
          else this.waiting.shift()?.({ error: m.message });
        }
      }
    });
    let err = '';
    this.child.stderr.on('data', (d) => { const t = d.toString('utf8'); err += t; for (const l of t.split('\n')) if (l.trim()) this.log(l.trim()); });
    this.child.on('exit', (code) => {
      clearTimeout(timer);
      if (settle) settle.reject(new Error(err.trim().split('\n').pop() || `window sharing ended (${code})`));
      settle = null;
      for (const w of this.waiting.splice(0)) w({ error: 'window sharing ended' });
      const was = this.child;
      this.child = null;
      if (was) this.onEnd();
    });
    return this.ready;
  }

  // The latest frame. The file goes in a private temp folder and is deleted once read.
  async shot() {
    if (!this.child) throw new Error('no window is shared');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-guide-'));
    const file = path.join(dir, `${crypto.randomBytes(6).toString('hex')}.bgra`);
    try {
      const m = await new Promise((resolve) => { this.waiting.push(resolve); this.child.stdin.write(`shot ${file}\n`); });
      if (m.error) throw new Error(m.error);
      const data = fs.readFileSync(file);
      if (data.length !== m.w * m.h * 4) throw new Error('a frame came back the wrong size');
      return { data, w: m.w, h: m.h };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  stop() {
    const c = this.child;
    if (!c) return;
    try { c.stdin.write('stop\n'); } catch { /* already gone */ }
    setTimeout(() => { if (c.exitCode === null) c.kill('SIGTERM'); }, 1500);
  }
}

module.exports = { WindowCast };
