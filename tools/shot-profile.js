// Dev script: renders the profile window with FAKE main-side handlers and saves PNGs.
// Run: npx electron tools/shot-profile.js   → shots/profile-onboarding.png, shots/profile-panel.png
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL = [['tech', 'Tech'], ['engineering', 'Engineering'], ['law', 'Law'], ['health', 'Health'], ['fitness', 'Fitness'],
  ['business', 'Business'], ['science', 'Science'], ['maths', 'Maths'], ['art', 'Art'], ['music', 'Music'],
  ['history', 'History'], ['languages', 'Languages'], ['cooking', 'Cooking'], ['teaching', 'Teaching'], ['general', 'General']]
  .map(([id, label]) => ({ id, label }));
const snapshot = () => ({
  enabled: true, onboarded: true, about: '2nd-year law student', defaultLevel: 'learning',
  levels: ['new', 'learning', 'comfortable', 'expert'], allDomains: ALL,
  domains: [
    { id: 'law', label: 'Law', level: 'expert', explicit: true, focus: 'contract law',
      topics: [{ name: 'consideration', level: 'comfortable' }, { name: 'estoppel', level: 'learning' }],
      known: ['offer', 'acceptance', 'mens rea'], struggled: ['promissory estoppel'], notes: ['likes real case examples'] },
    { id: 'fitness', label: 'Fitness', level: 'new', explicit: false, focus: '', topics: [], known: [], struggled: [], notes: [] },
    { id: 'tech', label: 'Tech', level: 'learning', explicit: false, focus: '', topics: [{ name: 'C', level: 'comfortable' }], known: [], struggled: [], notes: [] },
  ],
});
let mode = 'onboarding';

app.whenReady().then(async () => {
  ipcMain.handle('profile:init', () => ({ mode, snapshot: snapshot() }));
  ipcMain.handle('profile:onboard', (_e, d) => { console.log('onboard', JSON.stringify(d)); });
  ipcMain.handle('profile:skip', () => console.log('skip'));
  ipcMain.handle('profile:edit', (_e, op) => { console.log('edit', JSON.stringify(op)); return snapshot(); });
  ipcMain.handle('profile:forget', () => { console.log('forget'); return { ...snapshot(), domains: [], about: '', onboarded: false }; });
  ipcMain.on('profile:close', () => console.log('close'));

  const win = new BrowserWindow({ width: 520, height: 640, show: true, webPreferences: {
    preload: path.join(root, 'profile', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.webContents.on('console-message', (_e, level, msg) => console.log(`[console ${level}] ${msg}`));
  const js = (code) => win.webContents.executeJavaScript(code);
  const save = async (name) => {
    await wait(700);
    const img = await win.webContents.capturePage();
    fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
    fs.writeFileSync(path.join(root, 'shots', name), img.toPNG());
    console.log('saved', name);
  };

  await win.loadFile(path.join(root, 'profile', 'index.html'));
  await wait(500);
  await js(`(async()=>{
    const click=(t)=>[...document.querySelectorAll('button')].find(b=>b.textContent===t).click();
    click('Law'); click('Fitness');
    await new Promise(r=>setTimeout(r,50));
    [...document.querySelectorAll('.lv button')].find(b=>b.textContent==='Expert').click();
    document.querySelector('.pickrow input').value='contract law'; document.querySelector('.pickrow input').dispatchEvent(new Event('input'));
    const a=document.getElementById('about'); a.value='2nd-year law student'; a.dispatchEvent(new Event('input'));
  })()`);
  await save('profile-onboarding.png');

  mode = 'panel';
  await win.loadFile(path.join(root, 'profile', 'index.html'));
  await wait(500);
  await save('profile-panel.png');
  // exercise forget flow
  await js(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Forget everything').click()`);
  await js(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Yes, forget').click()`);
  await wait(300);
  console.log('after forget h1:', await js(`document.querySelector('h1').textContent`));
  console.log('hscroll:', await js(`document.documentElement.scrollWidth > document.documentElement.clientWidth`));
  app.quit();
});
