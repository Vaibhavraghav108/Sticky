// Glide to ask (docs/working/glide-ask.md): while the talk key is held, main sends the cursor
// (overlay px, polled every 16 ms). Only while the mouse (or trackpad) button is also held down
// does it count and draw a glowing trail whose tail fades out behind it (owner, 2026-12-07: just
// moving the mouse while asking must never glide). While the key is held the overlay takes the
// mouse, so that press and drag do not select or drag things in the app below.
// On release, a press that really moved is a glide: the box round the whole trail, padded, is the
// part of the screen to explain (cropped and sent like a Circle crop). The box itself is never
// drawn (owner, 2026-12-07): only the trail shows, and it fades away.
const FADE_MS = 650;          // how long a bit of tail stays lit
const GLOW = '255,196,72';    // warm gold
const PAD = 48;               // px round the trail: a glide along one line must not cut letters
const MIN_PATH = 80;          // shorter than this (px travelled) is a nudge, not a glide
const MIN_SIDE = 40;          // the trail's box must be at least this long on one side
// The box to send for a trail ([x, y] overlay px) on a W×H overlay, or null when the hold did
// not glide (an ordinary spoken question).
export function glideArea(pts, W, H) {
  if (pts.length < 2) return null;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  if (len < MIN_PATH || Math.max(x1 - x0, y1 - y0) < MIN_SIDE) return null;
  const ax = Math.max(0, x0 - PAD), ay = Math.max(0, y0 - PAD);
  return { x: ax, y: ay, w: Math.min(W, x1 + PAD) - ax, h: Math.min(H, y1 + PAD) - ay };
}

export function createGlide({ overlay }) {
  const cv = document.createElement('canvas');
  cv.id = 'glide-trail';
  cv.setAttribute('aria-hidden', 'true');
  Object.assign(cv.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483000' });
  document.body.append(cv);
  const g = cv.getContext('2d');
  let dpr = 1;
  const fit = () => {
    dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
    cv.style.width = `${innerWidth}px`; cv.style.height = `${innerHeight}px`;
  };
  fit();
  addEventListener('resize', fit);

  let active = false;
  let all = [];    // every point of this glide: [x, y]
  let comet = [];  // what is still lit: [x, y, time]
  let raf = 0;
  let pressed = false; // the mouse button is down: this part of the hold is the glide

  function draw(now) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    while (comet.length > 2 && now - comet[1][2] > FADE_MS) comet.shift();
    if (comet.length < 2) return;
    // The tail is cut into bands by age and each band is one path: one stroke never stacks on
    // itself, so its joints don't glow brighter (a stroke per segment looked beaded).
    const BANDS = 10, bands = [];
    for (let i = 1; i < comet.length; i++) {
      const k = Math.max(0, 1 - (now - comet[i][2]) / FADE_MS);
      if (k <= 0) continue;
      const b = Math.min(BANDS - 1, Math.floor(k * BANDS));
      const last = bands[bands.length - 1];
      if (last && last.b === b) last.pts.push(comet[i]);
      else bands.push({ b, k: (b + 0.5) / BANDS, pts: [comet[i - 1], comet[i]] });
    }
    g.save();
    g.lineCap = g.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      for (const { k, pts } of bands) {
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
        if (pass === 0) { // soft outer glow
          g.shadowColor = `rgba(${GLOW},${0.9 * k})`; g.shadowBlur = 30;
          g.strokeStyle = `rgba(${GLOW},${0.6 * k})`; g.lineWidth = 5 + 11 * k;
        } else {          // hot core
          g.shadowBlur = 0;
          g.strokeStyle = `rgba(255,${(235 + 20 * k) | 0},${(180 + 60 * k) | 0},${k})`; g.lineWidth = 1.5 + 2.5 * k;
        }
        g.stroke();
      }
    }
    const head = comet[comet.length - 1];
    if (active && now - head[2] < FADE_MS) { // the bright tip at the cursor
      const k = 1 - (now - head[2]) / FADE_MS;
      g.shadowColor = `rgba(${GLOW},1)`; g.shadowBlur = 26; g.fillStyle = `rgba(255,250,225,${k})`;
      g.beginPath(); g.arc(head[0], head[1], 4.5, 0, 7); g.fill();
    }
    g.restore();
  }
  function frame() {
    const now = performance.now();
    draw(now);
    const lit = comet.length >= 2 && now - comet[comet.length - 1][2] < FADE_MS;
    raf = active || lit ? requestAnimationFrame(frame) : 0;
    if (!raf) { comet = []; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); }
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  function add(p) {
    if (!active || !pressed) return;
    all.push([p.x, p.y]);
    comet.push([p.x, p.y, performance.now()]);
    kick();
  }
  overlay.onGlide?.(add);
  // The press is read on the overlay (main cannot see mouse buttons on Wayland), in the capture
  // phase so the stickman, the chat or the board never treat it as their own tap or drag. A new
  // press during the same hold starts the glide again.
  addEventListener('pointerdown', (e) => {
    if (!active || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    pressed = true; all = []; comet = [];
    add({ x: e.clientX, y: e.clientY });
  }, true);
  const lift = (e) => { if (!active || !pressed) return; e.stopPropagation(); pressed = false; };
  addEventListener('pointerup', lift, true);
  addEventListener('pointercancel', lift, true);


  return {
    start() { active = true; pressed = false; all = []; comet = []; },
    // Ends the glide; the tail finishes fading on its own. → { area, trail } or null.
    stop() {
      if (!active) return null;
      active = false;
      pressed = false;
      kick();
      const area = glideArea(all, innerWidth, innerHeight);
      return area ? { area, trail: all.slice() } : null;
    },
    // While the key is held and while the trail is drawn the overlay covers the screen: Linux
    // clips drawing to the window's shape, and the press that starts a glide must land on Sticky,
    // not select text in the app below.
    busy: () => active || raf !== 0,
    hide() { active = false; comet = []; kick(); },
    feed: (p) => { pressed = true; add(p); }, // test runs (SHOT_GLIDE): points as if pressed and polled
  };
}
