// Guidance (D-030): where a shared window sits on the screen. The ScreenCast portal gives the
// window's pixels and size but not its position, and the stickman must point at a button in it.
// So one local screenshot is searched for the window's picture: first coarsely (8×8 block
// averages), then pixel by pixel round the best spot. Nothing leaves the computer.
//
// Images are raw BGRA: { data: Buffer, w, h } (stride w * 4).

const STEP = 8;     // coarse search grid, px
const POINTS = 24;  // sample points per side of the window (POINTS² in all)

function grayAt(img, x, y) {
  const o = (y * img.w + x) * 4;
  return (img.data[o] + 2 * img.data[o + 1] + img.data[o + 2]) >> 2;
}

// Mean absolute difference between the window's sample points and the screen at (dx, dy).
function cost(screen, pts, dx, dy, best = Infinity) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    sum += Math.abs(p.g - grayAt(screen, p.x + dx, p.y + dy));
    if (sum >= best * pts.length) return Infinity; // already worse than the best: stop early
  }
  return sum / pts.length;
}

// Mean grey of each STEP×STEP block: the coarse pass compares these, so fine detail (text, a
// one-pixel line) cannot make a wrong spot look right, and a window whose position is not a
// multiple of STEP still matches its blocks roughly.
function blocks(img, ox = 0, oy = 0, bw = Math.floor((img.w - ox) / STEP), bh = Math.floor((img.h - oy) / STEP)) {
  const out = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let sum = 0;
    for (let y = 0; y < STEP; y += 2) for (let x = 0; x < STEP; x += 2) sum += grayAt(img, ox + bx * STEP + x, oy + by * STEP + y);
    out[by * bw + bx] = sum / ((STEP / 2) * (STEP / 2));
  }
  return { v: out, w: bw, h: bh };
}

/**
 * @returns {{ x, y, score } | null} the window's top-left on the screenshot (px) and the mean
 *   grey difference there (0 = identical; above ~18 the window is not really there), or null
 *   when the window is bigger than the screen.
 */
function locateWindow(screen, win) {
  if (!screen || !win || win.w > screen.w || win.h > screen.h || win.w < 2 * STEP || win.h < 2 * STEP) return null;
  const maxX = screen.w - win.w, maxY = screen.h - win.h;
  let best = { x: 0, y: 0, score: Infinity };
  if (maxX > 0 || maxY > 0) {
    // Coarse: window blocks against screen blocks, at every block offset.
    const wb = blocks(win), sb = blocks(screen);
    const stepB = Math.max(1, Math.floor(Math.min(wb.w, wb.h) / 24)); // compare ~24×24 blocks
    let bestB = Infinity, bx0 = 0, by0 = 0;
    for (let oy = 0; oy + wb.h <= sb.h; oy++) for (let ox = 0; ox + wb.w <= sb.w; ox++) {
      let sum = 0, n = 0;
      for (let y = 0; y < wb.h; y += stepB) for (let x = 0; x < wb.w; x += stepB) {
        sum += Math.abs(wb.v[y * wb.w + x] - sb.v[(oy + y) * sb.w + ox + x]); n++;
      }
      const c = sum / n;
      if (c < bestB) { bestB = c; bx0 = ox; by0 = oy; }
    }
    best = { x: Math.min(maxX, bx0 * STEP), y: Math.min(maxY, by0 * STEP), score: Infinity };
  }
  // Fine: pixel by pixel round the coarse spot, on sample points spread over the window (kept
  // off its outer 4 px: rounded corners, shadows).
  const pts = [];
  for (let j = 0; j < POINTS; j++) for (let i = 0; i < POINTS; i++) {
    const x = Math.round(4 + (win.w - 9) * (i + 0.5) / POINTS), y = Math.round(4 + (win.h - 9) * (j + 0.5) / POINTS);
    pts.push({ x, y, g: grayAt(win, x, y) });
  }
  const cx = best.x, cy = best.y;
  for (let y = Math.max(0, cy - STEP); y <= Math.min(maxY, cy + STEP); y++) {
    for (let x = Math.max(0, cx - STEP); x <= Math.min(maxX, cx + STEP); x++) {
      const c = cost(screen, pts, x, y, best.score);
      if (c < best.score) best = { x, y, score: c };
    }
  }
  return { x: best.x, y: best.y, score: Math.round(best.score * 10) / 10 };
}

// GNOME streams a shared window inside a frame that can be bigger than the window (screen-sized
// on the owner's GNOME 50: a 1849×1168 browser came as 1920×1200, the rest fully transparent).
// Taking the frame for the window put every highlight off by the dock and top bar (owner,
// 2026-12-07). The window is the part that is not transparent (alpha 0): rows and columns that
// are transparent all the way along (checked every 4th pixel) are trimmed from each side.
function contentBox({ data, w, h }) {
  const clearCol = (x) => { for (let y = 0; y < h; y += 4) if (data[(y * w + x) * 4 + 3] !== 0) return false; return true; };
  const clearRow = (y) => { for (let x = 0; x < w; x += 4) if (data[(y * w + x) * 4 + 3] !== 0) return false; return true; };
  let x0 = 0, y0 = 0, x1 = w, y1 = h;
  while (x1 - x0 > 16 && clearCol(x1 - 1)) x1--;
  while (x1 - x0 > 16 && clearCol(x0)) x0++;
  while (y1 - y0 > 16 && clearRow(y1 - 1)) y1--;
  while (y1 - y0 > 16 && clearRow(y0)) y0++;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// The frame cut to a box: { data, w, h } (BGRA, stride w * 4).
function cropFrame(frame, box) {
  if (box.x === 0 && box.y === 0 && box.w === frame.w && box.h === frame.h) return { data: frame.data, w: frame.w, h: frame.h };
  const out = Buffer.alloc(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) frame.data.copy(out, y * box.w * 4, ((y + box.y) * frame.w + box.x) * 4, ((y + box.y) * frame.w + box.x + box.w) * 4);
  return { data: out, w: box.w, h: box.h };
}

module.exports = { contentBox, cropFrame, locateWindow };
