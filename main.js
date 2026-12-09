// Electron main process: one transparent, always-on-top window covering the
// screen. Only the parts the stickman is using accept mouse clicks; everything
// else passes through to the apps underneath. Also hosts the "brain" that
// turns what you're reading into a lesson script via Claude Code.
const { app, BrowserWindow, ipcMain, screen, Menu, Tray, nativeImage, globalShortcut, clipboard, dialog, systemPreferences, shell } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { Brain } = require('./brain');
const { Memory } = require('./brain/memory');
const { Growth } = require('./brain/growth');
const { Threads } = require('./brain/threads');
const { captureScreen, prepareShot } = require('./brain/screenshot');
const { Guidance } = require('./brain/guidance');
const { startEscKey } = require('./brain/esckey');
const { Voice, voiceFiles } = require('./brain/voice');
const { Hear, hearFiles, cleanHeard } = require('./brain/hear');
const { startTalkKey } = require('./brain/talkkey');
const { splitHitRects, shouldIgnore } = require('./brain/pass-through');
const providers = require('./brain/providers');
const { summarizeUsage } = require('./brain/usage');
const { setProvider } = require('./brain/ai');

// Linux: transparent windows need this; we run through XWayland (see package.json)
// because Wayland does not let apps keep a window above others.
app.commandLine.appendSwitch('enable-transparent-visuals');

const SHOT_MODE = process.argv.includes('--shot');
const SHOT_DIR = process.env.SHOT_DIR || path.join(__dirname, 'shots');
const IS_LINUX = process.platform === 'linux';
const IS_MAC = process.platform === 'darwin';

let win;
let brain;
let voice = null; // brain/voice.js: Kokoro text-to-speech on this computer (setting `voice`)
let hear = null; // brain/hear.js: Whisper speech-to-text on this computer (setting `talk`)
let stopTalkKey = null; // brain/talkkey.js: the hold-to-talk key, while `talk` is on
let talkKey = { state: 'off' }; // the key's status for Settings: { state, how, key } | { state:'error', message }
let memory = null; // brain/memory.js: what the user knows, per domain (see AGENTS.md 3.8r)
let growth = null; // brain/growth.js: lesson journal, learned moves, pace (grows with the user)
let threads = null; // brain/threads.js: this conversation so far (follow-ups know what "this" is)
let tempThreads = null; // the same in memory only, while a temporary conversation is on
const store = () => tempThreads || threads;
let lastShot = null; // screen mode: the last screenshot (full resolution, kept in main only)

// --- Settings (stored in the per-user app data folder) ------------------------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
// pictures: colour cartoon pictures (beta, off by default: the owner preferred line icons).
// Fun extras (session 10, all local, 0 tokens; renderer/friends.js, games.js):
// color = ours, friends 0 or 1 (a friend who visits and plays games with ours), climb = climbs windows (macOS only). Sounds, dancing to music, scenery and tricks were
// removed at the owner's request, and the mouse fight (`mouse`) too (old keys are dropped).
// size: the stickman's size (Settings → Size), outside lessons (lessons use the normal size).
// answer: the ask box's Whiteboard banner: 'quick' = off, the stickman explains on the screen only;
// 'board' = a whiteboard lesson. Owner 2026-12-02: the board comes only when it is on ('auto',
// where Claude picked, is gone; an old saved 'auto' becomes 'quick'). Tests may still use SHOT_ANSWER=auto.
let settings = { tier: 'fast', depth: 'simple', speed: 1, pictures: false, photos: true, idle: 'lively', size: 1,
  color: '#1f2328', friends: 0, climb: true, answer: 'quick', voice: false, voiceName: 'af_heart', board: null, historyLimit: 30, theme: 'auto', talk: false };
// voice: the stickman speaks its bubbles (Kokoro, local, 0 tokens; AGENTS.md §3.8ad).
// talk: hold Ctrl+Alt+V and ask out loud (Whisper, local; brain/hear.js, brain/talkkey.js). Off by default.
// macOS window climbing (setting `climb`): where the other apps' windows are, so the stickman
// can sit on top of one and ride along. A small JXA loop reads the window list (positions only:
// no titles, no Screen Recording permission) every 0.4 s and prints it when it changes. It is
// restarted every 5 minutes (CGWindowListCopyWindowInfo results are not freed from JXA).
// NOT TESTED ON A MAC YET (written on Linux, tested there with pretend windows: SHOT_WINDOWS).
const WIN_JXA = `
ObjC.import('CoreGraphics');
ObjC.import('Foundation');
function run(argv) {
  const self = Number(argv[0]);
  const out = $.NSFileHandle.fileHandleWithStandardOutput;
  let last = '';
  for (;;) {
    const list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0))) || [];
    const wins = [];
    for (const w of list) {
      const b = w.kCGWindowBounds;
      if (w.kCGWindowLayer !== 0 || w.kCGWindowOwnerPID === self || (w.kCGWindowAlpha === undefined ? 1 : w.kCGWindowAlpha) < 0.1) continue;
      if (!b || b.Width < 160 || b.Height < 80) continue;
      wins.push([w.kCGWindowNumber, Math.round(b.X), Math.round(b.Y), Math.round(b.Width), Math.round(b.Height)]);
      if (wins.length >= 24) break;
    }
    const s = JSON.stringify(wins);
    if (s !== last) { last = s; out.writeData($(s + '\\n').dataUsingEncoding($.NSUTF8StringEncoding)); }
    delay(0.4);
  }
}`;
let windowProc = null, windowTimer = null;
function startWindowWatch() {
  if (windowProc) return;
  const { spawn } = require('child_process');
  const p = spawn('osascript', ['-l', 'JavaScript', '-e', WIN_JXA, String(process.pid)], { stdio: ['ignore', 'pipe', 'ignore'] });
  windowProc = p;
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try {
        const wa = win?.getBounds();
        // Front to back, in the overlay window's own coordinates.
        const list = JSON.parse(line).map(([id, x, y, w, h]) => ({ id, x: x - (wa?.x || 0), y: y - (wa?.y || 0), w, h }));
        win?.webContents.send('windows', list);
      } catch { /* a partial or malformed line from the window watcher: skip it */ }
    }
  });
  p.on('exit', () => { if (windowProc === p) { windowProc = null; if (windowTimer) setTimeout(() => updateWindowWatch(), 3000); } });
  clearInterval(windowTimer);
  windowTimer = setInterval(() => { try { windowProc?.kill(); } catch { /* the watcher already exited */ } }, 5 * 60 * 1000); // restarts (see above)
}
function updateWindowWatch() {
  const want = IS_MAC && settings.climb && !SHOT_MODE;
  if (want) startWindowWatch();
  else if (windowProc || windowTimer) { // was watching: stop, and the stickman forgets the windows
    clearInterval(windowTimer); windowTimer = null;
    if (windowProc) { try { windowProc.kill(); } catch { /* the watcher already exited */ } windowProc = null; }
    win?.webContents.send('windows', []);
  }
}
const FUN_KEYS = ['color', 'friends', 'climb'];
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
  photos: (v) => typeof v === 'boolean', // real pictures from Wikimedia Commons in whiteboard lessons
  idle: (v) => ['lively', 'calm', 'still'].includes(v), // idle life (renderer/idle.js)
  color: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v),
  friends: (v) => v === 0 || v === 1,
  climb: (v) => typeof v === 'boolean',
  voice: (v) => typeof v === 'boolean',
  historyLimit: (v) => [30, 100, 300].includes(v), // how many conversations are kept (brain/threads.js LIMITS)
  voiceName: (v) => typeof v === 'string' && /^[ab][fm]_[a-z]+$/.test(v), // a Kokoro voice (renderer/voice.js VOICES)
  talk: (v) => typeof v === 'boolean',
};
// Voice on: start the worker (loads the model; downloads it the first time). Off: stop it.
function updateVoice() {
  const on = settings.voice || (SHOT_MODE && process.env.SHOT_VOICE);
  if (on) {
    voice ||= new Voice(app.getPath('userData'), (st) => {
      if (st.state !== 'loading' || st.progress % 10 === 0) console.log('[voice]', JSON.stringify(st));
      if (win && !win.isDestroyed()) win.webContents.send('voice-status', st);
    });
    voice.start();
  } else voice?.stop();
  win?.webContents.send('command', `voice:${on ? 'on' : 'off'}`);
}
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
function setSetting(key, value) {
  if (!SETTING_OK[key]?.(value)) return false;
  settings[key] = value;
  saveSettings();
  // The overlay applies the ones it draws with at once.
  if (key === 'speed') win?.webContents.send('command', `speed:${value}`);
  if (key === 'pictures') win?.webContents.send('command', `pictures:${value ? 'on' : 'off'}`);
  if (key === 'idle') win?.webContents.send('command', `idle:${value}`);
  if (key === 'size') win?.webContents.send('command', `size:${value}`);
  if (key === 'climb') updateWindowWatch();
  if (key === 'voice') updateVoice();
  if (key === 'talk') updateTalk();
  if (key === 'voiceName') win?.webContents.send('command', `voicename:${value}`);
  if (key === 'historyLimit') threads?.setLimit(value);
  if (key === 'tier') brain?.dropWarm(); // a pre-started process is for one model
  if (key === 'provider') { setProvider(value); brain?.dropWarm(); }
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
  if (!SETTING_OK.friends(settings.friends)) settings.friends = Number(settings.friends) > 0 ? 1 : 0; // was 0-2
  for (const k of ['duos', 'tricks', 'scenery', 'sounds', 'music', 'mouse']) delete settings[k]; // removed features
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
      autoplayPolicy: 'no-user-gesture-required', // the voice may speak before any click in this window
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
    query: { shot: SHOT_MODE ? '1' : '0', theme: settings.theme || 'auto', ...(process.env.STICKY_DEBUG ? { debug: '1' } : {}), speed: String(settings.speed), answer: settings.answer, voice: settings.voice || process.env.SHOT_VOICE ? '1' : '0', voicename: process.env.SHOT_VOICE_NAME || settings.voiceName || 'af_heart', talk: settings.talk && !SHOT_MODE ? '1' : '0', ...(process.env.SHOT_TALK ? { talktest: process.env.SHOT_TALK } : {}), size: String(process.env.SHOT_SIZE || settings.size || 1), pictures: settings.pictures || process.env.SHOT_PICTURES ? '1' : '0', idle: SHOT_MODE ? (process.env.SHOT_IDLE_MODE || 'still') : (settings.idle || 'lively'), ...(process.env.SHOT_IDLE ? { idleshow: '1' } : {}), fun: JSON.stringify(Object.fromEntries(FUN_KEYS.map((k) => [k, process.env.SHOT_FUN && k in JSON.parse(process.env.SHOT_FUN) ? JSON.parse(process.env.SHOT_FUN)[k] : settings[k]]))), ...(process.env.SHOT_MOVES ? { moves: process.env.SHOT_MOVES } : {}), ...(process.env.SHOT_WINDOWS ? { windows: process.env.SHOT_WINDOWS } : {}), ...(process.env.SHOT_GAMES ? { games: process.env.SHOT_GAMES } : {}), ...(process.env.SHOT_HOUR ? { hour: process.env.SHOT_HOUR } : {}), ...(process.env.SHOT_SETTINGS ? { settings: process.env.SHOT_SETTINGS } : {}), ...(process.env.SHOT_LESSONS ? { lessons: process.env.SHOT_LESSONS } : {}), ...(process.env.SHOT_BOARD_MOVE ? { boardmove: '1' } : {}), ...(process.env.SHOT_CONTROL ? { control: process.env.SHOT_CONTROL } : {}), ...(process.env.SHOT_KIT_BREAK ? { kitbreak: process.env.SHOT_KIT_BREAK } : {}), recipes: readRecipes(), ...(process.env.SHOT_EXPLAIN ? { explain: '1' } : {}), ...(process.env.SHOT_DEMO ? { demo: process.env.SHOT_DEMO } : {}), ...(process.env.SHOT_DRAG ? { drag: process.env.SHOT_DRAG } : {}), ...(process.env.SHOT_EYES ? { eyes: '1' } : {}), ...(process.env.SHOT_ASK ? { ask: process.env.SHOT_ASK } : {}), ...(process.env.SHOT_SCREEN != null ? { screenask: process.env.SHOT_SCREEN } : {}), ...(process.env.SHOT_CIRCLE ? { circle: process.env.SHOT_CIRCLE } : {}), ...(process.env.SHOT_GLIDE ? { glide: process.env.SHOT_GLIDE } : {}), ...(process.env.SHOT_GUIDE ? { guide: '1' } : {}), guidesupport: require('./brain/windowcast').WindowCast.supported() ? '1' : '0', ...(process.env.SHOT_SEQ ? { seq: process.env.SHOT_SEQ } : {}), ...(process.env.SHOT_SCRIPT ? { script: fs.readFileSync(process.env.SHOT_SCRIPT, 'utf8') } : {}), ...(process.env.SHOT_PART ? { part: process.env.SHOT_PART } : {}) },
  });
  win.once('ready-to-show', () => win.showInactive());
  if (SHOT_MODE && process.env.SHOT_MUTE) win.webContents.setAudioMuted(true); // test runs with the voice on, unheard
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
    if (ev.type === 'start') commitLessonDone('overlay');
    if (ev.type === 'end' && !ev.cached && brain?.lastAudience) pendingDone.overlay = { ...brain.lastAudience };
  }, { memory, growth, threads });
  updateVoice();
  updateTalk();

  // First launch: wave, then ask who the user is (never in frame captures unless SHOT_ONBOARD=1).
  win.webContents.once('did-finish-load', () => {
    if (!wantOnboarding()) return;
    setTimeout(() => {
      if (!wantOnboarding()) return;
      if (win && !win.isDestroyed()) win.webContents.send('command', 'wave');
      openProfile('onboarding');
    }, 1200);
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
  lastInput = input;
  // Circle it (also Go deeper on it): where the image Claude sees sits on the overlay, so its
  // px:x,y can be drawn back on the real screen. Sent just before the brain's 'start'.
  if (input?.screenMap) win?.webContents.send('brain', { type: 'screenmap', map: input.screenMap });
  // voice: Claude also writes what the stickman SAYS aloud (speak=), only when it will be heard.
  // photos: real pictures from Wikimedia Commons may be fetched (brain/photo.js; on unless turned off).
  brain.explain({ ...input, answer: settings.answer, voice: !!settings.voice, photos: settings.photos !== false, ...(deeper ? { deeper: true } : {}) }, { tier: settings.tier, depth: depth || settings.depth });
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
  askBrain.explain({ question, answer: req.answer === 'board' ? 'board' : 'quick', usePrevious: req.usePrevious === true }, { tier: settings.tier, depth: 'simple' });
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
  partBrain.explain({ question, answer: 'quick', voice: !!settings.voice }, { tier: settings.tier, depth: 'simple' });
});
// How a Claude lesson ended on stage (renderer: runner.lastOutcome). Growth learns from it:
// watched to the end → the moves Claude made in it are kept; stopped early → noted (and the
// lesson doesn't count as "understood" for memory).
ipcMain.on('lesson-outcome', (e, o) => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents || !o || typeof o !== 'object') return;
  brain?.kitOutcome(o); // a kit lesson watched to the end joins the kit library (D-032)
  if (!growth || !brain?.lessonId || o.id !== brain.lessonReq) return;
  const steps = Math.max(0, Number(o.steps) || 0), got = Math.max(0, Number(o.got) || 0);
  // Stopped while Claude was still writing: the full length isn't known, assume a usual lesson.
  const played = !o.stopped ? 1 : steps / Math.max(1, o.ended ? got : Math.max(got, 30));
  const changes = growth.finish(brain.lessonId, { stopped: !!o.stopped, played });
  brain.lessonId = null;
  if (o.stopped && played < 0.6) pendingDone.overlay = null;
  console.log('[growth]', JSON.stringify({ stopped: !!o.stopped, played: Math.round(played * 100) / 100, changes: changes.map((c) => c.text) }));
  pushMemoryChanges(changes, 'overlay');
  // Watched to the end: its script waits in a batch; every 3 watched lessons, ONE small Haiku
  // call learns one reusable move from them (was one call per lesson: about doubled the cost).
  const lesson = growth.lastFinished;
  const script = brain.lessonLines;
  brain.lessonLines = null;
  if (lesson?.watched && script && !script.cached) growth.queueForMove({ lines: script.lines, q: lesson.q, domain: lesson.domain });
  if (growth.batchReady() && !brain.current) {
    const batch = growth.takeBatch();
    brain.learnMove(batch, growth.takenNames()).then((reply) => {
      const learned = growth.learnFromBatch(reply, batch);
      console.log('[growth] move from', batch.length, 'lessons:', reply ? reply.split('\n').find((l) => /^recipe/.test(l)) : 'none', learned.length ? '(kept)' : '');
      pushMemoryChanges(learned, 'overlay');
    }).catch((err) => console.warn('[growth] learnMove failed:', err?.message || err));
  }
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
ipcMain.on('prewarm', (_e, kind) => { if (!SHOT_MODE || process.env.SHOT_ASK) brain?.prewarm(settings.tier, kind === 'screen' ? 'screen' : '', { answer: settings.answer, photos: settings.photos !== false, voice: !!settings.voice }); });
// Settings panel.
ipcMain.handle('get-settings', async () => ({
  providers: await Promise.all(providers.ids().map((id) => providers.status(id).then((st) => ({ ...st, install: providers.describeInstall(id) })))),
  settings,
  usage: usageSummary(),
  mod: IS_MAC ? 'mac' : 'ctrl',
  canClearCache: true,
  profileEnabled: memory ? memory.enabled : null,
  historyStored: threads ? threads.stored() : null,
  voiceStatus: voice?.status || { state: 'off' },
  voiceFiles: voiceFiles(app.getPath('userData')),
  talkStatus: { hear: hear?.status || { state: 'off' }, key: talkKey },
  hearFiles: hearFiles(app.getPath('userData')),
}));
// The stickman's voice: the overlay asks for each sentence's audio as soon as the line arrives.
ipcMain.handle('voice:say', (e, text, who, speed) => (fromOverlay(e) && voice ? voice.say(String(text || ''), String(who || ''), Number(speed) || 1) : null));
ipcMain.on('voice:cancel', (e) => { if (fromOverlay(e)) voice?.cancel(); });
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
  if (ok && left && !tempThreads) { try { brain?.purgeThread(left); growth?.forgetQuestions(left.keys); } catch (err) { console.warn('[threads] could not purge a deleted conversation:', err?.message || err); } }
  return ok;
});
ipcMain.handle('threads:select', (e, id) => (fromOverlay(e) && /^[0-9a-f]{12}$/.test(String(id)) ? store()?.select(String(id)) || null : null));
ipcMain.handle('threads:find', (e, q) => (fromOverlay(e) ? store()?.find(String(q || '').slice(0, 100)) || [] : []));
ipcMain.handle('threads:rename', (e, id, title) => (fromOverlay(e) && /^[0-9a-f]{12}$/.test(String(id)) ? store()?.rename(String(id), String(title || '')) || null : null));
// Temporary conversation (Ask box → "Don't save"): a thread store in memory only, no profile, no
// lesson journal, no saved lessons. Off again, or quitting, forgets it.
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
    filters: [{ name: 'Documents & code', extensions: ['pdf', 'txt', 'md', 'html', 'htm', 'py', 'js', 'ts', 'java', 'c', 'cpp', 'go', 'rs', 'rb', 'cs', 'kt', 'swift', 'json'] }, { name: 'All files', extensions: ['*'] }],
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
  if (fromOverlay(e) && ['tooSimple', 'tooHard'].includes(kind)) lessonFeedback(kind, brain?.lastAudience, 'overlay');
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
    { label: 'Ask a question…', accelerator: 'CommandOrControl+Alt+Space', click: send('ask') },
    { label: explainLabel(), click: explainPicked },
    { label: 'Open a file…', click: pickFile },
    { label: 'Read a PDF together…', click: pickPdfForReader },
    { label: 'Circle part of the screen…', accelerator: 'CommandOrControl+Alt+C', click: send('circle') },
    ...(lessonState.playing ? [{ label: 'Stop lesson', click: send('stop') }] :
      lessonState.replay ? [{ label: 'Replay last lesson', click: send('replay') }] : []),
    // A quick answer has no lesson bar, so its "Go deeper" (a whiteboard lesson) is here too.
    ...(!lessonState.playing && lessonState.replay && lastInput ? [{ label: 'Go deeper on the whiteboard', click: () => explain(lastInput, { depth: 'deep', deeper: true }) }] : []),
    { label: 'My lessons…', click: send('lessons') },
    ...(settings.friends ? [{ label: 'Play with my friend', submenu: [
      ['Football', 'football'], ['Badminton', 'badminton'], ['Sword fight', 'swords'], ['Energy battle', 'energy'],
      ['Boxing', 'boxing'], ['Archery duel', 'archery'], ['Staff fight', 'staff'], ['Catch', 'catch'], ['Surprise me', 'any'],
    ].map(([label, k]) => ({ label, enabled: !lessonState.playing, click: send(`game:${k}`) })) }] : []),
    { label: 'Try a demo', submenu: [
      { label: 'How DNS works', click: send('demo:dns') },
      { label: 'Recursion (factorial)', click: send('demo:recursion') },
      { label: 'Bird hunter (story)', click: send('demo:hunter') },
      { label: 'Witness positions (legal)', click: send('demo:case') },
    ] },
    { type: 'separator' },
    { label: 'Learning profile…', click: () => openProfile('panel') },
    { label: 'Settings…', click: send('settings') },
    { type: 'separator' },
    { label: 'Quit Sticky', click: () => app.quit() },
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

// --- Reader stage: read a PDF with the stickman in its own window (reader/) ----------
// A normal focusable window (not the click-through overlay). The reader renders the
// PDF itself with pdf.js and extracts the page text, so this side only reads the file,
// relays the brain's script lines and hides the overlay stickman while the reader is up
// (the overlay is always-on-top and would sit over the PDF).
// Chat: doubts asked while a lesson plays go through a SECOND Brain (readerChatBrain), so a
// doubt never cancels the main lesson's stream (Brain.explain cancels only its own request).
// Dev: SHOT_READER=<pdf> [SHOT_READER_SCRIPT=<lines file> | SHOT_READER_EXPLAIN=1|<question>] npm run shot → opens only the
// reader, plays the script with no Claude call and saves reader-NNN.png frames.
// Chat dev hooks (same path): SHOT_READER_CHAT=<lines file> plays a canned detour reply (no Claude call),
// SHOT_READER_ASK_Q=<label> is the question shown for it, SHOT_READER_ASK=<question> sends a REAL ask.
let readerWin = null;
let readerBrain = null;
let readerChatBrain = null;
let readerLastRan = 'main'; // which reader brain ran last: 'main' | 'chat' (for the Too simple/hard buttons)
let readerInit = null; // { name, bytes, shot, script, explain, chatScript, ask, askQuestion } handed to the page by 'reader:init'
const READER_SHOT = !!process.env.SHOT_READER;
const READER_MAX_BYTES = 300 * 1024 * 1024;

function readerPdfPath(file) {
  try {
    const p = path.resolve(String(file || ''));
    if (!/\.pdf$/i.test(p)) return null;
    const st = fs.statSync(p);
    return st.isFile() && st.size > 0 && st.size <= READER_MAX_BYTES ? p : null;
  } catch { return null; }
}

async function pickPdfForReader() {
  const opts = { title: 'Pick a PDF to read with me', properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }] };
  const parent = readerWin && !readerWin.isDestroyed() ? readerWin : (win && !win.isDestroyed() && win.isVisible() ? win : null);
  const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts);
  if (!r.canceled && r.filePaths[0]) openReader(r.filePaths[0]);
}

function openReader(file, { script = '', explain = null, chatScript = '', ask = null, askQuestion = '' } = {}) {
  const p = readerPdfPath(file);
  if (!p) { console.warn('[reader] not a readable .pdf:', file); return false; }
  readerInit = { name: path.basename(p), bytes: fs.readFileSync(p), shot: READER_SHOT, script, explain, chatScript, ask, askQuestion };
  if (readerWin && !readerWin.isDestroyed()) { // already open: just swap the document
    readerBrain?.cancel();
    readerChatBrain?.cancel();
    readerWin.webContents.reload();
    readerWin.focus();
    return true;
  }
  if (win && !win.isDestroyed() && win.isVisible()) toggleStickman(); // stops any lesson, hides the overlay
  const { workArea } = screen.getPrimaryDisplay();
  readerWin = new BrowserWindow({
    x: workArea.x, y: workArea.y, width: workArea.width, height: workArea.height,
    title: 'Stickman reader', backgroundColor: '#e9e4d8', show: false,
    webPreferences: { preload: path.join(__dirname, 'reader', 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  readerWin.webContents.on('console-message', (e) => console.log(`[reader:${e.level}] ${e.message} (${path.basename(e.sourceId || '')}:${e.lineNumber})`));
  readerWin.once('ready-to-show', () => {
    readerWin.show();
    if (IS_MAC) app.focus({ steal: true });
    readerWin.focus();
    if (wantOnboarding()) openProfile('onboarding'); // first launch: ask who the user is, on top of the reader
  });
  readerWin.on('closed', () => {
    commitLessonDone('reader');
    readerWin = null;
    readerBrain?.cancel();
    readerChatBrain?.cancel();
    if (win && !win.isDestroyed() && !win.isVisible()) { if (IS_MAC) showStickman(); else win.showInactive(); }
  });
  readerWin.loadFile(path.join(__dirname, 'reader', 'index.html'));
  readerBrain ||= new Brain(app.getPath('userData'), (ev) => {
    if (readerWin && !readerWin.isDestroyed()) readerWin.webContents.send('reader:brain', ev);
    if (ev.type === 'start') { commitLessonDone('reader'); readerLastRan = 'main'; }
    if (ev.type === 'memory') pushProfile();
    // The stream ends long before the stickman finishes playing it, so a doubt can still come
    // after 'end'. The lesson counts as understood only when the next one starts or the reader
    // closes with no doubt or correction in between.
    if (ev.type === 'end' && !ev.cached && readerBrain?.lastAudience) pendingDone.reader = { ...readerBrain.lastAudience };
  }, { memory });
  readerChatBrain ||= new Brain(app.getPath('userData'), (ev) => {
    if (readerWin && !readerWin.isDestroyed()) readerWin.webContents.send('reader:chat', ev);
    if (ev.type === 'start') readerLastRan = 'chat';
    if (ev.type === 'memory') pushProfile();
  }, { memory });
  return true;
}

const fromReader = (e) => !!readerWin && !readerWin.isDestroyed() && e.sender === readerWin.webContents;
ipcMain.handle('reader:init', (e) => (fromReader(e) ? readerInit : null));
ipcMain.on('reader:explain', (e, req) => {
  if (!fromReader(e) || !readerBrain || !req) return;
  const reader = {
    file: String(req.file || '').slice(0, 200),
    page: Math.max(1, Number(req.page) || 1),
    pageText: String(req.pageText || '').slice(0, 60000),
    question: String(req.question || '').slice(0, 500),
  };
  readerBrain.explain({ reader, depth: req.depth === 'deep' ? 'deep' : 'simple' }, { tier: settings.tier });
});
// A doubt while reading: sanitise every field (the renderer is not trusted), then answer
// on the chat brain. Shape: see the reader chat contract in AGENTS.md section 3.8q.
const clipStr = (v, n) => String(v ?? '').slice(0, n);
ipcMain.on('reader:ask', (e, req) => {
  if (!fromReader(e) || !readerChatBrain || !req) return;
  const question = clipStr(req.question, 500).trim();
  if (!question) return;
  const t = req.topic;
  const topic = t && typeof t === 'object' ? {
    page: Math.max(1, Number(t.page) || 1),
    titles: (Array.isArray(t.titles) ? t.titles : []).slice(-12).map((x) => clipStr(x, 80)),
    current: clipStr(t.current, 80),
    said: (Array.isArray(t.said) ? t.said : []).slice(-3).map((x) => clipStr(x, 120)),
    done: !!t.done,
  } : null;
  const history = (Array.isArray(req.history) ? req.history : []).slice(-8)
    .map((h) => ({ role: h?.role === 'me' ? 'me' : 'user', text: clipStr(h?.text, 300) }))
    .filter((h) => h.text);
  // Same key Brain uses for reader lessons (sha256 of the clipped path, 16 hex), so a doc's
  // domain learned in the lesson is found again for its doubts.
  const file = clipStr(req.file, 200);
  const chat = {
    docKey: file ? crypto.createHash('sha256').update(file).digest('hex').slice(0, 16) : undefined,
    page: Math.max(1, Number(req.page) || 1),
    pageText: clipStr(req.pageText, 60000),
    question,
    depth: req.depth === 'deep' ? 'deep' : 'simple',
    topic,
    history,
  };
  // A doubt is a mild "this was hard" signal for the topic being taught.
  pendingDone.reader = null;
  readerLastRan = 'chat';
  const aud = readerBrain?.lastAudience || readerChatBrain.lastAudience;
  if (memory && aud) pushMemoryChanges(memory.signal('doubt', { domain: aud.domain, topic: aud.topics?.[0] }), 'reader');
  readerChatBrain.explain({ chat, depth: chat.depth }, { tier: settings.tier });
});
// "Too simple" / "Too hard" buttons in the reader: apply to whichever brain taught last.
ipcMain.on('reader:feedback', (e, kind) => {
  if (!fromReader(e) || (kind !== 'tooSimple' && kind !== 'tooHard')) return;
  const aud = (readerLastRan === 'chat' ? readerChatBrain?.lastAudience : readerBrain?.lastAudience) || readerBrain?.lastAudience || readerChatBrain?.lastAudience;
  lessonFeedback(kind, aud, 'reader');
});
ipcMain.on('reader:askCancel', (e) => { if (fromReader(e)) readerChatBrain?.cancel(); });
ipcMain.on('reader:cancel', (e) => { if (fromReader(e)) readerBrain?.cancel(); });
ipcMain.on('reader:close', (e) => { if (fromReader(e)) readerWin.close(); });
app.on('will-quit', () => { providers.stopAll(); voice?.stop(); hear?.stop(); stopTalkKey?.(); readerBrain?.dispose(); readerChatBrain?.dispose(); }); // stop Claude, remove their temp dirs

// --- User memory plumbing (brain/memory.js, AGENTS.md 3.8r) --------------------------------
// Frame captures never touch the real memory: SHOT_MEMORY=<path> or a fresh temp file.
function initMemory() {
  let file = path.join(app.getPath('userData'), 'memory.json');
  if (SHOT_MODE || READER_SHOT) {
    file = process.env.SHOT_MEMORY || path.join(os.tmpdir(), `sticky-shot-memory-${process.pid}.json`);
    if (!process.env.SHOT_MEMORY) { try { fs.rmSync(file, { force: true }); } catch { /* a leftover test file: nothing to clean */ } }
  }
  try { memory = new Memory(file); } catch (err) { console.warn('[memory] disabled:', err?.message || err); memory = null; }
  // Growth: same rule, captures never touch the real file (SHOT_GROWTH=<path> to keep one).
  let gfile = path.join(app.getPath('userData'), 'growth.json');
  if (SHOT_MODE || READER_SHOT) {
    gfile = process.env.SHOT_GROWTH || path.join(os.tmpdir(), `sticky-shot-growth-${process.pid}.json`);
    if (!process.env.SHOT_GROWTH) { try { fs.rmSync(gfile, { force: true }); } catch { /* a leftover test file: nothing to clean */ } }
  }
  try { growth = new Growth(gfile); growth.tidy(); } catch (err) { console.warn('[growth] disabled:', err?.message || err); growth = null; }
  // Threads: same rule (SHOT_THREADS=<path.sqlite> to keep one across test runs).
  let tfile = path.join(app.getPath('userData'), 'history', 'history.sqlite');
  let legacy = path.join(app.getPath('userData'), 'threads.json'); // earlier versions: imported once
  if (SHOT_MODE || READER_SHOT) {
    tfile = process.env.SHOT_THREADS || path.join(os.tmpdir(), `sticky-shot-history-${process.pid}.sqlite`);
    legacy = null;
    if (!process.env.SHOT_THREADS) { try { fs.rmSync(tfile, { force: true }); } catch { /* a leftover test file: nothing to clean */ } }
  }
  try { threads = new Threads(tfile, { legacy, limit: settings.historyLimit }); } catch (err) { console.warn('[threads] disabled:', err?.message || err); threads = null; }
}

// First-launch onboarding: not in frame captures unless SHOT_ONBOARD=1.
const wantOnboarding = () => !!memory && !memory.onboarded && (!(SHOT_MODE || READER_SHOT) || process.env.SHOT_ONBOARD === '1');

// Memory changes ({id,text,at}) become "Memory updated" chips in the window that caused them.
function pushMemoryChanges(changes, target) {
  const w = target === 'reader' ? readerWin : win;
  const ch = target === 'reader' ? 'reader:chat' : 'brain';
  if (w && !w.isDestroyed()) for (const change of changes || []) w.webContents.send(ch, { type: 'memory', change });
  pushProfile();
}
// lessonDone waiting to be counted, per window ('overlay' | 'reader'); see the brain emit callbacks.
const pendingDone = { overlay: null, reader: null };
function commitLessonDone(target) {
  const aud = pendingDone[target];
  pendingDone[target] = null;
  if (memory && aud) pushMemoryChanges(memory.signal('lessonDone', aud), target);
}
// Keeps an open profile panel in step with the memory.
function pushProfile() {
  if (memory && profileWin && !profileWin.isDestroyed()) profileWin.webContents.send('profile:update', memory.snapshot());
}
// Too simple / Too hard: the user corrects the level for the last lesson's domain and topic.
function lessonFeedback(kind, aud, target) {
  pendingDone[target] = null; // the user's correction replaces the implicit "understood"
  if (!memory || !aud) return;
  pushMemoryChanges(memory.signal(kind, { domain: aud.domain, topic: aud.topics?.[0] }), target);
}

// Undo a "Memory updated" chip. Sender is the overlay or the reader; answer on its own channel.
ipcMain.on('memory:undo', (e, id) => {
  const fromOverlay = !!win && !win.isDestroyed() && e.sender === win.webContents;
  if (!(fromOverlay || fromReader(e)) || typeof id !== 'string' || !id || id.length > 64) return;
  // g-… = a growth chip (learned move, pace, deeper), else a memory chip.
  if (id.startsWith('g-') ? !growth?.undo(id) : !memory?.undo(id)) return;
  (fromOverlay ? win : readerWin).webContents.send(fromOverlay ? 'brain' : 'reader:chat', { type: 'memoryUndone', id });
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
  const parent = readerWin && !readerWin.isDestroyed() ? readerWin : undefined;
  profileWin = new BrowserWindow({
    width: 520, height: 640, minWidth: 520, minHeight: 640,
    title: 'Learning profile', backgroundColor: '#f6f1e6', show: false,
    ...(parent ? { parent } : {}),
    webPreferences: { preload: path.join(__dirname, 'profile', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  profileWin.once('ready-to-show', () => {
    // The overlay sits at screen-saver level: without a reader to sit on, join it there so the card is not covered.
    if (!parent) { profileWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); profileWin.setAlwaysOnTop(true, 'screen-saver'); }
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
  const target = readerWin && !readerWin.isDestroyed() ? 'reader' : 'overlay';
  const changes = memory.onboard({ picks, about: clipStr(data.about, 200) });
  setImmediate(closeProfile);
  pushMemoryChanges(changes, target);
  if (win && !win.isDestroyed()) win.webContents.send('command', 'aha');
  return { ok: true };
});
ipcMain.handle('profile:skip', (e) => {
  if (!fromProfile(e) || !memory) return null;
  memory.skipOnboarding();
  setImmediate(closeProfile);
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

function startReaderShots() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  let n = 0;
  const timer = setInterval(async () => {
    if (!readerWin || readerWin.isDestroyed()) return;
    const img = await readerWin.webContents.capturePage();
    fs.writeFileSync(path.join(SHOT_DIR, `reader-${String(n++).padStart(3, '0')}.png`), img.toPNG());
  }, Number(process.env.SHOT_EVERY || 1500));
  setTimeout(() => { clearInterval(timer); app.quit(); }, Number(process.env.SHOT_TOTAL || 30000));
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
  initMemory(); // before any Brain is built (createWindow / openReader)
  setTimeout(updateWindowWatch, 2500); // climbs windows (macOS), if that setting is on
  if (!SHOT_MODE) {
    // Baseline: text already there at start is "old" and is never attached by itself.
    pollOnce(true).then(() => { seen.copied = known.copied.text; seen.selected = known.selected.text; });
    setInterval(pollOnce, 700);
  }
  // Small delay: transparency on Linux sometimes fails if the window is
  // created before the compositor connection is fully set up.
  if (READER_SHOT) {
    // Dev only: just the reader (no overlay), see "Reader stage" above.
    const script = process.env.SHOT_READER_SCRIPT ? fs.readFileSync(process.env.SHOT_READER_SCRIPT, 'utf8') : '';
    const ex = process.env.SHOT_READER_EXPLAIN; // dev: click "Explain this page" ~1.5 s after open (value = the question unless "1")
    const chatScript = process.env.SHOT_READER_CHAT ? fs.readFileSync(process.env.SHOT_READER_CHAT, 'utf8') : ''; // dev: canned detour reply
    const ask = process.env.SHOT_READER_ASK || null; // dev: a REAL chat ask
    const askQuestion = process.env.SHOT_READER_ASK_Q || ''; // dev: label for the canned chatScript
    if (openReader(process.env.SHOT_READER, { script, explain: ex ? (ex === '1' ? '' : ex) : null, chatScript, ask, askQuestion })) startReaderShots(); else app.quit();
  } else setTimeout(createWindow, IS_LINUX ? 300 : 0);
  if (IS_MAC && !SHOT_MODE) createTray();
  globalShortcut.register('CommandOrControl+Alt+Q', () => app.quit());
  // Explain the current selection without clicking the stickman.
  globalShortcut.register('CommandOrControl+Alt+E', explainPicked);
  // Open the ask box from anywhere.
  globalShortcut.register('CommandOrControl+Alt+Space', () => { showStickman(); win?.webContents.send('command', 'ask'); });
  // Circle a part of the screen and ask about it, from anywhere.
  globalShortcut.register('CommandOrControl+Alt+C', () => { showStickman(); win?.webContents.send('command', 'circle'); });
});

app.on('will-quit', () => { clearInterval(windowTimer); windowTimer = null; try { windowProc?.kill(); } catch { /* the watcher already exited */ } });
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  brain?.dispose();
});
app.on('window-all-closed', () => app.quit());
