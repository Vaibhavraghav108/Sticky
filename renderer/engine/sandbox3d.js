// The overlay's side of the 3D model sandbox (D-019; the sandbox itself is renderer/sandbox3d.html).
// AI-written model code never runs in this page: it goes to the sandbox as text, and what comes
// back is checked here (only typed arrays and numbers, within size limits) before card3d.js
// turns it into meshes.

export const CAPS = { vertsPerPart: 60000, vertsTotal: 240000, meshesPerPart: 600, pathPoints: 64, coord: 1e4 };

let frame = null;
let starting = null;
let seq = 0;
const waiting = new Map(); // job id -> resolve

function onMessage(e) {
  if (!frame || e.source !== frame.contentWindow) return;
  const m = e.data || {};
  if (m.op === 'done' && waiting.has(m.id)) { const f = waiting.get(m.id); waiting.delete(m.id); f(m); }
  else if (m.op === 'loaded' || m.op === 'started') frame.dispatchEvent(new CustomEvent(m.op));
}

function start() {
  starting ||= (async () => {
    const src = await window.overlay?.sandboxSources?.();
    if (!src?.three || !src?.builder) throw new Error('3D sandbox: sources unavailable');
    window.addEventListener('message', onMessage);
    frame = document.createElement('iframe');
    // allow-scripts only: an opaque origin, so the model code can't reach this page or the app.
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden;pointer-events:none';
    const loaded = new Promise((res) => frame.addEventListener('loaded', res, { once: true }));
    frame.src = 'sandbox3d.html';
    document.body.appendChild(frame);
    await withTimeout(loaded, 5000, '3D sandbox did not load');
    const started = new Promise((res) => frame.addEventListener('started', res, { once: true }));
    frame.contentWindow.postMessage({ op: 'init', three: src.three, builder: src.builder }, '*');
    await withTimeout(started, 5000, '3D sandbox did not start');
  })();
  starting.catch(() => { starting = null; });
  return starting;
}

const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

// Runs one part's (or path's) code in the sandbox. Resolves { ok, part | points, error }.
export async function buildInSandbox(op, common, code) {
  try { await start(); } catch (e) { return { ok: false, error: e.message }; }
  const id = ++seq;
  const reply = new Promise((resolve) => waiting.set(id, resolve));
  frame.contentWindow.postMessage({ op, id, common: String(common || ''), code: String(code || '') }, '*');
  // The sandbox stops a slow part itself; this is only the backstop if the sandbox is gone.
  const m = await withTimeout(reply, 20000, 'no answer from the 3D sandbox').catch((e) => ({ ok: false, error: e.message }));
  waiting.delete(id);
  if (!m.ok) return { ok: false, error: String(m.error || 'failed').slice(0, 240) };
  return op === 'path' ? checkPath(m.result) : checkPart(m.result);
}

// ---- what may come back (pure; tested in Node) ---------------------------------------------
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, lo, hi, d) => (finite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => finite(x) && Math.abs(x) < CAPS.coord);

export function checkPart(r) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.meshes)) return { ok: false, error: 'bad result' };
  if (!r.meshes.length || r.meshes.length > CAPS.meshesPerPart) return { ok: false, error: 'bad mesh count' };
  if (!vec3(r.center)) return { ok: false, error: 'bad centre' };
  let verts = 0;
  const meshes = [];
  for (const m of r.meshes) {
    if (!(m?.pos instanceof Float32Array) || !(m.nor instanceof Float32Array) || !(m.idx instanceof Uint32Array)) return { ok: false, error: 'bad arrays' };
    const n = m.pos.length / 3;
    if (!Number.isInteger(n) || m.nor.length !== m.pos.length || m.idx.length % 3) return { ok: false, error: 'bad array sizes' };
    if (m.col != null && (!(m.col instanceof Float32Array) || m.col.length !== m.pos.length)) return { ok: false, error: 'bad colours' };
    verts += n;
    if (verts > CAPS.vertsPerPart) return { ok: false, error: 'part too big' };
    for (let i = 0; i < m.pos.length; i++) if (!(Math.abs(m.pos[i]) < CAPS.coord) || !Number.isFinite(m.nor[i])) return { ok: false, error: 'bad coordinates' };
    for (let i = 0; i < m.idx.length; i++) if (m.idx[i] >= n) return { ok: false, error: 'bad triangles' };
    meshes.push({
      pos: m.pos, nor: m.nor, idx: m.idx, col: m.col || null,
      color: Number.isInteger(m.color) ? m.color & 0xffffff : 0xcfd4da,
      opacity: num(m.opacity, 0.08, 1, 1),
      rough: num(m.rough, 0, 1, 0.55),
      metal: num(m.metal, 0, 1, 0.1),
      emissive: Number.isInteger(m.emissive) ? m.emissive & 0xffffff : 0,
      double: m.double === true,
      flat: m.flat === true,
    });
  }
  const samples = Array.isArray(r.samples) ? r.samples.filter(vec3).slice(0, 64) : [];
  const size = vec3(r.size) ? r.size : [1, 1, 1];
  return { ok: true, part: { meshes, verts, center: r.center, reach: num(r.reach, 0.001, CAPS.coord, 0.5), size, samples: samples.length ? samples : [[0, 0, 0]] } };
}

export function checkPath(r) {
  const pts = Array.isArray(r?.points) ? r.points.filter(vec3).slice(0, CAPS.pathPoints) : [];
  return pts.length >= 2 ? { ok: true, points: pts } : { ok: false, error: 'bad path' };
}
