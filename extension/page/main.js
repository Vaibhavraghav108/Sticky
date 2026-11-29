// Page mode, in the page (§3.8o in AGENTS.md). Puts the stickman on the web page:
// a full-window canvas that never catches the mouse (the page stays fully usable),
// a small click area over the stickman itself, and the ask box. Questions go to the
// Stickman app through the extension's background worker; script lines come back and
// play on the page while they are still streaming in.

import { PageStage } from './pagestage.js';
import { PageRunner } from './pagerunner.js';
import { PageText } from './pagetext.js';
import { Stickman } from '../shared/engine/stickman.js';
import { parseLine, StepQueue } from '../shared/engine/lineformat.js';

const url = (p) => chrome.runtime.getURL(p);

const CSS = `
  :host { all: initial; }
  canvas { position: fixed; left: 0; top: 0; pointer-events: none; }
  .hit { position: fixed; pointer-events: auto; cursor: pointer; border-radius: 30px; }
  .ask {
    position: fixed; display: none; width: 340px; box-sizing: border-box; pointer-events: auto;
    padding: 12px 14px 10px; background: #fffdf6; color: #1f2328; text-align: left;
    border: 2px solid #1f2328; border-radius: 16px 18px 15px 17px;
    box-shadow: 0 0 0 4px rgba(255,255,255,0.85), 0 6px 18px rgba(0,0,0,0.18);
    font-family: 'Patrick Hand', 'Comic Sans MS', sans-serif; font-size: 17px; line-height: 1.25;
  }
  .ask.open { display: block; animation: pop 0.18s ease-out; }
  @keyframes pop { from { transform: scale(0.85); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  .ask::after {
    content: ''; position: absolute; bottom: -12px; left: var(--tail, 60px);
    width: 18px; height: 18px; background: #fffdf6;
    border-right: 2px solid #1f2328; border-bottom: 2px solid #1f2328;
    transform: rotate(45deg) skew(8deg, 8deg); border-bottom-right-radius: 4px;
  }
  .ask.below::after { bottom: auto; top: -12px; transform: rotate(225deg) skew(8deg, 8deg); }
  .ask label { display: block; font-size: 17px; margin: 0 0 6px; color: #57606a; }
  .ask textarea {
    display: block; width: 100%; box-sizing: border-box; resize: none; border: none; outline: none; margin: 0; padding: 0;
    background: transparent; font: inherit; font-size: 21px; line-height: 1.25; color: #1f2328;
    min-height: 30px; max-height: 120px;
  }
  .ask textarea::placeholder { color: #8c959f; }
  .chip {
    display: none; align-items: center; gap: 6px; margin-top: 6px; padding: 3px 8px;
    background: #fff3bf; border: 1.5px solid #1f2328; border-radius: 8px; font-size: 15px;
    max-width: 100%; box-sizing: border-box;
  }
  .chip.show { display: inline-flex; }
  .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 250px; }
  .chip button, .row button { border: none; background: none; font: inherit; cursor: pointer; padding: 0 2px; color: #57606a; }
  .chip button { font-size: 17px; }
  .row { display: flex; justify-content: space-between; align-items: center; margin-top: 6px; font-size: 14px; color: #8c959f; }
  .row button { font-size: 14px; text-decoration: underline; }
  .ask.shake { animation: shake 0.3s; }
  @keyframes shake { 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
`;

const HTML = `
  <canvas></canvas>
  <div class="hit" title="Ask the stickman (click while it explains: stop)"></div>
  <div class="ask" role="dialog" aria-label="Ask the stickman">
    <label>What do you want to understand?</label>
    <textarea rows="1" maxlength="500" placeholder="e.g. what does this paragraph mean?"></textarea>
    <div class="chip"><span></span><button class="chip-x" title="Don't use the selected text">×</button></div>
    <div class="row"><span>Enter to ask · Esc to close</span><button class="quit" title="Remove the stickman from this page">close page mode</button></div>
  </div>
`;

async function loadFont() {
  try {
    // From bytes, not a URL: the page's Content-Security-Policy can't block it.
    const buf = await (await fetch(url('shared/fonts/patrick-hand.woff2'))).arrayBuffer();
    const face = new FontFace('Patrick Hand', buf);
    await face.load();
    document.fonts.add(face);
  } catch (err) {
    console.warn('[sticky] font:', err?.message || err);
  }
}

export async function start(api) {
  await loadFont();
  const recipes = await fetch(url('shared/data/recipes.txt')).then((r) => r.text()).catch(() => '');

  const host = document.createElement('sticky-page-overlay');
  host.setAttribute('style', 'all: initial !important; position: fixed !important; left: 0 !important; top: 0 !important; width: 0 !important; height: 0 !important; z-index: 2147483646 !important; display: block !important; pointer-events: none !important;');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>${CSS}</style>${HTML}`;
  document.documentElement.appendChild(host);
  const $ = (sel) => root.querySelector(sel);
  const canvas = $('canvas'), hit = $('.hit'), ask = $('.ask'), input = $('textarea'), chip = $('.chip'), chipText = $('.chip span');

  const pageText = new PageText();
  pageText.scan();
  const stage = new PageStage(canvas, { pageText });
  const runner = new PageRunner(stage, pageText);
  runner.setRecipes(recipes);
  const [hx, hy] = stage.homePoint();
  const me = stage.addActor(new Stickman({ id: 'me', x: hx, y: hy, main: true }));
  me.facing = me.facingVis = -1;
  me.rides = true;
  me.scale = 0;
  window.addEventListener('resize', () => { if (!runner.playing) [me.x, me.y] = stage.homePoint(); });

  // ---- the stickman pops in at the bottom-right corner of the window ----
  stage.clock.tween(320, (k) => { me.scale = k; }).then(() => { me.squish(0.25); me.setMood('happy', 1.5); });

  // Eyes follow the mouse (page events: passive, never blocked).
  window.addEventListener('mousemove', (e) => {
    const pt = stage.toStage(e.clientX, e.clientY);
    me.watchPoint(pt, 4);
    if (!runner.playing && !askOpen && !me.moving && Math.abs(pt[0] - me.x) > 70) me.face(pt[0]);
  }, { passive: true });

  // ---- click area over the stickman ----
  stage.onDrawn = () => {
    const b = me.bounds();
    const r = stage.toScreenRect(b, 6);
    Object.assign(hit.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px`, display: me.scale > 0.5 ? 'block' : 'none' });
    if (askOpen) placeAsk();
  };
  hit.addEventListener('mousedown', (e) => e.preventDefault()); // keep the page's text selection
  hit.addEventListener('click', () => {
    if (runner.playing) return stopLesson();
    if (askOpen) closeAsk(); else openAsk();
  });
  hit.addEventListener('mouseenter', () => {
    if (runner.playing || askOpen) return;
    me.setPose('wave');
    setTimeout(() => { if (me.pose === 'wave') me.setPose('stand'); }, 1100);
  });

  // ---- ask box ----
  let askOpen = false;
  let selRange = null, selText = '';
  function readSelection() {
    const sel = window.getSelection();
    selRange = null; selText = '';
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      const t = sel.toString().replace(/\s+/g, ' ').trim();
      if (t.length > 1) { selRange = sel.getRangeAt(0).cloneRange(); selText = t; }
    }
    chip.classList.toggle('show', !!selText);
    chipText.textContent = selText ? `about: “${selText.length > 60 ? `${selText.slice(0, 58)}…` : selText}”` : '';
  }
  function placeAsk() {
    const [hx, hy] = me.headPoint();
    const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
    const w = ask.offsetWidth || 340, h = ask.offsetHeight || 120;
    const vw = stage.W;
    const left = Math.max(8, Math.min(vw - w - 8, sx - w + 70));
    let top = sy - h - 26;
    const below = top < 8;
    if (below) top = sy + 40;
    ask.classList.toggle('below', below);
    ask.style.left = `${left}px`;
    ask.style.top = `${top}px`;
    ask.style.setProperty('--tail', `${Math.max(14, Math.min(w - 32, sx - left - 9))}px`);
  }
  function openAsk() {
    readSelection();
    askOpen = true;
    ask.classList.add('open');
    placeAsk();
    me.setPose('raise');
    me.setMood('curious', 2);
    setTimeout(() => { if (me.pose === 'raise') me.setPose('stand'); }, 700);
    input.focus({ preventScroll: true });
  }
  function closeAsk() {
    askOpen = false;
    ask.classList.remove('open');
    input.blur();
  }
  chip.querySelector('.chip-x').addEventListener('click', () => { selRange = null; selText = ''; chip.classList.remove('show'); input.focus(); });
  $('.quit').addEventListener('click', () => quit());
  // Typing in our box must not trigger the page's own keyboard shortcuts.
  for (const t of ['keydown', 'keyup', 'keypress', 'input']) input.addEventListener(t, (e) => e.stopPropagation());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeAsk(); return; }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const q = input.value.trim();
      if (!q && !selText) { ask.classList.remove('shake'); void ask.offsetWidth; ask.classList.add('shake'); return; }
      submit(q);
    }
  });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(120, input.scrollHeight)}px`; });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && runner.playing) { e.stopPropagation(); stopLesson(); }
  }, true);

  // ---- talking to the app (through background.js) ----
  let port = null, queue = null, started = false;
  function getPort() {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'sticky' });
    port.onMessage.addListener(onBrain);
    port.onDisconnect.addListener(() => { port = null; if (queue && !queue.closed) onBrain({ type: 'error', message: 'Lost the connection to the Stickman app.' }); });
    return port;
  }
  function onBrain(ev) {
    if (ev.type === 'start') {
      started = true;
      return;
    }
    if (!queue) return;
    if (ev.type === 'line') {
      const item = parseLine(ev.line);
      if (item) queue.push(item); else console.warn('[sticky] skipped line:', ev.line);
    } else if (ev.type === 'end') {
      queue.end();
    } else if (ev.type === 'error') {
      queue.end(ev.message || 'Something went wrong.');
    }
  }

  // Play a stream of script lines on the page (also used by the test harness).
  async function play(q, sel) {
    queue?.end();
    queue = q;
    if (runner.playing) await runner.stop(); // (stopping clears the old selection mark)
    if (queue !== q) return;
    runner.selRange = sel || null;
    // The user's highlight would hide our own marks: its words become mark "sel".
    if (sel) window.getSelection()?.removeAllRanges();
    const run = runner.playStream(q);
    if (sel) runner.thing('sel'); // the selected words stay marked while it thinks
    return run;
  }

  function submit(question) {
    closeAsk();
    const blocks = pageText.scan();
    const { text, visible } = pageText.forPrompt();
    const q = new StepQueue();
    started = false;
    play(q, selRange);
    input.value = '';
    getPort().postMessage({
      type: 'explain',
      question,
      selection: selText,
      title: document.title,
      url: location.href,
      blocks: text,
      visible,
      nBlocks: blocks.length,
    });
  }

  async function stopLesson() {
    try { port?.postMessage({ type: 'cancel' }); } catch {}
    queue?.end();
    await runner.stop();
  }

  async function quit() {
    closeAsk();
    await stopLesson();
    await stage.clock.tween(240, (k) => { me.scale = 1 - k; });
    stage.dead = true;
    host.remove();
    try { port?.disconnect(); } catch {}
    delete window.__stickyPage;
  }

  api.open = () => { if (runner.playing) stopLesson(); else if (askOpen) closeAsk(); else openAsk(); };
  // Test hooks (tools/test-page-mode.js drives these through the DevTools protocol).
  api.test = {
    stage, runner, me, pageText,
    playText(text, { select } = {}) {
      let sel = null;
      if (select) { const f = pageText.find(select); sel = f?.range || null; }
      const q = new StepQueue();
      play(q, sel);
      for (const l of String(text).split('\n')) { const it = parseLine(l); if (it) q.push(it); }
      q.end();
      return true;
    },
    ask(question, { select } = {}) {
      selRange = null; selText = '';
      if (select) { const f = pageText.find(select); if (f) { selRange = f.range; selText = f.text; } }
      submit(question);
      return true;
    },
    closeAsk: () => closeAsk(),
    state: () => ({ playing: runner.playing, askOpen, scrollY: window.scrollY, me: [Math.round(me.x), Math.round(me.y)], props: [...stage.props.keys()] }),
  };
  if (api.wantOpen !== false) setTimeout(openAsk, 340);
}
