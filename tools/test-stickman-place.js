// Where the stickman goes when a guide or a question starts (I-250, I-251, I-252). The real
// renderer with fake IPC in a hidden window: no AI calls, no window share, no real settings.
// Run with: env -u ELECTRON_RUN_AS_NODE npx electron tools/test-stickman-place.js [--no-sandbox]
// Frames go to shots/place-*.png.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-place-')));
const W = 1600, H = 900;

app.whenReady().then(async () => {
  let failed = 0, win;
  const check = (ok, name, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`); };
  try {
    const settings = { speed: 1, tier: 'fast', depth: 'simple', pictures: false };
    ipcMain.handle('peek-selection', () => null);
    ipcMain.handle('get-settings', () => ({ settings, mod: 'linux', usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: {} } }));
    ipcMain.handle('set-setting', () => settings);
    for (const c of ['threads:info', 'threads:turns', 'threads:new']) ipcMain.handle(c, () => null);
    ipcMain.handle('threads:list', () => []);
    ipcMain.handle('screen:capture', () => ({ ok: true }));
    ipcMain.handle('guide:start', () => ({ ok: true }));
    ipcMain.handle('guide:tell', () => true);
    win = new BrowserWindow({ width: W, height: H, show: false, frame: false, backgroundColor: '#20252c', webPreferences: { offscreen: true, preload: path.join(root, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    const js = (code) => win.webContents.executeJavaScript(code);
    const send = (ch, ev) => win.webContents.send(ch, ev);
    const shot = async (name) => { fs.mkdirSync(path.join(root, 'shots'), { recursive: true }); fs.writeFileSync(path.join(root, 'shots', `place-${name}.png`), (await win.webContents.capturePage()).toPNG()); };
    const load = async () => {
      await win.loadFile(path.join(root, 'renderer/index.html'), { query: { debug: '1', guidesupport: '1' } });
      await wait(500);
      // The stickman as the user left him: dropped in the middle of the screen.
      await js(`(()=>{const {me,stage}=__sticky;const p=stage.toStage(${W / 2},${H * 0.6});[me.x,me.y]=p;stage.restSpot=p;})()`);
    };
    // Follow him (feet, screen px) and his bubble for ms: the furthest up and right he went, and
    // each sentence's bubble: drawn at all, inside the screen, clear of his own face.
    const track = (ms) => js(`(async()=>{const {me,stage}=__sticky;const px=()=>[me.x*stage.s+stage.ox,me.y*stage.s+stage.oy];
      const t0=performance.now(),from=px();let top=1e9,right=0;const said={};
      while(performance.now()-t0<${ms}){const [x,y]=px();top=Math.min(top,y);right=Math.max(right,x);
        const b=me.bubble;if(b&&!me.moving&&b.lines){const r=b.rect(),[hx,hy]=me.headPoint();const sx=r.x*stage.s+stage.ox,sy=r.y*stage.s+stage.oy;
          const inside=sx>=0&&sy>=0&&sx+r.w*stage.s<=innerWidth&&sy+r.h*stage.s<=innerHeight;
          const face=r.x<hx+10&&r.x+r.w>hx-10&&r.y<hy+10&&r.y+r.h>hy-10;
          said[b.text]={inside,face};}
        await new Promise(r=>setTimeout(r,50));}
      const [x,y]=px();return {from:from.map(Math.round),end:[Math.round(x),Math.round(y)],top:Math.round(top),right:Math.round(right),said};})()`);
    const home = (t) => t.top > H * 0.6 - 40 && t.right < W / 2 + 40;
    const rect = { x: 0, y: 0, w: W, h: H }, map = { ...rect, sentW: W, sentH: H };
    const guideStep = (step) => { send('guide', { type: 'thinking' }); send('guide', { type: 'step', step, map, rect }); };
    const answer = async (id) => {
      send('brain', { type: 'start', id, answer: 'quick' });
      await wait(50);
      for (const line of ['say who=me text="Let me explain that"', 'answer kind=point text="The heart pumps blood round the body."']) send('brain', { type: 'line', id, line });
      setTimeout(() => send('brain', { type: 'end', id }), 1500);
    };

    // 1. A guide over a full-screen window: straight to the thing to tap, no detour.
    await load();
    await js(`__sticky.guide.start('find the server part')`);
    await wait(200);
    guideStep({ kind: 'step', n: 1, say: 'Tap the heading here', box: [300, 560, 420, 600] });
    const g1 = await track(7000);
    await shot('guide');
    check(g1.top > H * 0.5 && g1.right < W / 2 + 40, 'guide: runs straight to the thing, not by the top right', JSON.stringify(g1));
    check(g1.said['Tap the heading here'], 'guide: the step is said in a bubble', '');
    // 2. Something at the very top right: there he must go, and the words must stay readable.
    guideStep({ kind: 'step', n: 2, say: 'Now open this menu at the top', box: [1540, 8, 1580, 40] });
    const g2 = await track(8000);
    await shot('guide-top');
    const b2 = g2.said['Now open this menu at the top'];
    check(b2 && b2.inside && !b2.face, 'guide: a bubble at the top edge is whole and off his face', JSON.stringify(g2));
    send('guide', { type: 'end', message: null });
    await wait(4000);
    // 3. An ordinary question after a guide: he answers where he was put.
    await js(`(()=>{const {me,stage}=__sticky;const p=stage.toStage(${W / 2},${H * 0.6});[me.x,me.y]=p;stage.restSpot=p;})()`);
    await answer(901);
    const q = await track(4500);
    await shot('question-after-guide');
    check(home(q), 'question after a guide: he stays where the user put him', JSON.stringify(q));
    // 4. "guide: explain this page": the first step only talks (no box), in a window that nearly
    // fills the screen (owner screenshot, 2026-12-13). He says it where he was put.
    await load();
    await js(`__sticky.guide.start('explain this page')`);
    await wait(200);
    const near = { x: 59, y: 27, w: W - 59, h: H - 27 };
    send('guide', { type: 'step', step: { kind: 'say', n: 1, say: "It's a chat: the AI reports fixing Sticky's position bugs." }, map: { ...near, sentW: near.w, sentH: near.h }, rect: near });
    const p = await track(5000);
    await shot('guide-talk-only');
    const bp = p.said["It's a chat: the AI reports fixing Sticky's position bugs."];
    check(home(p) && bp && bp.inside && !bp.face, 'guide that only talks: said where the user put him', JSON.stringify(p));
    // 5. Fast (I-256): across the whole screen he arrives and speaks quickly, and a step that comes
    // while he is still saying the last one does not wait for that sentence to end.
    await load();
    const race = (text, x) => js(`(async()=>{const {me,stage}=__sticky;const t0=performance.now();let said=0,there=0;
      while(performance.now()-t0<12000&&!(said&&there)){const t=performance.now()-t0;
        if(!said&&me.bubble?.text===${JSON.stringify(text)})said=Math.round(t);
        if(!there&&!me.moving&&Math.abs(me.x*stage.s+stage.ox-${x})<120)there=Math.round(t);
        await new Promise(r=>setTimeout(r,16));}
      return {said,there};})()`);
    await js(`__sticky.guide.start('speed')`);
    await wait(200);
    guideStep({ kind: 'step', n: 1, say: 'Tap the first field, over here on the left side', box: [60, 600, 160, 640] });
    const r1 = await race('Tap the first field, over here on the left side', 206);
    check(r1.said && r1.said < 1200 && r1.there && r1.there < 1600, 'guide: first step is quick', JSON.stringify(r1));
    await wait(700); // he is still talking
    guideStep({ kind: 'step', n: 2, say: 'Now this one', box: [1400, 300, 1460, 340] });
    setTimeout(() => shot('sprint').catch(() => {}), 300); // mid-run
    const r2 = await race('Now this one', 1506);
    check(r2.said && r2.said < 600 && r2.there && r2.there < 1100, 'guide: next step across the screen, mid-sentence', JSON.stringify(r2));
    // 6. A guide never freezes (I-257, owner's Google Docs run): a tap on him, words typed in the
    // card or sent from it pause a lesson, but in a guide nothing would start it again.
    const alive = async (name, text, x, n) => {
      guideStep({ kind: 'step', n, say: text, box: [x, 300, x + 60, 340] });
      const r = await race(text, x + 106);
      await wait(500);
      const st = await js(`({paused:__sticky.stage.clock.paused,spots:[...__sticky.stage.props.values()].filter((p)=>p.style==='spot').length})`);
      check(r.said && r.there && !st.paused && st.spots === 1, name, JSON.stringify({ ...r, ...st }));
    };
    await js(`(()=>{const {me,stage}=__sticky;const [hx,hy]=me.headPoint();const at={clientX:hx*stage.s+stage.ox,clientY:hy*stage.s+stage.oy+30,pointerId:1,button:0,bubbles:true};
      const c=document.querySelector('canvas');c.dispatchEvent(new PointerEvent('pointerdown',{...at,buttons:1}));c.dispatchEvent(new PointerEvent('pointerup',{...at,buttons:0}));})()`);
    await wait(300);
    await alive('guide goes on after a tap on him', 'After the tap', 300, 3);
    const type = (v) => js(`(()=>{const t=document.querySelector('#chat-input');t.value=${JSON.stringify(v)};t.dispatchEvent(new Event('input'));})()`);
    await type('what now');
    await alive('guide goes on while words are in the card', 'While you type', 1200, 4);
    await js(`document.querySelector('#chat-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
    await wait(200);
    await alive('guide goes on after words are sent', 'After you asked', 400, 5);
    const through = await js(`(()=>{const {me,stage}=__sticky;const [hx,hy]=me.headPoint();return !__sticky.interactive(hx*stage.s+stage.ox,hy*stage.s+stage.oy+30);})()`);
    check(through, 'guide: a click on him goes to the app under him', '');
    // 7. A circled or glided part about as big as the screen.
    await load();
    await js(`__sticky.circ(${JSON.stringify(rect)})`);
    send('brain', { type: 'screenmap', map });
    await answer(902);
    const c = await track(4500);
    await shot('whole-screen-circle');
    check(home(c), 'a part as big as the screen: he stays where he is', JSON.stringify(c));
  } catch (e) { failed++; console.error(e); }
  win?.destroy();
  app.exit(failed ? 1 : 0);
});
