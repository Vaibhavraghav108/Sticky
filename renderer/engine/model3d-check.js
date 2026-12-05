// Free checks on a 3D model the AI built (brain/model3d.js), from the parts' boxes alone: no AI
// call, no tokens. Benchmarks of AI-written three.js (P3D-Bench, 3JSBench) find the code nearly
// always runs, but parts end up in the wrong place: floating away from the rest, or so small
// they cannot be seen. A part flagged here is sent back to the modeller once, with the reason
// (repairPart), and a model with any problem is not kept in the model library (brain/modellib.js).
//
// parts: [{ id, center: [x,y,z], size: [w,h,d] }] in the model's shared space (the modeller
// builds every part in place, so the boxes say where each really is).
// Returns [{ part, why }] (empty: nothing wrong found).

export function checkModel(parts) {
  const ps = (parts || []).filter((p) => p && Array.isArray(p.center) && Array.isArray(p.size));
  if (!ps.length) return [];
  const lo = [0, 1, 2].map((k) => Math.min(...ps.map((p) => p.center[k] - p.size[k] / 2)));
  const hi = [0, 1, 2].map((k) => Math.max(...ps.map((p) => p.center[k] + p.size[k] / 2)));
  const span = Math.max(...[0, 1, 2].map((k) => hi[k] - lo[k]));
  if (!(span > 0)) return [];
  const out = [];
  // Touching: the boxes overlap, with a little slack (3% of the model) for parts that just meet.
  const tol = span * 0.03;
  const touches = (a, b) => [0, 1, 2].every((k) => Math.abs(a.center[k] - b.center[k]) <= (a.size[k] + b.size[k]) / 2 + tol);
  for (const p of ps) {
    const big = Math.max(...p.size);
    if (big < span * 0.01) { out.push({ part: p.id, why: `it is tiny (${big.toFixed(3)} units across, the whole model is ${span.toFixed(2)}): make it its real size` }); continue; }
    // Floating: touches no other part (with 3 or more parts; two parts may really stand apart).
    if (ps.length >= 3 && !ps.some((q) => q !== p && touches(p, q))) {
      const c = p.center.map((v) => v.toFixed(2)).join(', ');
      out.push({ part: p.id, why: `it floats apart from every other part (centre at ${c}): build it in place where it really is in the whole thing, touching the parts it joins` });
    }
  }
  return out;
}
