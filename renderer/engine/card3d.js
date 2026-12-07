// A 3D card (D-017): one general prop for anything shown in 3D: a jet engine, Earth's layers, a
// molecule. The card is an ordinary board prop drawn on the 2D stage; only the model inside it is
// rendered by three.js, into one shared off-screen WebGL canvas copied onto the card each frame. So
// the dim, the camera, layout, bubbles and the stickman's pointing work as for any prop. three.js
// loads only when a lesson first makes a 3D card. Until then, or without WebGL, the card draws a
// flat version (each part's outline, far to near).
//
// What is in the model comes from kit3d.js (parts and layouts, as data), from a shape helper
// (molecule-shape.js turns atoms and bonds into balls and sticks), or from the AI itself (D-019:
// `model3d id make="..."`: brain/model3d.js asks for three.js code per part, the sandbox runs it
// and sends back triangles; addMadePart). This file only shows and moves parts; it knows nothing
// about any topic, and never runs model code.
//
// What a lesson can do with a card (runner do_model3d / do_part3d / do_molecule -> setOptions):
//   view=front|side|top|tilt|back   turn to a view          spin=on|off   the whole model turns slowly
//   spin=fan,turbine                those parts spin         glow=burner|O|off   parts glow
//   cut=on|off                      cutaway: casings and shells lose the half facing the learner
//   explode=on|off                  parts slide apart along the layout
//   flow=on|fan,burner,nozzle|off   particles stream through (colors=blue,orange: start to end)
//   labels=on|off                   part names with leader lines      angle=H1,O1,H2|off   a 3D angle
// A drag on the card turns it (renderer/app.js); point … at=jet.fan points at a part.
//
// The model floats (D-021): no paper, frame or backdrop is drawn behind it, on the board or on
// the desktop; a soft shadow round its outline and on the "floor" under it keeps it readable on
// any background. bounds() is the fixed layout box (placement, other things keep clear of it);
// drawnBounds() is what was actually drawn last frame (the model, its labels and texts), which is
// the click region on Linux, so a wheel or click beside the model still reaches the apps below.
//
// The learner's zoom (scroll on the model; zoomAt) belongs to the learner, not the lesson: no
// lesson action touches it (show, cut, explode, view, a title, the card moving aside), and the
// lesson's own framing (fitK) is measured as if unzoomed, then the zoom multiplies on top.
// Zooming in first grows the model's view on screen (up to most of the screen) round the cursor,
// then moves the camera closer; zooming back to 1 puts everything back where it was.

import { INK, drawText, hashSeed, measure } from './sketch.js';
import { drawChip, drawLeader, chipSize } from './chip.js';
import { placeSides } from './label-sides.js';
import { layoutModel, modelRadius, partSamples, flowPath, pointsPath, alongPath, makePart, colorHex, basis, norm } from './kit3d.js';

// ---- three.js, loaded on first use -------------------------------------------------------
let THREE = null;
let loading = null;
let gl = null;
let glFailed = false;
function loadThree() {
  loading ||= import('../../node_modules/three/build/three.module.js')
    .then((m) => { THREE = m; })
    .catch((e) => { glFailed = true; console.warn('3D card: three.js did not load; drawing flat', e); });
  return loading;
}
function sharedRenderer() {
  if (gl || glFailed || !THREE) return gl;
  try {
    gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    gl.setClearColor(0x000000, 0);
    gl.localClippingEnabled = true; // cutaways clip only the casing's materials
    // Soft shadows, cast only by AI-built models' lights (kit cards and molecules cast none).
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
  } catch (e) {
    glFailed = true;
    console.warn('3D card: no WebGL; drawing flat', e);
  }
  return gl;
}

// A photo-studio light for AI-built models, made once: a dim room with three bright soft boxes
// (top, key on the left, a cool rim behind on the right) and a low fill, pre-filtered into an
// environment map, so metal reflects and every surface gets soft gradients. Built here rather
// than with three's RoomEnvironment, which imports the bare 'three' name this no-bundler page
// cannot resolve.
let studio = null;
function studioLight() {
  if (studio || !gl) return studio;
  const T = THREE, room = new T.Scene(), trash = [];
  const add = (geo, color, k, at, side = T.DoubleSide) => {
    const mat = new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), side });
    const m = new T.Mesh(geo, mat);
    m.position.set(...at); m.lookAt(0, 0, 0);
    room.add(m); trash.push(geo, mat);
  };
  add(new T.BoxGeometry(12, 12, 12), 0x5c5f66, 1, [0, 0, 0], T.BackSide); // walls
  add(new T.PlaneGeometry(6, 3), 0xffffff, 2.2, [0, 5.8, 0.5]);            // top soft box
  add(new T.PlaneGeometry(2.5, 4), 0xfff4e6, 4.5, [-5.8, 1.5, 2.5]);      // key, warm, left
  add(new T.PlaneGeometry(2, 4.5), 0xd6e4ff, 3.5, [5.8, 1, -3]);          // rim, cool, right-back
  add(new T.PlaneGeometry(5, 1.4), 0xffffff, 1.1, [0, -1.5, 5.8]);        // low fill from the front
  add(new T.PlaneGeometry(12, 12), 0x2e3034, 1, [0, -5.9, 0]);            // dark floor
  const pm = new T.PMREMGenerator(gl);
  studio = pm.fromScene(room, 0.035).texture;
  pm.dispose();
  for (const x of trash) x.dispose();
  return studio;
}

const VIEWS = { front: [0, 0], side: [Math.PI / 2, 0], top: [0, Math.PI / 2], tilt: [0.55, 0.38], back: [Math.PI, 0], angle: [-0.6, 0.35], above: [0, 0.9] };
// A made model is built nose to +x, seen from +z (brain/model3d.js): its side is the profile and
// its front is nose-on.
const MADE_VIEWS = { ...VIEWS, front: [-Math.PI / 2, 0], side: [0, 0], back: [Math.PI / 2, 0], tilt: [-0.45, 0.4] };
const FOV = 28;
const HALF = ((FOV / 2) * Math.PI) / 180;
const TAG_H = 20;   // "3D · drag to turn" strip at the top of the card
// Made models often come back all white and grey (an airliner, a machine): on a light page such
// a model reads as nothing, and nothing tells its parts apart (visual test, 2026-12-06). But a
// pastel for every part made the airliner a pink toy (re-test, 2026-12-07). So: the big structural
// parts (skins, and parts at least 45 % of the model's size: a body, wings) stay a natural light
// silver with clear shading and ink edges, and their chips are a neutral dark slate; the smaller
// grey working parts, the ones a lesson explains, get a distinct saturated colour picked by name
// (never one another part already shows). Parts with a real colour, see-through parts (glass),
// glowing parts, metal (metalness >= 0.5) and dark greys (tyres, hubs) keep the model's choice.
const PART_PALETTE = [0x339af0, 0xf76707, 0x37b24d, 0xe03131, 0x7048e8, 0xf59f00, 0x0ca678, 0xd6336c, 0x1098ad, 0x74b816];
const SILVER = 0xdde2e8, NEUTRAL_CHIP = '#495057';
let BLACK = null; // a THREE.Color(0), made once three.js has loaded
function hexSL(hex) {
  const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  const s = mx === mn ? 0 : l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn);
  return { s, l };
}
const scaleHex = (hex, k) => [16, 8, 0].reduce((v, sh) => v | (Math.round(Math.min(255, ((hex >> sh) & 255) * k)) << sh), 0);
export const greyish = (m) => {
  if (m.col || m.opacity < 1 || m.emissive || (m.metal ?? 0) >= 0.5) return false;
  const { s, l } = hexSL(m.color ?? 0xcfd4da);
  return s < 0.18 && l > 0.6;
};
// Part names: chips in the part's own colour (card px).
const LABEL3D = 14, CHIP_H = LABEL3D + 12, ROW = CHIP_H + 5;
const MAG_MIN = 0.5, MAG_MAX = 6; // the learner's zoom: half size to six times
const isOff = (v) => /^(off|no|none|false|0|stop)$/i.test(String(v).trim());
const isOn = (v) => /^(on|yes|true|1|all|start)$/i.test(String(v).trim());
const listOf = (v) => (Array.isArray(v) ? v.map(String) : String(v ?? '').split(/[\s,;]+|->|→/)).map((s) => s.trim()).filter(Boolean);
const easeOutBack = (t) => { const c = 1.5; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const shadeRgb = (hex, k) => {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return `rgb(${c.map((x) => Math.round(k > 0 ? x + (255 - x) * k : x * (1 + k))).join(',')})`;
};
const lightHex = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150; };
const lerpHex = (a, b, t) => {
  const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((A >> s) & 255) + ((((B >> s) & 255) - ((A >> s) & 255)) * t));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

export class Card3D {
  constructor({ id, model, kind3d = 'kit', label = '', key = null, size = 1 }) {
    this.kind = 'card3d';
    this.kind3d = kind3d;
    this.id = id;
    this.userAt = null;           // where the learner dragged it (stage units), or null (see get x)
    this.grip = null;             // card-local rect of the name pill and its grip: drag there to move
    this.moving = false;          // the learner is dragging it by its name
    this.x = 0; this.y = 0;
    this.alpha = 1; this.scale = 1; this.rot = 0; this.progress = 1;
    this.holder = null;
    this.seed = hashSeed(id);
    this.model = { layout: model.layout || 'axis', parts: model.parts || [] };
    this.label = label;
    this.key = key;
    const mol = kind3d === 'molecule';
    // A model the AI built (D-019): bigger (it is the lesson's centrepiece and the learner looks
    // inside it), parts hidden until shown, its own flow routes (paths).
    const made = kind3d === 'made';
    this.made = made;
    this.paths = new Map();       // made: flow route name -> raw model-space points
    this.off = [0, 0, 0];         // made: the model's middle in the AI's own coordinates
    this.status = made ? 'building the 3D model…' : '';
    // The learner's zoom (scroll on the model). mag: how much bigger than the lesson framed it
    // (1 = as framed); magTo: where the wheel asked it to go (eased). viewOff: how far the grown
    // view's centre moved (card-local px) so the point under the cursor stays put; pan: the
    // camera's shift (model units) once the view cannot grow further.
    this.mag = 1; this.magTo = 1;
    this.anchor = null;           // card-local point the zoom keeps still (the cursor), or null
    this.viewOff = [0, 0];
    this.pan = [0, 0];
    this.screen = null;           // () => the screen in stage units (app.js, with the first wheel)
    this.neutral = false;         // true while measuring the lesson's own framing (fitStep)
    this.visual = null;           // card-local rect of what was drawn last frame
    this.pinned = false;          // left up after its lesson (screen.js), with a close button
    this.order = [];              // made: the parts in the order the lesson will show them
    this.failed = new Set();      // made: parts whose code did not build
    this.done = !made;            // made: the AI's answer is over
    this.waiters = [];
    const balls = this.model.parts.filter((p) => p.kind === 'ball').length;
    this.big = mol && balls > 12;
    this.cw = Math.round((mol ? (this.big ? 320 : 250) : made ? 600 : 440) * size);
    this.ch = Math.round((mol ? (this.big ? 285 : 228) : made ? 400 : 300) * size);
    this.maxLabel = 30; // part names are shown whole (an 18-letter cut lost "compressor, burner, turbine")
    this.footH = key ? 46 : 30;
    this.vw0 = this.cw - 8;                        // the 3D view inside the layout box, unzoomed
    this.vh0 = this.ch - TAG_H - this.footH;
    this.vy0 = -this.ch / 2 + TAG_H + this.vh0 / 2; // its centre, card-local
    [this.yaw, this.pitch] = mol ? [0.35, 0.22] : VIEWS.angle;
    this.to = null;                               // [yaw, pitch] it is turning to
    this.spin = mol;                              // the whole model turns slowly
    this.labels = !mol;                           // part names with leader lines
    this.letters = mol;                           // element letters on balls
    this.glow = new Set();                        // parts
    this.spinning = new Set();                    // parts that spin about their own axis
    this.angle = null;                            // [part, part, part]
    this.cut = false;
    this.explodeK = 0; this.explodeTo = 0;
    this.flow = null;                             // { path, colors, dots: [{d, ox, oz}] }
    this.dragging = false;
    this.last = 0;
    const now = performance.now();
    this.model.parts.forEach((p, i) => { p.bornAt = now + (p.kind === 'stick' ? balls * 60 : i * 60); });
    this.relayout();
    this.R = this.Rto;
    this.three = null;
    loadThree().then(() => this.build());
  }
  // Its position. Once the learner has dragged it by its name (owner 2026-12-07: "I can't move my
  // model anywhere on the screen", I-137) it stays there for the rest of the lesson: the lesson's
  // own placing (a move, room made for a picture, the end of the lesson) still sets _x/_y, but
  // the learner's spot wins. Everything drawn with it (names, leaders, rings, its click region)
  // is card-local, so it all follows.
  get x() { return this.userAt ? this.userAt[0] : this._x; }
  set x(v) { this._x = v; }
  get y() { return this.userAt ? this.userAt[1] : this._y; }
  set y(v) { this._y = v; }
  moveTo(x, y) { this.userAt = [x, y]; this.labelsMoving = performance.now(); }
  // Is a stage point on the name pill or its grip (the move handle)?
  gripAt(x, y) {
    const g = this.grip;
    if (!g || this.alpha < 0.3) return false;
    const k = this.scale || 1, lx = (x - this.x) / k, ly = (y - this.y) / k;
    return lx >= g.x0 - 3 && lx <= g.x1 + 3 && ly >= g.y0 - 3 && ly <= g.y1 + 3;
  }
  get w() { return this.cw; }
  get h() { return this.ch; }
  get alive() {
    if (this.alpha <= 0.02) return false;
    const now = performance.now();
    return this.spin || this.dragging || this.moving || performance.now() - (this.labelsMoving || 0) < 600 || !!this.to || this.mag !== this.magTo || this.glow.size > 0 || (this.made && !!this.status) || this.spinning.size > 0 || !!this.flow || this.progress < 1
      || Math.abs(this.explodeK - this.explodeTo) > 0.002 || Math.abs(this.R - this.Rto) > 0.002 || this.model.parts.some((p) => p.bornAt !== Infinity && now - p.bornAt < 1500);
  }
  // The runner sets `alive` on props it brings back or flies (runner revive/send); a card's
  // liveliness comes from its own state, so the assignment is ignored rather than throwing.
  set alive(_v) {}
  bounds() { return { x: this.x - (this.w * this.scale) / 2, y: this.y - (this.h * this.scale) / 2, w: this.w * this.scale, h: this.h * this.scale }; }
  // What was drawn last frame (stage units): the click region and the overlap checker's box. With
  // no paper behind the model, the empty corners of the layout box are not part of it.
  drawnBounds() {
    const v = this.visual;
    if (!v) return this.bounds();
    return { x: this.x + v.x0 * this.scale, y: this.y + v.y0 * this.scale, w: (v.x1 - v.x0) * this.scale, h: (v.y1 - v.y0) * this.scale };
  }
  // The 3D view (card-local): the layout box's view, grown and moved by the learner's zoom.
  get grow() { return this.neutral ? 1 : Math.max(1, Math.min(this.mag, this.growMax())); }
  get vw() { return this.vw0 * this.grow; }
  get vh() { return this.vh0 * this.grow; }
  get vx() { return this.neutral ? 0 : this.viewOff[0]; }
  get vy() { return this.vy0 + (this.neutral ? 0 : this.viewOff[1]); }
  get zoomed() { return Math.abs(this.mag - 1) > 0.005 || Math.abs(this.magTo - 1) > 0.005; }
  // How far the view may grow: most of the screen (known after the first wheel), else 1.8x.
  // Worked out once a frame (tick): vw, vh and so on are read for every projected point.
  get screenLim() { try { return this.screen?.() || null; } catch { return null; } }
  growMax() { return this.gmax || 1.8; }
  measureGrowMax() {
    const L = this.screenLim;
    if (!L) return 1.8;
    const k = this.scale || 1;
    // At most 2.4x: past that the camera moves in instead, so a zoomed model does not cover
    // the whole screen (and catch every click on it).
    return Math.max(1, Math.min(2.4, ((L.x1 - L.x0) / k) * 0.94 / this.vw0, ((L.y1 - L.y0) / k) * 0.9 / this.vh0));
  }

  // ---- the model ----
  relayout() {
    if (this.model.layout !== 'free' || this.model.parts.some((p) => !p.at)) layoutModel(this.model);
    this.Rto = modelRadius(this.model, this.explodeTo);
  }
  // Add (or replace) a part from a part3d line. Returns the part.
  addPart(step) {
    const p = makePart(step, this.model.parts.length);
    if (!p.known) console.warn('part3d: unknown kind, drawn as a cylinder:', step.kind ?? step.shape);
    const old = this.model.parts.findIndex((q) => q.id.toLowerCase() === p.id.toLowerCase());
    if (old >= 0) {
      const was = this.model.parts[old];
      if (was.three) this.three?.root.remove(was.three.outer);
      this.model.parts[old] = p;
    } else this.model.parts.push(p);
    p.bornAt = performance.now();
    this.relayout();
    if (this.three) {
      this.buildPart(p);
      // Pipes are drawn along fixed points: rebuild them where the parts now are.
      for (const q of this.model.parts) if (q !== p && q.kind === 'pipe' && q.three) { this.three.root.remove(q.three.outer); this.buildPart(q); }
    }
    if (this.flow) this.setFlow(this.flow.names, this.flow.colorList); // the path runs through the new layout
    return p;
  }
  partsFor(ref) {
    const t = String(ref ?? '').trim().toLowerCase();
    if (!t) return [];
    const parts = this.model.parts;
    const byId = parts.filter((p) => p.id.toLowerCase() === t);
    if (byId.length) return byId;
    // Made parts are named like combustion_chamber; a lesson may write "combustion chamber" or "combustion".
    if (this.made) {
      const n = t.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      const hit = parts.find((p) => p.id === n) || parts.find((p) => p.id.startsWith(n) || n.startsWith(p.id));
      if (hit) return [hit];
    }
    const byGroup = parts.filter((p) => String(p.group || '').toLowerCase() === t);
    if (byGroup.length) return byGroup;
    return parts.filter((p) => p.label && p.label.toLowerCase().includes(t)).slice(0, 1);
  }
  center(p) {
    const e = this.explodeK;
    const base = p.cur || p.pos;
    return [base[0] + p.explode[0] * e, base[1] + p.explode[1] * e, base[2] + p.explode[2] * e];
  }
  // Where a part is drawn now (stage units), for pointing at it.
  partPoint(ref) {
    const p = this.partsFor(ref)[0];
    if (!p) return null;
    const q = this.project(this.anchorOf(p));
    return [this.x + q.x * this.scale, this.y + q.y * this.scale];
  }
  // A point of a made part that the learner can actually see from here (I-138): a label pointed
  // at the "green circuit board" through a USB block, because the board's nearest point lay under
  // it. Each surface sample is checked with a ray from the camera against the shown parts; of the
  // samples that are seen, the one nearest their middle on screen. Redone when the view changes
  // (and at most every 150 ms); null when nothing of it is seen (then the old rule).
  seenPoint(p, c) {
    const S = this.three;
    if (!S || !p.three || !(p.samples?.length > 1)) return null;
    const now = performance.now();
    const key = `${this.yaw.toFixed(2)}|${this.pitch.toFixed(2)}|${this.explodeK.toFixed(2)}|${this.cut}|${this.mag.toFixed(2)}|${this.R.toFixed(3)}|${this.pan.join()}|${this.model.parts.filter((q) => q.three?.outer.visible).length}`;
    const memo = p.seen;
    if (memo && (memo.key === key || now - memo.at < 150)) return memo.off ? [c[0] + memo.off[0], c[1] + memo.off[1], c[2] + memo.off[2]] : null;
    S.ray ||= new THREE.Raycaster();
    const meshes = [];
    for (const q of this.model.parts) {
      if (!q.three?.outer.visible || (this.cut && q.shell)) continue; // a cut-away cover hides nothing
      q.three.inner.traverse((o) => { if (o.isMesh && !o.material.transparent) meshes.push(o); });
    }
    S.root.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
    S.root.updateMatrixWorld(true);
    this.placeCamera(this.camDist());
    S.camera.updateMatrixWorld();
    const eye = S.camera.position, w = new THREE.Vector3(), dir = new THREE.Vector3();
    const seen = [];
    for (const s of p.samples) {
      const q = [c[0] + s[0], c[1] + s[1], c[2] + s[2]];
      w.set(q[0], q[1], q[2]).applyMatrix4(S.root.matrixWorld);
      const dist = dir.subVectors(w, eye).length();
      S.ray.set(eye, dir.normalize());
      S.ray.far = dist + this.R * 0.05;
      const hit = S.ray.intersectObjects(meshes, false)[0];
      if (!hit || hit.object.userData.part === p || hit.distance >= dist - this.R * 0.02) seen.push({ s, pr: this.project(q) });
    }
    let off = null;
    if (seen.length) {
      const mx = seen.reduce((t, e) => t + e.pr.x, 0) / seen.length, my = seen.reduce((t, e) => t + e.pr.y, 0) / seen.length;
      off = seen.reduce((b, e) => (Math.hypot(e.pr.x - mx, e.pr.y - my) < Math.hypot(b.pr.x - mx, b.pr.y - my) ? e : b)).s;
    }
    p.seen = { key, at: now, off };
    p.unseen = !off;
    return off ? [c[0] + off[0], c[1] + off[1], c[2] + off[2]] : null;
  }
  // The point a label or a pointing hand goes to: a casing's or shell's surface, else the centre.
  anchorOf(p) {
    const c = this.center(p);
    if (p.kind === 'mesh') {
      // The surface point nearest the learner; a cut-open skin: the top of its cut edge.
      const cutSkin = this.cut && p.shell;
      if (!cutSkin) { const q = this.seenPoint(p, c); if (q) return q; } else p.unseen = false;
      let best = c, score = -Infinity;
      for (const s of p.samples || []) {
        const q = [c[0] + s[0], c[1] + s[1], c[2] + s[2]];
        const pr = this.project(q);
        const v = cutSkin ? (pr.z <= this.R * 0.05 ? -pr.y : -Infinity) : pr.z;
        if (v > score) { score = v; best = q; }
      }
      return best;
    }
    if (p.kind === 'casing') return [c[0] - p.len * 0.3, c[1] + p.r * 0.95, c[2]];
    if (p.kind === 'shell' || (this.model.layout === 'nest' && p.kind === 'ball')) {
      // Middle of the layer's own band (between it and the next layer in), on the face the
      // learner sees: the cut face when cut open, else the front of the outer surface.
      const inner = Math.max(0, ...this.model.parts.filter((q) => (q.kind === 'shell' || q.kind === 'ball') && q.r < p.r - 1e-6).map((q) => q.r));
      const shells = this.model.parts.filter((q) => q.kind === 'shell' || q.kind === 'ball').sort((a, b) => b.r - a.r);
      const i = shells.indexOf(p), n = shells.length;
      const a = ((i / Math.max(1, n - 1)) - 0.5) * 1.1; // spread from 30° below to 30° above the side
      const outer = shells[0];
      const visibleR = this.cut ? (p.r + inner) / 2 : outer.r;
      const world = this.cut ? [Math.cos(a), Math.sin(a), 0.02] : norm([Math.cos(a) * 0.55, Math.sin(a) * 0.55 + 0.2, 0.8]);
      const d = this.worldToModel(world);
      return [c[0] + d[0] * visibleR, c[1] + d[1] * visibleR, c[2] + d[2] * visibleR];
    }
    return c;
  }
  // A direction seen on screen (world: x right, y up, z toward the learner) in model space.
  worldToModel([x, y, z]) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const y1 = cp * y + sp * z, z1 = -sp * y + cp * z; // undo the pitch
    return [cy * x - sy * z1, y1, sy * x + cy * z1];   // then the yaw
  }

  // ---- what a lesson asks (returns how long to wait so the change can be seen) ----
  setOptions(step) {
    let wait = 0;
    // A made model shows its whole self as soon as the lesson makes it work (cut, spin, flow…),
    // so a lesson that never `show`s every part still ends with the whole thing.
    if (this.made) {
      if (['view', 'spin', 'cut', 'explode', 'flow'].some((k) => step[k] != null && !isOff(step[k]))) this.revealAll();
      if (step.glow != null && !isOff(step.glow)) for (const p of listOf(step.glow).flatMap((r) => this.partsFor(r))) this.reveal(p.id);
    }
    if (step.view != null) {
      const to = (this.made ? MADE_VIEWS : VIEWS)[String(step.view).toLowerCase()];
      if (to) { this.to = [...to]; this.spin = false; wait = Math.max(wait, 900); } else console.warn('3D card: unknown view', step.view);
    }
    if (step.spin != null) {
      if (isOn(step.spin)) { this.spin = true; this.to = null; }
      else if (isOff(step.spin)) { this.spin = false; this.spinning.clear(); }
      else {
        const ps = listOf(step.spin).flatMap((r) => this.partsFor(r));
        if (!ps.length) console.warn('3D card: spin: no such parts', step.spin);
        for (const p of ps) this.spinning.add(p);
      }
    }
    if (step.stop != null) for (const p of listOf(step.stop).flatMap((r) => this.partsFor(r))) this.spinning.delete(p);
    // run=on: a made model works: every part that can spin spins, and its first flow route runs.
    if (step.run != null) {
      if (isOff(step.run)) { this.spinning.clear(); this.flow = null; }
      else {
        this.revealAll();
        for (const p of this.model.parts) if (p.spinAxis) this.spinning.add(p);
        if (this.paths.size && step.flow == null) this.setFlow('on', listOf(step.colors ?? step.color ?? ''));
      }
    }
    if (step.labels != null) { if (this.kind3d === 'molecule') this.letters = !isOff(step.labels); else this.labels = !isOff(step.labels); }
    if (step.glow != null) {
      this.glow = new Set(isOff(step.glow) ? [] : listOf(step.glow).flatMap((r) => this.partsFor(r)));
      if (!isOff(step.glow) && !this.glow.size) console.warn('3D card: glow: no such parts', step.glow);
    }
    if (step.angle != null) {
      const ps = isOff(step.angle) ? [] : listOf(step.angle).map((r) => this.partsFor(r)[0]);
      this.angle = ps.length === 3 && ps.every(Boolean) ? ps : null;
      if (!isOff(step.angle) && !this.angle) console.warn('3D card: angle needs three parts, e.g. angle=H1,O1,H2', step.angle);
    }
    if (step.cut != null) { this.cut = !isOff(step.cut); wait = Math.max(wait, 500); }
    if (step.explode != null) {
      this.explodeTo = isOff(step.explode) ? 0 : 1;
      this.Rto = modelRadius(this.model, this.explodeTo);
      wait = Math.max(wait, 1100);
    }
    if (step.flow != null) {
      if (isOff(step.flow)) this.flow = null;
      else this.setFlow(step.flow, listOf(step.colors ?? step.color ?? ''));
    }
    return wait;
  }
  setFlow(names, colorList = []) {
    const path = this.madePath(names) || flowPath(this.model, names);
    if (!path) { console.warn('3D card: flow: needs two parts or flow=on with an axis layout', names); this.flow = null; return; }
    const colors = (colorList.length ? colorList : ['blue']).map((c) => colorHex(c, '#4dabf7'));
    if (colors.length === 1) colors.push(colors[0]);
    const keep = this.flow?.dots;
    const dots = keep || Array.from({ length: 120 }, (_, i) => {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      return { d: (i / 120) * path.length, ox: Math.cos(a) * r, oz: Math.sin(a) * r, v: 0.85 + Math.random() * 0.3 };
    });
    this.flow = { names, colorList, path, colors, dots };
    if (this.three) this.buildFlow();
  }

  // A flow route the AI drew for this model (@path air): flow=air, or flow=on for the first one.
  madePath(names) {
    if (!this.made || !this.paths.size) return null;
    const list = listOf(names).map((n) => n.toLowerCase());
    const key = list.length === 1 && isOn(list[0]) ? [...this.paths.keys()][0] : list.length === 1 ? list[0] : null;
    const raw = key && this.paths.get(key);
    if (!raw) return null;
    return pointsPath(raw.map((q) => [q[0] - this.off[0], q[1] - this.off[1], q[2] - this.off[2]]), this.R * 0.035);
  }

  // ---- parts the AI built (D-019) ----
  // data: the sandbox's checked result { meshes, center, reach, size, samples } (sandbox3d.js).
  // The part stays hidden until the lesson shows it (reveal).
  addMadePart(name, data, { label = '', skin = false, spin = null } = {}) {
    const id = String(name);
    const first = data.meshes[0];
    const p = {
      id, kind: 'mesh', known: true, made: true, label: String(label || ''),
      meshes: data.meshes, raw: data.center, samples: data.samples, reach: data.reach, size: data.size,
      r: Math.max(0.02, Math.min(...data.size) / 2), len: Math.max(...data.size),
      skin: !!skin, shell: !!skin, spinAxis: ['x', 'y', 'z'].includes(spin) ? spin : null,
      color: `#${(first?.color ?? 0xcfd4da).toString(16).padStart(6, '0')}`,
      tint: null, // a colour of its own when its surfaces are all white/grey (PART_PALETTE)
      base: `#${(first?.color ?? 0xcfd4da).toString(16).padStart(6, '0')}`,
      pos: [0, 0, 0], dir: [0, 1, 0], explode: [0, 0, 0], at: [0, 0, 0], bornAt: Infinity,
    };
    const old = this.model.parts.findIndex((q) => q.id === id);
    p.tint = old >= 0 ? this.model.parts[old].tint : null;
    if (old >= 0) {
      const was = this.model.parts[old];
      if (was.three) this.three?.root.remove(was.three.outer);
      p.bornAt = was.bornAt;
      this.model.parts[old] = p;
    } else this.model.parts.push(p);
    // The status ("building the 3D model…") stays until the lesson shows a part (reveal): parts
    // are hidden until then, and the space stood empty meanwhile (tester T18, I-102).
    this.recentre();
    if (this.three) this.buildPart(p);
    this.revealBase(); // the base may arrive after the lesson has begun showing parts
    if (this.flow) this.setFlow(this.flow.names, this.flow.colorList);
    return p;
  }
  // A part the AI marked as a skin is drawn as one (cut away when opened, labelled on its cut
  // edge) only when it really is a cover round other parts. A flat plate (a circuit board, a
  // base) or a skin with no other part inside its box is a solid base: the owner's Pi board came
  // as `skin`, was cut in half and see-through, and its name pointed at a USB block (I-138).
  settleSkins(ps) {
    for (const p of ps) {
      if (!p.skin) { p.shell = false; continue; }
      // A plate: thin in one direction only (a jet's body is long and narrow both ways, a tube that
      // can hold seats; a board is thin one way and wide the other two).
      const [a, b] = [...p.size].sort((x, y) => x - y);
      const thin = a < b * 0.15;
      const inside = ps.some((q) => q !== p && [0, 1, 2].every((k) => Math.abs(q.raw[k] - p.raw[k]) <= p.size[k] / 2 + 1e-6));
      p.shell = !thin && inside;
    }
  }
  // Colours for the grey parts of a made model (see PART_PALETTE), redone whenever a part arrives
  // (what is "big" depends on the whole model). Built parts get their materials updated.
  retint() {
    const ps = this.model.parts.filter((p) => p.made);
    const big = Math.max(...ps.map((p) => Math.max(...p.size)));
    for (const p of ps) {
      const greys = p.meshes.filter(greyish);
      p.structural = !!greys.length && (p.shell || Math.max(...p.size) >= big * 0.45);
      p.chip = null;
      p.color = p.base;
      for (const m of p.meshes) m.shown = undefined;
      if (!greys.length) continue;
      const top = Math.max(...greys.map((m) => hexSL(m.color ?? 0xcfd4da).l));
      const first = p.meshes.find((m) => !(m.opacity < 1)) || p.meshes[0];
      const firstGrey = greyish(first) || !p.meshes.some((m) => !greyish(m) && !(m.opacity < 1));
      if (p.structural) {
        // Natural silver: near-white panels come down a little so the light shades them on a
        // white page; lighter and darker greys of the part stay apart.
        for (const m of greys) { const l = hexSL(m.color ?? 0xcfd4da).l; m.shown = scaleHex(SILVER, 1 - Math.min(0.3, (top - l) * 1.2)); }
        if (firstGrey) p.chip = NEUTRAL_CHIP;
        continue;
      }
      if (p.tint == null) {
        const used = new Set(ps.filter((q) => q !== p && q.tint != null).map((q) => q.tint));
        for (const q of ps) if (q !== p && !q.meshes.some(greyish)) used.add(parseInt(q.base.slice(1), 16));
        const at = hashSeed(p.id) % PART_PALETTE.length;
        p.tint = PART_PALETTE[at];
        for (let i = 0; i < PART_PALETTE.length; i++) { const c = PART_PALETTE[(at + i) % PART_PALETTE.length]; if (!used.has(c)) { p.tint = c; break; } }
      }
      for (const m of greys) m.shown = scaleHex(p.tint, 1 - Math.min(0.35, (top - hexSL(m.color ?? 0xcfd4da).l) * 1.4));
      if (firstGrey) p.color = `#${p.tint.toString(16).padStart(6, '0')}`;
    }
    for (const p of ps) {
      const P = p.three;
      if (!P || p.kind !== 'mesh') continue;
      p.meshes.forEach((m, i) => P.mats[i]?.color?.setHex(m.shown ?? m.color));
      // Silver skins get a firmer ink edge (their outline is what shows on a white page).
      for (const l of P.lines) l.opacity = p.structural ? 0.6 : 0.4;
    }
  }
  addMadePath(name, points) {
    this.paths.set(String(name).toLowerCase(), points);
    if (this.flow) this.setFlow(this.flow.names, this.flow.colorList);
  }
  // The whole model round its own middle; each part slides out from the middle when exploded
  // (a skin lifts off upwards, like the cover of a cutaway drawing).
  recentre() {
    const ps = this.model.parts.filter((p) => p.made);
    if (!ps.length) return;
    this.settleSkins(ps);
    this.retint();
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of ps) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.raw[k] - p.size[k] / 2); hi[k] = Math.max(hi[k], p.raw[k] + p.size[k] / 2); }
    this.off = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
    const R = Math.max(0.2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
    for (const p of ps) {
      p.pos = [0, 1, 2].map((k) => p.raw[k] - this.off[k]);
      p.at = p.pos;
      const d = Math.hypot(...p.pos);
      p.explode = p.shell ? [0, R * 0.8, 0] : d < R * 0.08 ? [0, -R * 0.25, 0] : p.pos.map((v) => (v / d) * R * 0.45);
    }
    this.relayout();
  }
  hasPart(name) { return this.partsFor(name).length > 0; }
  wake() { const w = this.waiters; this.waiters = []; w.forEach((f) => f()); }
  // Resolves when the part is built (true), or the model is finished without it / time is up (false).
  waitFor(name, maxMs = 60000) {
    const key = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const settled = () => this.hasPart(name) || this.done || this.failed.has(key);
    if (settled()) return Promise.resolve(this.hasPart(name));
    return new Promise((resolve) => {
      let over = false;
      const check = () => { if (over) return; if (settled()) { over = true; resolve(this.hasPart(name)); } else this.waiters.push(check); };
      this.waiters.push(check);
      setTimeout(() => { if (!over) { over = true; resolve(false); } }, maxMs);
    });
  }
  shownPart(name) { const p = this.partsFor(name)[0]; return !!p && p.bornAt !== Infinity; }
  reveal(name) {
    const p = this.partsFor(name)[0];
    if (!p) return null;
    if (p.bornAt === Infinity) p.bornAt = performance.now();
    this.status = '';
    this.revealBase();
    return p;
  }
  // The board the others sit on (a circuit board, a chassis, a baseplate) shows as soon as the
  // lesson shows any part, whether the script shows it or not: a Raspberry Pi lesson that never
  // showed `green_board` had its chips and ports floating in empty space (owner, 2026-12-07).
  // Only when the FIRST planned part has the largest face of all (at least 60 % of the biggest),
  // so an airliner's body is not pushed in early. `hide` still hides it.
  revealBase() {
    if (!this.made || this.baseShown || !this.model.parts.some((q) => q.bornAt !== Infinity)) return;
    const first = this.order[0] && this.partsFor(this.order[0])[0];
    if (!first?.size) return;
    const face = (q) => { const z = [...q.size].sort((a, b) => b - a); return z[0] * z[1]; };
    const biggest = Math.max(...this.model.parts.filter((q) => q.made).map(face));
    if (face(first) < biggest * 0.6) return;
    this.baseShown = true;
    if (first.bornAt === Infinity) first.bornAt = performance.now();
  }
  revealAll() { const now = performance.now(); this.model.parts.forEach((p, i) => { if (p.bornAt === Infinity) p.bornAt = now + i * 90; }); if (this.model.parts.length) this.status = ''; }
  // A double-click: open it (cut the skins away), or pull it apart when it has no skin.
  toggleOpen() {
    this.revealAll();
    if (this.model.parts.some((p) => p.shell)) this.cut = !this.cut;
    else { this.explodeTo = this.explodeTo ? 0 : 1; this.Rto = modelRadius(this.model, this.explodeTo); }
  }
  // A wheel on the model (app.js): wheel up zooms in, toward the point under the cursor (sx, sy in
  // stage units; none: the middle). screen: () => the screen in stage units (asked each time, as
  // the stage's scale changes when the board closes), so a grown view stays on it.
  // Eased in tick(). Near 1 it snaps to 1, where everything is back as the lesson framed it.
  zoomAt(dy, at = null, screen = null) {
    if (!Number.isFinite(dy) || !dy) return;
    if (typeof screen === 'function') this.screen = screen;
    let m = this.magTo * Math.exp(-Math.max(-300, Math.min(300, dy)) * 0.0015);
    m = Math.max(MAG_MIN, Math.min(MAG_MAX, m));
    if (Math.abs(Math.log(m)) < 0.06) m = 1;
    this.magTo = m;
    this.anchor = at ? [(at[0] - this.x) / (this.scale || 1), (at[1] - this.y) / (this.scale || 1)] : null;
  }
  // Model units -> px at the model's middle (the plane the zoom keeps still).
  pxPerUnit() { return this.vh / 2 / Math.tan(HALF) / this.camDist(); }
  // One eased zoom step from mag m0 to m1, keeping the card-local point P where it is: first the
  // view grows round P, then (grown as far as it may) the camera shifts so P stays put.
  stepZoom(m1) {
    const P = this.anchor || [this.vx, this.vy];
    const C0 = [this.vx, this.vy], s0 = this.pxPerUnit(), g0 = this.grow;
    const wP = [this.pan[0] + (P[0] - C0[0]) / s0, this.pan[1] - (P[1] - C0[1]) / s0];
    this.mag = m1;
    const fg = this.grow / g0;
    this.viewOff = [P[0] + (C0[0] - P[0]) * fg, P[1] + (C0[1] - P[1]) * fg - this.vy0];
    this.clampView();
    const s1 = this.pxPerUnit();
    this.pan = [wP[0] - (P[0] - this.vx) / s1, wP[1] + (P[1] - this.vy) / s1];
    this.clampPan();
  }
  // The grown view keeps the unzoomed view inside it (so zooming back out returns it exactly)
  // and stays on the screen when it can.
  clampView() {
    const g = this.grow;
    const mx = ((g - 1) * this.vw0) / 2, my = ((g - 1) * this.vh0) / 2;
    let [ox, oy] = this.viewOff;
    ox = Math.max(-mx, Math.min(mx, ox)); oy = Math.max(-my, Math.min(my, oy));
    const L = this.screenLim, k = this.scale || 1;
    if (L && g > 1) {
      const lx0 = (L.x0 - this.x) / k + 4, lx1 = (L.x1 - this.x) / k - 4, ly0 = (L.y0 - this.y) / k + 24, ly1 = (L.y1 - this.y) / k - 40;
      const hw = this.vw / 2, hh = this.vh / 2;
      if (lx1 - lx0 >= hw * 2) ox = Math.max(lx0 + hw, Math.min(lx1 - hw, ox));
      if (ly1 - ly0 >= hh * 2) oy = Math.max(ly0 + hh - this.vy0, Math.min(ly1 - hh - this.vy0, oy));
    }
    this.viewOff = [ox, oy];
  }
  // The camera shifts only once the view has stopped growing, and never so far that the model's
  // middle leaves the view; back at 1 it is centred again.
  clampPan() {
    const lim = (this.R || 1) * Math.max(0, 1 - this.grow / this.mag) * 1.1;
    this.pan = this.pan.map((v) => Math.max(-lim, Math.min(lim, v)));
  }
  // The close button of a card left up after its lesson (stage units).
  closeRect() {
    const [cx, cy] = this.closeAt();
    return { x: this.x + (cx - 10) * this.scale, y: this.y + (cy - 10) * this.scale, w: 20 * this.scale, h: 20 * this.scale };
  }
  closeAt() { return [this.vx - this.vw / 2 + 12, this.vy - this.vh / 2 - 9]; }

  turnBy(dx, dy) { this.yaw += dx * 0.012; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dy * 0.012)); this.to = null; this.spin = false; }

  // ---- the 3D scene ----
  build() {
    if (!THREE || !sharedRenderer()) return;
    BLACK ||= new THREE.Color(0);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, this.vw / this.vh, 0.05, 500);
    const made = this.made;
    scene.add(new THREE.AmbientLight(0xffffff, made ? 0.22 : 0.8));
    const key = new THREE.DirectionalLight(0xffffff, made ? 1.9 : 2.1); key.position.set(-3, 4, 6); scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, made ? 0.35 : 0.6); fill.position.set(4, -2, 3); scene.add(fill);
    if (made) {
      // AI-built models get the studio: reflections, a cool rim light that outlines them against
      // the paper, and a key light whose soft shadows fall across the model's own parts.
      scene.environment = studioLight();
      scene.environmentIntensity = 0.7;
      const rim = new THREE.DirectionalLight(0xdce8ff, 1.6); rim.position.set(3, 3.5, -6); scene.add(rim);
      key.castShadow = true;
      key.shadow.mapSize.set(1536, 1536);
      key.shadow.radius = 3;
      key.shadow.bias = -0.0004;
    }
    const root = new THREE.Group();
    scene.add(root);
    this.three = {
      key, box: new THREE.Box3(), size: new THREE.Vector3(), mid: new THREE.Vector3(), p: new THREE.Vector3(),
      scene, camera, root,
      // Cutaway planes in world space, so the cut always faces the learner however the model
      // is turned: the half facing the camera goes; for nested layers only a wedge (the front
      // right quarter), so the outside and the layers show together, as in a textbook.
      clip: new THREE.Plane(new THREE.Vector3(0, 0, -1), 0),
      clip2: new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0),
      ink: new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }),
      v: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(),
      flow: null,
    };
    for (const p of this.model.parts) this.buildPart(p);
    if (this.flow) this.buildFlow();
  }

  buildPart(p) {
    const T = THREE, S = this.three;
    const outer = new T.Group(), inner = new T.Group();
    outer.add(inner);
    const mats = [], lines = [];
    const mat = (opts = {}) => {
      const m = new T.MeshStandardMaterial({ color: p.color, roughness: 0.5, metalness: 0.12, emissive: 0x000000, emissiveIntensity: 0, ...opts });
      mats.push(m);
      return m;
    };
    const edgeMat = () => { const m = new T.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.75 }); lines.push(m); return m; };
    const put = (geo, m, { edges = true, into = inner } = {}) => {
      const mesh = new T.Mesh(geo, m);
      into.add(mesh);
      if (edges) mesh.add(new T.LineSegments(new T.EdgesGeometry(geo, 30), edgeMat()));
      return mesh;
    };
    const outline = (mesh, grow) => { const o = new T.Mesh(mesh.geometry, S.ink); o.scale.setScalar(grow); mesh.add(o); };
    const double = { side: T.DoubleSide };
    let flame = null;
    switch (p.kind) {
      case 'ball': { const m = put(new T.SphereGeometry(p.r, 32, 24), mat({ roughness: 0.38, metalness: 0.05 }), { edges: false }); outline(m, 1 + 0.05 / Math.max(0.1, p.r)); break; }
      case 'stick': {
        const m = put(new T.CylinderGeometry(p.r, p.r, p.len, 18), mat({ roughness: 0.45 }), { edges: false });
        const o = new T.Mesh(m.geometry, S.ink); o.scale.set(1 + 0.035 / p.r, 1, 1 + 0.035 / p.r); m.add(o);
        break;
      }
      case 'tube': case 'casing': put(new T.CylinderGeometry(p.r, p.r, p.len, 64, 1, true), mat(double)); break;
      case 'cone': put(new T.CylinderGeometry(p.r2, p.r, p.len, 48, 1, p.hollow), mat(p.hollow ? double : {})); break;
      case 'flame': {
        const m = new T.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false });
        mats.push(m);
        flame = put(new T.ConeGeometry(p.r, p.len, 24, 1, true), m, { edges: false });
        const core = new T.Mesh(new T.ConeGeometry(p.r * 0.5, p.len * 0.7, 18, 1, true), new T.MeshBasicMaterial({ color: 0xfff3bf, transparent: true, opacity: 0.9, depthWrite: false }));
        core.position.y = -p.len * 0.15;
        flame.add(core);
        break;
      }
      case 'fan': {
        const stageLen = p.len / p.stages;
        const hubMat = mat({ color: shadeRgb(p.color, -0.25) }), bladeMat = mat({ metalness: 0.25, roughness: 0.35 });
        const blade = new T.BoxGeometry(p.r * 0.78, stageLen * 0.55, Math.max(0.012, p.r * 0.025));
        const hubGeo = new T.CylinderGeometry(p.r * 0.22, p.r * 0.22, stageLen * 0.8, 28);
        for (let s = 0; s < p.stages; s++) {
          const st = new T.Group();
          st.position.y = -p.len / 2 + (s + 0.5) * stageLen;
          st.rotation.y = s * 0.37;
          put(hubGeo, hubMat, { into: st });
          for (let i = 0; i < p.blades; i++) {
            const arm = new T.Group();
            arm.rotation.y = (i / p.blades) * Math.PI * 2;
            // No ink edges on blades: on a dozen blades they turn into a tangle of lines.
            const b = put(blade, bladeMat, { into: arm, edges: false });
            b.position.x = p.r * 0.2 + p.r * 0.39;
            b.rotation.x = 0.45; // blade pitch: twisted like a real fan
            st.add(arm);
          }
          inner.add(st);
        }
        break;
      }
      case 'ring': { const g = new T.TorusGeometry(p.r, p.thick, 18, 72); g.rotateX(Math.PI / 2); put(g, mat(), { edges: false }); break; }
      case 'box': put(new T.BoxGeometry(p.wid, p.len, p.dep), mat()); break;
      case 'gear': {
        const sh = new T.Shape(), n = p.teeth, ro = p.r, ri = p.r * 0.82;
        for (let i = 0; i < n * 4; i++) {
          const a = (i / (n * 4)) * Math.PI * 2, r = i % 4 < 2 ? ro : ri;
          if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        sh.closePath();
        const hole = new T.Path(); hole.absarc(0, 0, p.r * 0.2, 0, Math.PI * 2, true); sh.holes.push(hole);
        const g = new T.ExtrudeGeometry(sh, { depth: p.len, bevelEnabled: false, curveSegments: 6 });
        g.rotateX(-Math.PI / 2); g.translate(0, -p.len / 2, 0);
        put(g, mat({ metalness: 0.3 }));
        break;
      }
      case 'coil': {
        const curve = new T.Curve();
        curve.getPoint = (t, out = new T.Vector3()) => out.set(Math.cos(t * p.turns * Math.PI * 2) * p.r, -p.len / 2 + p.len * t, Math.sin(t * p.turns * Math.PI * 2) * p.r);
        put(new T.TubeGeometry(curve, Math.round(p.turns * 28), Math.max(0.02, p.r * 0.1), 8), mat({ metalness: 0.3 }), { edges: false });
        break;
      }
      case 'shell': put(new T.SphereGeometry(p.r, 48, 32), mat({ ...double, roughness: 0.7 }), { edges: false }); break;
      case 'pipe': {
        if (!p.points) break;
        const curve = new T.CatmullRomCurve3(p.points.map((q) => new T.Vector3(q[0], q[1], q[2])));
        put(new T.TubeGeometry(curve, 48, p.r, 10), mat(), { edges: false });
        break;
      }
      case 'mesh': {
        // A part the AI built: its own triangles (already checked by sandbox3d.js), its own
        // colours. Ink edges only on creases, and only on simpler meshes (a smooth organ would
        // get none anyway; a detailed one would turn into a tangle of lines).
        for (const m of p.meshes) {
          const g = new T.BufferGeometry();
          g.setAttribute('position', new T.BufferAttribute(m.pos, 3));
          g.setAttribute('normal', new T.BufferAttribute(m.nor, 3));
          if (m.col) g.setAttribute('color', new T.BufferAttribute(m.col, 3));
          g.setIndex(new T.BufferAttribute(m.idx, 1));
          const see = m.opacity < 1;
          const mm = mat({ color: m.shown ?? m.color, roughness: m.rough, metalness: m.metal, side: m.double || p.skin ? T.DoubleSide : T.FrontSide, // p.skin, not p.shell: whether it is a real cover can change as parts arrive (settleSkins)
            flatShading: m.flat, vertexColors: !!m.col, transparent: see, opacity: m.opacity, depthWrite: !see,
            // A skin drawn a hair further back: where it lies on top of an inner part's surface
            // (a casing round a motor of the same size), the inner part wins instead of flickering.
            ...(p.skin ? { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 } : {}) });
          if (m.emissive) { mm.emissive.setHex(m.emissive); mm.userData.base = 0.7; mm.emissiveIntensity = 0.7; }
          const mesh = new T.Mesh(g, mm);
          mesh.userData.part = p; // which part a ray hit (seenPoint)
          mesh.castShadow = mesh.receiveShadow = !see;
          inner.add(mesh);
          // Lighter ink than kit parts: the studio light already shapes the model.
          if (m.idx.length / 3 < 5000 && !see) { const e = edgeMat(); e.opacity = p.structural ? 0.6 : 0.4; mesh.add(new T.LineSegments(new T.EdgesGeometry(g, 40), e)); }
        }
        break;
      }
      default: put(new T.CylinderGeometry(p.r, p.r, p.len, 40), mat()); break;
    }
    S.root.add(outer);
    p.three = { outer, inner, mats, lines, flame, clipped: false };
  }

  buildFlow() {
    const T = THREE, S = this.three;
    if (S.flow) { S.root.remove(S.flow); S.flow.geometry.dispose(); }
    const n = this.flow.dots.length;
    const mesh = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff }), n);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < n; i++) mesh.setColorAt(i, new T.Color(0xffffff));
    mesh.frustumCulled = false;
    S.root.add(mesh);
    S.flow = mesh;
  }

  // A model-space point -> card-local px; z = nearness; px·s = px per model unit at that depth.
  project(p) {
    const S = this.three;
    const dist = this.camDist();
    if (S) {
      S.root.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
      S.root.updateMatrixWorld();
      this.placeCamera(dist);
      const q = S.v.set(p[0], p[1], p[2]).applyMatrix4(S.root.matrixWorld);
      const z = q.z;
      q.project(S.camera);
      const pxPerUnit = this.vh / 2 / Math.tan(HALF) / dist;
      return { x: this.vx + (q.x * this.vw) / 2, y: this.vy - (q.y * this.vh) / 2, z, s: dist / (dist - z), px: pxPerUnit };
    }
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const [px, py] = this.neutral ? [0, 0] : this.pan;
    const x1 = cy * p[0] + sy * p[2] - px, z1 = -sy * p[0] + cy * p[2];
    const y2 = cp * p[1] - sp * z1 - py, z2 = sp * p[1] + cp * z1;
    const s = dist / (dist - z2), k = this.vh / 2 / Math.tan(HALF) / dist;
    return { x: this.vx + x1 * k * s, y: this.vy - y2 * k * s, z: z2, s, px: k };
  }
  // Camera distance: the model's sphere fits (molecules, which turn all the time), times fitK,
  // which kit models adjust every frame so the model as it looks now fills the room left by the
  // labels (a long engine seen from the side would fill a third of a sphere-fitted card). Then
  // the learner's zoom: the part of it the grown view does not already give moves the camera.
  camDist() {
    const aspect = Math.min(1, this.vw0 / this.vh0);
    const user = this.neutral ? 1 : this.grow / this.mag;
    return (this.R / Math.sin(HALF) / aspect) * 0.98 * (this.fitK || 1) * user;
  }
  // The camera looks straight down -z from the learner's pan (none while measuring the framing).
  placeCamera(dist) {
    const S = this.three;
    const [px, py] = this.neutral ? [0, 0] : this.pan;
    S.camera.position.set(px, py, dist);
    // The depth range follows the model (it was 0.05 to 500 for a model ~4 units across): with a
    // tight range the depth buffer can tell close surfaces apart, so a part sitting just inside
    // another no longer flickers through it (z-fighting, 3JSBench's commonest fault). Zoomed in
    // past the model's edge, the near plane stays a small step in front of the camera.
    const R = Math.max(0.01, this.R || 1);
    const near = Math.max(R * 0.01, (dist - R * 1.5) * 0.8), far = dist + R * 4;
    if (Math.abs(S.camera.near - near) > near * 0.05 || Math.abs(S.camera.far - far) > far * 0.05) {
      S.camera.near = near; S.camera.far = far;
      S.camera.updateProjectionMatrix();
    }
    S.camera.updateMatrixWorld();
  }
  // The room the model may fill (card-local half sizes), after the labels.
  roomForModel() {
    const labelled = this.labels && this.model.parts.some((p) => p.label);
    if (!labelled) return { hw: this.vw / 2 - 10, hh: this.vh / 2 - 8 };
    if (this.rowLabels()) return { hw: this.vw / 2 - 14, hh: this.vh / 2 - 40 };
    const widest = Math.max(...this.model.parts.filter((p) => p.label).map((p) => chipSize(p.label.slice(0, this.maxLabel), LABEL3D)[0]));
    // A made model may reach a little under its labels (its tips are thin: wings, tails).
    if (this.made) return { hw: Math.max(90, this.vw / 2 - widest * 0.6 - 16), hh: this.vh / 2 - 10 };
    return { hw: Math.max(60, this.vw / 2 - widest - 24), hh: this.vh / 2 - 10 };
  }
  rowLabels() { return this.model.layout === 'axis' || this.model.layout === 'row'; }
  // Measured unzoomed (neutral): the lesson's framing never undoes the learner's zoom. (It used
  // to: zooming in made the model fill more, so fitK pulled the camera back within a second.)
  fitStep(now) {
    if (this.kind3d === 'molecule' || this.dragging) return;
    this.neutral = true;
    try { this.fitMeasure(now); } finally { this.neutral = false; }
  }
  fitMeasure(now) {
    const { hw, hh } = this.roomForModel();
    let fill = 0;
    for (const p of this.model.parts) {
      if (this.appearOf(p, now) < 0.3) continue;
      for (const q of partSamples({ ...p, pos: p.cur || p.pos }, this.explodeK)) {
        const pr = this.project(q);
        fill = Math.max(fill, Math.abs(pr.x) / hw, Math.abs(pr.y - this.vy) / hh);
      }
    }
    if (!fill) return;
    const target = Math.max(0.35, Math.min(2.5, (this.fitK || 1) * (fill / 0.94)));
    this.fitK = (this.fitK || 1) + (target - (this.fitK || 1)) * (1 - Math.exp(-(this.dt || 0) * 4));
  }

  tick() {
    const now = performance.now(), dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    this.dt = dt;
    const ease = 1 - Math.exp(-dt * 5);
    if (!this.dragging) {
      if (this.to) {
        const dy = Math.atan2(Math.sin(this.to[0] - this.yaw), Math.cos(this.to[0] - this.yaw));
        this.yaw += dy * ease;
        this.pitch += (this.to[1] - this.pitch) * ease;
        if (Math.abs(dy) < 0.002 && Math.abs(this.to[1] - this.pitch) < 0.002) this.to = null;
      } else if (this.spin) this.yaw += dt * 0.45;
    }
    this.explodeK += (this.explodeTo - this.explodeK) * (1 - Math.exp(-dt * 3.5));
    this.R += (this.Rto - this.R) * (1 - Math.exp(-dt * 3));
    // The learner's zoom eases to where the wheel asked.
    this.gmax = this.measureGrowMax();
    if (this.mag !== this.magTo) {
      let m = this.mag * Math.pow(this.magTo / this.mag, 1 - Math.exp(-dt * 12));
      if (Math.abs(Math.log(this.magTo / m)) < 0.002 || !dt) m = this.magTo;
      this.stepZoom(m);
      if (m === 1) { this.viewOff = [0, 0]; this.pan = [0, 0]; this.anchor = null; }
    } else if (this.mag !== 1) { this.clampView(); this.clampPan(); }
    // Parts glide to new places when the layout changes (a part was added).
    for (const p of this.model.parts) {
      if (!p.cur) { p.cur = [...p.pos]; continue; }
      for (let i = 0; i < 3; i++) p.cur[i] += (p.pos[i] - p.cur[i]) * (1 - Math.exp(-dt * 4));
    }
    if (this.flow) {
      const L = this.flow.path.length, speed = L / 2.4;
      for (const d of this.flow.dots) d.d = (d.d + speed * d.v * dt) % L;
    }
  }
  appearOf(p, now) {
    const t = Math.max(0, Math.min(1, (now - p.bornAt) / 550));
    return t <= 0 ? 0 : easeOutBack(t);
  }

  draw(ctx) {
    if (this.alpha <= 0) return;
    this.tick();
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.translate(this.x, this.y);
    if (this.scale !== 1) ctx.scale(this.scale, this.scale);
    this.vis = null;
    const top = this.vy - this.vh / 2, bottom = this.vy + this.vh / 2;
    // No card: the model floats on the board or the desktop (D-021). A short hint over it says it
    // can be turned (and zoomed, and opened); every text has a light halo, for dark desktops.
    const hint = this.made ? `drag to turn · drag the name to move · scroll to zoom · double-click to ${this.model.parts.some((p) => p.shell) ? 'open' : 'pull apart'}` : 'drag to turn · drag the name to move · scroll to zoom';
    const hintTxt = this.zoomed ? `${hint} · zoom ${this.mag.toFixed(1)}×` : hint;
    const now = performance.now();
    const waiting = this.made && this.status && !this.model.parts.some((p) => this.appearOf(p, now) > 0);
    if (!waiting) { // nothing to turn yet: the status says what is happening instead
      // A soft white pill, not halo text: dark text with a light halo turned blurry and doubled
      // over a dark desktop (owner, Pi lesson with the whiteboard off, 2026-12-07).
      ctx.save(); ctx.globalAlpha *= Math.min(1, this.progress * 2) * 0.9;
      drawChip(ctx, hintTxt, this.vx, top - 10, { color: '#f8f9fa', size: 13 });
      ctx.restore();
      this.seeText(hintTxt, 14, this.vx, top - 10, 'center');
    }
    if (this.pinned) {
      // A close button: the model stays after its lesson so it can be turned and opened.
      const [cx, cy] = this.closeAt();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'; ctx.strokeStyle = 'rgba(87, 96, 106, 0.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#57606a'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 4, cy - 4); ctx.lineTo(cx + 4, cy + 4); ctx.moveTo(cx + 4, cy - 4); ctx.lineTo(cx - 4, cy + 4); ctx.stroke();
      this.see(cx - 11, cy - 11, cx + 11, cy + 11);
    }
    if (waiting) {
      // Waiting for the AI's first part (or it failed): a note in the middle of the view.
      const dots = '.'.repeat(1 + (Math.floor(now / 400) % 3));
      const msg = this.status.endsWith('…') ? `${this.status.slice(0, -1)}${dots}` : this.status;
      drawText(ctx, msg, this.vx, this.vy, { size: 17, color: '#57606a' });
      this.seeText(msg, 17, this.vx, this.vy, 'center');
    }
    this.fitStep(now);
    if (this.three && sharedRenderer()) {
      this.drawHalos(ctx, now);
      this.drawThree(ctx, now);
      if (this.made && this.flow) this.drawStream(ctx, now);
    } else this.drawFlat(ctx, now);
    if (this.letters) this.drawLetters(ctx, now);
    if (this.labels) this.drawLabels(ctx, now);
    if (this.angle) this.drawAngle(ctx);
    // Name, and a colour key when there is one (a learner should not have to know the colours).
    const ly = bottom + (this.key ? 14 : 15);
    // The name, a pill readable on any page (see the hint), with a grip on its left: dragging
    // either moves the whole model (app.js); dragging the model itself turns it.
    {
      const [nw, nh] = this.label ? chipSize(this.label, 17) : [0, 0];
      const gw = 22, gh = 26, gap = this.label ? 4 : 0;
      const x0 = this.vx - (nw + gap + gw) / 2;
      this.drawGrip(ctx, x0 + gw / 2, ly, gw, gh);
      if (this.label) drawChip(ctx, this.label, x0 + gw + gap + nw / 2, ly, { color: this.moving ? '#ffe8cc' : '#ffffff', size: 17 });
      this.grip = { x0, y0: ly - Math.max(nh, gh) / 2, x1: x0 + gw + gap + nw, y1: ly + Math.max(nh, gh) / 2 };
      this.see(this.grip.x0, this.grip.y0, this.grip.x1, this.grip.y1);
    }
    if (this.key) {
      const ky = bottom + 34;
      let kx = this.vx - this.key.reduce((s, k) => s + 20 + k.name.length * 6.4, 0) / 2;
      this.see(kx - 2, ky - 9, -kx + 2 * this.vx + 2, ky + 9);
      for (const k of this.key) {
        ctx.fillStyle = k.color; ctx.strokeStyle = INK; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(kx + 5, ky, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        drawText(ctx, k.name, kx + 13, ky + 1, { size: 12, color: '#57606a', align: 'left' });
        kx += 20 + k.name.length * 6.4;
      }
    }
    ctx.restore();
    // Nothing drawn yet (three.js loading, no part shown): the middle of the view, so a press
    // there still turns it and the click region is not empty.
    this.visual = this.vis || { x0: this.vx - 60, y0: this.vy - 40, x1: this.vx + 60, y1: this.vy + 40 };
  }
  // A made model's flow (run, flow=…): a clear stream along its route, a thin track with arrow
  // heads that move along it and a head at its end, in the flow's colours with a dark edge so it
  // reads on the model and on any page. Drawn over the model, like an arrow on a cutaway drawing.
  drawStream(ctx, now) {
    const { path, colors } = this.flow;
    const L = path.length;
    if (!(L > 0)) return;
    const pts = [];
    for (let i = 0; i <= 48; i++) { const q = this.project(alongPath(path, (i / 48) * L).p); pts.push([q.x, q.y]); }
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const SL = acc[acc.length - 1];
    if (SL < 6) return;
    const at = (d) => {
      let i = 1;
      while (i < acc.length - 1 && acc[i] < d) i++;
      const t = (d - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]);
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, a: Math.atan2(y1 - y0, x1 - x0) };
    };
    const colorAt = (f) => { const seg = f * (colors.length - 1), j = Math.min(colors.length - 2, Math.floor(seg)); return '#' + lerpHex(colors[j], colors[j + 1], seg - j).toString(16).padStart(6, '0'); };
    ctx.save();
    ctx.globalAlpha *= Math.min(1, this.progress * 2);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const line = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.45)'; ctx.lineWidth = 6; line();
    const grad = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[pts.length - 1][0], pts[pts.length - 1][1]);
    grad.addColorStop(0, colorAt(0)); grad.addColorStop(1, colorAt(1));
    ctx.strokeStyle = grad; ctx.globalAlpha *= 0.85; ctx.lineWidth = 3; line();
    ctx.globalAlpha /= 0.85;
    // Arrow heads moving along it: about one every 30 px, at least three on a short route.
    const gap = Math.max(14, Math.min(30, SL / 3)), phase = ((now / 1000) * Math.max(40, SL / 2.4)) % gap;
    const head = (x, y, a, r, color, solid) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(-r, -r * 0.85); ctx.lineTo(r * 0.4, 0); ctx.lineTo(-r, r * 0.85);
      if (solid) { ctx.closePath(); ctx.fillStyle = color; ctx.strokeStyle = 'rgba(10, 12, 16, 0.6)'; ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke(); }
      else { ctx.strokeStyle = 'rgba(10, 12, 16, 0.55)'; ctx.lineWidth = 5.5; ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke(); }
      ctx.restore();
    };
    for (let d = phase; d < SL - 10; d += gap) {
      const f = d / SL, e = Math.min(1, f * 6, (1 - f) * 6);
      if (e <= 0.05) continue;
      const q = at(d);
      ctx.save(); ctx.globalAlpha *= e; head(q.x, q.y, q.a, 6, colorAt(f), false); ctx.restore();
    }
    const end = at(SL - 1);
    head(end.x, end.y, end.a, 8, colorAt(1), true);
    ctx.restore();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    this.see(x0 - 8, y0 - 8, x1 + 8, y1 + 8);
  }
  // The move handle: a small white pill with six dots (a canvas font may lack the "⠿" glyph).
  drawGrip(ctx, cx, cy, w, h) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
    ctx.fillStyle = this.moving ? '#ffe8cc' : '#ffffff';
    ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 7); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(33, 37, 41, 0.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = this.moving ? '#e8590c' : '#495057';
    for (const dx of [-3.5, 3.5]) for (const dy of [-6, 0, 6]) { ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 1.9, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  // Grow this frame's drawn rect (card-local).
  see(x0, y0, x1, y1) {
    const v = this.vis;
    if (!v) { this.vis = { x0, y0, x1, y1 }; return; }
    v.x0 = Math.min(v.x0, x0); v.y0 = Math.min(v.y0, y0); v.x1 = Math.max(v.x1, x1); v.y1 = Math.max(v.y1, y1);
  }
  seeText(text, size, x, y, align) {
    const w = measure(text, size) + 6;
    const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x - 3;
    this.see(x0, y - size * 0.75, x0 + w, y + size * 0.75);
  }

  // Render the scene at the card's on-screen size (sharp when the camera zooms in) and copy it in.
  drawThree(ctx, now) {
    const S = this.three, T = THREE;
    const m = ctx.getTransform();
    // Sharp when the stage camera or the learner zooms in, but never a huge canvas (a view grown
    // to most of a 4K screen would be 4000+ px wide at 2x).
    let zoom = Math.min(3, Math.max(1, Math.hypot(m.a, m.b)));
    zoom = Math.min(zoom, 3200 / this.vw, 2200 / this.vh);
    const pw = Math.max(16, Math.round(this.vw * zoom)), ph = Math.max(16, Math.round(this.vh * zoom));
    const r = sharedRenderer();
    const c = r.domElement;
    if (c.width !== pw || c.height !== ph) r.setSize(pw, ph, false);
    const pulse = 0.5 + 0.5 * Math.sin(now / 170);
    const dt = this.dt || 0;
    for (const p of this.model.parts) {
      const P = p.three;
      if (!P) continue;
      const k = this.appearOf(p, now);
      P.outer.visible = k > 0.01;
      P.outer.scale.setScalar(Math.max(0.001, k));
      const at = this.center(p);
      if (p.kind === 'pipe') P.outer.position.set(p.explode[0] * this.explodeK, p.explode[1] * this.explodeK, p.explode[2] * this.explodeK);
      else {
        P.outer.position.set(at[0], at[1], at[2]);
        P.outer.quaternion.setFromUnitVectors(S.up, S.v.set(p.dir[0], p.dir[1], p.dir[2]).normalize());
      }
      const glowing = this.glow.has(p);
      // The part being explained brightens a little in its OWN colour (a yellow emissive glow
      // washed real colours to tan and cream, owner 2026-12-07); a ring round it on the canvas
      // (drawPartRing) says which one it is.
      for (const mm of P.mats) {
        if (!('emissiveIntensity' in mm)) continue;
        if (mm.userData.base) continue; // a part that glows by itself (a flame, an LED) keeps its glow
        if (glowing !== !!mm.userData.lit) { mm.emissive.copy(glowing ? mm.color : BLACK); mm.userData.lit = glowing; }
        mm.emissiveIntensity = glowing ? (mm.vertexColors ? 0.06 : 0.12) + 0.1 * pulse : 0;
      }
      if (this.spinning.has(p)) P.inner.rotation[p.spinAxis || 'y'] += dt * (p.kind === 'fan' || p.spinAxis ? 7 : 3);
      if (P.flame) { const f = 1 + 0.12 * Math.sin(now / 45 + p.r * 9) + 0.06 * Math.sin(now / 23); P.flame.scale.set(1 + 0.05 * Math.sin(now / 37), f, 1 + 0.05 * Math.cos(now / 41)); }
      // Cutaway: casings and shells lose the half facing the camera (clip plane in world space).
      const clip = this.cut && p.shell;
      if (clip !== P.clipped) {
        const wedge = this.model.layout === 'nest';
        for (const mm of [...P.mats, ...P.lines]) {
          mm.clippingPlanes = clip ? (wedge ? [S.clip, S.clip2] : [S.clip]) : [];
          mm.clipIntersection = clip && wedge;
          mm.clipShadows = clip; // a cut-away skin casts no shadow over what it opened
          mm.needsUpdate = true;
        }
        P.clipped = clip;
      }
    }
    // A made model's flow is drawn on the canvas instead (drawStream): its small parts made the
    // 3D dots look like scattered glitter (owner's Pi lesson, I-139).
    if (this.flow && S.flow && !this.made) {
      const { path, colors, dots } = this.flow;
      const size = this.R * (this.made ? 0.011 : 0.032);
      dots.forEach((d, i) => {
        const a = alongPath(path, d.d);
        const { u, w } = basis(a.dir);
        const off = a.room;
        const x = a.p[0] + (u[0] * d.ox + w[0] * d.oz) * off, y = a.p[1] + (u[1] * d.ox + w[1] * d.oz) * off, z = a.p[2] + (u[2] * d.ox + w[2] * d.oz) * off;
        const f = d.d / path.length;
        const edge = Math.min(1, f * 8, (1 - f) * 8);
        S.m.makeScale(size * edge, size * edge, size * edge).setPosition(x, y, z);
        S.flow.setMatrixAt(i, S.m);
        const seg = f * (colors.length - 1), j = Math.min(colors.length - 2, Math.floor(seg));
        S.flow.setColorAt(i, new T.Color(lerpHex(colors[j], colors[j + 1], seg - j)));
      });
      S.flow.instanceMatrix.needsUpdate = true;
      if (S.flow.instanceColor) S.flow.instanceColor.needsUpdate = true;
      S.flow.visible = true;
    } else if (S.flow) S.flow.visible = false;
    S.root.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
    this.placeCamera(this.camDist());
    // Made models: true-to-colour tone mapping (bright highlights roll off instead of clipping
    // to white); kit cards keep their flat textbook colours. Programs are cached per setting.
    r.toneMapping = this.made ? T.NeutralToneMapping : T.NoToneMapping;
    this.visibleBox();
    if (this.made) this.fitLight();
    r.render(S.scene, S.camera);
    this.drawFloorShadow(ctx);
    // No card behind it (D-021): a soft dark shadow round the model's outline lifts it off a light
    // page, a faint light rim keeps its dark parts apart from a dark one. Canvas shadows follow
    // the picture's alpha, so they hug the model, not a box.
    const x0 = this.vx - this.vw / 2, y0 = this.vy - this.vh / 2;
    const mr = this.modelRect();
    // A model reaching the edge of its view (zoomed in, or a part popping in) would be cut off
    // in a hard line in mid-air: it fades out there instead.
    const edge = mr && (mr.x0 <= x0 + 2 || mr.y0 <= y0 + 2 || mr.x1 >= x0 + this.vw - 2 || mr.y1 >= y0 + this.vh - 2);
    const img = edge ? this.fadeEdges(c, pw, ph, (28 * pw) / this.vw) : c;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 18, 24, 0.42)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
    ctx.drawImage(img, x0, y0, this.vw, this.vh);
    ctx.shadowColor = 'rgba(255, 255, 255, 0.55)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 0;
    ctx.globalAlpha *= 0.5;
    ctx.drawImage(img, x0, y0, this.vw, this.vh);
    ctx.restore();
    if (mr) this.see(Math.max(x0, mr.x0 - 18), Math.max(y0, mr.y0 - 18), Math.min(x0 + this.vw, mr.x1 + 18), Math.min(y0 + this.vh, mr.y1 + 24));
  }
  // The WebGL picture with its outer band faded to nothing (a 2D copy; only when needed).
  fadeEdges(src, pw, ph, band) {
    const f = (this.fade ||= document.createElement('canvas'));
    if (f.width !== pw || f.height !== ph) { f.width = pw; f.height = ph; }
    const g = f.getContext('2d');
    g.globalCompositeOperation = 'copy';
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    const strip = (x0, y0, x1, y1, rx, ry, rw, rh) => {
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
    };
    strip(0, 0, band, 0, 0, 0, band, ph);
    strip(pw, 0, pw - band, 0, pw - band, 0, band, ph);
    strip(0, 0, 0, band, 0, 0, pw, band);
    strip(0, ph, 0, ph - band, 0, ph - band, pw, band);
    g.globalCompositeOperation = 'source-over';
    return f;
  }
  // The box of the parts on show (world space, S.box / S.mid); hidden parts don't count.
  visibleBox() {
    const S = this.three;
    S.root.updateMatrixWorld(true);
    S.box.makeEmpty();
    S.part ||= new THREE.Box3();
    for (const p of this.model.parts) if (p.three?.outer.visible) S.box.union(S.part.setFromObject(p.three.outer));
    if (!S.box.isEmpty()) S.box.getCenter(S.mid);
  }
  // The model's box on screen (card-local), or null when nothing is on show.
  modelRect() {
    const S = this.three;
    if (!S || S.box.isEmpty()) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      S.p.set(i & 1 ? S.box.max.x : S.box.min.x, i & 2 ? S.box.max.y : S.box.min.y, i & 4 ? S.box.max.z : S.box.min.z).project(S.camera);
      const x = this.vx + (S.p.x * this.vw) / 2, y = this.vy - (S.p.y * this.vh) / 2;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1 };
  }

  // The key light's shadow box follows the model as it turns, opens or pulls apart.
  fitLight() {
    const S = this.three;
    if (S.box.isEmpty()) return;
    const r = Math.max(0.01, S.box.getSize(S.size).length() / 2);
    const cam = S.key.shadow.camera;
    S.key.position.set(-3, 4, 6).normalize().multiplyScalar(r * 3).add(S.mid);
    S.key.target.position.copy(S.mid);
    S.key.target.updateMatrixWorld();
    if (Math.abs(cam.right - r * 1.1) > r * 0.02) {
      cam.left = -r * 1.1; cam.right = r * 1.1; cam.top = r * 1.1; cam.bottom = -r * 1.1;
      cam.near = r * 0.5; cam.far = r * 6;
      cam.updateProjectionMatrix();
      S.key.shadow.normalBias = r * 0.006;
    }
  }

  // A soft oval shadow on the "floor" under the model (drawn in 2D, under the 3D picture), so it
  // stands on the board or the desktop like a product photo instead of hanging in nothing.
  drawFloorShadow(ctx) {
    const S = this.three;
    if (S.box.isEmpty()) return;
    const at = (x, y, z) => { S.p.set(x, y, z).project(S.camera); return [this.vx + (S.p.x * this.vw) / 2, this.vy - (S.p.y * this.vh) / 2]; };
    const [, by] = at(S.mid.x, S.box.min.y, S.mid.z);
    const [lx] = at(S.box.min.x, S.mid.y, S.mid.z), [rx] = at(S.box.max.x, S.mid.y, S.mid.z);
    const [cx] = at(S.mid.x, S.mid.y, S.mid.z);
    const rw = Math.min(this.vw * 0.48, Math.max(30, Math.abs(rx - lx) * 0.5));
    const y = Math.min(this.vy + this.vh / 2 - 12, by + 10), rh = Math.max(6, rw * 0.11);
    if (Math.abs(cx - this.vx) > this.vw / 2 || y < this.vy - this.vh / 2) return; // zoomed past it
    this.see(Math.max(this.vx - this.vw / 2, cx - rw), y - rh, Math.min(this.vx + this.vw / 2, cx + rw), y + rh);
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(1, rh / rw);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rw);
    g.addColorStop(0, 'rgba(40, 36, 28, 0.26)');
    g.addColorStop(0.55, 'rgba(40, 36, 28, 0.1)');
    g.addColorStop(1, 'rgba(40, 36, 28, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, rw, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Glowing balls: a pulsing yellow halo under the 3D picture, showing round the ball (a strong
  // light on the ball would change its colour, and the colour key says what the element is).
  drawHalos(ctx, now) {
    const k = 0.5 + 0.5 * Math.sin(now / 170);
    ctx.fillStyle = `rgba(255, 212, 59, ${0.45 + 0.3 * k})`;
    for (const p of this.glow) {
      if (p.kind !== 'ball' || this.appearOf(p, now) < 0.5) continue;
      const q = this.project(this.center(p)), r = p.r * q.px * q.s;
      ctx.beginPath(); ctx.arc(q.x, q.y, r + 8 + 4 * k, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Without WebGL (or while three.js loads): each part's outline filled, far to near.
  drawFlat(ctx, now) {
    ctx.save();
    ctx.beginPath(); ctx.rect(this.vx - this.vw / 2, this.vy - this.vh / 2, this.vw, this.vh); ctx.clip();
    this.see(this.vx - this.vw / 2, this.vy - this.vh / 2, this.vx + this.vw / 2, this.vy + this.vh / 2);
    const items = [];
    for (const p of this.model.parts) {
      const k = this.appearOf(p, now);
      if (k < 0.05 || (this.cut && p.shell)) continue;
      const c = this.project(this.center(p));
      items.push({ p, z: c.z, c, k });
    }
    items.sort((a, b) => a.z - b.z);
    const k2 = 0.5 + 0.5 * Math.sin(now / 170);
    for (const { p, c, k } of items) {
      const glow = this.glow.has(p);
      ctx.lineWidth = 1.6; ctx.strokeStyle = INK;
      if (p.kind === 'ball') {
        const r = p.r * c.px * c.s * k;
        if (glow) { ctx.fillStyle = `rgba(255, 212, 59, ${0.35 + 0.3 * k2})`; ctx.beginPath(); ctx.arc(c.x, c.y, r + 7 + 3 * k2, 0, Math.PI * 2); ctx.fill(); }
        const g = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.1, c.x, c.y, Math.max(1, r));
        g.addColorStop(0, shadeRgb(p.color, 0.65)); g.addColorStop(0.55, p.color); g.addColorStop(1, shadeRgb(p.color, -0.35));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(1, r), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        continue;
      }
      const pts = partSamples({ ...p, pos: p.cur || p.pos }, this.explodeK).map((q) => this.project(q));
      if (p.kind === 'stick' || p.kind === 'pipe') {
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const [col, wdt] of [[INK, Math.max(3, p.r * c.px * 2 + 2.5)], [shadeRgb(p.color, 0.2), Math.max(1.5, p.r * c.px * 2)]]) {
          ctx.strokeStyle = col; ctx.lineWidth = wdt;
          ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke();
        }
        continue;
      }
      const hull = convexHull(pts.map((q) => [c.x + (q.x - c.x) * k, c.y + (q.y - c.y) * k]));
      if (hull.length < 3) continue;
      ctx.fillStyle = glow ? shadeRgb(p.color, 0.35 + 0.2 * k2) : p.color;
      ctx.beginPath(); hull.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (this.flow) {
      const { path, colors, dots } = this.flow;
      for (const d of dots) {
        const a = alongPath(path, d.d), { u, w } = basis(a.dir);
        const q = this.project([a.p[0] + (u[0] * d.ox + w[0] * d.oz) * a.room, a.p[1] + (u[1] * d.ox + w[1] * d.oz) * a.room, a.p[2] + (u[2] * d.ox + w[2] * d.oz) * a.room]);
        const f = d.d / path.length, seg = f * (colors.length - 1), j = Math.min(colors.length - 2, Math.floor(seg));
        ctx.fillStyle = `#${lerpHex(colors[j], colors[j + 1], seg - j).toString(16).padStart(6, '0')}`;
        ctx.beginPath(); ctx.arc(q.x, q.y, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // Element letters on the balls that face the viewer (a letter on a hidden ball would float on
  // top of the one in front of it).
  drawLetters(ctx, now) {
    const balls = this.model.parts.filter((p) => p.kind === 'ball' && p.letter && this.appearOf(p, now) > 0.6);
    const proj = balls.map((p) => this.project(this.center(p)));
    balls.forEach((p, i) => {
      if (this.big && (p.letter === 'H' || p.letter === 'C')) return;
      const q = proj[i], r = p.r * q.px * q.s;
      for (let j = 0; j < balls.length; j++) {
        if (j === i || proj[j].z <= q.z) continue;
        if (Math.hypot(proj[j].x - q.x, proj[j].y - q.y) < balls[j].r * proj[j].px * proj[j].s * 0.85) return;
      }
      if (r < 7) return;
      drawText(ctx, p.letter, q.x, q.y + 1, { size: Math.max(10, Math.min(18, r * 0.9)), color: lightHex(p.color) ? INK : '#fff', halo: false });
    });
  }

  // Part names down both sides of the view: chips in the part's colour (the reference cutaways),
  // each with a leader to a dot on its part. In a column the names keep their parts' top-to-bottom
  // order, so the leaders do not cross.
  labelText(p) { return p.label.length > this.maxLabel ? `${p.label.slice(0, this.maxLabel - 1)}…` : p.label; }
  partInk(p) {
    const c = p.chip || (p.color && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#868e96');
    return this.glow.has(p) ? '#f76707' : c;
  }
  // Grey, silver and black parts would all get alike grey chips (owner 2026-12-07: "monotone"):
  // such a chip gets a coloured dot, and its leader that colour, one per part (PART_PALETTE, by
  // name, not one already used by another labelled part). The model keeps its real colours.
  partAccent(p) {
    if (this.glow.has(p)) return null;
    const c = this.partInk(p);
    const n = parseInt(c.slice(1), 16);
    if (!(hexSL(n).s < 0.25)) return null;
    if (p.accent == null) {
      const used = new Set(this.model.parts.filter((q) => q !== p && q.accent != null).map((q) => q.accent));
      for (const q of this.model.parts) if (q !== p && q.color && /^#[0-9a-f]{6}$/i.test(q.color)) used.add(parseInt(q.color.slice(1), 16));
      const at = hashSeed(p.id) % PART_PALETTE.length;
      p.accent = PART_PALETTE[at];
      for (let i = 0; i < PART_PALETTE.length; i++) { const v = PART_PALETTE[(at + i) % PART_PALETTE.length]; if (!used.has(v)) { p.accent = v; break; } }
    }
    return `#${p.accent.toString(16).padStart(6, '0')}`;
  }
  drawChipLabel(ctx, it, text, cx, cy, lead, alpha = 1, only = null) {
    const accent = this.partAccent(it.p), color = this.partInk(it.p);
    const [cw, ch] = chipSize(text, LABEL3D, accent);
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (only !== 'chip') drawLeader(ctx, [...lead, [it.a.x, it.a.y]], { color: accent || color, u: 0.8 });
    if (only !== 'leader') drawChip(ctx, text, cx, cy, { color, size: LABEL3D, accent });
    ctx.restore();
    if (alpha > 0.05) this.see(cx - cw / 2 - 3, cy - ch / 2 - 3, cx + cw / 2 + 3, cy + ch / 2 + 4);
  }
  // The part being explained: a turning dashed ring round where it is drawn now (its true colour
  // stays; this replaced the yellow glow).
  drawPartRing(ctx, now) {
    const S = this.three;
    if (!S || !this.glow.size) return;
    S.part ||= new THREE.Box3();
    for (const p of this.glow) {
      if (!p.three?.outer.visible || this.appearOf(p, now) < 0.5) continue;
      S.part.setFromObject(p.three.outer);
      if (S.part.isEmpty()) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        S.p.set(i & 1 ? S.part.max.x : S.part.min.x, i & 2 ? S.part.max.y : S.part.min.y, i & 4 ? S.part.max.z : S.part.min.z).project(S.camera);
        const x = this.vx + (S.p.x * this.vw) / 2, y = this.vy - (S.p.y * this.vh) / 2;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const rx = Math.min(this.vw / 2, Math.max(16, (x1 - x0) / 2 + 10)), ry = Math.min(this.vh / 2, Math.max(14, (y1 - y0) / 2 + 9));
      ctx.save();
      ctx.lineCap = 'round';
      ctx.setLineDash([9, 7]);
      ctx.lineDashOffset = -now / 40;
      const ring = () => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke(); };
      ctx.strokeStyle = 'rgba(10, 12, 16, 0.4)'; ctx.lineWidth = 6; ring();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'; ctx.lineWidth = 4.4; ring();
      ctx.strokeStyle = '#f76707'; ctx.lineWidth = 2.8; ring();
      ctx.restore();
      this.see(cx - rx - 4, cy - ry - 4, cx + rx + 4, cy + ry + 4);
    }
  }
  // Part names that follow their parts (owner 2026-12-07: "while moving the 3D model the names
  // mix up"). Each chip goes on the side of the model nearest its part, in order along that side
  // (label-sides.js), leaders that still cross swap places, and each chip glides to its new spot
  // (smoothed per frame), so turning the model moves the names smoothly. Each leader ends on a
  // point of its part that can be seen (seenPoint).
  // While the learner turns or zooms, the names fade except the one being explained.
  drawLabels(ctx, now) {
    this.drawPartRing(ctx, now);
    const items = this.model.parts
      .filter((p) => p.label && this.appearOf(p, now) > 0.6)
      .map((p) => ({ p, a: this.project(this.anchorOf(p)) }))
      // A part hidden from this side (inside a closed cover, behind the body) has no name with a
      // line into another part, unless it is the one being explained (I-138). (After anchorOf:
      // that is what finds out, every time the view changes.)
      .filter((it) => !(it.p.unseen && !this.glow.has(it.p)))
      // Zoomed in past a part: no name with a line to somewhere off the view.
      .filter((it) => Math.abs(it.a.x - this.vx) < this.vw / 2 - 4 && Math.abs(it.a.y - this.vy) < this.vh / 2 - 4);
    if (!items.length) return;
    if (this.rowLabels() && !this.made) { this.drawRowLabels(ctx, items); return; }
    const dt = Math.min(0.1, this.dt || 1 / 60);
    const L = this.vx - this.vw / 2 + 2, R = this.vx + this.vw / 2 - 2, T = this.vy - this.vh / 2 + 2, B = this.vy + this.vh / 2 - 2;
    const mr = (this.three && this.modelRect()) || { x0: this.vx - 40, y0: this.vy - 30, x1: this.vx + 40, y1: this.vy + 30 };
        const k = this.scale || 1;
    const keep = (this.keepClear || []).map((r) => ({ x0: (r.x - this.x) / k - 6, y0: (r.y - this.y) / k - 6, x1: (r.x + r.w - this.x) / k + 6, y1: (r.y + r.h - this.y) / k + 6 }));
    // 1. Each name on the side of the model nearest its part, in order along that side and spread
    // out (label-sides.js): leaders do not cross, a cluster does not pile up in one spot (I-140).
    items.forEach((it) => {
      it.text = this.labelText(it.p);
      [it.w, it.h] = chipSize(it.text, LABEL3D, this.partAccent(it.p));
      it.prevSide = it.p.lab?.side;
    });
    placeSides(items, mr, { L, T, R, B });
    // 2. Off me and my bubbles, inside the view.
    const clampIt = (it) => { it.x = Math.max(L + it.w / 2, Math.min(R - it.w / 2, it.x)); it.y = Math.max(T + it.h / 2, Math.min(B - it.h / 2, it.y)); };
    const pushOut = (it, o) => {
      const ox = Math.min(it.x + it.w / 2, o.x1) - Math.max(it.x - it.w / 2, o.x0), oy = Math.min(it.y + it.h / 2, o.y1) - Math.max(it.y - it.h / 2, o.y0);
      if (ox <= 0 || oy <= 0) return;
      if (oy <= ox) it.y += it.y < (o.y0 + o.y1) / 2 ? -oy : oy; else it.x += it.x < (o.x0 + o.x1) / 2 ? -ox : ox;
    };
    if (keep.length) for (let n = 0; n < 3; n++) for (const it of items) { for (const o of keep) pushOut(it, o); clampIt(it); }
    // 3. No crossing leaders: two chips whose leaders cross trade places.
    for (let pass = 0; pass < items.length; pass++) {
      let swapped = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const A = items[i], Bi = items[j];
        if (!segsCross(A.x, A.y, A.a.x, A.a.y, Bi.x, Bi.y, Bi.a.x, Bi.a.y)) continue;
        if (segsCross(Bi.x, Bi.y, A.a.x, A.a.y, A.x, A.y, Bi.a.x, Bi.a.y)) continue;
        [A.x, Bi.x] = [Bi.x, A.x]; [A.y, Bi.y] = [Bi.y, A.y]; swapped = true;
      }
      if (!swapped) break;
    }
    // 4. Glide toward the spot; fade while the learner turns or zooms (the explained part stays).
    const busy = this.dragging || Math.abs(this.mag - this.magTo) > 0.01;
    const f = 1 - Math.exp(-dt * 9), fa = 1 - Math.exp(-dt * (busy ? 10 : 5));
    const order = [];
    for (const it of items) {
      const st = (it.p.lab ||= { x: it.x, y: it.y, a: 0 });
      st.side = it.side;
      if (now - (st.seen || 0) > 400) { st.x = it.x; st.y = it.y; } // (re)appearing: no glide in from afar
      st.seen = now;
      st.x += (it.x - st.x) * f; st.y += (it.y - st.y) * f;
      st.a += ((busy && !this.glow.has(it.p) ? 0.12 : 1) - st.a) * fa;
      order.push({ it, st });
    }
    // The explained part's name last, on top.
    order.sort((a, b) => (this.glow.has(a.it.p) ? 1 : 0) - (this.glow.has(b.it.p) ? 1 : 0));
    // All leaders first, then all chips: a leader never runs over another part's name.
    for (const { it, st } of order) this.drawChipLabel(ctx, it, it.text, st.x, st.y, [[st.x, st.y]], Math.min(1, st.a), 'leader');
    for (const { it, st } of order) this.drawChipLabel(ctx, it, it.text, st.x, st.y, [[st.x, st.y]], Math.min(1, st.a), 'chip');
    if (busy || order.some(({ it, st }) => Math.abs(st.a - 1) > 0.02 || Math.hypot(st.x - it.x, st.y - it.y) > 0.5)) this.labelsMoving = now;
  }

  // Where a part's name goes so that neither the name nor its leader line lies on a stickman or
  // a speech bubble (keepClear, set by the stage each frame) or on a name already placed. Tries
  // the planned spot, then just beside or above/below whatever is in the way; keeps the planned
  // spot when nothing better is free. end(x, y): where the leader leaves the name.
  clearSpot(x, y, tw, align, a, end, placed) {
    const k = this.scale || 1;
    const keep = (this.keepClear || []).map((r) => ({ x0: (r.x - this.x) / k - 6, y0: (r.y - this.y) / k - 6, x1: (r.x + r.w - this.x) / k + 6, y1: (r.y + r.h - this.y) / k + 6 }));
    const box = (cx, cy) => {
      const x0 = align === 'center' ? cx - tw / 2 : align === 'right' ? cx - tw : cx;
      return { x0: x0 - 2, y0: cy - CHIP_H / 2 - 1, x1: x0 + tw + 2, y1: cy + CHIP_H / 2 + 1 }; // chips ROW apart in a column do not touch
    };
    const hits = (r, o) => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0;
    const blockedBy = (cx, cy) => {
      const b = box(cx, cy), [ex, ey] = end(cx, cy);
      return [...keep.filter((o) => hits(b, o) || segHitsRect(ex, ey, a.x, a.y, o)), ...placed.filter((o) => hits(b, o))];
    };
    const first = blockedBy(x, y);
    let best = [x, y];
    if (first.length) {
      const L = this.vx - this.vw / 2 + 2, R = this.vx + this.vw / 2 - 2, T = this.vy - this.vh / 2 + 8, B = this.vy + this.vh / 2 - 8;
      const xs = [], ys = [];
      for (const o of first) {
        if (align === 'right') xs.push(o.x0 - 4, o.x1 + tw + 4);
        else if (align === 'left') xs.push(o.x1 + 4, o.x0 - tw - 4);
        else xs.push(o.x0 - tw / 2 - 4, o.x1 + tw / 2 + 4);
        ys.push(o.y0 - CHIP_H / 2 - 3, o.y1 + CHIP_H / 2 + 3);
      }
      const cands = [...xs.map((cx) => [cx, y]), ...ys.map((cy) => [x, cy]), ...xs.flatMap((cx) => ys.map((cy) => [cx, cy]))]
        .filter(([cx, cy]) => { const b = box(cx, cy); return b.x0 >= L && b.x1 <= R && cy >= T && cy <= B; })
        .sort((p, q) => Math.abs(p[0] - x) + 2 * Math.abs(p[1] - y) - Math.abs(q[0] - x) - 2 * Math.abs(q[1] - y));
      best = cands.find(([cx, cy]) => !blockedBy(cx, cy).length) || best;
    }
    placed.push(box(...best));
    return best;
  }

  // A model in a row (an engine): names above and below, each over its part, alternating, the way
  // a textbook labels a cutaway. A name that would overlap its neighbour moves to the outer row.
  drawRowLabels(ctx, items) {
    const t0 = this.vy - this.vh / 2 + CHIP_H / 2 + 2, b0 = this.vy + this.vh / 2 - CHIP_H / 2 - 2;
    const rows = [t0, t0 + ROW, b0 - ROW, b0];
    const ends = [-Infinity, -Infinity, -Infinity, -Infinity];
    const half = this.vw / 2 - 4;
    const placed = [];
    items.sort((a, b) => a.a.x - b.a.x);
    items.forEach((it, i) => {
      const text = this.labelText(it.p);
      const tw = chipSize(text, LABEL3D)[0];
      let x = Math.max(this.vx - half + tw / 2, Math.min(this.vx + half - tw / 2, it.a.x));
      // Above for even, below for odd; the inner row first, the outer one if it is taken. All
      // taken: the row with the most room, the name moved along past its neighbour.
      const order = i % 2 === 0 ? [1, 0, 2, 3] : [2, 3, 1, 0];
      let row = order.find((r) => x - tw / 2 > ends[r] + 6);
      if (row == null) {
        row = order.reduce((best, r) => (ends[r] < ends[best] ? r : best), order[0]);
        x = Math.min(this.vx + half - tw / 2, ends[row] + 8 + tw / 2);
      }
      ends[row] = x + tw / 2;
      const toward = row <= 1 ? CHIP_H / 2 : -CHIP_H / 2;
      const [lx, y] = this.clearSpot(x, rows[row], tw, 'center', it.a, (cx, cy) => [cx, cy + toward], placed);
      this.drawChipLabel(ctx, it, text, lx, y, [[lx, y + toward]]);
    });
  }

  drawAngle(ctx) {
    const [A, B, C] = this.angle;
    const o = this.project(this.center(B)), p = this.project(this.center(A)), q = this.project(this.center(C));
    const t0 = Math.atan2(p.y - o.y, p.x - o.x), t1 = Math.atan2(q.y - o.y, q.x - o.x);
    let d = t1 - t0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const r = Math.min(Math.hypot(p.x - o.x, p.y - o.y), Math.hypot(q.x - o.x, q.y - o.y)) * 0.55;
    ctx.save();
    ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(o.x, o.y, r, t0, t0 + d, d < 0); ctx.stroke();
    ctx.restore();
    // The true 3D angle, not the angle it looks on screen.
    const u = norm(sub3(this.center(A), this.center(B))), v = norm(sub3(this.center(C), this.center(B)));
    const deg = (Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) * 180) / Math.PI;
    const mid = t0 + d / 2;
    drawText(ctx, `${Math.round(deg * 2) / 2}°`, o.x + Math.cos(mid) * (r + 22), o.y + Math.sin(mid) * (r + 22), { size: 17, color: '#c2410c' });
  }
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// Is point p within 5 px of the segment a-b (a dot sitting on another part's leader)?
function near(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) < 5;
}

// Do the segments a-b and c-d cross (properly, not just touch at an end)?
function segsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return o(ax, ay, bx, by, cx, cy) * o(ax, ay, bx, by, dx, dy) < 0 && o(cx, cy, dx, dy, ax, ay) * o(cx, cy, dx, dy, bx, by) < 0;
}

// Does the segment (x0,y0)-(x1,y1) cross the rect { x0, y0, x1, y1 }? (Liang-Barsky clipping.)
function segHitsRect(x0, y0, x1, y1, r) {
  const dx = x1 - x0, dy = y1 - y0;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, x0 - r.x0], [dx, r.x1 - x0], [-dy, y0 - r.y0], [dy, r.y1 - y0]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 <= t1;
}

// Convex hull of 2D points (monotone chain).
function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
