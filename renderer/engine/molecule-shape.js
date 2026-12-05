// The 3D shape of a molecule from its atoms and bonds, worked out the way chemistry classes teach
// it (VSEPR): bonds are springs of the right length, and the electron pairs round each atom push
// apart, lone pairs harder than bonds. That bends water to ~104°, makes methane a tetrahedron,
// CO2 a straight line and benzene a flat hexagon. Pure maths, no browser: tested in Node
// (renderer/engine/molecule-shape.test.mjs). The card that draws it is molecule.js.

function hash(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

// Colours are the usual school (CPK) colours; rc = covalent radius (Å, sets bond lengths);
// r = drawn ball radius (Å); ve = valence electrons (lone pairs = what is not used in bonds).
export const ELEMENTS = {
  H: { name: 'hydrogen', color: '#f1f3f5', rc: 0.31, r: 0.27, ve: 1 },
  C: { name: 'carbon', color: '#495057', rc: 0.76, r: 0.4, ve: 4 },
  N: { name: 'nitrogen', color: '#3b5bdb', rc: 0.71, r: 0.39, ve: 5 },
  O: { name: 'oxygen', color: '#e03131', rc: 0.66, r: 0.38, ve: 6 },
  F: { name: 'fluorine', color: '#94d82d', rc: 0.57, r: 0.36, ve: 7 },
  Cl: { name: 'chlorine', color: '#2f9e44', rc: 1.02, r: 0.5, ve: 7 },
  Br: { name: 'bromine', color: '#a5292a', rc: 1.2, r: 0.54, ve: 7 },
  I: { name: 'iodine', color: '#7048e8', rc: 1.39, r: 0.58, ve: 7 },
  S: { name: 'sulfur', color: '#fcc419', rc: 1.05, r: 0.5, ve: 6 },
  P: { name: 'phosphorus', color: '#fd7e14', rc: 1.07, r: 0.5, ve: 5 },
  B: { name: 'boron', color: '#ffa8a8', rc: 0.84, r: 0.42, ve: 3 },
  Si: { name: 'silicon', color: '#ced4da', rc: 1.11, r: 0.5, ve: 4 },
  Na: { name: 'sodium', color: '#9775fa', rc: 1.66, r: 0.6, ve: 0 },
  K: { name: 'potassium', color: '#7950f2', rc: 2.03, r: 0.66, ve: 0 },
  Mg: { name: 'magnesium', color: '#20c997', rc: 1.41, r: 0.56, ve: 0 },
  Ca: { name: 'calcium', color: '#868e96', rc: 1.76, r: 0.6, ve: 0 },
  Fe: { name: 'iron', color: '#e8590c', rc: 1.32, r: 0.55, ve: 0 },
};

// Common molecules: just atoms and bonds (the shape is worked out). Names and formulas both work.
const LIB = [
  [['water', 'h2o'], 'O H H', '1-2 1-3'],
  [['carbon dioxide', 'co2'], 'C O O', '1=2 1=3'],
  [['methane', 'ch4'], 'C H H H H', '1-2 1-3 1-4 1-5'],
  [['ammonia', 'nh3'], 'N H H H', '1-2 1-3 1-4'],
  [['oxygen', 'o2', 'oxygen gas'], 'O O', '1=2'],
  [['nitrogen', 'n2', 'nitrogen gas'], 'N N', '1#2'],
  [['hydrogen', 'h2', 'hydrogen gas'], 'H H', '1-2'],
  [['chlorine', 'cl2', 'chlorine gas'], 'Cl Cl', '1-2'],
  [['hydrogen chloride', 'hcl', 'hydrochloric acid'], 'H Cl', '1-2'],
  [['carbon monoxide', 'co'], 'C O', '1#2'],
  [['ozone', 'o3'], 'O O O', '1=2 2-3'],
  [['hydrogen peroxide', 'h2o2'], 'O O H H', '1-2 1-3 2-4'],
  [['ethane', 'c2h6'], 'C C H H H H H H', '1-2 1-3 1-4 1-5 2-6 2-7 2-8'],
  [['ethene', 'ethylene', 'c2h4'], 'C C H H H H', '1=2 1-3 1-4 2-5 2-6'],
  [['ethyne', 'acetylene', 'c2h2'], 'C C H H', '1#2 1-3 2-4'],
  [['methanol', 'ch3oh'], 'C O H H H H', '1-2 1-3 1-4 1-5 2-6'],
  [['ethanol', 'alcohol', 'c2h5oh', 'c2h6o'], 'C C O H H H H H H', '1-2 2-3 1-4 1-5 1-6 2-7 2-8 3-9'],
  [['formaldehyde', 'methanal', 'ch2o'], 'C O H H', '1=2 1-3 1-4'],
  [['acetic acid', 'ethanoic acid', 'vinegar', 'ch3cooh'], 'C C O O H H H H', '1-2 2=3 2-4 4-5 1-6 1-7 1-8'],
  [['benzene', 'c6h6'], 'C C C C C C H H H H H H', '1=2 2-3 3=4 4-5 5=6 6-1 1-7 2-8 3-9 4-10 5-11 6-12'],
  [['sulfuric acid', 'h2so4'], 'S O O O O H H', '1=2 1=3 1-4 1-5 4-6 5-7'],
  [['urea', 'ch4n2o'], 'C O N N H H H H', '1=2 1-3 1-4 3-5 3-6 4-7 4-8'],
  [['glycine', 'c2h5no2'], 'N C C O O H H H H H', '1-2 2-3 3=4 3-5 5-6 1-7 1-8 2-9 2-10'],
  [['hydrogen cyanide', 'hcn'], 'H C N', '1-2 2#3'],
  [['sulfur dioxide', 'so2'], 'S O O', '1=2 1=3'],
  [['glucose', 'c6h12o6'], 'C C C C C O C O O O O O H H H H H H H H H H H H',
    '1-2 2-3 3-4 4-5 5-6 6-1 5-7 1-8 2-9 3-10 4-11 7-12 1-13 2-14 3-15 4-16 5-17 7-18 7-19 8-20 9-21 10-22 11-23 12-24'],
];
const SUB = '₀₁₂₃₄₅₆₇₈₉';
// "C6H12O6" -> "C₆H₁₂O₆"
export const prettyFormula = (f) => String(f).replace(/\d/g, (d) => SUB[d]);
export function formulaOf(atoms) {
  const n = {};
  for (const a of atoms) n[a] = (n[a] || 0) + 1;
  const order = Object.keys(n).sort((a, b) => (a === 'C' ? -1 : b === 'C' ? 1 : a === 'H' ? -1 : b === 'H' ? 1 : a.localeCompare(b)));
  return order.map((e) => e + (n[e] > 1 ? n[e] : '')).join('');
}

export function findMolecule(name) {
  const k = String(name || '').trim().toLowerCase().replace(/[₀-₉]/g, (d) => SUB.indexOf(d));
  const hit = LIB.find(([names]) => names.includes(k));
  return hit ? { name: hit[0][0], atoms: hit[1], bonds: hit[2] } : null;
}

// "C O O" + "1=2 1=3" (or "C1=O1 C1=O2") -> { atoms: [{ el, id }], bonds: [{ a, b, order }] }
export function parseTopology(atomsText, bondsText) {
  const els = String(atomsText || '').split(/[\s,;]+/).filter(Boolean).map((t) => t.replace(/^([a-z])/, (c) => c.toUpperCase()).replace(/\d+$/, ''));
  if (!els.length || els.length > 40 || els.some((e) => !ELEMENTS[e])) return null;
  const count = {};
  const atoms = els.map((el) => { count[el] = (count[el] || 0) + 1; return { el, id: `${el}${count[el]}` }; });
  const ref = (t) => {
    if (/^\d+$/.test(t)) { const i = Number(t) - 1; return i >= 0 && i < atoms.length ? i : -1; }
    return atoms.findIndex((a) => a.id.toLowerCase() === t.toLowerCase());
  };
  const bonds = [];
  for (const t of String(bondsText || '').split(/[\s,;]+/).filter(Boolean)) {
    const m = t.match(/^([A-Za-z]*\d+)([-=#~:])([A-Za-z]*\d+)$/);
    if (!m) continue;
    const a = ref(m[1]), b = ref(m[3]);
    if (a < 0 || b < 0 || a === b || bonds.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) continue;
    bonds.push({ a, b, order: m[2] === '=' ? 2 : m[2] === '#' ? 3 : 1 });
  }
  return { atoms, bonds };
}

// ---- the shape (VSEPR by relaxation) -------------------------------------------------------
const v = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
};
v.norm = (a) => { const l = v.len(a) || 1e-9; return [a[0] / l, a[1] / l, a[2] / l]; };
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// The textbook angle between two bonds of an atom, from how many electron domains it has (bonds
// plus lone pairs) and how many of them are lone pairs (lone pairs squeeze the bonds together).
function idealAngle(domains, lone) {
  if (domains <= 2) return 180;
  if (domains === 3) return lone ? 117 : 120;
  if (domains === 4) return [109.5, 107, 104.5][lone] ?? 104.5;
  return 90; // 5 or 6 domains: at least a right angle apart (a minimum, see below)
}

// Positions (Å) for every atom, centred, turned so the molecule shows its widest face.
// Distance geometry: each bond wants its length, each pair of bonds on one atom wants the
// textbook angle between them (as the distance between their ends); double bonds keep their
// neighbours in one plane; atoms far apart in the molecule do not overlap. Relaxed from a few
// starts; the best fit wins.
export function shape({ atoms, bonds }) {
  const n = atoms.length;
  const nb = atoms.map(() => []);
  const used = atoms.map(() => 0);
  for (const b of bonds) { nb[b.a].push(b.b); nb[b.b].push(b.a); used[b.a] += b.order; used[b.b] += b.order; }
  const blen = (b) => (ELEMENTS[atoms[b.a].el].rc + ELEMENTS[atoms[b.b].el].rc) * (b.order === 2 ? 0.87 : b.order === 3 ? 0.78 : 1);
  const lenOf = new Map();
  for (const b of bonds) { lenOf.set(`${b.a},${b.b}`, blen(b)); lenOf.set(`${b.b},${b.a}`, blen(b)); }
  // Distance targets: [i, j, d, weight, minOnly]
  const T = bonds.map((b) => [b.a, b.b, blen(b), 1, false]);
  const pair13 = new Set();
  for (let c = 0; c < n; c++) {
    const k = nb[c].length;
    if (k < 2) continue;
    const lone = Math.max(0, Math.floor((ELEMENTS[atoms[c].el].ve - used[c]) / 2));
    const D = k + lone;
    const th = (idealAngle(D, lone) * Math.PI) / 180;
    for (let x = 0; x < k; x++) for (let y = x + 1; y < k; y++) {
      const i = nb[c][x], j = nb[c][y];
      const la = lenOf.get(`${c},${i}`), lb = lenOf.get(`${c},${j}`);
      T.push([i, j, Math.sqrt(la * la + lb * lb - 2 * la * lb * Math.cos(th)), 0.6, D >= 5]);
      pair13.add(`${Math.min(i, j)},${Math.max(i, j)}`);
    }
  }
  const bonded = new Set(bonds.map((b) => `${Math.min(b.a, b.b)},${Math.max(b.a, b.b)}`));
  const far = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const key = `${i},${j}`;
    if (bonded.has(key) || pair13.has(key)) continue;
    const hi = atoms[i].el === 'H', hj = atoms[j].el === 'H';
    far.push([i, j, hi && hj ? 1.9 : hi || hj ? 2.3 : 2.6]);
  }
  const doubles = bonds.filter((b) => b.order === 2);
  // Straight (2 domains: CO2, HCN) and flat (3 domains, 3 bonds: a C=O carbon, benzene's carbons)
  // centres get their own rule: a 180° or 120° target distance alone bends back only weakly.
  const straight = [], flat = [];
  for (let c = 0; c < n; c++) {
    const k = nb[c].length;
    if (k < 2) continue;
    const lone = Math.max(0, Math.floor((ELEMENTS[atoms[c].el].ve - used[c]) / 2));
    if (k === 2 && lone === 0) straight.push(c);
    if (k === 3 && lone === 0) flat.push(c);
  }
  const rand = rng(hash(atoms.map((a) => a.el).join('') + bonds.map((b) => `${b.a}${'-=#'[b.order - 1]}${b.b}`).join('')));

  const relax = (P, steps) => {
    let energy = 0;
    for (let it = 0; it < steps; it++) {
      const step = 0.12 * (1 - it / steps) + 0.02;
      const F = P.map(() => [0, 0, 0]);
      energy = 0;
      const pull = (i, j, d, w, minOnly) => {
        const dv = v.sub(P[j], P[i]), l = v.len(dv) || 1e-6, e = l - d;
        if (minOnly && e > 0) return;
        energy += w * e * e;
        const f = v.mul(dv, (w * e) / l);
        F[i] = v.add(F[i], f); F[j] = v.sub(F[j], f);
      };
      for (const [i, j, d, w, m] of T) pull(i, j, d, w, m);
      for (const [i, j, d] of far) pull(i, j, d, 0.3, true);
      // A double bond: the atoms on both ends lie in one plane (ethene is flat, benzene too).
      for (const b of doubles) {
        const A = nb[b.a].filter((x) => x !== b.b), B = nb[b.b].filter((x) => x !== b.a);
        if (!A.length || !B.length) continue;
        const nrm = v.norm(v.cross(v.sub(P[b.b], P[b.a]), v.sub(P[A[0]], P[b.a])));
        for (const o of B) {
          const off = v.dot(v.sub(P[o], P[b.b]), nrm);
          energy += off * off;
          F[o] = v.sub(F[o], v.mul(nrm, 1.0 * off));
        }
      }
      for (const c of straight) {
        const [i, j] = nb[c];
        const want = v.add(P[c], v.mul(v.norm(v.sub(P[c], P[i])), lenOf.get(`${c},${j}`)));
        const off = v.sub(want, P[j]);
        energy += v.dot(off, off);
        F[j] = v.add(F[j], v.mul(off, 0.8)); F[i] = v.sub(F[i], v.mul(off, 0.4)); F[c] = v.sub(F[c], v.mul(off, 0.4));
      }
      for (const c of flat) {
        const [a, b, d] = nb[c];
        const nrm = v.norm(v.cross(v.sub(P[b], P[a]), v.sub(P[d], P[a])));
        const off = v.dot(v.sub(P[c], P[a]), nrm);
        energy += off * off;
        F[c] = v.sub(F[c], v.mul(nrm, 1.2 * off));
        for (const o of [a, b, d]) F[o] = v.add(F[o], v.mul(nrm, 0.4 * off));
      }
      for (let i = 0; i < n; i++) {
        const m = v.len(F[i]) * step;
        P[i] = v.add(P[i], v.mul(F[i], step * (m > 0.3 ? 0.3 / m : 1)));
      }
    }
    return energy;
  };
  // Starts: atoms spread nearly flat along the bonds (rings start open and flat, which relaxes
  // into the right ring far more often than a random 3D tangle), a little height to leave the plane.
  let best = null, bestE = Infinity;
  for (let tries = 0; tries < (n > 3 ? 4 : 1); tries++) {
    const P = atoms.map(() => null);
    const order = [0];
    P[0] = [0, 0, 0];
    for (let q = 0; q < order.length || P.some((p) => !p); q++) {
      if (q >= order.length) { const k = P.findIndex((p) => !p); P[k] = [rand() * 4, rand() * 4, 0]; order.push(k); }
      const i = order[q];
      for (const j of nb[i]) if (!P[j]) { const t = rand() * Math.PI * 2; P[j] = v.add(P[i], [Math.cos(t) * 1.3, Math.sin(t) * 1.3, (rand() - 0.5) * 0.4]); order.push(j); }
    }
    const e = relax(P, 1400);
    if (e < bestE) { bestE = e; best = P; }
    if (e < 1e-4) break;
  }
  return orient(best);
}

// Centre, then turn the molecule so its longest spread is left-right and its flattest is front
// to back (a flat molecule faces the viewer).
function orient(P) {
  const c = P.reduce((s, p) => v.add(s, p), [0, 0, 0]).map((x) => x / P.length);
  const Q = P.map((p) => v.sub(p, c));
  if (Q.length < 2) return Q;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const q of Q) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += q[i] * q[j];
  const { vecs } = eigen3(C);
  return Q.map((q) => [v.dot(q, vecs[0]), v.dot(q, vecs[1]), v.dot(q, vecs[2])]);
}
// Symmetric 3×3 eigenvectors, largest eigenvalue first (Jacobi rotations).
function eigen3(M) {
  const a = M.map((r) => [...r]);
  let V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-12) continue;
      const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
      const c = Math.cos(th), s = Math.sin(th);
      for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  return { vals: order.map((i) => a[i][i]), vecs: order.map((i) => [V[0][i], V[1][i], V[2][i]]) };
}

// The angle (degrees) a-b-c, from the 3D positions.
export function bondAngle(P, a, b, c) {
  const u = v.norm(v.sub(P[a], P[b])), w = v.norm(v.sub(P[c], P[b]));
  return (Math.acos(Math.max(-1, Math.min(1, v.dot(u, w)))) * 180) / Math.PI;
}

// A molecule as 3D-card parts (card3d.js): a ball per atom, coloured sticks per bond (two or three
// side by side for double and triple bonds, offset within the molecule's plane so they read as
// separate lines; each half in its atom's colour). Atom ids stay the part ids (O1, H1), and the
// element is the part's group, so "water.O" means every oxygen.
export function moleculeModel(topo, name = '') {
  const P = shape(topo);
  const { atoms, bonds } = topo;
  const shadeHex = (hex, k) => {
    const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.round(x + (255 - x) * k));
    return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  };
  const parts = atoms.map((a, i) => ({
    id: a.id, group: a.el, kind: 'ball', label: '', letter: a.el,
    r: ELEMENTS[a.el].r * 0.92, len: ELEMENTS[a.el].r * 1.84, color: ELEMENTS[a.el].color,
    pos: P[i], dir: [0, 1, 0], explode: [0, 0, 0], at: P[i],
  }));
  bonds.forEach((b, bi) => {
    const A = P[b.a], B = P[b.b];
    const dir = v.norm(v.sub(B, A));
    const other = bonds.find((o) => o !== b && (o.a === b.a || o.b === b.a || o.a === b.b || o.b === b.b));
    let side = null;
    if (other) {
      const shared = other.a === b.a || other.b === b.a ? b.a : b.b;
      const far = other.a === shared ? other.b : other.a;
      side = v.cross(dir, v.cross(v.sub(P[far], P[shared]), dir));
    }
    if (!side || v.len(side) < 1e-6) side = v.cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    side = v.norm(side);
    const offs = b.order === 2 ? [-0.5, 0.5] : b.order === 3 ? [-1, 0, 1] : [0];
    const r = b.order === 1 ? 0.085 : 0.06;
    offs.forEach((o, k) => {
      const shift = v.mul(side, o * 0.16);
      for (const [atom, s, e, half] of [[b.a, 0, 0.5, 'a'], [b.b, 0.5, 1, 'b']]) {
        const p0 = v.add(v.add(A, v.mul(v.sub(B, A), s)), shift), p1 = v.add(v.add(A, v.mul(v.sub(B, A), e)), shift);
        parts.push({
          id: `bond${bi + 1}${'abc'[k]}${half}`, group: 'bond', kind: 'stick', label: '', r,
          color: shadeHex(ELEMENTS[atoms[atom].el].color, 0.15),
          from3: p0, to3: p1, pos: v.mul(v.add(p0, p1), 0.5), dir, len: v.len(v.sub(p1, p0)), explode: [0, 0, 0], at: v.mul(v.add(p0, p1), 0.5),
        });
      }
    });
  });
  const formula = formulaOf(atoms.map((a) => a.el));
  const key = [...new Set(atoms.map((a) => a.el))].slice(0, 5).map((e) => ({ color: ELEMENTS[e].color, name: ELEMENTS[e].name }));
  return { layout: 'free', parts, key, label: [name, prettyFormula(formula)].filter(Boolean).join(' · '), P, atoms };
}
