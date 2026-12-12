// Isolated renderer check for the answer card's earlier answers (‹ ›, Alt+arrows) and Esc closing
// one layer per press (I-241, I-242). No AI calls, no real settings or memory: IPC is stubbed.
// Run with: env -u ELECTRON_RUN_AS_NODE npx electron tools/test-answer-pager.js
// (on Linux, under a private Xvfb with DISPLAY set, so no window shows on the desktop).
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const settings = { speed: 1, tier: 'fast', pictures: false, photos: false };
app.whenReady().then(async () => {
  let win;
  try {
    const copied = [], asked = [];
    ipcMain.handle('peek-selection', () => null);
    ipcMain.handle('get-settings', () => ({ settings, mod: 'ctrl', usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: { fast: 0.001, smart: 0.02, best: 0.04 } } }));
    ipcMain.handle('set-setting', (_e, k, v) => { settings[k] = v; return settings; });
    ipcMain.handle('threads:info', () => ({ id: 'aaaaaaaaaaaa', title: 'Test', n: 2 }));
    ipcMain.handle('threads:list', () => []);
    ipcMain.handle('threads:turns', () => null);
    ipcMain.on('explain', (_e, d) => asked.push(d));
    ipcMain.on('copy-text', (_e, t) => copied.push(t));
    win = new BrowserWindow({ width: 1280, height: 800, show: true, webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    const errors = [];
    win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
    const js = (code) => win.webContents.executeJavaScript(code);
    const check = async (code, msg) => assert.ok(await js(code), msg);
    const until = async (code, msg, ms = 8000) => { const t0 = Date.now(); while (!(await js(code)) && Date.now() - t0 < ms) await wait(120); await check(code, msg); };
    const C = (sel) => `document.querySelector('#chat ${sel}')`;
    const key = (k, alt = false) => js(`window.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},altKey:${alt}}))`);
    await win.loadFile(path.join(root, 'renderer/index.html'), { query: { debug: '1' } });
    await wait(400);

    // Ask in the card, then the brain answers with written lines.
    const ask = async (q, id, lines, { hold = false } = {}) => {
      if (await js(`document.querySelector('#chat').hidden`)) { win.webContents.send('command', 'ask'); await wait(900); }
      await js(`(()=>{const t=document.querySelector('#chat-input');t.value=${JSON.stringify(q)};t.dispatchEvent(new Event('input'))})()`);
      await js(`${C('[data-act=send]')}.click()`);
      await wait(150);
      win.webContents.send('brain', { type: 'start', id, answer: 'quick' });
      for (const l of lines) win.webContents.send('brain', { type: 'line', id, line: `answer text="${l}"` });
      if (hold) win.webContents.send('brain', { type: 'line', id, line: 'say who=me text="Still talking about it" ms=20000' });
      else win.webContents.send('brain', { type: 'end', id });
    };
    const idle = `!__sticky.runner.playing`;

    await ask('What is DNS?', 'q1', ['DNS turns names into addresses.', 'Resolver: asks other servers.']);
    await until(`${idle} && ${C('.ac-body')}.textContent.includes('DNS turns names')`, 'first answer shown');
    await check(`${C('.ac-pager')}.hidden`, 'no pager with only one answer');
    await ask('What is HTTP?', 'q2', ['HTTP carries web pages.']);
    await until(`${idle} && ${C('.ac-body')}.textContent.includes('HTTP carries')`, 'second answer shown');
    await check(`!${C('.ac-body')}.textContent.includes('DNS turns names')`, 'the newest answer alone in the card');
    await check(`!${C('.ac-pager')}.hidden && ${C('.ac-pageno')}.textContent === '2 of 2'`, 'pager shows 2 of 2');
    await check(`${C('[data-act=newer]')}.disabled && !${C('[data-act=older]')}.disabled`, 'only older is possible');

    // ‹ : the first answer, with its own question, read-only chips.
    await js(`${C('[data-act=older]')}.click()`);
    await wait(150);
    await check(`${C('.ac-pageno')}.textContent === '1 of 2' && ${C('.ac-q')}.textContent === 'What is DNS?'`, 'older shows the first question');
    await check(`${C('.ac-past')}.textContent.includes('DNS turns names') && ${C('.ac-body:not(.ac-past)')}.hidden`, 'older shows the first answer');
    if (process.env.PAGER_SHOT) require('fs').writeFileSync(process.env.PAGER_SHOT, (await win.webContents.capturePage()).toPNG()); // optional picture of the pager
    await check(`${C('[data-act=simpler]')}.hidden && ${C('[data-act=showme]')}.hidden && !${C('[data-act=copy]')}.hidden`, 'an earlier answer has Copy only');
    await js(`${C('[data-act=copy]')}.click()`);
    await wait(100);
    await check(`[...document.querySelectorAll('#chat .ac-copymenu button')].map((b)=>b.dataset.what).join() === 'text,card'`, 'an earlier answer offers its text and the card as a picture');
    await js(`${C('.ac-copymenu [data-what=text]')}.click()`);
    await wait(100);
    assert.ok(copied.at(-1)?.includes('DNS turns names'), 'Copy → Text copies the earlier answer');

    // Alt+→ back to the newest; plain → does nothing.
    await key('ArrowRight');
    await wait(100);
    await check(`${C('.ac-pageno')}.textContent === '1 of 2'`, 'plain arrow does not page');
    await key('ArrowRight', true);
    await wait(150);
    await check(`${C('.ac-pageno')}.textContent === '2 of 2' && ${C('.ac-q')}.textContent === 'What is HTTP?' && ${C('.ac-past')}.hidden`, 'Alt+Right goes back to the newest');
    await key('ArrowLeft', true);
    await wait(150);
    await check(`${C('.ac-pageno')}.textContent === '1 of 2'`, 'Alt+Left goes back');

    // A new question while an old answer is on show: the card jumps to the new one.
    await ask('What is TCP?', 'q3', ['TCP delivers bytes in order.'], { hold: true });
    await until(`__sticky.runner.playing && ${C('.ac-body')}.textContent.includes('TCP delivers')`, 'third answer plays');
    await check(`${C('.ac-pager')}.hidden && ${C('.ac-past')}.hidden`, 'no pager while an answer plays');

    // Esc 1: stops the answer, the card stays with its text. Esc 2: closes the card.
    await wait(300);
    await key('Escape');
    await key('Escape'); // the same press reported twice (window key and global key): counts once
    await until(`${idle}`, 'first Esc stops the answer');
    await wait(300);
    await check(`!document.querySelector('#chat').hidden && ${C('.ac-body')}.textContent.includes('TCP delivers')`, 'first Esc keeps the card and its answer');
    await check(`${C('.ac-pageno')}.textContent === '3 of 3'`, 'stopped answer is the newest page');
    await key('Escape');
    await until(`document.querySelector('#chat').hidden`, 'second Esc closes the card');

    // Reopened: the earlier answers are still there.
    win.webContents.send('command', 'ask');
    await wait(900);
    await check(`!${C('.ac-pager')}.hidden && ${C('.ac-pageno')}.textContent === '3 earlier'`, 'reopened card offers the earlier answers');
    await key('ArrowLeft', true);
    await wait(150);
    await check(`${C('.ac-q')}.textContent === 'What is TCP?' && ${C('.ac-pageno')}.textContent === '3 of 3'`, 'Alt+Left shows the last answer again');
    assert.equal(asked.length, 3, 'paging sends no request');
    assert.deepEqual(errors, [], 'no renderer errors');
    console.log('PASS answer pager and Esc layers');
    app.exit(0);
  } catch (e) {
    console.error('FAIL', e.message);
    app.exit(1);
  }
});
