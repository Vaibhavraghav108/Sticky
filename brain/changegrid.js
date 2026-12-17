// Guidance (D-030) on Windows and macOS: what changed in the shared window. A port of
// brain/changegrid.py (the Linux helper's detector), with the same numbers and rules, for
// brain/windowcast-electron.js. Read the Python file's notes for why each rule exists.
//
// The capture page shrinks each frame to a GW x GH grey grid of block averages (canvas
// downscaling with imageSmoothingQuality 'high'). Two comparisons per grid:
//   activity  this grid against the previous one: something is happening now
//   progress  this grid against the base (the grid when the step's picture was taken)
// A caret blinking toggles the SAME small box on and off, so a small cluster whose box was seen
// before (within BLINK_KEEP s) is a blink, not activity.

const GW = 240, GH = 150;      // about 8x8 window px per cell on a 1920x1200 window
const BLOCK_MIN = 10;          // grey levels a cell's average must move to count (0..255)
const BIG_SHARE = 0.04;        // more cells than this changed: one big change, no grouping
const BLINK_KEEP = 3.0;        // s: a caret blinks about every 0.5 s; remember its box this long
const CARET_W = 24, CARET_H = 72; // window px: a cluster at most this size may be a caret
const MAX_BOXES = 8;

/** Indices of cells whose grey differs by more than thr. */
function changedCells(a, b, gw = GW, thr = BLOCK_MIN) {
  const out = [];
  if (!a || !b || a.length !== b.length) return out;
  for (let s = 0; s < a.length; s += gw) {
    let same = true;
    for (let x = 0; x < gw; x++) if (a[s + x] !== b[s + x]) { same = false; break; }
    if (same) continue;
    for (let x = 0; x < gw; x++) {
      const d = a[s + x] - b[s + x];
      if (d > thr || d < -thr) out.push(s + x);
    }
  }
  return out;
}

/** Groups of touching cells (8-neighbours) → [[x0, y0, x1, y1, count], ...], largest first. */
function clusters(cells, gw = GW, gh = GH) {
  if (!cells.length) return [];
  if (cells.length > BIG_SHARE * gw * gh) { // a scroll or a new page: one box, no grouping cost
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (const i of cells) { const x = i % gw, y = Math.floor(i / gw); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return [[x0, y0, x1, y1, cells.length]];
  }
  const left = new Set(cells);
  const out = [];
  for (const start of cells) {
    if (!left.has(start)) continue;
    left.delete(start);
    const stack = [start];
    let x0 = start % gw, x1 = x0, y0 = Math.floor(start / gw), y1 = y0, n = 0;
    while (stack.length) {
      const c = stack.pop(); n++;
      const cx = c % gw, cy = Math.floor(c / gw);
      if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= gw) continue;
          const k = ny * gw + nx;
          if (left.has(k)) { left.delete(k); stack.push(k); }
        }
      }
    }
    out.push([x0, y0, x1, y1, n]);
  }
  out.sort((a, b) => b[4] - a[4]);
  return out;
}

/** Feed it grids; it says when something real happened and where (window px). */
class Detector {
  constructor(gw = GW, gh = GH) {
    this.gw = gw; this.gh = gh;
    this.base = null;
    this.prev = null;
    this.blinks = new Map(); // small box "x0,y0,x1,y1" → [last time seen, times seen]
  }

  setBase(grid) {
    this.base = grid;
    if (!this.prev) this.prev = grid;
  }

  px(c, w, h) {
    const sx = w / this.gw, sy = h / this.gh;
    return [Math.floor(c[0] * sx), Math.floor(c[1] * sy), Math.floor((c[2] + 1) * sx), Math.floor((c[3] + 1) * sy), c[4]];
  }

  small(c, w, h) {
    return (c[2] - c[0] + 1) * w / this.gw <= CARET_W && (c[3] - c[1] + 1) * h / this.gh <= CARET_H;
  }

  // A small box seen before is a caret blink. New small boxes are remembered and still count once.
  isBlink(c, now, w, h) {
    if (!this.small(c, w, h)) return false;
    const key = c.slice(0, 4).join(',');
    const seen = this.blinks.get(key);
    if (!seen) { this.blinks.set(key, [now, 1]); return false; }
    seen[0] = now; seen[1] += 1;
    return true;
  }

  /**
   * @param grid Uint8Array of GW*GH grey cells; now in seconds; w, h the window's size in px
   * @returns null (nothing real moved) or { frac, act: [boxes], base: [boxes], nb }
   */
  feed(grid, now, w, h) {
    if (!this.prev || this.prev.length !== grid.length) {
      this.prev = grid;
      if (!this.base || this.base.length !== grid.length) this.base = grid;
      return null;
    }
    const actCells = changedCells(this.prev, grid, this.gw);
    this.prev = grid;
    if (!actCells.length) return null;
    for (const [k, v] of this.blinks) if (now - v[0] > BLINK_KEEP) this.blinks.delete(k);
    const act = clusters(actCells, this.gw, this.gh).filter((c) => !this.isBlink(c, now, w, h));
    if (!act.length) return null;
    // Progress: what differs from the base now, minus a caret that happens to be on or off.
    const base = clusters(changedCells(this.base, grid, this.gw), this.gw, this.gh)
      .filter((c) => !(this.small(c, w, h) && (this.blinks.get(c.slice(0, 4).join(','))?.[1] || 0) >= 2));
    return {
      frac: Math.round(act.reduce((s, c) => s + c[4], 0) / (this.gw * this.gh) * 10000) / 10000,
      act: act.slice(0, MAX_BOXES).map((c) => this.px(c, w, h)),
      base: base.slice(0, MAX_BOXES).map((c) => this.px(c, w, h)),
      nb: base.reduce((s, c) => s + c[4], 0),
    };
  }
}

module.exports = { GW, GH, Detector, changedCells, clusters };
