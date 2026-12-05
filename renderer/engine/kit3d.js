// The 3D building kit (I-80, D-017): what a 3D card is made of, as plain data and maths (no browser,
// no three.js; tested in Node by kit3d.test.mjs). Claude describes a machine, organ or structure as
// simple parts in a simple layout, and never writes 3D coordinates:
//
//   model3d jet layout=axis label="jet engine"
//   part3d jet fan kind=fan label="fan"
//   part3d jet compressor kind=fan stages=5 r=0.7 label="compressor"
//
// Layouts place the parts:
//   axis   one after another along a line, all facing along it (jet engine, rocket, syringe, battery)
//   row    side by side, upright (a comparison, a set of objects)
//   nest   one inside another round a centre (Earth's layers, an eye, a cell, an atom's shells)
//   ring   round a circle, pointing outwards (cylinders of a radial engine, petals)
//   free   each part at="x,y,z" (anything else; also how molecules are placed)
// A part can sit inside= another (same centre), and casing / shaft parts span the whole axis.
// card3d.js turns the parts into three.js meshes and draws the card.

// Defaults per kind. r = radius, len = length along the part's axis (units: the model's own; a
// typical part is about 1 across).
export const KINDS = {
  ball: { r: 0.4 },
  cylinder: { r: 0.6, len: 0.6 },
  disc: { r: 0.8, len: 0.08 },
  rod: { r: 0.06, len: 1 },
  shaft: { r: 0.07, span: true },
  tube: { r: 0.8, len: 1, hollow: true },
  casing: { r: 0, span: true, hollow: true, shell: true },
  cone: { r: 0.8, r2: 0.45, len: 0.8, hollow: true },
  flame: { r: 0.3, len: 0.7 },
  fan: { r: 0.9, len: 0.28, blades: 14, stages: 1 },
  ring: { r: 0.6, thick: 0.12, len: 0.3 },
  box: { len: 0.8, wid: 0.8, dep: 0.8 },
  gear: { r: 0.6, len: 0.2, teeth: 12 },
  coil: { r: 0.35, len: 1, turns: 6 },
  shell: { r: 1, shell: true },
  pipe: { r: 0.08 },
  stick: { r: 0.08 }, // a straight bar between two points (molecule bonds)
};
// Other words Claude may use for a kind.
const ALIAS = {
  sphere: 'ball', atom: 'ball', blades: 'fan', propeller: 'fan', rotor: 'fan', turbine: 'fan', compressor: 'fan',
  torus: 'ring', donut: 'ring', combustor: 'ring', cube: 'box', block: 'box', plate: 'box', wheel: 'disc',
  cap: 'disc', spring: 'coil', helix: 'coil', axle: 'shaft', layer: 'shell', nozzle: 'cone', funnel: 'cone',
  fire: 'flame', exhaust: 'flame', case: 'casing', housing: 'casing', hose: 'pipe', wire: 'pipe', can: 'cylinder', drum: 'cylinder',
};
export const kindOf = (k) => { const t = String(k || '').toLowerCase(); return KINDS[t] ? t : ALIAS[t] || null; };

// Colours parts get when Claude names none: distinct, light enough to read ink on, so each part is
// told apart. Casing, shaft and flame have their own.
const PALETTE = ['#74c0fc', '#ffd43b', '#ff8787', '#8ce99a', '#b197fc', '#ffa94d', '#63e6be', '#f783ac'];
const KIND_COLOR = { casing: '#dee2e6', shaft: '#495057', flame: '#ff922b', rod: '#868e96' };
export const COLORS = {
  blue: '#4dabf7', red: '#fa5252', orange: '#ff922b', yellow: '#ffd43b', green: '#51cf66', purple: '#9775fa',
  pink: '#f783ac', cyan: '#3bc9db', teal: '#20c997', grey: '#adb5bd', gray: '#adb5bd', white: '#f8f9fa',
  black: '#343a40', brown: '#a0522d', silver: '#ced4da', gold: '#fab005', metal: '#adb5bd', steel: '#adb5bd',
  darkblue: '#1c7ed6', darkred: '#c92a2a', lightblue: '#a5d8ff',
};
export function colorHex(c, fallback = null) {
  if (c == null || c === '') return fallback;
  const t = String(c).trim().toLowerCase().replace(/[\s_-]/g, '');
  if (COLORS[t]) return COLORS[t];
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`;
  return fallback;
}

const num = (v, d) => { const x = Number.parseFloat(v); return Number.isFinite(x) ? x : d; };
const vec = (v) => {
  const m = String(v ?? '').match(/-?\d+(?:\.\d+)?/g);
  return m && m.length >= 2 ? [Number(m[0]), Number(m[1]), Number(m[2] ?? 0)] : null;
};

// A part line's fields -> a part. Unknown kinds become a plain cylinder (with a warning from the
// caller), so a lesson never breaks on a kind the kit lacks.
export function makePart(step, index = 0) {
  const kind = kindOf(step.kind ?? step.shape) || 'cylinder';
  const d = KINDS[kind];
  const size = Math.max(0.1, Math.min(4, num(step.size, 1)));
  const p = {
    id: String(step.name ?? step.part ?? step.id ?? `${kind}${index + 1}`),
    kind,
    known: !!kindOf(step.kind ?? step.shape),
    label: step.label != null ? String(step.label) : '',
    r: num(step.r ?? step.radius, d.r ?? 0.5) * size,
    r2: num(step.r2 ?? step.end, d.r2 ?? (d.r ?? 0.5) * 0.55) * size,
    len: num(step.len ?? step.length, d.len ?? 0.5) * size,
    wid: num(step.wid ?? step.width, d.wid ?? 0.8) * size,
    dep: num(step.dep ?? step.depth, d.dep ?? 0.8) * size,
    thick: num(step.thick, d.thick ?? 0.12) * size,
    blades: Math.max(2, Math.min(40, Math.round(num(step.blades, d.blades ?? 12)))),
    stages: Math.max(1, Math.min(12, Math.round(num(step.stages, d.stages ?? 1)))),
    teeth: Math.max(6, Math.min(40, Math.round(num(step.teeth, d.teeth ?? 12)))),
    turns: Math.max(1, Math.min(30, num(step.turns, d.turns ?? 6))),
    hollow: step.solid != null ? !/^(1|on|yes|true)$/i.test(String(step.solid)) : !!d.hollow,
    shell: step.shell != null ? /^(1|on|yes|true)$/i.test(String(step.shell)) : !!d.shell,
    span: !!d.span,
    color: colorHex(step.color, KIND_COLOR[kind] || PALETTE[index % PALETTE.length]),
    inside: step.inside != null ? String(step.inside) : null,
    from: step.from != null ? String(step.from) : null,
    to: step.to != null ? String(step.to) : null,
    at: vec(step.at),
    axis: step.axis != null ? axisVec(step.axis) : null,
    gap: num(step.gap, null),
    // filled by layoutModel:
    pos: [0, 0, 0], dir: [1, 0, 0], explode: [0, 0, 0],
  };
  // A stage of blades is about a third of the radius deep: a compressor of 5 stages is longer.
  if (kind === 'fan' && step.len == null && step.length == null) p.len = Math.max(p.len, p.stages * 0.16 * size);
  if (kind === 'ball') p.len = p.r * 2;
  if (kind === 'shell') p.len = p.r * 2;
  if (kind === 'ring') p.len = Math.max(p.len, p.thick * 2);
  return p;
}
function axisVec(a) {
  const t = String(a).toLowerCase();
  if (t === 'x') return [1, 0, 0];
  if (t === 'y' || t === 'up') return [0, 1, 0];
  if (t === 'z') return [0, 0, 1];
  const v = vec(a);
  return v ? norm(v) : null;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// An orthonormal frame whose second vector is `dir`: local (x, y, z) -> x·u + y·dir + z·w.
export function basis(dir) {
  const a = norm(dir);
  const ref = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(ref, a));
  const w = cross(u, a);
  return { u, a, w };
}
export const toWorld = (pt, part) => {
  const { u, a, w } = basis(part.dir);
  return add(part.pos, add(add(mul(u, pt[0]), mul(a, pt[1])), mul(w, pt[2])));
};

// How far a part reaches from its centre (for fitting the camera and the axis spacing).
export function partReach(p) {
  if (p.kind === 'mesh') return p.reach; // a part the AI built (card3d.js addMadePart)
  if (p.kind === 'ball' || p.kind === 'shell') return p.r;
  if (p.kind === 'box') return Math.hypot(p.len, p.wid, p.dep) / 2;
  if (p.kind === 'pipe' && p.points) return 0;
  const r = p.kind === 'ring' ? p.r + p.thick : Math.max(p.r, p.kind === 'cone' ? p.r2 : 0);
  return Math.hypot(r, p.len / 2);
}
const across = (p) => (p.kind === 'ring' ? p.r + p.thick : p.kind === 'box' ? Math.max(p.wid, p.dep) / 2 : p.kind === 'cone' ? Math.max(p.r, p.r2) : p.r);

// Place every part (sets pos, dir, explode; casing/shaft lengths; pipe points). Re-run after each
// added part: the whole model re-centres, and card3d.js glides the parts to their new places.
export function layoutModel(model) {
  const parts = model.parts;
  const layout = model.layout || 'axis';
  const byId = new Map(parts.map((p) => [p.id.toLowerCase(), p]));
  const ref = (id) => (id ? byId.get(String(id).toLowerCase()) : null);
  const placed = parts.filter((p) => !p.at && !ref(p.inside) && !p.span && p.kind !== 'pipe' && p.kind !== 'stick');
  if (layout === 'axis' || layout === 'row') {
    const along = layout === 'axis';
    const ext = (p) => (along ? p.len : 2 * across(p));
    const gaps = placed.map((p, i) => (i === 0 ? 0 : p.gap ?? (along ? 0.06 : 0.35)));
    const total = placed.reduce((s, p, i) => s + ext(p) + gaps[i], 0);
    let x = -total / 2;
    placed.forEach((p, i) => {
      x += gaps[i];
      p.pos = [x + ext(p) / 2, 0, 0];
      p.dir = p.axis || (along ? [1, 0, 0] : [0, 1, 0]);
      p.explode = [p.pos[0] * (along ? 0.55 : 0.35), 0, 0];
      x += ext(p);
    });
  } else if (layout === 'nest') {
    placed.forEach((p, i) => {
      p.pos = [0, 0, 0];
      p.dir = p.axis || [0, 1, 0];
      p.explode = [i * 0.45 * (parts[0]?.r || 1), 0, 0];
    });
  } else if (layout === 'ring') {
    const n = placed.length;
    const biggest = Math.max(0.2, ...placed.map((p) => partReach(p)));
    const R = Math.max(biggest * 1.6, (n * biggest * 2.2) / (2 * Math.PI));
    placed.forEach((p, i) => {
      const t = (i / n) * Math.PI * 2;
      const out = [0, Math.cos(t), Math.sin(t)];
      p.pos = mul(out, R);
      p.dir = p.axis || out;
      p.explode = mul(out, R * 0.4);
    });
  } else {
    placed.forEach((p, i) => { p.pos = [i * 1.2, 0, 0]; p.dir = p.axis || [1, 0, 0]; p.explode = [0, 0, 0]; });
  }
  for (const p of parts) {
    if (p.at) { p.pos = [...p.at]; p.dir = p.axis || p.dir || [1, 0, 0]; }
  }
  for (const p of parts) {
    const host = ref(p.inside);
    if (host && host !== p) { p.pos = [...host.pos]; p.dir = p.axis || host.dir; p.explode = [...host.explode]; }
  }
  // Casing and shaft: along the whole line of parts (or from= to= two parts).
  const line = placed.length ? placed : parts.filter((p) => !p.span);
  for (const p of parts.filter((q) => q.span)) {
    const a = ref(p.from) || line[0], b = ref(p.to) || line[line.length - 1];
    const dir = layout === 'axis' || layout === 'row' ? [1, 0, 0] : [0, 1, 0];
    p.dir = p.axis || dir;
    if (!a || !b) { p.pos = [0, 0, 0]; p.len = 1; continue; }
    const lo = Math.min(a.pos[0] - a.len / 2, b.pos[0] - b.len / 2), hi = Math.max(a.pos[0] + a.len / 2, b.pos[0] + b.len / 2);
    p.pos = [(lo + hi) / 2, 0, 0];
    p.len = Math.max(0.1, hi - lo) + (p.kind === 'casing' ? 0.04 : 0.3);
    if (p.kind === 'casing' && !(p.r > 0)) p.r = Math.max(0.3, ...line.map((q) => across(q))) * 1.08;
    const tall = Math.max(0.3, ...line.map((q) => across(q)));
    p.explode = p.kind === 'casing' ? [0, tall * 1.9, 0] : [0, -tall * 1.4, 0];
  }
  // Pipes: a gentle arc from one part to another.
  for (const p of parts.filter((q) => q.kind === 'pipe')) {
    const a = ref(p.from), b = ref(p.to);
    if (!a || !b) { p.points = null; continue; }
    const A = a.pos, B = b.pos, mid = mul(add(A, B), 0.5);
    const lift = Math.max(across(a), across(b)) + 0.25;
    const C = add(mid, [0, lift, 0]);
    p.points = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, s = 1 - t;
      p.points.push(add(add(mul(A, s * s), mul(C, 2 * s * t)), mul(B, t * t)));
    }
    p.pos = mid; p.dir = [1, 0, 0]; p.explode = [0, lift * 0.5, 0];
  }
  return modelRadius(model, 1);
}

// Radius of the whole model round its centre, with parts pulled apart by `explodeK` (0..1).
export function modelRadius(model, explodeK = 0) {
  let R = 0.5;
  for (const p of model.parts) {
    const c = add(p.pos, mul(p.explode, explodeK));
    if (p.kind === 'pipe' && p.points) { for (const q of p.points) R = Math.max(R, len3(add(q, mul(p.explode, explodeK))) + p.r); continue; }
    if (p.kind === 'stick' && p.from3 && p.to3) { R = Math.max(R, len3(p.from3) + p.r, len3(p.to3) + p.r); continue; }
    R = Math.max(R, len3(c) + partReach(p));
  }
  return R;
}

// Points on a part's surface (world, explode applied), for the flat fallback and labels.
export function partSamples(p, explodeK = 0) {
  const off = mul(p.explode, explodeK);
  const at = (pt) => add(toWorld(pt, p), off);
  const ring = (y, r, n = 14) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; return at([Math.cos(t) * r, y, Math.sin(t) * r]); });
  switch (p.kind) {
    case 'box': {
      const out = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) out.push(at([(x * p.wid) / 2, (y * p.len) / 2, (z * p.dep) / 2]));
      return out;
    }
    case 'cone': return [...ring(-p.len / 2, p.r), ...ring(p.len / 2, p.r2)];
    case 'flame': return [...ring(-p.len / 2, p.r), at([0, p.len / 2, 0])];
    case 'ring': return [...ring(-p.thick, p.r + p.thick, 20), ...ring(p.thick, p.r + p.thick, 20)];
    case 'pipe': return (p.points || []).map((q) => add(q, off));
    case 'stick': return [p.from3, p.to3].filter(Boolean);
    case 'mesh': return (p.samples || [[0, 0, 0]]).map((q) => add(add(p.pos, q), off));
    default: return [...ring(-p.len / 2, p.r), ...ring(p.len / 2, p.r)];
  }
}

// The path a flow takes: through the named parts' centres, or along the whole axis (flow=on).
// Each point has the room there (how far from the line particles may stray).
export function flowPath(model, names) {
  const parts = model.parts;
  const byId = new Map(parts.map((p) => [p.id.toLowerCase(), p]));
  let stops = [];
  const list = Array.isArray(names) ? names : String(names || '').split(/[\s,;>]+|->|→/).filter(Boolean);
  const all = list.length === 0 || (list.length === 1 && /^(on|yes|true|1|all)$/i.test(list[0]));
  if (all) {
    const line = parts.filter((p) => !p.span && p.kind !== 'pipe' && p.kind !== 'stick' && !p.inside).sort((a, b) => a.pos[0] - b.pos[0]);
    if (!line.length) return null;
    const first = line[0], last = line[line.length - 1];
    stops.push({ p: [first.pos[0] - first.len / 2 - 0.35, first.pos[1], first.pos[2]], room: across(first) * 0.5 });
    for (const q of line) stops.push({ p: [...q.pos], room: across(q) * 0.5, part: q });
    stops.push({ p: [last.pos[0] + last.len / 2 + 0.5, last.pos[1], last.pos[2]], room: across(last) * 0.45 });
  } else {
    for (const n of list) {
      const q = byId.get(n.toLowerCase());
      if (q) stops.push({ p: q.kind === 'pipe' && q.points ? q.points[8] : [...q.pos], room: (q.kind === 'pipe' ? q.r : across(q)) * 0.5, part: q });
    }
  }
  if (stops.length < 2) return null;
  // Cumulative length along the path, for moving particles at an even speed.
  let L = 0;
  stops = stops.map((s, i) => { if (i) L += len3(sub(s.p, stops[i - 1].p)); return { ...s, at: L }; });
  return { stops, length: L };
}

// A flow along given points (a route the AI drew through its own model), smoothed into a curve.
export function pointsPath(points, room) {
  const pts = smooth3(points);
  if (pts.length < 2) return null;
  let L = 0;
  const stops = pts.map((p, i) => { if (i) L += len3(sub(p, pts[i - 1])); return { p, room, at: L }; });
  return { stops, length: L };
}
// Catmull-Rom through the points, 8 steps a stretch: particles glide round bends, not corners.
export function smooth3(points, steps = 8) {
  if (points.length < 3) return points.map((p) => [...p]);
  const out = [];
  const P = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push([...points[points.length - 1]]);
  return out;
}

// Point and room at distance d along a flow path.
export function alongPath(path, d) {
  const s = path.stops;
  if (d <= 0) return { p: s[0].p, room: s[0].room, dir: norm(sub(s[1].p, s[0].p)) };
  for (let i = 1; i < s.length; i++) {
    if (d <= s[i].at) {
      const t = (d - s[i - 1].at) / Math.max(1e-6, s[i].at - s[i - 1].at);
      return { p: add(s[i - 1].p, mul(sub(s[i].p, s[i - 1].p), t)), room: s[i - 1].room + (s[i].room - s[i - 1].room) * t, dir: norm(sub(s[i].p, s[i - 1].p)) };
    }
  }
  const n = s.length - 1;
  return { p: s[n].p, room: s[n].room, dir: norm(sub(s[n].p, s[n - 1].p)) };
}
