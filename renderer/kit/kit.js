// The animation kit (D-032): Claude-written (Sonnet, 2026-12-08) and patched once for kit v2 (clear,
// text avoidance, glows per step, pause); the scripts that did it were removed 2026-12-16 (Git history).
// From here on this file is the maintained copy: edit it here. API: renderer/kit/kit-spec.md.
// It runs ONLY inside renderer/kitcard.html (a sandboxed iframe), never in the overlay or Node.

(function () {
  'use strict';

  const K = (window.K = window.K || {});

  const W = 1280;
  const H = 720;
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const BG = '#f7f5f0';
  const INK = '#1f2937';
  const PALETTE = {
    blue: '#2f6fde', red: '#e0453a', green: '#1f9d55', orange: '#e8590c', purple: '#7c4dff',
    teal: '#0f9d9a', yellow: '#f2b705', pink: '#e64980', grey: '#4b5563', gray: '#4b5563',
    ink: INK, white: '#ffffff', bg: BG
  };
  K.palette = PALETTE;

  /* ---------------------------------------------------------------- utilities */

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, p) => a + (b - a) * p;

  function num(v, d) {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) ? n : d;
  }
  function str(v) {
    if (v === null || v === undefined) return '';
    try { return String(v).slice(0, 2000); } catch (e) { return ''; }
  }
  const obj = (o) => (o && typeof o === 'object' ? o : {});
  const warn = (...a) => { try { console.warn('K:', ...a); } catch (e) { /* ignore */ } };
  const done = (v) => Promise.resolve(v);

  function index(i, n, what) {
    const k = Math.round(num(i, NaN));
    if (!(k >= 0 && k < n)) { warn('bad index for ' + what, i); return -1; }
    return k;
  }
  function fmt(v) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
    }
    return str(v);
  }

  /* ---------------------------------------------------------------- colour and easing */

  // K.color(name, fallback): palette name or any CSS colour -> CSS colour string.
  K.color = function (name, fallback) {
    const pick = typeof name === 'string' && name ? name : (typeof fallback === 'string' && fallback ? fallback : 'ink');
    return has(PALETTE, pick) ? PALETTE[pick] : pick;
  };

  let scratch = null;
  const rgbCache = new Map();
  function rgb(color) {
    const css = K.color(color);
    if (rgbCache.has(css)) return rgbCache.get(css);
    if (!scratch) scratch = document.createElement('canvas').getContext('2d');
    scratch.fillStyle = INK;
    scratch.fillStyle = css;
    const v = String(scratch.fillStyle);
    let out = [31, 41, 55];
    if (v.charAt(0) === '#') {
      out = [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
    } else if (v.indexOf('rgb') === 0) {
      const m = v.match(/[\d.]+/g);
      if (m && m.length >= 3) out = [+m[0], +m[1], +m[2]];
    }
    if (rgbCache.size > 300) rgbCache.clear();
    rgbCache.set(css, out);
    return out;
  }
  // K.rgba(color, a): any colour with the given opacity.
  K.rgba = function (color, a) {
    const c = rgb(color);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(num(a, 1), 0, 1) + ')';
  };
  // A pale, opaque version of a colour (mixed with white); amount 0..1.
  function tint(color, amount) {
    const c = rgb(color);
    const m = (v) => Math.round(255 + (v - 255) * amount);
    return 'rgb(' + m(c[0]) + ',' + m(c[1]) + ',' + m(c[2]) + ')';
  }
  const textOn = (color) => {
    const c = rgb(color);
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] > 160 ? INK : '#ffffff';
  };

  // K.ease: easing functions mapping progress 0..1 to eased value.
  const E = {
    linear: (p) => p,
    in: (p) => p * p * p,
    out: (p) => 1 - Math.pow(1 - p, 3),
    inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    back: (p) => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2),
    elastic: (p) => (p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * (2 * Math.PI / 3)) + 1)
  };
  K.ease = E;

  /* ---------------------------------------------------------------- stage and clock */

  let canvas = null;
  let ctx = null;
  let dpr = 1;
  let clock = 0;
  K._rate = 1; // how fast the kit's clock runs: 1 normally; Next and Back fast-forward a step (I-168)
  let lastStamp = null;
  let lessonStart = 0;
  let lessonCalled = false;
  let title = '';
  let titleStart = 0;
  let nodes = [];
  let order = 0;
  let tweens = [];
  let timers = [];
  K.t = 0;

  function ensureStage() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    dpr = clamp(num(window.devicePixelRatio, 1), 1, 4);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.cssText = 'display:block;margin:0 auto;width:min(' + W + 'px,100vw,177.78vh);height:auto;background:' + BG;
    ctx = canvas.getContext('2d');
    const attach = () => {
      if (!document.body || canvas.parentNode) return;
      document.body.style.margin = '0';
      document.body.style.background = BG;
      document.body.appendChild(canvas);
    };
    if (document.body) attach();
    else document.addEventListener('DOMContentLoaded', attach);
    window.requestAnimationFrame(frame);
  }

  function frame(stamp) {
    window.requestAnimationFrame(frame);
    if (lastStamp === null) lastStamp = stamp;
    const dt = K.paused ? 0 : clamp(stamp - lastStamp, 0, 100) * (K._rate || 1) * MOTION.pace; // v2: K.paused freezes tweens and waits; K._rate fast-forwards (Next, Back: I-168)
    lastStamp = stamp;
    clock += dt;
    K.t = (clock - lessonStart) / 1000;
    stepTweens();
    stepTimers();
    for (const n of nodes.slice()) {
      if (n._update) {
        try { n._update(dt / 1000, n); } catch (e) { if (!n._warned) { n._warned = true; warn(e); } }
      }
    }
    render();
  }

  function stepTweens() {
    const finished = [];
    for (const tw of tweens) {
      const p = clamp((clock - tw.start) / tw.dur, 0, 1);
      for (const k of tw.keys) {
        try { tw.obj[k] = p >= 1 ? tw.to[k] : tw.from[k] + (tw.to[k] - tw.from[k]) * tw.ease(p); } catch (e) { /* read-only */ }
      }
      if (p >= 1) finished.push(tw);
    }
    if (finished.length) {
      tweens = tweens.filter((tw) => finished.indexOf(tw) < 0);
      finished.forEach((tw) => tw.resolve(tw.obj));
    }
  }

  function stepTimers() {
    const due = timers.filter((tm) => tm.at <= clock);
    if (!due.length) return;
    timers = timers.filter((tm) => tm.at > clock);
    due.sort((a, b) => a.at - b.at).forEach((tm) => tm.resolve());
  }

  K.wait = function (ms) {
    ensureStage();
    return new Promise((resolve) => timers.push({ at: clock + clamp(num(ms, 0), 0, 600000), resolve }));
  };

  K.tween = function (target, props, ms, ease) {
    ensureStage();
    if (!target || (typeof target !== 'object' && typeof target !== 'function') || !props || typeof props !== 'object') {
      warn('tween needs an object and props');
      return done(target);
    }
    const dur = clamp(num(ms, 600), 0, 600000);
    const fn = typeof ease === 'function' ? ease : (typeof ease === 'string' && has(E, ease) ? E[ease] : E.inOut);
    const keys = [];
    const from = {};
    const to = {};
    for (const k of Object.keys(props)) {
      const v = num(props[k], NaN);
      if (!Number.isFinite(v)) continue;
      keys.push(k);
      from[k] = num(target[k], v);
      to[k] = v;
    }
    // A newer tween takes over the same properties; emptied tweens finish at once.
    tweens = tweens.filter((tw) => {
      if (tw.obj !== target) return true;
      tw.keys = tw.keys.filter((k) => keys.indexOf(k) < 0);
      if (tw.keys.length) return true;
      tw.resolve(target);
      return false;
    });
    if (dur === 0 || !keys.length) {
      keys.forEach((k) => { try { target[k] = to[k]; } catch (e) { /* read-only */ } });
      return done(target);
    }
    return new Promise((resolve) => tweens.push({ obj: target, keys, from, to, start: clock, dur, ease: fn, resolve }));
  };

  /* ---------------------------------------------------------------- drawing helpers */

  // K.roundRect(ctx, x, y, w, h, r): begins a rounded rectangle path.
  function roundRect(c, x, y, w, h, r) {
    w = Math.max(0, w);
    h = Math.max(0, h);
    r = clamp(r, 0, Math.min(w, h) / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  K.roundRect = roundRect;

  const TEXT_K = 1.35;
  const font = (size, bold) => (bold ? '700 ' : '400 ') + size + 'px ' + FONT;

  function wrap(c, text, maxW) {
    const out = [];
    for (const para of str(text).split('\n')) {
      let line = '';
      for (let word of para.split(/\s+/).filter(Boolean)) {
        const test = line ? line + ' ' + word : word;
        if (c.measureText(test).width <= maxW) { line = test; continue; }
        if (line) out.push(line);
        // A word a little too wide stays whole and runs slightly past the margin: "shad / ow" in a
        // narrow box read worse than a word over its padding (UI review R-2). Only a much longer one
        // (a URL, a long formula) is cut.
        while (word.length > 1 && c.measureText(word).width > maxW * 1.6) {
          let k = word.length - 1;
          while (k > 1 && c.measureText(word.slice(0, k)).width > maxW) k--;
          out.push(word.slice(0, k));
          word = word.slice(k);
        }
        line = word;
      }
      out.push(line);
    }
    return out;
  }

  const fitCache = new Map();
  // Wraps text into at most maxLines, shrinking the font (then adding an ellipsis) as needed.
  function fit(text, maxW, maxLines, size, bold, minSize, raw) {
    ensureStage();
    // The card shows the 1280-wide canvas at about 0.7 on a 1920 screen, so 18 px labels read as
    // 12 px and box subtitles as 10 (bench judge 2026-12-09: "text tiny"). Text under 24 px is
    // drawn 1.35x bigger (1.25 until the auto-fit round, 2026-12-09); the width limits stay, so long text still wraps or shrinks to fit.
    if (size < 24 && !raw) { size = Math.round(size * TEXT_K); minSize = Math.round(minSize * TEXT_K); }
    const key = [text, maxW, maxLines, size, bold, minSize, !!raw].join('|');
    const hit = fitCache.get(key);
    if (hit) return hit;
    ctx.save();
    let s = size;
    let lines;
    for (;;) {
      ctx.font = font(s, bold);
      lines = wrap(ctx, text, maxW);
      const brokenWord = str(text).split(/\s+/).some((w) => ctx.measureText(w).width > maxW);
      if ((lines.length <= maxLines && !brokenWord) || s <= minSize) break;
      s -= 1;
    }
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      let last = lines[maxLines - 1];
      while (last.length && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    const width = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
    ctx.restore();
    const res = { lines, size: s, width, lh: Math.round(s * 1.25) };
    if (fitCache.size > 600) fitCache.clear();
    fitCache.set(key, res);
    return res;
  }

  // v2: text avoidance. `placed` holds this frame's text rectangles in canvas px (null = off:
  // chrome, bubbles). inLabel > 0 while drawLabel draws its own text (it moves pill and text).
  let placed = null;
  let inLabel = 0;
  const TOP_BAND = 70, BOTTOM_BAND = 92;
  function toCanvas(c, x, y, w, h) {
    const m = c.getTransform();
    const pts = [[x, y], [x + w, y + h]].map(([px, py]) => [(m.a * px + m.c * py + m.e) / dpr, (m.b * px + m.d * py + m.f) / dpr]);
    const x0 = Math.min(pts[0][0], pts[1][0]), y0 = Math.min(pts[0][1], pts[1][1]);
    return { x: x0, y: y0, w: Math.abs(pts[1][0] - pts[0][0]), h: Math.abs(pts[1][1] - pts[0][1]), k: Math.abs(m.d) / dpr || 1 };
  }
  const hits = (a, b) => a.x < b.x + b.w + 2 && b.x < a.x + a.w + 2 && a.y < b.y + b.h + 2 && b.y < a.y + a.h + 2;
  const freeAt = (r) => r.y >= TOP_BAND && r.y + r.h <= H - BOTTOM_BAND && !placed.some((p) => hits(r, p));
  // How far (canvas px, down positive) to move rect r so it overlaps no placed text; 0 if none fits.
  function avoid(r) {
    if (!placed || r.w <= 0 || r.h <= 0) return 0;
    const clash = placed.some((p) => hits(r, p)) || (r.y < TOP_BAND && r.y + r.h > TOP_BAND - 40) || r.y + r.h > H - BOTTOM_BAND;
    if (!clash) return 0;
    const stepPx = Math.max(6, r.h / 2);
    for (let i = 1; i <= 24; i++) {
      for (const dir of [1, -1]) {
        const dy = dir * i * stepPx;
        if (freeAt({ ...r, y: r.y + dy })) return dy;
      }
    }
    return 0;
  }
  function textRect(c, f, x, y, align) {
    const h = f.lines.length * f.lh;
    const left = align === 'left' ? x : align === 'right' ? x - f.width : x - f.width / 2;
    return toCanvas(c, left, y - h / 2, f.width, h);
  }

  // Draws fitted lines centred vertically on y.
  function lines(c, f, x, y, color, bold, align) {
    if (placed && !inLabel && f && f.lines && f.lines.length) {
      const r = textRect(c, f, x, y, align || 'center');
      const dy = avoid(r);
      if (dy) y += dy / r.k;
      placed.push({ ...r, y: r.y + dy });
    }
    c.font = font(f.size, bold);
    c.fillStyle = color;
    c.textAlign = align || 'center';
    c.textBaseline = 'middle';
    f.lines.forEach((l, i) => c.fillText(l, x, y + (i - (f.lines.length - 1) / 2) * f.lh));
  }

  // K.drawLabel(ctx, text, x, y, opts): text in a pill, vertically centred on y.
  // opts: size 20, color 'ink', bg '#fff' (false = none), border colour, bold, align
  // 'center'|'left'|'right' (which part of the pill sits at x), maxWidth 360, padX, padY.
  // Returns the pill's rectangle {x, y, w, h}.
  K.drawLabel = function (c, text, x, y, opts) {
    const o = obj(opts);
    const s = str(text);
    x = num(x, 0);
    y = num(y, 0);
    if (!c || !s) return { x, y, w: 0, h: 0 };
    const size = clamp(num(o.size, 20), 6, 120);
    const bold = !!o.bold;
    const padX = num(o.padX, 10);
    const padY = num(o.padY, 5);
    const f = fit(s, clamp(num(o.maxWidth, 360), 20, 1200), 4, size, bold, Math.min(size, 12));
    const w = f.width + padX * 2;
    const h = f.lines.length * f.lh + padY * 2;
    const left = o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2;
    let top = y - h / 2;
    if (placed && !inLabel) { // v2: the pill and its text move together
      const r = toCanvas(c, left, top, w, h);
      const dy = avoid(r);
      if (dy) { y += dy / r.k; top += dy / r.k; }
      placed.push({ ...r, y: r.y + dy });
    }
    inLabel++;
    c.save();
    if (o.bg !== false && o.bg !== null) {
      roundRect(c, left, top, w, h, Math.min(h / 2, 14));
      c.fillStyle = K.color(o.bg, 'white');
      c.fill();
      if (o.border) {
        c.lineWidth = 2;
        c.setLineDash([]);
        c.strokeStyle = K.color(o.border);
        c.stroke();
      }
    }
    lines(c, f, left + w / 2, y + 1, K.color(o.color, 'ink'), bold, 'center');
    c.restore();
    inLabel--;
    return { x: left, y: top, w, h };
  };

  // K.leader(ctx, from, to, text, opts): a dot on `from` [x,y], a line to `to` [x,y] and a label there.
  // The label extends away from `from`. opts: color 'ink', size 18, progress 0..1, align, bold,
  // maxWidth. Returns the label rectangle.
  K.leader = function (c, from, to, text, opts) {
    const o = obj(opts);
    if (!c || !Array.isArray(from) || !Array.isArray(to)) return { x: 0, y: 0, w: 0, h: 0 };
    const x0 = num(from[0], 0);
    const y0 = num(from[1], 0);
    const x1 = num(to[0], 0);
    const y1 = num(to[1], 0);
    const p = clamp(num(o.progress, 1), 0, 1);
    const col = K.color(o.color, 'ink');
    c.save();
    c.strokeStyle = col;
    c.fillStyle = col;
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.setLineDash([]);
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(lerp(x0, x1, p), lerp(y0, y1, p));
    c.stroke();
    c.beginPath();
    c.arc(x0, y0, 4, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha *= clamp((p - 0.5) * 2, 0, 1);
    const align = o.align || (Math.abs(x1 - x0) < 20 ? 'center' : x1 > x0 ? 'left' : 'right');
    const rect = K.drawLabel(c, text, x1, y1, {
      size: num(o.size, 18), color: o.textColor || 'ink', border: col, align, bold: o.bold, maxWidth: o.maxWidth
    });
    c.restore();
    return rect;
  };

  function softShadow(c) {
    c.shadowColor = 'rgba(31,41,55,0.13)';
    c.shadowBlur = 14;
    c.shadowOffsetY = 4;
  }
  function noShadow(c) {
    c.shadowColor = 'rgba(0,0,0,0)';
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
  }

  /* ---------------------------------------------------------------- nodes */

  const isNode = (v) => !!(v && v._isNode === true);

  const NodeProto = {
    _isNode: true,
    show(ms) {
      if (this._dying) return done(this);
      this._pending = null; // an explicit show replaces a staggered entrance still waiting
      const d = num(ms, MOTION.show);
      // Draw-on (2026-12-16): coming from hidden, `_ink` runs 0 → 1 so parts that use it (boxes
      // trace their outline, text writes on left to right) look drawn rather than faded in.
      if (this._a < 0.05) { this._ink = 0; K.tween(this, { _ink: 1 }, Math.max(d * 2, 520), 'out'); }
      if (this._onShow) this._onShow(this);
      return Promise.all([
        K.tween(this, { _a: 1 }, Math.min(d, 300), 'out'),
        K.tween(this, { _s: 1 }, d, MOTION.pop)
      ]).then(() => this);
    },
    hide(ms) {
      this._pending = null; // hidden before its staggered entrance: it must not pop back in
      const d = num(ms, 250);
      return Promise.all([
        K.tween(this, { _a: 0 }, d, 'inOut'),
        K.tween(this, { _s: 0.85 }, d, 'inOut')
      ]).then(() => this);
    },
    moveTo(x, y, ms) {
      return K.tween(this, { x: clamp(num(x, this.x), 0, W), y: clamp(num(y, this.y), 0, H) }, num(ms, 600), 'inOut');
    },
    pulse() {
      focusOn(this, 'emph');
      this._pu = 0;
      return K.tween(this, { _pu: 1 }, 450, 'linear').then(() => this);
    },
    glow(on, color) {
      const flag = on === undefined ? true : !!on;
      if (flag) focusOn(this, 'emph');
      if (color) this._glowColor = color;
      K.tween(this, { _glow: flag ? 1 : 0 }, 300, 'out');
      return this;
    },
    say(text, ms) {
      const dur = clamp(num(ms, 2500), 0, 60000);
      const s = str(text);
      if (!s || this._dying) return done(this);
      this._say = { text: s, start: clock, dur };
      return K.wait(dur).then(() => this);
    },
    remove(ms) {
      this._dying = true;
      return this.hide(ms).then(() => {
        this._say = null;
        this._update = null;
        nodes = nodes.filter((n) => n !== this);
        return this;
      });
    },
    at(side) {
      let p = null;
      if (this._anchor) p = this._anchor(side, this);
      if (!p) {
        const b = this._box();
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        p = side === 'top' ? [cx, b.y]
          : side === 'bottom' ? [cx, b.y + b.h]
            : side === 'left' ? [b.x, cy]
              : side === 'right' ? [b.x + b.w, cy]
                : [cx, cy];
      }
      return [this.x + p[0] * this.scale, this.y + p[1] * this.scale];
    },
    // Local (unscaled) bounding box relative to x, y.
    _box() {
      let b = null;
      if (this._bounds) { try { b = this._bounds(this); } catch (e) { b = null; } }
      return b || { x: -this._w / 2, y: -this._h / 2, w: this._w, h: this._h };
    }
  };

  // K.node(drawFn, opts): the base maker for every part. drawFn(ctx, t, node) runs each frame with
  // the origin at node.x, node.y and scale and alpha applied (multiply ctx.globalAlpha, don't set it).
  // opts: x, y, scale, alpha, color, hidden, z (drawing order, then creation order),
  // w, h (size centred on the origin) or bounds(node) -> {x,y,w,h} local; anchor(side, node) -> local
  // [x,y] or null; edge(node) -> local rect arrows attach to; update(dt s, node); onShow(node);
  // pop (false = no scale-in); glowShape 'rect'|'circle'|'none'; glowBounds(node) -> local rect.
  K.node = function (drawFn, opts) {
    ensureStage();
    const o = obj(opts);
    const n = Object.create(NodeProto);
    n.x = clamp(num(o.x, W / 2), 0, W);
    n.y = clamp(num(o.y, H / 2), 0, H);
    n.scale = clamp(num(o.scale, 1), 0, 20);
    n.alpha = clamp(num(o.alpha, 1), 0, 1);
    n.color = typeof o.color === 'string' ? o.color : 'ink';
    n.z = num(o.z, 0);
    n._order = order++;
    n._draw = typeof drawFn === 'function' ? drawFn : null;
    n._w = Math.max(0, num(o.w, 100));
    n._h = Math.max(0, num(o.h, 100));
    n._bounds = typeof o.bounds === 'function' ? o.bounds : null;
    n._anchor = typeof o.anchor === 'function' ? o.anchor : null;
    n._edge = typeof o.edge === 'function' ? o.edge : null;
    n._update = typeof o.update === 'function' ? o.update : null;
    n._onShow = typeof o.onShow === 'function' ? o.onShow : null;
    n._pop = o.pop !== false;
    n._glowShape = o.glowShape || 'rect';
    n._glowBounds = typeof o.glowBounds === 'function' ? o.glowBounds : null;
    n._glowColor = null;
    n._glow = 0;
    n._a = 0;
    n._s = 0.8;
    n._pu = 1;
    n._say = null;
    n._dying = false;
    n._ink = 1;
    n._pending = null;
    nodes.push(n);
    // Staggered entrances (2026-12-16): parts a step makes in one go used to pop in the same
    // frame. Now each waits a beat after the one before (STAGGER ms, at most STAGGER_MAX in all),
    // so a scene builds up in the order the lesson wrote it. Moving things (packets) and the 3D
    // placeholder opt out with stagger: false. The kit clock drives it, so Next/Back fast-forward it.
    let delay = 0;
    if (o.stagger !== false) {
      if (burst.at !== clock) { burst.at = clock; burst.n = 0; }
      delay = Math.min(burst.n * MOTION.stagger, MOTION.staggerMax);
      burst.n++;
    }
    if (!o.hidden) {
      if (delay > 0) {
        const token = {};
        n._pending = token;
        // NodeProto.show, not n.show: K.math, K.picture and K.model3d replace n.show with their own
        // verb (next formula, draw a part), so a late entrance through n.show() loaded an empty
        // formula or waited for a part named '' and the node never appeared (2026-12-17).
        timers.push({ at: clock + delay, resolve: () => { if (n._pending === token && !n._dying) NodeProto.show.call(n); } });
      } else NodeProto.show.call(n);
    }
    timers.push({ at: clock + delay + 350, resolve: () => focusOn(n, 'new') }); // where it settled
    return n;
  };
  const burst = { at: -1, n: 0 };

  // How the drawing moves for the learner's age group (2026-12-16; the app reads it from what they
  // typed, brain/audience.js ageOf, and sends it at init). The default is every adult's lesson:
  // unchanged. kid: springy entrances, a little slower, confetti when the lesson is done.
  // senior: calm entrances with no overshoot, slower, more time between parts. teen: only the
  // words change (the AGE line in the prompt). pace scales the kit's whole clock.
  const MOTIONS = {
    default: { pace: 1, show: 250, pop: 'back', stagger: 90, staggerMax: 540, confetti: false },
    kid: { pace: 0.9, show: 520, pop: 'elastic', stagger: 120, staggerMax: 720, confetti: true },
    senior: { pace: 0.75, show: 420, pop: 'out', stagger: 170, staggerMax: 900, confetti: false },
  };
  let MOTION = MOTIONS.default;
  K._style = function (name) {
    MOTION = MOTIONS[name] || MOTIONS.default;
    K.style = has(MOTIONS, name) ? name : 'default';
    return K;
  };

  // The teacher points at what a step changes (2026-12-09): the first parts a step makes, and any
  // part it pulses, glows or rings, are reported to the app (K._focus, set by the card page) as a
  // point on the canvas as shown (after the auto-fit zoom). Not while fast-forwarding.
  K._focus = null;
  let focusN = 0, focusAt = -1e9;
  function focusOn(n, why) {
    if (!K._focus || (K._rate || 1) > 2 || !n || n._dying || n._noFit || n._model3d) return;
    if (why === 'new' && focusN >= 2) return;
    if (clock - focusAt < 1200) return;
    const a = clamp(num(n.alpha, 1), 0, 1) * clamp(n._a, 0, 1);
    if (a < 0.2 && why === 'new') return;
    const b = n._box();
    const sc = num(n.scale, 1);
    if (!(b.w > 0 && b.h > 0)) return;
    focusAt = clock;
    focusN++;
    const x = n.x + (b.x + b.w / 2) * sc, y = n.y + (b.y + b.h / 2) * sc;
    try { K._focus(cam.x + x * cam.s, cam.y + y * cam.s); } catch (e) { /* the page is gone */ }
  }

  function glowColorOf(n) {
    const c = n._glowColor || n.color;
    return !c || c === 'ink' ? 'yellow' : c;
  }

  function drawGlow(n, b) {
    if (n._glow <= 0.01 || n._glowShape === 'none') return;
    const col = glowColorOf(n);
    const g = n._glowBounds ? n._glowBounds(n) : b;
    ctx.save();
    const base = ctx.globalAlpha * n._glow * (0.85 + 0.15 * Math.sin(K.t * 4));
    if (n._glowShape === 'circle') {
      const r = Math.max(g.w, g.h) / 2 + 26;
      const cx = g.x + g.w / 2;
      const cy = g.y + g.h / 2;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.35, cx, cy, r);
      grad.addColorStop(0, K.rgba(col, 0.55));
      grad.addColorStop(1, K.rgba(col, 0));
      ctx.globalAlpha = base;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = K.color(col);
      ctx.lineWidth = 3.5;
      for (let i = 1; i <= 8; i++) {
        ctx.globalAlpha = base * 0.36 * (1 - i / 9);
        roundRect(ctx, g.x - i * 2.2, g.y - i * 2.2, g.w + i * 4.4, g.h + i * 4.4, 16 + i * 2.2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function resetStyle() {
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.font = font(20, false);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.setLineDash([]);
    noShadow(ctx);
  }

  function drawNode(n) {
    const a = clamp(num(n.alpha, 1), 0, 1) * clamp(n._a, 0, 1);
    const sc = num(n.scale, 1);
    if (a <= 0.003 || sc <= 0.001) return;
    n._fitMore = null; // refilled while it draws (fitMore), read by the next frame's fitCamera
    ctx.save();
    try {
      const b = n._box();
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const k = (n._pop ? n._s : 1) * (1 + 0.12 * Math.sin(Math.PI * clamp(n._pu, 0, 1)));
      ctx.translate(num(n.x, 0), num(n.y, 0));
      ctx.scale(sc, sc);
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
      ctx.globalAlpha = a;
      resetStyle();
      drawGlow(n, b);
      ctx.fillStyle = K.color(n.color);
      if (n._draw) n._draw(ctx, K.t, n);
    } catch (e) {
      if (!n._warned) { n._warned = true; warn('draw failed', e); }
    }
    ctx.restore();
  }

  function drawBubble(n) {
    const s = n._say;
    if (!s || n._pending) return; // its part has not come in yet (staggered entrance)
    const age = clock - s.start;
    if (age >= s.dur) { n._say = null; return; }
    const a = clamp(Math.min(age / 200, (s.dur - age) / 200), 0, 1);
    const f = fit(s.text, 270, 4, 18, false, 13);
    const w = f.width + 28;
    const h = f.lines.length * f.lh + 18;
    // What is on screen, in canvas units (the auto-fit zoom can push the canvas edge off it).
    const vx0 = -cam.x / cam.s, vx1 = (W - cam.x) / cam.s, vy0 = (70 - cam.y) / cam.s, vy1 = (H - cam.y) / cam.s;
    let anchor = n.at('top');
    let below = false;
    if (anchor[1] - h - 14 < vy0 + 6) { anchor = n.at('bottom'); below = true; }
    const ax = clamp(anchor[0], vx0 + 16, vx1 - 16);
    const ay = clamp(anchor[1], vy0 + 4, vy1 - 4);
    const left = clamp(ax - w / 2, vx0 + 8, vx1 - 8 - w);
    const top = clamp(below ? ay + 14 : ay - 14 - h, vy0 + 6, vy1 - 6 - h);
    const k = 0.8 + 0.2 * E.back(clamp(age / 250, 0, 1));
    ctx.save();
    resetStyle();
    ctx.globalAlpha = a;
    ctx.translate(ax, ay);
    ctx.scale(k, k);
    ctx.translate(-ax, -ay);
    softShadow(ctx);
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, left, top, w, h, 14);
    ctx.fill();
    noShadow(ctx);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    const tx = clamp(ax, left + 18, left + w - 18);
    const edge = below ? top : top + h;
    const tip = below ? edge - 10 : edge + 10;
    ctx.beginPath();
    ctx.moveTo(tx - 9, edge);
    ctx.lineTo(tx, tip);
    ctx.lineTo(tx + 9, edge);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(tx - 7.5, edge - (below ? -0.5 : 2.5), 15, 2);
    lines(ctx, f, left + w / 2, top + h / 2 + 1, INK, false);
    ctx.restore();
  }

  /* ---------------------------------------------------------------- lesson, steps, chrome */

  const queue = [];
  let running = false;
  let ended = false;
  let total = 0;
  let current = 0;
  const chrome = { mix: 1, dot: 0 };
  let caption = '';
  let oldCaption = '';

  K.lesson = function (opts) {
    ensureStage();
    const o = typeof opts === 'string' ? { title: opts } : obj(opts);
    title = str(o.title);
    if (!lessonCalled) {
      lessonCalled = true;
      lessonStart = clock;
      titleStart = clock;
      K.t = 0;
      window.__done = false;
    } else {
      warn('lesson() called more than once');
    }
    return K;
  };

  // The app hides the caption bar while the stickman runs across it (K._captionHold).
  const capHold = { a: 1 };
  K._captionHold = function (on) { K.tween(capHold, { a: on ? 0 : 1 }, on ? 120 : 300, 'inOut'); };
  function setCaption(text) {
    if (text === caption) return;
    oldCaption = caption;
    caption = text;
    chrome.mix = 0;
    K.tween(chrome, { mix: 1 }, 350, 'inOut');
  }

  async function run() {
    for (;;) {
      while (queue.length) {
        const s = queue.shift();
        current++;
        setCaption(s.caption);
        focusN = 0;
        for (const n of nodes) if (n._glow > 0.01) n.glow(false); // v2: emphasis is for one step
        K.tween(chrome, { dot: current - 1 }, 350, 'inOut');
        await K.wait(300);
        try {
          if (typeof s.fn === 'function') await s.fn();
          else await K.wait(1500);
        } catch (e) {
          warn('step failed', e);
        }
      }
      if (!ended) break;
      if (MOTION.confetti && !confettiDone) { confettiDone = true; confetti(); }
      await K.wait(1500);
      if (!queue.length) { window.__done = true; break; }
    }
    running = false;
  }

  // A child's lesson ends with a burst of confetti from the top (kid style only): decoration, not
  // in the auto-fit, not reported to the teacher, gone after about 2.5 s.
  let confettiDone = false;
  function confetti() {
    const cols = ['red', 'blue', 'green', 'orange', 'purple', 'yellow', 'pink', 'teal'];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const bits = Array.from({ length: 70 }, () => ({
      x: 80 + rnd() * (W - 160), y: 60 - rnd() * 120, vx: (rnd() - 0.5) * 160, vy: 60 + rnd() * 140,
      r: rnd() * Math.PI * 2, vr: (rnd() - 0.5) * 9, w: 7 + rnd() * 7, h: 4 + rnd() * 4, c: cols[Math.floor(rnd() * cols.length)]
    }));
    const st = { age: 0 };
    const n = K.node((c) => {
      const fade = clamp((2.6 - st.age) / 0.6, 0, 1);
      c.globalAlpha *= fade;
      for (const b of bits) {
        c.save();
        c.translate(b.x, b.y);
        c.rotate(b.r);
        c.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(b.r * 1.7))); // tumbling: a flat piece turning over
        c.fillStyle = K.color(b.c);
        c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        c.restore();
      }
    }, {
      x: 0, y: 0, z: 50, pop: false, glowShape: 'none', stagger: false, bounds: () => ({ x: 0, y: 0, w: 1, h: 1 }),
      update: (dt) => {
        st.age += dt;
        for (const b of bits) { b.vy += 260 * dt; b.vx *= 0.99; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt; }
        if (st.age > 2.6 && !n._dying) n.remove(0);
      }
    });
    n._noFit = true;
  }

  function kick() {
    if (running) return;
    running = true;
    Promise.resolve().then(run);
  }

  K.step = function (text, fn) {
    ensureStage();
    if (typeof text === 'function' && fn === undefined) { fn = text; text = ''; }
    queue.push({ caption: str(text), fn });
    total++;
    window.__done = false;
    kick();
    return K;
  };

  // v2: K.clear({ keep: [nodes], ms }) or K.clear([nodes]): remove everything else (fades, ms 400).
  K.clear = function (opts) {
    const o = Array.isArray(opts) ? { keep: opts } : obj(opts);
    const keep = new Set((Array.isArray(o.keep) ? o.keep : []).filter(Boolean));
    for (const n of [...keep]) if (n && Array.isArray(n._family)) n._family.forEach((f) => keep.add(f)); // a kept diagram keeps its parts
    const ms = clamp(num(o.ms, 400), 0, 3000);
    // Newest first, a beat apart (2026-12-16; 30 ms each, 240 ms at most), so the old scene is
    // swept away rather than blinking out. Each is marked dying at once, so nothing acts on it.
    const gone = nodes.filter((n) => !keep.has(n) && !n._dying).sort((a, b) => b._order - a._order);
    return Promise.all(gone.map((n, i) => {
      const lag = ms ? Math.min(i * 30, 240) : 0;
      n._dying = true;
      n._pending = null;
      return (lag ? K.wait(lag) : Promise.resolve()).then(() => n.remove(ms));
    })).then(() => K);
  };

  K.end = function () {
    ensureStage();
    ended = true;
    kick();
    return K;
  };

  function drawCaption(text, a) {
    if (K.captions === false) return; // the app: the stickman says the caption in his bubble
    if (!text || a <= 0.003) return;
    const f = fit(text, 1036, 2, 26, false, 18);
    const w = Math.min(1100, f.width + 64);
    const h = f.lines.length * f.lh + 20;
    const top = 704 - h;
    ctx.save();
    resetStyle();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(31,41,55,0.95)';
    roundRect(ctx, W / 2 - w / 2, top, w, h, 27);
    ctx.fill();
    lines(ctx, f, W / 2, top + h / 2 + 1, '#ffffff', false);
    ctx.restore();
  }

  // Notebook look (2026-12-15), matching the chat panel and Settings: the title gets a yellow
  // highlighter stroke, and the step dots sit just after the title (ink done, yellow now) so the
  // card's ⤢ button in the top-right corner never covers them (it did from 5 steps up).
  function drawChrome() {
    const gap = total > 1 ? Math.min(22, 360 / (total - 1)) : 22;
    const dotsW = total ? gap * (total - 1) + 16 : 0;
    let dotsX = 44;
    if (title) {
      const f = fit(title, W - 190 - dotsW, 1, 28, true, 18);
      const a = clamp((clock - titleStart) / 400, 0, 1);
      ctx.save();
      resetStyle();
      ctx.globalAlpha = a;
      const hw = (f.width + 12) * clamp((clock - titleStart) / 600, 0, 1); // swipes in left to right
      if (hw > 1) {
        ctx.fillStyle = 'rgba(255, 212, 59, 0.55)';
        ctx.beginPath();
        roundRect(ctx, 34, 42 + f.size * 0.08, hw, Math.max(8, f.size * 0.42), 4);
        ctx.fill();
      }
      lines(ctx, f, 40, 42, INK, true, 'left');
      ctx.restore();
      dotsX = 40 + f.width + 30;
    }
    if (total) {
      const x0 = dotsX;
      const r = Math.max(2, Math.min(5, gap * 0.28));
      ctx.save();
      resetStyle();
      for (let i = 0; i < total; i++) {
        ctx.beginPath();
        ctx.arc(x0 + i * gap, 42, r, 0, Math.PI * 2);
        ctx.fillStyle = i < current ? 'rgba(31, 41, 55, 0.55)' : 'rgba(31, 41, 55, 0.2)';
        ctx.fill();
      }
      if (current) {
        ctx.beginPath();
        ctx.arc(x0 + chrome.dot * gap, 42, r * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd43b';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
      ctx.restore();
    }
    const m = clamp(chrome.mix, 0, 1);
    const hold = clamp(capHold.a, 0, 1);
    drawCaption(oldCaption, clamp(1 - m * 2, 0, 1) * hold);
    drawCaption(caption, (oldCaption ? clamp(m * 2 - 1, 0, 1) : m) * hold);
  }

  // Dotted notebook paper (2026-12-15), like the chat panel: faint so parts and text stay the
  // stars. Drawn once into a pattern tile; it does not zoom with the camera.
  let paper = null;
  function drawPaper() {
    if (paper === null) {
      try {
        const step = 28;
        const t = document.createElement('canvas');
        t.width = t.height = Math.round(step * dpr);
        const tc = t.getContext('2d');
        tc.fillStyle = 'rgba(31, 41, 55, 0.09)';
        tc.beginPath();
        tc.arc(t.width / 2, t.height / 2, 1.1 * dpr, 0, Math.PI * 2);
        tc.fill();
        paper = ctx.createPattern(t, 'repeat') || false;
        if (paper && paper.setTransform) paper.setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, 6, 6]));
      } catch (e) { paper = false; }
    }
    if (!paper) return;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);
  }

  function render() {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    drawPaper();
    const sorted = nodes.slice().sort((a, b) => (num(a.z, 0) - num(b.z, 0)) || (a._order - b._order));
    fitCamera(sorted);
    ctx.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, dpr * cam.x, dpr * cam.y);
    placed = []; // v2: text avoidance for the parts' text this frame
    inLabel = 0;
    try { sorted.forEach(drawNode); } finally { placed = null; inLabel = 0; }
    try {
      sorted.forEach(drawBubble);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // the title and caption bar are not zoomed
      drawChrome();
    } catch (e) {
      warn(e);
    }
  }

  // Auto-fit (2026-12-09): lessons often use a small part of the canvas, so everything reads tiny
  // on the card (the judge's top complaint, I-169). The drawing is zoomed in, up to 1.4x, to fill
  // the space between the title and the caption bar, easing as things come and go. Off with a 3D
  // model (its card is placed by canvas coordinates) or K.autoFit = false.
  const cam = { s: 1, x: 0, y: 0 };
  let camAt = null;
  const FIT = { x0: 30, x1: W - 30, y0: 78, y1: H - 104, max: 1.4, min: 0.72 }; // min: zoom out when it runs off the edge
  function fitCamera(list) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, off = K.autoFit === false;
    for (const n of list) {
      if (n._model3d) off = true;
      const a = clamp(num(n.alpha, 1), 0, 1) * clamp(n._a, 0, 1);
      // A part still waiting for its staggered entrance, or drawing on, already counts: the
      // camera frames the whole scene once instead of zooming on the first part and back out.
      const coming = !n._dying && (n._pending || num(n._ink, 1) < 1);
      if ((a < 0.3 && !coming) || n._noFit) continue;
      const b = n._box();
      const sc = num(n.scale, 1);
      if (!(b.w > 0 && b.h > 0)) continue;
      // Its box and anything it drew outside it last frame (ring labels beside a photo or picture).
      for (const r of [b, ...(n._fitMore || [])]) {
        x0 = Math.min(x0, n.x + r.x * sc); y0 = Math.min(y0, n.y + r.y * sc);
        x1 = Math.max(x1, n.x + (r.x + r.w) * sc); y1 = Math.max(y1, n.y + (r.y + r.h) * sc);
      }
    }
    let ts = 1, tx = 0, ty = 0;
    if (!off && x1 > x0 && y1 > y0) {
      const pad = 24;
      const bw = x1 - x0 + pad * 2, bh = y1 - y0 + pad * 2;
      const fill = Math.min((FIT.x1 - FIT.x0) / bw, (FIT.y1 - FIT.y0) / bh);
      const outside = x0 < -4 || x1 > W + 4 || y0 < 50 || y1 > H - 96; // off the card, or in the bottom strip (his speech bubble sits there)
      ts = outside ? clamp(fill, FIT.min, 1) : clamp(fill, 1, FIT.max);
      if (ts > 1.02 || ts < 0.98) {
        tx = (FIT.x0 + FIT.x1) / 2 - ((x0 + x1) / 2) * ts;
        ty = (FIT.y0 + FIT.y1) / 2 - ((y0 + y1) / 2) * ts;
      } else {
        // Past an edge but no zoom needed: slide it just far enough back in. Before 2026-12-17 the
        // camera stayed put, so a meter at x 120, w 260 lost its first letter ("ater in nectar", I-277).
        ts = 1;
        if (outside) {
          const sx = x0 < FIT.x0 ? FIT.x0 - x0 : x1 > FIT.x1 ? FIT.x1 - x1 : 0;
          const sy = y0 < FIT.y0 ? FIT.y0 - y0 : y1 > FIT.y1 ? FIT.y1 - y1 : 0;
          if (x1 - x0 <= FIT.x1 - FIT.x0) tx = sx;
          if (y1 - y0 <= FIT.y1 - FIT.y0) ty = sy;
        }
      }
    }
    const now = clock;
    const dt = camAt === null ? 1e9 : Math.max(0, now - camAt);
    camAt = now;
    const k = 1 - Math.exp(-dt / 450);
    cam.s += (ts - cam.s) * k; cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  }

  /* ---------------------------------------------------------------- text */

  K.text = function (text, opts) {
    const o = obj(opts);
    const size = clamp(num(o.size, 20), 6, 160);
    const bold = !!o.bold;
    const align = o.align === 'left' || o.align === 'right' ? o.align : 'center';
    let value = str(text);
    const layout = () => fit(value, 1200, 12, size, bold, Math.min(size, 12));
    const n = K.node((c, t, node) => {
      const f = layout();
      const ink = clamp(num(node._ink, 1), 0, 1);
      if (ink < 1) {
        // Write-on (2026-12-16): the text is revealed left to right as `_ink` goes 0 → 1. Only x
        // is clipped, never y: text avoidance may slide the lines up or down while they appear.
        const w = f.width, x0 = align === 'left' ? 0 : align === 'right' ? -w : -w / 2;
        c.save();
        c.beginPath();
        c.rect(x0 - 4, -1e4, (w + 8) * ink, 2e4);
        c.clip();
        lines(c, f, 0, 0, K.color(node.color), bold, align);
        c.restore();
        return;
      }
      lines(c, f, 0, 0, K.color(node.color), bold, align);
    }, Object.assign({}, o, {
      color: o.color || 'ink',
      bounds: () => {
        const f = layout();
        const w = f.width;
        const h = f.lines.length * f.lh;
        return { x: align === 'left' ? 0 : align === 'right' ? -w : -w / 2, y: -h / 2, w, h };
      }
    }));
    n.setText = (v) => { value = str(v); return n; };
    return n;
  };

  /* ---------------------------------------------------------------- box */

  K.box = function (label, opts) {
    const o = obj(opts);
    const w = clamp(num(o.w, 180), 20, W);
    const h = clamp(num(o.h, 80), 20, H);
    let main = str(label);
    let sub = str(o.sub);
    const kind = o.icon ? str(o.icon) : '';
    // Draw-on (2026-12-16): the outline is traced round the box as `_ink` goes 0 → 1, the fill
    // follows, and the words come in once most of the outline is there.
    const perim = 2 * (w + h) - (8 - 2 * Math.PI) * Math.min(16, w / 2, h / 2);
    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'blue');
      const ink = clamp(num(node._ink, 1), 0, 1);
      const base = c.globalAlpha;
      c.globalAlpha = base * clamp(ink * 1.6, 0, 1);
      softShadow(c);
      roundRect(c, -w / 2, -h / 2, w, h, 16);
      c.fillStyle = tint(col, 0.1);
      c.fill();
      noShadow(c);
      c.globalAlpha = base;
      c.strokeStyle = col;
      c.lineWidth = 3;
      if (ink < 1) c.setLineDash([perim * ink, perim + 1]);
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = base * clamp((ink - 0.35) / 0.45, 0, 1);
      let left = -w / 2 + 10;
      if (kind) {
        const s = Math.max(12, Math.min(h * 0.62, w * 0.3, 52));
        c.save();
        c.translate(-w / 2 + 12 + s / 2, 0);
        drawIcon(c, kind, s, col);
        c.restore();
        left = -w / 2 + 18 + s;
      }
      const tw = Math.max(10, w / 2 - 10 - left);
      const tx = left + tw / 2;
      // The text must also fit the box's height (the bigger kit text, TEXT_K, overflowed short
      // boxes with a subtitle): smaller sizes until it does.
      let f, fs, mh, sh;
      // A box's sub line keeps at least 12 (16 drawn): it shrank to 10 and read as about 9 px on a
      // laptop (UI review R-2); a long one ends in "…" instead.
      for (let ms = 20, ss = 16; ; ms -= 1, ss = Math.max(12, ss - 1)) {
        f = fit(main, tw, h >= 66 && !sub ? 3 : h >= 56 ? 2 : 1, ms, true, Math.min(ms, 11));
        fs = sub ? fit(sub, tw, 1, ss, false, 12) : null;
        mh = main ? f.lines.length * f.lh : 0;
        sh = fs ? fs.lh + 2 : 0;
        if (mh + sh <= h - 22 || ms <= 11) break;
      }
      // A narrow shape (a wall, a bar): its name shrank to ~7 px on a laptop and touched both
      // sides (UI review N-6). When the name is much wider than the shape it goes below it, at the
      // normal label size, like a caption under a picture.
      const nat = main ? fit(main, 1e4, 1, 20, true, 20) : null;
      if (nat && tw < 140 && nat.width > tw * 1.15) {
        const fo = fit(main, Math.max(w + 60, 200), 2, 20, true, 14);
        const so = sub ? fit(sub, Math.max(w + 60, 200), 1, 16, false, 12) : null;
        const oh = fo.lines.length * fo.lh;
        lines(c, fo, 0, h / 2 + 8 + oh / 2, INK, true);
        if (so) lines(c, so, 0, h / 2 + 10 + oh + so.lh / 2, PALETTE.grey, false);
        return;
      }
      const top = -(mh + sh) / 2;
      if (main) lines(c, f, tx, top + mh / 2 + 1, INK, true);
      if (fs) lines(c, fs, tx, top + mh + sh / 2 + 1, PALETTE.grey, false);
    }, Object.assign({}, o, { color: o.color || 'blue', w, h, bounds: null }));
    n.setLabel = (v) => { main = str(v); return n; };
    n.setSub = (v) => { sub = str(v); return n; };
    return n;
  };

  /* ---------------------------------------------------------------- icons */

  // Icons are drawn in a 64 x 64 space centred on 0, 0. a = {c: colour, f: pale fill}.
  function shape(c, fill) {
    if (fill) { c.fillStyle = fill; c.fill(); }
    c.stroke();
  }
  function rr(c, x, y, w, h, r, fill) { roundRect(c, x, y, w, h, r); shape(c, fill); }
  function circle(c, x, y, r, fill) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); shape(c, fill); }
  function dot(c, x, y, r, color) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = color; c.fill(); }
  function path(c, pts, close, fill) {
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    if (close) c.closePath();
    shape(c, fill);
  }

  const ICONS = {
    laptop(c, a) {
      rr(c, -22, -21, 44, 31, 4, '#fff');
      rr(c, -17, -16, 34, 21, 2, a.f);
      path(c, [[-27, 13], [27, 13], [31, 20], [-31, 20]], true, a.f);
    },
    phone(c, a) {
      rr(c, -15, -29, 30, 58, 7, '#fff');
      rr(c, -10, -20, 20, 37, 2, a.f);
      path(c, [[-4, -25], [4, -25]]);
      dot(c, 0, 23, 2.6, a.c);
    },
    server(c, a) {
      for (let i = 0; i < 3; i++) {
        const y = -28 + i * 19.5;
        rr(c, -23, y, 46, 16, 4, a.f);
        dot(c, -15, y + 8, 2.6, a.c);
        dot(c, -7, y + 8, 2.6, a.c);
        path(c, [[3, y + 8], [15, y + 8]]);
      }
    },
    router(c, a) {
      path(c, [[-19, 4], [-23, -22]]);
      path(c, [[19, 4], [23, -22]]);
      for (const r of [7, 14]) {
        c.beginPath();
        c.arc(0, -4, r, -Math.PI * 0.78, -Math.PI * 0.22);
        c.stroke();
      }
      dot(c, 0, -4, 2.6, a.c);
      rr(c, -29, 4, 58, 21, 6, a.f);
      for (let i = 0; i < 3; i++) dot(c, -17 + i * 9, 14.5, 2.4, a.c);
    },
    cloud(c, a) {
      c.beginPath();
      c.moveTo(-18, 18);
      c.bezierCurveTo(-34, 18, -34, -5, -18, -5);
      c.bezierCurveTo(-18, -24, 10, -28, 14, -9);
      c.bezierCurveTo(33, -12, 36, 18, 18, 18);
      c.closePath();
      shape(c, a.f);
    },
    database(c, a) {
      c.beginPath();
      c.moveTo(-22, -19);
      c.lineTo(-22, 19);
      c.bezierCurveTo(-22, 31, 22, 31, 22, 19);
      c.lineTo(22, -19);
      shape(c, a.f);
      c.beginPath();
      c.ellipse(0, -19, 22, 9, 0, 0, Math.PI * 2);
      shape(c, '#fff');
      for (const y of [-6, 7]) {
        c.beginPath();
        c.ellipse(0, y, 22, 9, 0, 0, Math.PI);
        c.stroke();
      }
    },
    person(c, a) {
      c.beginPath();
      c.moveTo(-23, 28);
      c.bezierCurveTo(-23, -4, 23, -4, 23, 28);
      c.closePath();
      shape(c, a.f);
      circle(c, 0, -15, 13, a.f);
    },
    globe(c, a) {
      circle(c, 0, 0, 28, a.f);
      c.beginPath();
      c.ellipse(0, 0, 13, 28, 0, 0, Math.PI * 2);
      c.stroke();
      path(c, [[-28, 0], [28, 0]]);
      path(c, [[-23, -15], [23, -15]]);
      path(c, [[-23, 15], [23, 15]]);
    },
    lock(c, a) {
      c.beginPath();
      c.moveTo(-13, -3);
      c.lineTo(-13, -14);
      c.arc(0, -14, 13, Math.PI, 0);
      c.lineTo(13, -3);
      c.stroke();
      rr(c, -22, -4, 44, 33, 7, a.f);
      dot(c, 0, 9, 4.5, a.c);
      path(c, [[0, 11], [0, 19]]);
    },
    key(c, a) {
      circle(c, -15, 0, 14, a.f);
      circle(c, -17, 0, 4, '#fff');
      path(c, [[-1, 0], [29, 0]]);
      path(c, [[18, 0], [18, 11]]);
      path(c, [[27, 0], [27, 9]]);
    },
    document(c, a) {
      path(c, [[-20, -29], [9, -29], [21, -17], [21, 29], [-20, 29]], true, a.f);
      path(c, [[9, -29], [9, -17], [21, -17]]);
      for (const y of [-6, 4, 14]) path(c, [[-11, y], [12, y]]);
    },
    gear(c, a) {
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const base = (i * Math.PI) / 4;
        [[-0.27, 21], [-0.15, 29], [0.15, 29], [0.27, 21]].forEach(([d, r]) => {
          c.lineTo(Math.cos(base + d) * r, Math.sin(base + d) * r);
        });
      }
      c.closePath();
      shape(c, a.f);
      circle(c, 0, 0, 9, '#fff');
    },
    chip(c, a) {
      for (const k of [-10, 0, 10]) {
        path(c, [[k, -29], [k, -20]]);
        path(c, [[k, 20], [k, 29]]);
        path(c, [[-29, k], [-20, k]]);
        path(c, [[20, k], [29, k]]);
      }
      rr(c, -20, -20, 40, 40, 5, a.f);
      rr(c, -9, -9, 18, 18, 2, '#fff');
    },
    bulb(c, a) {
      c.beginPath();
      c.moveTo(-9, 13);
      c.bezierCurveTo(-9, 4, -19, 1, -19, -10);
      c.arc(0, -10, 19, Math.PI, 0);
      c.bezierCurveTo(19, 1, 9, 4, 9, 13);
      c.closePath();
      shape(c, a.f);
      path(c, [[-5, 13], [-6, -4], [0, 2], [6, -4], [5, 13]]);
      path(c, [[-9, 19], [9, 19]]);
      path(c, [[-7, 25], [7, 25]]);
    },
    sun(c, a) {
      circle(c, 0, 0, 15, a.f);
      for (let i = 0; i < 8; i++) {
        const t = (i * Math.PI) / 4;
        path(c, [[Math.cos(t) * 22, Math.sin(t) * 22], [Math.cos(t) * 30, Math.sin(t) * 30]]);
      }
    },
    drop(c, a) {
      c.beginPath();
      c.moveTo(0, -29);
      c.bezierCurveTo(8, -15, 21, -3, 21, 8);
      c.arc(0, 8, 21, 0, Math.PI);
      c.bezierCurveTo(-21, -3, -8, -15, 0, -29);
      c.closePath();
      shape(c, a.f);
      c.beginPath();
      c.arc(0, 8, 12, Math.PI * 0.6, Math.PI * 0.95);
      c.stroke();
    },
    leaf(c, a) {
      c.beginPath();
      c.moveTo(-22, 20);
      c.bezierCurveTo(-28, -12, 0, -28, 28, -27);
      c.bezierCurveTo(28, 4, 10, 29, -22, 20);
      c.closePath();
      shape(c, a.f);
      c.beginPath();
      c.moveTo(-28, 28);
      c.quadraticCurveTo(-4, 0, 16, -15);
      c.stroke();
      path(c, [[-8, 7], [7, 7]]);
      path(c, [[0, -2], [0, -13]]);
    },
    mountain(c, a) {
      path(c, [[-31, 23], [-9, -22], [13, 23]], true, a.f);
      path(c, [[-3, 23], [14, -9], [31, 23]], true, a.f);
      path(c, [[-16, -8], [-11, -3], [-7, -9], [-2, -7]]);
    },
    wave(c) {
      for (const y of [-15, 1, 17]) {
        c.beginPath();
        c.moveTo(-29, y);
        c.bezierCurveTo(-20, y - 12, -9, y - 12, 0, y);
        c.bezierCurveTo(9, y + 12, 20, y + 12, 29, y);
        c.stroke();
      }
    },
    factory(c, a) {
      rr(c, 12, -22, 11, 28, 2, a.f);
      circle(c, 17, -29, 3.5, '#fff');
      path(c, [[-28, 28], [-28, -8], [-12, 3], [-12, -8], [4, 3], [28, 3], [28, 28]], true, a.f);
      for (const x of [-21, -5, 11]) rr(c, x, 12, 9, 8, 1, '#fff');
    },
    house(c, a) {
      path(c, [[-22, -4], [-22, 28], [22, 28], [22, -4]], false, a.f);
      path(c, [[-31, 0], [0, -28], [31, 0]]);
      rr(c, -7, 9, 14, 19, 2, '#fff');
    },
    battery(c, a) {
      rr(c, -29, -16, 53, 32, 6, '#fff');
      rr(c, 24, -7, 6, 14, 2, a.c);
      for (let i = 0; i < 3; i++) {
        roundRect(c, -23 + i * 15, -10, 11, 20, 2);
        c.fillStyle = a.c;
        c.fill();
      }
    },
    magnet(c, a) {
      c.beginPath();
      c.moveTo(-24, -26);
      c.lineTo(-24, 3);
      c.arc(0, 3, 24, Math.PI, 0, true);
      c.lineTo(24, -26);
      c.lineTo(10, -26);
      c.lineTo(10, 3);
      c.arc(0, 3, 10, 0, Math.PI, false);
      c.lineTo(-10, -26);
      c.closePath();
      shape(c, a.f);
      rr(c, -24, -26, 14, 12, 1, '#d1d5db');
      rr(c, 10, -26, 14, 12, 1, '#d1d5db');
    },
    eye(c, a) {
      c.beginPath();
      c.moveTo(-30, 0);
      c.quadraticCurveTo(0, -34, 30, 0);
      c.quadraticCurveTo(0, 34, -30, 0);
      c.closePath();
      shape(c, '#fff');
      circle(c, 0, 0, 11, a.f);
      dot(c, 0, 0, 5, a.c);
    },
    clock(c, a) {
      circle(c, 0, 0, 28, a.f);
      path(c, [[0, -18], [0, 0], [13, 7]]);
      for (let i = 0; i < 4; i++) {
        const t = (i * Math.PI) / 2;
        path(c, [[Math.cos(t) * 22, Math.sin(t) * 22], [Math.cos(t) * 24, Math.sin(t) * 24]]);
      }
    },
    search(c, a) {
      circle(c, -6, -6, 20, a.f);
      c.lineWidth *= 2;
      path(c, [[10, 10], [26, 26]]);
    }
  };

  const ICON_COLORS = {
    cloud: 'blue', database: 'purple', server: 'purple', router: 'teal', globe: 'blue', lock: 'orange',
    key: 'orange', chip: 'teal', bulb: 'yellow', sun: 'orange', drop: 'blue', leaf: 'green',
    mountain: 'grey', wave: 'blue', house: 'orange', battery: 'green', magnet: 'red', search: 'blue'
  };

  // Common names Claude reaches for that the kit draws under another name: a near icon beats the
  // two-letter fallback ("BA" for bank, bench 2026-12-09).
  const ICON_ALIAS = {
    bank: 'database', money: 'database', coin: 'database', coins: 'database', cash: 'database', dollar: 'database', savings: 'database', wallet: 'database',
    shop: 'house', store: 'house', home: 'house', building: 'house', school: 'house',
    user: 'person', people: 'person', worker: 'person', buyer: 'person', customer: 'person', student: 'person',
    computer: 'laptop', pc: 'laptop', mobile: 'phone', idea: 'bulb', light: 'bulb', water: 'drop', rain: 'drop',
    plant: 'leaf', tree: 'leaf', time: 'clock', timer: 'clock', settings: 'gear', cog: 'gear', file: 'document',
    paper: 'document', book: 'document', earth: 'globe', world: 'globe', internet: 'globe', web: 'globe',
    security: 'lock', password: 'key', cpu: 'chip', processor: 'chip', energy: 'battery', power: 'battery',
    industry: 'factory', hill: 'mountain', ocean: 'wave', sea: 'wave', look: 'eye', find: 'search'
  };
  const ownKind = (kind) => { const k = str(kind).toLowerCase(); return has(ICONS, k) ? k : ''; };

  // Any other kind comes from the app's line-icon search (Tabler, about 4,600 icons, with
  // synonyms and search tags: findIcon in renderer/engine/iconlib.js), asked through K._host
  // because this page cannot load files. Before 2026-12-17 every kind outside the 26 above drew
  // a lettered circle, so lessons outside computers and science were mostly circles. The answer
  // is SVG path data on a 24 x 24 grid, kept per kind (and label: a vague kind such as "cell"
  // with label "camera" finds a camera). While it is on its way (a few ms) nothing is drawn; the
  // node's fade-in hides that. No app (the standalone check page) or no icon found: the alias
  // table, then the lettered circle, as before.
  const looked = {}; // key -> { asked: true } | { paths: [Path2D] } | { none: true }
  function lookIcon(kind, label) {
    const k = str(kind).toLowerCase().trim().slice(0, 40);
    if (!k) return { none: true };
    const key = k + '|' + str(label).toLowerCase().slice(0, 80);
    if (has(looked, key)) return looked[key];
    if (typeof K._host !== 'function' || typeof Path2D !== 'function') {
      if (!has(ICON_ALIAS, k)) warn('unknown icon kind', kind);
      return (looked[key] = { none: true });
    }
    looked[key] = { asked: true };
    host({ do: 'icon', kind: k, label: str(label).slice(0, 80) }, 2000).then((r) => {
      let paths = [];
      try { paths = (r && Array.isArray(r.ds) ? r.ds.slice(0, 40) : []).map((d) => new Path2D(String(d).slice(0, 4000))); } catch (e) { paths = []; }
      looked[key] = paths.length ? { paths } : { none: true };
      if (!paths.length && !has(ICON_ALIAS, k)) warn('unknown icon kind', kind);
    }, () => { looked[key] = { none: true }; });
    return looked[key];
  }
  // What an icon will be drawn as: one of ours, a found line icon, an alias of ours, or a circle.
  function iconPlan(kind, label) {
    const own = ownKind(kind);
    if (own) return { own };
    const look = lookIcon(kind, label);
    if (look.asked) return { wait: true };
    if (look.paths) return { paths: look.paths };
    const k = str(kind).toLowerCase();
    return has(ICON_ALIAS, k) ? { own: ICON_ALIAS[k] } : {};
  }

  // K.drawIcon(ctx, kind, size, color, label): draws an icon centred on the current origin.
  function drawIcon(c, kind, size, color, label) {
    const plan = iconPlan(kind, label);
    if (plan.wait) return;
    const col = K.color(color, plan.own && has(ICON_COLORS, plan.own) ? ICON_COLORS[plan.own] : 'ink');
    const s = Math.max(1, num(size, 64));
    c.save();
    c.scale(s / 64, s / 64);
    c.lineWidth = clamp(3 * 64 / s, 1.5, 6);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.setLineDash([]);
    c.strokeStyle = col;
    c.fillStyle = col;
    const a = { c: col, f: tint(col, 0.18) };
    if (plan.own) {
      ICONS[plan.own](c, a);
    } else if (plan.paths) {
      // A pale disc like our own icons' fills, then the line icon over it at the kit's stroke.
      c.strokeStyle = 'rgba(0,0,0,0)';
      circle(c, 0, 0, 30, a.f);
      const k = 2.1; // 24-grid icon → about 50 of the 64
      c.scale(k, k);
      c.translate(-12, -12);
      c.lineWidth = clamp(3 * 64 / s, 1.5, 6) / k;
      c.strokeStyle = col;
      for (const p of plan.paths) c.stroke(p);
    } else {
      circle(c, 0, 0, 28, a.f);
      c.fillStyle = col;
      c.font = font(22, true);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(str(kind).slice(0, 2).toUpperCase() || '?', 0, 1);
    }
    c.restore();
  }
  K.drawIcon = drawIcon;

  K.icon = function (kind, opts) {
    const o = obj(opts);
    const own = ownKind(kind);
    const k = own || str(kind);
    const size = clamp(num(o.size, 64), 8, 600);
    // A kind that is not one of ours keeps its word as the label (as before) unless one is given:
    // the found icon may be a near match, and the word says what is meant.
    const named = own || has(ICON_ALIAS, str(kind).toLowerCase()); // these never had a label of their own
    const label = o.label !== undefined && o.label !== null ? str(o.label) : (named ? '' : k);
    iconPlan(kind, label); // asks the app now, so the icon is there by its entrance
    const layout = () => (label ? fit(label, Math.max(160, size * 1.8), 2, 20, false, 12) : null);
    const lh = () => (label ? layout().lines.length * layout().lh + 8 : 0);
    const box = () => {
      const w = Math.max(size, label ? layout().width : 0);
      return { x: -w / 2, y: -size / 2, w, h: size + lh() };
    };
    return K.node((c, t, node) => {
      drawIcon(c, kind, size, node.color === 'ink' && !o.color ? null : node.color, label);
      if (label) lines(c, layout(), 0, size / 2 + lh() / 2 + 2, INK, false);
    }, Object.assign({}, o, {
      color: o.color || (has(ICON_COLORS, k) ? ICON_COLORS[k] : 'ink'),
      bounds: box,
      anchor: (side) => (side === 'left' ? [-size / 2, 0]
        : side === 'right' ? [size / 2, 0]
          : side === 'top' ? [0, -size / 2]
            : side === 'bottom' ? [0, size / 2 + lh()]
              : [0, 0]),
      edge: () => ({ x: -size / 2, y: -size / 2, w: size, h: size + lh() }),
      glowShape: 'circle',
      glowBounds: () => ({ x: -size / 2, y: -size / 2, w: size, h: size })
    }));
  };

  /* ---------------------------------------------------------------- paths: arrows and packets */

  function toPoint(ref) {
    if (isNode(ref)) return ref.at('center');
    if (Array.isArray(ref)) return [clamp(num(ref[0], W / 2), 0, W), clamp(num(ref[1], H / 2), 0, H)];
    if (ref && typeof ref === 'object') return [clamp(num(ref.x, W / 2), 0, W), clamp(num(ref.y, H / 2), 0, H)];
    return [W / 2, H / 2];
  }
  const validRef = (ref) => isNode(ref) || (Array.isArray(ref) && ref.length >= 2) || (!!ref && typeof ref === 'object');

  // Where a line from a node's centre towards `toward` leaves the node.
  function edgePoint(node, toward, pad) {
    const o = node.at('center');
    const r = node._edge ? node._edge(node) : node._box();
    const s = node.scale;
    const x0 = node.x + r.x * s - pad;
    const x1 = node.x + (r.x + r.w) * s + pad;
    const y0 = node.y + r.y * s - pad;
    const y1 = node.y + (r.y + r.h) * s + pad;
    const dx = toward[0] - o[0];
    const dy = toward[1] - o[1];
    let k = 1;
    if (dx > 0.001) k = Math.min(k, (x1 - o[0]) / dx);
    else if (dx < -0.001) k = Math.min(k, (x0 - o[0]) / dx);
    if (dy > 0.001) k = Math.min(k, (y1 - o[1]) / dy);
    else if (dy < -0.001) k = Math.min(k, (y0 - o[1]) / dy);
    k = clamp(k, 0, 1);
    return [o[0] + dx * k, o[1] + dy * k];
  }

  // Quadratic curve between two ends. `curve`: pixels of bulge (|curve| <= 1.5 means a fraction of
  // the length); positive bulges up for a left-to-right path.
  function geometry(from, to, curve) {
    const a = toPoint(from);
    const b = toPoint(to);
    const control = (p, q) => {
      const dx = q[0] - p[0];
      const dy = q[1] - p[1];
      const len = Math.hypot(dx, dy) || 1;
      const bulge = Math.abs(curve) <= 1.5 ? curve * len : curve;
      return [
        clamp((p[0] + q[0]) / 2 + (dy / len) * bulge * 2, 0, W),
        clamp((p[1] + q[1]) / 2 - (dx / len) * bulge * 2, 0, H)
      ];
    };
    const c0 = control(a, b);
    const p0 = isNode(from) ? edgePoint(from, curve ? c0 : b, 7) : a;
    const p1 = isNode(to) ? edgePoint(to, curve ? c0 : a, 7) : b;
    return { p0, c: control(p0, p1), p1 };
  }
  function quad(g, t) {
    const u = 1 - t;
    return [
      u * u * g.p0[0] + 2 * u * t * g.c[0] + t * t * g.p1[0],
      u * u * g.p0[1] + 2 * u * t * g.c[1] + t * t * g.p1[1]
    ];
  }

  K.arrow = function (from, to, opts) {
    const o = obj(opts);
    if (!validRef(from) || !validRef(to)) warn('arrow needs two nodes or points');
    const curve = num(o.curve, 0);
    const width = clamp(num(o.width, 4), 1, 30);
    let label = str(o.label);
    const state = { p: 0 };
    const geo = () => geometry(from, to, curve);
    const n = K.node((c, t, node) => {
      const g = geo();
      const p = clamp(state.p, 0, 1);
      if (p <= 0.001) return;
      const col = K.color(node.color);
      const pts = [];
      for (let i = 0; i <= 40; i++) pts.push(quad(g, (i / 40) * p));
      let length = 0;
      for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (length < 2) return;
      const head = Math.min(width * 3 + 5, length);
      const tip = pts[pts.length - 1];
      let k = pts.length - 2;
      while (k > 0 && Math.hypot(tip[0] - pts[k][0], tip[1] - pts[k][1]) < head) k--;
      const angle = Math.atan2(tip[1] - pts[k][1], tip[0] - pts[k][0]);
      const neck = [tip[0] - Math.cos(angle) * head * 0.8, tip[1] - Math.sin(angle) * head * 0.8];
      const trace = () => {
        c.beginPath();
        c.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i <= k; i++) c.lineTo(pts[i][0], pts[i][1]);
        c.lineTo(neck[0], neck[1]);
      };
      if (node._glow > 0.01) {
        c.save();
        c.globalAlpha *= 0.28 * node._glow;
        c.strokeStyle = K.color(glowColorOf(node));
        c.lineWidth = width + 14;
        trace();
        c.stroke();
        c.restore();
      }
      c.strokeStyle = col;
      c.fillStyle = col;
      c.lineWidth = width;
      if (o.dashed) c.setLineDash([width * 2.5, width * 2.5]);
      trace();
      c.stroke();
      c.setLineDash([]);
      c.beginPath();
      c.moveTo(tip[0], tip[1]);
      c.lineTo(tip[0] - Math.cos(angle - 0.47) * head, tip[1] - Math.sin(angle - 0.47) * head);
      c.lineTo(tip[0] - Math.cos(angle + 0.47) * head, tip[1] - Math.sin(angle + 0.47) * head);
      c.closePath();
      c.fill();
      c.lineWidth = 2;
      c.stroke();
      if (label) {
        const mid = quad(g, 0.5);
        c.globalAlpha *= clamp((p - 0.5) * 2, 0, 1);
        K.drawLabel(c, label, mid[0], mid[1], { size: 18, border: col, maxWidth: 240 });
      }
    }, {
      x: 0, y: 0, z: 1, color: o.color || 'ink', hidden: o.hidden, pop: false, glowShape: 'none',
      bounds: () => {
        const g = geo();
        const m = quad(g, 0.5);
        // The line's thickness and its label pill count too: a level arrow's box had no height, so
        // the auto-fit camera skipped it and its label ("gas back" at x 1165) slid off the card's
        // edge (jet engine lesson, 2026-12-17).
        const lw = label ? Math.min(240, label.length * 10 + 28) / 2 : 6;
        const lh = label ? 18 : 6;
        const xs = [g.p0[0] - 6, g.p1[0] + 6, g.p0[0] + 6, g.p1[0] - 6, m[0] - lw, m[0] + lw];
        const ys = [g.p0[1] - 6, g.p1[1] + 6, g.p0[1] + 6, g.p1[1] - 6, m[1] - lh, m[1] + lh];
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
      },
      onShow: (node) => {
        // draw in again whenever it appears from hidden
        if (node && node._a < 0.05) state.p = 0;
        if (state.p < 1) K.tween(state, { p: 1 }, 400, 'inOut');
      }
    });
    if (!o.hidden) K.tween(state, { p: 1 }, 400, 'inOut');
    n.setLabel = (v) => { label = str(v); return n; };
    return n;
  };

  K.packet = function (from, to, opts) {
    const o = obj(opts);
    if (!validRef(from) || !validRef(to)) { warn('packet needs two nodes or points'); return done(); }
    const text = str(o.text);
    const curve = num(o.curve, 0);
    const ms = clamp(num(o.ms, 900), 50, 60000);
    const state = { p: 0 };
    const where = () => quad(geometry(from, to, curve), clamp(state.p, 0, 1));
    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'orange');
      const pos = where();
      // Fades in as it leaves and out as it arrives, so it never sits on the parts it joins.
      const p = clamp(state.p, 0, 1);
      c.globalAlpha *= clamp(Math.min(p / 0.12, (1 - p) / 0.15), 0, 1);
      // A short fading trail behind it (2026-12-16), so it reads as moving, not sliding.
      const g = geometry(from, to, curve);
      const span = Math.max(1, Math.hypot(g.p1[0] - g.p0[0], g.p1[1] - g.p0[1]));
      const gap = clamp(14 / span, 0.004, 0.05);
      for (let i = 6; i >= 1; i--) {
        const q = p - i * gap;
        if (q <= 0) continue;
        const tp = quad(g, q);
        c.save();
        c.globalAlpha *= 0.32 * (1 - i / 7);
        c.fillStyle = col;
        c.beginPath();
        c.arc(tp[0], tp[1], (text ? 7 : 9) * (1 - i / 9), 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      softShadow(c);
      c.fillStyle = col;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.5;
      if (text) {
        const f = fit(text, 220, 1, 18, true, 12);
        const w = f.width + 24;
        const h = f.lh + 12;
        const x = clamp(pos[0], w / 2 + 2, W - w / 2 - 2);
        const y = clamp(pos[1], h / 2 + 2, H - h / 2 - 2);
        roundRect(c, x - w / 2, y - h / 2, w, h, h / 2);
        c.fill();
        noShadow(c);
        c.stroke();
        // Its words stay on its pill: text avoidance pushed them off it (2026-12-09).
        inLabel++;
        try { lines(c, f, x, y + 1, textOn(col), true); } finally { inLabel--; }
      } else {
        c.beginPath();
        c.arc(pos[0], pos[1], 11, 0, Math.PI * 2);
        c.fill();
        noShadow(c);
        c.stroke();
      }
    }, {
      x: 0, y: 0, z: 5, color: o.color || 'orange', glowShape: 'none', stagger: false,
      bounds: () => {
        const p = where();
        return { x: p[0] - 16, y: p[1] - 16, w: 32, h: 32 };
      }
    });
    n._noFit = true; // a moving packet does not move the auto-fit camera
    return K.tween(state, { p: 1 }, ms, 'inOut').then(() => {
      if (isNode(to) && !to._dying) ripple(where(), n.color);
      return n.remove(220);
    }).then(() => undefined);
  };

  // A ring that spreads and fades where a packet lands (2026-12-16): the arrival reads as a hit.
  // It is decoration only: not in the auto-fit, not reported to the teacher, never staggered.
  function ripple(at, color) {
    const st = { k: 0 };
    const r = K.node((c) => {
      const k = clamp(st.k, 0, 1);
      c.globalAlpha *= 0.55 * (1 - k);
      c.strokeStyle = K.color(color, 'orange');
      c.lineWidth = 3 * (1 - k) + 1;
      c.beginPath();
      c.arc(at[0], at[1], 8 + 30 * E.out(k), 0, Math.PI * 2);
      c.stroke();
    }, { x: 0, y: 0, z: 4, pop: false, glowShape: 'none', stagger: false, bounds: () => ({ x: at[0] - 4, y: at[1] - 4, w: 8, h: 8 }) });
    r._noFit = true;
    K.tween(st, { k: 1 }, 520, 'linear').then(() => r.remove(0));
  }

  /* ---------------------------------------------------------------- flow */

  function smooth(pts) {
    const closed = pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 3;
    const n = pts.length;
    const get = (i) => {
      if (closed) {
        const m = n - 1;
        return pts[((i % m) + m) % m];
      }
      return pts[clamp(i, 0, n - 1)];
    };
    const out = [pts[0]];
    for (let i = 0; i < n - 1; i++) {
      const p0 = get(i - 1);
      const p1 = get(i);
      const p2 = get(i + 1);
      const p3 = get(i + 2);
      for (let s = 1; s <= 24; s++) {
        const t = s / 24;
        const f = (k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t
          + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
          + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
        out.push([clamp(f(0), 0, W), clamp(f(1), 0, H)]);
      }
    }
    const len = [0];
    for (let i = 1; i < out.length; i++) len.push(len[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
    return { pts: out, len, total: len[len.length - 1], closed };
  }
  function alongPath(path_, d) {
    const { pts, len } = path_;
    let lo = 0;
    let hi = len.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (len[mid] <= d) lo = mid;
      else hi = mid;
    }
    const span = len[hi] - len[lo] || 1;
    const k = clamp((d - len[lo]) / span, 0, 1);
    return [lerp(pts[lo][0], pts[hi][0], k), lerp(pts[lo][1], pts[hi][1], k)];
  }

  K.flow = function (points, opts) {
    const o = obj(opts);
    const refs = (Array.isArray(points) ? points : []).filter(validRef);
    if (refs.length < 2) warn('flow needs at least two points');
    const count = Math.round(clamp(num(o.dots, 14), 0, 300));
    const width = clamp(num(o.width, 10), 1, 60);
    const loop = o.loop !== false;
    let label = str(o.label);
    let speed = clamp(num(o.speed, 120), -3000, 3000);
    const state = { offset: 0, dots: 1 };
    let stopped = false;
    let cacheKey = '';
    let cache = null;
    const route = () => {
      if (refs.length < 2) return null;
      const pts = refs.map(toPoint);
      const key = pts.join(';');
      if (key !== cacheKey) { cacheKey = key; cache = smooth(pts); }
      return cache;
    };
    const n = K.node((c, t, node) => {
      const r = route();
      if (!r || r.total < 1) return;
      const col = K.color(node.color, 'red');
      const base = c.globalAlpha;
      const trace = () => {
        c.beginPath();
        r.pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      };
      if (node._glow > 0.01) {
        c.globalAlpha = base * 0.22 * node._glow;
        c.strokeStyle = K.color(node._glowColor || node.color, 'yellow');
        c.lineWidth = width + 16;
        trace();
        c.stroke();
      }
      c.globalAlpha = base * 0.2;
      c.strokeStyle = col;
      c.lineWidth = width + 4;
      trace();
      c.stroke();
      if (state.dots > 0.01 && count) {
        const spacing = r.total / count;
        c.fillStyle = col;
        for (let i = 0; i < count; i++) {
          let d;
          if (loop) {
            d = (((state.offset + i * spacing) % r.total) + r.total) % r.total;
          } else {
            d = Math.abs(state.offset) - i * spacing;
            if (d < 0 || d > r.total) continue;
            if (speed < 0) d = r.total - d;
          }
          const edge = r.closed ? 1 : clamp(Math.min(d, r.total - d) / 18, 0, 1);
          const p = alongPath(r, d);
          c.globalAlpha = base * state.dots * edge;
          c.beginPath();
          c.arc(p[0], p[1], Math.max(2, width * 0.45), 0, Math.PI * 2);
          c.fill();
        }
      }
      if (label) {
        c.globalAlpha = base;
        const m = alongPath(r, r.total / 2);
        K.drawLabel(c, label, clamp(m[0], 100, W - 100), clamp(m[1] - width - 18, 16, H - 16), { size: 18, border: col, maxWidth: 220 });
      }
    }, {
      x: 0, y: 0, color: o.color || 'red', hidden: o.hidden, pop: false, glowShape: 'none',
      z: num(o.z, refs.some(isNode) ? -1 : 0),
      bounds: () => {
        const r = route();
        if (!r) return { x: W / 2, y: H / 2, w: 0, h: 0 };
        const xs = r.pts.map((p) => p[0]);
        const ys = r.pts.map((p) => p[1]);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
      },
      update: (dt) => {
        if (stopped) return;
        state.offset += speed * dt;
        const r = !loop && route();
        if (r && Math.abs(state.offset) > r.total + (count ? (r.total / count) * (count - 1) : 0)) stopped = true;
      }
    });
    n.setColor = (col) => { if (typeof col === 'string' && col) n.color = col; return n; };
    n.setSpeed = (v) => { speed = clamp(num(v, speed), -3000, 3000); return n; };
    n.setLabel = (v) => { label = str(v); return n; };
    n.stop = () => {
      K.tween(state, { dots: 0 }, 400, 'inOut').then(() => { if (state.dots === 0) stopped = true; });
      return n;
    };
    return n;
  };

  /* ---------------------------------------------------------------- cards */

  K.cards = function (values, opts) {
    const o = obj(opts);
    const list = Array.isArray(values) ? values.slice(0, 60) : [];
    if (!Array.isArray(values)) warn('cards needs an array');
    const count = list.length;
    let w = clamp(num(o.w, 70), 12, 400);
    let gap = clamp(num(o.gap, 14), 0, 200);
    const full = count * w + Math.max(0, count - 1) * gap;
    if (full > 1220) {
      const k = 1220 / full;
      w *= k;
      gap *= k;
    }
    const h = clamp(w * 1.15, 24, 200);
    const total_ = count * w + Math.max(0, count - 1) * gap;
    const slot = (i) => -total_ / 2 + w / 2 + i * (w + gap);
    const label = str(o.label);
    const items = list.map((v, i) => ({ v, x: slot(i), lift: 0, arc: 1, dir: 0, mark: null, dim: 0, bump: 1 }));
    const pointers = new Map();
    const signs = [];

    const n = K.node((c, t, node) => {
      const base = c.globalAlpha;
      const moving = (it) => it.arc < 1 || it.lift < -0.5;
      items.slice().sort((a, b) => moving(a) - moving(b)).forEach((it) => {
        const y = it.lift + it.dir * Math.sin(Math.PI * clamp(it.arc, 0, 1)) * h * 0.65;
        const col = K.color(it.mark || node.color, 'blue');
        const k = 1 + 0.12 * Math.sin(Math.PI * clamp(it.bump, 0, 1));
        c.save();
        c.translate(it.x, y);
        c.scale(k, k);
        c.globalAlpha = base * (1 - 0.65 * it.dim);
        softShadow(c);
        roundRect(c, -w / 2, -h / 2, w, h, Math.min(12, w * 0.2));
        c.fillStyle = tint(col, it.mark ? 0.32 : 0.08);
        c.fill();
        noShadow(c);
        c.strokeStyle = col;
        c.lineWidth = it.mark ? 4 : 3;
        c.stroke();
        const f = fit(fmt(it.v), Math.max(8, w - 8), 1, Math.round(clamp(w * 0.42, 9, 32)), true, 8);
        lines(c, f, 0, 1, INK, true);
        c.restore();
      });
      for (const s of signs) {
        const y = -h / 2 - 42;
        c.globalAlpha = base * s.a;
        c.beginPath();
        c.arc(s.x, y, 18, 0, Math.PI * 2);
        c.fillStyle = INK;
        c.fill();
        c.font = font(24, true);
        c.fillStyle = '#ffffff';
        c.fillText(s.text, s.x, y + 1);
      }
      const stack = new Map();
      pointers.forEach((p, name) => {
        const row = stack.get(p.i) || 0;
        stack.set(p.i, row + 1);
        const col = K.color(p.color, 'red');
        c.globalAlpha = base * p.a;
        c.strokeStyle = col;
        c.fillStyle = col;
        c.lineWidth = 3.5;
        const top = h / 2 + 8;
        if (row === 0) {
          c.beginPath();
          c.moveTo(p.x, top + 24);
          c.lineTo(p.x, top + 8);
          c.stroke();
          c.beginPath();
          c.moveTo(p.x, top);
          c.lineTo(p.x - 8, top + 11);
          c.lineTo(p.x + 8, top + 11);
          c.closePath();
          c.fill();
        }
        const f = fit(name, 140, 1, 18, true, 11);
        lines(c, f, p.x, top + 38 + row * 22, col, true);
      });
      c.globalAlpha = base;
      if (label) lines(c, fit(label, 900, 1, 20, true, 12), 0, -h / 2 - 76, INK, true);
    }, Object.assign({}, o, { color: o.color || 'blue', bounds: null, w: total_, h }));

    Object.defineProperty(n, 'values', { enumerable: true, get: () => items.map((it) => it.v) });

    n.compare = (i, j) => {
      const a = index(i, count, 'compare');
      const b = index(j, count, 'compare');
      if (a < 0 || b < 0 || a === b) return done(n);
      const left = items[Math.min(a, b)];
      const right = items[Math.max(a, b)];
      const x = Number(left.v);
      const y = Number(right.v);
      const numeric = Number.isFinite(x) && Number.isFinite(y);
      const p = numeric ? x : str(left.v);
      const q = numeric ? y : str(right.v);
      const sign = { text: p < q ? '<' : p > q ? '>' : '=', x: (slot(a) + slot(b)) / 2, a: 0 };
      signs.push(sign);
      return Promise.all([
        K.tween(left, { lift: -22 }, 250, 'out'),
        K.tween(right, { lift: -22 }, 250, 'out'),
        K.tween(sign, { a: 1 }, 250, 'out')
      ])
        .then(() => K.wait(650))
        .then(() => Promise.all([
          K.tween(left, { lift: 0 }, 250, 'inOut'),
          K.tween(right, { lift: 0 }, 250, 'inOut'),
          K.tween(sign, { a: 0 }, 250, 'inOut')
        ]))
        .then(() => {
          const k = signs.indexOf(sign);
          if (k >= 0) signs.splice(k, 1);
          return n;
        });
    };
    n.swap = (i, j) => {
      const a = index(i, count, 'swap');
      const b = index(j, count, 'swap');
      if (a < 0 || b < 0 || a === b) return done(n);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const first = items[lo];
      const second = items[hi];
      items[lo] = second;
      items[hi] = first;
      first.dir = -1;
      second.dir = 1;
      first.arc = 0;
      second.arc = 0;
      return Promise.all([
        K.tween(first, { x: slot(hi), arc: 1, lift: 0 }, 650, 'inOut'),
        K.tween(second, { x: slot(lo), arc: 1, lift: 0 }, 650, 'inOut')
      ]).then(() => n);
    };
    n.mark = (i, color) => {
      const k = index(i, count, 'mark');
      if (k >= 0) {
        items[k].mark = color || 'green';
        items[k].bump = 0;
        K.tween(items[k], { bump: 1 }, 350, 'linear');
      }
      return n;
    };
    n.unmark = (i) => {
      const k = index(i, count, 'unmark');
      if (k >= 0) {
        items[k].mark = null;
        K.tween(items[k], { dim: 0 }, 250);
      }
      return n;
    };
    n.dim = (i) => {
      const k = index(i, count, 'dim');
      if (k >= 0) K.tween(items[k], { dim: 1 }, 300);
      return n;
    };
    n.set = (i, v) => {
      const k = index(i, count, 'set');
      if (k >= 0) {
        items[k].v = v;
        items[k].bump = 0;
        K.tween(items[k], { bump: 1 }, 350, 'linear');
      }
      return n;
    };
    n.pointer = (name, i, color) => {
      if (!count) return done(n);
      const key = str(name);
      const k = Math.round(clamp(num(i, 0), 0, count - 1));
      let p = pointers.get(key);
      if (!p) {
        p = { i: k, x: slot(k), a: 0, color: color || 'red' };
        pointers.set(key, p);
      }
      p.i = k;
      if (color) p.color = color;
      return Promise.all([
        K.tween(p, { x: slot(k) }, 350, 'inOut'),
        K.tween(p, { a: 1 }, 250, 'out')
      ]).then(() => n);
    };
    return n;
  };

  /* ---------------------------------------------------------------- bars */

  K.bars = function (values, opts) {
    const o = obj(opts);
    if (!Array.isArray(values)) warn('bars needs an array');
    const list = (Array.isArray(values) ? values.slice(0, 100) : []).map((v) => Math.max(0, num(v, 0)));
    const w = clamp(num(o.w, 500), 40, W);
    const h = clamp(num(o.h, 260), 40, H);
    const labels = Array.isArray(o.labels) ? o.labels.map(str) : [];
    const fixed = num(o.max, 0) > 0 ? num(o.max, 0) : 0;
    const items = list.map((v) => ({ v, target: v, mark: null }));
    const autoMax = () => Math.max(1e-9, ...items.map((it) => it.target)) || 1;
    const scale_ = { max: fixed || (list.some((v) => v > 0) ? autoMax() : 1), grow: 0 };
    const slotW = w / Math.max(1, items.length);

    const n = K.node((c, t, node) => {
      const bw = slotW * 0.68;
      items.forEach((it, i) => {
        const x = i * slotW + (slotW - bw) / 2;
        const bh = clamp(it.v / scale_.max, 0, 1) * (h - 28) * clamp(scale_.grow, 0, 1.1);
        const col = K.color(it.mark || node.color, 'blue');
        if (bh > 0.5) {
          const r = Math.min(8, bw / 3, bh);
          c.beginPath();
          c.moveTo(x, 0);
          c.lineTo(x, -bh + r);
          c.arcTo(x, -bh, x + r, -bh, r);
          c.arcTo(x + bw, -bh, x + bw, -bh + r, r);
          c.lineTo(x + bw, 0);
          c.closePath();
          c.fillStyle = col;
          c.fill();
        }
        const shown = Number.isInteger(it.target) ? Math.round(it.v) : Math.round(it.v * 100) / 100;
        lines(c, fit(fmt(shown), slotW - 2, 1, 18, true, 8), x + bw / 2, -bh - 14, INK, true);
        if (labels[i]) lines(c, fit(labels[i], slotW - 4, 2, 17, false, 9), x + bw / 2, 24, PALETTE.grey, false);
      });
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w, 0);
      c.stroke();
    }, Object.assign({}, o, {
      x: num(o.x, (W - w) / 2),
      y: num(o.y, 360 + h / 2),
      color: o.color || 'blue',
      bounds: () => ({ x: 0, y: -h, w, h: h + (labels.length ? 40 : 0) }),
      onShow: () => K.tween(scale_, { grow: 1 }, 600, 'out')
    }));
    if (!o.hidden) K.tween(scale_, { grow: 1 }, 600, 'out');

    n.set = (i, v, ms) => {
      const k = index(i, items.length, 'bars.set');
      const value = num(v, NaN);
      if (k < 0 || !Number.isFinite(value)) return done(n);
      const d = num(ms, 600);
      items[k].target = Math.max(0, value);
      const jobs = [K.tween(items[k], { v: items[k].target }, d, 'inOut')];
      if (!fixed) jobs.push(K.tween(scale_, { max: autoMax() }, d, 'inOut'));
      return Promise.all(jobs).then(() => n);
    };
    n.mark = (i, color) => {
      const k = index(i, items.length, 'bars.mark');
      if (k >= 0) items[k].mark = color === false || color === null ? null : (color || 'orange');
      return n;
    };
    return n;
  };

  /* ---------------------------------------------------------------- grid */

  K.grid = function (rows, opts) {
    const o = obj(opts);
    if (!Array.isArray(rows)) warn('grid needs an array of rows');
    const data = (Array.isArray(rows) ? rows.slice(0, 60) : []).map((r) => (Array.isArray(r) ? r.slice(0, 60) : [r]));
    const nr = data.length;
    const nc = data.reduce((m, r) => Math.max(m, r.length), 0);
    let cell = clamp(num(o.cell, 44), 8, 200);
    cell = Math.min(cell, 1220 / Math.max(1, nc), 560 / Math.max(1, nr));
    const w = nc * cell;
    const h = nr * cell;
    const label = str(o.label);
    const cells = data.map((r) => {
      const row = [];
      for (let c = 0; c < nc; c++) row.push({ v: r[c], mark: null, bump: 1 });
      return row;
    });
    const win = { x: 0, y: 0, w: 0, h: 0, a: 0, on: false, color: 'orange' };

    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'grey');
      for (let r = 0; r < nr; r++) {
        for (let k = 0; k < nc; k++) {
          const it = cells[r][k];
          const x = -w / 2 + k * cell;
          const y = -h / 2 + r * cell;
          const s = 1 + 0.14 * Math.sin(Math.PI * clamp(it.bump, 0, 1));
          roundRect(c, x + 2, y + 2, cell - 4, cell - 4, Math.min(8, cell * 0.18));
          c.fillStyle = it.mark ? tint(it.mark, 0.38) : tint(col, 0.07);
          c.fill();
          c.lineWidth = it.mark ? 2.5 : 1.5;
          c.strokeStyle = it.mark ? K.color(it.mark) : K.rgba(col, 0.45);
          c.stroke();
          const text = fmt(it.v);
          if (text) {
            const f = fit(text, Math.max(6, cell - 6), 1, Math.round(clamp(cell * 0.42 * s, 7, 30)), false, 6);
            lines(c, f, x + cell / 2, y + cell / 2 + 1, INK, false);
          }
        }
      }
      if (win.a > 0.01) {
        c.save();
        c.globalAlpha *= win.a;
        roundRect(c, win.x, win.y, win.w, win.h, 9);
        c.fillStyle = K.rgba(win.color, 0.12);
        c.fill();
        c.strokeStyle = K.color(win.color, 'orange');
        c.lineWidth = 4.5;
        c.stroke();
        c.restore();
      }
      if (label) lines(c, fit(label, Math.max(240, w), 1, 20, true, 12), 0, -h / 2 - 22, INK, true);
    }, Object.assign({}, o, { color: o.color || 'grey', bounds: null, w, h }));

    const cellIndex = (r, c, what) => {
      const a = index(r, nr, what);
      const b = index(c, nc, what);
      return a < 0 || b < 0 ? null : cells[a][b];
    };
    n.window = (r, c, wh, ww, color) => {
      if (!nr || !nc) return done(n);
      const hh = Math.round(clamp(num(wh, 1), 1, nr));
      const wc = Math.round(clamp(num(ww, 1), 1, nc));
      const rr_ = Math.round(clamp(num(r, 0), 0, nr - hh));
      const cc = Math.round(clamp(num(c, 0), 0, nc - wc));
      if (color) win.color = color;
      const target = { x: -w / 2 + cc * cell, y: -h / 2 + rr_ * cell, w: wc * cell, h: hh * cell };
      if (!win.on) {
        win.on = true;
        Object.assign(win, target);
        return K.tween(win, { a: 1 }, 250, 'out').then(() => n);
      }
      K.tween(win, { a: 1 }, 200, 'out');
      return K.tween(win, target, 450, 'inOut').then(() => n);
    };
    n.clearWindow = () => {
      win.on = false;
      K.tween(win, { a: 0 }, 250, 'inOut');
      return n;
    };
    n.set = (r, c, v) => {
      const it = cellIndex(r, c, 'grid.set');
      if (it) {
        it.v = v;
        it.bump = 0;
        K.tween(it, { bump: 1 }, 350, 'linear');
      }
      return n;
    };
    n.mark = (r, c, color) => {
      const it = cellIndex(r, c, 'grid.mark');
      if (it) it.mark = color === false || color === null ? null : (color || 'yellow');
      return n;
    };
    n.cellPos = (r, c) => {
      const a = clamp(num(r, 0), 0, Math.max(0, nr - 1));
      const b = clamp(num(c, 0), 0, Math.max(0, nc - 1));
      return [n.x + (-w / 2 + (b + 0.5) * cell) * n.scale, n.y + (-h / 2 + (a + 0.5) * cell) * n.scale];
    };
    return n;
  };

  /* ---------------------------------------------------------------- layers (neural network) */

  K.layers = function (sizes, opts) {
    const o = obj(opts);
    if (!Array.isArray(sizes)) warn('layers needs an array of sizes');
    const counts = (Array.isArray(sizes) ? sizes.slice(0, 12) : []).map((s) => Math.round(clamp(num(s, 1), 1, 16)));
    const nl = counts.length;
    const w = clamp(num(o.w, 600), 40, W);
    const h = clamp(num(o.h, 360), 40, H);
    const labels = Array.isArray(o.labels) ? o.labels.map(str) : [];
    const most = Math.max(1, ...counts);
    const radius = clamp(Math.min(h / most * 0.36, w / Math.max(1, nl) * 0.25), 3, most <= 3 ? 28 : 18); // small nets (numbers on them) get bigger nodes
    const px = (l) => (nl <= 1 ? 0 : -w / 2 + radius + (l * (w - 2 * radius)) / (nl - 1));
    const py = (l, i) => (i - (counts[l] - 1) / 2) * Math.min(h / most, radius * 3.6);
    const strength = (l, i) => {
      const v = Math.sin((l + 1) * 12.9898 + (i + 1) * 78.233) * 43758.5453;
      return 0.3 + 0.7 * (v - Math.floor(v));
    };
    const wave = { front: 0, amt: 0 };
    const back = { front: 0, amt: 0 }; // the backward (error) wave, output → input, red
    const marks = {};
    const vals = {};  // 'l,i' → { text, color, a }: a number on a node
    const wts = {};   // 'l,i,j' → { cur, v, a, label }: a link's weight (thickness, colour, number)
    let generation = 0;
    let backGen = 0;
    const wMax = () => Math.max(1, ...Object.values(wts).map((q) => Math.abs(q.v)));

    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'blue');
      const base = c.globalAlpha;
      for (let l = 0; l < nl - 1; l++) {
        const q = wave.front - l;
        for (let i = 0; i < counts[l]; i++) {
          for (let j = 0; j < counts[l + 1]; j++) {
            const x0 = px(l);
            const y0 = py(l, i);
            const x1 = px(l + 1);
            const y1 = py(l + 1, j);
            const wq = wts[l + ',' + i + ',' + j];
            c.globalAlpha = base * (wq ? 0.2 + 0.65 * wq.a : 0.2);
            c.strokeStyle = wq ? (wq.cur < 0 ? K.color('red') : K.color('green')) : PALETTE.grey;
            c.lineWidth = wq ? 1.5 + 6 * Math.min(1, Math.abs(wq.cur) / wMax()) * wq.a : 1.2;
            c.beginPath();
            c.moveTo(x0, y0);
            c.lineTo(x1, y1);
            c.stroke();
            const qb = (l + 1) - back.front; // the backward wave runs from x1 to x0
            if (back.amt > 0.01 && qb > 0 && qb < 1) {
              c.globalAlpha = base * back.amt * 0.9;
              c.strokeStyle = K.color('red');
              c.lineWidth = 3;
              c.beginPath();
              c.moveTo(lerp(x1, x0, Math.max(0, qb - 0.3)), lerp(y1, y0, Math.max(0, qb - 0.3)));
              c.lineTo(lerp(x1, x0, qb), lerp(y1, y0, qb));
              c.stroke();
            }
            if (wave.amt > 0.01 && q > 0 && q < 1) {
              c.globalAlpha = base * wave.amt * 0.8 * strength(l, i);
              c.strokeStyle = col;
              c.lineWidth = 2;
              c.beginPath();
              c.moveTo(lerp(x0, x1, Math.max(0, q - 0.3)), lerp(y0, y1, Math.max(0, q - 0.3)));
              c.lineTo(lerp(x0, x1, q), lerp(y0, y1, q));
              c.stroke();
            }
          }
        }
      }
      for (let l = 0; l < nl; l++) {
        const mark = marks[l];
        const lit = clamp((wave.front - l) * 4 + 1, 0, 1) * wave.amt;
        for (let i = 0; i < counts[l]; i++) {
          const x = px(l);
          const y = py(l, i);
          c.globalAlpha = base;
          c.beginPath();
          c.arc(x, y, radius, 0, Math.PI * 2);
          c.fillStyle = mark ? tint(mark, 0.35) : '#ffffff';
          c.fill();
          if (lit > 0.01) {
            c.globalAlpha = base * lit * strength(l, i);
            c.fillStyle = col;
            c.fill();
            c.globalAlpha = base * lit * 0.25 * strength(l, i);
            c.beginPath();
            c.arc(x, y, radius + 6, 0, Math.PI * 2);
            c.fill();
            c.beginPath();
            c.arc(x, y, radius, 0, Math.PI * 2);
          }
          const litB = clamp((l - back.front) * 4 + 1, 0, 1) * back.amt;
          if (litB > 0.01) {
            c.globalAlpha = base * litB * 0.3;
            c.fillStyle = K.color('red');
            c.beginPath();
            c.arc(x, y, radius + 7, 0, Math.PI * 2);
            c.fill();
            c.beginPath();
            c.arc(x, y, radius, 0, Math.PI * 2);
          }
          c.globalAlpha = base;
          c.strokeStyle = litB > 0.5 ? K.color('red') : mark ? K.color(mark) : col;
          c.lineWidth = mark || litB > 0.5 ? 4 : 2.5;
          c.stroke();
        }
        if (labels[l]) {
          const slotW = nl > 1 ? (w - 2 * radius) / (nl - 1) : w;
          lines(c, fit(labels[l], Math.max(30, slotW - 8), 2, 18, false, 10), px(l), h / 2 + 20,
            mark ? K.color(mark) : PALETTE.grey, false);
        }
      }
      // Weights' numbers sit on their links (40% along, near the source), node numbers above the node.
      for (const [k, q] of Object.entries(wts)) {
        if (q.label === false || q.a < 0.05) continue;
        const [l, i, j] = k.split(',').map(Number);
        const x = lerp(px(l), px(l + 1), 0.4);
        const y = lerp(py(l, i), py(l + 1, j), 0.4);
        c.globalAlpha = base * q.a;
        K.drawLabel(c, fmt(Math.round(q.cur * 100) / 100), x, y, { size: 22, bold: true, color: q.cur < 0 ? 'red' : 'green', border: q.cur < 0 ? 'red' : 'green', padX: 7, padY: 3 });
      }
      for (const [k, q] of Object.entries(vals)) {
        if (q.a < 0.05) continue;
        const [l, i] = k.split(',').map(Number);
        c.globalAlpha = base * q.a;
        K.drawLabel(c, q.text, px(l), py(l, i) - radius - 22, { size: 22, bold: true, color: q.color || 'ink', border: q.color || 'grey', padX: 8, padY: 3 });
      }
      c.globalAlpha = base;
    }, Object.assign({}, o, {
      color: o.color || 'blue',
      bounds: () => ({ x: -w / 2, y: -h / 2, w, h: h + (labels.length ? 40 : 0) })
    }));

    n.fire = (layer, ms) => {
      if (!nl) return done(n);
      const to = Math.round(clamp(num(layer, nl - 1), 0, nl - 1));
      const mine = ++generation;
      wave.front = 0;
      K.tween(wave, { amt: 1 }, 150, 'out');
      return K.tween(wave, { front: to }, num(ms, 900), 'linear').then(() => {
        K.wait(500).then(() => { if (mine === generation) K.tween(wave, { amt: 0 }, 600, 'inOut'); });
        return n;
      });
    };
    const nodeIdx = (layer, i, what) => {
      const l = index(layer, nl, what);
      if (l < 0) return null;
      const k = index(i, counts[l], what);
      return k < 0 ? null : [l, k];
    };
    // A number on one node (an activation, an output, an error); null removes it.
    n.value = (layer, i, v, color) => {
      const at = nodeIdx(layer, i, 'layers.value');
      if (!at) return n;
      const key = at.join(',');
      if (v === null || v === undefined || v === false) { delete vals[key]; return n; }
      const q = vals[key] || (vals[key] = { a: 0 });
      q.text = typeof v === 'number' ? fmt(v) : str(v);
      q.color = color || null;
      K.tween(q, { a: 1 }, 250, 'out');
      return n;
    };
    // A link's weight: its number, thickness and colour (green +, red -). Setting it again animates
    // the change over ms (the network learning). opts.label false hides the number.
    n.weight = (layer, i, j, v, ms, wopts) => {
      const at = nodeIdx(layer, i, 'layers.weight');
      if (!at || at[0] >= nl - 1) { if (at) warn('layers.weight: the last layer has no links out', layer); return done(n); }
      const jj = index(j, counts[at[0] + 1], 'layers.weight');
      if (jj < 0) return done(n);
      const key = at.join(',') + ',' + jj;
      const val = num(v, 0);
      const q = wts[key];
      const label = obj(wopts).label;
      if (!q) {
        wts[key] = { cur: val, v: val, a: 0, label: label === false ? false : true };
        return K.tween(wts[key], { a: 1 }, 300, 'out').then(() => n);
      }
      q.v = val;
      if (label !== undefined) q.label = label === false ? false : true;
      return K.tween(q, { cur: val }, num(ms, 700), 'inOut').then(() => n);
    };
    // The error flowing backward (backpropagation): a red wave from the output back to layer.
    n.back = (layer, ms) => {
      if (!nl) return done(n);
      const to = Math.round(clamp(num(layer, 0), 0, nl - 1));
      const mine = ++backGen;
      back.front = nl - 1;
      K.tween(back, { amt: 1 }, 150, 'out');
      return K.tween(back, { front: to }, num(ms, 1200), 'linear').then(() => {
        K.wait(700).then(() => { if (mine === backGen) K.tween(back, { amt: 0 }, 600, 'inOut'); });
        return n;
      });
    };
    // Canvas points to aim arrows and packets at.
    n.at = (layer, i) => {
      const at = nodeIdx(layer, i, 'layers.at') || [0, 0];
      return [n.x + px(at[0]) * n.scale, n.y + py(at[0], at[1]) * n.scale];
    };
    n.linkAt = (layer, i, j, f) => {
      const at = nodeIdx(layer, i, 'layers.linkAt') || [0, 0];
      const l = Math.min(at[0], Math.max(0, nl - 2));
      const jj = clamp(Math.round(num(j, 0)), 0, Math.max(0, (counts[l + 1] || 1) - 1));
      const t = clamp(num(f, 0.5), 0, 1);
      return [n.x + lerp(px(l), px(l + 1), t) * n.scale, n.y + lerp(py(l, at[1]), py(l + 1, jj), t) * n.scale];
    };
    n.highlight = (layer, color) => {
      const l = index(layer, nl, 'highlight');
      if (l >= 0) {
        if (color === false || color === null) delete marks[l];
        else marks[l] = color || 'orange';
      }
      return n;
    };
    return n;
  };

  /* ---------------------------------------------------------------- meter */

  K.meter = function (label, opts) {
    const o = obj(opts);
    const w = clamp(num(o.w, 260), 60, W);
    const max = num(o.max, 100) > 0 ? num(o.max, 100) : 100;
    const unit = str(o.unit);
    const text = str(label);
    const state = { v: clamp(num(o.value, 0), 0, max) };
    let target = state.v;

    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'red');
      const digits = Number.isInteger(target) ? (max <= 5 && !Number.isInteger(state.v) ? 1 : 0) : 1;
      const value = state.v.toFixed(digits) + (unit ? (unit === '%' ? '' : ' ') + unit : '');
      // The value keeps its size (raw): grown, it squeezed the meter's label smaller (2026-12-09).
      const fv = fit(value, w * 0.55, 1, 22, true, 11, true);
      lines(c, fit(text, Math.max(20, w - fv.width - 12), 1, 20, false, 11), -w / 2, -17, INK, false, 'left');
      lines(c, fv, w / 2, -17, col, true, 'right');
      roundRect(c, -w / 2, 3, w, 20, 10);
      c.fillStyle = '#e7e3da';
      c.fill();
      const fw = clamp(state.v / max, 0, 1) * w;
      if (fw > 0.5) {
        c.save();
        roundRect(c, -w / 2, 3, w, 20, 10);
        c.clip();
        roundRect(c, -w / 2 - 20, 3, fw + 20, 20, 10);
        c.fillStyle = col;
        c.fill();
        c.restore();
      }
    }, Object.assign({}, o, {
      color: o.color || 'red',
      bounds: () => ({ x: -w / 2, y: -32, w, h: 58 })
    }));

    n.set = (v, ms) => {
      const value = num(v, NaN);
      if (!Number.isFinite(value)) { warn('meter.set needs a number', v); return done(n); }
      target = clamp(value, 0, max);
      return K.tween(state, { v: target }, num(ms, 600), 'inOut').then(() => n);
    };
    return n;
  };

  /* ---------------------------------------------------------------- list */

  K.list = function (title_, items, opts) {
    const o = obj(opts);
    const w = clamp(num(o.w, 300), 100, W);
    const heading = str(title_);
    const rows = (Array.isArray(items) ? items.slice(0, 20) : []).map((s) => ({ text: str(s), done: 0 }));
    const sel = { i: 0, a: 0 };
    const head = heading ? 52 : 12;

    const layout = () => {
      const fits = rows.map((r) => fit(r.text, w - 70, 2, 19, false, 12));
      let heights = fits.map((f) => Math.max(40, f.lines.length * f.lh + 14));
      const sum = heights.reduce((a, b) => a + b, 0);
      const room = 600 - head;
      if (sum > room) heights = heights.map((v) => (v * room) / sum);
      const tops = [];
      let y = head;
      heights.forEach((v) => { tops.push(y); y += v; });
      return { fits, heights, tops, h: y + 12 };
    };

    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'blue');
      const L = layout();
      const top = -L.h / 2;
      const base = c.globalAlpha;
      softShadow(c);
      roundRect(c, -w / 2, top, w, L.h, 16);
      c.fillStyle = '#ffffff';
      c.fill();
      noShadow(c);
      c.strokeStyle = '#ddd8ce';
      c.lineWidth = 2;
      c.stroke();
      if (heading) {
        lines(c, fit(heading, w - 36, 1, 22, true, 13), -w / 2 + 18, top + 28, INK, true, 'left');
        c.beginPath();
        c.moveTo(-w / 2 + 16, top + 49);
        c.lineTo(w / 2 - 16, top + 49);
        c.stroke();
      }
      if (sel.a > 0.01 && rows.length) {
        const i0 = Math.floor(clamp(sel.i, 0, rows.length - 1));
        const i1 = Math.min(rows.length - 1, i0 + 1);
        const k = clamp(sel.i - i0, 0, 1);
        const y = lerp(L.tops[i0], L.tops[i1], k);
        const hh = lerp(L.heights[i0], L.heights[i1], k);
        c.globalAlpha = base * sel.a;
        roundRect(c, -w / 2 + 8, top + y + 2, w - 16, hh - 4, 10);
        c.fillStyle = tint(col, 0.16);
        c.fill();
        roundRect(c, -w / 2 + 8, top + y + 7, 5, hh - 14, 2.5);
        c.fillStyle = col;
        c.fill();
        c.globalAlpha = base;
      }
      rows.forEach((r, i) => {
        const cy = top + L.tops[i] + L.heights[i] / 2;
        const bx = -w / 2 + 30;
        const d = clamp(r.done, 0, 1);
        c.beginPath();
        c.arc(bx, cy, 10, 0, Math.PI * 2);
        c.fillStyle = d > 0.5 ? PALETTE.green : '#ffffff';
        c.fill();
        c.lineWidth = 2.5;
        c.strokeStyle = d > 0.5 ? PALETTE.green : (sel.a > 0.5 && Math.round(sel.i) === i ? col : '#b8b3a8');
        c.stroke();
        if (d > 0.01) {
          const a = clamp(d * 2, 0, 1);
          const b = clamp(d * 2 - 1, 0, 1);
          c.strokeStyle = d > 0.5 ? '#ffffff' : PALETTE.green;
          c.lineWidth = 3;
          c.beginPath();
          c.moveTo(bx - 5, cy);
          c.lineTo(lerp(bx - 5, bx - 1.5, a), lerp(cy, cy + 4, a));
          if (b > 0) c.lineTo(lerp(bx - 1.5, bx + 5, b), lerp(cy + 4, cy - 4, b));
          c.stroke();
        }
        lines(c, L.fits[i], -w / 2 + 50, cy + 1, d > 0.5 ? PALETTE.grey : INK, false, 'left');
      });
    }, Object.assign({}, o, {
      color: o.color || 'blue',
      bounds: () => {
        const L = layout();
        return { x: -w / 2, y: -L.h / 2, w, h: L.h };
      }
    }));

    n.active = (i) => {
      if (i === undefined || i === null || i === false || num(i, 0) < 0) {
        K.tween(sel, { a: 0 }, 250);
        return n;
      }
      const k = index(i, rows.length, 'list.active');
      if (k >= 0) {
        if (sel.a < 0.05) sel.i = k;
        K.tween(sel, { i: k, a: 1 }, 300, 'inOut');
      }
      return n;
    };
    n.done = (i) => {
      const k = index(i, rows.length, 'list.done');
      if (k >= 0) K.tween(rows[k], { done: 1 }, 400, 'out');
      return n;
    };
    n.setItem = (i, text) => {
      if (Math.round(num(i, -1)) === rows.length && rows.length < 20) rows.push({ text: str(text), done: 0 });
      else {
        const k = index(i, rows.length, 'list.setItem');
        if (k >= 0) rows[k].text = str(text);
      }
      return n;
    };
    return n;
  };

  /* ---------------------------------------------------------------- explainers (2026-12-09) */

  // Ready-made explainers for common concept shapes (a cause-and-effect chain, code running line by
  // line, a graph whose lines shift). One call replaces dozens of boxes, arrows and coordinates
  // (kit lessons spent most of their output on those, bench 2026-12-09), and the part keeps its
  // own numbers consistent: the judge's most common "correct" complaint was a caption, a variable
  // or a crossing point that contradicted what was shown.

  // A rectangle (local coordinates) other text must stay off: text drawn straight with fillText
  // (code, values in a table) is not in `placed` otherwise.
  function reserve(c, x, y, w, h) { if (placed && !inLabel) placed.push(toCanvas(c, x, y, w, h)); }
  const MONO = 'ui-monospace, "SFMono-Regular", "Cascadia Mono", "DejaVu Sans Mono", Menlo, Consolas, monospace';
  // Money and similar units go before the number, the rest after it ('%' without a space).
  function withUnit(v, unit) {
    const u = str(unit);
    const s = fmt(typeof v === 'number' ? Math.round(v * 100) / 100 : v);
    if (!u) return s;
    if (/^[$€£₹¥]$/.test(u)) return u + s;
    return s + (u === '%' ? '' : ' ') + u;
  }

  // One item of an explainer (chain, cycle, timeline): a rounded card with an optional icon, a bold
  // label and a grey sub line, shrunk to fit; `it.a` fades it in, `it.lit` lights it up.
  function itemBox(c, x, y, bw, bh, it, col) {
    const a = clamp(it.a, 0, 1);
    if (a <= 0.01) return;
    c.save();
    c.globalAlpha *= a;
    const s = 0.85 + 0.15 * a;
    c.translate(x, y);
    c.scale(s, s);
    const ic = K.color(it.color || col);
    if (it.lit > 0.01) { c.shadowColor = K.rgba(ic, 0.6 * it.lit); c.shadowBlur = 26 * it.lit; } else softShadow(c);
    roundRect(c, -bw / 2, -bh / 2, bw, bh, 16);
    c.fillStyle = it.lit > 0.5 ? tint(ic, 0.2) : tint(ic, 0.1);
    c.fill();
    noShadow(c);
    c.strokeStyle = ic;
    c.lineWidth = 3 + 2 * it.lit;
    c.stroke();
    let top = -bh / 2 + 10;
    if (it.icon) {
      c.save();
      c.translate(0, top + 24);
      drawIcon(c, it.icon, 44, ic);
      c.restore();
      top += 52;
    }
    // Shrinks until the text fits the room under the icon (or the box), as K.box does.
    const room = bh / 2 - 10 - top;
    let f, fs, mh, sh;
    // Starts big (the judge's most common complaint about explainers was tiny text in thin rows).
    for (let ms = 27, ss = 18; ; ms -= 1, ss = Math.max(11, ss - 1)) {
      f = fit(it.label, bw - 20, it.sub ? 2 : 3, ms, true, Math.min(ms, 13), true);
      fs = it.sub ? fit(it.sub, bw - 20, 2, ss, false, 11) : null;
      mh = f.lines.length * f.lh;
      sh = fs ? fs.lines.length * fs.lh + 2 : 0;
      if (mh + sh <= room || ms <= 13) break;
    }
    // Text centred in the room left under the icon (or in the whole box).
    const cy = it.icon ? (top + bh / 2 - 8) / 2 : 0;
    const start = cy - (mh + sh) / 2;
    lines(c, f, 0, start + mh / 2, INK, true);
    if (fs) lines(c, fs, 0, start + mh + sh / 2, PALETTE.grey, false);
    c.restore();
  }
  // Items as given to an explainer: strings or { label, sub, icon, color }.
  function itemsOf(items, max) {
    return (Array.isArray(items) ? items : []).slice(0, max).map((it) => {
      const v = typeof it === 'string' || typeof it === 'number' ? { label: String(it) } : obj(it);
      return { label: str(v.label), sub: str(v.sub || v.date), icon: v.icon ? str(v.icon) : '', color: typeof v.color === 'string' ? v.color : '', date: str(v.date), a: 0, lit: 0 };
    });
  }
  function arrowHead(c, x, y, ang, size) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - Math.cos(ang - 0.5) * size, y - Math.sin(ang - 0.5) * size);
    c.lineTo(x - Math.cos(ang + 0.5) * size, y - Math.sin(ang + 0.5) * size);
    c.closePath();
    c.fill();
  }

  /* chain: cause -> effect -> effect, revealed link by link */
  K.chain = function (items, opts) {
    const o = obj(opts);
    const list = (Array.isArray(items) ? items : []).slice(0, 6).map((it) => {
      const v = typeof it === 'string' || typeof it === 'number' ? { label: String(it) } : obj(it);
      return { label: str(v.label), sub: str(v.sub), icon: v.icon ? str(v.icon) : '', color: typeof v.color === 'string' ? v.color : '', a: 0, lit: 0 };
    });
    if (!list.length) warn('chain needs a list of items');
    const count = Math.max(1, list.length);
    const linkText = (Array.isArray(o.links) ? o.links : []).map(str);
    const w = clamp(num(o.w, 1180), 200, 1240);
    const gap = clamp(num(o.gap, count > 4 ? 48 : 64), 36, 200);
    const bw = clamp((w - gap * (count - 1)) / count, 90, 300);
    const hasIcon = list.some((it) => it.icon);
    const bh = clamp(num(o.h, hasIcon ? 180 : 140), 60, 260);
    const total = bw * count + gap * (count - 1);
    const bx = (i) => -total / 2 + bw / 2 + i * (bw + gap);
    const links = list.slice(1).map(() => ({ p: 0, pk: -1 }));
    const back = { p: 0, pk: -1, label: '' };
    let shown = 0; // items shown so far

    function boxDraw(c, it, i, col) { itemBox(c, bx(i), 0, bw, bh, it, col); }
    function arrowDraw(c, x0, x1, p, label, col, pk) {
      if (p <= 0.001) return;
      const xe = lerp(x0, x1, p);
      c.save();
      c.strokeStyle = col;
      c.fillStyle = col;
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x0, 0);
      c.lineTo(xe - 8, 0);
      c.stroke();
      c.beginPath();
      c.moveTo(xe, 0);
      c.lineTo(xe - 14, -8);
      c.lineTo(xe - 14, 8);
      c.closePath();
      c.fill();
      if (pk >= 0 && pk <= 1) {
        c.shadowColor = K.rgba(col, 0.8);
        c.shadowBlur = 12;
        dot(c, lerp(x0, x1, pk), 0, 8, col);
        c.shadowBlur = 0;
      }
      if (label && p > 0.6) {
        c.globalAlpha *= clamp((p - 0.6) / 0.4, 0, 1);
        K.drawLabel(c, label, (x0 + x1) / 2, -bh / 2 - 24, { size: 16, border: col, maxWidth: Math.max(80, gap + bw * 0.8) });
      }
      c.restore();
    }

    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'blue');
      const arrowCol = K.color(o.arrowColor || 'ink');
      links.forEach((L, i) => arrowDraw(c, bx(i) + bw / 2 + 6, bx(i + 1) - bw / 2 - 6, L.p, linkText[i] || '', arrowCol, L.pk));
      if (back.p > 0.001 && list.length > 1) {
        // The loop back (a cycle): under the boxes, from the last to the first.
        const x0 = bx(list.length - 1), x1 = bx(0), yb = bh / 2 + 8, dip = 70;
        const pts = [];
        for (let k = 0; k <= 40; k++) {
          const u = (k / 40) * back.p;
          const x = lerp(x0, x1, u);
          pts.push([x, yb + Math.sin(Math.PI * u) * dip + (u < 0.08 ? 0 : 0)]);
        }
        c.save();
        c.strokeStyle = arrowCol;
        c.fillStyle = arrowCol;
        c.lineWidth = 4;
        c.setLineDash([10, 8]);
        c.beginPath();
        pts.forEach((p, k) => (k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        c.stroke();
        c.setLineDash([]);
        const tip = pts[pts.length - 1], prev = pts[Math.max(0, pts.length - 4)];
        const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
        c.beginPath();
        c.moveTo(tip[0], tip[1]);
        c.lineTo(tip[0] - Math.cos(ang - 0.5) * 16, tip[1] - Math.sin(ang - 0.5) * 16);
        c.lineTo(tip[0] - Math.cos(ang + 0.5) * 16, tip[1] - Math.sin(ang + 0.5) * 16);
        c.closePath();
        c.fill();
        if (back.pk >= 0 && back.pk <= 1) dot(c, lerp(x0, x1, back.pk), yb + Math.sin(Math.PI * back.pk) * dip, 8, arrowCol);
        if (back.label && back.p > 0.6) K.drawLabel(c, back.label, (x0 + x1) / 2, yb + dip + 4, { size: 16, border: arrowCol, maxWidth: 360 });
        c.restore();
      }
      list.forEach((it, i) => boxDraw(c, it, i, col));
    }, Object.assign({}, o, {
      color: o.color || 'blue',
      glowShape: 'none',
      bounds: () => ({ x: -total / 2, y: -bh / 2 - 30, w: total, h: bh + 30 + (back.p > 0 ? 110 : 0) })
    }));

    const reveal = (i, ms) => { list[i].a = Math.max(list[i].a, 0.001); return K.tween(list[i], { a: 1 }, ms, 'out'); };
    const lightOnly = (i) => list.forEach((it, k) => K.tween(it, { lit: k === i ? 1 : 0 }, 300, 'out'));
    if (list.length) { shown = o.all ? list.length : 1; for (let i = 0; i < shown; i++) reveal(i, 300); if (!o.all) lightOnly(0); }
    if (o.all) links.forEach((L) => K.tween(L, { p: 1 }, 400, 'inOut'));

    // The next link: its arrow draws, a pulse runs along it, the next item appears and lights up.
    n.next = (label, ms) => {
      if (shown >= list.length) return done(n);
      const i = shown - 1;
      if (label !== undefined && label !== null && label !== '') linkText[i] = str(label);
      shown++;
      const L = links[i];
      const d = clamp(num(ms, 1300), 200, 6000);
      return K.tween(L, { p: 1 }, d * 0.45, 'inOut')
        .then(() => { L.pk = 0; return K.tween(L, { pk: 1 }, d * 0.35, 'inOut'); })
        .then(() => { L.pk = -1; lightOnly(i + 1); return reveal(i + 1, d * 0.2 + 100); })
        .then(() => n);
    };
    n.showAll = () => { while (shown < list.length) { reveal(shown, 300); shown++; } links.forEach((L) => K.tween(L, { p: 1 }, 400, 'inOut')); return n; };
    // Runs a pulse through the whole chain again, lighting each item in turn (a recap).
    n.run = async (ms) => {
      n.showAll();
      const d = clamp(num(ms, 600), 150, 4000);
      for (let i = 0; i < list.length; i++) {
        lightOnly(i);
        await K.wait(d * 0.5);
        if (i < links.length) { links[i].pk = 0; await K.tween(links[i], { pk: 1 }, d * 0.5, 'inOut'); links[i].pk = -1; }
      }
      if (back.p > 0.5) { back.pk = 0; await K.tween(back, { pk: 1 }, d, 'inOut'); back.pk = -1; lightOnly(0); }
      return n;
    };
    // A cycle: an arrow from the last item back to the first (under the chain).
    n.loop = (label, ms) => { n.showAll(); back.label = str(label); return K.tween(back, { p: 1 }, clamp(num(ms, 700), 100, 5000), 'inOut').then(() => n); };
    n.light = (i) => { const k = index(i, list.length, 'chain.light'); if (k >= 0) lightOnly(k); return n; };
    n.set = (i, label, sub) => {
      const k = index(i, list.length, 'chain.set');
      if (k >= 0) { if (label !== undefined) list[k].label = str(label); if (sub !== undefined) list[k].sub = str(sub); }
      return n;
    };
    // [x, y] on the canvas of item i (its top, bottom or centre), to aim a K.arrow or a K.packet.
    n.itemAt = (i, side) => {
      const k = index(i, list.length, 'chain.itemAt');
      const x = bx(Math.max(0, k)), y = side === 'top' ? -bh / 2 : side === 'bottom' ? bh / 2 : 0;
      return [n.x + x * n.scale, n.y + y * n.scale];
    };
    return n;
  };

  /* trace: code that runs line by line, with its variables and output beside it */
  K.trace = function (code, opts) {
    const o = obj(opts);
    const src = (Array.isArray(code) ? code.map(str) : str(code).split('\n')).slice(0, 24);
    const w = clamp(num(o.w, 1040), 400, 1240);
    const codeW = clamp(num(o.codeW, w * 0.58), 220, w - 180);
    const sideW = w - codeW - 20;
    const lineH = clamp(num(o.lineH, src.length > 12 ? 30 : src.length > 8 ? 38 : 46), 20, 52);
    const h = clamp(num(o.h, Math.max(260, src.length * lineH + 70)), 160, 600);
    const cur = { i: 0, a: 0 };
    const vars = [];
    const out = [];
    const title = str(o.title || o.lang || '');
    Object.keys(obj(o.vars)).forEach((k) => vars.push({ name: k, value: fmt(o.vars[k]), flash: 0 }));
    const VAR_H = 46;
    const varsH = Math.min(h * 0.55, 60 + Math.max(2, vars.length + 1) * VAR_H);

    function panel(c, x, y, pw, ph, head) {
      softShadow(c);
      roundRect(c, x, y, pw, ph, 14);
      c.fillStyle = '#ffffff';
      c.fill();
      noShadow(c);
      c.strokeStyle = '#ddd8ce';
      c.lineWidth = 2;
      c.stroke();
      if (head) lines(c, fit(head, pw - 30, 1, 18, true, 11), x + 16, y + 22, PALETTE.grey, true, 'left');
    }
    function monoFont(size) { return '500 ' + size + 'px ' + MONO; }

    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'purple');
      const left = -w / 2, top = -h / 2;
      // Code panel
      panel(c, left, top, codeW, h, title || 'code');
      reserve(c, left, top, codeW, h);
      const y0 = top + 46;
      let size = Math.round(lineH * 0.6);
      c.font = monoFont(size);
      const widest = src.reduce((m, l) => Math.max(m, c.measureText(l).width), 0);
      if (widest > codeW - 70) size = Math.max(11, Math.floor(size * (codeW - 70) / widest));
      if (cur.a > 0.01 && src.length) {
        const yy = y0 + clamp(cur.i, 0, src.length - 1) * lineH;
        c.save();
        c.globalAlpha *= cur.a;
        roundRect(c, left + 8, yy, codeW - 16, lineH, 8);
        c.fillStyle = tint(col, 0.18);
        c.fill();
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(left + 12, yy + lineH / 2 - 8);
        c.lineTo(left + 24, yy + lineH / 2);
        c.lineTo(left + 12, yy + lineH / 2 + 8);
        c.closePath();
        c.fill();
        c.restore();
      }
      c.font = monoFont(size);
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      src.forEach((l, i) => {
        const on = cur.a > 0.5 && Math.round(cur.i) === i;
        c.fillStyle = PALETTE.grey;
        c.font = monoFont(Math.round(size * 0.8));
        c.fillText(String(i + 1), left + 30, y0 + i * lineH + lineH / 2);
        c.font = monoFont(size);
        c.fillStyle = on ? INK : '#374151';
        c.fillText(l, left + 58, y0 + i * lineH + lineH / 2);
      });
      // Variables panel
      const vx = left + codeW + 20;
      panel(c, vx, top, sideW, varsH, 'variables');
      reserve(c, vx, top, sideW, varsH);
      vars.forEach((v, i) => {
        const yy = top + 50 + i * VAR_H;
        if (yy + VAR_H - 6 > top + varsH) return;
        if (v.flash > 0.01) {
          c.save();
          c.globalAlpha *= v.flash;
          roundRect(c, vx + 8, yy, sideW - 16, VAR_H - 6, 8);
          c.fillStyle = tint(PALETTE.yellow, 0.45);
          c.fill();
          c.restore();
        }
        c.font = monoFont(24);
        c.textAlign = 'left';
        c.fillStyle = INK;
        c.fillText(v.name, vx + 18, yy + (VAR_H - 6) / 2);
        c.textAlign = 'right';
        c.fillStyle = col;
        let s = v.value;
        const room = sideW - 40 - c.measureText(v.name + ' ').width;
        while (s.length > 1 && c.measureText(s).width > room) s = s.slice(0, -2) + '…';
        c.fillText(s, vx + sideW - 18, yy + (VAR_H - 6) / 2);
      });
      // Output panel
      const oy = top + varsH + 16, oh = h - varsH - 16;
      if (oh > 60) {
        panel(c, vx, oy, sideW, oh, 'output');
        reserve(c, vx, oy, sideW, oh);
        const fitN = Math.max(1, Math.floor((oh - 46) / 34));
        out.slice(-fitN).forEach((l, i) => {
          c.save();
          c.globalAlpha *= clamp(l.a, 0, 1);
          c.font = monoFont(23);
          c.textAlign = 'left';
          c.fillStyle = INK;
          let s = l.text;
          while (s.length > 1 && c.measureText(s).width > sideW - 34) s = s.slice(0, -2) + '…';
          c.fillText(s, vx + 16, oy + 52 + i * 34);
          c.restore();
        });
      }
    }, Object.assign({}, o, { color: o.color || 'purple', glowShape: 'none', bounds: () => ({ x: -w / 2, y: -h / 2, w, h }) }));

    const lineIndex = (k) => clamp(Math.round(num(k, 1)) - 1, 0, Math.max(0, src.length - 1));
    // Lines are numbered from 1, as shown.
    n.line = (k, ms) => {
      const i = lineIndex(k);
      if (cur.a < 0.05) cur.i = i;
      return Promise.all([K.tween(cur, { i, a: 1 }, clamp(num(ms, 350), 0, 3000), 'inOut')]).then(() => n);
    };
    n.set = (name, value) => {
      const key = str(name);
      if (!key) return n;
      let v = vars.find((x) => x.name === key);
      if (!v) { v = { name: key, value: '', flash: 0 }; vars.push(v); }
      v.value = fmt(value);
      v.flash = 1;
      K.tween(v, { flash: 0 }, 900, 'in');
      return n;
    };
    n.print = (text) => {
      const l = { text: str(text), a: 0 };
      out.push(l);
      if (out.length > 40) out.shift();
      K.tween(l, { a: 1 }, 250, 'out');
      return n;
    };
    // One execution step: highlight line k, then update the variables and print, then pause.
    n.step = (k, s, ms) => {
      const st = obj(s);
      return n.line(k).then(() => {
        Object.keys(obj(st.vars)).forEach((name) => n.set(name, st.vars[name]));
        if (st.out !== undefined && st.out !== null) n.print(st.out);
        return K.wait(clamp(num(ms !== undefined ? ms : st.ms, 900), 0, 10000));
      }).then(() => n);
    };
    n.done = () => { K.tween(cur, { a: 0 }, 300, 'inOut'); return n; };
    n.lineAt = (k) => [n.x + (-w / 2 + codeW) * n.scale, n.y + (-h / 2 + 46 + lineIndex(k) * lineH + lineH / 2) * n.scale];
    n.varAt = (name) => {
      const i = Math.max(0, vars.findIndex((x) => x.name === str(name)));
      return [n.x + (-w / 2 + codeW + 20) * n.scale, n.y + (-h / 2 + 50 + i * VAR_H + (VAR_H - 6) / 2) * n.scale];
    };
    return n;
  };

  /* graph: axes, lines and curves that can shift, and where two lines cross */
  K.graph = function (opts) {
    const o = obj(opts);
    const w = clamp(num(o.w, 560), 160, 1200);
    const h = clamp(num(o.h, 380), 120, 560);
    const x0 = num(o.xMin, 0), x1 = num(o.xMax, 10) > x0 ? num(o.xMax, 10) : x0 + 10;
    const y0 = num(o.yMin, 0), y1 = num(o.yMax, 10) > y0 ? num(o.yMax, 10) : y0 + 10;
    const xLabel = str(o.xLabel), yLabel = str(o.yLabel);
    const xUnit = str(o.xUnit), yUnit = str(o.yUnit);
    const L = -w / 2, B = h / 2;
    const px = (x) => L + ((x - x0) / (x1 - x0)) * w;
    const py = (y) => B - ((y - y0) / (y1 - y0)) * h;
    const curves = new Map(); // name -> { pts (data), dx, dy, p, color, label }
    const crosses = [];       // { a, b, label, color, a_: alpha }
    const dots = new Map();   // name -> { x, y, label, color, a }
    const show = { a: 0 };

    const ptsOf = (cv) => cv.pts.map(([x, y]) => [x + cv.dx, y + cv.dy]);
    function crossOf(a, b) {
      const A = curves.get(a), Bc = curves.get(b);
      if (!A || !Bc) return null;
      const pa = ptsOf(A), pb = ptsOf(Bc);
      for (let i = 1; i < pa.length; i++) {
        for (let j = 1; j < pb.length; j++) {
          const [ax, ay] = pa[i - 1], [bx, by] = pa[i], [cx, cy] = pb[j - 1], [dx, dy] = pb[j];
          const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
          if (Math.abs(den) < 1e-12) continue;
          const u = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
          const v = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
          if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return { x: ax + u * (bx - ax), y: ay + u * (by - ay) };
        }
      }
      return null;
    }

    const n = K.node((c, t, node) => {
      const ink = INK;
      c.save();
      c.globalAlpha *= clamp(show.a, 0, 1);
      // Axes
      c.strokeStyle = ink;
      c.fillStyle = ink;
      c.lineWidth = 3;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(L, B - h - 10);
      c.lineTo(L, B);
      c.lineTo(L + w + 10, B);
      c.stroke();
      [[L, B - h - 18, -Math.PI / 2], [L + w + 18, B, 0]].forEach(([x, y, a]) => {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x - Math.cos(a - 0.5) * 12, y - Math.sin(a - 0.5) * 12);
        c.lineTo(x - Math.cos(a + 0.5) * 12, y - Math.sin(a + 0.5) * 12);
        c.closePath();
        c.fill();
      });
      if (xLabel) lines(c, fit(xLabel, Math.max(120, w * 0.6), 1, 18, true, 11), L + w, B + 46, PALETTE.grey, true, 'right');
      if (yLabel) lines(c, fit(yLabel, 300, 1, 18, true, 11), L - 4, B - h - 34, PALETTE.grey, true, 'left');
      c.restore();
      // Curves
      const ends = [];
      curves.forEach((cv) => {
        if (cv.p <= 0.001) return;
        const pts = ptsOf(cv).map(([x, y]) => [px(x), py(y)]);
        const col = K.color(cv.color);
        let total = 0;
        for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const lim = total * clamp(cv.p, 0, 1);
        c.save();
        c.beginPath();
        c.rect(L - 2, B - h - 4, w + 8, h + 6);
        c.clip();
        c.strokeStyle = col;
        c.lineWidth = 5;
        c.lineJoin = 'round';
        c.lineCap = 'round';
        c.beginPath();
        let run = 0, end = pts[0];
        c.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) {
          const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          if (run + seg >= lim) { const k = seg ? (lim - run) / seg : 0; end = [lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]; c.lineTo(end[0], end[1]); break; }
          run += seg;
          end = pts[i];
          c.lineTo(end[0], end[1]);
        }
        c.stroke();
        c.restore();
        if (cv.label && cv.p > 0.95) {
          const last = pts[pts.length - 1];
          ends.push({ cv, x: clamp(last[0], L + 20, L + w - 20), y: clamp(last[1], B - h, B) - 22 });
        }
      });
      // Line names at the line ends, pushed apart: two lines ending close together put their
      // names on top of each other (compound vs simple interest, bench 2026-12-09).
      ends.sort((p, q) => p.y - q.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 34 && Math.abs(ends[i].x - ends[i - 1].x) < 200) ends[i].y = ends[i - 1].y + 34;
      ends.forEach((e) => K.drawLabel(c, e.cv.label, e.x, e.y, { size: 18, color: e.cv.color, border: e.cv.color, bold: true, maxWidth: 220 }));
      // Crossing points: dashed guides to both axes with their values (computed, so they always agree)
      crosses.forEach((cr) => {
        if (cr.a <= 0.01) return;
        const p = crossOf(cr.a_name, cr.b_name);
        if (!p) return;
        const X = px(p.x), Y = py(p.y);
        const col = K.color(cr.color);
        c.save();
        c.globalAlpha *= clamp(cr.a, 0, 1);
        c.strokeStyle = col;
        c.lineWidth = 2;
        c.setLineDash([7, 6]);
        c.beginPath();
        c.moveTo(X, Y);
        c.lineTo(L, Y);
        c.moveTo(X, Y);
        c.lineTo(X, B);
        c.stroke();
        c.setLineDash([]);
        c.shadowColor = K.rgba(col, 0.7);
        c.shadowBlur = 14;
        dot(c, X, Y, 9, col);
        c.shadowBlur = 0;
        const round = (v, span) => { const d = span >= 50 ? 0 : span >= 5 ? 1 : 2; return Math.round(v * 10 ** d) / 10 ** d; };
        K.drawLabel(c, withUnit(round(p.y, y1 - y0), yUnit), L - 8, Y, { size: 17, color: col, border: col, bold: true, align: 'right', maxWidth: 140 });
        K.drawLabel(c, withUnit(round(p.x, x1 - x0), xUnit), X, B + 20, { size: 17, color: col, border: col, bold: true, maxWidth: 140 });
        if (cr.label) K.drawLabel(c, cr.label, X + 16, Y - 26, { size: 18, border: col, align: 'left', maxWidth: 240 });
        c.restore();
      });
      dots.forEach((d) => {
        if (d.a <= 0.01) return;
        const col = K.color(d.color);
        c.save();
        c.globalAlpha *= clamp(d.a, 0, 1);
        dot(c, px(d.x), py(d.y), 9, col);
        if (d.label) K.drawLabel(c, d.label, px(d.x) + 14, py(d.y) - 22, { size: 17, border: col, align: 'left', maxWidth: 220 });
        c.restore();
      });
    }, Object.assign({}, o, { glowShape: 'none', bounds: () => ({ x: L - 60, y: B - h - 50, w: w + 80, h: h + 110 }) }));
    K.tween(show, { a: 1 }, 300, 'out');

    // line(name, [[x, y], …] or (x) => y, { color, label, ms }): draws itself in (data units).
    n.line = (name, data, lo) => {
      const key = str(name) || 'line' + (curves.size + 1);
      const op = obj(lo);
      let pts = [];
      if (typeof data === 'function') {
        for (let i = 0; i <= 80; i++) {
          const x = x0 + ((x1 - x0) * i) / 80;
          let y = NaN;
          try { y = Number(data(x)); } catch (e) { y = NaN; }
          if (Number.isFinite(y)) pts.push([x, y]);
        }
      } else if (Array.isArray(data)) pts = data.filter((p) => Array.isArray(p) && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))).map((p) => [Number(p[0]), Number(p[1])]);
      if (pts.length < 2) { warn('graph.line needs 2 points or a function', name); return done(n); }
      const cv = { pts, dx: 0, dy: 0, p: 0, color: typeof op.color === 'string' ? op.color : 'blue', label: str(op.label) };
      curves.set(key, cv);
      return K.tween(cv, { p: 1 }, clamp(num(op.ms, 900), 0, 6000), 'inOut').then(() => n);
    };
    // shift(name, dx, dy, ms): moves a whole line (a demand curve shifting right); crossings follow.
    n.shift = (name, dx, dy, ms) => {
      const cv = curves.get(str(name));
      if (!cv) { warn('graph.shift: no line', name); return done(n); }
      return K.tween(cv, { dx: cv.dx + num(dx, 0), dy: cv.dy + num(dy, 0) }, clamp(num(ms, 1200), 0, 8000), 'inOut').then(() => n);
    };
    // cross(a, b, { label, color }): marks where lines a and b cross, with its values on the axes.
    n.cross = (a, b, co) => {
      const op = obj(co);
      const cr = { a_name: str(a), b_name: str(b), label: str(op.label), color: typeof op.color === 'string' ? op.color : 'orange', a: 0 };
      crosses.push(cr);
      return K.tween(cr, { a: 1 }, 400, 'out').then(() => n);
    };
    // crossAt(a, b) → { x, y } in data units (null when they do not cross): say the real numbers.
    n.crossAt = (a, b) => crossOf(str(a), str(b));
    n.dot = (name, x, y, dopts) => {
      const op = obj(dopts);
      const key = str(name) || 'dot' + (dots.size + 1);
      let d = dots.get(key);
      if (!d) { d = { x: num(x, x0), y: num(y, y0), label: '', color: 'red', a: 0 }; dots.set(key, d); }
      d.label = op.label !== undefined ? str(op.label) : d.label;
      if (typeof op.color === 'string') d.color = op.color;
      const ms = clamp(num(op.ms, 600), 0, 8000);
      return K.tween(d, { x: num(x, d.x), y: num(y, d.y), a: 1 }, ms, 'inOut').then(() => n);
    };
    n.erase = (name) => {
      const key = str(name);
      const cv = curves.get(key), d = dots.get(key);
      if (cv) K.tween(cv, { p: 0 }, 300, 'inOut').then(() => curves.delete(key));
      if (d) K.tween(d, { a: 0 }, 300, 'inOut').then(() => dots.delete(key));
      for (let i = crosses.length - 1; i >= 0; i--) if (crosses[i].a_name === key || crosses[i].b_name === key) crosses.splice(i, 1);
      return n;
    };
    // at(x, y) → [x, y] on the canvas for a data point, to aim a K.arrow or a K.packet.
    n.pointAt = (x, y) => [n.x + px(num(x, x0)) * n.scale, n.y + py(num(y, y0)) * n.scale];
    return n;
  };

  /* cycle: steps round a circle that come back to the start (water cycle, Krebs cycle) */
  K.cycle = function (items, opts) {
    const o = obj(opts);
    const list = itemsOf(items, 8);
    if (list.length < 2) warn('cycle needs 2 or more items');
    const N = Math.max(1, list.length);
    const R = clamp(num(o.r, N > 5 ? 190 : 170), 100, 280);
    const hasIcon = list.some((it) => it.icon);
    const hasSub = list.some((it) => it.sub);
    const bw = clamp(num(o.w, N > 5 ? 210 : 250), 100, 300), bh = clamp(num(o.h, hasIcon ? (hasSub ? 150 : 130) : 100), 56, 200);
    const center = str(o.center || o.title);
    // Ellipse wider than tall (the canvas is 16:9), kept inside the canvas below the title strip:
    // a ring with r: 300 ran off the right edge (bench 2026-12-09).
    const RX = Math.min(R * 1.7, 610 - bw / 2), RY = Math.min(R, 275 - bh / 2);
    const ang = (i) => -Math.PI / 2 + (i * Math.PI * 2) / N;
    const at = (i) => [Math.cos(ang(i)) * RX, Math.sin(ang(i)) * RY];
    const links = list.map(() => ({ p: 0, pk: -1, label: '' }));
    let shown = 0;
    // Arc between two boxes along the ellipse, trimmed so it starts and ends outside them.
    function arc(i) {
      const a0 = ang(i), a1 = ang(i) + (Math.PI * 2) / N, pts = [];
      for (let k = 0; k <= 48; k++) { const a = lerp(a0, a1, k / 48); pts.push([Math.cos(a) * RX, Math.sin(a) * RY]); }
      const [sx, sy] = at(i), [ex, ey] = at((i + 1) % N);
      const out = (p, cx, cy) => Math.abs(p[0] - cx) > bw / 2 + 8 || Math.abs(p[1] - cy) > bh / 2 + 8;
      let s0 = 0, s1 = pts.length - 1;
      while (s0 < s1 && !out(pts[s0], sx, sy)) s0++;
      while (s1 > s0 && !out(pts[s1], ex, ey)) s1--;
      return pts.slice(s0, s1 + 1);
    }
    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'blue');
      const ac = K.color(o.arrowColor || 'ink');
      if (center) lines(c, fit(center, RX * 0.9, 2, 26, true, 14), 0, 0, PALETTE.grey, true);
      links.forEach((L, i) => {
        if (L.p <= 0.001 || N < 2) return;
        const pts = arc(i);
        if (pts.length < 2) return;
        const m = Math.max(2, Math.round(pts.length * clamp(L.p, 0, 1)));
        c.save();
        c.strokeStyle = ac;
        c.fillStyle = ac;
        c.lineWidth = 4;
        c.lineCap = 'round';
        c.beginPath();
        pts.slice(0, m).forEach((p, k) => (k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        c.stroke();
        const tip = pts[m - 1], prev = pts[Math.max(0, m - 3)];
        arrowHead(c, tip[0], tip[1], Math.atan2(tip[1] - prev[1], tip[0] - prev[0]), 16);
        if (L.pk >= 0 && L.pk <= 1) { const q = pts[Math.min(pts.length - 1, Math.round(L.pk * (pts.length - 1)))]; c.shadowColor = K.rgba(ac, 0.8); c.shadowBlur = 12; dot(c, q[0], q[1], 8, ac); c.shadowBlur = 0; }
        if (L.label && L.p > 0.6) {
          // Outside the ring, at the middle of the arc, so it does not cover the centre title.
          const mid = pts[Math.floor(pts.length / 2)], d = Math.hypot(mid[0], mid[1]) || 1;
          c.globalAlpha *= clamp((L.p - 0.6) / 0.4, 0, 1);
          K.drawLabel(c, L.label, mid[0] + (mid[0] / d) * 34, mid[1] + (mid[1] / d) * 30, { size: 16, border: ac, maxWidth: 200 });
        }
        c.restore();
      });
      list.forEach((it, i) => { const [x, y] = at(i); itemBox(c, x, y, bw, bh, it, col); });
    }, Object.assign({}, o, { color: o.color || 'blue', glowShape: 'none', bounds: () => ({ x: -RX - bw / 2, y: -RY - bh / 2, w: RX * 2 + bw, h: RY * 2 + bh }) }));
    const reveal = (i, ms) => { list[i].a = Math.max(list[i].a, 0.001); return K.tween(list[i], { a: 1 }, ms, 'out'); };
    const lightOnly = (i) => list.forEach((it, k) => K.tween(it, { lit: k === i ? 1 : 0 }, 300, 'out'));
    if (list.length) { shown = o.all ? N : 1; for (let i = 0; i < shown; i++) reveal(i, 300); if (o.all) links.forEach((L) => K.tween(L, { p: 1 }, 400, 'inOut')); else lightOnly(0); }
    const go = (i, d) => K.tween(links[i], { p: 1 }, d * 0.45, 'inOut')
      .then(() => { links[i].pk = 0; return K.tween(links[i], { pk: 1 }, d * 0.35, 'inOut'); })
      .then(() => { links[i].pk = -1; lightOnly((i + 1) % N); });
    // The next step: an arrow round the ring to the next item (after the last, back to the first).
    n.next = (label, ms) => {
      const d = clamp(num(ms, 1300), 200, 6000);
      const i = shown - 1;
      if (i >= N || N < 2 || (i === N - 1 && links[i].p >= 1)) return done(n);
      if (label !== undefined && label !== null && label !== '') links[i].label = str(label);
      if (shown < N) { shown++; return go(i, d).then(() => reveal(i + 1, d * 0.2 + 100)).then(() => n); }
      return go(i, d).then(() => n); // closes the loop
    };
    n.showAll = () => { while (shown < N) { reveal(shown, 300); shown++; } links.forEach((L) => K.tween(L, { p: 1 }, 400, 'inOut')); return n; };
    // Goes round the whole cycle again, lighting each item in turn (a recap); `times` laps.
    n.run = async (ms, times) => {
      n.showAll();
      const d = clamp(num(ms, 600), 150, 4000);
      for (let lap = 0; lap < clamp(num(times, 1), 1, 3); lap++) {
        for (let i = 0; i < N; i++) { lightOnly(i); links[i].pk = 0; await K.tween(links[i], { pk: 1 }, d, 'inOut'); links[i].pk = -1; }
      }
      lightOnly(0);
      return n;
    };
    n.light = (i) => { const k = index(i, N, 'cycle.light'); if (k >= 0) lightOnly(k); return n; };
    n.set = (i, label, sub) => { const k = index(i, N, 'cycle.set'); if (k >= 0) { if (label !== undefined) list[k].label = str(label); if (sub !== undefined) list[k].sub = str(sub); } return n; };
    n.itemAt = (i, side) => { const k = Math.max(0, index(i, N, 'cycle.itemAt')); const [x, y] = at(k); const dy = side === 'top' ? -bh / 2 : side === 'bottom' ? bh / 2 : 0; return [n.x + x * n.scale, n.y + (y + dy) * n.scale]; };
    return n;
  };

  /* compare: two things side by side, one row (aspect) at a time */
  K.compare = function (names, rows, opts) {
    const o = obj(opts);
    const nm = (Array.isArray(names) ? names : []).map(str);
    const A = nm[0] || 'A', Bn = nm[1] || 'B';
    const rs = (Array.isArray(rows) ? rows : []).slice(0, 8).map((r) => {
      const v = Array.isArray(r) ? r : [obj(r).aspect, obj(r).a, obj(r).b];
      return { k: str(v[0]), a: str(v[1]), b: str(v[2]), al: 0, win: '', wa: 0 };
    });
    if (!rs.length) warn('compare needs rows: [aspect, first, second]');
    const w = clamp(num(o.w, 1000), 400, 1240);
    const ca = typeof o.colors?.[0] === 'string' ? o.colors[0] : 'blue', cb = typeof o.colors?.[1] === 'string' ? o.colors[1] : 'orange';
    const kw = w * 0.26, vw = (w - kw) / 2;
    const rh = clamp(num(o.rowH, rs.length > 5 ? 58 : 70), 40, 110);
    const hh = 64, h = hh + rs.length * rh;
    const L = -w / 2, T = -h / 2;
    let shown = 0;
    const head = { a: 0 };
    const n = K.node((c) => {
      const colA = K.color(ca), colB = K.color(cb);
      c.save();
      c.globalAlpha *= clamp(head.a, 0, 1);
      [[A, colA, L + kw], [Bn, colB, L + kw + vw]].forEach(([t, col, x]) => {
        roundRect(c, x + 6, T, vw - 12, hh - 8, 14);
        c.fillStyle = tint(col, 0.16);
        c.fill();
        c.strokeStyle = col;
        c.lineWidth = 3;
        c.stroke();
        lines(c, fit(t, vw - 30, 1, 24, true, 12), x + vw / 2, T + (hh - 8) / 2, col, true);
      });
      c.restore();
      rs.forEach((r, i) => {
        if (r.al <= 0.01) return;
        const y = T + hh + i * rh;
        c.save();
        c.globalAlpha *= clamp(r.al, 0, 1);
        if (i % 2 === 0) { roundRect(c, L, y + 2, w, rh - 4, 10); c.fillStyle = 'rgba(0,0,0,0.035)'; c.fill(); }
        lines(c, fit(r.k, kw - 20, 2, 19, true, 11), L + 12, y + rh / 2, PALETTE.grey, true, 'left');
        [[r.a, 'a', colA, L + kw], [r.b, 'b', colB, L + kw + vw]].forEach(([t, side, col, x]) => {
          if (r.win === side && r.wa > 0.01) {
            c.save();
            c.globalAlpha *= r.wa;
            roundRect(c, x + 10, y + 5, vw - 20, rh - 10, 10);
            c.strokeStyle = col;
            c.lineWidth = 3;
            c.shadowColor = K.rgba(col, 0.5);
            c.shadowBlur = 14;
            c.stroke();
            c.restore();
          }
          lines(c, fit(t, vw - 36, 2, 19, false, 11), x + vw / 2, y + rh / 2, INK, r.win === side);
        });
        reserve(c, L, y, w, rh);
        c.restore();
      });
    }, Object.assign({}, o, { glowShape: 'none', bounds: () => ({ x: L, y: T, w, h }) }));
    K.tween(head, { a: 1 }, 400, 'out');
    if (o.all) { rs.forEach((r) => K.tween(r, { al: 1 }, 400, 'out')); shown = rs.length; }
    // The next row (aspect) appears; `win` ('a' or 'b', or the name) rings the side that wins it.
    n.next = (win, ms) => {
      if (shown >= rs.length) return done(n);
      const r = rs[shown++];
      const p = K.tween(r, { al: 1 }, clamp(num(ms, 600), 0, 4000), 'out');
      if (win) n.mark(shown - 1, win);
      return p.then(() => n);
    };
    n.showAll = () => { rs.forEach((r) => K.tween(r, { al: 1 }, 400, 'out')); shown = rs.length; return n; };
    n.mark = (i, side) => {
      const k = index(i, rs.length, 'compare.mark');
      if (k < 0) return n;
      const sd = str(side).toLowerCase();
      rs[k].win = sd === 'a' || sd === A.toLowerCase() || sd === 'left' ? 'a' : sd === 'b' || sd === Bn.toLowerCase() || sd === 'right' ? 'b' : '';
      K.tween(rs[k], { wa: 1 }, 400, 'out');
      return n;
    };
    n.rowAt = (i, side) => {
      const k = Math.max(0, index(i, rs.length, 'compare.rowAt'));
      const sd = str(side).toLowerCase();
      const x = sd === 'a' || sd === 'left' ? L + kw + vw / 2 : sd === 'b' || sd === 'right' ? L + kw + vw * 1.5 : L + kw / 2;
      return [n.x + x * n.scale, n.y + (T + hh + k * rh + rh / 2) * n.scale];
    };
    return n;
  };

  /* timeline: events along a line in time order, revealed one by one */
  K.timeline = function (events, opts) {
    const o = obj(opts);
    const list = itemsOf(events, 8);
    if (!list.length) warn('timeline needs events');
    const N = Math.max(1, list.length);
    const w = clamp(num(o.w, 1120), 300, 1240);
    const gap = w / N;
    const bw = clamp(num(o.itemW, gap - 16), 100, 300);
    const hasIcon = list.some((it) => it.icon);
    const bh = clamp(num(o.h, hasIcon ? 160 : 120), 56, 220);
    const ex = (i) => -w / 2 + gap / 2 + i * gap;
    // Alternate above and below the line so neighbours do not touch (only when they are narrow).
    const alt = N > 4;
    const ey = (i) => (alt ? (i % 2 ? 1 : -1) : -1) * (bh / 2 + 52);
    const line = { p: 0 };
    const marker = { x: 0, a: 0 };
    let shown = 0;
    const n = K.node((c, t, node) => {
      const col = K.color(node.color, 'blue');
      const xe = lerp(-w / 2, w / 2, clamp(line.p, 0, 1));
      c.save();
      c.strokeStyle = INK;
      c.fillStyle = INK;
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-w / 2, 0);
      c.lineTo(xe, 0);
      c.stroke();
      if (line.p > 0.98) arrowHead(c, w / 2 + 10, 0, 0, 16);
      c.restore();
      list.forEach((it, i) => {
        if (it.a <= 0.01) return;
        const x = ex(i), y = ey(i);
        c.save();
        c.globalAlpha *= clamp(it.a, 0, 1);
        c.strokeStyle = K.color(it.color || col);
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, y + (y < 0 ? bh / 2 : -bh / 2));
        c.stroke();
        dot(c, x, 0, 9 + 4 * it.lit, K.color(it.color || col));
        // The date on the other side of the line from the card.
        if (it.date) K.drawLabel(c, it.date, x, y < 0 ? 26 : -26, { size: 17, bold: true, color: it.color || node.color, border: it.color || node.color, maxWidth: gap - 6 });
        c.restore();
        itemBox(c, x, y, bw, bh, { ...it, sub: it.date && it.sub === it.date ? '' : it.sub }, col);
      });
      // The current event: a ring round its dot (an arrow above the line covered the date).
      if (marker.a > 0.01) {
        c.save();
        c.globalAlpha *= marker.a;
        c.strokeStyle = K.color('orange');
        c.lineWidth = 4;
        c.beginPath();
        c.arc(marker.x, 0, 19, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
    }, Object.assign({}, o, { color: o.color || 'blue', glowShape: 'none', bounds: () => ({ x: -w / 2, y: -bh - 60, w: w + 20, h: (bh + 60) * 2 }) }));
    const lightOnly = (i) => list.forEach((it, k) => K.tween(it, { lit: k === i ? 1 : 0 }, 300, 'out'));
    K.tween(line, { p: 1 }, 600, 'inOut');
    const reveal = (i, d) => { list[i].a = Math.max(list[i].a, 0.001); lightOnly(i); K.tween(marker, { x: ex(i), a: 1 }, d * 0.6, 'inOut'); return K.tween(list[i], { a: 1 }, d, 'out'); };
    if (o.all) { list.forEach((it, i) => K.tween(it, { a: 1 }, 400, 'out')); shown = N; }
    // The next event: the marker moves along the line and its card appears.
    n.next = (ms) => {
      if (shown >= list.length) return done(n);
      return reveal(shown++, clamp(num(ms, 1100), 100, 5000)).then(() => n);
    };
    n.showAll = () => { while (shown < list.length) reveal(shown++, 300); return n; };
    n.light = (i) => { const k = index(i, N, 'timeline.light'); if (k >= 0) { lightOnly(k); K.tween(marker, { x: ex(k), a: 1 }, 500, 'inOut'); } return n; };
    n.itemAt = (i) => { const k = Math.max(0, index(i, N, 'timeline.itemAt')); return [n.x + ex(k) * n.scale, n.y + ey(k) * n.scale]; };
    return n;
  };

  /* diagram: parts and links, placed by the layout library (2026-12-17) */

  // K.diagram(parts, links, { x, y, w = 1180, h = 500, dir = 'auto', hidden, arrowColor }) → node.
  // Lessons place every part by hand, and the bench judge's most common complaint is crowding and
  // crossing (I-169). Here the lesson names only the parts and which leads to which; dagre
  // (@dagrejs/dagre, MIT, sent into the card with the kit as window.dagre) places them in ranks
  // with few crossings. Without dagre (the standalone check page) a simple layered layout is used.
  // The parts are ordinary K.box and K.arrow nodes, so they draw on, glow, carry packets and are
  // framed by the camera like any other. parts: strings or { id, label, sub, icon, color } (at
  // most 14; id defaults to the label). links: [from, to, label?] or { from, to, label } (at most 24).
  // dir: 'LR' (left to right), 'TB' (top to bottom) or 'auto' (whichever lets the parts be bigger).
  K.diagram = function (partsIn, linksIn, opts) {
    const o = obj(opts);
    const parts = [];
    const byId = {};
    for (const it of (Array.isArray(partsIn) ? partsIn : []).slice(0, 14)) {
      const v = typeof it === 'string' || typeof it === 'number' ? { label: String(it) } : obj(it);
      const id = str(v.id || v.label).trim();
      if (!id || has(byId, id)) { warn('diagram: a part needs its own id or label', id); continue; }
      const p = { id, label: str(v.label || v.id), sub: str(v.sub), icon: v.icon ? str(v.icon) : '', color: typeof v.color === 'string' ? v.color : '' };
      parts.push(p);
      byId[id] = p;
    }
    if (!parts.length) warn('diagram needs a list of parts');
    const links = [];
    for (const it of (Array.isArray(linksIn) ? linksIn : []).slice(0, 24)) {
      const v = Array.isArray(it) ? { from: it[0], to: it[1], label: it[2] } : obj(it);
      const a = str(v.from).trim(), b = str(v.to).trim();
      if (!has(byId, a) || !has(byId, b) || a === b) { warn('diagram: a link names a missing part', a, '->', b); continue; }
      links.push({ a, b, label: str(v.label) });
    }

    // Each box as wide as its words need (2 lines at most), so nothing is squeezed into "…".
    for (const p of parts) {
      const icon = p.icon ? 52 : 0;
      const nat = Math.max(fit(p.label, 1e4, 1, 20, true, 20).width, p.sub ? Math.min(220, fit(p.sub, 1e4, 1, 16, false, 16).width) : 0);
      const one = nat + 34 + icon;
      p.w = clamp(one <= 270 ? one : Math.max(nat / 2 + 44, 200) + icon, 150, 290);
      const lines2 = fit(p.label, p.w - 34 - icon, 3, 20, true, 14).lines.length > 1;
      p.h = 70 + (lines2 ? 26 : 0) + (p.sub ? 26 : 0);
    }

    // Links that go back to an earlier part (a loop: the water cycle) are found by a depth-first walk
    // from the parts with nothing coming in, then the first part; they are left out of the layout
    // and drawn as dashed return arrows, so the rest still reads in one direction.
    const outs = {};
    parts.forEach((p) => { outs[p.id] = []; });
    links.forEach((Ln, i) => outs[Ln.a].push(i));
    const state = {}; // 1 on the walk, 2 done
    const walk = (id) => {
      state[id] = 1;
      for (const i of outs[id]) {
        const b = links[i].b;
        if (state[b] === 1) links[i].back = true;
        else if (!state[b]) walk(b);
      }
      state[id] = 2;
    };
    const hasIn = new Set(links.map((Ln) => Ln.b));
    parts.filter((p) => !hasIn.has(p.id)).forEach((p) => { if (!state[p.id]) walk(p.id); });
    parts.forEach((p) => { if (!state[p.id]) walk(p.id); });
    const forward = links.filter((Ln) => !Ln.back);
    // Ranks: the longest path over the forward links (used by the fallback layout and by next()).
    const rank = {};
    parts.forEach((p) => { rank[p.id] = 0; });
    for (let round = 0; round <= parts.length; round++) {
      let moved = false;
      for (const Ln of forward) if (rank[Ln.b] < rank[Ln.a] + 1) { rank[Ln.b] = rank[Ln.a] + 1; moved = true; }
      if (!moved) break;
    }

    // One layout in a direction: { pos: id -> [x, y], gw, gh, edges: key -> mid point } in layout units.
    function layout(dir) {
      const D = typeof window !== 'undefined' ? window.dagre : null;
      if (D && D.graphlib && typeof D.layout === 'function') {
        try {
          const g = new D.graphlib.Graph({ multigraph: true });
          g.setGraph({ rankdir: dir, nodesep: dir === 'LR' ? 46 : 60, ranksep: dir === 'LR' ? 80 : 70, edgesep: 20, marginx: 0, marginy: 0 });
          g.setDefaultEdgeLabel(() => ({}));
          for (const p of parts) g.setNode(p.id, { width: p.w, height: p.h });
          links.forEach((L, i) => {
            if (L.back) return;
            const lw = L.label ? Math.min(240, fit(L.label, 240, 2, 18, false, 12).width + 24) : 0;
            g.setEdge(L.a, L.b, { width: lw, height: L.label ? 34 : 0, labelpos: 'c' }, 'e' + i);
          });
          D.layout(g);
          const G = g.graph();
          const pos = {};
          for (const p of parts) { const n = g.node(p.id); pos[p.id] = [n.x, n.y]; }
          const edges = {};
          links.forEach((L, i) => {
            if (L.back) return;
            const e = g.edge({ v: L.a, w: L.b, name: 'e' + i });
            const pts = e && Array.isArray(e.points) ? e.points : [];
            if (pts.length) edges[i] = [pts[Math.floor(pts.length / 2)].x, pts[Math.floor(pts.length / 2)].y];
          });
          return { pos, gw: Math.max(1, G.width), gh: Math.max(1, G.height), edges };
        } catch (e) { warn('diagram: layout failed, using the simple one', e && e.message); }
      }
      // Fallback: ranks in columns (LR) or rows (TB), parts in the order given within a rank.
      const cols = {};
      parts.forEach((p) => { (cols[rank[p.id]] = cols[rank[p.id]] || []).push(p); });
      const keys = Object.keys(cols).map(Number).sort((a, b) => a - b);
      const pos = {};
      const across = (p) => (dir === 'LR' ? p.h : p.w), along = (p) => (dir === 'LR' ? p.w : p.h);
      const gapA = dir === 'LR' ? 46 : 60, gapR = dir === 'LR' ? 80 : 70;
      let at = 0, span = 0;
      const sizes = keys.map((k) => cols[k].reduce((s, p) => s + across(p), 0) + gapA * (cols[k].length - 1));
      const maxSpan = Math.max(1, ...sizes);
      keys.forEach((k, ki) => {
        const depth = Math.max(...cols[k].map(along));
        let c = (maxSpan - sizes[ki]) / 2;
        for (const p of cols[k]) {
          const m = c + across(p) / 2;
          pos[p.id] = dir === 'LR' ? [at + depth / 2, m] : [m, at + depth / 2];
          c += across(p) + gapA;
        }
        at += depth + gapR;
        span = at - gapR;
      });
      return dir === 'LR' ? { pos, gw: Math.max(1, span), gh: maxSpan, edges: {} } : { pos, gw: maxSpan, gh: Math.max(1, span), edges: {} };
    }

    const cx = clamp(num(o.x, 640), 0, W), cy = clamp(num(o.y, 390), 0, H);
    const bw = clamp(num(o.w, 1180), 200, 1240), bh = clamp(num(o.h, 500), 150, 600);
    const want = str(o.dir).toUpperCase();
    const fitK = (L) => Math.min(1, bw / L.gw, bh / L.gh);
    let L;
    if (want === 'LR' || want === 'TB') L = layout(want);
    else {
      // Left to right reads most naturally: it wins unless top to bottom lets the parts be clearly bigger.
      const lr = layout('LR'), tb = layout('TB');
      L = fitK(tb) > fitK(lr) * 1.12 ? tb : lr;
    }
    const k = fitK(L);
    if (k < 0.6) warn('diagram: too many parts for the space; they are drawn small (' + Math.round(k * 100) + '%)');
    const place = (pt) => [cx + (pt[0] - L.gw / 2) * k, cy + (pt[1] - L.gh / 2) * k];

    const hidden = !!o.hidden;
    const boxes = {}, arrows = [];
    const family = [];
    const order = parts.slice().sort((a, b) => rank[a.id] - rank[b.id] || parts.indexOf(a) - parts.indexOf(b));
    // Made rank by rank, each rank's incoming arrows after its boxes, so the staggered entrance
    // builds the diagram in the order it is read.
    const ranksSeen = [...new Set(order.map((p) => rank[p.id]))];
    // Whether the straight line between two parts' centres passes through any other part.
    const crosses = (a, b) => {
      const A = place(L.pos[a]), B = place(L.pos[b]);
      return parts.some((p) => {
        if (p.id === a || p.id === b) return false;
        const [x, y] = place(L.pos[p.id]);
        const hw = (p.w * k) / 2 + 6, hh = (p.h * k) / 2 + 6;
        for (let t = 0.05; t < 1; t += 0.05) {
          const px = A[0] + (B[0] - A[0]) * t, py = A[1] + (B[1] - A[1]) * t;
          if (Math.abs(px - x) < hw && Math.abs(py - y) < hh) return true;
        }
        return false;
      });
    };
    for (const r of ranksSeen) {
      for (const p of order.filter((q) => rank[q.id] === r)) {
        const [x, y] = place(L.pos[p.id]);
        boxes[p.id] = K.box(p.label, { x, y, w: p.w, h: p.h, sub: p.sub, icon: p.icon, color: p.color || o.color || 'blue', scale: k, hidden });
        family.push(boxes[p.id]);
      }
      links.forEach((Ln, i) => {
        if (Ln.back || rank[Ln.b] !== r || !boxes[Ln.a] || !boxes[Ln.b] || arrows[i]) return;
        // A link that does not go straight to the next rank bends the way the layout routed it, so it
        // does not cut through the boxes in between.
        let curve = 0;
        const mid = L.edges[i];
        if (mid && crosses(Ln.a, Ln.b)) {
          const A = boxes[Ln.a].at('center'), B = boxes[Ln.b].at('center'), P = place(mid);
          const dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy) || 1;
          const bulge = ((P[0] - (A[0] + B[0]) / 2) * dy - (P[1] - (A[1] + B[1]) / 2) * dx) / len;
          if (Math.abs(bulge) >= 6) curve = clamp(bulge, -300, 300);
        }
        arrows[i] = K.arrow(boxes[Ln.a], boxes[Ln.b], { label: Ln.label, color: o.arrowColor || 'grey', curve, width: 3.5, hidden });
        arrows[i]._curve = curve;
        family.push(arrows[i]);
      });
    }
    // Links back to an earlier rank (a loop) after everything else.
    links.forEach((Ln, i) => {
      if (arrows[i] || !boxes[Ln.a] || !boxes[Ln.b]) return;
      arrows[i] = K.arrow(boxes[Ln.a], boxes[Ln.b], { label: Ln.label, color: o.arrowColor || 'grey', curve: 0.25, width: 3.5, dashed: true, hidden });
      arrows[i]._curve = 0.25;
      family.push(arrows[i]);
    });

    // The diagram's own node draws nothing: it stands for the whole (K.clear keep, remove, hide).
    const box = () => ({ x: -L.gw * k / 2 - 10, y: -L.gh * k / 2 - 10, w: L.gw * k + 20, h: L.gh * k + 20 });
    const n = K.node(() => {}, { x: cx, y: cy, bounds: box, pop: false, glowShape: 'none', stagger: false });
    n._family = family;
    const baseRemove = n.remove.bind(n), baseHide = n.hide.bind(n), baseShow = n.show.bind(n);
    n.remove = (ms) => Promise.all([baseRemove(ms), ...family.map((f) => f.remove(ms))]).then(() => n);
    n.hide = (ms) => Promise.all([baseHide(ms), ...family.map((f) => f.hide(ms))]).then(() => n);
    n.show = (ms) => { shownRank = Infinity; return Promise.all([baseShow(ms), ...family.map((f) => f.show(ms))]).then(() => n); };
    n.moveTo = () => { warn('diagram: moveTo is not supported; make it where it belongs'); return done(n); };
    const part = (id) => { const b = boxes[str(id)]; if (!b) warn('diagram: no part', id); return b || null; };
    const linkIndex = (a, b) => links.findIndex((Ln) => Ln.a === str(a) && Ln.b === str(b));
    n.part = (id) => part(id);
    n.link = (a, b) => { const i = linkIndex(a, b); if (i < 0) warn('diagram: no link', a, '->', b); return i >= 0 ? arrows[i] : null; };
    n.at = (id, side) => (has(boxes, str(id)) ? boxes[str(id)].at(side || 'center') : [n.x, n.y]);
    n.light = (id, color) => { const b = part(id); if (b) { b.glow(true, color); b.pulse(); } return n; };
    // A packet travels along a link (it bends with it).
    n.flow = (a, b, po) => {
      const i = linkIndex(a, b);
      if (i < 0) { warn('diagram: no link', a, '->', b); return done(n); }
      const p = obj(po);
      return K.packet(boxes[links[i].a], boxes[links[i].b], Object.assign({}, p, { curve: arrows[i] ? num(arrows[i]._curve, 0) : 0 })).then(() => n);
    };
    // With hidden: true, next() shows the next rank: its parts, then the arrows into them.
    let shownRank = hidden ? -1 : Infinity;
    n.next = () => {
      const r = ranksSeen.find((x) => x > shownRank);
      if (r === undefined) return Promise.resolve(false);
      shownRank = r;
      const ids = order.filter((p) => rank[p.id] === r).map((p) => p.id);
      const ins = links.map((Ln, i) => (ids.includes(Ln.b) && rank[Ln.a] < r ? arrows[i] : null)).filter(Boolean);
      const loops = links.map((Ln, i) => (ids.includes(Ln.a) && rank[Ln.b] <= r && !ins.includes(arrows[i]) && Ln.a !== Ln.b ? arrows[i] : null)).filter(Boolean);
      return Promise.all(ids.map((id) => boxes[id].show()))
        .then(() => Promise.all([...ins, ...loops].map((a) => a.show())))
        .then(() => K.wait(250)).then(() => true);
    };
    n.ranks = () => ranksSeen.map((r) => order.filter((p) => rank[p.id] === r).map((p) => p.id));
    return n;
  };

  /* math: a formula, typeset properly (the app turns TeX into a picture, brain/mathsvg.js) */

  // K.math(tex, { x, y, size = 44, color = 'ink', label }) → node. The card cannot typeset: it
  // asks the app (K._host) and draws the SVG it gets back. `m.show(tex, ms)` changes the formula
  // with a crossfade (one line of a derivation after another); \color{red}{...} in the TeX
  // highlights a part. Bad TeX warns and shows the text plainly, so the lesson goes on.
  K.math = function (tex, opts) {
    const o = obj(opts);
    const size = clamp(num(o.size, 44), 14, 140);
    const label = str(o.label);
    const ink = K.color(o.color || 'ink');
    const shown = { cur: null, old: null, mix: 1 };
    const plain = (t) => str(t).replace(/\\(frac|dfrac)\{([^}]*)\}\{([^}]*)\}/g, '($2)/($3)').replace(/\\(cdot|times)/g, '×').replace(/\\color\{[^}]*\}/g, '')
      .replace(/\\[a-zA-Z]+/g, '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
    // A single backslash in a JS string turns \frac, \times, \beta, \rho, \vec, \nu into control
    // characters: put them back (other single-backslash commands lose the backslash and show plainly).
    const unescape = (t) => str(t).replace(/\f/g, '\\f').replace(/\t/g, '\\t').replace(/\x08/g, '\\b').replace(/\r/g, '\\r').replace(/\v/g, '\\v').replace(/\n(?=[a-z])/g, '\\n')
      .replace(/\\\\(?=[a-zA-Z])/g, '\\'); // backslashes doubled once too often: '\\text' → '\text' (a TeX line break before a letter is rare in one formula)
    function load(t) {
      t = unescape(t);
      return host({ do: 'math', tex: t }, 4000).then((r) => new Promise((resolve) => {
        if (!r || !r.svg) {
          if (r && r.error) warn('math: could not read', str(t).slice(0, 60), '(' + r.error + ')');
          resolve({ text: plain(t), w: 0, h: 0 });
          return;
        }
        const img = new Image();
        img.onload = () => resolve({ img, w: num(r.w, 1), h: num(r.h, 1) });
        img.onerror = () => resolve({ text: plain(t), w: 0, h: 0 });
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(r.svg).slice(0, 400000).replace(/currentColor/g, ink)); // not str(): it cuts at 2000
      }));
    }
    const dims = (f) => (f && f.img ? [f.w * size, f.h * size] : f && f.text ? [Math.max(60, f.text.length * size * 0.5), size * 1.3] : [size * 3, size]);
    function paint(c, f, a) {
      if (!f || a <= 0.01) return;
      c.save();
      c.globalAlpha *= a;
      if (f.img) {
        const [w, h] = dims(f);
        c.drawImage(f.img, -w / 2, -h / 2, w, h);
      } else if (f.text) {
        c.fillStyle = ink;
        c.font = font(size * 0.8, false);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(f.text, 0, 0);
      }
      c.restore();
    }
    const box = () => {
      const [w, h] = dims(shown.cur);
      return { x: -w / 2 - 8, y: -h / 2 - 8, w: w + 16, h: h + 16 + (label ? 34 : 0) };
    };
    const n = K.node((c) => {
      paint(c, shown.old, 1 - shown.mix);
      paint(c, shown.cur, shown.mix);
      const b = box();
      if (shown.cur) reserve(c, b.x, b.y, b.w, b.h - (label ? 34 : 0));
      if (label && shown.cur) lines(c, fit(label, Math.max(200, b.w), 1, 18, false, 12), 0, b.y + b.h - 18, PALETTE.grey, false);
    }, Object.assign({}, o, { glowShape: 'none', bounds: box }));
    let queue = load(tex).then((f) => { shown.cur = f; shown.mix = 0; return K.tween(shown, { mix: 1 }, 400, 'out'); });
    n.ready = () => queue.then(() => n);
    // Shows the next formula in place of this one (a step of working); resolves once it is in.
    n.show = (next, ms) => {
      const d = clamp(num(ms, 600), 0, 4000);
      const coming = load(next);
      queue = queue.then(() => coming).then((f) => { shown.old = shown.cur; shown.cur = f; shown.mix = 0; return K.tween(shown, { mix: 1 }, d, 'inOut'); }).then(() => { shown.old = null; });
      return queue.then(() => n);
    };
    return n;
  };

  /* ---------------------------------------------------------------- photo (app, D-032) */

  // A real photo or textbook diagram the app found (Wikimedia Commons) for a script line
  // `photo id=p1 of="search words" parts="a,b"`. This page cannot fetch anything: the app sends
  // the picture in (K._photoIn) with where its parts are. Until it comes the frame shows the title;
  // if none is found the frame and title stay and the lesson goes on.
  const photos = {};          // id -> { img, w, h, credit, boxes } or { failed: true }
  const photoWait = {};       // id -> [resolve]
  const partKey = (s) => str(s).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
  function photoSettled(id) { (photoWait[id] || []).splice(0).forEach((f) => f(photos[id])); }
  let photosEnded = false;    // the app has sent every picture it will send (the script is complete)
  K._photosDone = function () {
    photosEnded = true;
    for (const id of Object.keys(pictures)) { const p = pictures[id]; if (!p.done) { p.done = true; p.ok = !!p.head; pictureSettled(id); } }
    for (const id of Object.keys(pictureWait)) if (!pictures[id]) { pictures[id] = newPicture(); pictures[id].done = true; pictureSettled(id); }
    for (const id of Object.keys(photoWait)) if (!photos[id]) { photos[id] = { failed: true }; photoSettled(id); }
  };
  K._photoIn = function (id, d) {
    id = str(id);
    if (!d || d.failed || !d.src) { photos[id] = { failed: true }; photoSettled(id); return; }
    const img = new Image();
    img.onload = () => {
      const boxes = {};
      for (const [k, b] of Object.entries(obj(d.boxes))) if (Array.isArray(b) && b.length === 4) boxes[partKey(k)] = b.map(Number);
      photos[id] = { img, w: img.naturalWidth || num(d.w, 1), h: img.naturalHeight || num(d.h, 1), credit: str(d.credit), boxes };
      photoSettled(id);
    };
    img.onerror = () => { photos[id] = { failed: true }; photoSettled(id); };
    img.src = d.src;
  };

  // A ring round one part of a photo or picture, its label beside the picture with a leader line.
  // at: where the picture lies in the node ({ x, iw }); bx: the part's box in node space.
  function drawPartRing(c, node, at, r, bx, noEllipse) {
    const [x0, y0, x1, y1] = bx;
    const col = K.color(r.color, 'orange');
    c.save();
    c.globalAlpha *= r.a;
    c.strokeStyle = col;
    c.lineWidth = 4;
    if (!noEllipse) {
      c.beginPath();
      c.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.max(8, (x1 - x0) / 2 + 8), Math.max(8, (y1 - y0) / 2 + 8), 0, 0, Math.PI * 2);
      c.stroke();
    }
    if (r.label) {
      // Beside the picture, on the part's side, with a leader line to the ring: a label on
      // the picture hid other parts and crossed the next ring (live check 2026-12-09).
      // The part's side, unless the label would leave the canvas there (about 10 px a letter).
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, need = (r.label.length * 10 + 30) * node.scale;
      const roomL = node.x + (at.x - 14) * node.scale, roomR = W - (node.x + (at.x + at.iw + 14) * node.scale);
      const right = cx >= 0 ? roomR >= need || roomR >= roomL : !(roomL >= need || roomL >= roomR);
      const lx = right ? at.x + at.iw + 14 : at.x - 14;
      const rx = right ? x1 + 8 : x0 - 8;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(rx, cy);
      c.lineTo(lx, cy);
      c.stroke();
      const rect = K.drawLabel(c, r.label, lx, cy, { color: r.color || 'orange', bold: true, align: right ? 'left' : 'right' });
      // The label lies outside the photo's or picture's box: the auto-fit camera must frame it too,
      // or zooming in cut it at the card's edge ("ody" for "Body", I-277).
      if (r.a > 0.3) (node._fitMore = node._fitMore || []).push(rect);
    }
    c.restore();
  }

  K.photo = function (id, opts) {
    id = str(id);
    const o = obj(opts);
    const w = clamp(num(o.w, 480), 60, W);
    const h = clamp(num(o.h, 360), 60, H);
    const title = str(o.title || o.label);
    const rings = [];         // { part, label, color, a }
    const view = { a: 0 };    // the picture fades in when it arrives
    let fading = false;
    let gaveUp = false;       // ready() said false (it waited long enough): the lesson drew instead
    const BAND = 18;          // the credit line under the picture
    // Where the picture lies in the frame (node space), or null while it is not here.
    const place = () => {
      const p = photos[id];
      if (!p || !p.img) return null;
      const k = Math.min((w - 12) / p.w, (h - 12 - BAND) / p.h);
      const iw = p.w * k, ih = p.h * k;
      return { p, k, x: -iw / 2, y: -h / 2 + 6 + (h - 12 - BAND - ih) / 2, iw, ih };
    };
    const n = K.node((c, t, node) => {
      // No picture will come: nothing is drawn, not even the frame and its title (they showed
      // behind the drawing the lesson made instead: tester run 4, 2026-12-09).
      if ((photos[id] && photos[id].failed) || ((photosEnded || gaveUp) && !place())) return;
      softShadow(c);
      roundRect(c, -w / 2, -h / 2, w, h, 14);
      c.fillStyle = '#ffffff';
      c.fill();
      noShadow(c);
      c.strokeStyle = 'rgba(31,41,55,0.22)';
      c.lineWidth = 2;
      c.stroke();
      const at = place();
      if (at && !fading) { fading = true; K.tween(view, { a: 1 }, 700, 'inOut'); }
      if (!at || view.a < 1) {
        const f = fit(title || ((photos[id] && photos[id].failed) || photosEnded ? '' : 'finding a picture…'), w - 40, 2, 20, !!title, 12);
        c.save();
        c.globalAlpha *= 1 - view.a;
        lines(c, f, 0, 0, title ? INK : PALETTE.grey, !!title);
        c.restore();
      }
      if (!at) return;
      c.save();
      c.globalAlpha *= view.a;
      c.drawImage(at.p.img, at.x, at.y, at.iw, at.ih);
      if (at.p.credit) {
        const fc = fit(at.p.credit, w - 20, 1, 11, false, 8);
        lines(c, fc, 0, h / 2 - BAND / 2 - 3, PALETTE.grey, false);
      }
      for (const r of rings) {
        const b = at.p.boxes[r.part];
        if (!b || r.a <= 0.01) continue;
        drawPartRing(c, node, at, r, [at.x + b[0] * at.k, at.y + b[1] * at.k, at.x + b[2] * at.k, at.y + b[3] * at.k]);
      }
      c.restore();
    }, Object.assign({}, o, { w, h }));
    // Resolves when the picture is here (true) or will not come (false); never waits over 10 s.
    n.ready = (ms) => new Promise((resolve) => {
      const p = photos[id] || (photosEnded ? (photos[id] = { failed: true }) : null);
      if (p) { resolve(!p.failed); return; }
      (photoWait[id] = photoWait[id] || []).push((x) => resolve(!!(x && !x.failed)));
      K.wait(clamp(num(ms, 10000), 0, 30000)).then(() => { const ok = !!(photos[id] && !photos[id].failed); if (!ok) gaveUp = true; resolve(ok); });
    });
    n.has = (part) => { const p = photos[id]; return !!(p && p.boxes && p.boxes[partKey(part)]); };
    n.at = (part) => {
      const at = place();
      const b = at && at.p.boxes[partKey(part)];
      if (!b) return { x: n.x, y: n.y };
      return { x: n.x + (at.x + (b[0] + b[2]) / 2 * at.k) * n.scale, y: n.y + (at.y + (b[1] + b[3]) / 2 * at.k) * n.scale };
    };
    // Ring one part (from the line's parts=) with a label; resolves when it is drawn.
    n.ring = (part, label, ropts) => {
      const key = partKey(part);
      const ro = obj(ropts);
      let r = rings.find((x) => x.part === key);
      if (!r) { r = { part: key, label: '', color: '', a: 0 }; rings.push(r); }
      r.label = label === undefined ? str(part).replace(/_/g, ' ') : str(label);
      r.color = typeof ro.color === 'string' ? ro.color : 'orange';
      return K.tween(r, { a: 1 }, num(ro.ms, 500), 'inOut').then(() => n);
    };
    n.unring = (part, ms) => {
      const targets = part === undefined ? rings : rings.filter((x) => x.part === partKey(part));
      return Promise.all(targets.map((r) => K.tween(r, { a: 0 }, num(ms, 300), 'inOut'))).then(() => n);
    };
    return n;
  };

  /* ---------------------------------------------------------------- picture (app, D-032) */

  // An SVG picture the app's illustrator draws for a script line
  // `picture id=p1 about="what to draw" parts="a,b,c"`: it arrives part by part while the lesson
  // plays (K._pictureIn), each part a top-level <g id="part">. Each part becomes its own image
  // (the SVG head, its <defs>, that one part), so parts can appear one at a time; an image never
  // runs script. A part's box (for rings and pointing) comes from its drawn pixels.
  const pictures = {};        // id -> { head, vw, vh, base: [svg], parts: { name: { img, box } }, order, done, ok, title }
  const pictureWait = {};     // id -> [fn] called on every change
  function newPicture() { return { head: '', vw: 800, vh: 500, base: [], parts: {}, order: [], done: false, ok: false, title: '' }; }
  function pictureSettled(id) { (pictureWait[id] || []).slice().forEach((f) => f()); }
  function partImage(p, svg, name) {
    const wrap = (x) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.head + p.base.join('') + x + '</svg>');
    const img = new Image();
    const part = { img, box: null, loaded: false, named: /<text\b/i.test(svg) };
    // The box is measured on the part without its words: its label and a leader line to it made
    // rings circle most of a cell (I-158, bench 2026-12-09).
    const bare = new Image();
    let bareDone = false, imgDone = false;
    const measured = () => { if (bareDone && imgDone) { part.loaded = true; pictureSettled(p.id); } };
    bare.onload = () => { bareDone = true; part.box = boxOf(bare) || part.box; measured(); };
    bare.onerror = () => { bareDone = true; measured(); };
    function boxOf(im) {
      try {
        const k = 0.25, cw = Math.max(1, Math.round(p.vw * k)), ch = Math.max(1, Math.round(p.vh * k));
        const cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        const g = cv.getContext('2d');
        g.drawImage(im, 0, 0, cw, ch);
        const d = g.getImageData(0, 0, cw, ch).data;
        let x0 = cw, y0 = ch, x1 = -1, y1 = -1;
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (d[(y * cw + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        return x1 >= 0 ? [x0 / k, y0 / k, (x1 + 1) / k, (y1 + 1) / k] : null;
      } catch (e) { return null; }
    }
    img.onload = () => {
      imgDone = true;
      if (!part.box) part.box = boxOf(img);
      measured();
    };
    img.onerror = () => { imgDone = true; part.failed = true; measured(); };
    bare.src = wrap(svg.replace(/<text\b[\s\S]*?<\/text>/gi, ''));
    img.src = wrap(svg);
    return part;
  }
  K._pictureIn = function (id, ev) {
    id = str(id);
    const e = obj(ev);
    const p = pictures[id] || (pictures[id] = newPicture());
    p.id = id;
    if (typeof e.head === 'string' && !p.head) {
      let head = e.head.slice(0, 2000);
      // The illustrator often writes a label right at the frame's edge, and it was cut ('Mag…'):
      // widen the frame a little on every side (part boxes are measured from drawn pixels, so the
      // shift costs nothing).
      head = head.replace(/viewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i, (all, x, y, w, h) => {
        const mx = Math.round(+w * 0.07), my = Math.round(+h * 0.05);
        return `viewBox="${+x - mx} ${+y - my} ${+w + 2 * mx} ${+h + 2 * my}"`;
      });
      const vb = head.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
      if (vb) { p.vw = clamp(num(+vb[1], 800), 10, 4000); p.vh = clamp(num(+vb[2], 500), 10, 4000); }
      // Width and height make the image draw sharp at any size.
      if (!/\swidth\s*=/.test(head)) head = head.replace(/^<svg/i, `<svg width="${p.vw}" height="${p.vh}"`);
      p.head = head;
      p.title = str(e.title).slice(0, 80);
    }
    if (typeof e.base === 'string' && p.head) p.base.push(e.base.slice(0, 60000));
    if (typeof e.part === 'string' && typeof e.svg === 'string' && p.head) {
      const name = partKey(e.part);
      if (name && !p.parts[name]) { p.parts[name] = partImage(p, e.svg.slice(0, 120000), name); p.order.push(name); }
    }
    if (e.done) { p.done = true; p.ok = !!(e.ok && p.head); }
    pictureSettled(id);
  };
  // Waits until test() is true or the picture can change no more; never over ms.
  function pictureUntil(id, test, ms) {
    return new Promise((resolve) => {
      let over = false;
      const check = () => {
        if (over) return;
        const p = pictures[id];
        const v = test(p);
        if (v !== undefined) { over = true; const l = pictureWait[id]; if (l) l.splice(l.indexOf(check), 1); resolve(v); }
      };
      (pictureWait[id] = pictureWait[id] || []).push(check);
      check();
      K.wait(clamp(num(ms, 30000), 0, 60000)).then(() => { if (!over) { over = true; const l = pictureWait[id]; if (l && l.indexOf(check) >= 0) l.splice(l.indexOf(check), 1); resolve(test(pictures[id]) || false); } });
    });
  }

  K.picture = function (id, opts) {
    id = str(id);
    const o = obj(opts);
    // At least 600 x 390: smaller, the illustrator's own labels could not be read (judge, 2026-12-09).
    const w = clamp(Math.max(num(o.w, 620), 600), 80, W);
    const h = clamp(Math.max(num(o.h, 400), 390), 60, H);
    const title = str(o.title || o.label);
    const shown = {};          // part -> { t } (0..1 drawn)
    const rings = [];
    const place = () => {
      const p = pictures[id];
      if (!p || !p.head) return null;
      const k = Math.min((w - 20) / p.vw, (h - 20) / p.vh);
      const iw = p.vw * k, ih = p.vh * k;
      return { p, k, x: -iw / 2, y: -ih / 2, iw, ih };
    };
    const n = K.node((c, t, node) => {
      softShadow(c);
      roundRect(c, -w / 2, -h / 2, w, h, 14);
      c.fillStyle = '#ffffff';
      c.fill();
      noShadow(c);
      c.strokeStyle = 'rgba(31,41,55,0.22)';
      c.lineWidth = 2;
      c.stroke();
      const at = place();
      const any = at && Object.keys(shown).length;
      if (!any) {
        const p = pictures[id];
        const f = fit(title || (p && p.done) || photosEnded ? title : 'drawing…', w - 40, 2, 20, !!title, 12);
        lines(c, f, 0, 0, title ? INK : PALETTE.grey, !!title);
      }
      if (!at) return;
      const focus = rings.reduce((m, x) => Math.max(m, at.p.parts[x.part] ? x.a : 0), 0);
      for (const name of at.p.order) {
        const s = shown[name], part = at.p.parts[name];
        if (!s || !part || !part.loaded || part.failed || s.t <= 0) continue;
        c.save();
        // It draws itself: a wipe from left to right over its own box.
        const b = part.box || [0, 0, at.p.vw, at.p.vh];
        if (s.t < 1) {
          c.beginPath();
          c.rect(at.x + b[0] * at.k - 4, at.y - 4, (b[2] - b[0]) * at.k * s.t + 8, at.ih + 8);
          c.clip();
          c.globalAlpha *= Math.min(1, 0.4 + s.t);
        }
        // A ringed part is lit up in its own shape (a glow) and the other parts fade back: an
        // ellipse round a measured box missed scattered or labelled parts (I-158).
        const r = rings.find((x) => x.part === name && x.a > 0.01);
        if (r) {
          c.shadowColor = K.rgba(K.color(r.color, 'orange'), 0.95 * r.a);
          c.shadowBlur = 22;
          c.drawImage(part.img, at.x, at.y, at.iw, at.ih);
          c.shadowBlur = 10;
        } else if (focus > 0) c.globalAlpha *= 1 - 0.6 * focus;
        c.drawImage(part.img, at.x, at.y, at.iw, at.ih);
        c.restore();
      }
      for (const r of rings) {
        const part = at.p.parts[r.part];
        // A part that carries its own name in the picture needs no second label beside it (it
        // repeated the name and ran under the kit's own panels: bench 2026-12-09).
        if (!part || !part.box || r.a <= 0.01 || !r.label || (part.named && !r.force)) continue;
        const b = part.box;
        drawPartRing(c, node, at, r, [at.x + b[0] * at.k, at.y + b[1] * at.k, at.x + b[2] * at.k, at.y + b[3] * at.k], true);
      }
    }, Object.assign({}, o, { w, h }));
    // True when the picture is coming (its first line is here), false when it will not.
    n.ready = (ms) => pictureUntil(id, (p) => (p && p.head ? true : p && p.done ? false : (photosEnded ? false : undefined)), num(ms, 20000));
    // Draws one part (it waits for the illustrator, up to ms); true when it was drawn.
    n.show = (part, sopts) => {
      const name = partKey(part);
      const so = obj(sopts);
      return pictureUntil(id, (p) => {
        if (p && p.parts[name] && p.parts[name].loaded) return !p.parts[name].failed;
        if (!p || p.done || photosEnded) return (p && p.done) || photosEnded ? false : undefined;
        return undefined;
      }, num(so.wait, 30000)).then((ok) => {
        if (!ok) return false;
        const s = shown[name] || (shown[name] = { t: 0 });
        return K.tween(s, { t: 1 }, num(so.ms, 900), 'inOut').then(() => true);
      });
    };
    n.showAll = async (sopts) => {
      const p = pictures[id];
      const names = p ? p.order.slice() : [];
      for (const name of names) if (!shown[name]) await n.show(name, sopts);
      return n;
    };
    n.hide = (part, ms) => {
      const names = part === undefined ? Object.keys(shown) : [partKey(part)];
      return Promise.all(names.filter((x) => shown[x]).map((x) => K.tween(shown[x], { t: 0 }, num(ms, 300), 'inOut'))).then(() => n);
    };
    n.has = (part) => { const p = pictures[id]; return !!(p && p.parts[partKey(part)]); };
    // Lights one part up (a glow in its own shape, the rest fades back) with a label beside the
    // picture; a part not shown yet is shown first.
    n.ring = (part, label, ropts) => (shown[partKey(part)] ? Promise.resolve(true) : n.show(part)).then(() => {
      const key = partKey(part);
      const ro = obj(ropts);
      let r = rings.find((x) => x.part === key);
      if (!r) { r = { part: key, label: '', color: '', a: 0 }; rings.push(r); }
      r.label = label === undefined ? '' : str(label);
      r.color = typeof ro.color === 'string' ? ro.color : 'orange';
      r.force = !!ro.label;
      // One part lit at a time: the one before goes out.
      for (const o of rings) if (o !== r && o.a > 0) K.tween(o, { a: 0 }, 300, 'inOut');
      return K.tween(r, { a: 1 }, num(ro.ms, 500), 'inOut').then(() => n);
    });
    n.unring = (part, ms) => {
      const targets = part === undefined ? rings : rings.filter((x) => x.part === partKey(part));
      return Promise.all(targets.map((r) => K.tween(r, { a: 0 }, num(ms, 300), 'inOut'))).then(() => n);
    };
    // Where a part is on the canvas ({ x, y }), to aim arrows, packets or the pointer at it.
    n.at = (part) => {
      const at = place();
      const pt = at && at.p.parts[partKey(part)];
      if (!pt || !pt.box) return { x: n.x, y: n.y };
      const b = pt.box;
      return { x: n.x + (at.x + (b[0] + b[2]) / 2 * at.k) * n.scale, y: n.y + (at.y + (b[1] + b[3]) / 2 * at.k) * n.scale };
    };
    return n;
  };

  /* ---------------------------------------------------------------- 3D model (app, D-032) */

  // A 3D model the app's modeller builds for a script line `model3d id=m1 make="…" parts="a,b"`.
  // The kit cannot run three.js or the model's code: this node only keeps the place; the app lays
  // its own 3D card over it (K._host asks the app; nothing else leaves the card) and the methods
  // below drive that card. Without the app (or with no model) every method gives false.
  function host(req, ms) {
    if (typeof K._host !== 'function') return Promise.resolve(false);
    return Promise.race([K._host(req), K.wait(clamp(num(ms, 30000), 0, 90000)).then(() => false)]);
  }
  K.model3d = function (id, opts) {
    id = str(id);
    const o = obj(opts);
    const w = clamp(num(o.w, 600), 200, W);
    const h = clamp(num(o.h, 420), 150, H);
    const n = K.node(() => {}, Object.assign({}, o, { w, h, pop: false, glowShape: 'none', stagger: false }));
    n._model3d = true; // auto-fit stays off: the 3D card is placed by canvas coordinates
    const r = { x: n.x, y: n.y, w: w * n.scale, h: h * n.scale };
    host({ do: 'model3d', id, x: r.x, y: r.y, w: r.w, h: r.h }, 5000);
    const remove0 = n.remove.bind(n);
    n.remove = (ms) => { host({ do: 'hide', id }, 2000); return remove0(ms); };
    // True once the first part is built; false when no model will come.
    n.ready = (ms) => host({ do: 'ready', id, ms: clamp(num(ms, 25000), 0, 60000) }, num(ms, 25000) + 2000);
    // Shows one part (waits while it is still being built), or the next part when none is named.
    n.show = (part) => host({ do: 'show', id, part: part === undefined ? null : str(part) }, 30000).then(() => n);
    n.set = (s) => host({ do: 'set', id, opts: obj(s) }, 5000).then(() => n);
    const onOff = (v) => (v === false || v === 'off' ? 'off' : v === undefined || v === true ? 'on' : str(v));
    n.cut = (v) => n.set({ cut: onOff(v) });
    n.explode = (v) => n.set({ explode: onOff(v) });
    n.run = (v) => n.set({ run: onOff(v) });
    n.spin = (v) => n.set({ spin: onOff(v) });
    n.view = (v) => n.set({ view: str(v || 'front') });
    n.glow = (v) => n.set({ glow: v === undefined ? 'off' : Array.isArray(v) ? v.map(str).join(',') : str(v) });
    n.labels = (v) => n.set({ labels: onOff(v) });
    // Where a part is now on this canvas ({ x, y }), to aim an arrow or a label at it.
    n.at = (part) => host({ do: 'at', id, part: str(part) }, 3000).then((p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : { x: n.x, y: n.y }));
    return n;
  };

  /* ---------------------------------------------------------------- custom */

  K.custom = function (draw, opts) {
    const o = obj(opts);
    if (typeof draw !== 'function') warn('custom needs a draw function');
    const placed = o.x !== undefined || o.y !== undefined;
    const sized = o.w !== undefined || o.h !== undefined;
    let drawn = null; // local box of what the last frame drew, { x, y, w, h }
    return K.node((c, t, node) => {
      if (typeof draw !== 'function') return;
      // keep the save/restore stack balanced whatever the draw function does
      let depth = 0;
      const save = c.save;
      const restore = c.restore;
      c.save = () => { depth++; save.call(c); };
      c.restore = () => { if (depth > 0) { depth--; restore.call(c); } };
      const box = sized ? null : measure(c);
      try {
        draw(c, t, node);
      } finally {
        delete c.save;
        delete c.restore;
        if (box) {
          drawn = box.done() || drawn;
          // A backdrop over nearly the whole canvas (sky, ground, sea) is not something to frame.
          const s = num(node.scale, 1);
          node._noFit = !!drawn && drawn.w * s > W * 0.9 && drawn.h * s > H * 0.6;
        }
        while (depth-- > 0) c.restore();
      }
    }, Object.assign({}, o, {
      x: num(o.x, 0),
      y: num(o.y, 0),
      pop: placed && o.pop !== false,
      // The camera frames a custom drawing by what it really drew. Before 2026-12-17 every custom
      // drawing counted as 100 x 100 round its origin: the auto-fit zoomed in on a tides lesson's
      // Earth (330 px across) and cut it and its labels off at the card's edge.
      // Only the part on the canvas counts: a ground line drawn from x 640 to 1920 made the
      // camera zoom out and push the scene off the left edge (sky lesson, 2026-12-17).
      bounds: sized ? undefined : (node) => {
        if (!drawn) return null;
        const s = num(node.scale, 1) || 1;
        const x0 = Math.max(drawn.x, (0 - node.x) / s), x1 = Math.min(drawn.x + drawn.w, (W - node.x) / s);
        const y0 = Math.max(drawn.y, (0 - node.y) / s), y1 = Math.min(drawn.y + drawn.h, (H - node.y) / s);
        return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
      }
    }));
  };

  // Watches the path and drawing calls a custom draw function makes on c and keeps the box they
  // cover, in the node's own units (the transform when drawing began). Generous: curves count
  // their control points, text its measured width. done() puts c's methods back and gives the box.
  function measure(c) {
    let inv = null;
    try { inv = c.getTransform().inverse(); } catch (e) { return null; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y, r) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const m = c.getTransform();
      r = Math.abs(num(r, 0));
      for (const [dx, dy] of r ? [[-r, -r], [r, -r], [-r, r], [r, r]] : [[0, 0]]) {
        const px = m.a * (x + dx) + m.c * (y + dy) + m.e, py = m.b * (x + dx) + m.d * (y + dy) + m.f;
        const lx = inv.a * px + inv.c * py + inv.e, ly = inv.b * px + inv.d * py + inv.f;
        x0 = Math.min(x0, lx); y0 = Math.min(y0, ly); x1 = Math.max(x1, lx); y1 = Math.max(y1, ly);
      }
    };
    const rect = (x, y, w, h) => { add(x, y); add(x + w, y); add(x, y + h); add(x + w, y + h); };
    const watch = {
      moveTo: (x, y) => add(x, y),
      lineTo: (x, y) => add(x, y),
      arc: (x, y, r) => add(x, y, r),
      arcTo: (ax, ay, bx, by) => { add(ax, ay); add(bx, by); },
      ellipse: (x, y, rx, ry) => add(x, y, Math.max(Math.abs(num(rx, 0)), Math.abs(num(ry, 0)))),
      quadraticCurveTo: (cx, cy, x, y) => { add(cx, cy); add(x, y); },
      bezierCurveTo: (ax, ay, bx, by, x, y) => { add(ax, ay); add(bx, by); add(x, y); },
      rect, fillRect: rect, strokeRect: rect, roundRect: rect,
      fillText: (s, x, y) => { let w = 0; try { w = c.measureText(String(s)).width; } catch (e) { w = 0; } const h = parseFloat(c.font) || 16; const left = c.textAlign === 'center' ? x - w / 2 : c.textAlign === 'right' || c.textAlign === 'end' ? x - w : x; rect(left, y - h, w, h * 1.6); },
      drawImage: (img, ...a) => { if (a.length >= 4) rect(a[a.length === 4 ? 0 : 4], a[a.length === 4 ? 1 : 5], a[a.length === 4 ? 2 : 6], a[a.length === 4 ? 3 : 7]); else if (a.length >= 2) rect(a[0], a[1], num(img && img.width, 0), num(img && img.height, 0)); }
    };
    watch.strokeText = watch.fillText;
    const kept = {};
    for (const name of Object.keys(watch)) {
      const real = c[name];
      if (typeof real !== 'function') continue;
      kept[name] = true;
      c[name] = function (...a) { try { watch[name](...a); } catch (e) { /* measuring never breaks drawing */ } return real.apply(c, a); };
    }
    return {
      done() {
        for (const name of Object.keys(kept)) delete c[name];
        return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
      }
    };
  }
})();
;
(function () {
  'use strict';

  const K = window.K;
  if (!K || typeof K.node !== 'function') {
    console.warn('K: kit-core.js must be loaded before kit-heart.js');
    return;
  }

  const W = 1280;
  const H = 720;
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const smoothstep = (t) => { const p = clamp(t, 0, 1); return p * p * (3 - 2 * p); };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const warn = (...a) => { try { console.warn('K:', ...a); } catch (e) { /* ignore */ } };
  function num(v, d) {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) ? n : d;
  }
  function str(v) {
    if (v === null || v === undefined) return '';
    try { return String(v).slice(0, 200); } catch (e) { return ''; }
  }

  /* ------------------------------------------------------------ colours */

  const BLUE = { wall: '#2b58ad', top: '#c6d9f8', bottom: '#a6c1f0', dot: '#2457bd' };
  const RED = { wall: '#ad322d', top: '#facbc5', bottom: '#f0a59e', dot: '#c4281f' };
  const MUSCLE_EDGE = '#8c3a44';
  const VALVE_FILL = '#fff3d4';
  const VALVE_EDGE = '#70433a';

  /* ------------------------------------------------------------ geometry (440 x 440, centre 0,0) */
  // A path is [start, segment, ...]; a segment is [x, y] (line) or [c1x, c1y, c2x, c2y, x, y].

  const MUSCLE = [
    [-150, -60],
    [-140, -96, -80, -98, -48, -72],
    [-30, -60, -4, -58, 10, -60],
    [30, -62, 40, -70, 50, -72],
    [80, -100, 160, -96, 170, -50],
    [178, -20, 172, 10, 162, 26],
    [180, 56, 176, 104, 156, 146],
    [136, 188, 108, 214, 82, 210],
    [52, 206, 22, 196, -8, 190],
    [-78, 174, -134, 130, -150, 74],
    [-156, 52, -150, 38, -146, 28],
    [-178, 8, -180, -36, -150, -60]
  ];
  const RA = [
    [-130, -74],
    [-104, -86, -74, -80, -62, -60],
    [-52, -42, -52, -6, -60, 21],
    [-132, 24],
    [-158, 6, -164, -30, -154, -49],
    [-148, -64, -142, -70, -130, -74]
  ];
  const RV = [
    [-126, 40],
    [-105, 36, -72, 40, -56, 36],
    [-46, 32, -42, 22, -42, 6],
    [-10, 6],
    [-10, 32, -16, 58, -14, 80],
    [-10, 110, 4, 140, 18, 162],
    [22, 172, 14, 178, 0, 174],
    [-60, 164, -112, 130, -134, 80],
    [-142, 60, -140, 44, -126, 40]
  ];
  const LA = [
    [66, -68],
    [92, -83, 140, -80, 154, -52],
    [166, -28, 156, 6, 130, 19],
    [60, 19],
    [50, 0, 49, -24, 51, -42],
    [53, -56, 58, -64, 66, -68]
  ];
  const LV = [
    [62, 34],
    [84, 32, 112, 32, 126, 36],
    [140, 42, 142, 62, 138, 90],
    [132, 132, 112, 170, 82, 188],
    [66, 196, 52, 184, 44, 166],
    [32, 138, 18, 106, 14, 80],
    [10, 54, 5, 32, 5, 6],
    [39, 6],
    [39, 22, 46, 32, 62, 34]
  ];
  const TRI_HOLE = [[-122, 19], [-60, 19], [-60, 44], [-122, 44]];
  const MIT_HOLE = [[62, 13], [124, 13], [124, 40], [62, 40]];

  const SVC = { p: [[-128, -218], [-128, -140, -120, -90, -108, -36]], w: 38 };
  const IVC = { p: [[-166, 218], [-166, 140, -172, 46, -154, 8], [-142, -14, -128, -20, -106, -20]], w: 34 };
  const PV1 = { p: [[218, -66], [188, -66, 164, -50, 116, -40]], w: 24 };
  const PV2 = { p: [[218, -8], [188, -8, 164, -22, 116, -26]], w: 24 };
  const PA_TRUNK = { p: [[-26, 12], [-26, -84]], w: 32 };
  const PA_LEFT = { p: [[-26, -74], [-26, -108, -48, -118, -88, -118], [-218, -118]], w: 26 };
  const PA_RIGHT = { p: [[-26, -74], [-26, -102, -6, -108, 30, -108], [150, -108], [176, -108, 196, -112, 218, -114]], w: 26 };
  const AO_UP = { p: [[22, 12], [22, -120], [22, -162, 44, -188, 72, -188], [74, -188]], w: 34 };
  const AO_DOWN = { p: [[72, -188], [100, -188, 122, -166, 122, -132], [122, -52]], w: 34 };
  const STUB1 = { p: [[43, -170], [36, -218]], w: 11 };
  const STUB2 = { p: [[62, -184], [62, -219]], w: 11 };
  const STUB3 = { p: [[88, -180], [96, -218]], w: 11 };

  // Papillary muscles: [base, tip]
  const PAP_R = [[[-128, 108], [-108, 92]], [[-50, 162], [-66, 116]]];
  const PAP_L = [[[139, 108], [118, 94]], [[62, 188], [74, 126]]];

  const POOL = {
    RA: [[-136, -40], [-120, -56], [-80, -56], [-70, -30], [-130, -8], [-76, -2], [-100, -64], [-143, -22], [-100, 6]],
    RV: [[-118, 66], [-94, 58], [-42, 68], [-112, 102], [-48, 100], [-24, 126], [-82, 134], [-34, 152], [-6, 156], [-30, 84], [-66, 78]],
    LA: [[68, -50], [92, -64], [122, -61], [142, -40], [140, -8], [68, -12], [116, 0], [62, -34], [96, 2]],
    LV: [[34, 62], [122, 58], [124, 92], [38, 96], [108, 136], [52, 122], [68, 166], [92, 158], [28, 78], [106, 112], [62, 76]]
  };

  /* ------------------------------------------------------------ blood routes */

  function makeRoute(side, kind, pts, jitter, hidden) {
    const out = [pts[0]];
    const get = (i) => pts[clamp(i, 0, pts.length - 1)];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      for (let s = 1; s <= 12; s++) {
        const t = s / 12;
        const f = (k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t
          + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
          + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
        out.push([f(0), f(1)]);
      }
    }
    const len = [0];
    for (let i = 1; i < out.length; i++) {
      len.push(len[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
    }
    return { side, kind, pts: out, len, total: len[len.length - 1], jitter, hidden: hidden || null };
  }

  function along(r, d) {
    let lo = 0;
    let hi = r.len.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (r.len[mid] <= d) lo = mid;
      else hi = mid;
    }
    const span = r.len[hi] - r.len[lo] || 1;
    const k = clamp((d - r.len[lo]) / span, 0, 1);
    const a = r.pts[lo], b = r.pts[hi];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return { x: lerp(a[0], b[0], k), y: lerp(a[1], b[1], k), nx: -dy / l, ny: dx / l };
  }

  const behindSVC = (x, y) => x > -149 && x < -106 && y < -96;
  const behindAorta = (x, y) => x > 0 && x < 44 && y < -90 && y > -128;
  const behindPA = (x, y) => x > 102 && y > -125 && y < -91;

  const ROUTES = [
    makeRoute('R', 'vein', [[-128, -218], [-127, -150], [-120, -92], [-108, -48], [-94, -22]], 9),
    makeRoute('R', 'vein', [[-166, 218], [-167, 130], [-166, 46], [-151, 6], [-126, -17], [-96, -20]], 8),
    makeRoute('R', 'av', [[-108, -40], [-106, 0], [-104, 30], [-100, 66], [-86, 104], [-62, 128]], 6),
    makeRoute('R', 'av', [[-76, -40], [-79, 0], [-80, 30], [-70, 64], [-46, 96], [-24, 122]], 6),
    makeRoute('R', 'out', [[-62, 138], [-34, 106], [-26, 60], [-26, 6], [-26, -70], [-38, -108], [-86, -118], [-150, -118], [-218, -118]], 8, behindSVC),
    makeRoute('R', 'out', [[-30, 142], [-24, 100], [-26, 55], [-26, 6], [-26, -72], [-8, -104], [40, -108], [130, -108], [218, -114]], 7, behindAorta),
    makeRoute('L', 'vein', [[218, -66], [185, -63], [150, -51], [116, -41], [90, -34]], 6),
    makeRoute('L', 'vein', [[218, -8], [185, -11], [150, -22], [116, -27], [90, -22]], 6),
    makeRoute('L', 'av', [[78, -42], [80, 0], [82, 28], [78, 64], [64, 104], [58, 140]], 6),
    makeRoute('L', 'av', [[110, -42], [108, 0], [106, 28], [108, 64], [100, 112], [84, 152]], 6),
    makeRoute('L', 'out', [[82, 168], [46, 122], [25, 70], [22, 20], [22, -60], [22, -120], [30, -164], [52, -185], [74, -188], [102, -181], [118, -160], [122, -132], [122, -82]], 9, behindPA),
    makeRoute('L', 'out', [[106, 140], [66, 100], [30, 54], [20, 8], [24, -60], [20, -122], [32, -160], [54, -178], [76, -180], [100, -170], [114, -146], [116, -118], [118, -84]], 6, behindPA)
  ];

  /* ------------------------------------------------------------ parts and phases */

  const PARTS = {
    RA: { at: [-134, -36], side: -1, y: -44, color: 'blue', warp: 'RA' },
    RV: { at: [-82, 106], side: -1, y: 106, color: 'blue', warp: 'RV' },
    LA: { at: [128, -46], side: 1, y: -30, color: 'red', warp: 'LA' },
    LV: { at: [102, 118], side: 1, y: 122, color: 'red', warp: 'LV' },
    aorta: { at: [74, -188], side: 1, y: -184, color: 'red' },
    pulmonaryArtery: { at: [-186, -118], side: -1, y: -118, color: 'blue' },
    venaCava: { at: [-128, -170], side: -1, y: -174, color: 'blue' },
    pulmonaryVeins: { at: [192, -65], side: 1, y: -76, color: 'red' },
    tricuspid: { at: [-106, 30], side: -1, y: 36, color: 'blue' },
    pulmonary: { at: [-26, 3], side: -1, y: -80, color: 'blue' },
    mitral: { at: [110, 28], side: 1, y: 64, color: 'red' },
    aortic: { at: [24, 3], side: 1, y: 16, color: 'red' },
    septum: { at: [8, 122], side: -1, y: 168, color: 'ink' }
  };

  const ALIAS = {
    ra: 'RA', rightatrium: 'RA', rv: 'RV', rightventricle: 'RV',
    la: 'LA', leftatrium: 'LA', lv: 'LV', leftventricle: 'LV',
    aorta: 'aorta', pulmonaryartery: 'pulmonaryArtery', pulmonaryarteries: 'pulmonaryArtery',
    venacava: 'venaCava', venacavae: 'venaCava', venaecavae: 'venaCava', svc: 'venaCava', ivc: 'venaCava',
    superiorvenacava: 'venaCava', inferiorvenacava: 'venaCava',
    pulmonaryveins: 'pulmonaryVeins', pulmonaryvein: 'pulmonaryVeins',
    tricuspid: 'tricuspid', tricuspidvalve: 'tricuspid',
    pulmonary: 'pulmonary', pulmonaryvalve: 'pulmonary', pulmonicvalve: 'pulmonary',
    mitral: 'mitral', mitralvalve: 'mitral', bicuspid: 'mitral', bicuspidvalve: 'mitral',
    aortic: 'aortic', aorticvalve: 'aortic',
    septum: 'septum'
  };

  function partName(p) {
    const key = str(p).toLowerCase().replace(/[^a-z]/g, '');
    return has(ALIAS, key) ? ALIAS[key] : null;
  }

  // v: ventricle mL, a: atrium mL, av / sl: valve openness, tv / ta: muscle tension.
  const PHASES = {
    fill: { v: 105, a: 55, av: 1, sl: 0, tv: 0, ta: 0, flow: { vein: 0.8, av: 0.85, out: 0 } },
    atria: { v: 120, a: 30, av: 1, sl: 0, tv: 0, ta: 1, flow: { vein: 0.12, av: 1.1, out: 0 } },
    ventricles: { v: 50, a: 58, av: 0, sl: 1, tv: 1, ta: 0, flow: { vein: 0.55, av: 0, out: 1.6 } },
    relax: { v: 50, a: 70, av: 0, sl: 0, tv: 0, ta: 0, flow: { vein: 0.65, av: 0, out: 0 } }
  };
  const PHASE_ALIAS = {
    fill: 'fill', filling: 'fill', diastole: 'fill',
    atria: 'atria', atrial: 'atria', atrium: 'atria', atrialsystole: 'atria',
    ventricles: 'ventricles', ventricle: 'ventricles', ventricular: 'ventricles', systole: 'ventricles', ventricularsystole: 'ventricles',
    relax: 'relax', relaxation: 'relax'
  };

  /* ------------------------------------------------------------ drawing helpers */

  const identity = (x, y) => [x, y];

  function trace(c, path, f, close) {
    const w = f || identity;
    c.beginPath();
    path.forEach((s, i) => {
      if (i === 0) {
        const p = w(s[0], s[1]);
        c.moveTo(p[0], p[1]);
      } else if (s.length === 2) {
        const p = w(s[0], s[1]);
        c.lineTo(p[0], p[1]);
      } else {
        const a = w(s[0], s[1]);
        const b = w(s[2], s[3]);
        const p = w(s[4], s[5]);
        c.bezierCurveTo(a[0], a[1], b[0], b[1], p[0], p[1]);
      }
    });
    if (close) c.closePath();
  }

  // Outlines every shape first and then fills them all, so joined parts share one clean wall.
  function union(c, items, wall, fill) {
    c.save();
    c.lineCap = 'butt';
    c.lineJoin = 'round';
    c.strokeStyle = wall;
    items.forEach((it) => {
      trace(c, it.p, it.f, !it.w);
      c.lineWidth = it.w ? it.w + 7 : 7;
      c.stroke();
    });
    c.fillStyle = fill;
    c.strokeStyle = fill;
    items.forEach((it) => {
      trace(c, it.p, it.f, !it.w);
      if (it.w) {
        c.lineWidth = it.w;
        c.stroke();
      } else {
        c.fill();
      }
    });
    c.restore();
  }

  function lumen(c, side) {
    const g = c.createLinearGradient(0, -220, 0, 220);
    g.addColorStop(0, side.top);
    g.addColorStop(1, side.bottom);
    return g;
  }

  function bloodDot(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.beginPath();
    c.arc(x - r * 0.28, y - r * 0.3, r * 0.34, 0, Math.PI * 2);
    c.fill();
  }

  function leaflet(c, hinge, ctrl, tip, fill, edge) {
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(hinge[0], hinge[1]);
    c.quadraticCurveTo(ctrl[0], ctrl[1], tip[0], tip[1]);
    c.strokeStyle = edge;
    c.lineWidth = 7.5;
    c.stroke();
    c.strokeStyle = fill;
    c.lineWidth = 3.8;
    c.stroke();
    c.fillStyle = edge;
    c.beginPath();
    c.arc(hinge[0], hinge[1], 4, 0, Math.PI * 2);
    c.fill();
  }

  const mix = (a, b, p) => [lerp(a[0], b[0], p), lerp(a[1], b[1], p)];

  // Atrioventricular valve: leaflets hang open into the ventricle; shut, they meet and bulge upward.
  function avValve(c, x0, x1, y, open, pap, warp, fill, edge) {
    const mid = (x0 + x1) / 2;
    [[x0, 1, 0], [x1, -1, 1]].forEach(([hx, dir, k]) => {
      const hinge = [hx, y];
      const tip = mix([mid - dir * 1.5, y], [hx + dir * 9, y + 38], open);
      const ctrl = mix([(hx + mid) / 2, y - 12], [hx + dir * 15, y + 12], open);
      const m = [
        0.16 * hinge[0] + 0.48 * ctrl[0] + 0.36 * tip[0],
        0.16 * hinge[1] + 0.48 * ctrl[1] + 0.36 * tip[1]
      ];
      const anchor = warp(pap[k][1][0], pap[k][1][1]);
      c.strokeStyle = 'rgba(112,67,58,0.7)';
      c.lineWidth = 1.3;
      [tip, m].forEach((p) => {
        c.beginPath();
        c.moveTo(p[0], p[1]);
        c.lineTo(anchor[0], anchor[1]);
        c.stroke();
      });
      leaflet(c, hinge, ctrl, tip, fill, edge);
    });
  }

  // Semilunar valve: pocket-shaped cusps that meet when shut and flatten against the wall when open.
  function slValve(c, x0, x1, y, open, fill, edge) {
    const mid = (x0 + x1) / 2;
    [[x0, 1], [x1, -1]].forEach(([hx, dir]) => {
      const hinge = [hx + dir, y + 2];
      const tip = mix([mid - dir * 1.5, y - 4], [hx + dir * 4.5, y - 26], open);
      const ctrl = mix([(hx + mid) / 2 - dir * 2, y + 14], [hx + dir * 8, y - 9], open);
      leaflet(c, hinge, ctrl, tip, fill, edge);
    });
  }

  function papillary(c, pap, warp) {
    pap.forEach(([base, tip]) => {
      const b = warp(base[0], base[1]);
      const t = warp(tip[0], tip[1]);
      const dx = t[0] - b[0], dy = t[1] - b[1];
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l, ny = dx / l;
      c.beginPath();
      c.moveTo(b[0] + nx * 11, b[1] + ny * 11);
      c.quadraticCurveTo(b[0] + dx * 0.55 + nx * 4, b[1] + dy * 0.55 + ny * 4, t[0] + nx * 3, t[1] + ny * 3);
      c.quadraticCurveTo(t[0] + (dx / l) * 5, t[1] + (dy / l) * 5, t[0] - nx * 3, t[1] - ny * 3);
      c.quadraticCurveTo(b[0] + dx * 0.55 - nx * 4, b[1] + dy * 0.55 - ny * 4, b[0] - nx * 11, b[1] - ny * 11);
      c.closePath();
      c.fillStyle = '#d98780';
      c.fill();
      c.strokeStyle = 'rgba(140,58,68,0.65)';
      c.lineWidth = 1.5;
      c.stroke();
    });
  }

  /* ------------------------------------------------------------ the heart */

  K.heart = function (opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const size = clamp(num(o.size, 1), 0.2, 1.6);

    const vol = { v: 65, a: 62 };
    const valve = { av: 0, sl: 0 };
    const tension = { v: 0, a: 0 };
    const flow = { vein: 0.2, av: 0, out: 0 };
    const offset = { vein: 0, av: 0, out: 0 };
    const marks = new Map();
    const labels = new Map();
    let phaseGen = 0;
    let beatGen = 0;
    let time = 0;
    let n = null;

    const squeezeV = () => clamp((120 - vol.v) / 70, 0, 1);
    const squeezeA = () => clamp((70 - vol.a) / 40, 0, 1);
    const pull = (x, y, cx, cy, k) => [x + (cx - x) * k, y + (cy - y) * k];

    // Chamber walls move; valve rings stay put.
    const warps = {
      RA: (x, y) => pull(x, y, -92, 22, 0.3 * squeezeA() * smoothstep((24 - y) / 40)),
      LA: (x, y) => pull(x, y, 94, 20, 0.3 * squeezeA() * smoothstep((24 - y) / 40)),
      RV: (x, y) => pull(x, y, -45, 54, 0.32 * squeezeV() * smoothstep((y - 36) / 50)),
      LV: (x, y) => pull(x, y, 68, 56, 0.34 * squeezeV() * smoothstep((y - 36) / 50)),
      muscle: (x, y) => {
        const p = pull(x, y, 10, 40, 0.075 * squeezeV() * smoothstep((y - 25) / 80));
        return pull(p[0], p[1], 0, 24, 0.065 * squeezeA() * smoothstep((20 - y) / 60));
      }
    };

    function anchorOf(name) {
      const d = PARTS[name];
      return d.warp ? warps[d.warp](d.at[0], d.at[1]) : d.at.slice();
    }

    function septumPath(c) {
      const r = warps.RV, l = warps.LV;
      c.beginPath();
      const move = (f, x, y) => { const p = f(x, y); c.moveTo(p[0], p[1]); };
      const line = (f, x, y) => { const p = f(x, y); c.lineTo(p[0], p[1]); };
      const curve = (f, a, b, d, e, x, y) => {
        const p = f(a, b), q = f(d, e), s = f(x, y);
        c.bezierCurveTo(p[0], p[1], q[0], q[1], s[0], s[1]);
      };
      move(r, -10, 34);
      curve(r, -12, 50, -16, 62, -14, 80);
      curve(r, -10, 110, 4, 140, 18, 162);
      line(warps.muscle, 30, 188);
      line(l, 44, 166);
      curve(l, 32, 138, 18, 106, 14, 80);
      curve(l, 10, 60, 7, 48, 6, 34);
      c.closePath();
    }

    function drawMuscle(c) {
      const f = warps.muscle;
      c.save();
      trace(c, MUSCLE, f, true);
      const g = c.createRadialGradient(0, 10, 30, 10, 40, 230);
      g.addColorStop(0, '#f0b5a8');
      g.addColorStop(0.6, '#e2958b');
      g.addColorStop(1, '#c76866');
      c.shadowColor = 'rgba(31,41,55,0.18)';
      c.shadowBlur = 18;
      c.shadowOffsetY = 6;
      c.fillStyle = g;
      c.fill();
      c.shadowColor = 'rgba(0,0,0,0)';
      c.shadowBlur = 0;
      c.shadowOffsetY = 0;
      // contracting muscle darkens
      c.save();
      c.clip();
      if (tension.v > 0.01) {
        const gv = c.createLinearGradient(0, 5, 0, 65);
        gv.addColorStop(0, 'rgba(142,31,47,0)');
        gv.addColorStop(1, K.rgba('#8e1f2f', 0.3 * tension.v));
        c.fillStyle = gv;
        c.fillRect(-200, 5, 400, 225);
      }
      if (tension.a > 0.01) {
        const ga = c.createLinearGradient(0, 45, 0, -5);
        ga.addColorStop(0, 'rgba(142,31,47,0)');
        ga.addColorStop(1, K.rgba('#8e1f2f', 0.3 * tension.a));
        c.fillStyle = ga;
        c.fillRect(-200, -120, 400, 165);
      }
      c.restore();
      trace(c, MUSCLE, f, true);
      c.strokeStyle = MUSCLE_EDGE;
      c.lineWidth = 3.5;
      c.stroke();
      c.restore();
    }

    function drawStructure(c) {
      const blue = lumen(c, BLUE);
      const red = lumen(c, RED);

      union(c, [AO_DOWN, STUB3], RED.wall, red);
      drawMuscle(c);

      union(c, [PA_TRUNK, PA_LEFT, PA_RIGHT], BLUE.wall, blue);
      union(c, [
        SVC, IVC,
        { p: TRI_HOLE },
        { p: RA, f: warps.RA },
        { p: RV, f: warps.RV }
      ], BLUE.wall, blue);
      // open the root of the pulmonary trunk
      c.save();
      c.lineCap = 'butt';
      c.strokeStyle = blue;
      c.lineWidth = PA_TRUNK.w;
      c.beginPath();
      c.moveTo(-26, 12);
      c.lineTo(-26, -8);
      c.stroke();
      c.restore();

      union(c, [
        PV1, PV2,
        { p: MIT_HOLE },
        { p: LA, f: warps.LA },
        { p: LV, f: warps.LV }
      ], RED.wall, red);
      union(c, [AO_UP, STUB1, STUB2], RED.wall, red);
    }

    function drawHighlights(c, t) {
      const base = c.globalAlpha;
      marks.forEach((m, name) => {
        if (m.a <= 0.01) return;
        const col = K.color(m.color, 'yellow');
        const a = base * m.a * (0.85 + 0.15 * Math.sin(t * 5));
        c.save();
        c.lineJoin = 'round';
        c.strokeStyle = col;
        c.fillStyle = col;
        const area = () => {
          c.globalAlpha = a * 0.38;
          c.fill();
          c.globalAlpha = a * 0.3;
          c.lineWidth = 13;
          c.stroke();
          c.globalAlpha = a;
          c.lineWidth = 4;
          c.stroke();
        };
        const tubes = (list) => {
          c.lineCap = 'butt';
          list.forEach((tb) => {
            trace(c, tb.p, null, false);
            c.globalAlpha = a * 0.28;
            c.lineWidth = tb.w + 14;
            c.stroke();
            c.globalAlpha = a * 0.5;
            c.lineWidth = tb.w;
            c.stroke();
          });
        };
        const ring = (x, y, rx) => {
          c.globalAlpha = a * 0.35;
          c.beginPath();
          c.ellipse(x, y, rx + 10, 28, 0, 0, Math.PI * 2);
          c.fill();
          c.globalAlpha = a;
          c.lineWidth = 3.5;
          c.stroke();
        };
        if (name === 'RA') { trace(c, RA, warps.RA, true); area(); }
        else if (name === 'RV') { trace(c, RV, warps.RV, true); area(); }
        else if (name === 'LA') { trace(c, LA, warps.LA, true); area(); }
        else if (name === 'LV') { trace(c, LV, warps.LV, true); area(); }
        else if (name === 'septum') { septumPath(c); area(); }
        else if (name === 'aorta') tubes([AO_UP, AO_DOWN]);
        else if (name === 'pulmonaryArtery') tubes([PA_TRUNK, PA_LEFT, PA_RIGHT]);
        else if (name === 'venaCava') tubes([SVC, IVC]);
        else if (name === 'pulmonaryVeins') tubes([PV1, PV2]);
        else if (name === 'tricuspid') ring(-91, 36, 31);
        else if (name === 'mitral') ring(93, 32, 31);
        else if (name === 'pulmonary') ring(-26, -4, 16);
        else if (name === 'aortic') ring(22, -4, 17);
        c.restore();
      });
    }

    function drawPools(c) {
      const base = c.globalAlpha;
      ['RA', 'RV', 'LA', 'LV'].forEach((name) => {
        const side = name.charAt(0) === 'R' ? BLUE : RED;
        POOL[name].forEach((p, i) => {
          const x = p[0] + 3.5 * Math.sin(time * 1.4 + i * 2.1);
          const y = p[1] + 3.5 * Math.cos(time * 1.1 + i * 1.3);
          const q = warps[name](x, y);
          c.globalAlpha = base * 0.38;
          bloodDot(c, q[0], q[1], 3.4, side.dot);
        });
      });
      c.globalAlpha = base;
    }

    function drawFlow(c) {
      const base = c.globalAlpha;
      ROUTES.forEach((r, ri) => {
        const count = Math.max(1, Math.round(r.total / 30));
        const spacing = r.total / count;
        const moving = 0.4 + 0.6 * clamp(flow[r.kind] / 0.25, 0, 1);
        const color = r.side === 'R' ? BLUE.dot : RED.dot;
        for (let i = 0; i < count; i++) {
          const d = (((offset[r.kind] + i * spacing + ri * 11) % r.total) + r.total) % r.total;
          const p = along(r, d);
          const j = Math.sin(i * 7.31 + ri * 3.7) * r.jitter;
          let x = p.x + p.nx * j;
          let y = p.y + p.ny * j;
          if (r.hidden && r.hidden(x, y)) continue;
          let alpha = clamp(Math.min(d, r.total - d) / 22, 0, 1) * moving;
          // keep dots off shut valves
          if (r.kind === 'av') alpha *= 1 - (1 - clamp(valve.av, 0, 1)) * (1 - clamp((Math.abs(y - 27) - 6) / 18, 0, 1));
          if (r.kind === 'out') alpha *= 1 - (1 - clamp(valve.sl, 0, 1)) * (1 - clamp((Math.abs(y + 2) - 6) / 16, 0, 1));
          if (r.kind !== 'vein') {
            const chamber = r.kind === 'av' && y < 30 ? (r.side === 'R' ? 'RA' : 'LA') : (r.side === 'R' ? 'RV' : 'LV');
            if (y > 36 || r.kind === 'av') {
              const q = warps[chamber](x, y);
              x = q[0];
              y = q[1];
            }
          }
          if (alpha <= 0.02) continue;
          c.globalAlpha = base * alpha;
          bloodDot(c, x, y, 4.4, color);
        }
      });
      c.globalAlpha = base;
    }

    function drawValves(c) {
      const colors = (name) => {
        const m = marks.get(name);
        return m && m.a > 0.5 ? [K.color(m.color, 'yellow'), '#1f2937'] : [VALVE_FILL, VALVE_EDGE];
      };
      const av = clamp(valve.av, 0, 1);
      const sl = clamp(valve.sl, 0, 1);
      let col = colors('tricuspid');
      avValve(c, -122, -60, 29, av, PAP_R, warps.RV, col[0], col[1]);
      col = colors('mitral');
      avValve(c, 62, 124, 26, av, PAP_L, warps.LV, col[0], col[1]);
      col = colors('pulmonary');
      slValve(c, -42, -10, 3, sl, col[0], col[1]);
      col = colors('aortic');
      slValve(c, 5, 39, 3, sl, col[0], col[1]);
    }

    // Labels are laid out in node units, so their text does not shrink with the heart.
    function drawLabels(c, node) {
      if (!labels.size) return;
      const sc = num(node.scale, 1) || 1;
      [-1, 1].forEach((side) => {
        const list = [];
        labels.forEach((l, name) => {
          if (PARTS[name].side === side) list.push({ name, l, y: PARTS[name].y * size });
        });
        if (!list.length) return;
        list.sort((a, b) => a.y - b.y);
        const gap = 38;
        const minY = (22 - node.y) / sc;
        const maxY = (H - 22 - node.y) / sc;
        list.forEach((it, i) => { it.y = Math.max(it.y, i ? list[i - 1].y + gap : minY); });
        for (let i = list.length - 1; i >= 0; i--) {
          const limit = i === list.length - 1 ? maxY : list[i + 1].y - gap;
          list[i].y = Math.min(list[i].y, limit);
        }
        list.forEach((it) => {
          const def = PARTS[it.name];
          const a = anchorOf(it.name);
          let x = side * 232 * size;
          const room = side < 0 ? node.x + x * sc - 8 : W - 8 - (node.x + x * sc);
          const maxWidth = clamp(room / sc - 22, 100, 200);
          c.save();
          c.font = '400 23px ' + FONT; // size 18 labels draw at 23 (TEXT_K in fit)
          const need = (Math.min(maxWidth, c.measureText(it.l.text).width) + 22) * sc;
          c.restore();
          if (room < need) {
            x = side < 0 ? (8 + need - node.x) / sc : (W - 8 - need - node.x) / sc;
          }
          K.leader(c, [a[0] * size, a[1] * size], [x, it.y], it.l.text, {
            color: def.color, size: 18, progress: it.l.p, align: side < 0 ? 'right' : 'left', maxWidth
          });
        });
      });
    }

    function draw(c, t, node) {
      const sizeBox = size;
      c.save();
      c.scale(sizeBox, sizeBox);
      c.lineJoin = 'round';
      drawStructure(c);
      drawPools(c);
      papillary(c, PAP_R, warps.RV);
      papillary(c, PAP_L, warps.LV);
      drawHighlights(c, t);
      drawFlow(c);
      drawValves(c);
      c.restore();
      drawLabels(c, node);
    }

    n = K.node(draw, Object.assign({}, o, {
      color: o.color || 'red',
      w: 440 * size,
      h: 440 * size,
      bounds: null,
      anchor: null,
      edge: null,
      glowShape: 'circle',
      update: (dt) => {
        time += dt;
        offset.vein += 105 * flow.vein * dt;
        offset.av += 105 * flow.av * dt;
        offset.out += 125 * flow.out * dt;
      }
    }));

    function runPhase(name, ms) {
      const target = PHASES[name];
      const gen = ++phaseGen;
      const fast = Math.min(160, ms * 0.22);
      const slow = Math.min(320, ms * 0.42);
      // valves snap shut first, then the others swing open
      ['av', 'sl'].forEach((key) => {
        const opening = target[key] > valve[key];
        K.tween(valve, { [key]: target[key] }, opening ? slow : fast, opening ? 'in' : 'out');
      });
      K.tween(vol, { v: target.v, a: target.a }, ms, 'inOut');
      K.tween(tension, { v: target.tv, a: target.ta }, ms * 0.5, 'out');
      K.tween(flow, target.flow, Math.min(240, ms * 0.35), 'inOut');
      return K.wait(ms).then(() => {
        if (gen === phaseGen) {
          // a gentle drift keeps the direction of flow readable while the heart holds
          K.tween(flow, {
            vein: target.flow.vein * 0.35,
            av: target.flow.av * 0.3,
            out: target.flow.out * 0.25
          }, 500, 'inOut');
        }
        return n;
      });
    }

    n.phase = (name, ms) => {
      const key = str(name).toLowerCase().replace(/[^a-z]/g, '');
      if (!has(PHASE_ALIAS, key)) {
        warn('heart.phase: unknown phase', name);
        return Promise.resolve(n);
      }
      beatGen++;
      return runPhase(PHASE_ALIAS[key], clamp(num(ms, 800), 0, 60000));
    };

    n.beat = (on, bpm) => {
      let rate = bpm;
      if (typeof on === 'number' && on > 1 && bpm === undefined) rate = on;
      const gen = ++beatGen;
      if (on !== undefined && !on) return n;
      const cycle = 60000 / clamp(num(rate, 60), 10, 220);
      const plan = [['fill', 0.35], ['atria', 0.15], ['ventricles', 0.35], ['relax', 0.15]];
      (async () => {
        for (let i = 0; gen === beatGen && !n._dying; i++) {
          const [name, share] = plan[i % plan.length];
          await runPhase(name, cycle * share);
        }
      })().catch((e) => warn('heart.beat failed', e));
      return n;
    };

    n.highlight = (part, color) => {
      if (part === undefined || part === null || part === false) {
        marks.clear();
        return n;
      }
      const name = partName(part);
      if (!name) {
        warn('heart.highlight: unknown part', part);
        return n;
      }
      if (color === false || color === null) {
        marks.delete(name);
        return n;
      }
      const m = { color: typeof color === 'string' && color ? color : 'yellow', a: 0 };
      marks.set(name, m);
      K.tween(m, { a: 1 }, 300, 'out');
      return n;
    };

    n.label = (part, text) => {
      const name = partName(part);
      if (!name) {
        warn('heart.label: unknown part', part);
        return n;
      }
      if (text === false || text === null || text === '') {
        labels.delete(name);
        return n;
      }
      const value = text === undefined ? name : str(text);
      const old = labels.get(name);
      if (old) {
        old.text = value;
      } else {
        const l = { text: value, p: 0 };
        labels.set(name, l);
        K.tween(l, { p: 1 }, 400, 'out');
      }
      return n;
    };

    n.pos = (part) => {
      const name = partName(part);
      if (!name) {
        warn('heart.pos: unknown part', part);
        return [n.x, n.y];
      }
      const a = anchorOf(name);
      const k = size * num(n.scale, 1);
      return [clamp(n.x + a[0] * k, 0, W), clamp(n.y + a[1] * k, 0, H)];
    };

    n.volume = (part) => {
      const name = part === undefined ? 'LV' : partName(part);
      if (name === 'LV' || name === 'RV') return Math.round(vol.v);
      if (name === 'LA' || name === 'RA') return Math.round(vol.a);
      warn('heart.volume: only chambers have a volume', part);
      return 0;
    };

    return n;
  };
})();
;
(function () {
  'use strict';

  const K = (window.K = window.K || {});

  /* ------------------------------------------------------------ constants (size 1 units) */

  const BORE = 62;                 // half bore
  const CY = 150;                  // crankshaft centre
  const THROW = 48;                // crank radius
  const ROD = 140;                 // connecting rod length
  const CROWN = 34;                // piston top above wrist pin
  const SKIRT = 28;                // piston bottom below wrist pin
  const LIFT = 14;                 // valve lift
  const SEAT_X = 36;
  const SEAT_Y = -105.5;
  const TILT = Math.atan2(23, 52); // pent roof angle
  const EDGE = '#374151';
  const TAU = Math.PI * 2;
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  const BLUE = [47, 111, 222];
  const FIRE = [232, 89, 12];
  const SOOT = [122, 128, 140];

  const STROKES = { intake: 0, compression: 1, power: 2, exhaust: 3 };

  const PARTS = {
    cylinder: 'Cylinder', piston: 'Piston', rod: 'Connecting rod', crankshaft: 'Crankshaft',
    intakeValve: 'Intake valve', exhaustValve: 'Exhaust valve', sparkPlug: 'Spark plug',
    intakePort: 'Intake port', exhaustPort: 'Exhaust port'
  };

  // Where each label sits: side (-1 left, 1 right) and height.
  const LABELS = {
    intakeValve: [-1, -193], intakePort: [-1, -90], cylinder: [-1, -28], rod: [-1, 92],
    sparkPlug: [1, -228], exhaustValve: [1, -180], exhaustPort: [1, -90], piston: [1, -18], crankshaft: [1, 166]
  };

  /* ------------------------------------------------------------ small helpers */

  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const mod = (v, m) => ((v % m) + m) % m;
  const smooth = (p) => { const q = clamp(p, 0, 1); return q * q * (3 - 2 * q); };
  const warn = (...a) => { try { console.warn('K.engine:', ...a); } catch (e) { /* ignore */ } };

  function num(v, d) {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) ? n : d;
  }
  function str(v) {
    if (v === null || v === undefined) return '';
    try { return String(v).slice(0, 200); } catch (e) { return ''; }
  }
  function partName(p) {
    const s = str(p).replace(/[\s_-]+/g, '').toLowerCase();
    const alias = { connectingrod: 'rod', conrod: 'rod', crank: 'crankshaft', plug: 'sparkPlug' };
    if (own(alias, s)) return alias[s];
    return Object.keys(PARTS).find((k) => k.toLowerCase() === s) || null;
  }

  const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(lerp(a[i], b[i], clamp(t, 0, 1))));
  const css = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(a === undefined ? 1 : a, 0, 1) + ')';

  function linear(c, x0, y0, x1, y1, stops) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    return g;
  }
  function paint(c, fill, stroke, width) {
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width || 2.5;
      c.stroke();
    }
  }
  function box(c, x, y, w, h, r, fill, stroke, width) {
    K.roundRect(c, x, y, w, h, r);
    paint(c, fill, stroke, width);
  }
  function disc(c, x, y, r, fill, stroke, width) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    paint(c, fill, stroke, width);
  }

  /* ------------------------------------------------------------ mechanics */

  function kinematics(theta) {
    const a = (theta * Math.PI) / 180;
    const s = Math.sin(a);
    const co = Math.cos(a);
    const pin = CY - (THROW * co + Math.sqrt(ROD * ROD - THROW * THROW * s * s));
    return { a, pin, top: pin - CROWN, cx: THROW * s, cy: CY - THROW * co };
  }

  // 0..1 opening of a valve at crank angle theta (720 degrees per cycle).
  function opening(theta, intake) {
    const m = mod(theta, 720);
    const start = intake ? 0 : 540;
    if (m <= start || m >= start + 180) return 0;
    const p = (m - start) / 180;
    return smooth(p / 0.16) * smooth((1 - p) / 0.16);
  }

  const roofY = (x) => (Math.abs(x) <= 10 ? -117 : -117 + ((Math.abs(x) - 10) / 52) * 23);

  /* ------------------------------------------------------------ shapes (also used for highlights) */

  function cavityPath(c) {
    c.beginPath();
    c.moveTo(-BORE, -94);
    c.lineTo(-10, -117);
    c.lineTo(10, -117);
    c.lineTo(BORE, -94);
    c.lineTo(BORE, 90);
    c.bezierCurveTo(BORE, 108, 80, 118, 80, 152);
    c.bezierCurveTo(80, 194, 46, 222, 0, 222);
    c.bezierCurveTo(-46, 222, -80, 194, -80, 152);
    c.bezierCurveTo(-80, 118, -BORE, 108, -BORE, 90);
    c.closePath();
  }

  function shellPath(c) {
    c.beginPath();
    c.moveTo(-96, -153);
    c.lineTo(96, -153);
    c.quadraticCurveTo(108, -153, 108, -141);
    c.lineTo(108, -102);
    c.quadraticCurveTo(108, -94, 100, -94);
    c.lineTo(82, -94);
    c.lineTo(82, 94);
    c.bezierCurveTo(84, 108, 98, 118, 98, 152);
    c.bezierCurveTo(98, 204, 56, 238, 0, 238);
    c.bezierCurveTo(-56, 238, -98, 204, -98, 152);
    c.bezierCurveTo(-98, 118, -84, 108, -82, 94);
    c.lineTo(-82, -94);
    c.lineTo(-100, -94);
    c.quadraticCurveTo(-108, -94, -108, -102);
    c.lineTo(-108, -141);
    c.quadraticCurveTo(-108, -153, -96, -153);
    c.closePath();
  }

  function chamberPath(c, top) {
    c.beginPath();
    c.moveTo(-BORE, -94);
    c.lineTo(-10, -117);
    c.lineTo(10, -117);
    c.lineTo(BORE, -94);
    c.lineTo(BORE, top);
    c.lineTo(-BORE, top);
    c.closePath();
  }

  // k = 1: intake (left), k = -1: exhaust (right)
  function portPath(c, k) {
    c.beginPath();
    c.moveTo(-17.7 * k, -113.6);
    c.bezierCurveTo(-30 * k, -139, -62 * k, -147, -108 * k, -147);
    c.lineTo(-178 * k, -147);
    c.lineTo(-178 * k, -115);
    c.lineTo(-108 * k, -115);
    c.bezierCurveTo(-82 * k, -115, -66 * k, -110, -54.3 * k, -97.4);
    c.closePath();
  }

  function pistonPath(c, pin) {
    const t = pin - CROWN;
    const b = pin + SKIRT;
    const w = BORE - 1;
    c.beginPath();
    c.moveTo(-w, t + 5);
    c.quadraticCurveTo(-w, t, -w + 5, t);
    c.lineTo(w - 5, t);
    c.quadraticCurveTo(w, t, w, t + 5);
    c.lineTo(w, b);
    c.lineTo(w - 17, b);
    c.bezierCurveTo(w - 20, pin + 4, 24, pin - 12, 0, pin - 12);
    c.bezierCurveTo(-24, pin - 12, -w + 20, pin + 4, -w + 17, b);
    c.lineTo(-w, b);
    c.closePath();
  }

  function rodPath(c, k) {
    c.beginPath();
    c.save();
    c.translate(0, k.pin);
    c.rotate(Math.atan2(-k.cx, k.cy - k.pin));
    c.arc(0, 0, 12, Math.PI * 0.78, Math.PI * 2.22);
    c.bezierCurveTo(7, 40, 8, ROD - 42, 13.8, ROD - 13);
    c.arc(0, ROD, 19, -Math.PI * 0.24, Math.PI * 1.24);
    c.bezierCurveTo(-8, ROD - 42, -7, 40, -9.2, 7.7);
    c.closePath();
    c.restore();
  }

  function crankPath(c, k) {
    c.beginPath();
    c.save();
    c.translate(0, CY);
    c.rotate(k.a);
    c.arc(0, -THROW, 16, Math.PI, 0);
    c.lineTo(22, 2);
    c.arc(0, 0, 56, Math.PI * 0.1, Math.PI * 0.9);
    c.lineTo(-22, 2);
    c.closePath();
    c.restore();
  }

  function enterValve(c, k) {
    c.translate(-SEAT_X * k, SEAT_Y);
    c.rotate(-TILT * k);
  }

  function valveShape(c, l) {
    c.moveTo(-22, l + 1.5);
    c.lineTo(-22, l - 2.5);
    c.bezierCurveTo(-14, l - 5, -4, l - 8, -4, l - 19);
    c.lineTo(-4, l - 80);
    c.lineTo(4, l - 80);
    c.lineTo(4, l - 19);
    c.bezierCurveTo(4, l - 8, 14, l - 5, 22, l - 2.5);
    c.lineTo(22, l + 1.5);
    c.closePath();
  }

  function valvePath(c, k, l) {
    c.beginPath();
    c.save();
    enterValve(c, k);
    valveShape(c, l);
    c.restore();
  }

  function plugPath(c) {
    c.beginPath();
    c.moveTo(-6, -214);
    c.lineTo(6, -214);
    c.lineTo(8, -172);
    c.lineTo(15, -172);
    c.lineTo(15, -155);
    c.lineTo(9, -155);
    c.lineTo(9, -105);
    c.lineTo(-9, -105);
    c.lineTo(-9, -155);
    c.lineTo(-15, -155);
    c.lineTo(-15, -172);
    c.lineTo(-8, -172);
    c.closePath();
  }

  function cylinderPath(c) {
    c.beginPath();
    c.rect(-82, -94, 82 - BORE, 186);
    c.rect(BORE, -94, 82 - BORE, 186);
  }

  function partPath(c, part, theta) {
    const k = kinematics(theta);
    if (part === 'cylinder') cylinderPath(c);
    else if (part === 'piston') pistonPath(c, k.pin);
    else if (part === 'rod') rodPath(c, k);
    else if (part === 'crankshaft') crankPath(c, k);
    else if (part === 'intakeValve') valvePath(c, 1, opening(theta, true) * LIFT);
    else if (part === 'exhaustValve') valvePath(c, -1, opening(theta, false) * LIFT);
    else if (part === 'sparkPlug') plugPath(c);
    else if (part === 'intakePort') portPath(c, 1);
    else if (part === 'exhaustPort') portPath(c, -1);
  }

  function partPoint(part, theta) {
    const k = kinematics(theta);
    const valve = (side, intake) => {
      const d = opening(theta, intake) * LIFT - 5;
      return [side * (-SEAT_X + Math.sin(TILT) * d), SEAT_Y + Math.cos(TILT) * d];
    };
    switch (part) {
      case 'cylinder': return [-72, -20];
      case 'piston': return [0, k.pin - 18];
      case 'rod': return [k.cx / 2, (k.pin + k.cy) / 2];
      case 'crankshaft': return [0, CY];
      case 'intakeValve': return valve(1, true);
      case 'exhaustValve': return valve(-1, false);
      case 'sparkPlug': return [0, -164];
      case 'intakePort': return [-142, -131];
      case 'exhaustPort': return [142, -131];
      default: return [0, 0];
    }
  }

  /* ------------------------------------------------------------ gas */

  const hash = (i, s) => {
    const v = Math.sin((i + 1) * 12.9898 + s * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };

  const GAS = (() => {
    const list = [];
    for (let r = 0; r < 6; r++) {
      for (let col = 0; col < 7; col++) {
        const i = list.length;
        list.push({
          u: (col + 0.2 + 0.6 * hash(i, 1)) / 7,
          v: (r + 0.2 + 0.6 * hash(i, 2)) / 6,
          lane: hash(i, 3) * 2 - 1,
          side: hash(i, 4) < 0.5 ? -1 : 1,
          phase: hash(i, 5) * TAU,
          order: 0
        });
      }
    }
    list.slice().sort((a, b) => hash(list.indexOf(a), 6) - hash(list.indexOf(b), 6))
      .forEach((p, i) => { p.order = i / (list.length - 1); });
    return list;
  })();

  function along(pts, p) {
    const lens = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      lens.push(d);
      total += d;
    }
    let want = clamp(p, 0, 1) * total;
    for (let i = 0; i < lens.length; i++) {
      if (want <= lens[i] || i === lens.length - 1) {
        const q = lens[i] ? clamp(want / lens[i], 0, 1) : 0;
        return [lerp(pts[i][0], pts[i + 1][0], q), lerp(pts[i][1], pts[i + 1][1], q)];
      }
      want -= lens[i];
    }
    return pts[0];
  }

  // Route from the open end of a port, past the valve head (left side coordinates).
  function portRoute(g) {
    const y = -131 + g.lane * 9;
    const gx = -SEAT_X + g.side * 17 * Math.cos(TILT) + 7 * Math.sin(TILT);
    const gy = SEAT_Y - g.side * 17 * Math.sin(TILT) + 7 * Math.cos(TILT);
    return [[-174, y], [-108, y], [-72, -129 + g.lane * 6], [-52, -121 + g.lane * 3], [-44, -112], [gx, gy]];
  }

  function chamberPos(g, top, t, jitter) {
    const x = (g.u * 2 - 1) * (BORE - 7);
    const y0 = roofY(x) + 6;
    const y1 = Math.max(y0, top - 6);
    const jx = Math.sin(t * jitter + g.phase) * 2.4;
    const jy = Math.cos(t * jitter * 1.3 + g.phase * 2) * 2.4;
    return [clamp(x + jx, -BORE + 5, BORE - 5), clamp(lerp(y0, y1, g.v) + jy, y0 - 1, y1 + 1)];
  }

  function gasDot(c, x, y, color, a, r) {
    if (a <= 0.01) return;
    disc(c, x, y, r + 2, css(color, a * 0.22));
    disc(c, x, y, r, css(color, a));
    disc(c, x - r * 0.28, y - r * 0.28, r * 0.32, 'rgba(255,255,255,' + 0.6 * a + ')');
  }

  // Colour of the burnt gas: 0 = flaming orange, 1 = grey exhaust.
  function sootiness(stroke, p) {
    if (stroke === 2) return 0.7 * smooth((p - 0.55) / 0.45);
    return 0.7 + 0.3 * smooth(p / 0.2);
  }

  function drawGasFill(c, theta, k) {
    const m = mod(theta, 720);
    const stroke = Math.floor(m / 180) % 4;
    const p = m / 180 - Math.floor(m / 180);
    c.save();
    chamberPath(c, k.top);
    c.clip();
    const flood = (color, a) => {
      c.fillStyle = css(color, a);
      c.fillRect(-BORE, -120, BORE * 2, k.top + 122);
    };
    if (stroke === 0) {
      flood(BLUE, 0.13 * smooth(p));
    } else if (stroke === 1) {
      flood(BLUE, 0.13 + 0.19 * p * p);
    } else if (stroke === 2) {
      const front = 150 * smooth(p / 0.18);
      const cool = smooth((p - 0.2) / 0.8);
      const a = 0.92 - 0.57 * cool;
      if (front < 149) flood(BLUE, 0.32);
      if (front > 1) {
        const soot = sootiness(2, p);
        const r = Math.max(front, 2);
        const g = c.createRadialGradient(0, -108, 0, 0, -108, r * 1.05);
        g.addColorStop(0, css(mix(mix([255, 244, 170], [240, 140, 60], cool), SOOT, soot), a));
        g.addColorStop(0.55, css(mix(mix([255, 176, 36], [224, 100, 40], cool), SOOT, soot), a));
        g.addColorStop(0.92, css(mix(FIRE, SOOT, soot), a));
        g.addColorStop(1, css(mix(FIRE, SOOT, soot), front < 149 ? 0 : a));
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, -108, r * 1.05, 0, TAU);
        c.fill();
      }
    } else {
      flood(mix(FIRE, SOOT, sootiness(3, p)), 0.35 * (1 - p));
    }
    c.restore();
  }

  function drawGasDots(c, theta, k, t) {
    const m = mod(theta, 720);
    const stroke = Math.floor(m / 180) % 4;
    const p = m / 180 - Math.floor(m / 180);
    GAS.forEach((g) => {
      if (stroke === 0) {
        const q = (p - g.order * 0.68) / 0.3;
        if (q <= 0) return;
        let pos;
        if (q < 0.55) {
          pos = along(portRoute(g), q / 0.55);
        } else {
          const route = portRoute(g);
          const from = route[route.length - 1];
          const to = chamberPos(g, k.top, t, 5);
          const e = 1 - Math.pow(1 - clamp((q - 0.55) / 0.45, 0, 1), 2);
          pos = [lerp(from[0], to[0], e), lerp(from[1], to[1], e)];
        }
        gasDot(c, pos[0], pos[1], BLUE, clamp(q * 6, 0, 1), 4.2);
      } else if (stroke === 1) {
        const pos = chamberPos(g, k.top, t, 5 + 7 * p);
        gasDot(c, pos[0], pos[1], BLUE, 1, 4.2);
      } else if (stroke === 2) {
        const pos = chamberPos(g, k.top, t, 15 - 6 * p);
        const burnt = 150 * smooth(p / 0.18) > Math.hypot(pos[0], pos[1] + 108);
        const color = burnt ? mix(g.side > 0 ? FIRE : [214, 60, 40], SOOT, sootiness(2, p)) : BLUE;
        gasDot(c, pos[0], pos[1], color, 1, burnt ? 4.6 : 4.2);
      } else {
        const q = (p - g.order * 0.68) / 0.32;
        if (q >= 1) return;
        const color = mix(g.side > 0 ? FIRE : [214, 60, 40], SOOT, sootiness(3, p));
        const here = chamberPos(g, k.top, t, 7);
        let pos = here;
        let a = 1;
        if (q > 0) {
          const route = portRoute(g).map((pt) => [-pt[0], pt[1]]).reverse();
          if (q < 0.35) {
            const e = smooth(q / 0.35);
            pos = [lerp(here[0], route[0][0], e), lerp(here[1], route[0][1], e)];
          } else {
            pos = along(route, (q - 0.35) / 0.65);
            a = clamp((1 - q) / 0.15, 0, 1);
          }
        }
        gasDot(c, pos[0], pos[1], color, a, 4.2);
      }
    });
  }

  /* ------------------------------------------------------------ drawing the metal */

  const metal = (c, x0, x1) => linear(c, x0, 0, x1, 0, ['#9aa4b2', '#d5dbe3', '#bcc4cf', '#d5dbe3', '#929cab']);

  function drawBlock(c) {
    // cooling fins
    for (let i = 0; i < 7; i++) {
      const y = -72 + i * 22;
      const reach = 102 - Math.abs(i - 2) * 1.2;
      box(c, -reach, y, reach - 70, 9, 4.5, '#b4bcc8', EDGE, 2);
      box(c, 70, y, reach - 70, 9, 4.5, '#b4bcc8', EDGE, 2);
    }
    // manifold pipes and flanges
    [1, -1].forEach((k) => {
      const x = k > 0 ? -178 : 100;
      box(c, x, -154, 78, 46, 4, linear(c, 0, -154, 0, -108, ['#c9d0da', '#aab3c0', '#8f99a8']), EDGE, 2.5);
    });
    shellPath(c);
    paint(c, metal(c, -108, 108), EDGE, 3);
    [1, -1].forEach((k) => {
      const x = k > 0 ? -117 : 108;
      box(c, x, -158, 9, 54, 3, '#8b95a5', EDGE, 2);
      disc(c, x + 4.5, -153, 1.8, '#4b5563');
      disc(c, x + 4.5, -109, 1.8, '#4b5563');
    });
    // inside of the cylinder and crankcase
    cavityPath(c);
    paint(c, linear(c, 0, -117, 0, 222, ['#fdfcf9', '#f4f2ee', '#dfe2e7']));
    // oil in the sump
    c.save();
    cavityPath(c);
    c.clip();
    c.fillStyle = linear(c, 0, 206, 0, 222, ['rgba(214,158,46,0.55)', 'rgba(161,107,22,0.85)']);
    c.fillRect(-82, 207, 164, 20);
    c.restore();
    cavityPath(c);
    paint(c, null, EDGE, 3);
    // polished liner
    c.lineCap = 'butt';
    [-1, 1].forEach((k) => {
      c.beginPath();
      c.moveTo(k * (BORE + 2.5), -92);
      c.lineTo(k * (BORE + 2.5), 90);
      paint(c, null, '#6b7686', 3);
    });
    c.lineCap = 'round';
    // ports
    [1, -1].forEach((k) => {
      portPath(c, k);
      paint(c, k > 0 ? '#e2ecfd' : '#ece7e2');
      c.beginPath();
      c.moveTo(-17.7 * k, -113.6);
      c.bezierCurveTo(-30 * k, -139, -62 * k, -147, -108 * k, -147);
      c.lineTo(-178 * k, -147);
      c.moveTo(-178 * k, -115);
      c.lineTo(-108 * k, -115);
      c.bezierCurveTo(-82 * k, -115, -66 * k, -110, -54.3 * k, -97.4);
      paint(c, null, EDGE, 2.5);
    });
  }

  function drawPiston(c, k) {
    const t = k.top;
    pistonPath(c, k.pin);
    paint(c, linear(c, -BORE, 0, BORE, 0, ['#8d97a8', '#eef1f5', '#c3cad5', '#e3e7ed', '#828c9d']), EDGE, 2.5);
    c.lineCap = 'butt';
    [8, 15, 22].forEach((d, i) => {
      c.beginPath();
      c.moveTo(-BORE, t + d);
      c.lineTo(BORE, t + d);
      paint(c, null, '#374151', i === 2 ? 3.5 : 2.5);
    });
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-BORE + 8, t + 3.5);
    c.lineTo(BORE - 8, t + 3.5);
    paint(c, null, 'rgba(255,255,255,0.85)', 2);
    disc(c, 0, k.pin, 16, '#9aa4b4', EDGE, 2);
  }

  function drawCrank(c, k) {
    crankPath(c, k);
    paint(c, linear(c, -56, CY - 56, 56, CY + 56, ['#7b8799', '#556070', '#3f4856']), '#1f2937', 2.5);
    c.save();
    c.translate(0, CY);
    c.rotate(k.a);
    c.beginPath();
    c.arc(0, 0, 45, Math.PI * 0.2, Math.PI * 0.8);
    paint(c, null, 'rgba(255,255,255,0.22)', 5);
    disc(c, -22, 36, 4, '#374151');
    disc(c, 22, 36, 4, '#374151');
    c.restore();
  }

  function drawRod(c, k) {
    rodPath(c, k);
    paint(c, linear(c, -20, 0, 20, 0, ['#8a93a3', '#d9dee6', '#7d8798']), EDGE, 2.5);
    // I-beam groove
    const dx = k.cx;
    const dy = k.cy - k.pin;
    c.beginPath();
    c.moveTo(dx * 0.17, k.pin + dy * 0.17);
    c.lineTo(dx * 0.79, k.pin + dy * 0.79);
    paint(c, null, 'rgba(55,65,81,0.4)', 4);
    // wrist pin
    disc(c, 0, k.pin, 8, '#e5e9ef', EDGE, 2.5);
    disc(c, 0, k.pin, 3, '#6b7280');
    // big end and crank pin
    disc(c, k.cx, k.cy, 13.5, '#d9a441', '#5b4310', 2.5);
    disc(c, k.cx - 3, k.cy - 3, 4, 'rgba(255,255,255,0.55)');
    // main journal
    disc(c, 0, CY, 17, linear(c, -17, CY - 17, 17, CY + 17, ['#eef1f5', '#8d97a8']), EDGE, 2.5);
    disc(c, 0, CY, 6, '#4b5563');
    c.save();
    c.translate(0, CY);
    c.rotate(k.a);
    box(c, -2, -15, 4, 8, 1, '#4b5563');
    c.restore();
  }

  function drawValve(c, theta, side, intake) {
    const l = opening(theta, intake) * LIFT;
    c.save();
    enterValve(c, side);
    // seat inserts
    box(c, -26, -4, 6, 5, 1.5, '#4b5563');
    box(c, 20, -4, 6, 5, 1.5, '#4b5563');
    // guide and spring seat
    box(c, -7, -50, 14, 15, 3, '#8b95a5', EDGE, 1.8);
    box(c, -13, -53, 26, 4, 2, '#6b7280', EDGE, 1.5);
    // valve
    c.beginPath();
    valveShape(c, l);
    const dark = intake ? '#2558b8' : '#b0372e';
    const light = intake ? '#8fb2f2' : '#f19c8f';
    paint(c, linear(c, -22, 0, 22, 0, [dark, light, dark]), '#1f2937', 2);
    // spring
    const top = l - 74;
    const bottom = -53;
    const coils = 4;
    c.beginPath();
    c.moveTo(-10, bottom);
    for (let i = 0; i < coils; i++) {
      c.lineTo(10, lerp(bottom, top, (i + 0.5) / coils));
      c.lineTo(-10, lerp(bottom, top, (i + 1) / coils));
    }
    paint(c, null, '#4b5563', 2.8);
    // retainer and tappet
    box(c, -13, l - 78, 26, 5, 2, '#9aa4b4', EDGE, 1.5);
    box(c, -10, l - 84, 20, 7, 2, '#d5dbe3', EDGE, 1.8);
    // cam, turning at half crank speed; its profile is the valve's lift curve
    c.beginPath();
    for (let i = 0; i <= 96; i++) {
      const kappa = (i / 96) * 720;
      const r = 12 + LIFT * opening(kappa, intake);
      const ang = Math.PI / 2 - ((kappa - theta) / 2) * (Math.PI / 180);
      const x = Math.cos(ang) * r;
      const y = -96 + Math.sin(ang) * r;
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.closePath();
    paint(c, linear(c, -14, -110, 14, -82, ['#f6d37a', '#c8922e']), '#6b4a0c', 2.2);
    disc(c, 0, -96, 5.5, '#e5e9ef', EDGE, 1.8);
    const mark = Math.PI / 2 + (theta / 2) * (Math.PI / 180);
    disc(c, Math.cos(mark) * 8.5, -96 + Math.sin(mark) * 8.5, 1.8, '#6b4a0c');
    c.restore();
  }

  function drawPlug(c) {
    // threaded body
    box(c, -8, -156, 16, 39, 2, linear(c, -8, 0, 8, 0, ['#6b7280', '#d1d5db', '#6b7280']), EDGE, 1.8);
    for (let y = -146; y < -119; y += 5) {
      c.beginPath();
      c.moveTo(-8, y + 2);
      c.lineTo(8, y - 1);
      paint(c, null, 'rgba(55,65,81,0.55)', 1.4);
    }
    // electrodes
    c.beginPath();
    c.moveTo(0, -117);
    c.lineTo(0, -110);
    paint(c, null, '#4b5563', 3.5);
    c.beginPath();
    c.moveTo(7, -117);
    c.lineTo(7, -104.5);
    c.lineTo(0, -104.5);
    paint(c, null, '#374151', 2.8);
    // hex nut
    box(c, -15, -172, 30, 17, 3, linear(c, -15, 0, 15, 0, ['#7b8494', '#e5e7eb', '#8b93a2']), EDGE, 2);
    c.beginPath();
    c.moveTo(-6, -171);
    c.lineTo(-6, -156);
    c.moveTo(6, -171);
    c.lineTo(6, -156);
    paint(c, null, 'rgba(55,65,81,0.5)', 1.5);
    // ceramic insulator
    box(c, -7, -203, 14, 31, 4, linear(c, -7, 0, 7, 0, ['#d6d3cb', '#ffffff', '#cfcbc2']), EDGE, 1.8);
    for (let y = -196; y <= -180; y += 8) {
      c.beginPath();
      c.moveTo(-7, y);
      c.lineTo(7, y);
      paint(c, null, 'rgba(55,65,81,0.3)', 1.5);
    }
    // terminal
    box(c, -4.5, -214, 9, 12, 2.5, '#6b7280', EDGE, 1.8);
  }

  function drawSpark(c, flash, t) {
    if (flash <= 0.01) return;
    c.save();
    c.translate(0, -106);
    c.globalAlpha *= clamp(flash * 1.4, 0, 1);
    const r = 30 + 22 * (1 - flash);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,232,110,0.85)');
    g.addColorStop(1, 'rgba(255,180,20,0)');
    disc(c, 0, 0, r, g);
    c.rotate(Math.sin(t * 40) * 0.25);
    c.beginPath();
    for (let i = 0; i < 18; i++) {
      const rad = i % 2 ? 6 : 17 + 8 * hash(i, 9);
      const a = (i / 18) * TAU;
      if (i) c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else c.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    c.closePath();
    paint(c, '#fffbe0', '#f2a105', 2);
    c.restore();
  }

  /* ------------------------------------------------------------ the part */

  K.engine = function (opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const s = clamp(num(o.size, 1), 0.2, 1.5);
    let theta = 0;      // crank angle in degrees, 720 per cycle, 0 = start of intake
    let rpm = 0;
    let job = null;
    let flash = 0;
    const sparkIndex = () => Math.floor((theta - 360.5) / 720);
    let lastSpark = sparkIndex();
    const marks = new Map();
    const tags = new Map();
    let n = null;

    function finishJob() {
      if (!job) return;
      const resolve = job.resolve;
      job = null;
      resolve(n);
    }

    function update(dt) {
      flash = Math.max(0, flash - dt / 0.45);
      let leading = false;
      let finished = false;
      if (job) {
        job.el += dt * 1000;
        if (job.el < job.lead) {
          leading = true;
          theta = job.from + (job.mid - job.from) * smooth(job.el / job.lead);
        } else {
          const p = clamp((job.el - job.lead) / Math.max(1, job.total - job.lead), 0, 1);
          const e = 0.3 * p + 0.7 * (0.5 - 0.5 * Math.cos(Math.PI * p));
          theta = job.mid + 180 * e;
          if (p >= 1) {
            theta = job.mid + 180;
            finished = true;
          }
        }
      } else if (rpm > 0) {
        theta += rpm * 6 * dt;
      }
      const now = sparkIndex();
      if (now > lastSpark && !leading) flash = 1;
      lastSpark = now;
      if (finished) finishJob();
      if (!job && theta > 7200) {
        theta = mod(theta, 720);
        lastSpark = sparkIndex();
      }
    }

    function drawHighlights(c, t) {
      marks.forEach((m, part) => {
        if (m.a <= 0.01) return;
        const color = K.color(m.color, 'yellow');
        const base = c.globalAlpha;
        const beat = 0.8 + 0.2 * Math.sin(t * 5);
        partPath(c, part, theta);
        c.globalAlpha = base * m.a * 0.2;
        c.fillStyle = color;
        c.fill();
        c.strokeStyle = color;
        [[16, 0.16], [10, 0.28], [4, 1]].forEach(([w, a]) => {
          c.globalAlpha = base * m.a * a * beat;
          c.lineWidth = w;
          c.stroke();
        });
        c.globalAlpha = base;
      });
    }

    function drawLabels(c, node) {
      const sc = Math.max(0.01, num(node.scale, 1));
      tags.forEach((tag, part) => {
        if (tag.a <= 0.01 || !tag.text) return;
        let side = LABELS[part][0];
        const y = LABELS[part][1] * s;
        c.font = '400 23px ' + FONT; // size 18 labels draw at 23 (TEXT_K in fit)
        const width = Math.min(220, c.measureText(tag.text).width + 22);
        const minX = (6 - node.x) / sc;
        const maxX = (1274 - node.x) / sc;
        const room = (d) => (d < 0 ? -minX : maxX) - 196 * s;
        if (room(side) < width && room(-side) > room(side)) side = -side;
        const from = partPoint(part, theta);
        // aim at the matching wall when a label has had to change sides
        if (part === 'cylinder') from[0] = side * 72;
        if (part === 'piston') from[0] = side * 42;
        if (part === 'crankshaft') from[0] = side * 12;
        if (part === 'sparkPlug') { from[0] = side * 5; from[1] = -207; }
        let x = side * 196 * s;
        x = side < 0 ? Math.max(x, minX + width) : Math.min(x, maxX - width);
        const mark = marks.get(part);
        K.leader(c, [from[0] * s, from[1] * s], [x, y], tag.text, {
          color: mark && mark.a > 0.5 ? mark.color : '#4b5563',
          progress: tag.a,
          align: side < 0 ? 'right' : 'left',
          maxWidth: 200,
          size: 18
        });
      });
    }

    function draw(c, t, node) {
      const k = kinematics(theta);
      c.save();
      c.scale(s, s);
      c.lineJoin = 'round';
      c.lineCap = 'round';
      drawBlock(c);
      drawGasFill(c, theta, k);
      drawGasDots(c, theta, k, t);
      drawCrank(c, k);
      drawPiston(c, k);
      drawRod(c, k);
      drawValve(c, theta, 1, true);
      drawValve(c, theta, -1, false);
      drawPlug(c);
      drawSpark(c, flash, t);
      drawHighlights(c, t);
      c.restore();
      drawLabels(c, node);
    }

    n = K.node(draw, {
      x: o.x,
      y: o.y,
      w: 360 * s,
      h: 480 * s,
      scale: o.scale,
      alpha: o.alpha,
      z: o.z,
      color: typeof o.color === 'string' ? o.color : 'ink',
      hidden: o.hidden,
      update
    });

    n.stroke = (name, ms) => {
      const key = str(name).trim().toLowerCase();
      if (!own(STROKES, key)) {
        warn('unknown stroke', name);
        return Promise.resolve(n);
      }
      if (n._dying) return Promise.resolve(n);
      rpm = 0;
      finishJob();
      const total = clamp(num(ms, 1500), 0, 600000);
      let diff = mod(STROKES[key] * 180 - mod(theta, 720), 720);
      if (diff < 0.5 || diff > 719.5) diff = 0;
      let mid = theta + diff;
      mid = Math.round(mid / 180) * 180;
      if (total === 0) {
        theta = mid + 180;
        lastSpark = sparkIndex();
        flash = 0;
        return Promise.resolve(n);
      }
      const lead = diff ? Math.min(total * 0.35, 120 + diff * 0.8) : 0;
      return new Promise((resolve) => {
        job = { from: theta, mid, lead, total, el: 0, resolve };
      });
    };

    n.run = (speed) => {
      if (n._dying) return n;
      let v = num(speed, 30);
      if (v <= 0) return n.stop();
      if (v > 240) warn('rpm limited to 240 so the motion stays visible', speed);
      v = clamp(v, 1, 240);
      finishJob();
      rpm = v;
      return n;
    };

    n.stop = () => {
      rpm = 0;
      finishJob();
      return n;
    };

    n.highlight = (part, color) => {
      const off = color === false || color === null;
      if (part === undefined || part === null || part === false) {
        marks.forEach((m) => K.tween(m, { a: 0 }, 250));
        return n;
      }
      const key = partName(part);
      if (!key) {
        warn('unknown part', part);
        return n;
      }
      let m = marks.get(key);
      if (off) {
        if (m) K.tween(m, { a: 0 }, 250);
        return n;
      }
      if (!m) {
        m = { a: 0, color: 'yellow' };
        marks.set(key, m);
      }
      m.color = typeof color === 'string' && color ? color : 'yellow';
      K.tween(m, { a: 1 }, 300, 'out');
      return n;
    };

    n.label = (part, text) => {
      const key = partName(part);
      if (!key) {
        warn('unknown part', part);
        return n;
      }
      let tag = tags.get(key);
      if (text === null || text === false || text === '') {
        if (tag) K.tween(tag, { a: 0 }, 250);
        return n;
      }
      if (!tag) {
        tag = { a: 0, text: '' };
        tags.set(key, tag);
      }
      tag.text = text === undefined ? PARTS[key] : str(text);
      K.tween(tag, { a: 1 }, 400, 'out');
      return n;
    };

    n.pos = (part) => {
      const key = partName(part);
      if (!key) warn('unknown part', part);
      const p = key ? partPoint(key, theta) : [0, 0];
      return [n.x + p[0] * s * n.scale, n.y + p[1] * s * n.scale];
    };

    const baseRemove = n.remove;
    n.remove = (ms) => {
      rpm = 0;
      finishJob();
      return baseRemove.call(n, ms);
    };

    return n;
  };
})();