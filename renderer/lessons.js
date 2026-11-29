// "My lessons": the lessons you were already shown, to watch again for free (they replay from
// the local cache; no Claude call). A paper sheet above the stickman, like Settings.
// Opened from the menu ("My lessons…"). Linux: its rectangle joins the click/draw region (rects()).

const ago = (ms) => {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
};
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function createLessons({ overlay, stage, me, isBusy, play }) {
  const el = document.createElement('div');
  el.id = 'lessons';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'My lessons');
  document.body.append(el);
  let isOpen = false, closing = null, follow = 0, list = [];

  function render() {
    const rows = list.map((l, i) => `
      <button class="row" data-i="${i}" title="Watch again (free)">
        <span class="play" aria-hidden="true">▶</span>
        <span class="txt"><span class="q">${esc(l.q)}</span>
        <small>${l.scenes ? `${l.scenes} ${l.scenes === 1 ? 'scene' : 'scenes'} · ` : ''}${l.depth === 'deep' ? 'detailed · ' : ''}${ago(l.seen)}</small></span>
      </button>`).join('');
    el.innerHTML = `
      <button class="x" title="Close (Esc)" aria-label="Close">×</button>
      <h2>My lessons</h2>
      ${list.length ? `<div class="list">${rows}</div><div class="note">Watching one again is free: it plays from this computer.</div>`
        : `<div class="empty">No lessons yet. Tap me and ask something!</div>`}`;
  }

  el.addEventListener('click', async (e) => {
    if (e.target.closest('.x')) return close();
    const b = e.target.closest('.row');
    if (!b) return;
    const l = list[Number(b.dataset.i)];
    if (!l) return;
    close();
    const lines = await overlay.getLesson?.(l.id);
    if (lines?.length) play(lines.join('\n'));
  });

  function place() {
    const [hx, hy] = me.headPoint();
    const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
    const feetY = me.y * stage.s + stage.oy;
    const w = el.offsetWidth || 380, h = el.offsetHeight || 300;
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, sx - w + 80));
    const below = sy - h - 34 < 12;
    const top = below ? Math.max(12, Math.min(window.innerHeight - h - 12, feetY + 24)) : sy - h - 34;
    el.classList.toggle('below', below);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.setProperty('--tail', `${Math.max(16, Math.min(w - 34, sx - left - 9))}px`);
  }

  async function open() {
    if (isOpen) return;
    isOpen = true;
    closing = null;
    try { list = (await overlay.listLessons?.()) || []; } catch { list = []; }
    if (!isOpen) return;
    render();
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
  window.addEventListener('blur', () => { if (isOpen) close(); });
  window.addEventListener('resize', () => { if (isOpen) place(); });

  return {
    open, close,
    toggle: () => (isOpen ? close() : open()),
    isOpen: () => isOpen,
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
