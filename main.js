// Electron main process: one transparent, always-on-top window covering the
// screen. Only the parts the stickman is using accept mouse clicks; everything
// else passes through to the apps underneath. Also hosts the "brain" that
// turns what you're reading into a lesson script via Claude Code.
const { app, BrowserWindow, ipcMain, screen, Menu, Tray, nativeImage, globalShortcut, clipboard, dialog, systemPreferences, shell } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const { Brain } = require('./brain');
const { PageBrain } = require('./brain/page');
const { attachPageMode } = require('./brain/pagebridge');

// Linux: transparent windows need this; we run through XWayland (see package.json)
// because Wayland does not let apps keep a window above others.
app.commandLine.appendSwitch('enable-transparent-visuals');

const SHOT_MODE = process.argv.includes('--shot');
const SHOT_DIR = process.env.SHOT_DIR || path.join(__dirname, 'shots');
const IS_LINUX = process.platform === 'linux';
const IS_MAC = process.platform === 'darwin';

let win;
let brain;
let pageMode = null; // browser extension link (§3.8o): { token, brain, ready }

// --- Settings (stored in the per-user app data folder) ------------------------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
// pictures: colour cartoon pictures (beta, off by default: the owner preferred line icons).
let settings = { tier: 'fast', depth: 'simple', speed: 1, pictures: false };
const SPEEDS = [0.6, 1, 1.3];
// Allowed values for each setting (the settings panel sends key + value).
const SETTING_OK = {
  tier: (v) => ['fast', 'smart', 'best'].includes(v),
  depth: (v) => ['simple', 'deep'].includes(v),
  speed: (v) => SPEEDS.includes(v),
  pictures: (v) => typeof v === 'boolean',
};
function setSetting(key, value) {
  if (!SETTING_OK[key]?.(value)) return false;
  settings[key] = value;
  saveSettings();
  // The overlay applies the ones it draws with at once.
  if (key === 'speed') win?.webContents.send('command', `speed:${value}`);
  if (key === 'pictures') win?.webContents.send('command', `pictures:${value ? 'on' : 'off'}`);
  if (key === 'tier') brain?.dropWarm(); // a pre-started process is for one model
  win?.webContents.send('settings-changed', settings);
  return true;
}

// Lessons and money from <userData>/usage.jsonl (written by the brain for every request).
// Rough cost per lesson for each quality tier: measured on this machine when there are
// enough real runs, else the numbers measured during development (AGENTS.md §3.8d, §3.8l).
// Prices per 1M tokens (in/out): Haiku 5.5 $0.10/$0.50, Sonnet 5.5 $2/$10, Opus 5.5 $4/$20, so
// Sonnet is an estimate at about half of Opus (never measured here).
const TIER_COST = { fast: 0.001, smart: 0.02, best: 0.04 };
function usageSummary() {
  const out = { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: { ...TIER_COST }, measured: {} };
  let rows = [];
  try {
    rows = fs.readFileSync(path.join(app.getPath('userData'), 'usage.jsonl'), 'utf8').split('\n')
      .filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch {}
  const day = new Date().toDateString();
  const byTier = {};
  for (const r of rows) {
    const cost = Number(r.costUsd) || 0;
    out.total.cost += cost;
    const today = new Date(r.at).toDateString() === day;
    if (today) out.today.cost += cost;
    if (r.ok || r.cached) { out.total.lessons++; if (today) out.today.lessons++; } // failed runs aren't lessons
    if (!r.cached && r.ok && cost > 0 && r.tier) (byTier[r.tier] ||= []).push(cost);
  }
  for (const [tier, costs] of Object.entries(byTier)) {
    if (costs.length < 3 || !(tier in TIER_COST)) continue;
    const last = costs.slice(-20);
    out.perLesson[tier] = last.reduce((a, b) => a + b, 0) / last.length;
    out.measured[tier] = true;
  }
  return out;
}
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
    query: { shot: SHOT_MODE ? '1' : '0', ...(process.env.STICKY_DEBUG ? { debug: '1' } : {}), speed: String(settings.speed), pictures: settings.pictures || process.env.SHOT_PICTURES ? '1' : '0', ...(process.env.SHOT_SETTINGS ? { settings: '1' } : {}), recipes: readRecipes(), ...(process.env.SHOT_EXPLAIN ? { explain: '1' } : {}), ...(process.env.SHOT_DEMO ? { demo: process.env.SHOT_DEMO } : {}), ...(process.env.SHOT_DRAG ? { drag: process.env.SHOT_DRAG } : {}), ...(process.env.SHOT_EYES ? { eyes: '1' } : {}), ...(process.env.SHOT_ASK ? { ask: process.env.SHOT_ASK } : {}), ...(process.env.SHOT_SCRIPT ? { script: fs.readFileSync(process.env.SHOT_SCRIPT, 'utf8') } : {}) },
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
  if (IS_MAC) { if (on) readAhead(); else hoverAx = null; }
});

// --- Explaining: where the text comes from -----------------------------------------
// Two kinds of text can be attached to a question, and the chip says which:
//   'selected' = highlighted text   'copied' = text on the clipboard
// Linux: PRIMARY selection = selected, CLIPBOARD = copied.
// Windows: only the clipboard exists (copied).
// macOS: the clipboard = copied; selected text can only be read on demand (see below).
// When both exist and differ, the one the user touched most recently wins.
// Note: in Electron 45 clipboard.readText() returns a Promise, in older versions
// a string. `await` handles both. Never let a clipboard error break the UI.
const MAX_TEXT = 20000;
const norm = (s) => String(s || '').trim().slice(0, MAX_TEXT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Last known text per source and when we saw it change (0 = already there at start).
const known = { copied: { text: '', at: 0 }, selected: { text: '', at: 0 } };
// What was already offered/used, so an old highlight (e.g. terminal text) isn't
// attached by accident: only text that is NEW since app start / the last question counts.
const seen = { copied: '', selected: '' };
let clipBusy = false; // true while WE change the clipboard (Cmd+C trick): the poller must ignore it

async function readClip(primary) {
  try { return norm(await clipboard.readText(primary ? 'selection' : undefined)); } catch { return ''; }
}

// Cheap poll (text only): compare to the last value, remember when it changed.
// Changes we make ourselves (clipBusy) are never counted.
async function pollOnce(baseline = false) {
  if (clipBusy) return;
  const c = await readClip(false);
  const p = IS_LINUX ? await readClip(true) : '';
  if (clipBusy) return;
  const now = baseline ? 0 : Date.now();
  if (c !== known.copied.text) known.copied = { text: c, at: now };
  if (IS_LINUX && p !== known.selected.text) known.selected = { text: p, at: now };
}

// --- macOS: reading the real selection ------------------------------------------
// There is no selection change event, so we read it when asked, via a small JXA
// (JavaScript for Automation) script run with `osascript` (ObjC bridge; no native
// module, no extra Automation prompt). Needs the Accessibility permission.
//   front        → the frontmost app
//   ax <self> <fallback>
//                → AXSelectedText of the focused element of the app the user was in
//   copy <pid>   → bring that app forward and press Cmd+C (CGEventPost)
// TIMING: tapping the stickman may already have made our overlay the active app, so
// "frontmost" can be us. We remember the last non-Sticky frontmost app when the cursor
// enters the stickman (hover happens before the tap, the other app is still active) and
// read that app's focused element by pid; AX works on a background app, so no focus
// dance is needed. The global shortcut path simply finds the other app frontmost.
const JXA = `
ObjC.import('Cocoa');
ObjC.import('ApplicationServices');
function attr(el, name) {
  const ref = Ref();
  if ($.AXUIElementCopyAttributeValue(el, $(name), ref) !== 0) return null;
  return ObjC.castRefToObject(ref[0]);
}
function frontPid() { return Number($.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier); }
function run(argv) {
  const mode = argv[0];
  const trusted = !!$.AXIsProcessTrusted();
  if (mode === 'front') {
    const f = $.NSWorkspace.sharedWorkspace.frontmostApplication;
    return JSON.stringify({ trusted, pid: Number(f.processIdentifier) });
  }
  if (mode === 'ax') {
    const self = Number(argv[1]), fallback = Number(argv[2]) || 0;
    let pid = frontPid();
    if (pid === self) pid = fallback;
    if (!trusted || !pid) return JSON.stringify({ trusted, pid, text: '', supported: false });
    const el = attr($.AXUIElementCreateApplication(pid), 'AXFocusedUIElement');
    const t = el ? attr(el, 'AXSelectedText') : null;
    // supported = the focused control has an AXSelectedText at all (even empty),
    // so "empty" really means nothing selected. Browsers/Electron often don't.
    return JSON.stringify({ trusted, pid, text: t ? String(ObjC.unwrap(t)) : '', supported: !!t });
  }
  if (mode === 'copy') {
    const pid = Number(argv[1]);
    if (!trusted || !pid) return JSON.stringify({ trusted, sent: false });
    const t0 = Date.now();
    const press = (post) => {
      for (const down of [true, false]) {
        const ev = $.CGEventCreateKeyboardEvent(null, 8, down); // keycode 8 = "c"
        $.CGEventSetFlags(ev, $.kCGEventFlagMaskCommand);
        post(ev);
      }
    };
    if (frontPid() === pid) {
      press((ev) => $.CGEventPost($.kCGHIDEventTap, ev));
      return JSON.stringify({ trusted, sent: true, how: 'front' });
    }
    // Usually we are frontmost (the tap activated us). Electron apps (VS Code…) take
    // Cmd+C posted straight to their process while in the background; browsers don't,
    // so also bring the app forward and press it there (a second copy is harmless).
    press((ev) => $.CGEventPostToPid(pid, ev));
    const target = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
    if (!target || !target.activateWithOptions(2)) return JSON.stringify({ trusted, sent: true, how: 'pid' });
    // frontmostApplication only updates while the run loop runs; without spinning it the
    // wait never saw the switch and always burned its full 0.4 s.
    const spin = () => $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.01));
    for (let i = 0; i < 40 && frontPid() !== pid; i++) spin();
    spin(); spin(); // let the app make its window key
    press((ev) => $.CGEventPost($.kCGHIDEventTap, ev));
    return JSON.stringify({ trusted, sent: true, how: 'activate', ms: Date.now() - t0 });
  }
  return '{}';
}`;

// Async, never blocks the main process; resolves null on any failure/timeout.
function runJxa(args, timeout = 1500) {
  return new Promise((resolve) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', JXA, ...args.map(String)], { timeout }, (err, out) => {
      if (err) return resolve(null);
      try { resolve(JSON.parse(String(out).trim())); } catch { resolve(null); }
    });
  });
}

const macTrusted = () => IS_MAC && systemPreferences.isTrustedAccessibilityClient(false);

// Debug trace for macOS selection reading (and tools/test-mac-selection.js): STICKY_DEBUG=1.
const dbg = (...a) => { if (process.env.STICKY_DEBUG) console.log('[sel]', ...a); };
let hoverPid = 0; // last frontmost app that was not us
// Read-ahead: when the cursor enters the stickman (the renderer sends this only on change),
// read the other app's selection right away with AX (read-only, no keystrokes), so the tap
// finds it ready and the ask box opens complete. Dropped when the cursor leaves, because
// the user may then select something else. The Cmd+C fallback still runs only on a tap.
let hoverAx = null; // { at, promise } of the read started on the last hover
const HOVER_AX_MS = 10000; // after this a read-ahead is too old to trust
function readAhead() {
  if (!macTrusted()) return; // no permission = no selection reads, so skip the spawn
  const t0 = Date.now();
  const entry = { at: t0, promise: null };
  entry.promise = runJxa(['ax', process.pid, hoverPid]).then((r) => {
    dbg('hover ax', `${Date.now() - t0}ms`, JSON.stringify({ ...r, text: r?.text?.slice(0, 40) }));
    if (r?.pid && r.pid !== process.pid) hoverPid = r.pid;
    return r;
  });
  hoverAx = entry;
}

// Fallback for apps that don't expose AXSelectedText (most browsers, Electron apps):
// press Cmd+C in that app, read the clipboard, then put the user's clipboard back.
// A sentinel in the clipboard tells "nothing was selected" (unchanged) from a copy.
// Skipped if the clipboard holds something we could not restore (images, files).
// Only the plain text of the user's clipboard is restored (rich formats are lost).
// Caveat: an editor that copies the whole line when nothing is selected (VS Code)
// will make that line look selected; the × on the chip drops it.
async function copyFallback(pid) {
  if (clipBusy) return '';
  let formats = [];
  try { formats = clipboard.availableFormats(); } catch {}
  if (formats.some((f) => /^image\/|uri-list|file/i.test(f))) return '';
  clipBusy = true;
  let prev = null; // only set once the user's clipboard is safely captured; restore only then
  try {
    const grab = async (fn) => { try { return String((await fn()) || ''); } catch { return ''; } };
    const text = await grab(() => clipboard.readText());
    prev = { text };
    const sentinel = `\u200b__sticky_probe_${Date.now()}__`;
    clipboard.writeText(sentinel);
    const t0 = Date.now();
    const r = await runJxa(['copy', pid], 2500);
    dbg('copy sent', `${Date.now() - t0}ms`, JSON.stringify(r));
    if (!r?.sent) return '';
    // Copies land within the first poll (measured ~40-60 ms after the keys); keep the
    // wait short, since "nothing selected" always waits it out before the box opens.
    for (let i = 0; i < 7; i++) {
      await sleep(40);
      const t = String((await clipboard.readText()) || '');
      if (t !== sentinel) {
        // Files/images copied (e.g. in Finder) are not "selected text".
        let f = [];
        try { f = clipboard.availableFormats(); } catch {}
        return f.some((x) => /^image\/|uri-list|file/i.test(x)) ? '' : norm(t);
      }
    }
    return '';
  } catch (err) {
    console.warn('copy fallback failed:', err?.message || err);
    return '';
  } finally {
    if (prev) {
      try {
        // Plain text only: Electron 45's clipboard.write takes ClipboardItems, and
        // the per-format writers each replace the others, so rich formats are not restored.
        if (prev.text) clipboard.writeText(prev.text); else clipboard.clear();
      } catch {}
      known.copied.text = norm(prev.text); // our own change: not a new "copy"
    }
    clipBusy = false;
  }
}

// macOS selection state: the last selection we read, and when we last saw that same text.
let macSel = { text: '', at: 0 };
async function readMacSelection() {
  const t0 = Date.now();
  const ahead = hoverAx && Date.now() - hoverAx.at < HOVER_AX_MS ? hoverAx : null;
  let r = ahead ? await ahead.promise : null;
  if (!r?.trusted || !r.pid || r.pid === process.pid) r = await runJxa(['ax', process.pid, hoverPid]);
  dbg('ax ready', `${Date.now() - t0}ms`, ahead ? '(read-ahead)' : '(fresh)');
  dbg('ax', JSON.stringify({ hoverPid, ...r, text: r?.text?.slice(0, 40) }));
  if (!r?.trusted) return '';
  if (r.text) return norm(r.text);
  if (r.supported || !r.pid) return ''; // a real text control with nothing selected
  return copyFallback(r.pid);
}

// The one place that decides what text to offer.
// includeSeen=true (explicit shortcut/menu) ignores the "already used" filter.
// Returns { text, source: 'selected'|'copied', needsAccess }; text '' when nothing.
async function pickText({ includeSeen = false } = {}) {
  await pollOnce();
  const cands = [];
  const fresh = (src, text) => text && (includeSeen || text !== seen[src]);
  if (fresh('copied', known.copied.text)) cands.push({ source: 'copied', text: known.copied.text, at: known.copied.at });
  if (IS_LINUX && fresh('selected', known.selected.text)) cands.push({ source: 'selected', text: known.selected.text, at: known.selected.at });
  let needsAccess = false;
  if (IS_MAC) {
    needsAccess = !macTrusted();
    if (!needsAccess) {
      const sel = await readMacSelection();
      if (sel) {
        // Recency heuristic (macOS can't timestamp a selection): the selection wins
        // over different clipboard text, unless the clipboard changed AFTER the last
        // time we saw this very same selection (then the user copied something else
        // since, which is newer). A selection never seen before wins: whatever the
        // clipboard holds, we cannot prove it is newer.
        const prevSeenAt = macSel.text === sel ? macSel.at : 0;
        const copiedIsNewer = !!prevSeenAt && known.copied.text !== sel && known.copied.at > prevSeenAt;
        macSel = { text: sel, at: Date.now() };
        if (!copiedIsNewer && fresh('selected', sel)) {
          const i = cands.findIndex((c) => c.text === sel); // same text on the clipboard: show as selected
          if (i >= 0) cands.splice(i, 1);
          cands.push({ source: 'selected', text: sel, at: Infinity });
        }
      }
    }
  }
  dbg('pick', JSON.stringify({ cands, known, seen }));
  cands.sort((a, b) => b.at - a.at);
  const best = cands[0];
  return { text: best?.text || '', source: best?.source || 'copied', needsAccess };
}

// After a question used (or dismissed) the offered text, nothing currently known is offered again.
function markUsed() {
  seen.copied = known.copied.text;
  seen.selected = IS_LINUX ? known.selected.text : macSel.text;
}

// The last thing explained, so "Go deeper" can explain it again in depth.
let lastInput = null;
function explain(input, { depth } = {}) {
  showStickman(); // never spend tokens on a lesson nobody can see
  lastInput = input;
  brain.explain(input, { tier: settings.tier, depth: depth || settings.depth });
}

async function explainPicked() {
  const r = await pickText({ includeSeen: true });
  explain({ text: r.text });
}

ipcMain.on('explain', async (_e, input) => {
  if (input?.source === 'selection') explainPicked();
  else if (input?.source === 'clipboard') explain({ text: await readClip(false) });
  else explain(input || {});
});
ipcMain.on('cancel', () => brain?.cancel());
// The ask box opened: start Claude now so its ~1 s start-up overlaps the typing.
ipcMain.on('prewarm', () => { if (!SHOT_MODE || process.env.SHOT_ASK) brain?.prewarm(settings.tier); });
// Settings panel.
ipcMain.handle('get-settings', () => ({
  settings,
  usage: usageSummary(),
  mod: IS_MAC ? 'mac' : 'ctrl',
  canClearCache: true,
}));
ipcMain.handle('set-setting', (_e, key, value) => setSetting(String(key), value));
ipcMain.on('clear-cache', () => brain?.clearCache());
// The ask box needs keyboard focus, and shows what text can be attached.
ipcMain.handle('peek-selection', async () => {
  return pickText();
});
ipcMain.on('selection-used', () => markUsed());
// macOS: the user clicked "Allow reading selected text": show the system prompt.
// macOS shows that prompt only once per app (and not at all after a "Deny"), so also open
// System Settings → Privacy & Security → Accessibility, where the user can switch it on.
// In dev the entry to switch on is the app that launched us (Terminal, T3 Code…), not Sticky.
ipcMain.on('request-accessibility', () => {
  if (!IS_MAC) return;
  console.log('[accessibility] asked; trusted =', systemPreferences.isTrustedAccessibilityClient(false));
  systemPreferences.isTrustedAccessibilityClient(true);
  shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
});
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

// Menu label says where the text will come from (same source logic as the chip).
function explainLabel() {
  if (IS_LINUX) {
    const sel = known.selected.text && known.selected.at >= known.copied.at;
    return sel || !known.copied.text ? 'Explain selected text' : 'Explain copied text';
  }
  return IS_MAC && macTrusted() ? 'Explain selected or copied text' : 'Explain copied text';
}

// One menu template shared by the right-click popup and the macOS menu bar icon.
function buildMenuTemplate() {
  const send = (cmd) => () => { if (cmd !== 'stop') showStickman(); win.webContents.send('command', cmd); };
  const setTier = (tier) => () => setSetting('tier', tier);
  const setDepth = (depth) => () => setSetting('depth', depth);
  const setSpeed = (s) => () => setSetting('speed', s);
  return [
    { label: 'Ask a question…', accelerator: 'CommandOrControl+Alt+Space', click: send('ask') },
    { label: explainLabel(), click: explainPicked },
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
    { label: 'Speed: slow', type: 'radio', checked: settings.speed < 1, click: setSpeed(0.6) },
    { label: 'Speed: normal', type: 'radio', checked: settings.speed === 1, click: setSpeed(1) },
    { label: 'Speed: quick', type: 'radio', checked: settings.speed > 1, click: setSpeed(1.3) },
    { label: 'Colour pictures (beta)', type: 'checkbox', checked: !!settings.pictures, click: () => setSetting('pictures', !settings.pictures) },
    { label: 'Forget saved explanations', click: () => brain.clearCache() },
    { label: 'Page mode: pair a browser…', enabled: !!pageMode, click: showPairing },
    { type: 'separator' },
    { label: 'Settings…', click: send('settings') },
    { type: 'separator' },
    { label: 'Quit stickman', click: () => app.quit() },
  ];
}

// Page mode (§3.8o): show the pairing code the browser extension needs.
async function showPairing() {
  if (!pageMode) return;
  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: 'Page mode',
    message: 'Pair the browser extension',
    // The code is pasted into the EXTENSION's options page, which only exists once the
    // extension is loaded in the browser (owner: "nothing has opened where to paste the code").
    detail: `Pairing code:\n\n${pageMode.token}\n\n`
      + `1. Load the extension (once): in Chrome or Brave open chrome://extensions (Brave: brave://extensions), turn on Developer mode, click "Load unpacked" and pick this folder:\n${path.join(__dirname, 'extension')}\n\n`
      + `2. Its options page opens by itself: paste this code and press Save. (Later: the extension's Details → Extension options.)\n\n`
      + `3. On any web page press ${IS_MAC ? 'Cmd' : 'Ctrl'}+Shift+Y.`,
    buttons: ['Copy code', 'Close'],
    defaultId: 0,
  });
  if (response === 0) clipboard.writeText(pageMode.token);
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
  if (!SHOT_MODE) {
    // Baseline: text already there at start is "old" and is never attached by itself.
    pollOnce(true).then(() => { seen.copied = known.copied.text; seen.selected = known.selected.text; });
    setInterval(pollOnce, 700);
  }
  // Small delay: transparency on Linux sometimes fails if the window is
  // created before the compositor connection is fully set up.
  setTimeout(createWindow, IS_LINUX ? 300 : 0);
  if (IS_MAC && !SHOT_MODE) createTray();
  globalShortcut.register('CommandOrControl+Alt+Q', () => app.quit());
  // Explain the current selection without clicking the stickman.
  globalShortcut.register('CommandOrControl+Alt+E', explainPicked);
  // Open the ask box from anywhere.
  globalShortcut.register('CommandOrControl+Alt+Space', () => { showStickman(); win?.webContents.send('command', 'ask'); });
  // Page mode: the browser extension connects here (localhost only, pairing code).
  // It shares the brain's private temp dir (no username in the path, §3.8n).
  if (!SHOT_MODE) pageMode = attachPageMode({ dataDir: app.getPath('userData'), workDir: () => brain?.workDir, port: Number(settings.pagePort) || undefined, getSettings: () => settings, PageBrain });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  pageMode?.brain.cancel();
  brain?.dispose();
});
app.on('window-all-closed', () => app.quit());
