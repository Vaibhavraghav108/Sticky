// Hand-drawn line helpers. Shapes are turned into slightly wobbly polylines
// (seeded, so they don't jitter between frames) that can be drawn partially,
// which gives the "drawing itself" effect.

export const INK = '#1f2328';
export const HALO = 'rgba(255,255,255,0.88)';
export const ACCENTS = ['#2f6fdb', '#e0662a', '#1f9d55', '#b23ad6', '#c62f4a', '#0e8a8a'];
export const FONT = '"Patrick Hand", "Comic Sans MS", "Ubuntu", sans-serif';

export function hashSeed(str) {
  let h = 2166136261;
  for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Build a wobbly path from points. Returns { pts, cum, total }.
export function sketchPath(points, seed = 1, { wobble = 1.1, step = 9, closed = false } = {}) {
  const src = closed ? [...points, points[0]] : points;
  const r = rng(seed);
  const dense = [];
  for (let i = 0; i < src.length - 1; i++) {
    const [ax, ay] = src[i];
    const [bx, by] = src[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) dense.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  dense.push(src[src.length - 1]);

  // Smooth noise: random offsets every few points, interpolated between.
  const every = 4;
  const knots = [];
  for (let i = 0; i <= Math.ceil(dense.length / every) + 1; i++) knots.push(r() * 2 - 1);
  const pts = dense.map(([x, y], i) => {
    const prev = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    let tx = next[0] - prev[0], ty = next[1] - prev[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const k = i / every, k0 = Math.floor(k), f = k - k0;
    const n = (knots[k0] * (1 - f) + knots[k0 + 1] * f) * wobble;
    return [x - ty * n, y + tx * n];
  });

  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, cum, total: cum[cum.length - 1] };
}

function tracePartial(ctx, path, progress) {
  const { pts, cum, total } = path;
  const L = total * Math.max(0, Math.min(1, progress));
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    if (cum[i] <= L) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    } else {
      const f = (L - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      ctx.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f);
      break;
    }
  }
}

// Draw several paths as one shape, revealing them in order as progress goes 0→1.
// A white halo underneath keeps the thin ink line readable on any background.
export function drawPaths(ctx, paths, progress = 1, { color = INK, width = 2, halo = true } = {}) {
  if (progress <= 0) return;
  const total = paths.reduce((s, p) => s + p.total, 0) || 1;
  let budget = total * progress;
  const pass = (style, w) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let b = budget;
    for (const p of paths) {
      if (b <= 0) break;
      tracePartial(ctx, p, Math.min(1, b / (p.total || 1)));
      b -= p.total;
    }
    ctx.stroke();
  };
  if (halo) pass(HALO, width + 3.5);
  pass(color, width);
}

export function circlePoints(cx, cy, rx, ry = rx, n = 28, start = -Math.PI / 2, sweep = Math.PI * 2.08) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = start + (sweep * i) / n;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

export function rectPoints(x, y, w, h) {
  // Slight overshoot at the end, like a real pen closing a box.
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y + 3]];
}

export function drawText(ctx, text, x, y, { size = 22, color = INK, align = 'center', baseline = 'middle', halo = true, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (halo) {
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = HALO;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

const measureCtx = document.createElement('canvas').getContext('2d');
const widthCache = new Map();
export function measure(text, size) {
  const key = `${size}|${text}`;
  let w = widthCache.get(key);
  if (w === undefined) {
    measureCtx.font = `${size}px ${FONT}`;
    w = measureCtx.measureText(text).width;
    if (widthCache.size > 4000) widthCache.clear();
    widthCache.set(key, w);
  }
  return w;
}

// Word-wrap text to a max width; returns lines.
export function wrap(text, size, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (measure(test, size) > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}
