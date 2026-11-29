// Quote matcher (pure: no DOM, no pdf.js, so it can be tested in plain Node).
//
// The model is told to copy sentences from the page, but it paraphrases a little
// (curly quotes become straight, a hyphenated line break disappears, one word
// changes). So we match in three steps, from strict to forgiving:
//   1. exact  : normalized quote inside the normalized page text
//   2. compact: same, but with only letters and digits (survives odd spacing and
//               pdf.js splitting one word across two text items)
//   3. fuzzy  : best window of page words by word overlap (>= FUZZY_MIN)
// Every character of the normalized page text remembers which text item and which
// offset in it it came from, so a match maps back to rectangles.
//
// An "item" is { str, hasEOL?, rect?: {x,y,w,h}, fr?: number[] } (what pdf.js getTextContent
// gives, plus the item's box). Rects can be in any unit; results use the same unit.

export const FUZZY_MIN = 0.7;

const re = {
  sq: /[‘’‚‛′`´]/g,
  dq: /[“”„‟″]/g,
  dash: /[‐‑‒–—―−]/g,
  invisible: /[­​‌‍﻿]/g,
  space: /\s/g,
  word: /[\p{L}\p{N}]+/gu,
  alnum: /[\p{L}\p{N}]/u,
};

// One source character → its normalized form ('' to drop it, may be several chars).
function normChar(ch) {
  return ch.normalize('NFKC') // ligatures: "ﬁ" → "fi"
    .replace(re.invisible, '')
    .replace(re.sq, "'")
    .replace(re.dq, '"')
    .replace(re.dash, '-')
    .toLowerCase()
    .replace(re.space, ' ');
}

// Normalize a quote the model wrote: same rules as the page, spaces collapsed,
// quote marks and "..." around it dropped.
export function normQuote(q) {
  let out = '';
  for (const ch of String(q || '')) {
    for (const c of normChar(ch)) {
      if (c === ' ' && (out === '' || out.endsWith(' '))) continue;
      out += c;
    }
  }
  return out.replace(/^[\s"'.…-]+|[\s"'.…-]+$/g, '');
}

// Lowercase letter right after a line break → the hyphen at the end of the previous
// line was a hyphenation hyphen ("under-" / "stand"), so the pieces are one word.
function isLineHyphen(item, next) {
  return item.hasEOL && /[\p{L}]-$/u.test(item.str) && !!next && /^\p{Ll}/u.test(next.str.trimStart());
}

// Is there a visible gap/line change between item and next (so a space belongs there)?
function needsSpace(item, next) {
  if (item.hasEOL || !next) return true;
  const a = item.rect, b = next.rect;
  if (!a || !b) return true;
  const h = a.h || 1;
  if (Math.abs(b.y - a.y) > h * 0.5) return true;
  return b.x - (a.x + a.w) > h * 0.12;
}

export function buildIndex(items) {
  const cs = [], ci = [], co = [];
  const push = (c, i, o) => {
    if (c === ' ' && (cs.length === 0 || cs[cs.length - 1] === ' ')) return;
    cs.push(c); ci.push(i); co.push(o);
  };
  for (let k = 0; k < items.length; k++) {
    const it = items[k], s = String(it.str || '');
    const hyph = isLineHyphen(it, items[k + 1]);
    const end = hyph ? s.length - 1 : s.length;
    for (let o = 0; o < end; o++) for (const c of normChar(s[o])) push(c, k, o);
    if (!hyph && needsSpace(it, items[k + 1])) push(' ', k, s.length);
  }
  const text = cs.join('');
  const alnumText = [], alnumMap = [];
  for (let n = 0; n < cs.length; n++) {
    if (re.alnum.test(cs[n])) { alnumText.push(cs[n]); alnumMap.push(n); }
  }
  return { items, text, ci, co, alnumText: alnumText.join(''), alnumMap, _words: null };
}

// Page words with their character ranges in idx.text (for the fuzzy step).
function words(idx) {
  if (!idx._words) {
    idx._words = [];
    re.word.lastIndex = 0;
    let m;
    while ((m = re.word.exec(idx.text))) idx._words.push({ w: m[0], s: m.index, e: m.index + m[0].length });
  }
  return idx._words;
}

// Characters [c0, c1) of idx.text → rectangles (one per run of text on a line).
function toRects(idx, c0, c1) {
  const runs = new Map(); // item index → { lo, hi }
  for (let n = c0; n < c1; n++) {
    const i = idx.ci[n], o = idx.co[n];
    if (o >= String(idx.items[i].str || '').length) continue; // a separator, not text
    const r = runs.get(i);
    if (r) { r.lo = Math.min(r.lo, o); r.hi = Math.max(r.hi, o + 1); } else runs.set(i, { lo: o, hi: o + 1 });
  }
  const rects = [];
  for (const [i, { lo, hi }] of [...runs].sort((a, b) => a[0] - b[0])) {
    const r = idx.items[i].rect;
    if (!r) continue;
    const it = idx.items[i], len = Math.max(1, String(it.str).length);
    // Partial item: sub-rectangle from measured prefix widths when the item has them
    // (it.fr[k] = fraction of the item's width before character k, length len+1);
    // else the plain character fraction.
    const f0 = it.fr ? it.fr[lo] : lo / len, f1 = it.fr ? it.fr[hi] : hi / len;
    rects.push({ x: r.x + r.w * f0, y: r.y, w: r.w * (f1 - f0), h: r.h });
  }
  // Merge neighbours on the same line into one band.
  const merged = [];
  for (const r of rects) {
    const p = merged[merged.length - 1];
    if (p && Math.abs(p.y - r.y) < p.h * 0.5 && r.x - (p.x + p.w) < p.h * 0.8 && r.x >= p.x - p.h) {
      const x1 = Math.max(p.x + p.w, r.x + r.w), y0 = Math.min(p.y, r.y), y1 = Math.max(p.y + p.h, r.y + r.h);
      p.x = Math.min(p.x, r.x); p.w = x1 - p.x; p.y = y0; p.h = y1 - y0;
    } else merged.push({ ...r });
  }
  return merged;
}

function result(idx, c0, c1, score, kind) {
  while (c0 < c1 && idx.text[c0] === ' ') c0++;
  while (c1 > c0 && idx.text[c1 - 1] === ' ') c1--;
  const rects = toRects(idx, c0, c1);
  return rects.length ? { rects, score, kind, range: [c0, c1] } : null;
}

function fuzzy(qn, idx) {
  const qw = qn.match(re.word) || [];
  const L = qw.length;
  if (L < 3) return null; // too short to trust a fuzzy match
  const pw = words(idx);
  const need = new Map();
  for (const w of qw) need.set(w, (need.get(w) || 0) + 1);
  let best = null;
  for (const W of [L, L + 2]) {
    for (let s = 0; s + Math.min(W, pw.length) <= pw.length; s++) {
      const left = new Map(need);
      let hits = 0, first = -1, last = -1;
      const e = Math.min(pw.length, s + W);
      for (let j = s; j < e; j++) {
        const n = left.get(pw[j].w);
        if (n > 0) { left.set(pw[j].w, n - 1); hits++; if (first < 0) first = j; last = j; }
      }
      const score = hits / L;
      if (score >= FUZZY_MIN && (!best || score > best.score + 1e-9)) best = { score, first, last };
    }
  }
  if (!best) return null;
  return result(idx, pw[best.first].s, pw[best.last].e, best.score, 'fuzzy');
}

/**
 * Find `quote` in one indexed page. Returns { rects, score, kind, range } or null.
 * opts.fuzzy=false → only the exact and compact steps (score 1).
 */
export function matchQuote(quote, idx, { fuzzy: allowFuzzy = true } = {}) {
  const qn = normQuote(quote);
  if (qn.length < 3 || !idx.text) return null;
  let at = idx.text.indexOf(qn);
  if (at >= 0) return result(idx, at, at + qn.length, 1, 'exact');
  let qa = '';
  for (const c of qn) if (re.alnum.test(c)) qa += c;
  if (qa.length >= 6) {
    at = idx.alnumText.indexOf(qa);
    if (at >= 0) return result(idx, idx.alnumMap[at], idx.alnumMap[at + qa.length - 1] + 1, 1, 'compact');
  }
  return allowFuzzy ? fuzzy(qn, idx) : null;
}

// Pages to try, in order: the given page, then its neighbours outward (p, p+1, p-1, p+2, ...).
export function pageOrder(start, count) {
  const s = Math.min(count, Math.max(1, start || 1));
  const out = [s];
  for (let d = 1; out.length < count; d++) {
    if (s + d <= count) out.push(s + d);
    if (s - d >= 1) out.push(s - d);
  }
  return out;
}

// Search several pages. `indexOf(n)` returns a page's index (sync here; doc.js has an
// async twin of this loop). Exact hits win in page order; otherwise the best fuzzy score
// over all pages (a small bonus for the starting page) if it reaches FUZZY_MIN.
export function searchPages(quote, indexOf, count, start) {
  const order = pageOrder(start, count);
  for (const n of order) {
    const m = matchQuote(quote, indexOf(n), { fuzzy: false });
    if (m) return { page: n, ...m };
  }
  let best = null;
  for (const n of order) {
    const m = matchQuote(quote, indexOf(n));
    if (!m) continue;
    const s = m.score + (n === order[0] ? 0.02 : 0);
    if (!best || s > best.s) best = { s, page: n, ...m };
  }
  return best && { page: best.page, rects: best.rects, score: best.score, kind: best.kind, range: best.range };
}

export function unionRect(rects) {
  if (!rects.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
