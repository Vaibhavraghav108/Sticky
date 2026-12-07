// Phase 0 spike for glide-to-ask (not part of the app). Answers, on this machine:
//   1. While the talk key is held, does a full-screen overlay see the cursor glide over other apps?
//      Two ways are measured: the overlay's own pointer events, and main polling
//      screen.getCursorScreenPoint() (the way startCursorWatch in main.js reads the cursor).
//   2. How long the local screenshot takes, and whether a padded box round the trail crops well.
// Nothing is sent anywhere. Each glide writes glide-N.png (the crop with the trail drawn on it)
// and glide-N.json (the counts) to SPIKE_OUT (default: <tmp>/sticky-glide-spike).
//
// Run (quit Sticky first: both use the same hold key):
//   ELECTRON_OZONE_PLATFORM_HINT=x11 npx electron tools/spike-glide.js --ozone-platform=x11
// Hold Ctrl+Alt+V, glide over something in another app, let go. Ctrl+Alt+Q quits.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow, screen, ipcMain, globalShortcut } = require('electron');
const { startTalkKey } = require('../brain/talkkey');
const { captureScreen, prepareShot } = require('../brain/screenshot');

const OUT = process.env.SPIKE_OUT || path.join(os.tmpdir(), 'sticky-glide-spike');
const PAD = 48; // px round the trail's box: a glide along one line must not cut letters
const POLL_MS = 16;
let win, n = 0, glide = null, pollTimer = null;

function tiny() { win.setShape([{ x: 0, y: 0, width: 1, height: 1 }]); win.setIgnoreMouseEvents(true); }
function full() {
  const { width, height } = win.getBounds();
  win.setShape([{ x: 0, y: 0, width, height }]);
  win.setIgnoreMouseEvents(false);
}

function onDown() {
  if (glide) return;
  const t0 = Date.now();
  const wa = screen.getPrimaryDisplay().workArea;
  glide = { n: ++n, t0, poll: [], shot: null, shotMs: null, shotVia: null, shotError: null };
  // The screen is taken as the key goes down, before the trail is drawn (the overlay is in it).
  const g = glide;
  g.shotPromise = captureScreen().then((s) => { g.shot = s; g.shotMs = s.ms; g.shotVia = s.via; })
    .catch((e) => { g.shotError = String(e.message || e); })
    .finally(() => win.webContents.send('spike', { type: 'shot-ready', at: Date.now() - t0 }));
  full();
  win.webContents.send('spike', { type: 'down' });
  let last = '';
  pollTimer = setInterval(() => {
    const p = screen.getCursorScreenPoint();
    const key = `${p.x},${p.y}`;
    if (key === last) return;
    last = key;
    g.poll.push([p.x - wa.x, p.y - wa.y, Date.now() - t0]);
    // The overlay draws from these: its own pointer events only start ~650 ms after the key
    // goes down (2026-12-07 run), polling from ~28 ms, so the start of a glide was lost.
    win.webContents.send('spike', { type: 'pt', x: p.x - wa.x, y: p.y - wa.y });
  }, POLL_MS);
  console.log(`[spike] glide ${g.n}: key down`);
}

async function onUp() {
  const g = glide;
  if (!g) return;
  clearInterval(pollTimer);
  const heldMs = Date.now() - g.t0;
  const ev = await new Promise((resolve) => {
    ipcMain.once('spike-points', (_e, msg) => resolve(msg));
    win.webContents.send('spike', { type: 'up' });
  });
  tiny();
  await g.shotPromise;
  glide = null;
  // Polling is the trail's source: it covers the whole glide (see 'pt' above).
  const pts = g.poll.length >= 2 ? g.poll.map((p) => [p[0], p[1]]) : ev.points.map((p) => [p[0], p[1]]);
  const report = {
    glide: g.n, heldMs,
    overlayEvents: ev.points.length, overlayFirstMs: ev.points[0]?.[2] ?? null, overlayKinds: ev.kinds,
    pollPoints: g.poll.length, pollFirstMs: g.poll[0]?.[2] ?? null,
    pollSpan: span(g.poll), overlaySpan: span(ev.points),
    usedSource: g.poll.length >= 2 ? 'poll' : 'overlay',
    shotMs: g.shotMs, shotVia: g.shotVia, shotError: g.shotError, shotReadyMs: ev.shotReadyMs,
  };
  if (pts.length >= 2 && g.shot) {
    const wa = screen.getPrimaryDisplay().workArea;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.max(0, Math.min(...xs) - PAD), y0 = Math.max(0, Math.min(...ys) - PAD);
    const x1 = Math.min(wa.width, Math.max(...xs) + PAD), y1 = Math.min(wa.height, Math.max(...ys) + PAD);
    const area = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    try {
      const shot = prepareShot(g.shot, area, { displays: screen.getAllDisplays() });
      report.area = area;
      report.sent = { w: shot.w, h: shot.h, approxImageTokens: Math.round((shot.w * shot.h) / 750) };
      // The trail is drawn onto the crop in the overlay (it has a canvas), then saved here.
      const png = await new Promise((resolve) => {
        ipcMain.once('spike-drawn', (_e, dataUrl) => resolve(dataUrl));
        win.webContents.send('spike', { type: 'draw', jpeg: shot.data, map: shot.map, points: pts });
      });
      fs.writeFileSync(path.join(OUT, `glide-${g.n}.png`), Buffer.from(png.split(',')[1], 'base64'));
    } catch (e) { report.cropError = String(e.message || e); }
  }
  g.shot = null; // the full screenshot is not kept
  fs.writeFileSync(path.join(OUT, `glide-${g.n}.json`), JSON.stringify(report, null, 2));
  console.log('[spike]', JSON.stringify(report));
}

function span(points) {
  if (!points.length) return null;
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

app.whenReady().then(() => {
  fs.mkdirSync(OUT, { recursive: true });
  const { workArea } = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    ...workArea, transparent: true, frame: false, resizable: false, movable: false, hasShadow: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, backgroundColor: '#00000000', show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.loadFile(path.join(__dirname, 'spike-glide.html'));
  win.once('ready-to-show', () => { win.showInactive(); tiny(); });
  startTalkKey({
    globalShortcut, onDown, onUp,
    onStatus: (st) => console.log('[spike] key', JSON.stringify(st)),
  });
  globalShortcut.register('CommandOrControl+Alt+Q', () => app.quit());
  console.log(`[spike] ready. Hold Ctrl+Alt+V and glide; results in ${OUT}. Ctrl+Alt+Q quits.`);
});
