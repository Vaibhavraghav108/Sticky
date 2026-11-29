// Reading the real page: text blocks near the screen (sent to Claude as numbered
// blocks) and finding a phrase Claude copied from them (a DOM Range we can draw on,
// point at and lift a copy from). Read-only: the page's content is never changed.

const SKIP_SEL = 'script,style,noscript,textarea,select,option,svg,template,canvas,iframe,nav,footer,[role=navigation],[aria-hidden="true"],sticky-page-overlay';
// Not sent to Claude, but kept clear when placing things: pictures, code, tables, and the
// site's own menus, headers and side bars.
const MEDIA_SEL = 'img,video,picture,canvas,svg,iframe,pre,table,nav,header,aside,[role=navigation],[role=banner],[role=complementary]';
const MAX_BLOCK_CHARS = 900;

// Lower case, one kind of quote/dash/space, so "it’s" on the page matches "it's" from Claude.
function normChar(c) {
  if (/\s/.test(c)) return ' ';
  if ('‘’‛′`´'.includes(c)) return "'";
  if ('“”„″«»'.includes(c)) return '"';
  if ('‐‑‒–—―−'.includes(c)) return '-';
  if (c === '…') return '.';
  return c.toLowerCase();
}
export function norm(s) {
  let out = '';
  for (const c of String(s || '')) {
    const n = normChar(c);
    if (n === ' ' && (out === '' || out.endsWith(' '))) continue;
    out += n;
  }
  return out.trim();
}
const isWordChar = (c) => !!c && /[\p{L}\p{N}]/u.test(c);

export class PageText {
  constructor() {
    this.blocks = [];
    this.inlineCache = new WeakMap();
  }

  // Nearest ancestor that is laid out as a block (p, li, div…): the unit we number.
  blockOf(el) {
    let e = el;
    while (e && e !== document.body) {
      let inline = this.inlineCache.get(e);
      if (inline === undefined) {
        const d = getComputedStyle(e).display;
        inline = /^(inline|contents|ruby)/.test(d) && d !== 'inline-block';
        this.inlineCache.set(e, inline);
      }
      if (!inline) return e;
      e = e.parentElement;
    }
    return e || document.body;
  }

  // Text blocks from `above` screens above to `below` screens below the visible part.
  scan({ above = 1.5, below = 2.5, all = false } = {}) {
    const H = innerHeight;
    const blocks = new Map();
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.data.trim() && n.parentElement && !n.parentElement.closest(SKIP_SEL) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    let n, count = 0;
    while ((n = tw.nextNode()) && count < 20000) {
      count++;
      const el = this.blockOf(n.parentElement);
      let b = blocks.get(el);
      if (!b) { b = { el, nodes: [] }; blocks.set(el, b); }
      b.nodes.push(n);
    }
    const out = [];
    for (const b of blocks.values()) {
      const r = b.el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (!all && (r.bottom < -above * H || r.top > H + below * H)) continue;
      const st = getComputedStyle(b.el);
      if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) continue;
      const text = b.nodes.map((x) => x.data).join('').replace(/\s+/g, ' ').trim();
      if (text.length < 2) continue;
      b.text = text;
      out.push(b);
    }
    out.forEach((b, i) => { b.n = i + 1; b.index = null; });
    this.blocks = out;
    this.media = [...document.querySelectorAll(MEDIA_SEL)].filter((m) => {
      if (m.closest('sticky-page-overlay')) return false;
      const r = m.getBoundingClientRect();
      return r.width > 40 && r.height > 20 && r.bottom > -above * H && r.top < H + below * H;
    });
    this.docRects = null;
    return out;
  }

  // Numbered blocks for Claude, plus which ones are on screen now.
  forPrompt() {
    const H = innerHeight;
    const lines = [];
    const visible = [];
    for (const b of this.blocks) {
      const r = b.el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < H) visible.push(b.n);
      const t = b.text.length > MAX_BLOCK_CHARS ? `${b.text.slice(0, MAX_BLOCK_CHARS)}…` : b.text;
      lines.push(`[${b.n}] ${t}`);
    }
    const span = visible.length ? `${visible[0]}-${visible[visible.length - 1]}` : '';
    return { text: lines.join('\n\n'), visible: span };
  }

  // Character index of a block: normalized text + where each character lives in the DOM.
  index(b) {
    if (b.index) return b.index;
    let s = '';
    const pos = [];
    for (const node of b.nodes) {
      const d = node.data;
      for (let i = 0; i < d.length; i++) {
        const c = normChar(d[i]);
        if (c === ' ' && (s === '' || s.endsWith(' '))) continue;
        s += c;
        pos.push([node, i]);
      }
    }
    b.index = { s, pos };
    return b.index;
  }

  // Find a phrase: exact first (preferring whole words), then the longest run of its
  // words that is on the page. `block` (Claude's in=) is searched first, then the blocks
  // nearest the screen.
  find(phrase, { block } = {}) {
    let q = norm(phrase).replace(/^["'.,;:!?()\[\] -]+|["'.,;:!?()\[\] -]+$/g, '');
    if (!q) return null;
    const mid = innerHeight / 2;
    const order = [...this.blocks].sort((a, b) => {
      const ra = a.el.getBoundingClientRect(), rb = b.el.getBoundingClientRect();
      return Math.abs((ra.top + ra.bottom) / 2 - mid) - Math.abs((rb.top + rb.bottom) / 2 - mid);
    });
    const first = this.blocks[Number(block) - 1];
    if (first) order.unshift(first);
    const search = (needle) => {
      let loose = null;
      for (const b of order) {
        const { s } = this.index(b);
        let i = s.indexOf(needle);
        while (i >= 0) {
          if (!isWordChar(s[i - 1]) && !isWordChar(s[i + needle.length])) return { b, i, len: needle.length };
          if (!loose) loose = { b, i, len: needle.length };
          i = s.indexOf(needle, i + 1);
        }
      }
      return loose;
    };
    let hit = search(q);
    let partial = false;
    if (!hit) {
      const words = q.split(' ');
      for (let len = words.length - 1; len >= 1 && !hit; len--) {
        for (let st = 0; st + len <= words.length && !hit; st++) {
          const sub = words.slice(st, st + len).join(' ');
          if (sub.length < (len === 1 ? 4 : 5)) continue;
          hit = search(sub);
        }
      }
      partial = !!hit;
    }
    if (!hit) return null;
    const { pos } = this.index(hit.b);
    const [n0, o0] = pos[hit.i];
    const [n1, o1] = pos[hit.i + hit.len - 1];
    const range = document.createRange();
    range.setStart(n0, o0);
    range.setEnd(n1, o1 + 1);
    return { range, block: hit.b, partial, text: range.toString().replace(/\s+/g, ' ').trim() };
  }

  // A range's line boxes (client px), merged per line.
  static lineRects(range) {
    const out = [];
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      const last = out[out.length - 1];
      if (last && Math.abs(last.top - r.top) < 4 && r.left <= last.right + 6) {
        last.right = Math.max(last.right, r.right); last.left = Math.min(last.left, r.left);
        last.top = Math.min(last.top, r.top); last.bottom = Math.max(last.bottom, r.bottom);
      } else out.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
    return out;
  }

  // Where the text is (client px): every block and big media element, for the layout to
  // avoid (things go in the margins when there are margins).
  clientRects() {
    const out = [];
    for (const b of this.blocks) {
      if (!b.el.isConnected) continue;
      for (const r of b.el.getClientRects()) if (r.width > 1 && r.height > 1) out.push(r);
    }
    for (const m of this.media || []) if (m.isConnected) out.push(m.getBoundingClientRect());
    return out;
  }

  // The reading column on screen now (client px): where most of the text is. Side bars,
  // menus and tables of contents have short items; the article has long paragraphs, so
  // blocks count by their amount of text.
  column() {
    const H = innerHeight;
    const items = [];
    for (const b of this.blocks) {
      if (!b.el.isConnected) continue;
      const r = b.el.getBoundingClientRect();
      if (r.bottom < -H * 0.5 || r.top > H * 1.5 || r.width < 120) continue;
      items.push({ l: r.left, r: r.right, c: (r.left + r.right) / 2, w: b.text.length });
    }
    if (!items.length) return null;
    // Weighted median of the block centres = the middle of the article.
    const byC = [...items].sort((a, b) => a.c - b.c);
    const total = byC.reduce((s, x) => s + x.w, 0);
    let acc = 0, mid = byC[0].c;
    for (const x of byC) { acc += x.w; if (acc >= total / 2) { mid = x.c; break; } }
    const main = items.filter((x) => x.l <= mid && x.r >= mid && x.w >= 40);
    const use = main.length ? main : items;
    const lefts = use.map((x) => x.l).sort((a, b) => a - b), rights = use.map((x) => x.r).sort((a, b) => a - b);
    const q = (arr, f) => arr[Math.min(arr.length - 1, Math.floor(arr.length * f))];
    return { left: q(lefts, 0.1), right: q(rights, 0.9) };
  }
}
