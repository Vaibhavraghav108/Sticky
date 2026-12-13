// Pin it (release 0.2.0): an answer's main point stays on the desktop as a small sticky note
// until the user closes it. Up to 5; drag one by its paper to move it; × closes it. Kept in this
// window's localStorage (the user's own data folder), so they come back after a restart.
//
//   const pins = createPins();
//   pins.add('DNS turns names into addresses.', { from: 'What is DNS?' });
//   pins.rects()            // for the Linux window shape (app.js extraScreenRects)
//   pins.contains(x, y)     // for click-through on macOS and Windows (app.js isInteractive)
const KEY = 'sticky.pins';
const MAX = 5;
const W = 220;

export function createPins({ storage = window.localStorage } = {}) {
  const layer = document.createElement('div');
  layer.id = 'pins';
  document.body.append(layer);
  let pins = [];
  try { pins = (JSON.parse(storage.getItem(KEY) || '[]') || []).filter((p) => p && typeof p.text === 'string').slice(-MAX); } catch { pins = []; }
  const save = () => { try { storage.setItem(KEY, JSON.stringify(pins.map(({ id, text, from, x, y, tilt }) => ({ id, text, from, x, y, tilt })))); } catch { /* storage full or blocked: pins last this session */ } };
  // Inside the screen, whatever its size now (a smaller monitor than when it was pinned).
  const fit = (p, el) => {
    const h = el?.offsetHeight || 120;
    p.x = Math.max(8, Math.min(innerWidth - W - 8, p.x));
    p.y = Math.max(8, Math.min(innerHeight - h - 8, p.y));
  };

  function draw(p) {
    const el = document.createElement('div');
    el.className = 'pin';
    el.setAttribute('role', 'note');
    el.style.setProperty('--tilt', `${p.tilt}deg`);
    const close = document.createElement('button');
    Object.assign(close, { type: 'button', className: 'pin-x', textContent: '×', title: 'Unpin' });
    close.setAttribute('aria-label', 'Unpin this note');
    const text = document.createElement('p');
    text.className = 'pin-text';
    text.textContent = p.text;
    el.append(close, text);
    if (p.from) { const f = document.createElement('small'); f.className = 'pin-from'; f.textContent = p.from; el.append(f); }
    close.addEventListener('click', () => remove(p.id));
    // Drag by the paper.
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target === close) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      el.classList.add('moving');
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic test events */ }
      const move = (m) => { p.x = m.clientX - dx; p.y = m.clientY - dy; fit(p, el); place(p); };
      const up = () => { el.classList.remove('moving'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); save(); };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });
    p.el = el;
    layer.append(el);
    fit(p, el);
    place(p);
  }
  const place = (p) => { p.el.style.left = `${p.x}px`; p.el.style.top = `${p.y}px`; };

  function add(text, { from = '' } = {}) {
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!t) return null;
    while (pins.length >= MAX) remove(pins[0].id, { keep: true });
    // Down the screen's left side, one under the other, so a new one never covers the last.
    const n = pins.length;
    const p = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: t, from: String(from || '').slice(0, 80), x: 24 + (n % 2) * 16, y: 24 + n * 130, tilt: [-2, 1.5, -1, 2, -1.5][n % 5] };
    pins.push(p);
    draw(p);
    save();
    return p.id;
  }
  function remove(id, { keep = false } = {}) {
    const i = pins.findIndex((p) => p.id === id);
    if (i < 0) return;
    pins[i].el?.remove();
    pins.splice(i, 1);
    if (!keep) save();
  }
  const rects = () => pins.filter((p) => p.el).map((p) => { const r = p.el.getBoundingClientRect(); return { x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8 }; });
  const contains = (x, y) => rects().some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height);

  for (const p of pins) draw(p);
  addEventListener('resize', () => { for (const p of pins) { fit(p, p.el); place(p); } });
  return { add, remove, rects, contains, list: () => pins.map(({ id, text, from }) => ({ id, text, from })) };
}
