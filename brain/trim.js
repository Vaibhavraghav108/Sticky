// Cut the plain border off a screenshot (owner 2026-12-11: "this big grey part is unnecessary,
// only the ss part should be visible"). A screenshot of a PDF viewer is mostly the viewer's flat
// grey round a white page; that grey is cut before the picture is shown or sent, so the page fills
// the view and the AI's marks are made on the same cropped picture (they stay lined up).
//
// Pure: works on raw 4-byte pixels (nativeImage.toBitmap(); BGRA or RGBA, the order does not
// matter). From each side, a line (row or column) is plain when almost all of it is the colour of
// that side's outer edge; plain lines are cut until the first line that is not. Only a clear border
// is cut: at least MIN_BAND px on a side, and the rest must stay a usable picture.
const TOL = 20;        // a channel may differ this much and still be "the same colour"
const PLAIN = 0.985;   // share of a line's (sampled) pixels that must be that colour
const MIN_BAND = 12;   // a thinner border is left alone (a window's own edge, a shadow)
const PAD = 0;         // px of the border kept round what is left (any showed as a dark frame)

function trimBox(buf, W, H) {
  if (!buf || W < 64 || H < 64 || buf.length < W * H * 4) return null;
  const px = (x, y) => { const i = (y * W + x) * 4; return [buf[i], buf[i + 1], buf[i + 2]]; };
  const near = (a, b) => Math.abs(a[0] - b[0]) <= TOL && Math.abs(a[1] - b[1]) <= TOL && Math.abs(a[2] - b[2]) <= TOL;
  const step = Math.max(1, Math.floor(Math.max(W, H) / 600)); // sample: a 4K shot stays fast
  const rowPlain = (y, ref, x0, x1) => { let n = 0, ok = 0; for (let x = x0; x < x1; x += step) { n++; if (near(px(x, y), ref)) ok++; } return ok >= n * PLAIN; };
  const colPlain = (x, ref, y0, y1) => { let n = 0, ok = 0; for (let y = y0; y < y1; y += step) { n++; if (near(px(x, y), ref)) ok++; } return ok >= n * PLAIN; };
  // The outer edge's colour: the middle of that edge (corners may be rounded or have a shadow).
  let top = 0, bottom = H, left = 0, right = W;
  const refT = px(W >> 1, 0), refB = px(W >> 1, H - 1), refL = px(0, H >> 1), refR = px(W - 1, H >> 1);
  while (top < H - 1 && rowPlain(top, refT, 0, W)) top++;
  while (bottom > top + 1 && rowPlain(bottom - 1, refB, 0, W)) bottom--;
  while (left < W - 1 && colPlain(left, refL, top, bottom)) left++;
  while (right > left + 1 && colPlain(right - 1, refR, top, bottom)) right--;
  // A band thinner than MIN_BAND is not a border: keep that side as it was.
  if (top < MIN_BAND) top = 0; else top = Math.max(0, top - PAD);
  if (left < MIN_BAND) left = 0; else left = Math.max(0, left - PAD);
  if (H - bottom < MIN_BAND) bottom = H; else bottom = Math.min(H, bottom + PAD);
  if (W - right < MIN_BAND) right = W; else right = Math.min(W, right + PAD);
  const w = right - left, h = bottom - top;
  if (w < 48 || h < 48) return null;               // all one colour: nothing to show, keep it as it is
  if (w * h > W * H * 0.94) return null;            // hardly any border: not worth a crop
  return { x: left, y: top, width: w, height: h };
}

module.exports = { trimBox };
