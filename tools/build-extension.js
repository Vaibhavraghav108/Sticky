// Builds the shared part of the browser extension ("page mode", §3.8o in AGENTS.md).
//
// The extension runs the SAME engine as the desktop app (renderer/engine/*). Chrome does
// not follow symlinks out of an unpacked extension, so this copies the engine, the
// pictures/icons, the font and the recipes into extension/shared/ (git-ignored), and draws
// the toolbar icons into extension/icons/. Run it after changing the engine:
//
//   node tools/build-extension.js
//
// No dependencies (own PNG encoder, like tools/build-tray-icon.js).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const EXT = path.join(ROOT, 'extension');

// Safe delete: only a plain-named folder directly inside extension/ (owner rule: never
// rm -rf an unchecked path).
function cleanDir(name) {
  if (!/^[a-z0-9_-]+$/.test(name)) throw new Error(`bad folder name: ${name}`);
  const dir = path.resolve(EXT, name);
  if (path.dirname(dir) !== path.resolve(EXT)) throw new Error(`not inside extension/: ${dir}`);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function copy(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, dereference: true });
}

const shared = cleanDir('shared');
let files = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'renderer', 'engine'))) {
  if (!f.endsWith('.js')) continue;
  copy(path.join(ROOT, 'renderer', 'engine', f), path.join(shared, 'engine', f));
  files++;
}
copy(path.join(ROOT, 'renderer', 'assets', 'icons.js'), path.join(shared, 'assets', 'icons.js'));
// Ready-made body moves (renderer/engine/moves.js loads them on first use) + their licence.
copy(path.join(ROOT, 'renderer', 'assets', 'moves.js'), path.join(shared, 'assets', 'moves.js'));
copy(path.join(ROOT, 'renderer', 'assets', 'moves'), path.join(shared, 'assets', 'moves'));
const pics = path.join(ROOT, 'renderer', 'assets', 'pictures');
if (fs.existsSync(pics)) {
  copy(path.join(ROOT, 'renderer', 'assets', 'pictures.js'), path.join(shared, 'assets', 'pictures.js'));
  copy(pics, path.join(shared, 'assets', 'pictures'));
}
copy(path.join(ROOT, 'node_modules', '@fontsource', 'patrick-hand', 'files', 'patrick-hand-latin-400-normal.woff2'),
  path.join(shared, 'fonts', 'patrick-hand.woff2'));
copy(path.join(ROOT, 'data', 'recipes.txt'), path.join(shared, 'data', 'recipes.txt'));

// --- toolbar icons: an ink stickman on a yellow card --------------------------------
const STROKE = 1.6;
const HEAD = { cx: 9, cy: 4.6, r: 2.2 };
const SEGS = [[9, 6.8, 9, 11.4], [5, 8.4, 9, 9.4], [9, 9.4, 13.6, 6.6], [9, 11.4, 6, 15.4], [9, 11.4, 12, 15.4]];
function distSeg(px, py, [x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
const ink = (x, y) => Math.abs(Math.hypot(x - HEAD.cx, y - HEAD.cy) - HEAD.r) <= STROKE / 2 || SEGS.some((s) => distSeg(x, y, s) <= STROKE / 2);
const card = (x, y) => { // rounded square 1..17
  const r = 3.2, cx = Math.max(1 + r, Math.min(17 - r, x)), cy = Math.max(1 + r, Math.min(17 - r, y));
  return Math.hypot(x - cx, y - cy) <= r;
};
const cardEdge = (x, y) => card(x, y) && !(() => { const r = 3.2 - 0.9, cx = Math.max(1.9 + r, Math.min(16.1 - r, x)), cy = Math.max(1.9 + r, Math.min(16.1 - r, y)); return Math.hypot(x - cx, y - cy) <= r; })();
function render(size) {
  const k = size / 18, SS = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = (x + (sx + 0.5) / SS) / k, py = (y + (sy + 0.5) / SS) / k;
        if (ink(px, py) || cardEdge(px, py)) { r += 31; g += 35; b += 40; a += 255; } else if (card(px, py)) { r += 255; g += 243; b += 191; a += 255; }
      }
      const n = SS * SS, o = y * (size * 4 + 1) + 1 + x * 4;
      const al = a / n;
      raw[o] = al ? Math.round((r / n) * 255 / al) : 0; raw[o + 1] = al ? Math.round((g / n) * 255 / al) : 0; raw[o + 2] = al ? Math.round((b / n) * 255 / al) : 0; raw[o + 3] = Math.round(al);
    }
  }
  return raw;
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(render(size))), chunk('IEND', Buffer.alloc(0))]);
}
const icons = cleanDir('icons');
for (const s of [16, 32, 48, 128]) fs.writeFileSync(path.join(icons, `icon${s}.png`), png(s));

console.log(`extension/shared: ${files} engine files, icons, pictures, font, recipes; extension/icons: 4 sizes`);
