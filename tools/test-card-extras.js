// Isolated renderer check for the answer card's Copy menu and Quiz me (release 0.2.0): what Copy
// offers, that Text copies the text and "Answer as a picture" puts a picture of the card on the
// clipboard; a quiz shows its questions, marks picks and reports the score once.
// No AI calls, no real settings: IPC is stubbed; copy-image is the real capture of this window.
// Run with: env -u ELECTRON_RUN_AS_NODE npx electron tools/test-card-extras.js
// (COPY_SHOT=<file.png> also saves the copied picture.)
const { app, BrowserWindow, ipcMain, clipboard } = require('electron');
const path = require('path');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const settings = { speed: 1, tier: 'fast', pictures: false, photos: false };
// Own throwaway data folder: pins live in localStorage, which must not touch the real one.
app.setPath('userData', require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'sticky-card-test-')));
app.whenReady().then(async () => {
  try {
    const copied = [];
    let img = null;
    ipcMain.handle('peek-selection', () => null);
    ipcMain.handle('get-settings', () => ({ settings, mod: 'ctrl', usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: { fast: 0.001, smart: 0.02, best: 0.04 } } }));
    ipcMain.handle('set-setting', (_e, k, v) => { settings[k] = v; return settings; });
    ipcMain.handle('threads:info', () => ({ id: 'aaaaaaaaaaaa', title: 'Test', n: 1 }));
    ipcMain.handle('threads:list', () => []);
    ipcMain.handle('threads:turns', () => null);
    ipcMain.on('explain', () => {});
    ipcMain.on('copy-text', (_e, t) => copied.push(t));
    const win = new BrowserWindow({ width: 1280, height: 800, show: true, webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    // The same crop as main.js copy-image, kept in step by hand.
    ipcMain.handle('copy-image', async (_e, r) => { try {
      const [W, H] = win.getContentSize();
      const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y));
      const width = Math.min(W - x, Math.ceil(r.w)), height = Math.min(H - y, Math.ceil(r.h));
      const page = await win.webContents.capturePage();
      const k = page.getSize().width / W;
      img = page.crop({ x: Math.round(x * k), y: Math.round(y * k), width: Math.round(width * k), height: Math.round(height * k) });
      img.k = k;
      return !img.isEmpty();
    } catch (e) { console.error('copy-image failed', e.message); return false; } });
    const errors = [];
    win.webContents.on('console-message', (e) => { if (e.level === 'error') { errors.push(e.message); console.log('RENDERER', e.message); } });
    const js = (code) => win.webContents.executeJavaScript(code);
    const C = (sel) => `document.querySelector('#chat ${sel}')`;
    const check = async (code, msg) => assert.ok(await js(code), msg);
    const until = async (code, msg, ms = 8000) => { const t0 = Date.now(); while (!(await js(code)) && Date.now() - t0 < ms) await wait(120); assert.ok(await js(code), msg); };
    await win.loadFile(path.join(root, 'renderer/index.html'), { query: { debug: '1' } });
    await wait(400);
    win.webContents.send('command', 'ask');
    await wait(900);
    await js(`(()=>{const t=document.querySelector('#chat-input');t.value='What is DNS?';t.dispatchEvent(new Event('input'))})()`);
    await js(`${C('[data-act=send]')}.click()`);
    await wait(150);
    win.webContents.send('brain', { type: 'start', id: 'q1', answer: 'quick' });
    for (const l of ['DNS turns names into addresses.', 'Resolver: asks other servers.']) win.webContents.send('brain', { type: 'line', id: 'q1', line: `answer text="${l}"` });
    win.webContents.send('brain', { type: 'end', id: 'q1' });
    await until(`!__sticky.runner.playing && ${C('.ac-body')}.textContent.includes('DNS turns names') && !${C('[data-act=copy]')}.hidden`, 'answer shown with Copy');

    await js(`${C('[data-act=copy]')}.click()`);
    await wait(100);
    assert.equal(await js(`[...document.querySelectorAll('#chat .ac-copymenu button')].map((b)=>b.dataset.what).join()`), 'text,card', 'a written answer offers text and the card');
    await js(`${C('.ac-copymenu [data-what=text]')}.click()`);
    await wait(100);
    assert.ok(copied.at(-1)?.includes('DNS turns names'), 'Text copies the answer');
    assert.ok(await js(`!${C('.ac-copymenu')}`), 'the menu closes after a choice');

    await js(`${C('[data-act=copy]')}.click()`);
    await wait(100);
    await js(`${C('.ac-copymenu [data-what=card]')}.click()`);
    for (let t = 0; !img && t < 40; t++) await wait(100);
    assert.ok(img && !img.isEmpty(), 'the card picture was taken');
    const card = await js(`(()=>{const c=document.querySelector('#chat').getBoundingClientRect(),a=document.querySelector('#chat .ac-answer').getBoundingClientRect();return {w:c.width,h:a.bottom-c.top+10}})()`);
    const { width, height } = img.getSize();
    assert.ok(Math.abs(width / img.k - (card.w + 4)) <= 3 && Math.abs(height / img.k - (card.h + 4)) <= 3, `picture is the question and answer (${width}x${height} at ${img.k} vs ${card.w}x${card.h})`);
    if (process.env.COPY_SHOT) require('fs').writeFileSync(process.env.COPY_SHOT, img.toPNG());
    assert.ok(Math.abs(width / img.k - (card.w + 4)) <= 3 && Math.abs(height / img.k - Math.min(card.h + 4, 800 - (await js(`document.querySelector('#chat').getBoundingClientRect().top`)) + 2)) <= 4, `picture is the card's size (${width}x${height} vs ${card.w}x${card.h})`);
    if (process.env.COPY_SHOT) require('fs').writeFileSync(process.env.COPY_SHOT, img.toPNG());

    await js(`${C('[data-act=copy]')}.click()`);
    await wait(100);
    await js(`document.querySelector('#chat').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await wait(100);
    assert.ok(await js(`!${C('.ac-copymenu')} && !document.querySelector('#chat').hidden`), 'Esc closes the menu, not the card');

    // Quiz me: three canned questions, two right then one wrong; then all right moves the level.
    const QS = [
      { q: 'What does DNS do?', options: ['Turns names into addresses', 'Stores pages', 'Sends mail'], right: 0, why: 'It looks up addresses.' },
      { q: 'Who asks other servers?', options: ['The browser', 'The resolver', 'The disk'], right: 1, why: 'The resolver asks.' },
      { q: 'A new name: what happens first?', options: ['A lookup', 'A download', 'Nothing'], right: 0, why: 'It must be looked up.' },
    ];
    let made = 0;
    ipcMain.handle('quiz:make', (_e, req) => { made++; assert.ok(req.answer.includes('DNS turns names'), 'the quiz is about the answer'); return { ok: true, questions: QS }; });
    ipcMain.on('quiz:done', (_e, r) => done.push(r));
    const done = [];
    await check(`!${C('[data-act=quiz]')}.hidden`, 'Quiz me is offered');
    await js(`${C('[data-act=quiz]')}.click()`);
    await until(`${C('.qz-q')}?.textContent === 'What does DNS do?'`, 'first question shown');
    await check(`${C('.ac-actions')}.hidden`, 'the chips step aside during a quiz');
    const pick = async (i) => { await js(`${C(`.qz-opt[data-i="${i}"]`)}.click()`); await wait(80); };
    await pick(0);
    await check(`${C('.qz-opt[data-i="0"]')}.classList.contains('right') && ${C('.qz-why')}.textContent.startsWith('Right!')`, 'a right pick is marked');
    await js(`${C('[data-act=quiznext]')}.click()`); await wait(80);
    await pick(1);
    await js(`${C('[data-act=quiznext]')}.click()`); await wait(80);
    await pick(2);
    await check(`${C('.qz-opt[data-i="2"]')}.classList.contains('wrong') && ${C('.qz-opt[data-i="0"]')}.classList.contains('right')`, 'a wrong pick shows the right one');
    await js(`${C('[data-act=quiznext]')}.click()`); await wait(80);
    await check(`${C('.ac-quiz')}.textContent.includes('2 of 3 right')`, 'the score');
    await wait(100);
    assert.deepEqual(done, [{ right: 2, total: 3 }], 'the result goes to main once');
    await js(`${C('.ac-quiz [data-act=quizend]')}.click()`); await wait(80);
    await check(`${C('.ac-quiz')}.hidden && !${C('.ac-actions')}.hidden`, 'Done brings the chips back');
    assert.equal(made, 1, 'one quiz request');
    if (process.env.QUIZ_SHOT) { await js(`${C('[data-act=quiz]')}.click()`); await wait(300); await pick(1); require('fs').writeFileSync(process.env.QUIZ_SHOT, (await win.webContents.capturePage()).toPNG()); }


    // Pin it: the first line becomes a note on the desktop, with the question under it; × removes it.
    await check(`!${C('[data-act=pin]')}.hidden`, 'Pin it is offered');
    await js(`${C('[data-act=pin]')}.click()`);
    await wait(150);
    await check(`document.querySelectorAll('#pins .pin').length === 1 && document.querySelector('#pins .pin-text').textContent === 'DNS turns names into addresses.' && document.querySelector('#pins .pin-from').textContent === 'What is DNS?'`, 'a note with the main point');
    await check(`JSON.parse(localStorage.getItem('sticky.pins')).length === 1`, 'the note is kept');
    if (process.env.PIN_SHOT) require('fs').writeFileSync(process.env.PIN_SHOT, (await win.webContents.capturePage()).toPNG());
    await js(`document.querySelector('#pins .pin-x').click()`);
    await wait(100);
    await check(`!document.querySelector('#pins .pin') && JSON.parse(localStorage.getItem('sticky.pins')).length === 0`, '× unpins it');

    assert.deepEqual(errors, [], 'no renderer errors');
    console.log('PASS copy menu, quiz and pin');
    app.exit(0);
  } catch (e) {
    console.error('FAIL', e.message, JSON.stringify(typeof errors === 'undefined' ? [] : errors));
    app.exit(1);
  }
});
