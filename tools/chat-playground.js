// Try the chat UI by hand: the real renderer and the real thread store, with canned answers.
// No AI calls, no screen capture, no user data (threads go to a temporary folder).
// Run: env -u ELECTRON_RUN_AS_NODE npx electron tools/chat-playground.js
const { app, BrowserWindow, Menu, ipcMain, clipboard } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Threads, summarizeScript } = require('../brain/threads');
const root = path.resolve(__dirname, '..');

let now = 0; // moved forward by "Pretend 31 minutes passed"
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-playground-'));
const openThreads = (name) => new Threads(path.join(dir, name), { now: () => Date.now() + now });
let threads = openThreads('history.sqlite');
let resets = 0;
let open = null, partOpen = null; // end the turn still being answered, as the real brain does
let settings = { speed: 1, tier: 'fast', depth: 'simple', answer: 'quick', pictures: false };
let win, id = 0, failNext = false, cropThread = null, timers = [], partTimers = [], asked = 0;

const say = (text, ms = 4200) => `say who=me text="${text}" ms=${ms}`;
const clean = (s) => String(s || '').replace(/["\r\n]+/g, ' ').trim().slice(0, 60);
function answer(q, board) {
  asked++;
  const memo = `memo text="Sample answer ${asked}: how DNS finds a website"`;
  if (board) return [memo, 'title text="1. Find the address"', 'icon id=browser kind=laptop label="Your browser" at=220,310', say(`You asked: ${q}`), 'icon id=dns kind=book label="DNS" at=520,310', 'arrow from=browser to=dns label="asks"', say('The browser asks DNS where the site lives.'), 'title text="2. Connect"', 'icon id=server kind=server label="Server" at=820,310', 'arrow from=dns to=server label="address"', say('DNS answers with a number address.'), 'point who=me at=server', say('Then the browser talks to that server.'), say('Type a question while I am talking.', 5000)];
  return [memo, say(`You asked: ${q}`), 'note id=n title="DNS in short" items="Name goes in; Number comes out; Browser connects"', say('A name goes in and a number comes out.'), say('The browser then connects to that number.'), say('Type a question while I am talking.', 5000)];
}

const send = (channel, ev) => { if (win && !win.isDestroyed()) win.webContents.send(channel, ev); };
function stream(channel, list, reqId, lines, done) {
  const at = (ms, fn) => list.push(setTimeout(fn, ms));
  lines = lines.filter((l) => !l.startsWith('memo ')); // the real brain keeps memo lines to itself
  lines.forEach((line, i) => at(1600 + i * 120, () => send(channel, { type: 'line', id: reqId, line })));
  at(1600 + lines.length * 120 + 100, () => { send(channel, { type: 'end', id: reqId }); done(); });
}
// Like the real brain: the question is saved when asked, its ending once.
function ask(channel, reqId, q, kind, lines) {
  const thread = threads.prepare().id;
  const turn = threads.begin(thread, { q, kind });
  const tell = () => { const t = threads.info(); send(channel, { type: 'thread', id: reqId, thread: t && { ...t, crop: cropThread === t.id } }); };
  tell();
  return { thread, end(status = 'answered') { if (threads.finish(turn, { status, script: lines, ...summarizeScript(status === 'answered' ? lines : []) })) tell(); } };
}
function cancel() { timers.forEach(clearTimeout); timers = []; open?.end('stopped'); open = null; }
function cancelPart() { partTimers.forEach(clearTimeout); partTimers = []; partOpen?.end('stopped'); partOpen = null; }
function explain(input) {
  cancel();
  const reqId = ++id, board = settings.answer === 'board';
  const q = clean(input.question) || (input.screen ? 'explain the circled part' : 'explain this');
  console.log('[playground] explain', JSON.stringify(input));
  send('brain', { type: 'start', id: reqId, answer: board ? 'board' : 'quick' });
  const lines = answer(q + (input.usePrevious ? ' (with the earlier circle)' : ''), board);
  const turn = open = ask('brain', reqId, q, input.screen ? 'screen' : 'question', lines);
  if (input.screen) cropThread = turn.thread;
  if (failNext) {
    failNext = false;
    timers.push(setTimeout(() => { turn.end('failed'); send('brain', { type: 'error', id: reqId, message: 'Sample failure. Press Retry.' }); }, 1500));
    return;
  }
  stream('brain', timers, reqId, lines, () => turn.end());
}
function explainAsk(req) {
  cancelPart();
  const reqId = ++id, q = clean(req.question);
  console.log('[playground] detour', JSON.stringify(req));
  const lines = [`memo text="Side question: ${q}"`, ...(req.answer === 'board' ? ['title text="Your question"'] : []), say(`Good question: ${q}`), say('Here is the short answer. Now back to where we were.')];
  const turn = partOpen = ask('brain-part', reqId, q, 'question', lines);
  stream('brain-part', partTimers, reqId, lines, () => turn.end());
}

// Search, rename and a temporary chat (an in-memory store, as in main.js).
let realThreads = null;
ipcMain.handle('threads:find', (_e, q) => threads.find(q));
ipcMain.handle('threads:rename', (_e, tid, title) => threads.rename(tid, title));
ipcMain.handle('threads:temporary', (_e, on) => {
  cancel(); cancelPart(); cropThread = null;
  if (on && !realThreads) { realThreads = threads; threads = new Threads(':memory:', { now: () => Date.now() + now }); }
  else if (!on && realThreads) { threads.close(); threads = realThreads; realThreads = null; }
  return !!realThreads;
});
const info = () => { const t = threads.info(); return t && { ...t, crop: cropThread === t.id, temp: !!realThreads }; };
ipcMain.handle('threads:info', info);
ipcMain.handle('threads:list', () => threads.list());
ipcMain.handle('threads:turns', () => threads.turns());
ipcMain.handle('threads:new', () => { threads.startNew(); return null; });
ipcMain.handle('threads:select', (_e, t) => threads.select(t));
ipcMain.handle('threads:remove', (_e, t) => { if (cropThread === t) cropThread = null; return threads.remove(t); });
ipcMain.handle('get-settings', () => ({ settings, mod: 'mac', usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: {} } }));
ipcMain.handle('set-setting', (_e, key, value) => { settings[key] = value; return settings; });
ipcMain.handle('peek-selection', () => ({ text: '' }));
ipcMain.handle('attach-file', () => ({ name: 'sample.pdf', path: '/sample/sample.pdf' }));
ipcMain.handle('screen:capture', () => ({ ok: true }));
ipcMain.on('explain', (_e, input) => explain(input || {}));
ipcMain.on('cancel', cancel);
ipcMain.on('explain-ask', (_e, req) => explainAsk(req || {}));
ipcMain.on('explain-part', (_e, req) => explainAsk({ question: `explain ${req?.label || 'that part'}`, answer: 'board' }));
ipcMain.on('cancel-part', cancelPart);
ipcMain.on('copy-text', (_e, text) => clipboard.writeText(String(text)));

const PAGE = `(() => { const a = document.createElement('article'); a.style.cssText = 'position:fixed;left:60px;top:50px;width:430px;padding:24px 28px;background:#fff;border-radius:12px;color:#243047;font:16px/1.6 system-ui;z-index:-1'; a.innerHTML = '<small>CHAT PLAYGROUND: canned answers, no AI</small><h2>Finding a website</h2><p>DNS translates a domain name into an IP address.</p><ol><li>Tap the stickman, ask anything.</li><li>While it talks, type in the bar at the bottom.</li><li>Open History.</li><li>Try the Playground menu for errors, a 31 minute break, and Circle.</li></ol>'; document.body.prepend(a); })()`;

async function load() {
  await win.loadFile(path.join(root, 'renderer/index.html'), { query: { debug: '1', idle: 'still', voice: '0', answer: settings.answer } });
  await win.webContents.executeJavaScript(PAGE);
}
const command = (cmd) => () => send('command', cmd);
app.whenReady().then(async () => {
  win = new BrowserWindow({ width: 1200, height: 820, useContentSize: true, title: 'Sticky chat playground', backgroundColor: '#e9edf2', webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' }, { role: 'editMenu' },
    { label: 'Playground', submenu: [
      { label: 'Ask a question', accelerator: 'CommandOrControl+K', click: command('ask') },
      { label: 'Circle part of the screen', accelerator: 'CommandOrControl+Shift+C', click: command('circle') },
      { label: 'Make the next answer fail', click: () => { failNext = true; } },
      { label: 'Pretend 31 minutes passed', click: () => { now += 31 * 60 * 1000; } },
      { label: 'Start over', accelerator: 'CommandOrControl+R', click: () => { cancel(); cancelPart(); threads.close(); threads = openThreads(`history-${++resets}.sqlite`); cropThread = null; load(); } },
      { role: 'toggleDevTools' },
    ] },
  ]));
  win.webContents.on('console-message', (e) => { if (e.level === 'error') console.error('[renderer]', e.message); });
  await load();
});
app.on('window-all-closed', () => app.quit());
