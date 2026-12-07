// Shared drawing for things that must read on ANY page, light or dark (owner 2026-12-06, after
// the HeyClicky demos): label chips (pills filled with the thing's own colour), leader lines
// with a dot on the exact spot, and two-tone strokes (a dark outer edge plus a light inner edge
// under the colour), so a mark is seen on a white blog and on a dark IDE alike.
//
// All sizes are in screen px times `u` (stage units per screen px: 1/stage.s for things on the
// real screen, 1 on the board, where the board's own scale applies).

import { drawPaths, FONT } from './sketch.js';

export const CHIP_FONT = (size) => `bold ${size}px ${FONT}`;

// Any CSS colour → [r, g, b] (a canvas parses it for us; cached).
const parseCtx = document.createElement('canvas').getContext('2d');
const rgbCache = new Map();
export function rgbOf(color) {
  const key = String(color);
  let v = rgbCache.get(key);
  if (v) return v;
  parseCtx.fillStyle = '#000';
  parseCtx.fillStyle = key;
  const s = parseCtx.fillStyle; // '#rrggbb' or 'rgba(r, g, b, a)'
  if (s.startsWith('#')) { const n = parseInt(s.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  else v = (s.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  if (rgbCache.size > 500) rgbCache.clear();
  rgbCache.set(key, v);
  return v;
}
export const rgba = (color, a) => { const [r, g, b] = rgbOf(color); return `rgba(${r}, ${g}, ${b}, ${a})`; };
// Relative luminance (WCAG), 0..1.
export function luminance(color) {
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const [r, g, b] = rgbOf(color);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
// Text on a chip of this colour: near-black on bright fills (yellow, light blue), white on the rest
// (whichever has the higher contrast ratio).
export function textOn(color) {
  const L = luminance(color);
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#16181d' : '#ffffff';
}

const widths = new Map();
export function chipTextWidth(text, size) {
  const key = `${size}|${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    parseCtx.font = CHIP_FONT(size);
    w = parseCtx.measureText(text).width;
    if (widths.size > 3000) widths.clear();
    widths.set(key, w);
  }
  return w;
}
// The chip's size for a text (unscaled px): padding 11 px each side, height size + 12.
// accent: a coloured dot at the chip's left (for neutral grey or black chips, which would all
// look alike): it adds room for the dot.
export function chipSize(text, size = 18, accent = null) { return [Math.ceil(chipTextWidth(text, size) + 22 + (accent ? size * 0.75 : 0)), Math.round(size + 12)]; }

// A pill chip centred at (cx, cy). pop 0..1 runs the pop-in (grows from 60 % with a small
// overshoot and fades in). Returns nothing; the caller keeps its own rect for layout.
export function drawChip(ctx, text, cx, cy, { color = '#e8590c', size = 18, u = 1, pop = 1, accent = null } = {}) {
  if (pop <= 0) return;
  const [w0, h0] = chipSize(text, size, accent);
  const t = Math.min(1, pop);
  const k = t >= 1 ? 1 : 0.6 + 0.4 * (1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)); // back-out
  const w = w0 * u * k, h = h0 * u * k;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, t * 1.6);
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'; ctx.shadowBlur = 8 * u; ctx.shadowOffsetY = 2 * u;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  // A thin light rim then a thin dark rim: the pill's edge shows on a page of its own colour.
  ctx.lineWidth = 1.5 * u; ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'; ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(cx - w / 2 - 1.2 * u, cy - h / 2 - 1.2 * u, w + 2.4 * u, h + 2.4 * u, h / 2 + 1.2 * u);
  ctx.lineWidth = 1 * u; ctx.strokeStyle = 'rgba(10, 12, 16, 0.45)'; ctx.stroke();
  let tx = cx;
  if (accent) {
    const r = size * 0.27 * u * k, dx = cx - w / 2 + h / 2 - 1 * u * k;
    ctx.beginPath(); ctx.arc(dx, cy, r + 1.6 * u * k, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'; ctx.fill();
    ctx.beginPath(); ctx.arc(dx, cy, r, 0, Math.PI * 2); ctx.fillStyle = accent; ctx.fill();
    tx += size * 0.375 * u * k;
  }
  ctx.font = CHIP_FONT(size * u * k);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = textOn(color);
  ctx.fillText(text, tx, cy + 1 * u * k);
  ctx.restore();
}

// A leader from a chip to the exact spot: a solid line in the colour on a dark edge, through the
// given points (an elbow keeps it in the gap between text lines), with a dot on the spot.
export function drawLeader(ctx, pts, { color = '#e8590c', u = 1, alpha = 1, dot = true } = {}) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
  for (const [style, w] of [['rgba(10, 12, 16, 0.5)', 5 * u], ['rgba(255, 255, 255, 0.9)', 3.6 * u], [color, 2.4 * u]]) {
    ctx.strokeStyle = style; ctx.lineWidth = w; path(); ctx.stroke();
  }
  if (dot) {
    const [x, y] = pts[pts.length - 1];
    ctx.fillStyle = 'rgba(10, 12, 16, 0.55)'; ctx.beginPath(); ctx.arc(x, y, 6.2 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 5.2 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 3.6 * u, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Hand-drawn paths in a colour with a two-tone edge (dark outside, light inside), so the line
// reads on a light page (the dark edge) and on a dark one (the light edge).
export function drawPaths2(ctx, paths, progress, { color, width, u = 1, edge = 1 }) {
  drawPaths(ctx, paths, progress, { color: `rgba(10, 12, 16, ${0.42 * edge})`, width: width + 5 * u, halo: false });
  drawPaths(ctx, paths, progress, { color: `rgba(255, 255, 255, ${0.9 * edge})`, width: width + 2.6 * u, halo: false });
  drawPaths(ctx, paths, progress, { color, width, halo: false });
}
