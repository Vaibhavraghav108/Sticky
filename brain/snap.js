// Snapping Circle marks and flows onto the real thing (owner 2026-12-04: "explain directly on
// the website... correct, without errors").
//
// Claude places marks and paths by eye on the circled image, and is often a few pixels off: a
// box that cuts the last letter of a word, a flow beside the artery instead of inside it. Here,
// on the user's computer and with no AI call, each `mark … box=` and `flow/draw … points=` line
// is checked against the circled image itself (the same pixels Claude saw) and nudged onto the
// thing it meant:
// - a box shrinks or grows to the ink it overlaps (the letters of a word, a coloured chamber),
//   against the colour around it, so words and parts of a diagram are framed exactly;
// - a path is cut into short steps and every step slides sideways to the middle of the stroke
//   it is on or next to (a vessel, a wire, a line of a diagram), so it follows curves too.
// Anything unsure is left as Claude wrote it: a photo-like busy area, a box around a region
// bigger than the mark, a step with no clear stroke nearby (it takes its neighbours' shift).
//
// pixels = { data: 4 bytes per pixel (BGRA or RGBA: only colour distances are used), w, h }.
// Pure functions: no Electron, so `node --test brain/snap.test.mjs` runs them on made-up images.

const INK = 48;      // colour distance (0..441) that counts as "a different colour"
const SAME = 30;     // neighbouring pixels this close belong to one region
const STEP = 18;     // px between the steps a path is cut into
const MAX_STEPS = 60;

function px(p, x, y) {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return null;
  const i = (Math.round(y) * p.w + Math.round(x)) * 4;
  return [p.data[i], p.data[i + 1], p.data[i + 2]];
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// mark box [x0,y0,x1,y1] → the box round the regions it overlaps, or null (keep Claude's).
function snapBox(p, box) {
  let [x0, y0, x1, y1] = box.map(Math.round);
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 < y0) [y0, y1] = [y1, y0];
  const bw = x1 - x0, bh = y1 - y0;
  if (bw < 3 || bh < 3 || bw * bh > 0.35 * p.w * p.h) return null;
  // The window: the box with some air round it (the part Claude missed is usually in there).
  // A short box (a word, a line of text) also looks further sideways: a word cut short goes on.
  const m = clamp(Math.round(0.35 * Math.min(bw, bh) + 6), 6, 30), mx = m + (bh <= 48 ? clamp(2 * bh, 0, 60) : 0);
  const wx0 = clamp(x0 - mx, 0, p.w - 1), wy0 = clamp(y0 - m, 0, p.h - 1), wx1 = clamp(x1 + mx, 0, p.w - 1), wy1 = clamp(y1 + m, 0, p.h - 1);
  const W = wx1 - wx0 + 1, H = wy1 - wy0 + 1;
  // Regions of one colour (neighbours that differ by little: a gradient stays one region):
  // the page, a chamber's fill, its outline, each letter. A diagram nests colours (a blue
  // chamber on a pink heart on a white page), so "not the background" would be one blob.
  // Colours of the window, flat (r,g,b per pixel), and the squared "same region" distance.
  const col = new Int16Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = ((wy0 + y) * p.w + wx0 + x) * 4, o = (y * W + x) * 3;
    col[o] = p.data[i]; col[o + 1] = p.data[i + 1]; col[o + 2] = p.data[i + 2];
  }
  const SAME2 = SAME * SAME;
  const near = (r, q) => { const a = r * 3, b = q * 3, d0 = col[a] - col[b], d1 = col[a + 1] - col[b + 1], d2 = col[a + 2] - col[b + 2]; return d0 * d0 + d1 * d1 + d2 * d2 <= SAME2; };
  const label = new Int32Array(W * H).fill(-1);
  const comps = [];
  const stack = [];
  for (let s0 = 0; s0 < W * H; s0++) {
    if (label[s0] >= 0) continue;
    const c = { x0: W, y0: H, x1: -1, y1: -1, n: 0 };
    label[s0] = comps.length; stack.push(s0);
    while (stack.length) {
      const q = stack.pop(), qx = q % W, qy = (q - qx) / W;
      c.n++;
      if (qx < c.x0) c.x0 = qx; if (qx > c.x1) c.x1 = qx; if (qy < c.y0) c.y0 = qy; if (qy > c.y1) c.y1 = qy;
      if (qx > 0 && label[q - 1] < 0 && near(q - 1, q)) { label[q - 1] = comps.length; stack.push(q - 1); }
      if (qx < W - 1 && label[q + 1] < 0 && near(q + 1, q)) { label[q + 1] = comps.length; stack.push(q + 1); }
      if (qy > 0 && label[q - W] < 0 && near(q - W, q)) { label[q - W] = comps.length; stack.push(q - W); }
      if (qy < H - 1 && label[q + W] < 0 && near(q + W, q)) { label[q + W] = comps.length; stack.push(q + W); }
    }
    comps.push(c);
  }
  // A photo or a busy texture breaks into countless specks: leave Claude's box.
  if (comps.filter((c) => c.n >= 4).length > (W * H) / 120) return null;
  // Regions that run out of the window are the background (the page, the shape the part sits
  // on). Everything else, joined up, is the things: a whole letter with its soft edges, a
  // chamber with its outline and the words in it.
  const bgReg = comps.map((c) => c.x0 === 0 || c.y0 === 0 || c.x1 === W - 1 || c.y1 === H - 1);
  const obj = new Int32Array(W * H).fill(-1);
  const inside = [];
  for (let s0 = 0; s0 < W * H; s0++) {
    if (obj[s0] >= 0 || bgReg[label[s0]]) continue;
    const c = { x0: W, y0: H, x1: -1, y1: -1, n: 0 };
    obj[s0] = inside.length; stack.push(s0);
    while (stack.length) {
      const q = stack.pop(), qx = q % W, qy = (q - qx) / W;
      c.n++;
      if (qx < c.x0) c.x0 = qx; if (qx > c.x1) c.x1 = qx; if (qy < c.y0) c.y0 = qy; if (qy > c.y1) c.y1 = qy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const r = ny * W + nx;
        if (obj[r] < 0 && !bgReg[label[r]]) { obj[r] = inside.length; stack.push(r); }
      }
    }
    if (c.n >= 3) inside.push(c); else inside.push({ ...c, tiny: true });
  }
  for (let i = inside.length - 1; i >= 0; i--) if (inside[i].tiny) inside.splice(i, 1);
  const bx0 = x0 - wx0, by0 = y0 - wy0, bx1 = x1 - wx0, by1 = y1 - wy0;
  const over = (c) => Math.max(0, Math.min(c.x1, bx1) - Math.max(c.x0, bx0) + 1) * Math.max(0, Math.min(c.y1, by1) - Math.max(c.y0, by0) + 1);
  const area = (c) => (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1);
  // Mostly inside the box (a neighbour's letter that the box only clips stays out).
  let pick = inside.filter((c) => over(c) >= 0.6 * area(c));
  if (!pick.length) return null;
  // A box round one part (a chamber, a button) keeps that part and what lies in it, not a
  // label or a neighbour's edge that the loose box also touched.
  const main = pick.reduce((a, c) => (area(c) > area(a) ? c : a));
  if (area(main) >= 0.5 * bw * bh) pick = pick.filter((c) => c.x0 >= main.x0 - 4 && c.y0 >= main.y0 - 4 && c.x1 <= main.x1 + 4 && c.y1 <= main.y1 + 4);
  const u = { x0: Math.min(...pick.map((c) => c.x0)), y0: Math.min(...pick.map((c) => c.y0)), x1: Math.max(...pick.map((c) => c.x1)), y1: Math.max(...pick.map((c) => c.y1)) };
  // Letters of the same word just past the box's edge (same line, a letter's gap away); only for
  // a box the height of a line of text (a big part would take in a label beside it).
  for (let grew = bh <= 48; grew;) {
    grew = false;
    // Letters of a word are closer than words. The gap allowed is measured on the letters
    // already in the box (fonts differ: a space can be only a little wider than a letter gap).
    const lineH = u.y1 - u.y0 + 1, gap = letterGap(pick, lineH);
    for (const c of inside) {
      if (pick.includes(c)) continue;
      const vOver = Math.min(c.y1, u.y1) - Math.max(c.y0, u.y0) + 1;
      const hGap = Math.max(c.x0 - u.x1, u.x0 - c.x1);
      if (vOver >= 0.5 * (c.y1 - c.y0 + 1) && hGap <= gap && c.y1 - c.y0 + 1 <= 1.6 * lineH) {
        pick.push(c); grew = true;
        u.x0 = Math.min(u.x0, c.x0); u.y0 = Math.min(u.y0, c.y0); u.x1 = Math.max(u.x1, c.x1); u.y1 = Math.max(u.y1, c.y1);
      }
    }
  }
  const out = [u.x0 + wx0 - 1, u.y0 + wy0 - 1, u.x1 + wx0 + 1, u.y1 + wy0 + 1].map((v, i) => clamp(v, 0, (i % 2 ? p.h : p.w) - 1));
  // A speck (a dot of noise, one letter of a long phrase) is not what the box meant.
  const ow = out[2] - out[0], oh = out[3] - out[1];
  if (ow * oh < 0.15 * bw * bh || ow * oh > 3 * bw * bh) return null;
  return out;
}

// The gap between letters of one word, from the letters picked so far (sorted, with touching
// pieces merged); up to a third of the line height when there are too few to tell.
function letterGap(pick, lineH) {
  const most = 0.3 * lineH;
  const xs = pick.filter((c) => c.y1 - c.y0 + 1 >= 0.4 * lineH && c.n >= 4).map((c) => [c.x0, c.x1]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [a, b] of xs) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else merged.push([a, b]);
  }
  const gaps = merged.slice(1).map((m, i) => m[0] - merged[i][1]).sort((a, b) => a - b);
  if (gaps.length < 2) return Math.max(3, most);
  return clamp(1.8 * gaps[Math.floor(gaps.length / 2)], 3, Math.max(3, most));
}

// One step of a path: the stroke it is on or next to, across its normal (nx, ny): how far to
// slide onto its middle, its width and colour; null when there is no clear stroke.
function strokeShift(p, x, y, nx, ny, R) {
  // It looks twice as far as it may move, so a stroke up to R away is seen whole (both edges).
  const S = 2 * R;
  const cs = [];
  for (let k = -S; k <= S; k++) cs.push(px(p, x + nx * k, y + ny * k));
  if (cs.filter((c) => !c).length > 0.2 * cs.length) return null;
  const avg = (list) => { const ok = list.filter(Boolean); return ok.length ? [0, 1, 2].map((i) => ok.reduce((s, c) => s + c[i], 0) / ok.length) : null; };
  // Stretches of one colour along the scan; a stroke is a stretch that stands out from the
  // colour just past both its edges (a blue vessel between white page and a pink heart; also
  // when another vessel of the same blue is nearby, which "unlike both scan ends" missed).
  const runs = [];
  for (let i = 0; i < cs.length; i++) {
    if (!cs[i]) continue;
    let j = i;
    while (j + 1 < cs.length && cs[j + 1] && dist(cs[j + 1], cs[j]) <= SAME) j++;
    const before = cs[i - 3] || cs[i - 1], after = cs[j + 3] || cs[j + 1];
    if (i > 0 && j < cs.length - 1 && before && after) {
      const c = avg(cs.slice(i, j + 1));
      if (dist(c, before) > INK && dist(c, after) > INK) runs.push({ a: i - S, b: j - S });
    }
    i = j;
  }
  if (!runs.length) return null;
  const on = runs.find((r) => r.a <= 0 && r.b >= 0);
  const r = on || runs.reduce((best, r) => (Math.abs((r.a + r.b) / 2) < Math.abs((best.a + best.b) / 2) ? r : best));
  const mid = (r.a + r.b) / 2;
  if (Math.abs(mid) > R) return null;
  return { mid, w: r.b - r.a + 1, c: avg(cs.slice(r.a + S, r.b + S + 1)) };
}
// Two neighbouring steps see the same stroke: about the same place, width and colour.
const sameStroke = (a, b) => !!a && !!b && Math.abs(a.mid - b.mid) <= 5 && Math.abs(a.w - b.w) <= Math.max(3, 0.3 * Math.max(a.w, b.w)) && dist(a.c, b.c) <= 40;

// points [[x,y]...] → the same path cut into short steps, each slid onto its stroke; or null.
function snapPath(p, pts) {
  if (pts.length < 2) return null;
  const R = clamp(Math.round(0.04 * Math.max(p.w, p.h)), 10, 28); // the furthest a step may move
  // Cut into steps (corners kept), so a curved vessel between two of Claude's points is followed.
  const total = pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
  const step = Math.max(STEP, total / MAX_STEPS);
  const dense = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) dense.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  // Two passes: the first brings a step near its stroke, the second centres it with the
  // stroke's own direction.
  let cur = dense, moved = false;
  for (let pass = 0; pass < 2; pass++) {
    const next = slide(p, cur, R);
    if (!next) break;
    cur = next; moved = true;
  }
  if (!moved) return null;
  const out = cur.map((q) => q.map((v, j) => clamp(Math.round(v), 0, (j ? p.h : p.w) - 1)));
  return out.filter((q, i) => !i || q[0] !== out[i - 1][0] || q[1] !== out[i - 1][1]);
}

// Every step slid along its normal onto its stroke (null when no step found one).
function slide(p, dense, R) {
  const normals = dense.map((q, i) => {
    const a = dense[Math.max(0, i - 1)], b = dense[Math.min(dense.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    return [-ty / l, tx / l];
  });
  const seen = dense.map(([x, y], i) => strokeShift(p, x, y, normals[i][0], normals[i][1], R));
  // A stroke counts only where the next or previous step sees the same one (a vessel runs on;
  // a letter of a label or a chamber's edge crossed once does not). Too few: leave the path.
  const shift = seen.map((s, i) => (sameStroke(s, seen[i - 1]) || sameStroke(s, seen[i + 1]) ? s.mid : null));
  const known = shift.map((s, i) => (s == null ? -1 : i)).filter((i) => i >= 0);
  if (known.length < Math.max(2, 0.3 * dense.length)) return null;
  // Steps with no clear stroke (a junction, inside a chamber) take their neighbours' shift.
  for (let i = 0; i < shift.length; i++) {
    if (shift[i] != null) continue;
    const before = [...known].reverse().find((k) => k < i), after = known.find((k) => k > i);
    shift[i] = before == null ? shift[after] : after == null ? shift[before] : shift[before] + (shift[after] - shift[before]) * (i - before) / (after - before);
  }
  // A lone jump (the scan caught a nearby label) is smoothed away by its neighbours.
  const sm = shift.map((s, i) => {
    const w = [shift[i - 1], s, shift[i + 1]].filter((v) => v != null).sort((a, b) => a - b);
    return w[Math.floor(w.length / 2)];
  });
  return dense.map(([x, y], i) => [x + normals[i][0] * sm[i], y + normals[i][1] * sm[i]]);
}

// A script line → the same line with its box or points snapped (other lines unchanged).
function snapLine(line, p) {
  if (!p || typeof line !== 'string') return line;
  // An answer line's box= is the page row its note is about (D-034): snapped like a mark's.
  const m = line.match(/^\+?\s*(mark|flow|draw|answer)\b/i);
  if (!m) return line;
  const verb = m[1].toLowerCase();
  try {
    if (verb === 'mark' || verb === 'answer') {
      return line.replace(/\bbox\s*=\s*"([^"]*)"/i, (all, v) => {
        const b = v.split(/[\s,]+/).filter(Boolean).map(Number);
        if (b.length < 4 || !b.slice(0, 4).every(Number.isFinite)) return all;
        const s = snapBox(p, b.slice(0, 4));
        return s ? `box="${s.join(',')}"` : all;
      });
    }
    if (verb === 'draw' && /\bclosed\s*=\s*"?(1|true|yes)\b/i.test(line)) return line; // an outline, not a stroke
    return line.replace(/\bpoints\s*=\s*"([^"]*)"/i, (all, v) => {
      const pts = [...v.matchAll(/px:\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/gi)].map((q) => [Number(q[1]), Number(q[2])]);
      if (pts.length < 2) return all;
      const s = snapPath(p, pts);
      return s && s.length >= 2 ? `points="${s.map(([x, y]) => `px:${x},${y}`).join(' ')}"` : all;
    });
  } catch (err) {
    console.log('[snap] skipped:', err.message);
    return line;
  }
}

function validPixels(p) {
  return !!p && Number.isInteger(p.w) && Number.isInteger(p.h) && p.w > 0 && p.h > 0 && p.data && p.data.length === p.w * p.h * 4 ? p : null;
}

module.exports = { snapLine, snapBox, snapPath, validPixels };
