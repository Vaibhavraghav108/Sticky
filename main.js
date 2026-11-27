// Electron main process: one transparent, always-on-top window covering the
// screen. Only the parts the stickman is using accept mouse clicks; everything
// else passes through to the apps underneath.
const { app, BrowserWindow, ipcMain, screen, Menu, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');

// Linux: transparent windows need this; we run through XWayland (see package.json)
// because Wayland does not let apps keep a window above others.
app.commandLine.appendSwitch('enable-transparent-visuals');

const SHOT_MODE = process.argv.includes('--shot');
const SHOT_DIR = process.env.SHOT_DIR || path.join(__dirname, 'shots');
const IS_LINUX = process.platform === 'linux';

let win;

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    x: workArea.x,
    y: workArea.y,
    width: workArea.width,
    height: workArea.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  // Start fully click-through until the renderer reports where the stickman is.
  setHitRects([]);
  if (!IS_LINUX) win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), {
    query: { shot: SHOT_MODE ? '1' : '0' },
  });
  win.once('ready-to-show', () => win.showInactive());

  // Forward renderer console output to the terminal (handy while developing).
  win.webContents.on('console-message', (e) => {
    const { level, message, lineNumber, sourceId } = e;
    console.log(`[renderer:${level}] ${message} (${path.basename(sourceId || '')}:${lineNumber})`);
  });

  if (SHOT_MODE) startShots();
}

// --- Click-through handling -------------------------------------------------
// On Linux (X11/XWayland) we set the window's shape to the interactive regions:
// outside it, the OS delivers clicks to the windows below. Drawing outside the
// shape is clipped too, so the renderer always includes everything it draws.
// On macOS/Windows we use ignore-mouse-events with forwarding instead.
let lastShapeKey = '';
function setHitRects(rects) {
  if (!win || win.isDestroyed()) return;
  const clean = rects
    .map((r) => ({
      x: Math.max(0, Math.round(r.x)),
      y: Math.max(0, Math.round(r.y)),
      width: Math.max(1, Math.round(r.width)),
      height: Math.max(1, Math.round(r.height)),
    }))
    .slice(0, 64);
  const key = JSON.stringify(clean);
  if (key === lastShapeKey) return;
  lastShapeKey = key;
  if (IS_LINUX) {
    // An empty shape would make the window disappear entirely on some WMs;
    // a 1x1 corner pixel is effectively nothing.
    win.setShape(clean.length ? clean : [{ x: 0, y: 0, width: 1, height: 1 }]);
  }
}

ipcMain.on('hit-rects', (_e, rects) => setHitRects(rects));

// Non-Linux: renderer says whether the cursor is over something interactive.
ipcMain.on('set-interactive', (_e, on) => {
  if (IS_LINUX || !win) return;
  win.setIgnoreMouseEvents(!on, { forward: true });
});

ipcMain.on('show-menu', () => {
  const send = (cmd) => () => win.webContents.send('command', cmd);
  Menu.buildFromTemplate([
    { label: 'Demo: How DNS works', click: send('demo:dns') },
    { label: 'Demo: Recursion (factorial)', click: send('demo:recursion') },
    { type: 'separator' },
    { label: 'Stop', click: send('stop') },
    { label: 'Speed: normal', click: send('speed:1') },
    { label: 'Speed: slow', click: send('speed:0.6') },
    { type: 'separator' },
    { label: 'Quit stickman', click: () => app.quit() },
  ]).popup({ window: win });
});

// --- Screenshot mode (for development) ----------------------------------------
// `npm run shot` plays the demo and saves frames so the animation can be checked
// without watching the screen.
function startShots() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  let n = 0;
  const every = Number(process.env.SHOT_EVERY || 1500);
  const total = Number(process.env.SHOT_TOTAL || 30000);
  const timer = setInterval(async () => {
    if (!win || win.isDestroyed()) return;
    const img = await win.webContents.capturePage();
    const file = path.join(SHOT_DIR, `frame-${String(n++).padStart(3, '0')}.png`);
    fs.writeFileSync(file, img.toPNG());
  }, every);
  setTimeout(() => {
    clearInterval(timer);
    app.quit();
  }, total);
}

app.whenReady().then(() => {
  // Small delay: transparency on Linux sometimes fails if the window is
  // created before the compositor connection is fully set up.
  setTimeout(createWindow, IS_LINUX ? 300 : 0);
  globalShortcut.register('CommandOrControl+Alt+Q', () => app.quit());
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
