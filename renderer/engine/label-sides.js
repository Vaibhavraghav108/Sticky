// Where the part names of a 3D model go (card3d.js drawLabels): each name on the side of the
// model nearest its part (left, right, above, below), the names on a side in the same order as
// their parts along that side, spread along it instead of piling up. Kept in order, the leaders
// do not cross; spread, a cluster of small parts at the bottom does not send five long leaders
// to one crowded spot (owner's Pi lesson, 2026-12-07, I-140). Plain maths: tested in Node.
//
// items: [{ a: {x, y} (the part's anchor), w, h (chip size), prevSide? }]; sets it.x, it.y, it.side.
// mr: the model's drawn rect {x0, y0, x1, y1}; view: where chips may go {L, T, R, B}.

const SIDES = ['left', 'right', 'top', 'bottom'];

export function placeSides(items, mr, view, { gap = 12, sep = 6 } = {}) {
  if (!items.length) return items;
  const room = { left: mr.x0 - view.L, right: view.R - mr.x1, top: mr.y0 - view.T, bottom: view.B - mr.y1 };
  // How far a part is from each side; above/below costs a little more (a column of names beside
  // the model reads better than a row), the side used last frame a little less (no flicker).
  const cost = (it, s) => {
    const need = s === 'left' || s === 'right' ? it.w * 0.5 : it.h;
    if (room[s] < need) return Infinity;
    const d = s === 'left' ? it.a.x - mr.x0 : s === 'right' ? mr.x1 - it.a.x : s === 'top' ? (it.a.y - mr.y0) * 1.3 : (mr.y1 - it.a.y) * 1.3;
    return Math.max(0, d) * (it.prevSide === s ? 0.8 : 1) + (it.prevSide === s ? 0 : 6);
  };
  const cap = (s, list) => {
    if (s === 'left' || s === 'right') return Math.max(1, Math.floor((view.B - view.T + sep) / (Math.max(...list.map((i) => i.h), 1) + sep)));
    const avg = list.reduce((t, i) => t + i.w + sep, 0) / Math.max(1, list.length);
    return Math.max(1, Math.floor((view.R - view.L + sep) / Math.max(1, avg)));
  };
  for (const it of items) {
    it.costs = Object.fromEntries(SIDES.map((s) => [s, cost(it, s)]));
    it.side = SIDES.reduce((b, s) => (it.costs[s] < it.costs[b] ? s : b), SIDES[0]);
    if (!Number.isFinite(it.costs[it.side])) it.side = it.a.x < (mr.x0 + mr.x1) / 2 ? 'left' : 'right';
  }
  // A side with more names than fit: the ones that lose least move to their next best side.
  for (let n = 0; n < items.length * 2; n++) {
    let moved = false;
    for (const s of SIDES) {
      const on = items.filter((i) => i.side === s);
      if (on.length <= cap(s, on)) continue;
      let best = null, extra = Infinity;
      for (const it of on) for (const t of SIDES) {
        if (t === s || !Number.isFinite(it.costs[t])) continue;
        const other = items.filter((i) => i.side === t);
        if (other.length + 1 > cap(t, [...other, it])) continue;
        const e = it.costs[t] - it.costs[s];
        if (e < extra) { extra = e; best = [it, t]; }
      }
      if (best) { best[0].side = best[1]; moved = true; }
    }
    if (!moved) break;
  }
  for (const s of SIDES) {
    const on = items.filter((i) => i.side === s);
    if (!on.length) continue;
    const col = s === 'left' || s === 'right';
    // In order along the side, each as near its own part as the others allow.
    on.sort((p, q) => (col ? p.a.y - q.a.y : p.a.x - q.a.x));
    spread(on.map((it) => ({ it, want: col ? it.a.y : it.a.x, size: col ? it.h : it.w })), col ? view.T : view.L, col ? view.B : view.R, sep,
      (it, c) => { if (col) it.y = c; else it.x = c; });
    for (const it of on) {
      if (s === 'left') it.x = Math.max(view.L + it.w / 2, mr.x0 - gap - it.w / 2);
      else if (s === 'right') it.x = Math.min(view.R - it.w / 2, mr.x1 + gap + it.w / 2);
      else if (s === 'top') it.y = Math.max(view.T + it.h / 2, mr.y0 - gap - it.h / 2);
      else it.y = Math.min(view.B - it.h / 2, mr.y1 + gap + it.h / 2);
    }
  }
  return items;
}

// Lay sized things along a line in their order, each as near `want` as the others allow,
// inside [lo, hi] when they fit (squeezed evenly when they do not).
export function spread(list, lo, hi, sep, set) {
  let pos = lo;
  for (const e of list) { e.c = Math.max(e.want, pos + e.size / 2); pos = e.c + e.size / 2 + sep; }
  let end = hi;
  for (let i = list.length - 1; i >= 0; i--) { const e = list[i]; e.c = Math.min(e.c, end - e.size / 2); end = e.c - e.size / 2 - sep; }
  if (list.length && list[0].c - list[0].size / 2 < lo - 0.5) {
    const total = list.reduce((t, e) => t + e.size, 0) + sep * (list.length - 1);
    let at = (lo + hi) / 2 - total / 2;
    for (const e of list) { e.c = at + e.size / 2; at += e.size + sep; }
  }
  for (const e of list) set(e.it, e.c);
}
