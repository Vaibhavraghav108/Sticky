// Electron main process: one transparent, always-on-top window covering the
// screen. Only the parts the stickman is using accept mouse clicks; everything
// else passes through to the apps underneath. Also hosts the "brain" that
// turns what you're reading into a lesson script via Claude Code.
const { app, BrowserWindow, ipcMain, screen, Menu, Tray, nativeImage, globalShortcut, clipboard, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { Brain } = require('./brain');

// Linux: transparent windows need this; we run through XWayland (see package.json)
// because Wayland does not let apps keep a window above others.
app.commandLine.appendSwitch('enable-transparent-visuals');

const SHOT_MODE = process.argv.includes('--shot');
const SHOT_DIR = process.env.SHOT_DIR || path.join(__dirname, 'shots');
const IS_LINUX = process.platform === 'linux';
const IS_MAC = process.platform === 'darwin';

let win;
let brain;

// --- Settings (stored in the per-user app data folder) ------------------------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { tier: 'fast', depth: 'simple', speed: 1 };
function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch {}
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch {}
}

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
    // macOS: deliver the click even when the overlay isn't the key window,
    // instead of eating it to activate the window (felt like a dead tap).
    acceptFirstMouse: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  // Stay visible over full-screen apps too (macOS puts each full-screen app in
  // its own Space; visibleOnFullScreen joins those Spaces). Order matters on
  // macOS: join all Spaces first, then raise the level.
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  // Work area changes when an app goes full screen (menu bar/dock hide) or the
  // dock moves; keep the overlay covering it so the stickman stays in the corner.
  screen.on('display-metrics-changed', fitToWorkArea);
  // Start fully click-through until the renderer reports where the stickman is.
  setHitRects([]);
  if (!IS_LINUX) win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), {
    query: { shot: SHOT_MODE ? '1' : '0', speed: String(settings.speed), recipes: readRecipes(), ...(process.env.SHOT_EXPLAIN ? { explain: '1' } : {}), ...(process.env.SHOT_DEMO ? { demo: process.env.SHOT_DEMO } : {}), ...(process.env.SHOT_DRAG ? { drag: process.env.SHOT_DRAG } : {}), ...(process.env.SHOT_EYES ? { eyes: '1' } : {}), ...(process.env.SHOT_ASK ? { ask: process.env.SHOT_ASK } : {}), ...(process.env.SHOT_SCRIPT ? { script: fs.readFileSync(process.env.SHOT_SCRIPT, 'utf8') } : {}) },
  });
  win.once('ready-to-show', () => win.showInactive());
  startCursorWatch();

  // Forward renderer console output to the terminal (handy while developing).
  win.webContents.on('console-message', (e) => {
    const { level, message, lineNumber, sourceId } = e;
    console.log(`[renderer:${level}] ${message} (${path.basename(sourceId || '')}:${lineNumber})`);
  });

  brain = new Brain(app.getPath('userData'), (ev) => {
    if (win && !win.isDestroyed()) win.webContents.send('brain', ev);
  });

  if (SHOT_MODE) startShots();
}

function fitToWorkArea() {
  if (!win || win.isDestroyed()) return;
  const { workArea } = screen.getPrimaryDisplay();
  win.setBounds(workArea);
}

// --- Eyes follow the mouse ------------------------------------------------------
// The overlay is click-through, so it gets no mouse events away from the stickman.
// Poll the global cursor (~20/s) and send it only when it moved. Linux note: we run
// under XWayland, which only knows the cursor while it is over X11 windows (like
// ours, or apps started with X11); over native Wayland apps the position is stale.
let cursorTimer = null;
function startCursorWatch() {
  if (cursorTimer || SHOT_MODE) return;
  let last = '';
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    const key = `${p.x},${p.y}`;
    if (key === last) return;
    last = key;
    win.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y });
  }, 50);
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

// --- Explaining -----------------------------------------------------------------
// What the user has selected. Linux has a separate "primary selection" (just
// highlight text, no copy needed). macOS/Windows: the user copies first (Cmd/Ctrl+C).
// Note: in Electron 45 clipboard.readText() returns a Promise, in older versions
// a string. `await` handles both. Never let a clipboard error break the UI.
async function readSelection() {
  try {
    if (IS_LINUX) {
      const sel = String((await clipboard.readText('selection')) || '');
      if (sel.trim()) return sel;
    }
    return String((await clipboard.readText()) || '');
  } catch (err) {
    console.warn('could not read selection:', err?.message || err);
    return '';
  }
}

// The last thing explained, so "Go deeper" can explain it again in depth.
let lastInput = null;
function explain(input, { depth } = {}) {
  showStickman(); // never spend tokens on a lesson nobody can see
  lastInput = input;
  brain.explain(input, { tier: settings.tier, depth: depth || settings.depth });
}

ipcMain.on('explain', async (_e, input) => {
  if (input?.source === 'selection') explain({ text: await readSelection() });
  else if (input?.source === 'clipboard') explain({ text: String((await clipboard.readText()) || '') });
  else explain(input || {});
});
ipcMain.on('cancel', () => brain?.cancel());
// The ask box needs keyboard focus, and shows what text is selected.
// Only offer a selection that is NEW since the app started or since the last
// question, so an old highlight (e.g. some terminal text) isn't attached by accident.
let lastSeenSelection = null;
ipcMain.handle('peek-selection', async () => {
  const sel = (await readSelection()).trim().slice(0, 20000);
  if (sel === lastSeenSelection) return '';
  return sel;
});
ipcMain.on('selection-used', async () => { lastSeenSelection = (await readSelection()).trim().slice(0, 20000); });
ipcMain.on('focus-window', () => {
  if (!win) return;
  if (process.platform === 'darwin') app.focus({ steal: true });
  win.focus();
});
// macOS: never call win.blur(). Electron implements it as orderOut + orderBack,
// which pulls the overlay out of a full-screen Space and leaves the app active
// with no key window; the next tap on the stickman then does nothing until you
// switch apps and back. Keeping the window key is harmless: everything outside
// the stickman is click-through, so clicking your app gives it focus back.
ipcMain.on('blur-window', () => { if (!IS_MAC) win?.blur(); });
// Icons/actions Claude asked for that the engine doesn't have: tells us what to add next.
ipcMain.on('missing', (_e, m) => {
  const entry = { at: new Date().toISOString(), type: String(m?.type).slice(0, 20), name: String(m?.name).slice(0, 60) };
  console.log('[missing]', JSON.stringify(entry));
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'missing.jsonl'), JSON.stringify(entry) + '\n'); } catch {}
});

async function pickFile() {
  const r = await dialog.showOpenDialog(win, {
    title: 'Pick something to explain',
    properties: ['openFile'],
    filters: [{ name: 'Documents & code', extensions: ['pdf', 'txt', 'md', 'html', 'htm', 'py', 'js', 'ts', 'java', 'c', 'cpp', 'go', 'rs', 'rb', 'cs', 'kt', 'swift', 'json'] }, { name: 'All files', extensions: ['*'] }],
  });
  if (!r.canceled && r.filePaths[0]) explain({ file: r.filePaths[0] });
}

// One menu template shared by the right-click popup and the macOS menu bar icon.
function buildMenuTemplate() {
  const send = (cmd) => () => { if (cmd !== 'stop') showStickman(); win.webContents.send('command', cmd); };
  const setTier = (tier) => () => { settings.tier = tier; saveSettings(); };
  const setDepth = (depth) => () => { settings.depth = depth; saveSettings(); };
  const setSpeed = (s) => () => { settings.speed = s; saveSettings(); win.webContents.send('command', `speed:${s}`); };
  return [
    { label: 'Ask a question…', accelerator: 'CommandOrControl+Alt+Space', click: send('ask') },
    { label: IS_LINUX ? 'Explain selected text' : 'Explain copied text', click: async () => explain({ text: await readSelection() }) },
    { label: 'Explain a file (PDF, code, text)…', click: pickFile },
    { label: 'Go deeper on the last lesson', enabled: !!lastInput, click: () => explain(lastInput, { depth: 'deep' }) },
    { type: 'separator' },
    { label: 'Explain: Simple (for a 10-year-old)', type: 'radio', checked: settings.depth !== 'deep', click: setDepth('simple') },
    { label: 'Explain: Deep (every part, inside out)', type: 'radio', checked: settings.depth === 'deep', click: setDepth('deep') },
    { type: 'separator' },
    { label: 'Quality: Fast (Haiku)', type: 'radio', checked: settings.tier === 'fast', click: setTier('fast') },
    { label: 'Quality: Smart (Sonnet)', type: 'radio', checked: settings.tier === 'smart', click: setTier('smart') },
    { label: 'Quality: Best (Opus, costs more)', type: 'radio', checked: settings.tier === 'best', click: setTier('best') },
    { type: 'separator' },
    { label: 'Demo: How DNS works', click: send('demo:dns') },
    { label: 'Demo: Recursion (factorial)', click: send('demo:recursion') },
    { label: 'Demo: Bird hunter (story)', click: send('demo:hunter') },
    { label: 'Demo: Witness positions (legal)', click: send('demo:case') },
    { type: 'separator' },
    { label: 'Stop', click: send('stop') },
    { label: 'Speed: normal', type: 'radio', checked: settings.speed === 1, click: setSpeed(1) },
    { label: 'Speed: slow', type: 'radio', checked: settings.speed !== 1, click: setSpeed(0.6) },
    { label: 'Forget saved explanations', click: () => brain.clearCache() },
    { type: 'separator' },
    { label: 'Quit stickman', click: () => app.quit() },
  ];
}

ipcMain.on('show-menu', () => {
  Menu.buildFromTemplate(buildMenuTemplate()).popup({ window: win });
});

// macOS menu bar icon. The Dock icon is hidden, so this is the app's only menu
// besides right-clicking the stickman. Module-level so it isn't garbage collected.
let tray = null;
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'trayTemplate.png'));
  img.setTemplateImage(true);
  tray = new Tray(img);
  tray.setToolTip('Stickman Tutor');
  const pop = () => {
    // Built fresh on every click so radio states and "Go deeper" are current.
    const visible = !!win && !win.isDestroyed() && win.isVisible();
    tray.popUpContextMenu(Menu.buildFromTemplate([
      { label: visible ? 'Hide stickman' : 'Show stickman', click: toggleStickman },
      { type: 'separator' },
      ...buildMenuTemplate(),
    ]));
  };
  tray.on('click', pop);
  tray.on('right-click', pop);
}
function toggleStickman() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible()) {
    win.webContents.send('command', 'stop'); // end any lesson first
    win.hide();
  } else showStickman();
}
// Shows the overlay if the menu bar item hid it (macOS only; no-op when visible).
function showStickman() {
  if (!IS_MAC || !win || win.isDestroyed() || win.isVisible()) return;
  // Re-apply the full-screen-Space setup (same order as createWindow).
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.showInactive();
}

// --- Screenshot mode (for development) ----------------------------------------
// `npm run shot` plays the demo and saves frames so the animation can be checked
// without watching the screen. SHOT_EXPLAIN=<text or url> explains that instead.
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
  if (process.env.SHOT_EXPLAIN) {
    win.webContents.once('did-finish-load', () => setTimeout(() => {
      const v = process.env.SHOT_EXPLAIN;
      explain(fs.existsSync(v) ? { file: v } : { text: v });
    }, 800));
  }
  setTimeout(() => {
    clearInterval(timer);
    app.quit();
  }, total);
}

// macOS: an accessory app (no Dock icon) is allowed to show its windows over
// other apps' full-screen Spaces; a regular app is not.
if (IS_MAC && app.dock) app.dock.hide();

// Recipes (data/recipes.txt) go to the overlay at load; the prompt lists them too.
function readRecipes() {
  try { return fs.readFileSync(path.join(__dirname, 'data', 'recipes.txt'), 'utf8'); } catch { return ''; }
}

app.whenReady().then(() => {
  loadSettings();
  readSelection().then((s) => { lastSeenSelection = s.trim().slice(0, 20000); });
  // Small delay: transparency on Linux sometimes fails if the window is
  // created before the compositor connection is fully set up.
  setTimeout(createWindow, IS_LINUX ? 300 : 0);
  if (IS_MAC && !SHOT_MODE) createTray();
  globalShortcut.register('CommandOrControl+Alt+Q', () => app.quit());
  // Explain the current selection without clicking the stickman.
  globalShortcut.register('CommandOrControl+Alt+E', async () => explain({ text: await readSelection() }));
  // Open the ask box from anywhere.
  globalShortcut.register('CommandOrControl+Alt+Space', () => { showStickman(); win?.webContents.send('command', 'ask'); });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  brain?.cancel();
});
app.on('window-all-closed', () => app.quit());
