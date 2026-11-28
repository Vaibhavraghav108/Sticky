// The PDF itself: pdf.js renders each page to a canvas inside a scrollable column,
// and we keep a text index (every text item + its box) so the stickman can find a
// real sentence on the page and point at it. We render the PDF ourselves (product
// rule 3: the stickman never touches real windows or real page text).
//
// Page coordinates: "page px" = CSS pixels from the page's top-left corner at the
// current zoom. Screen coordinates = window (client) pixels.

import * as pdfjs from '../node_modules/pdfjs-dist/build/pdf.mjs';
import { buildIndex, matchQuote, pageOrder, FUZZY_MIN } from './quote.js';

const PDFJS = new URL('../node_modules/pdfjs-dist/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}build/pdf.worker.mjs`;

export const GUTTER = 110;      // free space left and right of the page: the stickman stands there, notes go there
const MAX_PAGE_W = 900;         // css px; wider screens get more gutter instead of a huge page
const PAGE_GAP = 14;

const inOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export class PdfDoc {
  /**
   * @param {HTMLElement} scroller  the scrolling pane
   * @param {HTMLElement} holder    column the pages go in
   * @param {{ tween?: (ms:number, fn:(k:number)=>void) => Promise<void> }} opts
   *        tween: drive animations from the engine clock (speed + stop), else rAF
   */
  constructor(scroller, holder, { tween } = {}) {
    this.scroller = scroller;
    this.holder = holder;
    this.tween = tween || ((ms, fn) => new Promise((res) => {
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        fn(k);
        if (k < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    }));
    this.pages = [];      // { n, el, canvas, svg, w0, h0 (pdf units), index, rendered }
    this.pageCount = 0;
    this.zoom = 1;
    this.onPage = null;   // (n) => void when the visible page changes
    this.io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) this.renderPage(Number(e.target.dataset.n));
    }, { root: scroller, rootMargin: '1500px 0px' });
    this._lastPage = 0;
    scroller.addEventListener('scroll', () => {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => {
        this._raf = 0;
        const n = this.currentPage();
        if (n !== this._lastPage) { this._lastPage = n; this.onPage?.(n); }
      });
    });
  }

  async open(bytes) {
    this.pdf = await pdfjs.getDocument({
      data: bytes,
      isEvalSupported: false,
      cMapUrl: `${PDFJS}cmaps/`, cMapPacked: true,
      standardFontDataUrl: `${PDFJS}standard_fonts/`,
      wasmUrl: `${PDFJS}wasm/`,
      iccUrl: `${PDFJS}iccs/`,
    }).promise;
    this.pageCount = this.pdf.numPages;
    this.holder.textContent = '';
    for (let n = 1; n <= this.pageCount; n++) {
      const page = await this.pdf.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const el = document.createElement('div');
      el.className = 'page';
      el.dataset.n = String(n);
      const canvas = document.createElement('canvas');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'marks');
      el.append(canvas, svg);
      this.holder.append(el);
      this.pages.push({ n, el, canvas, svg, page, w0: vp.width, h0: vp.height, index: null, rendered: 0 });
      this.io.observe(el);
    }
    this.layout();
    this._lastPage = 1;
  }

  // Fit pages to the pane. Called on open and when the window is resized.
  layout() {
    const avail = this.scroller.clientWidth - GUTTER * 2;
    const first = this.pages[0];
    if (!first) return;
    this.zoom = Math.max(0.4, Math.min(2.2, Math.min(avail, MAX_PAGE_W) / first.w0));
    for (const p of this.pages) {
      const w = p.w0 * this.zoom, h = p.h0 * this.zoom;
      p.el.style.width = `${w}px`;
      p.el.style.height = `${h}px`;
      p.el.style.margin = `${PAGE_GAP}px auto`;
      p.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      p.svg.setAttribute('width', w);
      p.svg.setAttribute('height', h);
      p.rendered = 0; // canvas must be redrawn at the new size
    }
    for (const p of this.pages) {
      const r = p.el.getBoundingClientRect(), s = this.scroller.getBoundingClientRect();
      if (r.bottom > s.top - 1500 && r.top < s.bottom + 1500) this.renderPage(p.n);
    }
  }

  pageEl(n) { return this.pages[n - 1]?.el || null; }
  svg(n) { return this.pages[n - 1]?.svg || null; }
  pageSize(n) { const p = this.pages[n - 1]; return p ? { w: p.w0 * this.zoom, h: p.h0 * this.zoom } : null; }

  async renderPage(n) {
    const p = this.pages[n - 1];
    if (!p || p.rendered === this.zoom || p.rendering === this.zoom) return;
    p.rendering = this.zoom;
    try {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const vp = p.page.getViewport({ scale: this.zoom * dpr });
      p.canvas.width = Math.floor(vp.width);
      p.canvas.height = Math.floor(vp.height);
      p.canvas.style.width = `${p.w0 * this.zoom}px`;
      p.canvas.style.height = `${p.h0 * this.zoom}px`;
      await p.page.render({ canvas: p.canvas, viewport: vp }).promise;
      p.rendered = this.zoom;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') console.warn('page render failed', n, err?.message || err);
    }
    p.rendering = 0;
  }

  // ---- text ---------------------------------------------------------------
  // Items with boxes in unscaled page units (y down), cached per page.
  async index(n) {
    const p = this.pages[n - 1];
    if (!p) return null;
    if (p.index) return p.index;
    const vp = p.page.getViewport({ scale: 1 });
    const tc = await p.page.getTextContent();
    const items = [];
    let left = Infinity;
    const mctx = document.createElement('canvas').getContext('2d');
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue; // marked-content markers
      const tx = pdfjs.Util.transform(vp.transform, it.transform);
      const fh = Math.hypot(tx[2], tx[3]) || 10;
      const w = it.width > 0 ? it.width * (vp.scale || 1) : fh * 0.5 * it.str.length;
      // Glyph box: ascent above the baseline, a little descent below it.
      const rect = { x: tx[4], y: tx[5] - fh * 0.9, w, h: fh * 1.15 };
      // Proportional fonts: measure prefix widths with canvas in the item's font, scaled so
      // the whole string equals its real width (the char fraction is the fallback).
      let fr = null;
      if (it.str.length > 1 && w > 0) {
        const fam = tc.styles?.[it.fontName]?.fontFamily;
        mctx.font = `${fh}px ${fam ? `${fam}, ` : ''}sans-serif`;
        const total = mctx.measureText(it.str).width;
        if (total > 0) {
          fr = new Array(it.str.length + 1);
          for (let k = 0; k <= it.str.length; k++) fr[k] = Math.min(1, mctx.measureText(it.str.slice(0, k)).width / total);
          fr[it.str.length] = 1;
        }
      }
      items.push({ str: it.str, hasEOL: !!it.hasEOL, rect, fr });
      if (it.str.trim()) left = Math.min(left, rect.x);
    }
    p.index = buildIndex(items);
    p.index.textLeft = isFinite(left) ? left : 0;
    return p.index;
  }

  // The page's text with line breaks (what the model gets).
  async pageText(n) {
    const idx = await this.index(n);
    if (!idx) return '';
    let out = '';
    for (const it of idx.items) out += it.str + (it.hasEOL ? '\n' : '');
    return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // Find a quote: exact matches first (the given page, its neighbours, then all pages),
  // else the best fuzzy match. Returns { page, rects (page px), score, kind } or null.
  async findQuote(quote, { page } = {}) {
    const order = pageOrder(page || this.currentPage(), this.pageCount);
    let hit = null;
    for (const n of order) {
      const m = matchQuote(quote, await this.index(n), { fuzzy: false });
      if (m) { hit = { page: n, ...m }; break; }
    }
    if (!hit) {
      let best = null;
      for (const n of order) {
        const m = matchQuote(quote, await this.index(n));
        if (!m) continue;
        const s = m.score + (n === order[0] ? 0.02 : 0);
        if (!best || s > best.s) best = { s, page: n, ...m };
      }
      if (best && best.score >= FUZZY_MIN) hit = best;
    }
    if (!hit) return null;
    const k = this.zoom;
    return {
      page: hit.page, score: hit.score, kind: hit.kind,
      rects: hit.rects.map((r) => ({ x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k })),
    };
  }

  // Left edge of the page's text column, in page px (where the page margin ends).
  textLeft(n) { return (this.pages[n - 1]?.index?.textLeft || 0) * this.zoom; }

  // ---- geometry --------------------------------------------------------------
  // Page px rect → window px rect (where it is on screen right now).
  rectOnScreen(n, rect) {
    const b = this.pageEl(n).getBoundingClientRect();
    return { x: b.left + rect.x, y: b.top + rect.y, w: rect.w, h: rect.h };
  }

  // Which page is in the middle of the pane (a bit above centre, where eyes rest).
  currentPage() {
    const s = this.scroller.getBoundingClientRect();
    const y = s.top + s.height * 0.4;
    let best = 1, bestD = Infinity;
    for (const p of this.pages) {
      const r = p.el.getBoundingClientRect();
      if (r.top <= y && r.bottom >= y) return p.n;
      const d = Math.min(Math.abs(r.top - y), Math.abs(r.bottom - y));
      if (d < bestD) { bestD = d; best = p.n; }
    }
    return best;
  }

  // Is this page rect comfortably on screen (not at an edge)?
  isVisible(n, rect) {
    const s = this.scroller.getBoundingClientRect();
    const r = this.rectOnScreen(n, rect);
    return r.y >= s.top + s.height * 0.1 && r.y + r.h <= s.top + s.height * 0.88;
  }

  _scrollTop(top) {
    const max = this.scroller.scrollHeight - this.scroller.clientHeight;
    return Math.max(0, Math.min(max, top));
  }

  async _scrollTo(target) {
    const from = this.scroller.scrollTop;
    target = this._scrollTop(target);
    const dist = Math.abs(target - from);
    if (dist < 4) return false;
    await this.tween(Math.min(1100, 350 + dist * 0.6), (k) => {
      this.scroller.scrollTop = from + (target - from) * inOut(k);
    });
    this.scroller.scrollTop = target; // tweens end early when the engine is stopped
    return true;
  }

  // Top of a page inside the scroller's content.
  _pageTop(n) {
    const s = this.scroller.getBoundingClientRect();
    return this.pageEl(n).getBoundingClientRect().top - s.top + this.scroller.scrollTop;
  }

  scrollToPage(n) {
    n = Math.max(1, Math.min(this.pageCount, Math.round(n) || 1));
    return this._scrollTo(this._pageTop(n) - PAGE_GAP);
  }

  // Bring a rect into view with it about a third from the top. Resolves true if it scrolled.
  async scrollToRect(n, rect, { force = false } = {}) {
    if (!force && this.isVisible(n, rect)) return false;
    const want = this._pageTop(n) + rect.y + rect.h / 2 - this.scroller.clientHeight * 0.36;
    return this._scrollTo(want);
  }
}
