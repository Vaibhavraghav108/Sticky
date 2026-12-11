// Auto-layout: keeps things on the stage from overlapping.
//
// Claude's coordinates are treated as a *wish*. When a prop is placed, we look at
// what's already on stage (as a list of rectangles) and move the new thing to the
// nearest free spot. Claude can also skip coordinates and give relations instead
// (right=srv, above=box1, near=me) or nothing at all (the thing flows after the
// last one placed), which is both cheaper in tokens and never overlaps.
//
// All of this is plain geometry on ~30 rectangles, so it costs well under 1 ms.

// y0 = 66: the strip above is for scene titles (prompt: y<70 is for titles).
const STAGE = { x0: 12, y0: 66, x1: 988, y1: 588 };
// Page mode (§3.8o) has no fixed board: the free area is the visible part of the web
// page, which changes as it scrolls. The page stage sets it before things are placed.
export function setLayoutBounds(b) {
  if (b) Object.assign(STAGE, b);
}
const GAP = 14; // breathing room kept around every obstacle
const REL_GAP = 36; // distance between a thing and the thing it's placed next to
export const RELATIONS = ['right', 'left', 'above', 'below', 'near'];
const REL_WORDS = { right: 'right', left: 'left', above: 'above', over: 'above', top: 'above', below: 'below', under: 'below', beneath: 'below', bottom: 'below', near: 'near', next: 'near', beside: 'near', by: 'near' };

export function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const grow = (r, g) => ({ x: r.x - g, y: r.y - g, w: r.w + g * 2, h: r.h + g * 2 });

// How much of a rect lies outside the stage.
function outside(r) {
  const inner = overlapArea(r, { x: STAGE.x0, y: STAGE.y0, w: STAGE.x1 - STAGE.x0, h: STAGE.y1 - STAGE.y0 });
  return r.w * r.h - inner;
}

// Rectangles for a polyline (arrows, rulers): small boxes along the curve, so a
// long diagonal arrow blocks only where its line actually is, not its whole bbox.
export function polyRects(pts, r = 7) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    const [px, py] = pts[Math.max(0, i - 1)];
    if (i && Math.hypot(x - px, y - py) < r && i !== pts.length - 1) continue;
    out.push({ x: x - r, y: y - r, w: r * 2, h: r * 2 });
  }
  return out;
}

// Everything that a new thing should not overlap, as { rect, weight, owner }.
// Skips: `exclude` (ids or objects), carried things, things inside boxes,
// highlight/circle/cross marks (they sit on their target on purpose).
export function obstacles(stage, { exclude = [], actors = true, bubbles = false } = {}) {
  const ex = new Set(exclude);
  const inBox = new Set();
  for (const p of stage.props.values()) for (const it of p.items || []) inBox.add(it);
  const list = [];
  for (const p of stage.props.values()) {
    if (ex.has(p) || ex.has(p.id) || p.holder || inBox.has(p) || p.kind === 'mark' || p.noBlock || p.alpha <= 0.05) continue;
    if (p.obstacleRects) for (const r of p.obstacleRects()) list.push({ rect: r, weight: r.weight ?? 1, owner: p });
    else list.push({ rect: p.bounds(), weight: 1, owner: p });
  }
  if (actors) {
    for (const a of stage.actors.values()) {
      if (ex.has(a) || ex.has(a.id) || a.scale <= 0.05) continue;
      // Actors move around, so they count a bit less than fixed props.
      list.push({ rect: a.bounds(), weight: 0.6, owner: a });
    }
  }
  if (bubbles) for (const b of stage.bubbles) if (!ex.has(b)) list.push({ rect: b.bounds(), weight: 1, owner: b });
  // A kit card (an iframe, not a prop): its drawing area is a hard obstacle, so speech bubbles go
  // to its bottom strip (the 92 of 720 canvas px kept free) or beside it, never on the drawing.
  const kw = stage.kitWindow;
  if (kw && stage.s) {
    const x = (kw.x - stage.ox) / stage.s, y = (kw.y - stage.oy) / stage.s;
    list.push({ rect: { x, y, w: kw.w / stage.s, h: (kw.h / stage.s) * (628 / 720) }, weight: 4, owner: null });
  }
  // The notes panel (DOM, renderer/notes.js; screen px): bubbles never cover the answer text.
  const nw = stage.notesWindow?.();
  if (nw && stage.s) list.push({ rect: { x: (nw.x - stage.ox) / stage.s, y: (nw.y - stage.oy) / stage.s, w: nw.width / stage.s, h: nw.height / stage.s }, weight: 10, owner: null });
  // Page mode: the page's own text blocks (soft) and the words being explained (hard).
  if (stage.extraObstacles) list.push(...stage.extraObstacles());
  return list;
}

// Cost of putting rect `r` here: overlap with obstacles (weighted) + leaving the stage.
export function cost(r, obs, gap = GAP) {
  const g = grow(r, gap);
  let c = 0;
  for (const o of obs) c += overlapArea(g, o.rect) * o.weight;
  return c + outside(r) * 4;
}

// Find the free spot nearest to `want` for a thing of size w x h.
// `want` is where the thing's bounds-centre should be. Returns a centre point.
// `bias` ([dx, dy]) nudges the search toward a direction (e.g. keep "right of" to the right).
export function findSpot(want, w, h, obs, { bias = null, maxR = 460 } = {}) {
  const rectAt = (cx, cy) => ({ x: cx - w / 2, y: cy - h / 2, w, h });
  // Clamp the wish into the stage first.
  const cx0 = Math.max(STAGE.x0 + w / 2, Math.min(STAGE.x1 - w / 2, want[0]));
  const cy0 = Math.max(STAGE.y0 + h / 2, Math.min(STAGE.y1 - h / 2, want[1]));
  let best = [cx0, cy0];
  let bestScore = cost(rectAt(cx0, cy0), obs) * 6;
  if (bestScore === 0) return best;
  for (let r = 18; r <= maxR; r += 18) {
    const n = Math.max(12, Math.round((2 * Math.PI * r) / 30));
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const dx = Math.cos(ang) * r, dy = Math.sin(ang) * r * 0.8; // prefer sideways moves a little
      const cx = cx0 + dx, cy = cy0 + dy;
      const c = cost(rectAt(cx, cy), obs);
      // Distance is a tie-breaker; any real overlap outweighs moving far.
      let d = Math.hypot(dx, dy);
      if (bias) d -= (dx * bias[0] + dy * bias[1]) * 0.5;
      const score = c * 6 + d;
      if (score < bestScore) { bestScore = score; best = [cx, cy]; }
    }
    // Found a clean spot and further rings can only be farther away.
    if (bestScore < r) break;
  }
  return best;
}

// The point next to `ref` (a bounds rect) on side `rel`, for a thing of size w x h.
export function besidePoint(refB, rel, w, h) {
  const cx = refB.x + refB.w / 2, cy = refB.y + refB.h / 2;
  switch (rel) {
    case 'left': return { pt: [refB.x - REL_GAP - w / 2, cy], bias: [-1, 0] };
    case 'above': return { pt: [cx, refB.y - REL_GAP - h / 2], bias: [0, -1] };
    case 'below': return { pt: [cx, refB.y + refB.h + REL_GAP + h / 2], bias: [0, 1] };
    case 'near': return { pt: [refB.x + refB.w + REL_GAP + w / 2, cy], bias: null };
    default: return { pt: [refB.x + refB.w + REL_GAP + w / 2, cy], bias: [1, 0] };
  }
}

// Read a placement from a step. Accepts:
//   at=300,200 | at=srv | right=srv | above=srv | near=srv
//   at="right of srv" | at=right:srv | at=below_srv   (Claude improvises)
// Returns { rel, ref } for relations, { at } for a plain point/id, or {} for "anywhere".
export function readPlacement(step) {
  for (const k of [...RELATIONS, 'under', 'over', 'beside', 'next']) {
    const v = step[k];
    if (v == null || v === '' || v === true) continue;
    if (Array.isArray(v)) return { at: v }; // right=300,200: they meant a point
    return { rel: REL_WORDS[k], ref: String(v) };
  }
  const at = step.at;
  if (typeof at === 'string') {
    const m = at.trim().match(/^([a-z]+)(?:\s*(?:of|to)\b)?[\s:_-]+([\w-]+)$/i);
    if (m && REL_WORDS[m[1].toLowerCase()]) return { rel: REL_WORDS[m[1].toLowerCase()], ref: m[2] };
  }
  if (at != null && at !== '') return { at };
  return {};
}

// Where to show a speech bubble: above the head (default), shifted left/right/up,
// or beside the head; keep the one that covers the least. `rectFor(offset)` gives
// the bubble's rect for an offset (the bubble clamps itself to the stage).
// Returns [dx, dy] relative to the default spot.
// view (optional): the visible screen in stage units; a bubble partly off it costs as if covered.
export function bubbleOffset(w, h, rectFor, obs, view = null) {
  const cands = [
    [0, 0, 0], [-0.5 * w, 0, 0], [0.5 * w, 0, 0], [-w, 0, 10], [0.8 * w, 0, 10],
    [0, -40, 0], [-0.6 * w, -40, 0], [0.6 * w, -40, 0], [0, -80, 0],
    // beside the head (right, left), a bit higher up the body
    [w / 2 - 4, h / 2 + 14, 40], [-w / 2 - 52, h / 2 + 14, 40],
    [w / 2 - 4, h / 2 - 20, 40], [-w / 2 - 52, h / 2 - 20, 40],
    // Crowded board (owner, 2026-12-01: bubbles covered boxes and icons): further up and out.
    [-w, -40, 30], [w, -40, 30], [-0.5 * w, -80, 20], [0.5 * w, -80, 20], [-w, -80, 40], [w, -80, 40],
    [0, -120, 40], [-0.6 * w, -120, 50], [0.6 * w, -120, 50], [0, -160, 70], [-w, -120, 60], [w, -120, 60],
    [w / 2 + 30, h / 2 + 50, 60], [-w / 2 - 80, h / 2 + 50, 60],
    // Beside a tall answer card (DOM, screen px) at the screen's edge there is no free spot near
    // the head: well above it, over the card's top (owner 2026-12-11: "Sticky speaking behind the
    // chat window"). Only taken when nothing nearer is free.
    ...[-240, -320, -400, -480, -560].flatMap((dy) => [[0, dy, 80], [-0.5 * w, dy, 80], [-w, dy, 90]]),
  ];
  const outside = (r) => {
    if (!view) return 0;
    const ox = Math.max(0, view.x - r.x) + Math.max(0, r.x + r.w - (view.x + view.w));
    const oy = Math.max(0, view.y - r.y) + Math.max(0, r.y + r.h - (view.y + view.h));
    return (ox * r.h + oy * r.w) * 3;
  };
  let best = [0, 0], bestScore = Infinity;
  for (const [dx, dy, extra] of cands) {
    const r = rectFor([dx, dy]);
    const score = cost(r, obs, 6) * 4 + outside(r) + Math.abs(dx) * 0.5 + Math.abs(dy) + extra;
    if (score < bestScore) { bestScore = score; best = [dx, dy]; }
  }
  return best;
}
