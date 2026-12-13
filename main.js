// Electron main process: one transparent, always-on-top window covering the
// screen. Only the parts the stickman is using accept mouse clicks; everything
// else passes through to the apps underneath. Also hosts the "brain" that
// turns what you're reading into a lesson script via Claude Code.
const { app, BrowserWindow, ipcMain, screen, Menu, Tray, nativeImage, globalShortcut, clipboard, dialog, systemPreferences, shell } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { Brain } = require('./brain');
const { Memory } = require('./brain/memory');
const { Threads } = require('./brain/threads');
const { captureScreen, prepareShot, preparePicture } = require('./brain/screenshot');
const { trimBox } = require('./brain/trim');
const { Guidance } = require('./brain/guidance');
const { startEscKey } = require('./brain/esckey');
const { startPortalKeys } = require('./brain/portalkeys');
const { Hear, hearFiles, cleanHeard } = require('./brain/hear');
const { startTalkKey } = require('./brain/talkkey');
const { splitHitRects, shouldIgnore } = require('./brain/pass-through');
const providers = require('./brain/providers');
const { summarizeUsage } = require('./brain/usage');
const { setProvider } = require('./brain/ai');
const { updateMode, startUpdater, RELEASES } = require('./brain/updater');
const { getAutostart, setAutostart } = require('./brain/autostart');
const { whatsNew, readNotes } = require('./brain/whatsnew');
const { makeQuiz, parseQuiz } = require('./brain/quiz');

// Keep the data folder Sticky has always used (`stickman-tutor`, the package name) now that
// package.json also has productName "Sticky" for the installers: Electron would otherwise move
// to a new, empty `Sticky` folder and settings, history and memory would seem lost.
// appData follows XDG_CONFIG_HOME on Linux, so test runs with their own config folder still work.
app.setPath('userData', path.join(app.getPath('appData'), 'stickman-tutor'));

// Linux: transparent windows need this; we run through XWayland (see tools/start.js)
// because Wayland does not let apps keep a window above others.
app.commandLine.appendSwitch('enable-transparent-visuals');

const SHOT_MODE = process.argv.includes('--shot');
const SHOT_DIR = process.env.SHOT_DIR || path.join(__dirname, 'shots');
const IS_LINUX = process.platform === 'linux';
const IS_MAC = process.platform === 'darwin';

let win;
let brain;
let hear = null; // brain/hear.js: Whisper speech-to-text on this computer (setting `talk`)
let stopTalkKey = null; // brain/talkkey.js: the hold-to-talk key, while `talk` is on
let talkKey = { state: 'off' }; // the key's status for Settings: { state, how, key } | { state:'error', message }
let memory = null; // brain/memory.js: what the user knows, per domain (see AGENTS.md 3.8r)
let threads = null; // brain/threads.js: this conversation so far (follow-ups know what "this" is)
let tempThreads = null; // the same in memory only, while a temporary conversation is on
const store = () => tempThreads || threads;
let lastShot = null; // screen mode: the last screenshot (full resolution, kept in main only)

// --- Settings (stored in the per-user app data folder) ------------------------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
// pictures: colour cartoon pictures (beta, off by default: the owner preferred line icons).
// Fun extras (session 10, all local, 0 tokens): color = the stickman's colour. Sounds, dancing
// to music, scenery, tricks, the mouse fight (`mouse`), the visiting friend with its games
// (`friends`) and macOS window climbing (`climb`) were removed at the owner's request (old keys are dropped).
// size: the stickman's size (Settings → Size), outside lessons (lessons use the normal size).
// answer (Settings → Answers): 'quick' = "Draw when I ask" (written; a drawing for Show me or draw words,
// comparisons and explicit asks, decided from the words: brain/index.js answerMode), 'board' =
// "Always draw". Claude never picks ('auto' is gone; an old saved 'auto' becomes 'quick'). Tests
// may still use SHOT_ANSWER=auto.
let settings = { tier: 'fast', depth: 'simple', speed: 1, pictures: false, photos: true, idle: 'lively', size: 1,
  color: '#1f2328', answer: 'quick', board: null, historyLimit: 30, theme: 'auto', talk: false, watchShots: true, cardFont: 15, waitSteps: false, autoUpdate: true };
// talk: hold Ctrl+Alt+V and ask out loud (Whisper, local; brain/hear.js, brain/talkkey.js). Off by default.
const FUN_KEYS = ['color'];
const SPEEDS = [0.6, 1, 1.3];
const SIZES = [0.7, 1, 1.35, 1.7];
// Allowed values for each setting (the settings panel sends key + value).
const SETTING_OK = {
  tier: (v) => ['fast', 'smart', 'best'].includes(v),
  provider: (v) => ['claude', 'codex'].includes(v), // which AI CLI thinks (brain/providers.js)
  depth: (v) => ['simple', 'deep'].includes(v),
  answer: (v) => ['quick', 'board'].includes(v),
  // The whiteboard's size and place (renderer/boardhandles.js): fractions of the screen, or null = default.
  board: (v) => v === null || (v && typeof v === 'object' && Object.keys(v).length === 3 && v.fx >= -0.5 && v.fx <= 1 && v.fy >= -0.5 && v.fy <= 1 && v.fs >= 0.1 && v.fs <= 4),
  speed: (v) => SPEEDS.includes(v),
  theme: (v) => ['auto', 'light', 'dark'].includes(v), // Settings look (renderer/astryx-tokens.css)
  size: (v) => SIZES.includes(v),
  pictures: (v) => typeof v === 'boolean',
  photos: (v) => typeof v === 'boolean', // real pictures from free libraries (brain/photo.js) in lessons and answers
  idle: (v) => ['lively', 'calm', 'still'].includes(v), // idle life (renderer/idle.js)
  color: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v),
  historyLimit: (v) => [30, 100, 300].includes(v), // how many conversations are kept (brain/threads.js LIMITS)
  talk: (v) => typeof v === 'boolean',
  // Settings → Answers → Wait for me: a drawing stops after each step until Next (I-234).
  waitSteps: (v) => typeof v === 'boolean',
  // The answer card's text size (Settings → Answers → Text size; was A−/A+ in the card's header,
  // UI review R-7, 2026-12-11).
  cardFont: (v) => [13, 15, 17, 19].includes(v),
  // A new screenshot in the Screenshots folder shows in Sticky by itself (owner, 2026-12-09).
  watchShots: (v) => typeof v === 'boolean',
  // Settings → AI and cost → Check for updates (installed app only; brain/updater.js, D-042).
  autoUpdate: (v) => typeof v === 'boolean',
  // Settings → Stickman → Start with my computer. Kept by the system, not in settings.json
  // (brain/autostart.js): the user can also turn it off in the system's own startup list.
  startAtLogin: (v) => typeof v === 'boolean',
};
// Settings as the panel shows them: the saved ones plus the system's start-at-login state.
const shownSettings = () => ({ ...settings, startAtLogin: getAutostart(app).on });
// Talk on: load the hearing model (downloads it the first time) and listen for the hold key.
// Off: stop both. The microphone itself is opened by the overlay only while the key is held.
function sendTalkStatus() {
  if (win && !win.isDestroyed()) win.webContents.send('talk-status', { hear: hear?.status || { state: 'off' }, key: talkKey });
}
function updateTalk() {
  const on = !!settings.talk && !SHOT_MODE; // test runs feed audio through SHOT_TALK instead
  const wantHear = on || (SHOT_MODE && !!process.env.SHOT_TALK);
  if (wantHear) {
    hear ||= new Hear(app.getPath('userData'), (st) => {
      if (st.state !== 'loading' || st.progress % 10 === 0) console.log('[hear]', JSON.stringify(st));
      sendTalkStatus();
    });
    hear.start();
  } else hear?.stop();
  if (on && !stopTalkKey) {
    stopTalkKey = startTalkKey({
      globalShortcut,
      onDown: () => { showStickman(); win?.webContents.send('talk', 'down'); startGlideWatch(); },
      onUp: () => { stopGlideWatch(); win?.webContents.send('talk', 'up'); },
      onStatus: (st) => { talkKey = st; console.log('[talk] key', JSON.stringify(st)); sendTalkStatus(); },
    });
  } else if (!on && stopTalkKey) {
    stopTalkKey();
    stopTalkKey = null;
    talkKey = { state: 'off' };
  }
  win?.webContents.send('command', `talk:${on ? 'on' : 'off'}`);
  sendTalkStatus();
}
// SHOT_TALK: a WAV file (PCM 16-bit or float 32-bit, any rate and channels) as 16 kHz mono
// float32, the format hold-to-talk records (renderer/talk.js).
function wavTo16k(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let fmt = null, data = null;
  for (let o = 12; o + 8 <= buf.length;) {
    const id = buf.toString('ascii', o, o + 4), size = buf.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(o + 8), channels: buf.readUInt16LE(o + 10), rate: buf.readUInt32LE(o + 12), bits: buf.readUInt16LE(o + 22) };
    else if (id === 'data') data = buf.subarray(o + 8, Math.min(buf.length, o + 8 + size));
    o += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error('WAV without fmt or data');
  const float = fmt.format === 3 && fmt.bits === 32;
  if (!float && fmt.bits !== 16) throw new Error(`unsupported WAV: format ${fmt.format}, ${fmt.bits} bits`);
  const step = fmt.bits / 8, frames = Math.floor(data.length / (step * fmt.channels));
  const r = fmt.rate / 16000, out = new Float32Array(Math.floor(frames / r));
  for (let i = 0; i < out.length; i++) {
    const at = Math.floor(i * r) * step * fmt.channels;
    out[i] = float ? data.readFloatLE(at) : data.readInt16LE(at) / 32768; // first channel
  }
  return out;
}
function setSetting(key, value) {
  if (!SETTING_OK[key]?.(value)) return false;
  if (key === 'startAtLogin') {
    try { setAutostart(app, value); } catch (e) { console.warn('[autostart]', e.message); }
    win?.webContents.send('settings-changed', shownSettings());
    return true;
  }
  settings[key] = value;
  saveSettings();
  // The overlay applies the ones it draws with at once.
  if (key === 'speed') win?.webContents.send('command', `speed:${value}`);
  if (key === 'pictures') win?.webContents.send('command', `pictures:${value ? 'on' : 'off'}`);
  if (key === 'idle') win?.webContents.send('command', `idle:${value}`);
  if (key === 'size') win?.webContents.send('command', `size:${value}`);
  if (key === 'talk') updateTalk();
  if (key === 'historyLimit') threads?.setLimit(value);
  if (key === 'tier') brain?.dropWarm(); // a pre-started process is for one model
  if (key === 'provider') { setProvider(value); brain?.dropWarm(); }
  if (key === 'autoUpdate') initUpdater();
  win?.webContents.send('settings-changed', shownSettings());
  return true;
}

// Lessons and money from <userData>/usage.jsonl (written by the brain for every request).
// Rough cost per lesson for each quality tier: measured on this machine when there are
// enough real runs, else the numbers measured during development (AGENTS.md §3.8d, §3.8l).
// Prices per 1M tokens (in/out): Haiku 5.5 $0.10/$0.50, Sonnet 5.5 $2/$10, Opus 5.5 $4/$20, so
// Sonnet is an estimate at about half of Opus (never measured here).
const TIER_COST = { fast: 0.001, smart: 0.02, best: 0.04 };
function usageSummary() {
  let rows = [];
  try {
    rows = fs.readFileSync(path.join(app.getPath('userData'), 'usage.jsonl'), 'utf8').split('\n')
      .filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch (e) { if (e?.code !== 'ENOENT') console.warn('[usage] cannot read usage.jsonl:', e?.message || e); }
  return summarizeUsage(rows, { tierCost: TIER_COST }); // brain/usage.js
}
function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch (e) { if (e?.code !== 'ENOENT') console.warn('[settings] cannot read settings, using defaults:', e?.message || e); }
  if (!SETTING_OK.answer(settings.answer)) settings.answer = 'quick';
  if (SHOT_MODE && ['auto', 'quick', 'board'].includes(process.env.SHOT_ANSWER)) settings.answer = process.env.SHOT_ANSWER; // tests: SHOT_ANSWER=auto|quick|board
  if (SHOT_MODE && ['fast', 'smart', 'best'].includes(process.env.SHOT_TIER)) settings.tier = process.env.SHOT_TIER; // tests: the model slider
  if (!SETTING_OK.provider(settings.provider)) settings.provider = 'claude';
  setProvider(settings.provider);
  for (const k of ['duos', 'tricks', 'scenery', 'sounds', 'music', 'mouse', 'friends', 'climb', 'voice', 'voiceName', 'fullChat']) delete settings[k]; // removed features (fullChat: UI review R-10, Circle is always in the card)
}
function saveSettings() {
  // Test runs (npm run shot) never change the user's saved settings: a capture's lesson bar
  // once got a stray mouse-wheel and saved speed=Quick.
  if (SHOT_MODE) return;
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.warn('[settings] not saved:', e?.message || e); }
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
      autoplayPolicy: 'no-user-gesture-required', // hold-to-talk's AudioContext (renderer/talk.js) must run before any click in this window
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
    query: { shot: SHOT_MODE ? '1' : '0', theme: settings.theme || 'auto', ...(process.env.STICKY_DEBUG ? { debug: '1' } : {}), speed: String(settings.speed), answer: settings.answer, talk: settings.talk && !SHOT_MODE ? '1' : '0', size: String(process.env.SHOT_SIZE || settings.size || 1), pictures: settings.pictures || process.env.SHOT_PICTURES ? '1' : '0', idle: SHOT_MODE ? (process.env.SHOT_IDLE_MODE || 'still') : (settings.idle || 'lively'), ...(process.env.SHOT_IDLE ? { idleshow: '1' } : {}), fun: JSON.stringify(Object.fromEntries(FUN_KEYS.map((k) => [k, process.env.SHOT_FUN && k in JSON.parse(process.env.SHOT_FUN) ? JSON.parse(process.env.SHOT_FUN)[k] : settings[k]]))), ...(process.env.SHOT_MOVES ? { moves: process.env.SHOT_MOVES } : {}), ...(process.env.SHOT_HOUR ? { hour: process.env.SHOT_HOUR } : {}), ...(process.env.SHOT_SETTINGS ? { settings: process.env.SHOT_SETTINGS } : {}), ...(process.env.SHOT_LESSONS ? { lessons: process.env.SHOT_LESSONS } : {}), ...(process.env.SHOT_BOARD_MOVE ? { boardmove: '1' } : {}), ...(process.env.SHOT_CONTROL ? { control: process.env.SHOT_CONTROL } : {}), ...(process.env.SHOT_KIT_BREAK ? { kitbreak: process.env.SHOT_KIT_BREAK } : {}), recipes: readRecipes(), ...(process.env.SHOT_EXPLAIN ? { explain: '1' } : {}), ...(process.env.SHOT_DEMO ? { demo: process.env.SHOT_DEMO } : {}), ...(process.env.SHOT_DRAG ? { drag: process.env.SHOT_DRAG } : {}), ...(process.env.SHOT_EYES ? { eyes: '1' } : {}), ...(process.env.SHOT_ASK ? { ask: process.env.SHOT_ASK } : {}), ...(process.env.SHOT_SCREEN != null ? { screenask: process.env.SHOT_SCREEN } : {}), ...(process.env.SHOT_CIRCLE ? { circle: process.env.SHOT_CIRCLE } : {}), ...(process.env.SHOT_GLIDE ? { glide: process.env.SHOT_GLIDE } : {}), ...(process.env.SHOT_GUIDE ? { guide: '1' } : {}), guidesupport: require('./brain/windowcast').WindowCast.supported() ? '1' : '0', ...(process.env.SHOT_SEQ ? { seq: process.env.SHOT_SEQ } : {}), ...(process.env.SHOT_SCRIPT ? { script: fs.readFileSync(process.env.SHOT_SCRIPT, 'utf8') } : {}), ...(process.env.SHOT_PART ? { part: process.env.SHOT_PART } : {}), ...(process.env.SHOT_PICTURE ? { picture: '1' } : {}), ...(process.env.SHOT_PIC_OPEN ? { picopen: process.env.SHOT_PIC_OPEN } : {}), ...(process.env.SHOT_ANIM_CLICK ? { animclick: process.env.SHOT_ANIM_CLICK } : {}) },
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
    if (ev.type === 'memory') pushProfile();
    // A finished lesson counts as understood, but only once the next one starts: a "too simple /
    // too hard" correction in between cancels it (pendingDone, below).
    if (ev.type === 'start') commitLessonDone();
    if (ev.type === 'end' && !ev.cached && brain?.lastAudience) pendingDone = { ...brain.lastAudience };
  }, { memory, threads });
  updateTalk();

  // First launch: wave, then ask who the user is (never in frame captures unless SHOT_ONBOARD=1).
  // Already onboarded: check at once that an AI can answer (I-248); after onboarding the check
  // runs when it ends (profile:onboard / profile:skip).
  win.webContents.once('did-finish-load', () => {
    const newUser = wantOnboarding();
    if (!SHOT_MODE || process.env.SHOT_WHATSNEW) setTimeout(() => tellWhatsNew(newUser), 4000); // after the AI check's own line
    if (!newUser) { setTimeout(() => checkAiSetup(), 1500); return; }
    setTimeout(() => {
      if (!wantOnboarding()) return;
      if (win && !win.isDestroyed()) win.webContents.send('command', 'wave');
      openProfile('onboarding');
    }, 1200);
  });

  // Dev: SHOT_TALK=<a .wav recording>@<ms>: at that time the recording is fed to hold-to-talk as
  // if it had been said while the key was held (no microphone). It goes over the 'command'
  // channel as base64 16 kHz mono float32 (renderer/app.js talkpcm:).
  if (SHOT_MODE && process.env.SHOT_TALK) win.webContents.once('did-finish-load', () => {
    const m = String(process.env.SHOT_TALK).match(/^(.+)@(\d+)$/);
    if (!m) { console.warn('[talk] test: SHOT_TALK must be <file.wav>@<ms>'); return; }
    setTimeout(() => {
      let pcm;
      try { pcm = wavTo16k(fs.readFileSync(m[1])); } catch (e) { console.warn('[talk] test:', e.message); return; }
      if (win && !win.isDestroyed()) win.webContents.send('command', `talkpcm:${Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64')}`);
    }, Number(m[2]));
  });

  // Dev: SHOT_PICS=<json file of 'pic' events> (saved from brain/photo.js or picture.js) with
  // SHOT_SCRIPT: the canned lesson gets its picture without a Claude or network call.
  if (SHOT_MODE && process.env.SHOT_PICS) win.webContents.once('did-finish-load', () => {
    const evs = JSON.parse(fs.readFileSync(process.env.SHOT_PICS, 'utf8'));
    // The brain's cache keeps a whole 3D model as one { head, …, pieces: [...] } entry; the lesson
    // takes it as one event per piece then { done, ok }, so a cache file replays as it is.
    const flat = [];
    for (const ev of Array.isArray(evs) ? evs : [evs]) {
      if (!Array.isArray(ev.pieces)) { flat.push(ev); continue; }
      const { pieces, ...head } = ev;
      flat.push(head);
      for (const piece of pieces) flat.push({ pic: ev.pic, m3d: ev.m3d, ...piece });
      if (!pieces.some((q) => q.done)) flat.push({ pic: ev.pic, m3d: ev.m3d, done: true, ok: true });
    }
    for (const ev of flat) win.webContents.send('brain', { ...ev, type: 'pic', shot: true });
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
// Glide to ask (docs/working/glide-ask.md): while the talk key is held, the cursor is polled
// every 16 ms and sent to the overlay, which draws the glowing trail and crops round it on
// release. Polling, not the overlay's pointer events: on GNOME XWayland those started ~650 ms
// after the key went down and the start of a glide was lost; polling starts within ~30 ms
// (tools/spike-glide.js, 2026-12-07).
let glideTimer = null, glideLimit = null;
function startGlideWatch() {
  if (glideTimer || !win || win.isDestroyed()) return;
  let last = '';
  glideTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return stopGlideWatch();
    const p = screen.getCursorScreenPoint();
    const key = `${p.x},${p.y}`;
    if (key === last) return;
    last = key;
    const b = win.getBounds();
    win.webContents.send('glide', { x: p.x - b.x, y: p.y - b.y });
  }, 16);
  glideLimit = setTimeout(stopGlideWatch, 31000); // a key-up that never comes (HoldKey ends a hold at 30 s)
}
function stopGlideWatch() { clearInterval(glideTimer); clearTimeout(glideLimit); glideTimer = null; }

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
//
// A dimmed screen (a lesson on the bare desktop, Circle it) is drawn everywhere, so its shape
// is the whole screen; it used to take every click until one lifted the dim (I-32), and the
// owner could not work during a lesson (I-136, 2026-12-07). Now the renderer also sends the
// interactive rects (`hit`: stickman, chat, lesson bar, cards, board) and, while the screen is
// dimmed, the window ignores the mouse (X11: a 1-pixel INPUT shape, the drawing shape stays) except
// while the cursor is over one of them, checked every 40 ms. `holdPointer` (a drag in progress)
// keeps it taking the mouse.
let lastShapeKey = '';
let passHit = null, passTimer = null, passIgnoring = false, holdPointer = false;
function setPassIgnore(on) {
  if (on === passIgnoring || !win || win.isDestroyed()) return;
  passIgnoring = on;
  win.setIgnoreMouseEvents(on);
}
function passTick() {
  if (!win || win.isDestroyed() || !passHit) return;
  setPassIgnore(shouldIgnore(passHit, screen.getCursorScreenPoint(), win.getBounds(), holdPointer));
}
function setHitRects(msg) {
  if (!win || win.isDestroyed()) return;
  const { shape, hit } = splitHitRects(msg);
  const clean = shape
    .map((r) => ({
      x: Math.max(0, Math.round(r.x)),
      y: Math.max(0, Math.round(r.y)),
      width: Math.max(1, Math.round(r.width)),
      height: Math.max(1, Math.round(r.height)),
    }))
    .slice(0, 160);
  // Test runs: SHOT_SHAPE=1 logs the drawing region, since shot captures ignore it (a picture or a
  // drawing patch left out of it is invisible on the Linux desktop but fine in the shot frames).
  if (SHOT_MODE && process.env.SHOT_SHAPE) console.log(`[shape] ${JSON.stringify(clean.map((r) => [r.x, r.y, r.width, r.height]))}`);
  if (IS_LINUX) {
    passHit = hit ? hit.slice(0, 160) : null;
    if (passHit && !passTimer) passTimer = setInterval(passTick, 40);
    if (!passHit && passTimer) { clearInterval(passTimer); passTimer = null; setPassIgnore(false); }
  }
  const key = JSON.stringify(clean);
  if (key !== lastShapeKey) {
    lastShapeKey = key;
    if (IS_LINUX) {
      // An empty shape would make the window disappear entirely on some WMs;
      // a 1x1 corner pixel is effectively nothing.
      win.setShape(clean.length ? clean : [{ x: 0, y: 0, width: 1, height: 1 }]);
      // A new shape keeps the ignore state: X sends a click only inside both the drawing shape
      // and the input region, and ignoring makes the input region one pixel (tools/test-clickthrough.js).
    }
  }
  if (IS_LINUX && passHit) passTick();
}

ipcMain.on('hit-rects', (_e, rects) => setHitRects(rects));
// A drag on the overlay (turning or moving a 3D model, carrying the stickman): keep the mouse.
ipcMain.on('hold-pointer', (_e, on) => { holdPointer = !!on; if (passHit) passTick(); });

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
  try { formats = clipboard.availableFormats(); } catch { /* some platforms cannot list clipboard formats: treat as plain text */ }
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
        try { f = clipboard.availableFormats(); } catch { /* as above: treat as plain text */ }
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
      } catch (err) { console.warn('[selection] could not restore the clipboard:', err?.message || err); }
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
function explain(input, { depth, deeper = false } = {}) {
  showStickman(); // never spend tokens on a lesson nobody can see
  // Test runs: SHOT_ANIMATE=<file> answers an "Animate this" with that canned lesson (no AI call);
  // SHOT_ANIMATE=error fails it, as a provider error would.
  if (SHOT_MODE && input?.animate && process.env.SHOT_ANIMATE) {
    const id = `anim-${Date.now()}`, send = (ev) => win?.webContents.send('brain', ev);
    if (process.env.SHOT_ANIMATE === 'error') { setTimeout(() => send({ type: 'start', id, answer: 'board' }), 400); setTimeout(() => send({ type: 'error', id, message: 'The AI could not answer (test).' }), 1500); return; }
    const text = fs.readFileSync(process.env.SHOT_ANIMATE, 'utf8');
    console.log(`[animate] canned answer for: ${String(input.question).split('\n')[1] || ''}`);
    setTimeout(() => send({ type: 'start', id, answer: 'board', ...(/^kit\b/m.test(text) ? { kit: true } : {}) }), 600);
    const collect = require('./brain/codeblock').makeCodeCollector(); // kit blocks → one step each, as the brain sends them
    const lines = text.split('\n').filter((l) => l.trim()).flatMap((l) => collect.push(l)).concat(collect.finish());
    // SHOT_ANIMATE_WAIT=<ms>: the first line comes that late, like a live drawing's wait (R-4 check).
    const first = 900 + (Number(process.env.SHOT_ANIMATE_WAIT) || 0);
    lines.forEach((line, i) => setTimeout(() => send({ type: 'line', id, line }), first + i * 40));
    setTimeout(() => send({ type: 'end', id, cached: false }), first + 100 + lines.length * 40);
    return;
  }
  lastInput = input;
  // Circle it (also Go deeper on it): where the image Claude sees sits on the overlay, so its
  // px:x,y can be drawn back on the real screen. Sent just before the brain's 'start'.
  if (input?.screenMap) win?.webContents.send('brain', { type: 'screenmap', map: input.screenMap });
  // photos: real pictures from free libraries may be fetched (brain/photo.js; on unless turned off).
  brain.explain({ ...input, answer: input?.animate ? 'board' : settings.answer, photos: settings.photos !== false, ...(deeper ? { deeper: true } : {}) }, { tier: settings.tier, depth: depth || settings.depth });
}

async function explainPicked() {
  const r = await pickText({ includeSeen: true });
  explain({ text: r.text });
}

// Circle it: the overlay hid itself; take the screenshot and keep it here (never sent to the
// renderer). Only the part the user then circles is cut out and sent to Claude.
// Test runs (tools/test-scenarios.js) may use a fixture picture instead of the real screen:
// `fixture` names shots/fixtures/<name>.png (made by tools/render-fixtures.js), stretched over
// the work area, so screenshot px = overlay px. Never outside shot mode.
function fixtureShot(name) {
  if (!SHOT_MODE || !name) return null;
  // A test that names a fixture must never fall back to the real screen: "blog-1.png" (with its
  // extension) used to fail the name check silently, and the run captured the tester's desktop
  // and sent the circled part of it to the AI (2026-12-06). Now the extension is allowed and a
  // bad or missing name stops the capture.
  const base = String(name).replace(/\.png$/i, '');
  const file = path.join(__dirname, 'shots', 'fixtures', `${base}.png`);
  if (!/^[a-z0-9-]{1,40}$/.test(base) || !fs.existsSync(file)) throw new Error(`no fixture "${name}" in shots/fixtures (the real screen is not used in its place)`);
  const wa = screen.getPrimaryDisplay().workArea;
  const img = nativeImage.createFromPath(file).resize({ width: wa.width, height: wa.height, quality: 'good' });
  return { img, bounds: wa, workArea: wa, ms: 0, via: `fixture:${name}` };
}
let shotCount = 0;
ipcMain.handle('screen:capture', async (e, fixture) => {
  if (!fromOverlay(e)) return { ok: false, error: 'not allowed' };
  try {
    lastShot = fixtureShot(fixture || process.env.SHOT_SCREENSHOT) || await captureScreen();
    lastShot.at = Date.now();
    // Test runs keep each screen (screen-N.png + when), so frames can be laid over it later.
    if (SHOT_MODE) { try { const n = ++shotCount; fs.mkdirSync(SHOT_DIR, { recursive: true }); fs.writeFileSync(path.join(SHOT_DIR, `screen-${n}.png`), lastShot.img.toPNG()); fs.writeFileSync(path.join(SHOT_DIR, 'screen.png'), lastShot.img.toPNG()); fs.writeFileSync(path.join(SHOT_DIR, 'screen.json'), JSON.stringify({ bounds: lastShot.bounds, workArea: lastShot.workArea })); console.log(`[screen-file] ${JSON.stringify({ n, at: Date.now() })}`); } catch (err) { console.warn('[screen] test copy of the screenshot not saved:', err?.message || err); } }
    console.log(`[screen] screenshot ${lastShot.img.getSize().width}x${lastShot.img.getSize().height} via ${lastShot.via} in ${lastShot.ms} ms`);
    return { ok: true };
  } catch (err) {
    lastShot = null;
    console.log('[screen] screenshot failed:', err.message);
    return { ok: false, error: IS_MAC ? 'allow Screen Recording in System Settings' : String(err.message || err).slice(0, 80) };
  }
});

ipcMain.on('screen:drop', (e) => { if (fromOverlay(e)) lastShot = null; });

// ---- A screenshot the user took (owner 2026-12-09: "when I take the ss it should show in the
// app directly"; Circle is hidden for now). The user's own picture, not our capture: a new file in
// their Screenshots folder, or one pasted or dropped into the ask box. It is shown beside the
// stickman (renderer/picture-card.js) and goes to the AI only when they ask about it, exactly as
// the circled part did: the same screenshot path, with the shown picture as the "page".
let picture = null; // { img, at, name }: kept here only
function setPicture(img, name) {
  if (!img || img.isEmpty()) return null;
  let s = img.getSize();
  if (s.width < 16 || s.height < 16) return null;
  // The viewer's plain grey round a page is cut off (brain/trim.js): only the page is shown, and the
  // AI gets the same cropped picture, so its marks land where it sees them.
  try { const box = trimBox(img.toBitmap(), s.width, s.height); if (box) { img = img.crop(box); s = img.getSize(); } } catch (err) { console.log('[picture] trim', err.message); }
  picture = { img, at: Date.now(), name: String(name || 'screenshot').slice(0, 120) };
  // What the overlay shows: at most 1800 px a side, JPEG, so the data URL stays small.
  const show = Math.max(s.width, s.height) > 1800 ? img.resize(s.width >= s.height ? { width: 1800, quality: 'good' } : { height: 1800, quality: 'good' }) : img;
  const d = show.getSize();
  const ks = Math.min(1, 1280 / Math.max(s.width, s.height)); // the size the AI gets (preparePicture)
  return { sent: { w: Math.round(s.width * ks), h: Math.round(s.height * ks) }, url: `data:image/jpeg;base64,${show.toJPEG(88).toString('base64')}`, w: d.width, h: d.height, name: picture.name };
}
ipcMain.handle('pic:data', (e, dataUrl) => {
  if (!fromOverlay(e) || typeof dataUrl !== 'string' || !/^data:image\/(png|jpe?g|webp|gif|bmp);base64,/i.test(dataUrl) || dataUrl.length > 40e6) return null;
  return setPicture(nativeImage.createFromDataURL(dataUrl), 'pasted picture');
});
ipcMain.handle('pic:file', (e, file) => {
  if (!fromOverlay(e) || typeof file !== 'string' || !/\.(png|jpe?g|webp|bmp)$/i.test(file)) return null;
  try { if (fs.statSync(file).size > 40e6) return null; } catch { return null; }
  return setPicture(nativeImage.createFromPath(file), path.basename(file));
});
ipcMain.on('pic:drop', (e) => { if (fromOverlay(e)) picture = null; });
function explainPicture(input) {
  const fail = (message) => win?.webContents.send('brain', { type: 'screen-error', message });
  const r = input.picture?.rect;
  const rect = r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 8 && r.h > 8 ? { x: r.x, y: r.y, w: r.w, h: r.h } : null;
  if (!picture || !rect) return fail('Take the screenshot again, please: I lost it.');
  let shot;
  try { shot = preparePicture(picture.img, rect); } catch (err) { console.log('[picture]', err.message); return fail(`I couldn't read that picture (${err.message}).`); }
  const question = String(input.question || '').slice(0, 500);
  explain({ question, screenMap: shot.map, screenshot: { data: shot.data, mediaType: shot.mediaType, w: shot.w, h: shot.h, area: true, pixels: shot.pixels } });
}

// The Screenshots folders: GNOME and Windows (Win+PrtSc) use Pictures/Screenshots; KDE Spectacle
// and macOS (Desktop) name the file "Screenshot…". Only new files appearing while Sticky runs.
const SHOT_FILE = /\.(png|jpe?g)$/i, SHOT_NAME = /screen ?shot|bildschirmfoto|capture d|captura|スクリーンショット/i;
const shotWatchers = [];
function startScreenshotWatch() {
  // Test runs: SHOT_PICTURE=<fixture> arrives as if just taken (shots/fixtures/<name>.png).
  if (SHOT_MODE && process.env.SHOT_PICTURE) setTimeout(() => { const f = fixtureShot(process.env.SHOT_PICTURE); const info = setPicture(nativeImage.createFromPath(path.join(__dirname, 'shots', 'fixtures', `${process.env.SHOT_PICTURE.replace(/\.png$/i, '')}.png`)), 'Screenshot'); if (f && info) win?.webContents.send('picture', info); }, 2000);
  if (SHOT_MODE || shotWatchers.length) return;
  const seenFiles = new Set();
  const dirs = [];
  try { dirs.push([path.join(app.getPath('pictures'), 'Screenshots'), true], [app.getPath('pictures'), false]); } catch { /* no Pictures folder */ }
  try { dirs.push([app.getPath('desktop'), false]); } catch { /* no Desktop folder */ }
  for (const [dir, any] of dirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      shotWatchers.push(fs.watch(dir, (_ev, f) => {
        if (!f || !SHOT_FILE.test(f) || (!any && !SHOT_NAME.test(f)) || f.startsWith('.')) return;
        const file = path.join(dir, f);
        if (seenFiles.has(file)) return;
        // Wait for the screenshot tool to finish writing (size steady), then show it once.
        let last = -1, tries = 0;
        const check = () => {
          let st;
          try { st = fs.statSync(file); } catch { return; } // a temp file that went away
          if (Date.now() - st.mtimeMs > 20000) return; // an old file renamed or touched: not new
          if (st.size > 0 && st.size === last) {
            seenFiles.add(file);
            if (settings.watchShots === false || st.size > 40e6) return;
            const info = setPicture(nativeImage.createFromPath(file), f);
            if (!info) return;
            console.log(`[picture] new screenshot ${f} ${info.w}x${info.h}`);
            showStickman();
            win?.webContents.send('picture', info);
          } else if (++tries < 12) { last = st.size; setTimeout(check, 250); }
        };
        setTimeout(check, 250);
      }));
    } catch (err) { console.log(`[picture] cannot watch ${dir}: ${err.message}`); }
  }
}
app.on('will-quit', () => { for (const w of shotWatchers.splice(0)) try { w.close(); } catch { /* closed */ } });

// Guidance (D-030, brain/guidance.js): "how do I…" one step at a time. The overlay takes a
// screenshot first (grabScreen, overlay hidden) so the shared window can be found on it; that
// screenshot is only searched here and dropped, never sent. Only the shared window goes out.
let guidance = null;
ipcMain.handle('guide:start', async (e, req) => {
  if (!fromOverlay(e)) return { ok: false };
  const shot = lastShot;
  lastShot = null;
  const goal = String(req?.goal || '').trim();
  if (!goal) return { ok: false, error: 'no goal' };
  if (SHOT_MODE && process.env.SHOT_GUIDE) return fakeGuide(process.env.SHOT_GUIDE), { ok: true };
  guidance ||= new Guidance({
    dataDir: app.getPath('userData'),
    emit: (ev) => { if (win && !win.isDestroyed()) win.webContents.send('guide', ev); },
    workDir: brain?.workDir,
    logUsage: (entry) => brain?.logUsage(entry),
    overlayBounds: () => (win && !win.isDestroyed() ? win.getBounds() : null),
  });
  console.log(`[guide] start: ${JSON.stringify(goal)}`);
  guidance.start({ goal, screenshot: shot });
  return { ok: true };
});
ipcMain.on('guide:next', (e) => { if (fromOverlay(e)) guidance?.next(); });
ipcMain.handle('guide:tell', (e, text) => (fromOverlay(e) && guidance?.active ? guidance.tell(String(text || '')) : false));
ipcMain.on('guide:stop', (e) => { if (fromOverlay(e)) guidance?.stop(); });
// Test runs: SHOT_GUIDE=<file of reply lines> plays them as steps 4 s apart, over the whole work
// area as if it were the shared window (no portal, no AI call).
function fakeGuide(file) {
  const { parseGuideReply } = require('./brain/guide');
  const wa = screen.getPrimaryDisplay().workArea;
  const send = (ev) => win?.webContents.send('guide', ev);
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim());
  send({ type: 'starting' });
  lines.forEach((line, i) => setTimeout(() => {
    send({ type: 'thinking' });
    setTimeout(() => {
      const step = parseGuideReply(line, { w: wa.width, h: wa.height });
      if (!step) return;
      const rect = { x: 0, y: 0, w: wa.width, h: wa.height };
      send({ type: 'step', step: { ...step, n: step.n || i + 1 }, map: { ...rect, sentW: wa.width, sentH: wa.height }, rect });
      if (step.kind === 'done') send({ type: 'end', message: null }); // as in guidance.js: only done ends
    }, 600);
  }, 1500 + i * 4000));
}

function explainScreen(input) {
  const fail = (message) => win?.webContents.send('brain', { type: 'screen-error', message });
  if (!lastShot || Date.now() - lastShot.at > 10 * 60 * 1000) return fail('Circle it again, please: I lost the picture.');
  const a = input.screen?.area;
  const area = a && [a.x, a.y, a.w, a.h].every(Number.isFinite) ? { x: a.x, y: a.y, w: a.w, h: a.h } : null;
  if (!area) return fail('Circle a part of the screen first.'); // never the whole screen
  let shot;
  try { shot = prepareShot(lastShot, area, { displays: screen.getAllDisplays() }); } catch (err) { console.log('[screen]', err.message); lastShot = null; return fail(`I couldn't cut out that part (${err.message}).`); }
  lastShot = null; // the full screenshot is never kept after the circled part is cut out
  // Where the image Claude sees sits on the overlay, so its px:x,y can be drawn back on screen.
  const question = String(input.question || '').slice(0, 500);
  explain({ question, text: typeof input.text === 'string' ? input.text.slice(0, 4000) : undefined, screenMap: shot.map, screenshot: { data: shot.data, mediaType: shot.mediaType, w: shot.w, h: shot.h, area: shot.area, pixels: shot.pixels } });
}

ipcMain.on('explain', async (e, input) => {
  if (input?.screen && fromOverlay(e)) explainScreen(input);
  else if (input?.picture && fromOverlay(e)) explainPicture(input);
  else if (input?.source === 'selection') explainPicked();
  else if (input?.source === 'clipboard') explain({ text: await readClip(false) });
  else explain(input || {});
});
ipcMain.on('cancel', () => brain?.cancel());
// A kit lesson broke in the overlay (D-032 step 3): drop it from the cache (a replay would break
// the same way) and ask the same question again as an engine lesson, as no new conversation turn.
ipcMain.on('kit:failed', (e, m) => {
  if (!fromOverlay(e) || !m || typeof m !== 'object') return;
  const id = Number(m.id);
  console.log(`[kit] lesson ${id} broken (${String(m.why || '').slice(0, 80)}): the engine's lesson instead`);
  if (!brain?.dropKitLesson(id) || !lastInput) return;
  const asked = lastInput;
  explain({ ...asked, noKit: true, fallback: true });
  lastInput = asked; // Go deeper and the rest still mean the user's own question
});
// A part of a made 3D model did not build in the sandbox (I-88): one follow-up call may fix it.
ipcMain.on('model3d:report', (e, m) => { if (fromOverlay(e) && m && typeof m === 'object' && Array.isArray(m.problems)) brain?.modelReport({ pic: String(m.pic || ''), problems: m.problems }); });
ipcMain.on('model3d:failed', (e, m) => { if (fromOverlay(e) && m && typeof m === 'object') brain?.repairModelPart({ pic: String(m.pic || ''), part: String(m.part || ''), error: String(m.error || '') }); });
// One part of the board explained again (I-74): the user tapped a thing during a lesson and
// asked "Explain this part". A separate brain, so the lesson's own stream is not cancelled. The
// renderer is not trusted: every field is clipped, and only short script lines go to the model.
let partBrain = null;
ipcMain.on('explain-part', (e, req) => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents || !req || typeof req !== 'object') return;
  const clip = (v, n) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, n);
  const label = clip(req.label, 80).trim() || clip(req.id, 40);
  if (!label) return;
  const lines = (Array.isArray(req.lines) ? req.lines : []).slice(-30).map((l) => clip(l, 300)).filter(Boolean);
  const titles = (Array.isArray(req.titles) ? req.titles : []).slice(-6).map((t) => clip(t, 80)).filter(Boolean);
  partBrain ||= new Brain(app.getPath('userData'), (ev) => {
    if (win && !win.isDestroyed()) win.webContents.send('brain-part', ev);
  }, { memory });
  const question = [
    `In a whiteboard lesson${titles.length ? ` (scenes: ${titles.join(' / ')})` : ''}, the student tapped "${label}"${req.scene ? ` in the scene "${clip(req.scene, 80)}"` : ''} and did not understand that part.`,
    lines.length ? `What the board did for it:\n${lines.join('\n')}` : '',
    `Explain ONLY that part again, more simply and step by step, as ONE short scene of 8 to 14 lines: start with its title, show how it works with real values (move, send, scan, swap, set), and end with one say that links it back to the lesson. Write no meta, learn, memo, board or picture lines.`,
  ].filter(Boolean).join('\n\n');
  partBrain.explain({ question, answer: 'board' }, { tier: settings.tier, depth: 'simple' });
});
// A question typed while a lesson plays (renderer/chat.js): same detour, but it belongs to the
// conversation, so this brain gets the threads. Own instance: the lesson's stream keeps going.
let askBrain = null;
ipcMain.on('explain-ask', (e, req) => {
  if (!fromOverlay(e) || !req || typeof req !== 'object') return;
  const question = String(req.question || '').trim().slice(0, 500);
  if (!question) return;
  askBrain ||= new Brain(app.getPath('userData'), (ev) => {
    if (win && !win.isDestroyed()) win.webContents.send('brain-part', ev);
  }, { memory, threads });
  if (tempThreads) askBrain.setTemporary(tempThreads);
  askBrain.shareCrop(brain);
  // A quick written answer mid-lesson comes from Haiku (fast, cheap: owner 2026-12-09); a shown one
  // uses the lesson's own tier.
  const board = req.answer === 'board';
  askBrain.explain({ question: board ? `${question}\n(Asked in the middle of a lesson: answer in 2 or 3 short kit steps; the lesson goes on after.)` : question, answer: board ? 'board' : 'quick', written: !board, usePrevious: req.usePrevious === true }, { tier: board ? settings.tier : 'fast', depth: 'simple' });
});
ipcMain.on('cancel-part', () => { partBrain?.cancel(); askBrain?.cancel(); });
app.on('will-quit', () => { partBrain?.dispose(); askBrain?.dispose(); escPortalStop?.(); });
// A question asked out loud while a lesson plays: answered as a short detour (the same brain and
// event channel as "Explain this part"; renderer/app.js plays it, then the lesson goes on).
ipcMain.on('ask-aside', (e, req) => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents || !req || typeof req !== 'object') return;
  const clip = (v, n) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, n);
  const asked = clip(req.question, 600).trim();
  if (!asked) return;
  const lines = (Array.isArray(req.lines) ? req.lines : []).slice(-20).map((l) => clip(l, 300)).filter(Boolean);
  const titles = (Array.isArray(req.titles) ? req.titles : []).slice(-6).map((t) => clip(t, 80)).filter(Boolean);
  console.log(`[talk] aside: ${JSON.stringify(asked)}`);
  // Test runs: SHOT_ASIDE (a script file) is the answer, streamed like the AI's, no call.
  if (SHOT_MODE && process.env.SHOT_ASIDE) {
    const lines = fs.readFileSync(process.env.SHOT_ASIDE, 'utf8').split('\n').filter((l) => l.trim());
    lines.forEach((line, i) => setTimeout(() => win?.webContents.send('brain-part', { type: 'line', line }), 1500 + i * 300));
    setTimeout(() => win?.webContents.send('brain-part', { type: 'end' }), 1600 + lines.length * 300);
    return;
  }
  partBrain ||= new Brain(app.getPath('userData'), (ev) => {
    if (win && !win.isDestroyed()) win.webContents.send('brain-part', ev);
  }, { memory });
  const question = [
    `In the middle of a lesson${titles.length ? ` (scenes so far: ${titles.join(' / ')})` : ''}, the student interrupted and asked out loud: "${asked}"`,
    lines.length ? `What the lesson was just showing:\n${lines.join('\n')}` : '',
    `Answer ONLY that question, in English, briefly: 2 to 5 short lines (say, and a note if it helps). The lesson goes on right after, so end with one short say that leads back to it (for example "Okay, back to where we were."). Write no title, meta, learn, memo, board or picture lines.`,
  ].filter(Boolean).join('\n\n');
  // written: the aside's own words ("how…") must not turn it into a drawing (brain/index.js answerMode).
  partBrain.explain({ question, answer: 'quick', written: true }, { tier: settings.tier, depth: 'simple' });
});
// How a Claude lesson ended on stage (renderer: runner.lastOutcome): a kit lesson watched to the
// end joins the kit library, and a lesson stopped early doesn't count as "understood" for memory.
ipcMain.on('lesson-outcome', (e, o) => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents || !o || typeof o !== 'object') return;
  brain?.kitOutcome(o); // a kit lesson watched to the end joins the kit library (D-032)
  if (!brain || o.id !== brain.lessonReq) return;
  brain.lessonReq = null;
  const steps = Math.max(0, Number(o.steps) || 0), got = Math.max(0, Number(o.got) || 0);
  // Stopped while Claude was still writing: the full length isn't known, assume a usual lesson.
  const played = !o.stopped ? 1 : steps / Math.max(1, o.ended ? got : Math.max(got, 30));
  if (o.stopped && played < 0.6) pendingDone = null;
});
// Esc stops a lesson (owner: "there is no stop button while it explains"). The overlay is
// click-through and rarely has keyboard focus, so Esc is a global shortcut, but ONLY while a
// lesson plays: the rest of the time Esc belongs to the user's other apps.
let escRegistered = false;
let escPortalStop = null; // Linux Wayland: Esc through the shortcut portal (brain/esckey.js)
let lastEscAt = 0;
// Both routes can report the same press (X11 grab while Sticky has the keyboard, portal always).
function escPressed(how) {
  if (Date.now() - lastEscAt < 400) return;
  lastEscAt = Date.now();
  console.log(`[esc] stop (${how})`);
  win?.webContents.send('command', 'stop');
}
// Test hook (SHOT_ESC="12000,20000"): the global Esc at those times after start-up, logged as [esc] stop (test).
if (SHOT_MODE && process.env.SHOT_ESC) app.whenReady().then(() => String(process.env.SHOT_ESC).split(',').forEach((t) => setTimeout(() => escPressed('test'), Number(t) || 0)));
ipcMain.on('lesson-playing', (_e, on) => {
  if (on && !escRegistered) {
    escRegistered = globalShortcut.register('Escape', () => escPressed('grab'));
    if (!escRegistered) console.warn('[esc] could not register Escape (another app owns it)');
  } else if (!on && escRegistered) {
    globalShortcut.unregister('Escape');
    escRegistered = false;
  }
  if (on && !escPortalStop && !SHOT_MODE) escPortalStop = startEscKey(() => escPressed('portal'));
  else if (!on && escPortalStop) { escPortalStop(); escPortalStop = null; }
});
// The ask box opened: start Claude now so its ~1 s start-up overlaps the typing.
// kind 'screen': a circle question (Sonnet + the circle prompt) is coming.
ipcMain.on('prewarm', (_e, kind) => { if (!SHOT_MODE || process.env.SHOT_ASK) brain?.prewarm(settings.tier, kind === 'screen' ? 'screen' : '', { answer: settings.answer, photos: settings.photos !== false }); });
// Settings panel.
ipcMain.handle('get-settings', async () => ({
  // SHOT_SETUP_AI=none (test runs): show every provider as not installed, as a new user sees it.
  providers: await Promise.all(providers.ids().map((id) => providers.status(id).then((st) => ({ ...st, ...(SHOT_MODE && process.env.SHOT_SETUP_AI === 'none' ? { installed: false, loggedIn: false, version: undefined } : {}), install: providers.describeInstall(id) })))),
  settings: shownSettings(),
  autostart: getAutostart(app), // Settings → Stickman → Start with my computer
  update: updater?.state() || null, // Settings → AI and cost → Updates
  usage: usageSummary(),
  mod: IS_MAC ? 'mac' : 'ctrl',
  canClearCache: true,
  profileEnabled: memory ? memory.enabled : null,
  historyStored: threads ? threads.stored() : null,
  talkStatus: { hear: hear?.status || { state: 'off' }, key: talkKey },
  hearFiles: hearFiles(app.getPath('userData')),
}));
// Hold-to-talk: the overlay recorded a question while the key was held (16 kHz mono, at most
// 31 s); { text }, with text '' for silence, noise or a failure. The audio is not kept.
ipcMain.handle('hear:text', async (e, pcm) => {
  if (!fromOverlay(e) || !hear || !(pcm instanceof Float32Array) || pcm.length < 1600 || pcm.length > 16000 * 31) return { text: '' };
  const r = await hear.hear(pcm);
  return { text: cleanHeard(r?.text) };
});
ipcMain.handle('set-setting', (_e, key, value) => setSetting(String(key), value));
ipcMain.handle('clear-cache', (e) => { if (!fromOverlay(e) || !brain) return false; try { brain.clearCache(); return true; } catch { return false; } });
// Settings → Memory: the learning-profile switch (memory.json `enabled` stays the single source of truth).
ipcMain.handle('set-profile-enabled', (e, on) => {
  if (!fromOverlay(e) || !memory || typeof on !== 'boolean') return null;
  memory.edit({ op: 'setEnabled', on });
  return memory.enabled;
});
// Auto-update (D-042, brain/updater.js): an installed app checks the GitHub releases. Windows and
// AppImage download in the background and install on quit; macOS and .deb are told a version is
// out. Each change goes to the overlay ('update-state'); the first "ready" or "available" of a
// version also gets a line from the stickman, and the menu offers the next step.
let updater = null;
const told = new Set();
function initUpdater() {
  updater?.stop();
  const mode = updateMode({ isPackaged: app.isPackaged, platform: process.platform, appImage: process.env.APPIMAGE, enabled: settings.autoUpdate !== false && !SHOT_MODE });
  updater = startUpdater({ app, mode, onState: (st) => {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('update-state', st);
    const key = `${st.status}:${st.version}`;
    if ((st.status === 'ready' || st.status === 'available') && !told.has(key)) { told.add(key); win.webContents.send('command', `update-${st.status}:${st.version}`); }
  } });
}
function updateMenu() {
  const st = updater?.state();
  if (st?.status === 'ready') return [{ label: `Restart to update to ${st.version}`, click: () => updater.restart() }, { type: 'separator' }];
  if (st?.status === 'available') return [{ label: `Download Sticky ${st.version}…`, click: () => shell.openExternal(st.url) }, { type: 'separator' }];
  return [];
}
ipcMain.handle('update:check', async (e) => (fromOverlay(e) ? updater?.check() : null));
ipcMain.on('update:restart', (e) => { if (fromOverlay(e)) updater?.restart(); });
// Only the release pages of this repository open from here.
ipcMain.on('update:open', (e) => { const url = updater?.state()?.url; if (fromOverlay(e) && url?.startsWith(RELEASES)) shell.openExternal(url); });

// First-run AI check (I-248): Sticky can only answer through an installed, logged-in Claude Code
// or Codex. A new user (most likely someone who installed Sticky from a release) has neither, and
// used to find out only after asking. So at start and after onboarding: if the chosen provider is
// not ready but the other one is, switch to it quietly; if none is, open Settings → AI with a line
// from the stickman. Every launch until one is ready, since nothing works without it. Test runs
// skip it unless SHOT_SETUP_AI=1 (SHOT_SETUP_AI=none pretends nothing is ready).
async function checkAiSetup() {
  if (SHOT_MODE && !process.env.SHOT_SETUP_AI) return true;
  let r;
  try { r = await providers.pickReady(settings.provider || 'claude'); } catch { return true; } // never block on a failed check
  if (SHOT_MODE && process.env.SHOT_SETUP_AI === 'none') r.id = null;
  if (r.id && r.id !== (settings.provider || 'claude')) setSetting('provider', r.id);
  if (r.id) return true;
  if (win && !win.isDestroyed()) { showStickman(); win.webContents.send('command', 'setup-ai'); }
  return false;
}
// After onboarding: set up an AI first if none is ready; the "how to ask" card comes once it is.
// What's new (brain/whatsnew.js): the first start of a newer version says its lines from
// data/whats-new.json, once. SHOT_WHATSNEW=<version> pretends an upgrade to it (test runs).
function tellWhatsNew(newUser) {
  const current = SHOT_MODE ? process.env.SHOT_WHATSNEW : app.getVersion();
  const last = SHOT_MODE ? '0.0.0' : settings.lastVersion;
  const lines = whatsNew({ current, last, newUser: SHOT_MODE ? false : newUser, notes: readNotes() });
  if (!SHOT_MODE && settings.lastVersion !== current) { settings.lastVersion = current; saveSettings(); }
  if (lines.length && win && !win.isDestroyed()) win.webContents.send('command', `whats-new:${JSON.stringify(lines)}`);
}
function welcomeOrSetup() {
  checkAiSetup().then((ok) => { if (ok && win && !win.isDestroyed()) win.webContents.send('command', 'welcome'); });
}

// AI providers (Settings → AI): install the CLI or log in; each answer carries the fresh status.
// Progress lines go to the overlay. Only the overlay can start these; each press is one explicit user action.
for (const kind of ['install', 'login']) {
  ipcMain.handle(`provider:${kind}`, async (e, id) => {
    if (!fromOverlay(e) || !providers.PROVIDERS[id]) return { ok: false, error: 'Not allowed.' };
    const send = (line) => { if (win && !win.isDestroyed()) win.webContents.send('provider-progress', { id, kind, line }); };
    const r = await providers[kind](id, send);
    return { ...r, status: { ...(await providers.status(id)), install: providers.describeInstall(id) } };
  });
}
// Threads for the ask box: which conversation a question joins, the list, + New, pick one.
ipcMain.handle('threads:info', (e) => {
  const t = fromOverlay(e) ? store()?.info() : null;
  return t ? { ...t, crop: !!brain?.hasCrop(t.id), temp: !!tempThreads } : null; // crop: "Previous circle" can be offered
});
ipcMain.handle('threads:turns', (e) => (fromOverlay(e) ? store()?.turns() || null : null));
ipcMain.handle('threads:list', (e) => (fromOverlay(e) ? store()?.list() || [] : []));
ipcMain.handle('threads:new', (e) => { if (fromOverlay(e)) store()?.startNew(); return null; });
ipcMain.handle('threads:remove', (e, id) => {
  if (!fromOverlay(e) || !/^[0-9a-f]{12}$/.test(String(id))) return false;
  brain?.forgetCrop(String(id));
  // What the conversation left in other places goes too (I-110). Memory topics are not linked to one.
  const left = store()?.footprint(String(id));
  const ok = !!store()?.remove(String(id));
  if (ok && left && !tempThreads) { try { brain?.purgeThread(left); } catch (err) { console.warn('[threads] could not purge a deleted conversation:', err?.message || err); } }
  return ok;
});
ipcMain.handle('threads:select', (e, id) => (fromOverlay(e) && /^[0-9a-f]{12}$/.test(String(id)) ? store()?.select(String(id)) || null : null));
ipcMain.handle('threads:find', (e, q) => (fromOverlay(e) ? store()?.find(String(q || '').slice(0, 100)) || [] : []));
ipcMain.handle('threads:rename', (e, id, title) => (fromOverlay(e) && /^[0-9a-f]{12}$/.test(String(id)) ? store()?.rename(String(id), String(title || '')) || null : null));
// Temporary conversation (Ask box → "Don't save"): a thread store in memory only, no profile, no
// saved lessons. Off again, or quitting, forgets it.
ipcMain.handle('threads:temporary', (e, on) => {
  if (!fromOverlay(e) || typeof on !== 'boolean') return !!tempThreads;
  if (on === !!tempThreads) return !!tempThreads;
  if (on) { try { tempThreads = new Threads(':memory:'); } catch (err) { console.warn('[threads] temporary mode unavailable:', err?.message || err); return false; } }
  else { const old = tempThreads; tempThreads = null; setTimeout(() => { try { old?.close(); } catch { /* already closed */ } }, 1000); }
  brain?.cancel();
  brain?.setTemporary(tempThreads);
  askBrain?.setTemporary(tempThreads);
  return !!tempThreads;
});
// A code card's Copy button (overlay only).
// Copy as picture (answer card → Copy): a part of the overlay as the user sees it, onto the
// clipboard as an image. Only our own window is read, never the screen behind it; the rect is
// in the overlay's CSS px and is kept inside the window.
ipcMain.handle('copy-image', async (e, r) => {
  if (!fromOverlay(e) || !win || win.isDestroyed() || !r) return false;
  const [W, H] = win.getContentSize();
  const x = Math.max(0, Math.floor(Number(r.x) || 0)), y = Math.max(0, Math.floor(Number(r.y) || 0));
  const width = Math.min(W - x, Math.ceil(Number(r.w) || 0)), height = Math.min(H - y, Math.ceil(Number(r.h) || 0));
  if (width < 8 || height < 8) return false;
  try {
    // The whole page, then cropped: capturePage's own rect came out scaled wrong at 125 % Windows
    // display scaling (2026-12-12), and the page's pixel size gives the true scale.
    const page = await win.webContents.capturePage();
    if (page.isEmpty()) return false;
    const k = page.getSize().width / W;
    const img = page.crop({ x: Math.round(x * k), y: Math.round(y * k), width: Math.round(width * k), height: Math.round(height * k) });
    clipboard.writeImage(img);
    return true;
  } catch (err) { console.warn('[copy-image]', err.message); return false; }
});
ipcMain.on('copy-text', (e, text) => { if (fromOverlay(e) && typeof text === 'string') clipboard.writeText(text.slice(0, 20000)); });
// "My lessons" panel: saved lessons, replayed for free.
// A maths formula for a kit lesson (K.math), as an SVG picture (brain/mathsvg.js).
ipcMain.handle('math:svg', (e, tex) => (fromOverlay(e) ? require('./brain/mathsvg').render(String(tex || '')) : null));
ipcMain.handle('lessons:list', (e) => (fromOverlay(e) ? brain?.listLessons() || [] : []));
ipcMain.handle('lessons:get', (e, id) => (fromOverlay(e) ? brain?.getLesson(id) || null : null));
// The 3D model sandbox (renderer/sandbox3d.html, D-019) and the kit card (renderer/kitcard.html,
// D-032) run at an opaque origin, which cannot load the app's files: the overlay passes them
// three.js, the builder and the animation kit as text, read here once.
let sandboxSources = null;
ipcMain.handle('sandbox-sources', (e) => {
  if (!fromOverlay(e)) return null;
  try {
    sandboxSources ||= {
      three: fs.readFileSync(path.join(__dirname, 'node_modules', 'three', 'build', 'three.core.js'), 'utf8'),
      builder: fs.readFileSync(path.join(__dirname, 'renderer', 'engine', 'model3d-build.js'), 'utf8'),
      kit: fs.readFileSync(path.join(__dirname, 'renderer', 'kit', 'kit.js'), 'utf8'),
      // The handwriting face (the stickman's bubbles), as bytes: the kit card may load no files.
      hand: (() => { try { return fs.readFileSync(path.join(__dirname, 'node_modules', '@fontsource', 'patrick-hand', 'files', 'patrick-hand-latin-400-normal.woff2')); } catch { return null; } })(),
    };
  } catch (err) { console.log('[sandbox] sources unreadable', err.message); return null; }
  return sandboxSources;
});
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
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'missing.jsonl'), JSON.stringify(entry) + '\n'); } catch (e) { console.warn('[missing] not logged:', e?.message || e); }
});

async function chooseFile() {
  const r = await dialog.showOpenDialog(win, {
    title: 'Pick something to explain',
    properties: ['openFile'],
    filters: [{ name: 'Documents, code & pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'pdf', 'txt', 'md', 'html', 'htm', 'py', 'js', 'ts', 'java', 'c', 'cpp', 'go', 'rs', 'rb', 'cs', 'kt', 'swift', 'json'] }, { name: 'All files', extensions: ['*'] }],
  });
  return r.canceled ? null : r.filePaths[0] || null;
}

async function pickFile() {
  const file = await chooseFile();
  if (file) explain({ file });
}
let lessonState = { playing: false, replay: false };
const fromOverlay = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents;
ipcMain.handle('attach-file', async (e) => {
  if (!fromOverlay(e)) return null;
  const file = await chooseFile();
  return file ? { path: file, name: path.basename(file) } : null;
});
ipcMain.on('lesson-state', (e, state) => {
  if (fromOverlay(e)) lessonState = { playing: !!state?.playing, replay: !!state?.replay };
});
ipcMain.on('lesson-deeper', (e) => { if (fromOverlay(e) && lastInput) explain(lastInput, { depth: 'deep', deeper: true }); });
ipcMain.on('lesson-feedback', (e, kind) => {
  if (fromOverlay(e) && ['tooSimple', 'tooHard'].includes(kind)) lessonFeedback(kind, brain?.lastAudience);
});
ipcMain.on('learning-profile', (e) => { if (fromOverlay(e)) openProfile('panel'); });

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
  return [
    // Trimmed in the UI review (R-19, 2026-12-11): Replay is the card's "Replay drawing" chip, Go
    // deeper left the UI (I-183) and the learning profile is in Settings → Memory.
    ...updateMenu(),
    { label: 'Ask a question…', accelerator: 'CommandOrControl+Alt+Space', click: send('ask') },
    { label: 'Circle part of the screen…', accelerator: 'CommandOrControl+Alt+C', click: send('circle') },
    { label: explainLabel(), click: explainPicked },
    { label: 'Open a file…', click: pickFile },
    ...(lessonState.playing ? [{ label: 'Stop lesson', click: send('stop') }] : []),
    { label: 'My lessons…', click: send('lessons') },
    { label: 'What did I learn this week?', click: send('recap') }, // a recap from saved chats (brain/threads.js episodes)
    { label: 'Try a demo', submenu: [
      { label: 'How DNS works', click: send('demo:dns') },
      { label: 'Recursion (factorial)', click: send('demo:recursion') },
    ] },
    { type: 'separator' },
    { label: 'Settings…', click: send('settings') },
    { type: 'separator' },
    { label: 'Quit Sticky', click: () => app.quit() },
  ];
}

ipcMain.on('show-menu', () => {
  Menu.buildFromTemplate(buildMenuTemplate()).popup({ window: win });
});

// macOS menu bar icon / Windows tray icon. The Dock icon is hidden on macOS and the overlay has
// no taskbar button on Windows, so this is the app's only menu besides right-clicking the
// stickman (and, once installed, the only visible sign Sticky is running). Module-level so it
// isn't garbage collected. macOS takes a black template image; Windows needs a colour one,
// since a black glyph disappears on a dark taskbar (I-247).
let tray = null;
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', IS_MAC ? 'trayTemplate.png' : 'tray.png'));
  if (IS_MAC) img.setTemplateImage(true);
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

app.on('will-quit', () => { updater?.stop(); providers.stopAll(); hear?.stop(); stopTalkKey?.(); }); // stop the AI providers, speech input and the talk key
// Renderer input is not trusted: every string from a window is clipped.
const clipStr = (v, n) => String(v ?? '').slice(0, n);

// --- User memory plumbing (brain/memory.js, AGENTS.md 3.8r) --------------------------------
// Frame captures never touch the real memory: SHOT_MEMORY=<path> or a fresh temp file.
function initMemory() {
  let file = path.join(app.getPath('userData'), 'memory.json');
  if (SHOT_MODE) {
    file = process.env.SHOT_MEMORY || path.join(os.tmpdir(), `sticky-shot-memory-${process.pid}.json`);
    if (!process.env.SHOT_MEMORY) { try { fs.rmSync(file, { force: true }); } catch { /* a leftover test file: nothing to clean */ } }
  }
  try { memory = new Memory(file); } catch (err) { console.warn('[memory] disabled:', err?.message || err); memory = null; }
  // Threads: same rule (SHOT_THREADS=<path.sqlite> to keep one across test runs).
  let tfile = path.join(app.getPath('userData'), 'history', 'history.sqlite');
  let legacy = path.join(app.getPath('userData'), 'threads.json'); // earlier versions: imported once
  if (SHOT_MODE) {
    tfile = process.env.SHOT_THREADS || path.join(os.tmpdir(), `sticky-shot-history-${process.pid}.sqlite`);
    legacy = null;
    if (!process.env.SHOT_THREADS) { try { fs.rmSync(tfile, { force: true }); } catch { /* a leftover test file: nothing to clean */ } }
  }
  try { threads = new Threads(tfile, { legacy, limit: settings.historyLimit }); } catch (err) { console.warn('[threads] disabled:', err?.message || err); threads = null; }
}

// First-launch onboarding: not in frame captures unless SHOT_ONBOARD=1.
const wantOnboarding = () => !!memory && !memory.onboarded && (!SHOT_MODE || process.env.SHOT_ONBOARD === '1');

// Memory changes ({id,text,at}) become "Memory updated" chips on the overlay.
function pushMemoryChanges(changes) {
  if (win && !win.isDestroyed()) for (const change of changes || []) win.webContents.send('brain', { type: 'memory', change });
  pushProfile();
}
// The lessonDone waiting to be counted; see the brain emit callback in createWindow.
let pendingDone = null;
function commitLessonDone() {
  const aud = pendingDone;
  pendingDone = null;
  if (memory && aud) pushMemoryChanges(memory.signal('lessonDone', aud));
}
// Keeps an open profile panel in step with the memory.
function pushProfile() {
  if (memory && profileWin && !profileWin.isDestroyed()) profileWin.webContents.send('profile:update', memory.snapshot());
}
// Too simple / Too hard: the user corrects the level for the last lesson's domain and topic.
// Quiz me (brain/quiz.js): three questions about the answer in the card, on the user's model.
// Test runs: SHOT_QUIZ=<file of JSON lines> answers without an AI call.
let quizRun = null;
ipcMain.handle('quiz:make', async (e, req) => {
  if (!fromOverlay(e) || !req) return { ok: false };
  if (SHOT_MODE && process.env.SHOT_QUIZ) return { ok: true, questions: parseQuiz(fs.readFileSync(process.env.SHOT_QUIZ, 'utf8')) };
  quizRun?.cancel();
  const tier = settings.tier || 'fast';
  const run = (quizRun = makeQuiz({ question: String(req.question || ''), answer: String(req.answer || ''), tier, cwd: brain?.workDir }));
  const r = await run.done;
  if (quizRun === run) quizRun = null;
  brain?.logUsage({ at: new Date().toISOString(), kind: 'quiz', tier, ok: r.ok, error: r.error, model: r.model, ms: r.ms, usage: r.usage && { input: r.usage.input_tokens, cacheWrite: r.usage.cache_creation_input_tokens, cacheRead: r.usage.cache_read_input_tokens, output: r.usage.output_tokens }, costUsd: r.costUsd });
  return { ok: r.ok, questions: r.questions, error: r.ok ? undefined : 'I couldn’t make a quiz just now.' };
});
ipcMain.on('quiz:cancel', (e) => { if (fromOverlay(e)) { quizRun?.cancel(); quizRun = null; } });
// All right: the level goes up one step for this field, as "Too simple" does. Fewer: nothing
// (a quiz is practice, not a test; "Too hard" is the way to ask for easier answers).
ipcMain.on('quiz:done', (e, r) => {
  if (!fromOverlay(e) || !r || !(r.total >= 3) || r.right !== r.total) return;
  if (memory && brain?.lastAudience) pushMemoryChanges(memory.signal('tooSimple', { domain: brain.lastAudience.domain, topic: brain.lastAudience.topics?.[0] }));
});
function lessonFeedback(kind, aud) {
  pendingDone = null; // the user's correction replaces the implicit "understood"
  if (!memory || !aud) return;
  pushMemoryChanges(memory.signal(kind, { domain: aud.domain, topic: aud.topics?.[0] }));
}

// Undo a "Memory updated" chip on the overlay.
ipcMain.on('memory:undo', (e, id) => {
  if (!fromOverlay(e) || typeof id !== 'string' || !id || id.length > 64) return;
  if (!memory?.undo(id)) return;
  win.webContents.send('brain', { type: 'memoryUndone', id });
  pushProfile();
});

// --- Profile window: onboarding card + "What I know about you" panel (profile/) -----------
let profileWin = null;
let profileMode = 'onboarding';
function openProfile(mode) {
  if (!memory) return;
  profileMode = mode === 'panel' ? 'panel' : 'onboarding';
  if (profileWin && !profileWin.isDestroyed()) { // single instance: switch mode (the page re-inits) and focus
    profileWin.webContents.reload();
    if (IS_MAC) app.focus({ steal: true });
    profileWin.show(); profileWin.focus();
    return;
  }
  profileWin = new BrowserWindow({
    width: 520, height: 640, minWidth: 520, minHeight: 640,
    title: 'Learning profile', backgroundColor: '#f6f1e6', show: false,
    webPreferences: { preload: path.join(__dirname, 'profile', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  profileWin.once('ready-to-show', () => {
    // The overlay sits at screen-saver level: join it there so the card is not covered.
    profileWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    profileWin.setAlwaysOnTop(true, 'screen-saver');
    profileWin.show();
    if (IS_MAC) app.focus({ steal: true });
    profileWin.focus();
  });
  profileWin.on('closed', () => { profileWin = null; });
  profileWin.loadFile(path.join(__dirname, 'profile', 'index.html'));
}

const fromProfile = (e) => !!profileWin && !profileWin.isDestroyed() && e.sender === profileWin.webContents;
const closeProfile = () => { if (profileWin && !profileWin.isDestroyed()) profileWin.close(); };
ipcMain.handle('profile:init', (e) => (fromProfile(e) && memory ? { mode: profileMode, snapshot: memory.snapshot() } : null));
ipcMain.handle('profile:onboard', (e, data) => {
  if (!fromProfile(e) || !memory || !data || typeof data !== 'object') return null;
  const picks = (Array.isArray(data.picks) ? data.picks : []).slice(0, 20)
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({ domain: clipStr(p.domain, 40), level: clipStr(p.level, 20), focus: clipStr(p.focus, 80) }));
  const changes = memory.onboard({ picks, about: clipStr(data.about, 200) });
  setImmediate(closeProfile);
  pushMemoryChanges(changes);
  if (win && !win.isDestroyed()) { win.webContents.send('command', 'aha'); setTimeout(() => welcomeOrSetup(), 900); } // then: set up an AI, or how to ask (R-13)
  return { ok: true };
});
ipcMain.handle('profile:skip', (e) => {
  if (!fromProfile(e) || !memory) return null;
  memory.skipOnboarding();
  setImmediate(closeProfile);
  if (win && !win.isDestroyed()) setTimeout(() => welcomeOrSetup(), 600); // set up an AI, or how to ask (R-13)
  return { ok: true };
});
ipcMain.handle('profile:edit', (e, op) => {
  if (!fromProfile(e) || !memory || !op || typeof op !== 'object' || typeof op.op !== 'string') return null;
  return memory.edit(op);
});
ipcMain.handle('profile:forget', (e) => {
  if (!fromProfile(e) || !memory) return null;
  memory.forget();
  return memory.snapshot();
});
ipcMain.on('profile:close', (e) => { if (fromProfile(e)) closeProfile(); });

// macOS: an accessory app (no Dock icon) is allowed to show its windows over
// other apps' full-screen Spaces; a regular app is not.
if (IS_MAC && app.dock) app.dock.hide();

// One stickman at a time: opening Sticky again from the Start menu, Applications or a launcher
// while it runs brings the stickman out instead of starting a second overlay. Shot runs are
// exempt (test tools start them beside a running app, with their own config folder).
if (!SHOT_MODE && !app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => { if (win && !win.isDestroyed()) showStickman(); });
// Windows ties taskbar notifications and Start-menu shortcuts to this ID; it matches the
// installer's appId (package.json "build").
if (process.platform === 'win32') app.setAppUserModelId('app.sticky.desktop');

// Recipes (data/recipes.txt) go to the overlay at load; the prompt lists them too.
function readRecipes() {
  try { return fs.readFileSync(path.join(__dirname, 'data', 'recipes.txt'), 'utf8'); } catch { return ''; }
}

// The app's own keys, from any app: Ctrl+Alt (Cmd+Option on macOS) with Space, C, E, Q. On Linux
// Wayland an X11 grab misses them while a Wayland app has the keyboard, so they are also bound
// through the desktop's shortcut portal (brain/portalkeys.js, I-253). The grabs stay: they work
// with no portal, or before the user has allowed it. Both can report the same press.
const APP_KEYS = [
  { id: 'ask', key: 'Space', description: 'Ask Sticky a question', run: () => { showStickman(); win?.webContents.send('command', 'ask'); } },
  { id: 'circle', key: 'C', description: 'Circle part of the screen and ask about it', run: () => { showStickman(); win?.webContents.send('command', 'circle'); } },
  { id: 'explain', key: 'E', description: 'Explain the selected text', run: () => explainPicked() },
  { id: 'quit', key: 'Q', description: 'Quit Sticky', run: () => app.quit() },
];
let stopAppKeys = null;
function startAppKeys() {
  const lastAt = {};
  const press = (id, how) => {
    // Held down, a grab repeats (first after ~500 ms): one press, or Ask would open and close.
    const since = Date.now() - (lastAt[id] || 0);
    lastAt[id] = Date.now();
    if (since < 600) return;
    console.log(`[keys] ${id} (${how})`);
    APP_KEYS.find((k) => k.id === id)?.run();
  };
  for (const k of APP_KEYS) if (!globalShortcut.register(`CommandOrControl+Alt+${k.key}`, () => press(k.id, 'grab'))) console.warn(`[keys] ${k.key} is taken by another app`);
  if (SHOT_MODE) return; // test runs must not take the keys from a running Sticky
  stopAppKeys = startPortalKeys({
    appId: 'stickman-tutor-keys', comment: 'Sticky: ask, circle, explain and quit from any app',
    keys: APP_KEYS.map(({ id, key, description }) => ({ id, trigger: `CTRL+ALT+${key.toLowerCase()}`, description })),
    onPress: (id) => press(id, 'portal'),
  });
}

app.whenReady().then(() => {
  loadSettings();
  initMemory(); // before any Brain is built (createWindow)
  if (!SHOT_MODE) {
    // Baseline: text already there at start is "old" and is never attached by itself.
    pollOnce(true).then(() => { seen.copied = known.copied.text; seen.selected = known.selected.text; });
    setInterval(pollOnce, 700);
  }
  // Small delay: transparency on Linux sometimes fails if the window is
  // created before the compositor connection is fully set up.
  setTimeout(createWindow, IS_LINUX ? 300 : 0);
  startScreenshotWatch();
  if ((IS_MAC || process.platform === 'win32') && !SHOT_MODE) createTray();
  initUpdater();
  startAppKeys();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopAppKeys?.();
  brain?.dispose();
});
app.on('window-all-closed', () => app.quit());
