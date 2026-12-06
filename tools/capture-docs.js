// Real renderer, canned content, isolated IPC. No Claude, desktop capture, or user-data writes.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron tools/capture-docs.js
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'docs/images');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let win;
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  try {
    fs.mkdirSync(out, { recursive: true });
    ipcMain.handle('peek-selection', () => ({ text: 'DNS translates a domain name into an IP address.', source: 'selected' }));
    ipcMain.handle('get-settings', () => ({ settings: { tier: 'fast', depth: 'simple', speed: 1, answer: 'auto', voice: false, idle: 'still', size: 1 }, mod: 'mac', usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: {} } }));
    ipcMain.handle('threads:info', () => null);
    ipcMain.handle('threads:list', () => []);
    const open = async () => {
      win?.destroy();
      win = new BrowserWindow({ width: 1200, height: 800, useContentSize: true, show: true, backgroundColor: '#e9edf2', webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
      win.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message); });
      await win.loadFile(path.join(root, 'renderer/index.html'), { query: { debug: '1', idle: 'still', voice: '0' } });
      await wait(500);
    };
    const js = code => win.webContents.executeJavaScript(code);
    const shot = async (name, rect) => {
      await wait(250);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage(rect)).toPNG());
      console.log('Captured', name);
    };
    const stream = (lines, answer = 'board') => {
      win.webContents.send('brain', { type: 'start', id: 'docs', answer });
      for (const line of lines) win.webContents.send('brain', { type: 'line', id: 'docs', line });
      win.webContents.send('brain', { type: 'end', id: 'docs' });
    };
    await open();
    win.webContents.send('command', 'ask');
    await wait(600);
    await js(`document.querySelector('#chat-input').value='Explain how DNS works'; document.querySelector('#chat-input').dispatchEvent(new Event('input'));`);
    await shot('ask', { x: 770, y: 330, width: 430, height: 470 });
    await open();
    stream(['title text="1. Find the address"', 'icon id=browser kind=laptop label="Your browser" at=250,310', 'icon id=dns kind=book label="DNS directory" at=560,310', 'icon id=server kind=server label="Website server" at=820,310', 'arrow from=browser to=dns label="asks for address"', 'arrow from=dns to=server label="address for"', 'say who=me text="DNS finds the address for a website name." ms=30000', '+ point who=me at=dns', 'wait ms=30000']);
    await wait(11000);
    await shot('whiteboard', { x: 400, y: 250, width: 800, height: 550 });
    await open();
    await js(`(async () => { const sample = document.createElement('article'); sample.style.cssText='position:fixed;left:80px;top:80px;width:490px;padding:32px;background:white;border-radius:12px;color:#243047;font:22px/1.6 system-ui;z-index:-1'; sample.innerHTML='<small>EXAMPLE READING MATERIAL</small><h1 style="font-size:32px">Finding a website</h1><p>DNS translates a domain name into an IP address.</p><p>Your browser uses that address to contact the website server.</p>'; document.body.prepend(sample); const {ScreenMark}=await import('./screen.js'); __sticky.stage.addProp(new ScreenMark({id:'circ',stage:__sticky.stage,rect:{x:95,y:235,w:520,h:55},style:'loop',loop:Array.from({length:40},(_,i)=>[355+260*Math.cos(i*Math.PI/20),262.5+27.5*Math.sin(i*Math.PI/20)])})); })()`);
    win.webContents.send('brain', { type: 'screenmap', map: { x: 95, y: 235, w: 520, h: 55, sentW: 520, sentH: 55 } });
    stream(['mark id=definition box="20,5,490,40" style=underline', 'say who=me text="Think of DNS as a directory for website addresses." ms=30000', '+ point who=me at=definition', 'wait ms=30000'], 'quick');
    await wait(6500);
    await shot('circle', { x: 50, y: 60, width: 850, height: 400 });
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { win?.destroy(); app.exit(process.exitCode || 0); }
});
