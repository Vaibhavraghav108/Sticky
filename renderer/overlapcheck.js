// Test tool (shot mode only): finds things on stage that cover each other during a lesson.
//
// Owner, 2026-12-01: "text overlaps images and objects, it should not happen again, make sure
// you fix it". Eyeballing frame captures misses most of it, so this measures it: every 200 ms
// it takes the bounds of everything visible (bubbles, labels, cards, icons, tables, screen marks,
// stickmen) and records pairs that overlap. A pair counts only when it stays overlapped for
// 0.6 s or more (things flying past each other are fine) and covers at least 10% of the smaller.
//
// Kinds of problem, worst first:
//   text    a bubble, label, title, note or code card covers something (or is covered)
//   circle  a card or bubble covers the part of the screen the user circled
//   object  two objects (icons, boxes, tables, charts) on top of each other
//   actor   a stickman stands on a thing (not its own bubble or what it holds)
// Lines go to the terminal as [overlap] {...}; at the end of each lesson [overlap-summary] {...}.

const TEXTY = new Set(['bubble', 'label', 'title', 'note', 'code']);
const SKIP = new Set(['arrow', 'links', 'mark', 'measure', 'doodle']);
const SAMPLE_MS = 200, PERSIST = 3, MIN_FRAC = 0.1, MIN_AREA = 120;

function inter(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

export function startOverlapCheck({ stage, runner }) {
  let open = new Map();     // pair key → { n, first, maxFrac, step }
  let found = new Map();    // pair key → report (this lesson)
  let wasPlaying = false;
  let t0 = 0;

  const things = () => {
    const out = [];
    for (const b of stage.bubbles) if (b.alpha > 0.3) out.push({ kind: 'bubble', id: `bubble(${b.actor?.id || '?'})`, b: b.bounds(), owner: b.actor, obj: b });
    const inBox = new Set();
    for (const p of stage.props.values()) for (const it of Array.isArray(p.items) ? p.items : []) if (it && typeof it === 'object' && it.id) inBox.add(it);
    for (const p of stage.props.values()) {
      if (p.alpha <= 0.3 || p.holder || p.pending || p.noBlock || SKIP.has(p.kind) || inBox.has(p)) continue;
      if (p.kind === 'screenmark' && (p.hidden || !p.rect)) continue;
      if (p.kind === 'screenmark' && p.underBoard && stage.boardOpaque && stage.backdrop.alpha > 0.3) continue; // under the board's sheet
      if ((p.progress ?? 1) < 0.5) continue;
      // A floating 3D model (D-021): what it drew, not its empty layout box.
      out.push({ kind: p.kind === 'screenmark' ? (p.id === 'circ' ? 'circle' : 'screenmark') : p.kind, id: p.id, b: p.drawnBounds ? p.drawnBounds() : p.bounds(), obj: p });
    }
    for (const a of stage.actors.values()) if (a.scale > 0.3 && (a.alpha ?? 1) > 0.3) out.push({ kind: 'actor', id: a.id, b: a.bounds(), obj: a });
    return out;
  };

  const classify = (A, B) => {
    const ks = [A.kind, B.kind];
    if (A.kind === 'actor' && B.kind === 'actor') return null;
    if (A.owner === B.obj || B.owner === A.obj) return null;               // a bubble and its speaker
    if (A.obj.holder === B.obj || B.obj.holder === A.obj) return null;
    if (A.obj.fromId === B.id || B.obj.fromId === A.id) return null;      // a table opening out of its book
    if (ks.every((k) => k === 'screenmark' || k === 'circle')) return null; // marks lie inside the circle
    // The stickman pointing at a mark it stands beside, or at a circle it stands in: fine.
    if (ks.includes('actor') && (ks.includes('screenmark') || ks.includes('circle'))) return null;
    if (ks.includes('circle') || ks.includes('screenmark')) {
      // With the whiteboard open, the board itself covers the screen there: things drawn on the
      // board can't count against the circle (only cards and lines out on the screen can).
      const other = A.kind === 'circle' || A.kind === 'screenmark' ? B : A;
      if (stage.backdrop.alpha > 0.5 && !other.obj.free) return null;
      return ks.some((k) => TEXTY.has(k) || k === 'picture') ? 'circle' : null;
    }
    if (ks.some((k) => TEXTY.has(k))) return 'text';
    if (ks.includes('actor')) return 'actor';
    return 'object';
  };

  const tick = () => {
    const playing = !!runner.playing;
    if (playing && !wasPlaying) { open = new Map(); found = new Map(); t0 = performance.now(); }
    if (!playing && wasPlaying) {
      const list = [...found.values()];
      const by = (k) => list.filter((r) => r.type === k).length;
      console.log(`[overlap-summary] ${JSON.stringify({ pairs: list.length, text: by('text'), circle: by('circle'), object: by('object'), actor: by('actor'), list })}`);
    }
    wasPlaying = playing;
    if (!playing) return;
    const all = things();
    const seen = new Set();
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const A = all[i], B = all[j];
        const area = inter(A.b, B.b);
        if (area < MIN_AREA) continue;
        const frac = area / Math.max(1, Math.min(A.b.w * A.b.h, B.b.w * B.b.h));
        if (frac < MIN_FRAC) continue;
        const type = classify(A, B);
        if (!type) continue;
        const key = [A.id, B.id].sort().join(' × ');
        seen.add(key);
        const o = open.get(key) || { n: 0, maxFrac: 0, step: runner.curStepText || '' };
        o.n++;
        o.maxFrac = Math.max(o.maxFrac, frac);
        open.set(key, o);
        if (o.n >= PERSIST) {
          const prev = found.get(key);
          const rep = { type, a: `${A.kind}:${A.id}`, b: `${B.kind}:${B.id}`, cover: Math.round(o.maxFrac * 100), at: Math.round((performance.now() - t0) / 100) / 10, step: o.step };
          if (!prev) console.log(`[overlap] ${JSON.stringify(rep)}`);
          found.set(key, prev ? { ...prev, cover: Math.max(prev.cover, rep.cover) } : rep);
        }
      }
    }
    for (const k of [...open.keys()]) if (!seen.has(k)) open.delete(k);
  };
  setInterval(tick, SAMPLE_MS);
}
