// Records the landing-page preview video: someone searches "how does the heart work", opens a heart
// diagram, circles it, and Sticky explains it right on the page, out loud.
// The real renderer plays a canned Circle lesson (same script format the AI writes). No Claude call,
// no desktop capture, no settings writes (isolated IPC like capture-docs.js).
// Voice: Sticky's local Kokoro voice speaks the bubbles. It needs the voice model already downloaded
// (Settings → Voice in the app). Every played audio buffer is tapped with its start time and mixed
// into audio.wav next to the frames.
//
// Run:  env -u ELECTRON_RUN_AS_NODE npx electron tools/capture-heart-video.js
// Then: tools/encode-heart-video.sh   (frames + audio -> site/public/video/)
// Env:  HEART_OUT (frame folder, default shots/heart-video), HEART_VOICE (Kokoro voice, default af_heart).
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const { Voice } = require('../brain/voice');
const root = path.resolve(__dirname, '..');
const out = process.env.HEART_OUT || path.join(root, 'shots/heart-video');
const VOICE_NAME = process.env.HEART_VOICE || 'af_heart';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Heart diagram: Wikimedia Commons "Heart diagram-en.svg" by ZooFari, CC BY-SA 3.0 (site/video/heart.svg).
const IMG = { w: 893, h: 703 };
// The picture inside the search page's image preview panel (tools/heart-video-page.html).
const PIC = { x: 668, y: 196, w: 560, h: 441 };

// Script lines use the same format the Circle prompt asks the AI for (px: = picture pixels).
const LESSON = [
  'meta domain=science',
  'point who=me at=circ',
  '+say who=me text="This is your heart: two pumps side by side." mood=curious',
  'mark id=heart box="300,190,690,640" style=pulse color=red label="beats ~70 times a minute"',
  '+say who=me text="Every beat moves blood along one path."',
  'mark id=ra box="315,300,450,420" color=blue label="1. right atrium"',
  'flow id=svc points="px:365,180 px:362,250 px:358,330" color=blue label="used blood in"',
  '+say who=me text="Used blood from the body pours into the right atrium."',
  'mark id=rv box="330,430,555,585" style=pulse color=blue label="2. right ventricle"',
  'flow id=tri points="px:370,385 px:405,440 px:425,515" color=blue',
  '+say who=me text="The tricuspid valve lets it drop into the right ventricle."',
  'flow id=lungs points="px:450,520 px:495,430 px:500,330 px:515,250 px:612,212" color=blue label="to the lungs"',
  '+say who=me text="Squeeze! Up the pulmonary artery to the lungs." mood=surprised',
  'think who=me text="So where does the fresh blood go?" mood=confused',
  'flow id=pv points="px:648,285 px:615,305 px:595,330" color=red label="back from the lungs"',
  'mark id=la box="555,290,665,385" color=red label="3. left atrium"',
  '+say who=me text="Fresh blood comes back into the left atrium."',
  'mark id=lv box="525,395,690,610" style=pulse color=red label="4. left ventricle"',
  'flow id=mitral points="px:598,350 px:590,405 px:620,470" color=red',
  '+say who=me text="The mitral valve opens into the strong left ventricle."',
  'flow id=aorta points="px:615,500 px:548,410 px:480,300 px:448,180 px:470,100 px:490,65" color=red label="to the whole body"',
  '+say who=me text="One big squeeze sends it up the aorta to the whole body!" mood=aha',
  'point who=me at=heart',
  '+say who=me text="Two pumps, one beat, all day long." mood=happy',
];

// Story captions shown over the page (bottom left, over the image results).
const CAPTION_CSS = 'position:fixed;left:28px;bottom:30px;max-width:560px;z-index:2147483000;padding:14px 20px;border-radius:16px;background:rgba(24,28,38,.92);color:#fff;font:600 22px/1.3 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);transition:opacity .35s,transform .35s';

let win;
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  try {
    fs.mkdirSync(out, { recursive: true });
    for (const f of fs.readdirSync(out)) if (/^frame-\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(out, f));
    ipcMain.handle('peek-selection', () => ({ text: '', source: 'none' }));
    ipcMain.handle('get-settings', () => ({ settings: { tier: 'smart', depth: 'simple', speed: 1, answer: 'quick', voice: true, voiceName: VOICE_NAME, idle: 'still', size: 1.15 }, mod: 'mac', usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: {} } }));
    ipcMain.handle('threads:info', () => null);
    ipcMain.handle('threads:list', () => []);

    // The voice model lives in the app's own data folder (this harness runs as "Electron", so name it).
    const voiceDir = path.join(app.getPath('appData'), 'stickman-tutor');
    if (!fs.existsSync(path.join(voiceDir, 'voice'))) throw new Error(`no voice model in ${voiceDir}/voice: turn on Settings → Voice in the app once`);
    let ready;
    const voiceReady = new Promise(res => { ready = res; });
    const voice = new Voice(voiceDir, st => { if (st.state === 'ready') ready(); if (st.state === 'error') console.error('[voice]', st.message); });
    voice.start();
    ipcMain.handle('voice:say', (e, text, who, speed) => voice.say(String(text || ''), String(who || ''), Number(speed) || 1));
    ipcMain.on('voice:cancel', () => voice.cancel());
    await Promise.race([voiceReady, wait(90000).then(() => { throw new Error('voice model did not load in 90 s'); })]);

    win = new BrowserWindow({ width: 1280, height: 720, useContentSize: true, show: true, resizable: false, backgroundColor: '#ffffff', webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
    win.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message); });
    await win.loadFile(path.join(root, 'renderer/index.html'), { query: { debug: '1', idle: 'still', voice: '1', voicename: VOICE_NAME, size: '1.15' } });
    await wait(800);
    const js = code => win.webContents.executeJavaScript(code);

    // Search results page with the image preview open. Inline SVG: the renderer's CSP blocks data: images.
    const svg = fs.readFileSync(path.join(root, 'site/video/heart.svg'), 'utf8').replace(/^[\s\S]*?(?=<svg)/, '').replace('<svg', '<svg preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;display:block"');
    const html = fs.readFileSync(path.join(__dirname, 'heart-video-page.html'), 'utf8').replaceAll('{{HEART}}', svg);
    await js(`(() => { const d = document.createElement('div'); d.innerHTML = ${JSON.stringify(html)}; document.body.prepend(d.firstElementChild); })()`);
    await js(`(() => { const c = document.createElement('div'); c.id = 'story'; c.style.cssText = ${JSON.stringify(CAPTION_CSS)}; c.style.opacity = 0; document.body.append(c); })()`);
    const caption = async (text) => {
      await js(`(() => { const c = document.getElementById('story'); c.style.opacity = 0; c.style.transform = 'translateY(8px)'; setTimeout(() => { c.innerHTML = ${JSON.stringify(text)}; c.style.opacity = ${text ? 1 : 0}; c.style.transform = 'none'; }, 350); })()`);
    };
    // Tap the voice: remember each audio buffer and the wall-clock time it starts playing.
    await js(`(() => { window.__aud = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) { const b = this.buffer; if (b) window.__aud.push({ t: Date.now() + Math.max(0, when - this.context.currentTime) * 1000, sr: b.sampleRate, pcm: Array.from(b.getChannelData(0)) }); return start.call(this, when, ...rest); }; })()`);
    await wait(1200);

    // Record every painted frame with its time, so encoding keeps real timing even if paints are uneven.
    const frames = [];
    const t0 = Date.now();
    win.webContents.beginFrameSubscription(false, image => frames.push({ t: Date.now() - t0, jpg: image.toJPEG(92) }));

    // Beat 1: the problem.
    await caption('Searched “how does the heart work”…<br><span style="font-weight:400;opacity:.8">and got a diagram full of labels.</span>');
    await wait(3600);

    // Beat 2: circle it. A cursor draws the loop, then it becomes Sticky's real Circle mark.
    await caption('Circle it with Sticky.');
    const cx = PIC.x + PIC.w / 2, cy = PIC.y + PIC.h / 2, rx = PIC.w / 2 + 14, ry = PIC.h / 2 + 12;
    await js(`(() => {
      const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
      s.id = 'draw'; s.setAttribute('style', 'position:fixed;inset:0;width:100%;height:100%;z-index:2147482000;pointer-events:none');
      const p = document.createElementNS(ns, 'path'); let d = '';
      for (let i = 0; i <= 64; i++) { const a = -Math.PI / 2 + i * Math.PI / 32; d += (i ? 'L' : 'M') + (${cx} + ${rx} * Math.cos(a)).toFixed(1) + ' ' + (${cy} + ${ry} * Math.sin(a)).toFixed(1); }
      p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', '#f08a24'); p.setAttribute('stroke-width', '5'); p.setAttribute('stroke-linecap', 'round');
      const cur = document.createElementNS(ns, 'path');
      cur.setAttribute('d', 'M0 0 L0 22 L6 16 L10 26 L14 24 L10 15 L18 15 Z'); cur.setAttribute('fill', '#111'); cur.setAttribute('stroke', '#fff'); cur.setAttribute('stroke-width', '1.5');
      s.append(p, cur); document.body.append(s);
      const len = p.getTotalLength(); p.style.strokeDasharray = len; p.style.strokeDashoffset = len;
      const t0 = performance.now(), dur = 1600;
      const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        p.style.strokeDashoffset = len * (1 - e); const pt = p.getPointAtLength(len * e); cur.setAttribute('transform', 'translate(' + pt.x + ' ' + pt.y + ')');
        if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    })()`);
    await wait(1900);
    await js(`(async () => { document.getElementById('draw')?.remove(); const {ScreenMark}=await import('./screen.js'); const pts=[]; for(let i=0;i<=48;i++){ pts.push([${cx}+${rx}*Math.cos(i*Math.PI/24), ${cy}+${ry}*Math.sin(i*Math.PI/24)]); } __sticky.stage.addProp(new ScreenMark({id:'circ',stage:__sticky.stage,rect:{x:${PIC.x},y:${PIC.y},w:${PIC.w},h:${PIC.h}},style:'loop',loop:pts})); })()`);
    await wait(700);

    // Beat 3: Sticky explains on the page, out loud.
    await caption('Sticky explains it right on the page, out loud.');
    win.webContents.send('brain', { type: 'screenmap', map: { x: PIC.x, y: PIC.y, w: PIC.w, h: PIC.h, sentW: IMG.w, sentH: IMG.h } });
    win.webContents.send('brain', { type: 'start', id: 'heart', answer: 'quick' });
    for (const line of LESSON) win.webContents.send('brain', { type: 'line', id: 'heart', line });
    win.webContents.send('brain', { type: 'end', id: 'heart' });
    await wait(3000);
    await caption('');
    // Wait for the lesson to finish (max 90 s).
    for (let i = 0; i < 180 && await js('!!__sticky.runner.playing'); i++) await wait(500);
    await wait(2200);

    // Beat 4: end card.
    await js(`(() => { const e = document.createElement('div'); e.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:#fffaf0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;opacity:0;transition:opacity .6s;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#1d2330';
      e.innerHTML = '<div style="font:700 64px/1 -apple-system,sans-serif;letter-spacing:-1.5px">Sticky</div><div style="font-size:26px;color:#4a5263">Circle anything on your screen. Watch it explained.</div><div style="margin-top:10px;font-size:18px;color:#8a7f6c">sticky.chinmaysingh.me</div>';
      document.body.append(e); requestAnimationFrame(() => e.style.opacity = 1); })()`);
    await wait(3600);

    win.webContents.endFrameSubscription();
    frames.forEach((f, i) => fs.writeFileSync(path.join(out, `frame-${String(i).padStart(5, '0')}.jpg`), f.jpg));
    // ffmpeg concat list with each frame's real duration.
    const name = i => `frame-${String(i).padStart(5, '0')}.jpg`;
    const list = frames.map((f, i) => `file '${name(i)}'\nduration ${(((frames[i + 1]?.t ?? f.t + 33) - f.t) / 1000).toFixed(3)}`).join('\n');
    fs.writeFileSync(path.join(out, 'frames.txt'), `${list}\nfile '${name(frames.length - 1)}'\n`);

    // Mix the tapped voice clips onto one track aligned with the frames.
    const aud = await js('window.__aud');
    const sr = aud[0]?.sr || 24000;
    const mix = new Float32Array(Math.ceil((frames.at(-1).t / 1000 + 0.5) * sr));
    for (const a of aud) {
      const off = Math.round((a.t - t0) / 1000 * sr);
      for (let i = 0; i < a.pcm.length && off + i < mix.length; i++) if (off + i >= 0) mix[off + i] += a.pcm[i];
    }
    const wav = Buffer.alloc(44 + mix.length * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + mix.length * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(mix.length * 2, 40);
    mix.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
    fs.writeFileSync(path.join(out, 'audio.wav'), wav);
    console.log(`Captured ${frames.length} frames over ${(frames.at(-1).t / 1000).toFixed(1)} s and ${aud.length} voice clips into ${out}`);
    voice.stop();
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { win?.destroy(); app.exit(process.exitCode || 0); }
});
