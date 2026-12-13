// The stage: owns every actor and prop, runs the frame loop, draws everything,
// and tells the main process which screen regions should catch the mouse.
//
// Scripts use a virtual 1000 x 600 coordinate space ("stage units") that is
// scaled and centred on the screen, so the same script works on any display.

import { Clock } from './clock.js';
import { sketchPath, drawPaths, wrap, INK } from './sketch.js';

export const STAGE_W = 1000;
export const STAGE_H = 600;
const CAM_MAX_Z = 1.6; // closest zoom: about 60% of the board fills the frame
// The camera's picture fills the board BELOW the title strip (titles stay fixed on
// top and nothing zoomed slides under them). With z=1 and the centre at CAM_HOME the
// mapping is exactly the plain one.
const VIEW_TOP = 70;
const VIEW_H = STAGE_H - VIEW_TOP;
const CAM_HOME = { cx: STAGE_W / 2, cy: VIEW_TOP + VIEW_H / 2, z: 1 };

export class Stage {
  constructor(canvas, { onHitRects } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.clock = new Clock();
    this.actors = new Map();
    this.props = new Map();
    this.bubbles = new Set();
    this.effects = [];
    this.backdrop = { alpha: 0, path: sketchPath([[-30, -30], [1030, -30], [1030, 630], [-30, 630], [-30, -27]], 99, { wobble: 1.6 }) };
    this.onHitRects = onHitRects;
    // Camera (§3.8f): during a lesson the drawing zooms and pans inside the fixed
    // whiteboard frame to show the action big. cx,cy = stage point at the board's
    // centre, z = zoom (1 = whole board). Outside lessons it is always identity, so
    // the stickman's home, dragging and the ask box use plain coordinates.
    this.cam = { ...CAM_HOME };
    this.camGoal = null;
    this.camOn = false;     // auto-follow on (the runner turns it on during a lesson)
    this.focus = new Map(); // id → expiry (ms): what the current steps are about
    this.wrap = wrap;
    this.last = performance.now();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.schedule();
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.canvas.width = this.W * dpr;
    this.canvas.height = this.H * dpr;
    this.dpr = dpr;
    // Docked bottom-right and at most ~58% of the screen wide, so the page
    // you're reading stays visible.
    // bs/bx/by = the board's own placement; s/ox/oy = the same with the camera
    // applied (what everything else uses to convert stage ↔ screen).
    this.bs = Math.min(1.0, (this.W * 0.58) / STAGE_W, (this.H * 0.62) / STAGE_H);
    this.baseBs = this.bs; // the default size (the user's size is a multiple of it)
    // Normally bottom right; circle it moves it to the left when the circled part is on the right,
    // or into the free space beside the circle (boardPlace: { x, y, s }, screen px).
    this.bx = this.boardLeft ? 50 : this.W - STAGE_W * this.bs - 50;
    this.by = this.H - STAGE_H * this.bs - 50;
    if (this.boardPlace) ({ x: this.bx, y: this.by, s: this.bs } = this.boardPlace);
    else if (this.userBoard && !this.boardLeft) this.applyUserBoard();
    this.applyCam();
  }

  // The user moved/resized the board (renderer/boardhandles.js; owner 2026-12-02: "the whiteboard
  // is too big, I want to set its size and move it anywhere"). Saved as fractions of the screen
  // (settings.board = { fx, fy, fs }: left/top edge of the paper, scale vs the default), so it
  // survives a screen change. The board keeps its shape: lessons are laid out on a 1000x600 grid.
  applyUserBoard() {
    const u = this.userBoard;
    const max = Math.min((this.W - 8) / 1060, (this.H - 8) / 660);
    const s = Math.max(0.2, Math.min(max, this.baseBs * u.fs));
    const x0 = Math.max(4, Math.min(this.W - 1060 * s - 4, u.fx * this.W));
    const y0 = Math.max(4, Math.min(this.H - 660 * s - 4, u.fy * this.H));
    this.bs = s;
    this.bx = x0 + 30 * s;
    this.by = y0 + 30 * s;
  }
  setUserBoard(u) {
    const ok = u && [u.fx, u.fy, u.fs].every(Number.isFinite);
    this.userBoard = ok ? { fx: u.fx, fy: u.fy, fs: u.fs } : null;
    this.resize();
  }
  // The paper's rectangle on the screen (px).
  boardRect() {
    const s = this.bs;
    return { x: this.bx - 30 * s, y: this.by - 30 * s, w: 1060 * s, h: 660 * s };
  }
  // Drag/resize: everything on the board goes with it (stage units), the stickman's rest spot
  // stays where it is on the screen. Returns the saved form.
  moveBoard(x0, y0, s) {
    const rest = this.restSpot && [this.restSpot[0] * this.s + this.ox, this.restSpot[1] * this.s + this.oy];
    this.userBoard = { fx: x0 / this.W, fy: y0 / this.H, fs: s / this.baseBs };
    // During a circle lesson the board had a place of its own: the user's wins from now on.
    this.boardPlace = null;
    this.boardLeft = false;
    this.resize();
    if (rest) this.restSpot = this.toStage(...rest);
    return this.userBoard;
  }

  // Put the board somewhere else (or back: null) without anything jumping on screen: actors, the
  // rest spot and free props (notes, code cards) are in stage units, so they are re-expressed.
  setBoardPlace(place) {
    const toScr = ([x, y]) => [x * this.s + this.ox, y * this.s + this.oy];
    const s0 = this.s;
    const keep = [...this.actors.values()].map((a) => [a, toScr([a.x, a.y])]);
    const free = [...this.props.values()].filter((p) => p.free && p.kind !== 'screenmark').map((p) => [p, toScr([p.x, p.y])]);
    const rest = this.restSpot && toScr(this.restSpot);
    this.boardPlace = place || null;
    this.resize();
    for (const [a, p] of keep) [a.x, a.y] = this.toStage(...p);
    for (const [p, q] of free) { [p.x, p.y] = this.toStage(...q); p.scale = (p.scale || 1) * s0 / this.s; }
    if (rest) this.restSpot = this.toStage(...rest);
  }

  // Move the board to the left (or back) without anything jumping on screen: actors and the
  // rest spot are in stage units, so they are re-expressed for the new placement.
  setBoardLeft(on) {
    on = !!on;
    if (on === !!this.boardLeft) return;
    const toScr = ([x, y]) => [x * this.s + this.ox, y * this.s + this.oy];
    const keep = [...this.actors.values()].map((a) => [a, toScr([a.x, a.y])]);
    const rest = this.restSpot && toScr(this.restSpot);
    this.boardLeft = on;
    this.resize();
    for (const [a, p] of keep) [a.x, a.y] = this.toStage(...p);
    if (rest) this.restSpot = this.toStage(...rest);
  }

  // --- camera -------------------------------------------------------------
  applyCam() {
    const { cx, cy, z } = this.cam;
    this.s = this.bs * z;
    this.ox = this.bx + this.bs * (STAGE_W / 2 - z * cx);
    this.oy = this.by + this.bs * (CAM_HOME.cy - z * cy);
  }

  camIdentity() {
    const { cx, cy, z } = this.cam;
    return Math.abs(z - 1) < 0.002 && Math.abs(cx - CAM_HOME.cx) < 0.5 && Math.abs(cy - CAM_HOME.cy) < 0.5;
  }

  // The steps being played are about these ids: frame them for a few seconds.
  focusOn(ids, ms = 3500) {
    const until = performance.now() + ms;
    for (const id of ids) if (id && typeof id === 'string' && this.get(id)) this.focus.set(id, until);
  }

  // Box the camera must show: the focused things, else everything on the board.
  wantedBox() {
    const now = performance.now();
    const boxes = [];
    const add = (th) => {
      if (!th || th.kind === 'title') return;
      boxes.push(th.bounds());
      if (th.bubble) boxes.push(th.bubble.bounds());
    };
    for (const [id, until] of this.focus) {
      const th = this.get(id);
      if (until < now || !th) { this.focus.delete(id); continue; }
      add(th.holder || th);
    }
    if (!boxes.length) {
      const props = [...this.props.values()].filter((p) => !p.holder && p.kind !== 'title');
      if (!props.length) return null; // empty board: show all of it
      for (const p of props) add(p);
      for (const a of this.actors.values()) add(a);
    }
    // Speech bubbles on screen must stay readable, whoever is talking.
    for (const b of this.bubbles) boxes.push(b.bounds());
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of boxes) {
      if (!b || !isFinite(b.x)) continue;
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
    }
    return isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }

  // Smallest view (never closer than CAM_MAX_Z) that shows box b with some air.
  fitCam(b) {
    if (!b) return { ...CAM_HOME };
    const pad = 55;
    const w = b.w + pad * 2, h = b.h + pad * 2;
    const z = Math.max(1, Math.min(CAM_MAX_Z, STAGE_W / w, VIEW_H / h));
    if (z === 1) return { ...CAM_HOME };
    const [hw, hh] = this.halfView(z);
    // Keep the view inside the board (never show past its edges).
    const cx = Math.max(hw - 30, Math.min(STAGE_W + 30 - hw, b.x + b.w / 2));
    const cy = Math.max(VIEW_TOP + hh - 30, Math.min(STAGE_H + 30 - hh, b.y + b.h / 2));
    return { cx, cy, z };
  }

  halfView(z) { return [STAGE_W / 2 / z, VIEW_H / 2 / z]; }

  // Fit box b, then widen the shot to take in anything it would cut in half: every
  // thing is either fully in the picture or fully out (no "com = ?" at the edge).
  fitShot(b) {
    let fit = this.fitCam(b);
    if (!b) return fit;
    // Lines (arrows, rulers, marks, doodles) may run off the edge; solid things may not.
    const LINES = new Set(['title', 'arrow', 'measure', 'mark', 'doodle']);
    const things = [...this.props.values()].filter((p) => !p.holder && !LINES.has(p.kind) && p.alpha !== 0).concat([...this.actors.values()]);
    for (let i = 0; i < 4; i++) {
      const [hw, hh] = this.halfView(fit.z);
      const v = { x0: fit.cx - hw, y0: fit.cy - hh, x1: fit.cx + hw, y1: fit.cy + hh };
      let grew = false;
      for (const t of things) {
        const tb = t.bounds();
        if (!tb || !isFinite(tb.x)) continue;
        const overlaps = tb.x < v.x1 && tb.x + tb.w > v.x0 && tb.y < v.y1 && tb.y + tb.h > v.y0;
        const inside = tb.x >= v.x0 && tb.x + tb.w <= v.x1 && tb.y >= v.y0 && tb.y + tb.h <= v.y1;
        if (overlaps && !inside) {
          const x0 = Math.min(b.x, tb.x), y0 = Math.min(b.y, tb.y);
          b = { x: x0, y: y0, w: Math.max(b.x + b.w, tb.x + tb.w) - x0, h: Math.max(b.y + b.h, tb.y + tb.h) - y0 };
          grew = true;
        }
      }
      if (!grew) break;
      fit = this.fitCam(b);
    }
    return fit;
  }

  updateCamera(dt) {
    if (!this.camOn) return;
    const b = this.wantedBox();
    const fit = this.fitShot(b);
    const g = this.camGoal;
    // Calm camera: keep the current shot unless something needed is out of it,
    // or it is zoomed out much further than needed.
    let keep = !!g && !!b;
    if (keep) {
      const [hw, hh] = this.halfView(g.z), m = 12;
      const inside = b.x >= g.cx - hw + m && b.x + b.w <= g.cx + hw - m && b.y >= g.cy - hh + m && b.y + b.h <= g.cy + hh - m;
      keep = inside && fit.z < g.z * 1.25;
    }
    if (!keep) this.camGoal = fit;
    const goal = this.camGoal;
    const k = 1 - Math.exp(-dt * 2.6); // eases in ~1 s
    const c = this.cam;
    c.z = Math.exp(Math.log(c.z) + (Math.log(goal.z) - Math.log(c.z)) * k);
    c.cx += (goal.cx - c.cx) * k;
    c.cy += (goal.cy - c.cy) * k;
    this.applyCam();
  }

  camMoving() {
    const g = this.camGoal;
    if (!this.camOn || !g) return false;
    const c = this.cam;
    return Math.abs(g.z - c.z) > 0.003 || Math.abs(g.cx - c.cx) > 0.5 || Math.abs(g.cy - c.cy) > 0.5;
  }

  // Ease back to the whole board (end of a lesson), then stay there.
  async camHome(ms = 450) {
    this.camOn = false;
    this.camGoal = null;
    this.focus.clear();
    const c0 = { ...this.cam };
    await this.clock.tween(ms, (k) => {
      this.cam.z = c0.z + (1 - c0.z) * k;
      this.cam.cx = c0.cx + (CAM_HOME.cx - c0.cx) * k;
      this.cam.cy = c0.cy + (CAM_HOME.cy - c0.cy) * k;
      this.applyCam();
    });
    this.cam = { ...CAM_HOME };
    this.applyCam();
  }

  toStage(sx, sy) { return [(sx - this.ox) / this.s, (sy - this.oy) / this.s]; }
  toScreenRect(b, pad = 8) {
    return { x: b.x * this.s + this.ox - pad, y: b.y * this.s + this.oy - pad, width: b.w * this.s + pad * 2, height: b.h * this.s + pad * 2 };
  }
  // Bottom-right corner of the screen, where the stickman hangs out when idle.
  homePoint() { return this.toStage(this.W - 70, this.H - 16); }
  // Where it goes back to after a lesson or an idle act: the spot the user dropped or threw it
  // to (owner: "it should remain at the position where I send it"), else the corner. The
  // floor (throws) is still the bottom of the screen: homePoint().
  restPoint() { return this.restSpot || this.homePoint(); }

  // --- registry -----------------------------------------------------------
  addActor(a) { this.actors.set(a.id, a); return a; }
  addProp(p) {
    const old = this.props.get(p.id);
    if (old) this.props.delete(p.id);
    this.props.set(p.id, p);
    return p;
  }
  get(id) { return this.actors.get(id) || this.props.get(id) || null; }

  // --- frame loop -----------------------------------------------------------
  shake(ms = 250, amp = 4) {
    this.shakeT = ms / 1000;
    this.shakeDur = ms / 1000;
    this.shakeAmp = amp;
  }

  // Something is animating (lesson, tween, walking, bubble, poof, dragging)?
  busy() {
    if (this.camMoving()) return true;
    // lowFps effects (a sleeping "Zzz") are slow enough for the idle frame rate.
    if (this.clock.tweens.size || this.effects.some((e) => !e.lowFps) || this.bubbles.size || this.backdrop.alpha > 0 || this.dim > 0.005) return true;
    for (const p of this.props.values()) if (p.alive) return true;
    // Standing or hovering at home is "idle" (a hovering bob at ~20 fps looks fine).
    // calm: a slow idle pose (sitting, reading, dozing) also looks fine at ~20 fps.
    for (const a of this.actors.values()) if (a.act || a.actGround > 0 || a.moving || a.squash || a.talking || (a.pose !== 'stand' && a.pose !== 'float' && !a.calm) || Math.abs(a.facingVis - a.facing) > 0.01) return true;
    return false;
  }

  // Next frame: normally requestAnimationFrame. When the desktop stops sending frame
  // ticks (overlay on another workspace, a full-screen app on top: measured 1 fps on
  // GNOME/XWayland), a backup timer keeps the clock running in real time, so a lesson
  // doesn't crawl in slow motion. Whichever fires first wins.
  schedule() {
    let done = false;
    const go = (t) => { if (done) return; done = true; clearTimeout(timer); this.frame(t ?? performance.now()); };
    requestAnimationFrame(go);
    const timer = setTimeout(() => go(performance.now()), 40);
  }

  frame(now) {
    // Outside lessons the idle moves are fine at 30 fps: half the CPU of 60.
    const cap = this.capFps?.();
    if (cap && now - this.last < 1000 / cap - 1) { this.schedule(); return; }
    // Idle (just breathing): ~20 fps is plenty and saves CPU/battery.
    if (!this.busy() && !this.forceBusy && now - this.last < 50) {
      this.schedule();
      return;
    }
    const dtMs = Math.min(60, now - this.last);
    this.last = now;
    this.clock.update(dtMs);
    const dt = this.clock.paused ? 0 : (dtMs / 1000) * this.clock.speed;

    for (const a of this.actors.values()) a.update(dt);
    // Carried items follow the hands; hands grip the item.
    for (const a of this.actors.values()) {
      const it = a.held;
      if (!it) continue;
      if (it.kind === 'icon') {
        // One-hand grip. Tools/weapons point along the forearm; other objects stay upright.
        a.reach.b = null;
        const sk = a.skeleton();
        const { hand } = sk.armA;
        // Along the whole arm (shoulder → hand): steadier than the forearm alone.
        const ang = Math.atan2(hand[1] - sk.shoulder[1], hand[0] - sk.shoulder[0]);
        if (it.aims) {
          const r = it.w * it.scale * 0.3;
          it.x = hand[0] + Math.cos(ang) * r;
          it.y = hand[1] + Math.sin(ang) * r;
          it.rot = ang;
          it.flipY = Math.cos(ang) < 0;
        } else {
          it.x = hand[0] + a.facing * it.w * it.scale * 0.3;
          it.y = hand[1] - it.h * it.scale * 0.15;
          // Carried things sway a little with each step.
          it.rot = a.moving ? Math.sin(a.phase * 2) * 0.07 : 0;
          it.flipX = it.pic ? false : a.facing < 0; // pictures keep their own look (text on a newspaper…)
        }
        continue;
      }
      const w = it.w * it.scale;
      const [hx0, hy0] = a.holdPoint(w);
      // Cards bob with the steps while carried.
      const hx = hx0, hy = hy0 + (a.moving ? Math.sin(a.phase * 2) * 2.2 : 0);
      it.x = hx; it.y = hy; it.rot = 0;
      const near = hx - a.facing * (w / 2);
      a.reach.a = { pt: [near + a.facing * Math.min(w * 0.55, 24), hy], w: 1 };
      a.reach.b = { pt: [near + a.facing * 3, hy + 2], w: 1 };
    }
    // Living things in the air flap and bob gently.
    for (const p of this.props.values()) {
      if (!p.alive || p.holder) continue;
      p.lifeT = (p.lifeT || Math.random() * 6) + dt;
      p.flap = 0.01 + p.lifeT * 7;
      p.bob = Math.sin(p.lifeT * 2.2) * 5;
    }
    for (const e of this.effects) e.update(dt);
    this.effects = this.effects.filter((e) => !e.done);
    this.onFrame?.(); // the runner's per-frame checks (bubbles that moved with their speaker)
    this.updateCamera(dt);

    this.draw();
    this.reportHitRects();
    this.schedule();
  }

  draw() {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    let sx = 0, sy = 0;
    if (this.shakeT > 0) {
      this.shakeT -= 1 / 60;
      const k = Math.max(0, this.shakeT / (this.shakeDur || 1)) * (this.shakeAmp || 4);
      sx = (Math.random() * 2 - 1) * k;
      sy = (Math.random() * 2 - 1) * k;
    }
    // The board frame and scene titles stay put; everything else goes through the camera.
    const board = () => { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(this.bx + sx, this.by + sy); ctx.scale(this.bs, this.bs); };
    const camera = () => { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(this.ox + sx, this.oy + sy); ctx.scale(this.s, this.s); };

    // Circle it: the screen dims while the stickman explains on it; the circled part and the
    // marks stay bright (holes in the dim).
    if (this.dim > 0.005) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      ctx.fillStyle = `rgba(16, 18, 24, ${0.45 * this.dim})`;
      ctx.fillRect(0, 0, this.W, this.H);
      // Holes are cut out (not even-odd), so a mark inside the circle stays bright too.
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      for (const p of this.props.values()) {
        if (p.kind !== 'screenmark' || p.hidden || !p.rect || p.alpha <= 0.05) continue;
        if (p.pts?.length > 1) {
          // A flow (screen.js ScreenFlow): a bright band along its path, not its whole box.
          ctx.save();
          ctx.strokeStyle = '#000'; ctx.lineWidth = 30; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.beginPath(); p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
          ctx.restore();
          continue;
        }
        if (p.style === 'glide') {
          // Glide to ask: the glided part is lit with soft edges, so no box outline shows
          // (owner, 2026-12-07). The part itself fully lit, then rings that each lift 15 % of what
          // dim is left, so the light fades out over ~36 px instead of ending at an edge.
          const r = p.rect, RINGS = 12, STEP = 3;
          ctx.save();
          ctx.beginPath(); ctx.roundRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4, 12); ctx.fill();
          ctx.globalAlpha = 0.15;
          for (let i = 1; i <= RINGS; i++) {
            const m = 2 + i * STEP;
            ctx.beginPath(); ctx.roundRect(r.x - m, r.y - m, r.w + 2 * m, r.h + 2 * m, 12 + m); ctx.fill();
          }
          ctx.restore();
          continue;
        }
        ctx.beginPath();
        if (p.loop?.length > 2) { p.loop.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
        else { const r = p.rect, m = 8; ctx.rect(r.x - m, r.y - m, r.w + 2 * m, r.h + 2 * m); }
        ctx.fill();
      }
      this.cutPicWindows(ctx);
      ctx.restore();
    }
    board();
    if (this.backdrop.alpha > 0) {
      ctx.save();
      ctx.globalAlpha = this.backdrop.alpha;
      ctx.fillStyle = this.boardOpaque ? 'rgb(255, 252, 244)' : 'rgba(255, 252, 244, 0.93)';
      ctx.beginPath();
      ctx.roundRect(-30, -30, 1060, 660, 18);
      // Screen mode: where a mark on the real screen lies under the board, the paper gets a
      // see-through window, so the thing being explained stays visible.
      ctx.fill();
      const holes = this.boardHoles();
      if (holes.length) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#000';
        for (const h of holes) ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      this.cutPicWindows(ctx);
      ctx.restore();
      ctx.globalAlpha *= 0.55;
      drawPaths(ctx, [this.backdrop.path], 1, { color: INK, width: 1.6, halo: false });
      ctx.restore();
    }
    // Zoomed in: nothing may spill out of the frame (actors and bubbles included).
    const zoomed = this.backdrop.alpha > 0 && !this.camIdentity();
    if (zoomed) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-30, VIEW_TOP - 8, 1060, STAGE_H + 30 - VIEW_TOP + 8, 14);
      ctx.clip();
    }
    camera();

    // free: drawn on the real screen outside the board (screen marks, lines reaching them).
    const loose = [...this.props.values()].filter((p) => !p.holder && !p.free);
    const free = [...this.props.values()].filter((p) => !p.holder && p.free && p.kind !== 'card3d');
    // A floating 3D model off the board (D-021) goes under me and my bubbles: zoomed in, it can
    // reach them, and a speech bubble must stay readable.
    const free3d = [...this.props.values()].filter((p) => !p.holder && p.free && p.kind === 'card3d');
    // A 3D model's part names and their leader lines go round the stickmen and the speech
    // bubbles (card3d.js drawLabels): a zoomed model's "fan" line ran through me and its name
    // hid under my bubble. Stage units, like the cards.
    const cards = [...this.props.values()].filter((p) => p.kind === 'card3d' && p.labels);
    if (cards.length) {
      const keep = [];
      for (const a of this.actors.values()) if (a.alpha > 0.05 && a.scale > 0.05) keep.push(a.bounds());
      for (const b of this.bubbles) if (b.alpha > 0.05) keep.push(b.bounds());
      for (const c of cards) c.keepClear = keep;
    }
    // Safety net: props never draw outside the whiteboard, whatever the script says.
    ctx.save();
    if (this.backdrop.alpha > 0) {
      ctx.beginPath();
      ctx.roundRect(-30, -30, 1060, 660, 18);
      ctx.clip();
    }
    for (const p of loose) if (p.kind === 'mark' && p.style === 'highlight') p.draw(ctx);
    for (const p of loose) if (!(p.kind === 'mark' && p.style === 'highlight') && p.kind !== 'title') p.draw(ctx);
    ctx.restore();
    for (const p of free3d) p.draw(ctx);
    for (const a of this.actors.values()) a.draw(ctx);
    for (const a of this.actors.values()) if (a.held) a.held.draw(ctx);
    for (const e of this.effects) e.draw(ctx);
    for (const b of this.bubbles) b.draw(ctx);
    if (zoomed) ctx.restore();
    if (free.length) { camera(); for (const p of free) p.draw(ctx); }
    // Scene titles: fixed on the board, outside the camera and its clip.
    board();
    for (const p of loose) if (p.kind === 'title') p.draw(ctx);
  }

  // Everything visible must be inside the hit region (on Linux the window is
  // clipped to it), and only those regions block clicks to apps underneath.
  allBounds() {
    const list = [];
    if (this.backdrop.alpha > 0.01) list.push({ x: -40, y: -40, w: 1080, h: 680 });
    for (const a of this.actors.values()) list.push(a.bounds());
    for (const b of this.bubbles) list.push(b.bounds());
    // A floating 3D model (D-021) gives what it drew: its empty layout box must not catch clicks.
    for (const p of this.props.values()) if (!p.free) list.push(p.drawnBounds ? p.drawnBounds() : p.bounds());
    for (const e of this.effects) list.push(e.bounds());
    return list;
  }

  // Marks on the real screen that lie under the board, in board units (padded).
  // Pictures are HTML under the canvas when picsUnder is set (desktop, I-76): cut a window in
  // whatever is painted so far (the dim, the board paper) so the picture shows through, and
  // everything drawn after it (props, me, bubbles) lies on top of it. Expects
  // destination-out; draws in screen pixels.
  cutPicWindows(ctx) {
    if (!this.picsUnder) return;
    const { dpr } = this;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000';
    for (const p of this.props.values()) {
      if (p.kind !== 'picture' || p.alpha <= 0.02) continue;
      const k = this.s * (p.scale ?? 1);
      ctx.globalAlpha = Math.min(1, p.alpha);
      ctx.beginPath();
      ctx.roundRect(p.x * this.s + this.ox, p.y * this.s + this.oy, p.w * k, p.h * k, 14 * k);
      ctx.fill();
    }
    // The kit card (D-032, renderer/engine/kitcard.js) lies over the whole paper.
    const kw = this.kitWindow;
    if (kw) { ctx.globalAlpha = Math.min(1, kw.alpha); ctx.beginPath(); ctx.roundRect(kw.x, kw.y, kw.w, kw.h, 12); ctx.fill(); }
    ctx.restore();
  }

  boardHoles() {
    const out = [];
    if (this.boardOpaque) return out; // the board covers a big circle: a clean sheet, no windows
    for (const p of this.props.values()) {
      if (p.kind !== 'screenmark' || p.hidden || p.alpha <= 0.05 || !p.rect) continue;
      const pad = 12;
      const x0 = Math.max(-30, (p.rect.x - pad - this.bx) / this.bs), y0 = Math.max(-30, (p.rect.y - pad - this.by) / this.bs);
      const x1 = Math.min(1030, (p.rect.x + p.rect.w + pad - this.bx) / this.bs), y1 = Math.min(630, (p.rect.y + p.rect.h + pad - this.by) / this.bs);
      if (x1 - x0 > 4 && y1 - y0 > 4) out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  }

  // Screen rects of free props (marks on the real screen): only their outlines catch clicks.
  freeScreenRects() {
    const out = [];
    for (const p of this.props.values()) {
      if (!p.free || p.alpha <= 0.02) continue;
      if (p.screenRects) out.push(...p.screenRects());
      else if (p.kind === 'arrow' && p.pts) {
        // A long line: small boxes along it, not its whole bounding box.
        for (let i = 0; i < p.pts.length; i += 2) { const [x, y] = p.pts[i]; out.push(this.toScreenRect({ x: x - 10, y: y - 10, w: 20, h: 20 }, 2)); }
      } else out.push(this.toScreenRect(p.drawnBounds ? p.drawnBounds() : p.bounds(), 6));
    }
    return out;
  }

  reportHitRects() {
    if (!this.onHitRects) return;
    this._hitFrame = (this._hitFrame || 0) + 1;
    if (this._hitFrame % 2) return; // at most ~30 updates per second
    let rects;
    if (this.backdrop.alpha > 0.01) {
      // The board (in its own, un-zoomed placement) covers the lesson. When zoomed in,
      // nothing is drawn outside it, so it is the only region needed.
      const s = this.bs, pad = 10;
      const o = { x: -40 * s + this.bx - pad, y: -40 * s + this.by - pad, width: 1080 * s + pad * 2, height: 680 * s + pad * 2 };
      rects = this.camIdentity() ? [o, ...this.allBounds().slice(1).map((b) => this.toScreenRect(b, 10))] : [o];
    } else {
      rects = this.allBounds().map((b) => this.toScreenRect(b, 10));
    }
    // Rects fully inside the first one (the lesson backdrop) add nothing.
    if (this.backdrop.alpha > 0.01 && rects.length > 1) {
      const o = rects[0];
      rects = [o, ...rects.slice(1).filter((r) => !(r.x >= o.x && r.y >= o.y && r.x + r.width <= o.x + o.width && r.y + r.height <= o.y + o.height))];
    }
    rects.push(...this.freeScreenRects());
    // The kit card (an iframe): with no whiteboard behind it (the drawing patch, answer-card.md)
    // nothing else covers its area, and Linux draws only inside these rects (X11 shape), so it
    // must be listed itself or the drawing is invisible on the real desktop (tests have no shape).
    const kw = this.kitWindow;
    if (kw && kw.alpha > 0.02 && kw.w > 0 && kw.h > 0) rects.push({ x: kw.x - 6, y: kw.y - 6, width: kw.w + 12, height: kw.h + 12 });
    // Screen-space extras (e.g. the chat, which is HTML, not canvas).
    const extra = this.extraScreenRects ? this.extraScreenRects() : [];
    rects.push(...extra);
    // Round to 4px so tiny breathing motion doesn't trigger updates.
    const snap = (list) => list.map((r) => ({ x: Math.floor(r.x / 4) * 4, y: Math.floor(r.y / 4) * 4, width: Math.ceil(r.width / 4 + 1) * 4, height: Math.ceil(r.height / 4 + 1) * 4 }));
    rects = snap(rects);
    // Guiding (I-257): he is drawn, but only the HTML things take clicks.
    const through = !!this.clickThrough?.();
    const hit = through ? snap(extra) : rects;
    // Dimmed screen: Linux draws only inside the window's shape, so the shape is the whole
    // screen, but clicks must still reach the apps under it (owner 2026-12-07: "I can't do my
    // task" during a lesson; it used to take every click, I-136). So the main process gets the
    // interactive rects too (`hit`) and lets clicks through everywhere else (main.js).
    const dimmed = this.dim > 0.005;
    const out = dimmed ? { shape: [{ x: 0, y: 0, width: this.W, height: this.H }], hit } : through ? { shape: rects, hit } : rects;
    const key = (dimmed ? 'd|' : '') + (through ? 't|' : '') + rects.map((r) => `${r.x},${r.y},${r.width},${r.height}`).join(';');
    if (key === this._lastHitKey) return;
    this._lastHitKey = key;
    this.onHitRects(out);
  }

  // Is this screen point over the given actor?
  hitActor(actor, sx, sy) {
    if (!actor) return false;
    const [x, y] = this.toStage(sx, sy);
    const b = actor.bounds();
    const pad = 14;
    return x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
  }
}
