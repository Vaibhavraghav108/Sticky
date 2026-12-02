// Settings panel: a sheet of paper above the stickman's head (opened from the menu:
// "Settings…"). Same hand-drawn look as the ask box. Everything is saved by the main
// process in <userData>/settings.json; the right-click menu changes the same values.
//
// Linux note: the window is click-through outside its shape, and drawing outside the
// shape is clipped, so the panel's rectangle is added to the hit region (rects()).

const TIERS = [
  { id: 'fast', name: 'Fast', model: 'Haiku' },
  { id: 'smart', name: 'Smart', model: 'Sonnet' },
  { id: 'best', name: 'Best', model: 'Opus' },
];
const DEPTHS = [
  { id: 'simple', name: 'Brief', sub: 'the main ideas' },
  { id: 'deep', name: 'Detailed', sub: 'explore each part' },
];
// How a question is answered (also the switch in the ask box).
const ANSWERS = [
  { id: 'auto', name: 'Auto', sub: 'it picks' },
  { id: 'quick', name: 'Quick', sub: 'short, no board' },
  { id: 'board', name: 'Whiteboard', sub: 'a full lesson' },
];
const SPEEDS = [
  { id: 0.6, name: 'Slow' },
  { id: 1, name: 'Normal' },
  { id: 1.3, name: 'Quick' },
];

const SIZES = [
  { id: 0.7, name: 'Small' },
  { id: 1, name: 'Normal' },
  { id: 1.35, name: 'Big' },
  { id: 1.7, name: 'Huge' },
];

const IDLES = [
  { id: 'lively', name: 'Lively' },
  { id: 'calm', name: 'Calm' },
  { id: 'still', name: 'Still' },
];

import { VOICES, VOICE_GROUPS } from './voice.js';

// "Just for fun" (all local, 0 tokens): ours colour and the extras' switches.
const COLOURS = ['#1f2328', '#2f6fdb', '#e0662a', '#1f9d55', '#b23ad6', '#c62f4a', '#0e8a8a', '#d6336c'];
const FUN_SWITCHES = [
  ['friends', 'A friend visits', 'when mine is left alone a while, a friend drops by to play (football, swords, archery…), then goes home'],
  ['climb', 'Climbs your windows', 'sits on top of your windows, rides along (macOS)', 'darwin'],
];

const perLesson = (v) => (v < 0.001 ? 'under $0.001' : v < 0.01 ? `~$${v.toFixed(3)}` : `~$${v.toFixed(2)}`);
const money = (v) => (!v ? '$0' : v < 0.001 ? '<$0.001' : v < 1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`);

export function createSettings({ overlay, stage, me, voice = null, isBusy = () => false }) {
  const el = document.createElement('div');
  el.id = 'settings';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Settings');
  document.body.appendChild(el);

  let state = null; // { settings, usage, mod }
  let isOpen = false;
  let closing = null; // { rect } while the close animation plays
  let follow = 0;
  let cleared = false;
  let funOpen = false;
  const platform = overlay.platform || 'linux';
  el.addEventListener('toggle', (e) => { if (e.target.matches?.('details.fun')) funOpen = e.target.open; }, true);

  function keys(mod) {
    const m = mod === 'mac' ? ['⌘', '⌥'] : ['Ctrl', 'Alt'];
    const k = (...p) => `<span>${p.map((x) => `<kbd>${x}</kbd>`).join(' ')}</span>`;
    return `
      ${k(...m, 'Space')}<span>ask a question</span>
      ${k(...m, 'E')}<span>explain the selected text</span>
      ${k(...m, 'Q')}<span>quit</span>
      <span><kbd>tap</kbd></span><span>ask · during a lesson: pause it and ask a follow-up</span>
      ${k('Esc')}<span>stop a lesson</span>`;
  }

  function render() {
    if (!state) return;
    const { settings: s, usage: u, mod } = state;
    const opt = (key, o, body) => `<button class="opt${s[key] === o.id ? ' on' : ''}" data-key="${key}" data-val="${o.id}">${body}</button>`;
    el.innerHTML = `
      <button class="x" title="Close (Esc)">×</button>
      <h2>Settings</h2>
      <div class="sec"><div class="name">Quality</div><div class="opts">
        ${TIERS.map((t) => opt('tier', t, `<b>${t.name}</b><small>${t.model}</small><small class="cost">${perLesson(u.perLesson[t.id])} a lesson</small>`)).join('')}
      </div><div class="note">Fast is fine for most things. Best draws clearer lessons but costs ~40x more.</div></div>
      <div class="sec"><div class="name">Answers</div><div class="opts">
        ${ANSWERS.map((d) => opt('answer', d, `<b>${d.name}</b><small>${d.sub}</small>`)).join('')}
      </div><div class="note">Auto: a quick answer right where I stand, the whiteboard when a drawing helps.</div></div>
      <div class="sec"><div class="name">Lesson depth</div><div class="opts">
        ${DEPTHS.map((d) => opt('depth', d, `<b>${d.name}</b><small>${d.sub}</small>`)).join('')}
      </div><div class="note">Learning level is set in your <button class="link" data-act="profile">Learning profile</button>.</div></div>
      <div class="sec"><div class="name">Speed</div><div class="opts small">
        ${SPEEDS.map((v) => opt('speed', v, `<b>${v.name}</b>`)).join('')}
      </div></div>
      <div class="sec"><div class="name">Size</div><div class="opts small">
        ${SIZES.map((v) => opt('size', v, `<b>${v.name}</b>`)).join('')}
      </div><div class="note">On the board during a lesson it is always the normal size.</div></div>
      <div class="sec"><div class="name">When I'm not busy</div><div class="opts small">
        ${IDLES.map((v) => opt('idle', v, `<b>${v.name}</b>`)).join('')}
      </div><div class="note">Lively: little acts now and then, naps when left alone. Still: just breathes.</div></div>
      <div class="sec"><div class="row${s.pictures ? ' on' : ''}" data-toggle="pictures" role="switch" tabindex="0" aria-checked="${!!s.pictures}">
        <div class="txt">Colour pictures <span style="color:#8c959f">(beta)</span><small>cartoon pictures instead of line drawings</small></div>
        <div class="switch" aria-hidden="true"></div>
      </div></div>
      <div class="sec"><div class="row${s.voice ? ' on' : ''}" data-toggle="voice" role="switch" tabindex="0" aria-checked="${!!s.voice}">
        <div class="txt">Voice<small>${voiceNote(state.voiceStatus, s.voice)}</small></div>
        <div class="switch" aria-hidden="true"></div>
      </div>${s.voice ? `${VOICE_GROUPS.map((g) => `<div class="vgroup">${g.name}</div><div class="opts small wrap voices">
        ${VOICES.filter((v) => v.id.startsWith(g.prefix)).map((v) => opt('voiceName', v, `<b>${v.name}</b><small>${v.stars}</small>`)).join('')}
      </div>`).join('')}<div class="note">Click a voice to hear it. ★★★ = sounds the most natural.</div>` : ''}</div>
      <details class="fun"${funOpen ? ' open' : ''}><summary>Just for fun</summary>
        <div class="sec"><div class="name">My colour</div><div class="swatches">
          ${COLOURS.map((c) => `<button class="sw${(s.color || '#1f2328').toLowerCase() === c ? ' on' : ''}" data-key="color" data-val="${c}" style="--c:${c}" aria-label="colour ${c}"></button>`).join('')}
        </div></div>
        ${FUN_SWITCHES.filter(([, , , only]) => !only || only === platform).map(([k, name, sub]) => `<div class="sec"><div class="row${s[k] ? ' on' : ''}" data-toggle="${k}" role="switch" tabindex="0" aria-checked="${!!s[k]}">
          <div class="txt">${name}<small>${sub}</small></div><div class="switch" aria-hidden="true"></div></div></div>`).join('')}
        <div class="note">All of this runs on your computer: no extra cost, a little more CPU with a friend.</div>
      </details>
      <hr>
      <div class="usage">Today: <b>${u.today.lessons} ${u.today.lessons === 1 ? 'lesson' : 'lessons'} · ${money(u.today.cost)}</b>
        &nbsp; All time: <b>${u.total.lessons} ${u.total.lessons === 1 ? 'lesson' : 'lessons'} · ${money(u.total.cost)}</b></div>
      <div class="note">Prices are what Claude Code reports (API prices). Repeats are free: they replay from memory.</div>
      <div class="keys">${keys(mod)}</div>
      <details><summary>Storage</summary><div class="foot"><button class="link" data-act="clear">Forget saved explanations</button><span class="done" role="status"></span></div></details>`;
  }

  // What the voice is doing: the first time it downloads its model (326 MB, once).
  function voiceNote(st, on) {
    if (!on) return 'it reads its bubbles aloud · runs on your computer, free';
    if (st?.state === 'loading') return st.progress ? `getting my voice ready… ${st.progress}% (first time only)` : 'getting my voice ready…';
    if (st?.state === 'error') return "my voice didn't load, try turning it off and on";
    return 'it reads its bubbles aloud · runs on your computer, free';
  }
  overlay.onVoiceStatus?.((st) => { if (state) { state.voiceStatus = st; if (isOpen) render(); } });

  async function refresh() {
    try { state = await overlay.getSettings?.(); } catch { state = null; }
    if (!state) state = { settings: { tier: 'fast', depth: 'simple', answer: 'auto', speed: 1, pictures: false, idle: 'lively' }, usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: { fast: 0.001, smart: 0.02, best: 0.04 } }, mod: 'ctrl' };
    render();
  }

  el.addEventListener('keydown', (e) => {
    if (e.target.matches('[data-toggle]') && [' ', 'Enter'].includes(e.key)) { e.preventDefault(); e.target.click(); }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button, [data-toggle]');
    if (!b || !state) return;
    if (b.classList.contains('x')) return close();
    if (b.dataset.act === 'profile') { close(); overlay.openProfile?.(); return; }
    if (b.dataset.act === 'clear') {
      overlay.clearCache?.();
      cleared = true;
      el.querySelector('.done').textContent = 'done ✓';
      return;
    }
    let key = b.dataset.key, val = b.dataset.val;
    if (b.dataset.toggle) { key = b.dataset.toggle; val = !state.settings[key]; if (key === 'friends') val = val ? 1 : 0; }
    else if (key === 'speed' || key === 'size') val = Number(val);
    if (key === 'voiceName') voice?.preview(val); // hear it, also when it was already picked
    if (!key) return;
    state.settings[key] = val; // show it at once; the main process confirms
    render();
    if (cleared) el.querySelector('.done').textContent = 'done ✓';
    me.squish?.(0.25); // a little nod
    await overlay.setSetting?.(key, val);
  });
  // The menu (or the other panel) changed something while we're open.
  overlay.onSettings?.((s) => { if (state) { state.settings = s; if (isOpen) render(); } });

  function place() {
    const [hx, hy] = me.headPoint();
    const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
    const feetY = me.y * stage.s + stage.oy;
    // Taller than the screen ("Just for fun" open): it scrolls (only then: scrolling hides the tail).
    el.classList.toggle('tall', el.scrollHeight > window.innerHeight - 40);
    const w = el.offsetWidth || 404, h = el.offsetHeight || 440;
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, sx - w + 80));
    const below = sy - h - 34 < 12;
    const top = below ? Math.max(12, Math.min(window.innerHeight - h - 12, feetY + 24)) : sy - h - 34;
    el.classList.toggle('below', below);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.setProperty('--tail', `${Math.max(16, Math.min(w - 34, sx - left - 9))}px`);
  }

  window.addEventListener('resize', () => { if (isOpen) place(); });

  async function open() {
    if (isOpen) return;
    isOpen = true;
    closing = null;
    cleared = false;
    await refresh();
    if (!isOpen) return;
    el.classList.remove('closing');
    el.classList.add('open');
    place();
    cancelAnimationFrame(follow);
    const tick = () => { if (!isOpen) return; place(); follow = requestAnimationFrame(tick); };
    follow = requestAnimationFrame(tick);
    if (!isBusy()) { me.setPose('explain'); me.setMood?.('happy', 1.5); }
    overlay.focusWindow?.();
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    cancelAnimationFrame(follow);
    const r = el.getBoundingClientRect();
    const [hx, hy] = me.headPoint();
    const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
    el.style.setProperty('--dx', `${sx - (r.left + r.width / 2)}px`);
    el.style.setProperty('--dy', `${sy - (r.top + r.height / 2)}px`);
    // Keep the shrinking path inside the drawn/click region until it's gone (Linux).
    closing = { rect: { x: Math.min(r.left, sx) - 8, y: Math.min(r.top, sy) - 8,
      width: Math.max(r.right, sx) - Math.min(r.left, sx) + 16, height: Math.max(r.bottom, sy) - Math.min(r.top, sy) + 24 } };
    const mine = closing;
    el.classList.add('closing');
    el.classList.remove('open');
    setTimeout(() => {
      if (closing !== mine) return;
      closing = null;
      el.classList.remove('closing');
      if (!isBusy() && me.pose === 'explain') me.setPose('stand');
    }, 230);
    overlay.blurWindow?.();
  }

  document.addEventListener('keydown', (e) => { if (isOpen && e.key === 'Escape') { e.preventDefault(); close(); } });
  // Clicking another app closes it (Linux: clicks outside the shape go there and we blur).
  window.addEventListener('blur', () => { if (isOpen) close(); });

  return {
    open,
    close,
    toggle: () => (isOpen ? close() : open()),
    isOpen: () => isOpen,
    // Screen rectangles to add to the click/draw region.
    rects() {
      if (closing) return [closing.rect];
      if (!isOpen) return [];
      const r = el.getBoundingClientRect();
      return [{ x: r.left - 8, y: r.top - 8, width: r.width + 16, height: r.height + 24 }];
    },
    contains(x, y) {
      if (!isOpen) return false;
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
  };
}
