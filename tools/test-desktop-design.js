// Isolated renderer regression: no Claude calls, real settings or memory writes.
// Run with: npx electron tools/test-desktop-design.js
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let inputs = [], states = [], settings = { speed: 1, tier: 'fast', depth: 'simple', pictures: false };
app.whenReady().then(async () => {
  let win;
  try {
    ipcMain.handle('peek-selection', () => ({ text: 'Antibodies recognise specific antigens.', source: 'selected' }));
    ipcMain.handle('attach-file', () => ({ name: 'sample.pdf', path: '/test/sample.pdf' }));
    ipcMain.handle('get-settings', () => ({ settings, mod: 'mac', usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: { fast: .001, smart: .02, best: .04 } } }));
    ipcMain.handle('set-setting', (_e, key, value) => { settings[key] = value; return settings; });
    let current = null; // the conversation the ask box joins
    ipcMain.handle('threads:info', () => current);
    const removed = [];
    let listed = null; // a list the test picks
    ipcMain.handle('threads:find', (_e, q) => (listed || []).filter((t) => t.title.toLowerCase().includes(String(q).toLowerCase())));
    const renamed = [];
    ipcMain.handle('threads:rename', (_e, id, title) => { renamed.push([id, title]); if (listed) listed[0].title = title; return { id, title, n: 2 }; });
    let temporary = false;
    ipcMain.handle('threads:temporary', (_e, on) => { temporary = !!on; return temporary; });
    ipcMain.handle('threads:list', () => listed || [{ id: 'aaaaaaaaaaaa', title: 'How DNS finds an address, a long title', n: 3, updated: Date.now(), current: false }].filter((t) => !removed.includes(t.id)));
    ipcMain.handle('threads:remove', (_e, id) => { removed.push(id); return true; });
    ipcMain.on('explain', (_e, data) => inputs.push(data));
    const asides = []; // mid-lesson questions
    ipcMain.on('explain-ask', (_e, data) => asides.push(data));
    let started = 0;
    ipcMain.handle('threads:new', () => { started++; current = null; return null; });
    ipcMain.handle('threads:turns', () => null);
    ipcMain.handle('screen:capture', () => ({ ok: true }));
    ipcMain.on('lesson-state', (_e, data) => states.push(data));
    win = new BrowserWindow({ width: 1100, height: 800, show: true, backgroundColor: '#20252c', webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    const errors = [];
    win.webContents.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message); });
    const js = async (code) => { try { return await win.webContents.executeJavaScript(code); } catch (e) { console.error('Failed script:', code); throw e; } };
    const check = async (code, message) => assert.ok(await js(code), message);
    // A check that may need a moment (an async render, the stickman walking back after Stop).
    const until = async (code, message, ms = 10000) => { const t0 = Date.now(); while (!(await js(code)) && Date.now() - t0 < ms) await wait(150); await check(code, message); };
    const command = async (cmd) => { win.webContents.send('command', cmd); await wait(400); };
    // capturePage returns the last painted frame: wait two animation frames so a change just made is in it.
    const painted = () => js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    const shot = async (name) => { fs.mkdirSync(path.join(root, 'shots'), { recursive: true }); fs.writeFileSync(path.join(root, 'shots', name + '.png'), (await win.webContents.capturePage()).toPNG()); };
    await win.loadFile(path.join(root, 'renderer/index.html'), { query: { debug: '1' } });
    await wait(300);
    // The answer card (renderer/chat.js): every control is under #chat, one text field #chat-input.
    const C = (sel) => `document.querySelector('#chat ${sel}')`;
    const chatShown = () => js(`!document.querySelector('#chat').hidden`);
    const openChat = async () => { if (!(await chatShown())) { await command('ask'); await wait(900); } };
    const typeIn = (v) => js(`(()=>{const t=document.querySelector('#chat-input');t.value=${JSON.stringify(v)};t.dispatchEvent(new Event('input'))})()`);
    await command('ask');
    await wait(900);
    await check(`!document.querySelector('#chat').hidden`, 'chat opens');
    await js(`${C('.ch-source-text')}.click()`);
    await check(`!document.querySelector('#chat-preview').hidden && document.querySelector('#chat-preview').textContent.includes('Antibodies')`, 'selection preview expands');
    await shot('design-ask');
    // Conversations: the list is reachable with no current one; deleting takes two clicks.
    await js(`${C('[data-act=history]')}.click()`);
    await wait(300);
    await check(`!document.querySelector('#chat .ch-all').hidden && document.querySelectorAll('#chat .ch-row').length === 1`, 'history reachable without a current conversation');
    await js(`${C('[data-del]')}.click()`);
    await wait(100);
    await check(`${C('[data-del]')}.textContent.includes('Delete?')`, 'first click only asks');
    assert.equal(removed.length, 0);
    await shot('design-delete');
    await js(`${C('[data-del]')}.click()`);
    await wait(300);
    assert.deepEqual(removed, ['aaaaaaaaaaaa']);
    await check(`document.querySelector('#chat .ch-rows').textContent.includes('No earlier conversations')`, 'deleted from the list');
    await js(`${C('[data-act=history]')}.click()`);
    await js(`${C('[data-act=file]')}.click()`);
    await wait(200);
    await typeIn('Explain this example');
    await js(`${C('[data-act=send]')}.click()`);
    await wait(200);
    assert.deepEqual(inputs[0], { question: 'Explain this example', file: '/test/sample.pdf' });
    // Previous circle (I-36): offered when the conversation holds one, off until tapped, one question only.
    current = { id: 'bbbbbbbbbbbb', title: 'Roman numbers code', n: 2, crop: true };
    await command('stop');
    await command('ask');
    await openChat();
    await check(`!${C('[data-act=prev]')}.hidden && ${C('[data-act=prev]')}.getAttribute('aria-pressed') === 'false'`, 'previous circle offered, off');
    await js(`${C('[data-act=prev]')}.click()`);
    await wait(100);
    await shot('design-prev-circle');
    await typeIn('What is on line two?');
    await js(`${C('[data-act=send]')}.click()`);
    await wait(600);
    assert.equal(inputs.at(-1).usePrevious, true);
    await command('stop');
    await openChat();
    await check(`${C('[data-act=prev]')}.getAttribute('aria-pressed') === 'false'`, 'switched off again for the next question');
    await typeIn('Why?');
    await js(`${C('[data-act=send]')}.click()`);
    await wait(600);
    assert.equal(inputs.at(-1).usePrevious, undefined);
    current = null;
    inputs.length = 1; // later steps count from the first request
    await command('settings');
    await until(`document.querySelector('#settings').textContent.includes('Brief') && !document.querySelector('#settings').textContent.includes('10-year-old')`, 'depth labels');
    await check(`document.querySelectorAll('#settings .tabs [data-tab]').length === 4`, 'settings: four tabs (UI review R-11)');
    await js(`document.querySelector('#settings [data-tab="memory"]').click()`);
    await check(`!!document.querySelector('#settings [data-act="clear"]') && !document.querySelector('#settings').textContent.toLowerCase().includes('profile') && document.querySelector('#settings').textContent.includes('Saved explanations')`, 'memory section');
    // The nav column keeps one width on every tab and a clear gap before the cards (I-266).
    const navs = [];
    for (const tab of ['memory', 'look', 'lessons', 'ai']) {
      await js(`document.querySelector('#settings [data-tab="${tab}"]').click()`);
      await painted();
      navs.push(await js(`(()=>{const n=document.querySelector('#settings .tabs').getBoundingClientRect(),p=document.querySelector('#settings .pane').getBoundingClientRect(),w=Math.max(...[...document.querySelectorAll('#settings .tabs button')].map((b)=>b.scrollWidth-b.clientWidth));return {tab:'${tab}',on:document.querySelector('#settings .tabs .on').dataset.tab,width:Math.round(n.width),gap:Math.round(p.left-n.right),spill:w}})()`));
      await shot(`design-settings-${tab}`);
    }
    if (process.env.NAV_LOG) console.log(JSON.stringify(navs));
    assert.ok(navs.every((n) => n.on === n.tab), 'settings: each tab click shows that tab');
    assert.ok(navs.every((n) => n.width === navs[0].width), `settings: the nav is one width on every tab ${JSON.stringify(navs)}`);
    assert.ok(navs.every((n) => n.gap >= 12 && n.spill <= 0), `settings: nav labels fit and keep a gap before the cards ${JSON.stringify(navs)}`);
    await shot('design-settings');
    await command('settings');
    await js(`window.lessonTest = window.playText(${JSON.stringify('title text="A small example"\nicon id=book kind=book label="A useful idea" at=450,300\nwait ms=2000')}); true`);
    await wait(1500);
    await js(`document.querySelector('#chat [data-act=pause]').click(); window.testX = __sticky.me.x; window.testTweens = [...__sticky.stage.clock.tweens].map(t=>t.t);`);
    await wait(200);
    await check(`__sticky.stage.clock.paused && __sticky.me.x === testX && JSON.stringify(testTweens) === JSON.stringify([...__sticky.stage.clock.tweens].map(t=>t.t))`, 'pause freezes clock and motion');
    await shot('design-paused');
    await js(`document.querySelector('#chat [data-act=pause]').click(); __sticky.stage.clock.speed=1.3; true`);
    await js(`window.lessonTest.then(()=>true)`);
    await check(`!document.querySelector('#chat [data-act=replay]').hidden`, 'completed lesson can replay');
    await js(`document.querySelector('#chat [data-act=replay]').click()`);
    await wait(100);
    await check(`!document.querySelector('#chat [data-act=pause]').hidden`, 'replay starts');
    assert.equal(inputs.length, 1, 'replay sends no request');
    await js(`document.querySelector('#chat [data-act=pause]').click(); document.querySelector('#chat [data-act=stop]').click()`);
    await until(`!__sticky.stage.clock.paused && document.querySelector('#chat .ac-steps').hidden`, 'stop unblocks a paused lesson');
    win.webContents.send('brain', { type: 'start', id: 'test' });
    win.webContents.send('brain', { type: 'line', id: 'test', line: 'say who=me text="Hello"' });
    win.webContents.send('brain', { type: 'end', id: 'test' });
    await wait(10000);
    await shot('design-finished');
    // A late parallel line must wait for Resume, even if it needs no tween.
    win.webContents.send('brain', { type: 'start', id: 'late' });
    await wait(60);
    await js(`document.querySelector('#chat [data-act=pause]').click()`);
    win.webContents.send('brain', { type: 'line', id: 'late', line: '+ text id=late text="Wait for me" at=450,300' });
    await wait(100);
    await check(`!__sticky.stage.props.has('late')`, 'late streaming line waits while paused');
    await command('stop');
    // Mid-lesson: the same chat carries the same tools, with the same text field.
    current = { id: 'cccccccccccc', title: 'How DNS finds an address, a long title', n: 2, crop: true };
    const bar = (act) => C(`[data-act=${act}]`);
    const type = typeIn;
    const lesson = async (id) => {
      win.webContents.send('brain', { type: 'start', id, answer: 'quick' });
      win.webContents.send('brain', { type: 'line', id, line: 'say who=me text="A long thought about names" ms=20000' });
      await wait(1200);
    };
    await lesson('bar1');
    await command('ask'); // a tap during a lesson opens the chat for a question
    await wait(600);
    await check(`!${bar('prev')}.hidden && ${bar('prev')}.getAttribute('aria-pressed') === 'false' && ${C('.ch-title')}.textContent.includes('DNS')`, 'card names the conversation and offers the previous circle');
    await js(`${bar('prev')}.click()`);
    await type('what is on line two?');
    await shot('design-chat-bar');
    await js(`${bar('send')}.click()`);
    await wait(300);
    assert.deepEqual(asides.at(-1), { question: 'what is on line two?', answer: 'quick', usePrevious: true });
    await check(`${bar('prev')}.getAttribute('aria-pressed') === 'false'`, 'one question only');
    await command('ask');
    await wait(400);
    await js(`${bar('file')}.click()`);
    await wait(300);
    await check(`!${bar('unsource')}.hidden && !${bar('send')}.disabled && __sticky.stage.clock.paused`, 'a file waits in the chat and the lesson waits');
    await shot('design-chat-file');
    await js(`${bar('send')}.click()`);
    await wait(300);
    assert.deepEqual(inputs.at(-1), { question: '', file: '/test/sample.pdf' });
    await lesson('bar2');
    await command('ask');
    await wait(400);
    await type('keep these words');
    await js(`${bar('circle')}.click()`);
    await until(`!!document.querySelector('#circle-layer')`, 'circle from the card');
    await js(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
    await wait(400);
    await check(`!document.querySelector('#circle-layer') && document.querySelector('#chat-input').value === 'keep these words'`, 'cancelled circle keeps the typed words');
    await js(`${C('[data-act=history]')}.click()`);
    await wait(300);
    await js(`${C('.ch-drawer [data-act=new]')}.click()`);
    await wait(1500);
    assert.equal(started, 1);
    await check(`!document.querySelector('#chat').hidden && document.querySelector('#chat-input').value === 'keep these words' && ${C('.ch-title')}.textContent.includes('New conversation')`, 'New starts an empty conversation and keeps the typed words');
    await command('stop');
    // M4: search and rename conversations, temporary chat.
    listed = [{ id: 'dddddddddddd', title: 'Tides and the moon', n: 2, updated: Date.now(), current: false }, { id: 'eeeeeeeeeeee', title: 'How DNS works', n: 1, updated: Date.now() - 1000, current: false }];
    current = null;
    await openChat();
    await check(`!document.querySelector('#chat').hidden`, 'chat is open for the history steps');
    await js(`${C('[data-act=history]')}.click()`);
    await wait(400);
    await check(`document.querySelectorAll('#chat .ch-row').length === 2`, 'list shows both');
    await js(`(()=>{const f=document.querySelector('#chat .ch-find');f.value='dns';f.dispatchEvent(new Event('input'))})()`);
    await wait(300);
    await check(`document.querySelectorAll('#chat .ch-row').length === 1 && document.querySelector('#chat .ch-row').textContent.includes('DNS')`, 'search narrows the list');
    await js(`(()=>{const f=document.querySelector('#chat .ch-find');f.value='zzzz';f.dispatchEvent(new Event('input'))})()`);
    await wait(300);
    await check(`document.querySelector('#chat .ch-rows').textContent.includes('Nothing found')`, 'nothing found says so');
    await js(`(()=>{const f=document.querySelector('#chat .ch-find');f.value='';f.dispatchEvent(new Event('input'))})()`);
    await wait(300);
    await js(`${C('[data-rename]')}.click()`);
    await js(`(()=>{const f=document.querySelector('#chat .ch-rename');f.value='Moon notes';f.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))})()`);
    await wait(400);
    assert.deepEqual(renamed, [['dddddddddddd', 'Moon notes']]);
    await check(`document.querySelector('#chat .ch-rows').textContent.includes('Moon notes')`, 'renamed in the list');
    await shot('design-history-search');
    await js(`${C('[data-act=temp]')}.click()`);
    await wait(500);
    assert.equal(temporary, true);
    await check(`${C('[data-act=temp]')}.getAttribute('aria-pressed') === 'true' && ${C('.ch-title')}.textContent.includes('Temporary')`, 'temporary chat is shown');
    await shot('design-temporary');
    await js(`${C('[data-act=temp]')}.click()`);
    await wait(500);
    assert.equal(temporary, false);
    await check(`${C('[data-act=temp]')}.getAttribute('aria-pressed') === 'false'`, 'temporary chat switches off');
    listed = null;
    await command('stop');
    await openChat();
    await typeIn('');
    await js(`${C('[data-act=unsource]')}.click()`);
    await check(`document.querySelector('#chat-preview').hidden && ${C('[data-act=send]')}.disabled`, 'removing selection disables empty submit');
    await typeIn('Keep this draft');
    win.setSize(420, 480);
    await win.webContents.capturePage();
    await wait(500);
    // Resize delivery can wait for a display frame on an idle desktop.
    await js(`window.dispatchEvent(new Event('resize'))`);
    await check(`(()=>{const r=document.querySelector('#chat').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight})()`, 'chat fits small window');
    await command('settings');
    await check(`(()=>{const r=document.querySelector('#settings').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight})()`, 'settings scrolls within small window');
    assert.ok(states.some(s => s.playing) && states.some(s => s.replay));
    assert.deepEqual(errors, []);
    console.log('PASS: attachment + question, selection preview, settings, pause/resume, free replay, stop while paused and state IPC.');
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { win?.destroy(); app.exit(process.exitCode || 0); }
});
