// Builds Sticky's logo from the stickman itself: bone lengths are read from
// renderer/engine/stickman.js, the happy face is drawFace()'s, and the joints are worked out with the same
// maths as Stickman.rawSkeleton(), so the logo is the character on screen, not a redrawing.
// (stickman.js itself cannot be imported here: its imports touch `document`.)
//
// Writes:
//   assets/logo.svg           the logo (saffron tile, the site's colour; app ink)
//   build/icon.png            1024 px, the installers' app icon (electron-builder makes .ico/.icns)
//   assets/tray.png, @2x      32/64 px Windows tray icon, drawn with thicker lines to stay legible
//
// Run: node tools/build-logo.mjs   (uses sharp, installed with the app's dependencies)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'renderer', 'engine', 'stickman.js'), 'utf8');

const SIZE = Number(src.match(/export const SIZE = ([\d.]+)/)[1]);
const BONE = Object.fromEntries(Object.entries(Function(`return (${src.match(/Object\.entries\((\{ spine[^}]+\})\)/)[1]})`)()).map(([k, v]) => [k, v * SIZE]));
const FACE_K = 10.5 / 8.5; // as in stickman.js
// A wave: the front arm raised, the back arm out, feet apart. It reads at icon size, where the
// engine's "cheer" hides both arms behind the head. Same joint angles as the POSES table uses.
const POSE = { lean: 0.02, tilt: 0.12, aS: 1.95, aE: 1.0, bS: -0.55, bE: -0.35, aH: 0.36, aK: -0.08, bH: -0.36, bK: -0.06 };
const INK = '#1f2328';       // renderer/engine/sketch.js INK
const TILE = '#ffcf47';      // the site's saffron (site/public/favicon.svg)
const PAPER = '#fffdf7';
const SPARK = '#f2b705';     // the "aha" sparkle in drawSparkle

// Stickman.rawSkeleton() at facing 1, feet at (0, 0).
const dir = (a, f = 1) => [Math.sin(a) * f, Math.cos(a)];
const add = (p, l, d) => [p[0] + l * d[0], p[1] + l * d[1]];
function skeleton(c) {
  const legA = BONE.thigh * Math.cos(c.aH) + BONE.shin * Math.cos(c.aH + c.aK);
  const legB = BONE.thigh * Math.cos(c.bH) + BONE.shin * Math.cos(c.bH + c.bK);
  const hip = [0, -Math.max(legA, legB)];
  const spineA = Math.PI - c.lean;
  const chest = add(hip, BONE.spine, dir(spineA));
  const neckTop = add(chest, BONE.neck, dir(spineA - c.tilt * 0.5));
  const head = add(neckTop, BONE.head, dir(spineA - c.tilt));
  const shoulder = add(chest, -2, dir(spineA));
  const arm = (S, E) => { const elbow = add(shoulder, BONE.upper, dir(S)); return { elbow, hand: add(elbow, BONE.fore, dir(S + E)) }; };
  const leg = (H, K) => { const knee = add(hip, BONE.thigh, dir(H)); return { knee, foot: add(knee, BONE.shin, dir(H + K)) }; };
  return { hip, chest, neckTop, head, shoulder, armA: arm(c.aS, c.aE), armB: arm(c.bS, c.bE), legA: leg(c.aH, c.aK), legB: leg(c.bH, c.bK) };
}

const n = (v) => +v.toFixed(2);
const arcPath = (cx, cy, r, a0, a1, close = false) => {
  const p = (a) => `${n(cx + r * Math.cos(a))} ${n(cy + r * Math.sin(a))}`;
  return `M${p(a0)} A${n(r)} ${n(r)} 0 0 1 ${p(a1)}${close ? 'Z' : ''}`;
};

function logoSvg({ stroke }) {
  const sk = skeleton(POSE);
  const lines = [
    [sk.hip, sk.chest], [sk.chest, sk.neckTop],
    [sk.shoulder, sk.armB.elbow], [sk.armB.elbow, sk.armB.hand],
    [sk.hip, sk.legB.knee], [sk.legB.knee, sk.legB.foot],
    [sk.hip, sk.legA.knee], [sk.legA.knee, sk.legA.foot],
    [sk.shoulder, sk.armA.elbow], [sk.armA.elbow, sk.armA.hand],
  ];
  // The happy face from drawFace(): ^ ^ eyes and the open grin (brows left out: at icon size
  // they turn into a second pair of eyes); plus the aha sparkle.
  const [hx, hy] = sk.head;
  const R = BONE.head / FACE_K;
  const cx = hx + R * 0.3, ey = hy - R * 0.12, gap = 2.9;
  const eyes = [cx - gap, cx + gap];
  const mx = cx + 0.6, my = hy + R * 0.42;
  const fw = 1.4 * Math.sqrt(stroke / 2.4); // face lines thicken a little with the body
  const face = [
    ...eyes.map((x) => `<path d="${arcPath(x, ey + 0.9, 1.7, Math.PI * 1.1, Math.PI * 1.9)}"/>`),
    `<path d="${arcPath(mx, my - 1.4, 3.3, Math.PI * 0.12, Math.PI * 0.88, true)}" fill="#fff"/>`,
  ].join('');
  const sx = hx - R * 1.35 * FACE_K - 3, sy = hy - R * 0.9 * FACE_K - 2, sr = 5.2; // behind the head, clear of the waving hand
  const star = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2, d = i % 2 ? sr * 0.32 : sr; return `${n(sx + Math.sin(a) * d)} ${n(sy - Math.cos(a) * d)}`; }).join(' L');

  // Fit the figure (with the head's radius, the sparkle and the line width) into the tile.
  const pts = [...lines.flat(), [hx - BONE.head, hy - BONE.head], [hx + BONE.head, hy + BONE.head], [sx + sr, sy - sr]];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const pad = stroke;
  const [x0, x1, y0, y1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad];
  const box = 100, inner = 78; // figure fills 78% of the tile
  const k = inner / Math.max(x1 - x0, y1 - y0);
  const tx = box / 2 - k * (x0 + x1) / 2, ty = box / 2 - k * (y0 + y1) / 2;
  const seg = lines.map(([a, b]) => `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}">
  <rect width="${box}" height="${box}" rx="22" fill="${TILE}"/>
  <g transform="translate(${n(tx)} ${n(ty)}) scale(${n(k)})" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="${seg}" stroke-width="${stroke}"/>
    <circle cx="${n(hx)}" cy="${n(hy)}" r="${BONE.head}" fill="${PAPER}" stroke-width="${stroke}"/>
    <g transform="translate(${n(hx)} ${n(hy)}) scale(${n(FACE_K)}) translate(${n(-hx)} ${n(-hy)})" stroke-width="${n(fw)}">${face}</g>
    <path d="M${star}Z" fill="${SPARK}" stroke-width="${n(fw * 0.8)}"/>
  </g>
</svg>
`;
}

// The tray icon is only 16-32 px on screen, where the whole figure turns to mush: just the
// head, with the same ^ ^ eyes and grin, fills the tile.
function faceSvg() {
  const box = 100, hr = 33, hx = 50, hy = 50, s = hr / 8.5; // drawFace() units: a head of 8.5
  const ex = [hx - 2.6 * s, hx + 3.2 * s], ey = hy - 1.2 * s;
  const eye = (x) => arcPath(x, ey + 0.9 * s, 1.9 * s, Math.PI * 1.1, Math.PI * 1.9);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}">
  <rect width="${box}" height="${box}" rx="22" fill="${TILE}"/>
  <g stroke="${INK}" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <circle cx="${hx}" cy="${hy}" r="${hr}" fill="${PAPER}" stroke-width="8"/>
    <path d="${eye(ex[0])}${eye(ex[1])}" stroke-width="6"/>
    <path d="${arcPath(hx + 0.5 * s, hy + 2.4 * s, 3.4 * s, Math.PI * 0.12, Math.PI * 0.88, true)}" fill="${INK}" stroke-width="4"/>
  </g>
</svg>
`;
}

const big = logoSvg({ stroke: 3.4 });
const small = faceSvg();
fs.writeFileSync(path.join(ROOT, 'assets', 'logo.svg'), big);
fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
await sharp(Buffer.from(big), { density: 1200 }).resize(1024, 1024).png().toFile(path.join(ROOT, 'build', 'icon.png'));
await sharp(Buffer.from(small), { density: 400 }).resize(32, 32).png().toFile(path.join(ROOT, 'assets', 'tray.png'));
await sharp(Buffer.from(small), { density: 400 }).resize(64, 64).png().toFile(path.join(ROOT, 'assets', 'tray@2x.png'));
console.log('logo.svg, build/icon.png, assets/tray.png, assets/tray@2x.png written');
