// Builds the parts of a 3D model that the AI wrote as three.js code (D-019).
//
// SECURITY: this file runs ONLY inside the sandbox worker (renderer/sandbox3d.html: an iframe
// with an opaque origin, no app bridge, no network, a time limit) and in Node tests. The
// overlay page never runs model code; it only receives plain arrays from here (validated by
// sandbox3d.js) and makes its own meshes from them.
//
// The model (brain/model3d.js) writes one function body per part that returns a THREE.Object3D.
// Here it runs with THREE and a few helpers (H) that make real shapes in one line each; the
// result is flattened to triangles in model space and sent back as typed arrays.

export const LIMITS = { vertsPerPart: 60000, meshesPerPart: 600, instances: 400, pathPoints: 64 };

// A part over the vertex budget is built again with fewer segments on its round shapes (I-88):
// models often make dozens of balls or long tubes at the helpers' full detail (a DNA backbone
// came to ~84k vertices) and the whole part was dropped. Fewer segments only smooth less.
export const DETAIL_STEPS = [1, 0.5, 0.25];

export function makeBuilder(THREE) {
  const T = THREE;
  const D = { k: 1 }; // the current detail (DETAIL_STEPS), read by the helpers' segment counts
  const H = helpers(T, D);

  // `common` (shared sizes and helper functions) runs before every part, so a part never depends
  // on another part's code having run.
  const run = (common, code) => {
    // eslint-disable-next-line no-new-func
    const fn = new Function('THREE', 'H', `"use strict";\n${common || ''}\n;return (function () {\n${code || ''}\n})();`);
    return fn(T, H);
  };

  function buildPart({ common, code }) {
    for (const k of DETAIL_STEPS) {
      D.k = k;
      try {
        let obj = run(common, code);
        if (Array.isArray(obj)) obj = H.group(...obj);
        if (!obj || !obj.isObject3D) throw new Error('the part code returned no 3D object');
        const out = serialize(obj);
        if (k < 1) out.detail = k;
        return out;
      } catch (e) {
        if (!/too detailed/.test(String(e?.message)) || k === DETAIL_STEPS[DETAIL_STEPS.length - 1]) throw e;
      } finally { D.k = 1; }
    }
    throw new Error('part not built');
  }

  function buildPath({ common, code }) {
    let pts = run(common, code);
    if (pts && typeof pts.getPoints === 'function') pts = pts.getPoints(24);
    if (!Array.isArray(pts)) throw new Error('a path must return an array of points');
    const out = [];
    for (const p of pts.slice(0, LIMITS.pathPoints)) {
      const v = Array.isArray(p) ? p : p && typeof p === 'object' ? [p.x, p.y, p.z ?? 0] : null;
      if (!v) continue;
      const q = [Number(v[0]), Number(v[1]), Number(v[2] ?? 0)];
      if (q.every(Number.isFinite)) out.push(q);
    }
    if (out.length < 2) throw new Error('a path needs at least 2 points');
    return { points: out };
  }

  // Every mesh under obj -> world-space triangles. Each mesh keeps its own colour and finish.
  function serialize(root) {
    root.updateMatrixWorld(true);
    const meshes = [];
    let verts = 0;
    const m4 = new T.Matrix4();
    const add = (geo, matrix, material) => {
      if (!geo?.isBufferGeometry || !geo.getAttribute('position')) return;
      if (meshes.length >= LIMITS.meshesPerPart) throw new Error('too many pieces in one part');
      const g = geo.clone();
      g.applyMatrix4(matrix);
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
      const n = pos.count;
      verts += n;
      if (verts > LIMITS.vertsPerPart) throw new Error(`part too detailed (over ${LIMITS.vertsPerPart} vertices)`);
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i);
        N[i * 3] = nor.getX(i); N[i * 3 + 1] = nor.getY(i); N[i * 3 + 2] = nor.getZ(i);
      }
      let I;
      if (g.index) I = Uint32Array.from(g.index.array);
      else { I = new Uint32Array(n - (n % 3)); for (let i = 0; i < I.length; i++) I[i] = i; }
      // A mirrored copy (negative scale) turns its triangles inside out: flip them back.
      if (matrix.determinant() < 0) for (let i = 0; i + 2 < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
      const mat = Array.isArray(material) ? material[0] : material;
      // A thin piece (a blade, a fin, a membrane: its smallest side under 3% of its largest) is
      // seen from both sides as the learner turns it; one-sided, half of it vanished whenever
      // its faces pointed the wrong way (an outline drawn clockwise, a mirrored copy).
      const bl = [Infinity, Infinity, Infinity], bh = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n * 3; i++) { const k = i % 3; if (P[i] < bl[k]) bl[k] = P[i]; if (P[i] > bh[k]) bh[k] = P[i]; }
      const ext = [0, 1, 2].map((k) => bh[k] - bl[k]);
      const thin = Math.min(...ext) < Math.max(...ext) * 0.03;
      const col = g.getAttribute('color');
      let C = null;
      if (col && mat?.vertexColors) { C = new Float32Array(n * 3); for (let i = 0; i < n; i++) { C[i * 3] = col.getX(i); C[i * 3 + 1] = col.getY(i); C[i * 3 + 2] = col.getZ(i); } }
      meshes.push({
        pos: P, nor: N, idx: I, col: C,
        color: mat?.color?.isColor ? mat.color.getHex() : 0xcfd4da,
        opacity: mat && (mat.transparent || mat.opacity < 1) ? Math.max(0.08, Math.min(1, Number(mat.opacity) || 1)) : 1,
        rough: Number.isFinite(mat?.roughness) ? mat.roughness : 0.55,
        metal: Number.isFinite(mat?.metalness) ? mat.metalness : 0.1,
        emissive: mat?.emissive?.isColor ? mat.emissive.getHex() : 0,
        double: mat?.side === T.DoubleSide || mat?.side === T.BackSide || thin,
        flat: !!mat?.flatShading,
      });
      g.dispose();
    };
    root.traverse((o) => {
      if (o.visible === false || !o.isMesh) return;
      if (o.isInstancedMesh) {
        for (let i = 0; i < Math.min(o.count, LIMITS.instances); i++) {
          o.getMatrixAt(i, m4);
          add(o.geometry, m4.clone().premultiply(o.matrixWorld), o.material);
        }
      } else add(o.geometry, o.matrixWorld, o.material);
    });
    if (!meshes.length) throw new Error('the part has no visible meshes');
    return finish(meshes);
  }

  // Centre the part on its own middle (so it can spin round it and slide apart from the others),
  // and keep a few surface points for labels, pointing and framing.
  function finish(meshes) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const m of meshes) for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = m.pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    if (!lo.every(Number.isFinite)) throw new Error('the part has bad coordinates');
    const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
    let reach = 0;
    const all = meshes.reduce((s, m) => s + m.pos.length / 3, 0);
    const every = Math.max(1, Math.floor(all / 48));
    const samples = [];
    let seen = 0;
    for (const m of meshes) {
      for (let i = 0; i < m.pos.length; i += 3) {
        m.pos[i] -= c[0]; m.pos[i + 1] -= c[1]; m.pos[i + 2] -= c[2];
        const d = Math.hypot(m.pos[i], m.pos[i + 1], m.pos[i + 2]);
        if (d > reach) reach = d;
        if (seen++ % every === 0 && samples.length < 64) samples.push([m.pos[i], m.pos[i + 1], m.pos[i + 2]]);
      }
    }
    return { meshes, center: c, reach, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], samples };
  }

  return { buildPart, buildPath, H };
}

// ---- shape helpers the model may use (documented in brain/model3d.js) ----------------------
function helpers(T, D = { k: 1 }) {
  // A segment count at the current detail, never below `min` (a ball still looks round at 8).
  const seg = (n, min = 6) => Math.max(min, Math.round(n * D.k));
  const colorOf = (c) => (c == null ? 0xcfd4da : c);
  const mat = (color, o = {}) => {
    const m = new T.MeshStandardMaterial({ color: colorOf(color), roughness: o.roughness ?? 0.55, metalness: o.metalness ?? 0.1, side: o.double ? T.DoubleSide : T.FrontSide, flatShading: !!o.flat });
    if (o.opacity != null && o.opacity < 1) { m.transparent = true; m.opacity = o.opacity; }
    return m;
  };
  const toMat = (c, o) => (c && c.isMaterial ? c : mat(c, o));
  // Turns a geometry made round the y axis to lie along x or z.
  const onAxis = (g, axis) => {
    if (axis === 'x') g.rotateZ(-Math.PI / 2);
    else if (axis === 'z') g.rotateX(Math.PI / 2);
    return g;
  };
  const mesh = (g, c, o = {}) => {
    const m = new T.Mesh(g, toMat(c, o));
    if (o.at) m.position.set(o.at[0] || 0, o.at[1] || 0, o.at[2] || 0);
    if (o.rot) m.rotation.set(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0);
    if (o.scale) Array.isArray(o.scale) ? m.scale.set(...o.scale) : m.scale.setScalar(o.scale);
    return m;
  };
  const H = {
    mat,
    mesh,
    // [[radius, height], ...] spun round the y axis (or axis: 'x' | 'z').
    lathe: (profile, c, o = {}) => {
      const pts = profile.map(([r, y]) => new T.Vector2(Math.max(0, r), y));
      return mesh(onAxis(new T.LatheGeometry(pts, seg(o.segments ?? 48, 8)), o.axis), c, { double: true, ...o });
    },
    // A flat outline [[x, y], ...] given thickness along z (centred), with soft edges.
    extrude: (outline, depth, c, o = {}) => {
      const sh = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)));
      for (const hole of o.holes || []) sh.holes.push(new T.Path(hole.map(([x, y]) => new T.Vector2(x, y))));
      const bevel = o.bevel ?? Math.min(0.03, depth * 0.25);
      const g = new T.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: seg(o.curve ?? 16, 4) });
      g.translate(0, 0, -depth / 2);
      return mesh(g, c, o);
    },
    // A tube along a smooth curve through [[x, y, z], ...].
    tube: (points, radius, c, o = {}) => {
      const curve = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z ?? 0)), !!o.closed);
      return mesh(new T.TubeGeometry(curve, seg(o.segments ?? Math.max(24, points.length * 12), 12), radius, seg(o.radial ?? 12, 5), !!o.closed), c, o);
    },
    // An organic lump: a sphere stretched to [rx, ry, rz] with gentle bumps.
    blob: (size, c, o = {}) => {
      const [rx, ry, rz] = Array.isArray(size) ? size : [size, size, size];
      const g = new T.SphereGeometry(1, seg(o.segments ?? 48, 8), seg((o.segments ?? 48) * 0.75, 6));
      const p = g.getAttribute('position'), bumps = o.bumps ?? 0.08, s = o.seed ?? 1;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const n = 1 + bumps * (Math.sin(x * 3.1 + s) * Math.cos(y * 2.7 + s * 1.3) + 0.5 * Math.sin(z * 4.3 + s * 2.1));
        p.setXYZ(i, x * rx * n, y * ry * n, z * rz * n);
      }
      g.computeVertexNormals();
      return mesh(g, c, o);
    },
    // A flat cross-section [[x, y], ...] carried along a smooth curve [[x, y, z], ...]: a hose, a
    // rail, a rim, a curved rib, a blood vessel with an oval section.
    sweep: (outline, points, c, o = {}) => {
      const sh = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)));
      const curve = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z ?? 0)), !!o.closed);
      return mesh(new T.ExtrudeGeometry(sh, { steps: seg(o.segments ?? Math.max(24, points.length * 10), 8), bevelEnabled: false, extrudePath: curve, curveSegments: seg(12, 4) }), c, { double: true, ...o });
    },
    // A hollow wall of real thickness spun like lathe ([[r, y], ...] the outside): a casing, a
    // cup, a heart chamber, a pipe. Cut open, it shows a solid rim, not a paper-thin edge.
    shell: (profile, thickness, c, o = {}) => {
      const out = profile.map(([r, y]) => new T.Vector2(Math.max(0, r), y));
      const inn = profile.map(([r, y]) => new T.Vector2(Math.max(0, r - thickness), y)).reverse();
      const g = new T.LatheGeometry([...out, ...inn, out[0].clone()], seg(o.segments ?? 48, 8));
      return mesh(onAxis(g, o.axis), c, { double: true, ...o });
    },
    // A box with rounded edges (radius r): a case, a battery, a phone, a brick of a building.
    roundBox: (w, h, d, r, c, o = {}) => {
      r = Math.max(0.001, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
      const iw = w / 2 - r, ih = h / 2 - r;
      const sh = new T.Shape([new T.Vector2(-iw, -ih), new T.Vector2(iw, -ih), new T.Vector2(iw, ih), new T.Vector2(-iw, ih)]);
      const g = new T.ExtrudeGeometry(sh, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: seg(4, 2), curveSegments: 4 });
      g.translate(0, 0, -(d - 2 * r) / 2);
      return mesh(g, c, o);
    },
    // n blades round an axis (default 'x'), from radius r0 to r1, each `width` wide and turned
    // `twist` radians round its own length: a fan, a turbine stage, a propeller, a rotor.
    bladeRing: (n, r0, r1, c, o = {}) => {
      const axis = o.axis || 'x', width = o.width ?? (r1 - r0) * 0.3, thick = o.thick ?? width * 0.12;
      const blade = mesh(new T.BoxGeometry(axis === 'y' ? thick : width, r1 - r0, axis === 'y' ? width : thick), c, { ...o, at: undefined, rot: undefined });
      blade.position.y = (r0 + r1) / 2;
      blade.rotation.y = o.twist ?? 0.5;
      // round x and z the blades point along y; round y they must point along x
      let one = blade;
      if (axis === 'y') { one = new T.Group(); one.add(blade); one.rotation.z = -Math.PI / 2; }
      const ring = H.around(one, n, axis);
      if (o.at) ring.position.set(o.at[0] || 0, o.at[1] || 0, o.at[2] || 0);
      if (o.rot) ring.rotation.set(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0);
      return ring;
    },
    box: (w, h, d, c, o = {}) => mesh(new T.BoxGeometry(w, h, d), c, o),
    cyl: (rTop, rBottom, h, c, o = {}) => mesh(onAxis(new T.CylinderGeometry(rTop, rBottom, h, seg(o.segments ?? 40, 8), 1, !!o.open), o.axis), c, { double: !!o.open, ...o }),
    ball: (r, c, o = {}) => mesh(new T.SphereGeometry(r, seg(o.segments ?? 32, 8), seg((o.segments ?? 32) * 0.75, 6)), c, o),
    torus: (r, tube, c, o = {}) => mesh(onAxis(new T.TorusGeometry(r, tube, seg(16, 6), seg(64, 12)).rotateX(Math.PI / 2), o.axis), c, o),
    at: (obj, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { obj.position.set(x, y, z); obj.rotation.set(rx, ry, rz); return obj; },
    group: (...objs) => { const g = new T.Group(); for (const o of objs.flat()) if (o?.isObject3D) g.add(o); return g; },
    // The object and its mirror image across a plane (axis 'z' mirrors front to back: two wings).
    mirror: (obj, axis = 'z') => {
      const twin = obj.clone();
      const k = { x: 0, y: 1, z: 2 }[axis] ?? 2;
      const pos = ['x', 'y', 'z'][k];
      twin.position[pos] = -twin.position[pos];
      twin.scale[pos] = -twin.scale[pos];
      // The mirror of a rotation: the two other axes turn the other way.
      for (const r of ['x', 'y', 'z']) if (r !== pos) twin.rotation[r] = -twin.rotation[r];
      return H.group(obj, twin);
    },
    // n copies spread round an axis through the origin (blades, spokes, petals).
    around: (obj, n, axis = 'x') => {
      const g = new T.Group();
      for (let i = 0; i < n; i++) {
        const c = i ? obj.clone() : obj;
        const holder = new T.Group();
        holder.rotation[axis] = (i / n) * Math.PI * 2;
        holder.add(c);
        g.add(holder);
      }
      return g;
    },
    // n copies in a line, each [dx, dy, dz] after the one before (seats, windows, ribs).
    row: (obj, n, step) => {
      const g = new T.Group();
      for (let i = 0; i < n; i++) {
        const c = i ? obj.clone() : obj;
        c.position.set(obj.position.x + step[0] * i, obj.position.y + (step[1] || 0) * i, obj.position.z + (step[2] || 0) * i);
        g.add(c);
      }
      return g;
    },
  };
  return H;
}
