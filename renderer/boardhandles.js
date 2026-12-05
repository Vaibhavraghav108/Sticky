// Move and resize the whiteboard (owner 2026-12-02): a "drag to move" handle above the board
// and a grip on two corners, shown while a lesson's board is up. The size and place are saved
// (settings.board) and used for every later lesson; ↺ puts it back to the default.
// The board keeps its shape (lessons are laid out on a 1000x600 grid), so a corner grip scales it.
export function createBoardHandles({ stage, runner, overlay }) {
  const make = (cls, html = '') => {
    const d = document.createElement('div');
    d.className = cls;
    d.innerHTML = html;
    d.hidden = true;
    document.body.appendChild(d);
    return d;
  };
  const grip = make('board-grip', '<span class="g-dots">⠿</span><span>drag to move</span><button class="g-reset" title="Back to the normal size and place">↺</button>');
  const corners = { nw: make('board-corner nw'), se: make('board-corner se') };
  corners.nw.title = corners.se.title = 'Drag to make the board bigger or smaller';
  const all = [grip, corners.nw, corners.se];
  let drag = null;
  let shown = false;

  const save = (u) => overlay.setSetting?.('board', u ? { fx: +u.fx.toFixed(4), fy: +u.fy.toFixed(4), fs: +u.fs.toFixed(3) } : null);

  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.g-reset')) return;
    const r = stage.boardRect();
    drag = { kind: 'move', x: e.clientX, y: e.clientY, r, s: stage.bs };
    try { grip.setPointerCapture(e.pointerId); } catch { /* synthetic test events have no real pointer */ }
    grip.classList.add('dragging');
    e.preventDefault();
  });
  for (const [name, el] of Object.entries(corners)) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const r = stage.boardRect();
      // The opposite corner stays put.
      drag = { kind: name, r, ax: name === 'se' ? r.x : r.x + r.w, ay: name === 'se' ? r.y : r.y + r.h };
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic test events have no real pointer */ }
      e.preventDefault();
    });
  }
  const onMove = (e) => {
    if (!drag) return;
    if (drag.kind === 'move') {
      stage.moveBoard(drag.r.x + e.clientX - drag.x, drag.r.y + e.clientY - drag.y, drag.s);
    } else {
      const dx = Math.abs(e.clientX - drag.ax), dy = Math.abs(e.clientY - drag.ay);
      const max = Math.min((stage.W - 8) / 1060, (stage.H - 8) / 660);
      const s = Math.max(0.25, Math.min(max, Math.max(dx / 1060, dy / 660)));
      const x0 = drag.kind === 'se' ? drag.ax : drag.ax - 1060 * s;
      const y0 = drag.kind === 'se' ? drag.ay : drag.ay - 660 * s;
      stage.moveBoard(x0, y0, s);
    }
    sync();
    stage.barMoved?.(); // the Pause/Stop bar follows the board
  };
  const onUp = () => {
    if (!drag) return;
    drag = null;
    grip.classList.remove('dragging');
    save(stage.userBoard);
  };
  for (const el of all) {
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('lostpointercapture', onUp);
  }
  grip.querySelector('.g-reset').addEventListener('click', () => {
    const rest = stage.restSpot && [stage.restSpot[0] * stage.s + stage.ox, stage.restSpot[1] * stage.s + stage.oy];
    stage.setUserBoard(null);
    if (rest) stage.restSpot = stage.toStage(...rest);
    save(null);
    sync();
    stage.barMoved?.();
  });

  // Every frame: follow the board; shown only while a lesson's board is up (not on a zoomed
  // close-up, where the frame is the camera's).
  function sync() {
    const on = !!drag || (runner.playing && (stage.backdrop.alpha > 0.6 || stage.bare)); // bare = drawings on the screen, movable too
    if (on !== shown) { shown = on; for (const el of all) el.hidden = !on; }
    if (!on) return;
    const r = stage.boardRect();
    const gw = grip.offsetWidth || 150, gh = grip.offsetHeight || 26;
    const top = r.y - gh - 6 >= 4 ? r.y - gh - 6 : r.y + 6;
    // Top right (the Pause/Stop bar sits at the top left).
    grip.style.left = `${Math.round(Math.max(4, r.x + r.w - gw - 36))}px`;
    grip.style.top = `${Math.round(top)}px`;
    corners.nw.style.left = `${Math.round(r.x - 7)}px`;
    corners.nw.style.top = `${Math.round(r.y - 7)}px`;
    corners.se.style.left = `${Math.round(r.x + r.w - 15)}px`;
    corners.se.style.top = `${Math.round(r.y + r.h - 15)}px`;
  }
  const f = stage.onFrame;
  stage.onFrame = () => { f?.(); sync(); };

  const rectOf = (el) => { const b = el.getBoundingClientRect(); return { x: b.left - 4, y: b.top - 4, width: b.width + 8, height: b.height + 8 }; };
  return {
    // Linux click region / macOS interactivity: the handles are clickable.
    rects: () => (shown ? all.map(rectOf) : []),
    contains: (x, y) => shown && all.some((el) => { const b = el.getBoundingClientRect(); return x >= b.left - 4 && x <= b.right + 4 && y >= b.top - 4 && y <= b.bottom + 4; }),
    dragging: () => !!drag,
  };
}
