// Linux click-through while the screen is dimmed (I-136). The dim is drawn over the whole screen,
// and on X11 a window draws only inside its shape, so the shape must be the whole screen; but
// then the window would take every click. So the main process asks, every 40 ms, whether the
// cursor is over one of Sticky's own interactive things (`hit`, window coordinates, sent by the
// renderer: stage.js reportHitRects) and lets the mouse through everywhere else
// (win.setIgnoreMouseEvents). Pure, so it can be tested without Electron.

// The renderer sends either a plain list of rects (the shape is also the click region) or, while
// dimmed, { shape, hit }.
function splitHitRects(msg) {
  if (Array.isArray(msg)) return { shape: msg, hit: null };
  if (msg && Array.isArray(msg.shape)) return { shape: msg.shape, hit: Array.isArray(msg.hit) ? msg.hit : [] };
  return { shape: [], hit: null };
}

const inRects = (list, x, y) => list.some((r) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height);

// Should the window ignore the mouse now? cursor: screen point; bounds: the window's; hold: a
// press is in progress on the overlay (a drag must not lose the mouse half-way).
function shouldIgnore(hit, cursor, bounds, hold = false) {
  if (!hit || hold) return false;
  return !inRects(hit, cursor.x - bounds.x, cursor.y - bounds.y);
}

module.exports = { splitHitRects, shouldIgnore, inRects };
