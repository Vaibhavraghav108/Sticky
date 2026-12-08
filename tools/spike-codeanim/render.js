// Spike: play each AI-written animation page (tools/spike-codeanim/gen.js) and save frames.
//
//   env -u ELECTRON_RUN_AS_NODE npx electron tools/spike-codeanim/render.js <dir> --no-sandbox [--every 2500] [--max 95000]
//
// The pages are untrusted model output, so each runs in an off-screen window with no Node
// (nodeIntegration off, context isolation, no preload), every request other than the page file
// itself cancelled (no network), navigation and new windows refused. Frames go to
// <dir>/frames/<name>/frame-NNN.png; render.json records how long each page ran, whether it set
// window.__done, and its console errors. All pages play at once (real time, ~95 s in all).

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, session } = require('electron');

const argv = process.argv.slice(2).filter((a) => a !== '--no-sandbox' && !a.startsWith('--ozone'));
const dir = path.resolve(argv.find((a, i) => !a.startsWith('--') && !['--every', '--max'].includes(argv[i - 1])) || '');
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? Number(argv[i + 1]) : d; };
const EVERY = arg('every', 2500);
const MAX = arg('max', 95000);

function play(file) {
  return new Promise((resolve) => {
    const name = path.basename(file, '.html');
    const frames = path.join(dir, 'frames', name);
    fs.mkdirSync(frames, { recursive: true });
    const win = new BrowserWindow({ width: 1280, height: 720, show: false, useContentSize: true,
      webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true } });
    win.webContents.setFrameRate(30);
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const row = { name, errors: [], done: false, doneMs: null, frames: 0 };
    win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) row.errors.push(String(e.message).slice(0, 200)); });
    win.webContents.on('render-process-gone', (_e, d) => row.errors.push(`renderer gone: ${d.reason}`));
    let n = 0, t0 = 0, finished = false;
    const finish = () => { if (finished) return; finished = true; clearInterval(timer); row.frames = n; try { win.destroy(); } catch { /* gone */ } resolve(row); };
    const timer = setInterval(async () => {
      if (!t0 || win.isDestroyed()) return;
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(frames, `frame-${String(n++).padStart(3, '0')}.png`), img.toPNG());
        const done = await win.webContents.executeJavaScript('window.__done === true', true).catch(() => false);
        if (done && !row.done) { row.done = true; row.doneMs = Date.now() - t0; setTimeout(finish, EVERY + 200); }
      } catch (e) { row.errors.push(`capture: ${e.message}`); }
      if (Date.now() - t0 > MAX) finish();
    }, EVERY);
    win.webContents.once('did-finish-load', () => { t0 = Date.now(); });
    win.webContents.once('did-fail-load', (_e, code, desc) => { row.errors.push(`load failed: ${desc}`); finish(); });
    win.loadFile(file);
  });
}

app.whenReady().then(async () => {
  // No network for the untrusted pages: only the page's own file loads.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => {
    const own = d.url.startsWith(`file://${encodeURI(dir)}/`) && d.url.endsWith('.html');
    cb({ cancel: !own && !d.url.startsWith('data:') && !d.url.startsWith('blob:') });
  });
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).sort().map((f) => path.join(dir, f));
  const rows = await Promise.all(files.map(play));
  for (const r of rows) console.log(`${r.name.padEnd(24)} frames ${String(r.frames).padStart(3)}  ${r.done ? `done at ${Math.round(r.doneMs / 1000)} s` : 'never done'}  errors ${r.errors.length}${r.errors[0] ? '  ' + r.errors[0] : ''}`);
  fs.writeFileSync(path.join(dir, 'render.json'), JSON.stringify(rows, null, 1));
  app.exit(0);
});
app.on('window-all-closed', () => {}); // keep going while windows are made and destroyed
