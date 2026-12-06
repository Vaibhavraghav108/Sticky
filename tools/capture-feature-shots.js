// Feature-card stills for the landing page (site/public/features/). Real renderer, canned content,
// isolated IPC: no Claude, no desktop capture, no user-data writes. Same approach as capture-docs.js.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron tools/capture-feature-shots.js
// Then: tools/encode-feature-shots.sh (crops/compresses to JPG). See site/README.md.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'shots/features');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const SELECTED = 'Mitochondria make ATP by moving electrons along a chain of proteins.';
let win;
let selection = SELECTED; // what peek-selection returns; '' for shots without a selection
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  try {
    fs.mkdirSync(out, { recursive: true });
    ipcMain.handle('peek-selection', () => ({ text: selection, source: 'selected' }));
    ipcMain.handle('attach-file', () => ({ path: '/tmp/Q3-board-report.pdf', name: 'Q3-board-report.pdf' }));
    ipcMain.handle('get-settings', () => ({ settings: { tier: 'fast', depth: 'simple', speed: 1, answer: 'board', voice: false, idle: 'still', size: 1 }, mod: 'mac', usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: {} } }));
    ipcMain.handle('threads:info', () => null);
    ipcMain.handle('threads:list', () => []);
    const open = async () => {
      win?.destroy();
      win = new BrowserWindow({ width: 1200, height: 800, useContentSize: true, show: true, backgroundColor: '#eef0ec', webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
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
      win.webContents.send('brain', { type: 'start', id: 'feat', answer });
      for (const line of lines) win.webContents.send('brain', { type: 'line', id: 'feat', line });
      win.webContents.send('brain', { type: 'end', id: 'feat' });
    };
    // A page behind the overlay (the overlay is transparent; z-index:-1 keeps it under the canvas).
    const page = (html, pos = 'left:200px;top:60px;width:560px') => js(`(() => { const a = document.createElement('article'); a.style.cssText = '${pos};position:fixed;padding:30px 34px;background:white;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,.08);color:#243047;font:20px/1.6 Georgia,serif;z-index:-1'; a.innerHTML = ${JSON.stringify(html)}; document.body.prepend(a); })()`);
    const R = { x: 0, y: 0, width: 1200, height: 800 };

    // 1. Select text, press the shortcut: highlighted sentence + the ask box with its chip.
    await open();
    await page(`<small style="font:600 12px system-ui;letter-spacing:.08em;color:#7a8190">BIOLOGY · CHAPTER 9</small><h2 style="margin:.3em 0 .5em;font-size:28px">Cellular respiration</h2><p>Glucose is broken down in three stages. <mark style="background:#b4d5fe;color:inherit">${SELECTED}</mark> The energy released pumps protons across the inner membrane.</p><p style="color:#8a90a0">ATP synthase lets the protons flow back, and that flow powers the enzyme…</p>`);
    win.webContents.send('command', 'ask');
    await wait(900);
    await shot('select', R);

    // 2. Drop a link or file: the ask box with a file attached.
    await open();
    await page(`<small style="font:600 12px system-ui;letter-spacing:.08em;color:#7a8190">FINDER</small><p style="font:17px system-ui;margin-top:14px">📄 Q3-board-report.pdf<br>📄 lease-agreement.docx<br>🔗 arxiv.org/abs/2406.01234</p>`, 'left:420px;top:50px;width:300px');
    win.webContents.send('command', 'ask');
    await wait(700);
    await js(`document.querySelector('#chat [data-act=file]').click()`);
    await wait(500);
    await shot('file', R);

    // 3. Code card with the key line lit up.
    await open();
    stream([
      // The brain merges "code … | lines … end" into one JSON step (renderer/screen.js mergeCodeBlocks).
      JSON.stringify({ do: 'code', id: 're', lang: 'python', title: 'What this regex matches', code: ['import re', 'pattern = r"^\\d{3}-\\d{4}$"', 're.match(pattern, "555-0199")  # match', 're.match(pattern, "5550199")   # None'].join('\n') }),
      'code id=re line=2',
      'say who=me text="Three digits, a dash, then four digits. Nothing else." ms=30000',
      'wait ms=30000',
    ]);
    await wait(7000);
    await shot('code', R);

    selection = '';
    // 4. Follow-up: tap him mid-lesson, the lesson pauses and the box opens.
    await open();
    stream([
      'title text="Why the sky is blue"',
      'icon id=sun kind=sun label="Sunlight" at=250,300',
      'icon id=eye kind=eye label="You" at=760,320',
      'arrow from=sun to=eye label="blue light scatters most"',
      'say who=me text="Air scatters blue light far more than red." ms=30000',
      'wait ms=30000',
    ]);
    await wait(10000);
    const hit = await js(`(() => { const s = __sticky.stage, me = __sticky.me; let n = 0, sx = 0, sy = 0; for (let y = 0; y < innerHeight; y += 6) for (let x = 0; x < innerWidth; x += 6) if (s.hitActor(me, x, y)) { n++; sx += x; sy += y; } return n ? { x: sx / n, y: sy / n } : null; })()`);
    if (!hit) throw new Error('stickman not found for the tap');
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(hit.x), y: Math.round(hit.y) });
    for (const type of ['mouseDown', 'mouseUp']) { win.webContents.sendInputEvent({ type, x: Math.round(hit.x), y: Math.round(hit.y), button: 'left', clickCount: 1 }); await wait(80); }
    await wait(900);
    await js(`document.querySelector('#chat-input').value = 'wait, why not violet?'; document.querySelector('#chat-input').dispatchEvent(new Event('input'));`);
    await wait(300);
    await shot('followup', R);

    // 5. Your language: a lesson answered in Hindi.
    await open();
    stream([
      'title text="ब्याज कैसे बढ़ता है"',
      'icon id=bank kind=bank label="बैंक" at=260,320',
      'icon id=coin kind=coin label="₹1000" at=560,320',
      'arrow from=bank to=coin label="हर साल 10%"',
      'say who=me text="ब्याज पर भी ब्याज मिलता है, इसलिए पैसा तेज़ी से बढ़ता है।" ms=30000',
      'wait ms=30000',
    ]);
    await wait(11000);
    await shot('language', R);
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { win?.destroy(); app.exit(process.exitCode || 0); }
});
