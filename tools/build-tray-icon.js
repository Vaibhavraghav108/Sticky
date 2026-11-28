// Builds the macOS menu bar icon: assets/trayTemplate.png (18x18) and
// assets/trayTemplate@2x.png (36x36). Black on transparent, so macOS tints it
// for light/dark menu bars (the "Template" suffix is what triggers that).
// Run: node tools/build-tray-icon.js   (no dependencies: own PNG encoder + AA rasterizer)

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Stickman on an 18x18 grid. Strokes are round-capped segments.
const STROKE = 1.5;
const HEAD = { cx: 9, cy: 3.8, r: 2.3 };
const SEGS = [
  [9, 6.1, 9, 11.2],      // body
  [4.2, 8.6, 13.8, 8.6],  // arms
  [9, 11.2, 5.4, 16.2],   // left leg
  [9, 11.2, 12.6, 16.2],  // right leg
];

function distSeg(px, py, [x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function inside(x, y) {
  if (Math.abs(Math.hypot(x - HEAD.cx, y - HEAD.cy) - HEAD.r) <= STROKE / 2) return true;
  return SEGS.some((s) => distSeg(x, y, s) <= STROKE / 2);
}

function render(size) {
  const k = size / 18, SS = 8; // supersampling per pixel
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        if (inside((x + (sx + 0.5) / SS) / k, (y + (sy + 0.5) / SS) / k)) hit++;
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o + 3] = Math.round((hit / (SS * SS)) * 255); // RGB stay 0 = black
    }
  }
  return raw;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(render(size))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = path.join(__dirname, '..', 'assets');
fs.writeFileSync(path.join(dir, 'trayTemplate.png'), png(18));
fs.writeFileSync(path.join(dir, 'trayTemplate@2x.png'), png(36));
console.log('wrote assets/trayTemplate.png and assets/trayTemplate@2x.png');
