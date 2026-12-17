// Guidance on Windows and macOS: the hidden capture page (cast.html, brain/windowcast-electron.js).
// Streams the one picked window and, 10 times a second, shrinks the newest frame to a 240x150
// grey grid of block averages for the change detector (brain/changegrid.js); on request, gives
// the whole frame. The bridge is brain/cast-preload.js.
const GW = 240, GH = 150;
const EVERY_MS = 100;
const api = window.stickyCast;

let video = null;
let timer = null;
let lastGrid = null;
const gridCanvas = new OffscreenCanvas(GW, GH);
const gctx = gridCanvas.getContext('2d', { willReadFrequently: true });
gctx.imageSmoothingEnabled = true;
gctx.imageSmoothingQuality = 'high'; // averages many source pixels per cell, as the Linux chain's bilinear2

async function open(id) {
  // The legacy desktop constraint: works in a hidden page with no click (getDisplayMedia needs one).
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: 7680, maxHeight: 4320, maxFrameRate: 10 } },
  });
  video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  await video.play();
  // The first frame can take a moment to give a size.
  for (let i = 0; i < 50 && !video.videoWidth; i++) await new Promise((r) => setTimeout(r, 50));
  if (!video.videoWidth) throw new Error('the window gave no picture');
  stream.getVideoTracks()[0]?.addEventListener('ended', () => api.ended());
  api.ready({ w: video.videoWidth, h: video.videoHeight });
  timer = setInterval(grid, EVERY_MS);
}

function grid() {
  if (!video?.videoWidth) return;
  gctx.drawImage(video, 0, 0, GW, GH);
  const px = gctx.getImageData(0, 0, GW, GH).data;
  const g = new Uint8Array(GW * GH);
  for (let i = 0, o = 0; i < g.length; i++, o += 4) g[i] = (px[o] * 77 + px[o + 1] * 150 + px[o + 2] * 29) >> 8; // luma, as GRAY8
  if (lastGrid && sameBytes(lastGrid, g)) return; // nothing moved: no message
  lastGrid = g;
  api.grid({ grid: g, w: video.videoWidth, h: video.videoHeight });
}

function sameBytes(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// The whole newest frame, RGBA rows (main turns it into BGRA). The grid sent with it becomes the
// detector's base, as the Linux helper does on "shot".
function shot(reqId) {
  if (!video?.videoWidth) return api.shot({ reqId, error: 'no frame yet' });
  const w = video.videoWidth, h = video.videoHeight;
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  api.shot({ reqId, w, h, data, grid: lastGrid });
}

api.onOpen((id) => open(id).catch((e) => api.error(String(e?.message || e))));
api.onShot(shot);
api.onStop(() => {
  clearInterval(timer);
  for (const t of video?.srcObject?.getTracks?.() || []) t.stop();
  video = null;
});
