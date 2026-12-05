// Turns "what the user is looking at" into a small, focused piece of text.
//
// This is the biggest token saver: we never send a whole web page or PDF.
//   1. Extract clean text (article body only, no menus/ads/scripts).
//   2. Trim it to a token budget, keeping the paragraphs most related to what
//      the user selected (or to the title), in their original order.
//
// Sources: selected text / clipboard, web page URL, PDF (URL or file),
// YouTube URL (transcript), plain text or code files.

const fs = require('fs');
const path = require('path');

const BUDGET_TOKENS = 1100; // content sent per request (≈ 4,400 characters)
const FOCUS_MAX_CHARS = 600;
const FETCH_TIMEOUT_MS = 10000;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const approxTokens = (s) => Math.ceil(s.length / 4);

// --------------------------------------------------------------- cleaning
function clean(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/[ \t ]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function looksLikeCode(text) {
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.length < 2) return /[;{}]|=>|\bdef\b|\bfunction\b|\breturn\b/.test(text) && text.length < 300;
  const codey = lines.filter((l) =>
    /[;{}()]\s*$|^\s*(def|class|function|return|if|for|while|import|from|const|let|var|public|private|#include|fn|int|void)\b|=>|==|\+=/.test(l),
  ).length;
  return codey / lines.length > 0.35;
}

function isUrl(s) {
  return /^https?:\/\/\S+$/i.test(s.trim());
}

// --------------------------------------------------------------- trimming
const STOP = new Set('the a an and or of to in on for is are was were be been it this that with as by at from but not your you we they he she its can will has have had do does did what which who how why when where'.split(' '));
const words = (s) => (s.toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu) || []).filter((w) => !STOP.has(w));

/**
 * Keep the most relevant paragraphs within the budget, in original order.
 * Relevance = shared words with the focus (selection/title) + a small bonus
 * for being early in the document (intros usually define the topic).
 */
function trimToBudget(text, focus, budgetTokens = BUDGET_TOKENS) {
  if (approxTokens(text) <= budgetTokens) return text;
  // A paragraph bigger than a fifth of the budget is cut into pieces at sentence ends, so one
  // huge paragraph (a law page's whole commentary) can't be dropped as a whole.
  const piece = Math.max(400, Math.floor(budgetTokens * 4 / 5));
  const paras = text.split(/\n{2,}|\n(?=\S)/).map((p) => p.trim()).filter((p) => p.length > 1).flatMap((p) => {
    if (p.length <= piece) return [p];
    const out = [];
    let cur = '';
    for (const sent of p.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) || [p]) {
      if (cur && cur.length + sent.length > piece) { out.push(cur.trim()); cur = ''; }
      cur += sent;
    }
    if (cur.trim()) out.push(cur.trim());
    return out.flatMap((c) => (c.length > piece * 1.5 ? c.match(new RegExp(`[\\s\\S]{1,${piece}}`, 'g')) : [c]));
  });
  const focusWords = new Set(words(focus || ''));
  const scored = paras.map((p, i) => {
    const w = words(p);
    let overlap = 0;
    for (const x of w) if (focusWords.has(x)) overlap++;
    const density = w.length ? overlap / Math.sqrt(w.length) : 0;
    const early = Math.max(0, 1 - i / 12) * 0.6;
    const heading = p.length < 80 && !/[.!?]$/.test(p) ? 0.15 : 0;
    // A paragraph containing the exact selection is always kept.
    const exact = focus && focus.length > 20 && p.includes(focus.slice(0, 60)) ? 100 : 0;
    return { i, p, score: density + early + heading + exact };
  });
  const budgetChars = budgetTokens * 4;
  const chosen = [];
  let used = 0;
  for (const s of [...scored].sort((a, b) => b.score - a.score)) {
    const cost = s.p.length + 2;
    if (used + cost > budgetChars) {
      if (chosen.length === 0) { chosen.push({ ...s, p: s.p.slice(0, budgetChars) }); used = budgetChars; }
      continue;
    }
    chosen.push(s);
    used += cost;
  }
  chosen.sort((a, b) => a.i - b.i);
  // Mark gaps so the model knows text was skipped.
  const out = [];
  let prev = -1;
  for (const c of chosen) {
    if (prev >= 0 && c.i !== prev + 1) out.push('…');
    out.push(c.p);
    prev = c.i;
  }
  return out.join('\n\n');
}

// --------------------------------------------------------------- fetching
async function fetchWithTimeout(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal, headers: { 'user-agent': UA, 'accept-language': 'en', ...(opts.headers || {}) } });
  } finally {
    clearTimeout(t);
  }
}

// HTML → text that keeps paragraph/cell boundaries (plain textContent glues
// "Domain Name System" and "Communication protocol" together).
function htmlText(html) {
  const { parseHTML } = require('linkedom');
  const spaced = String(html)
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|pre|table|ul|ol|dd|dt|figcaption)>/gi, '\n\n')
    .replace(/<\/(td|th)>/gi, ' | ');
  const { document } = parseHTML(`<!doctype html><html><body>${spaced}</body></html>`);
  return clean(document.body?.textContent || '');
}

async function htmlToArticle(html) {
  const { parseHTML } = require('linkedom');
  const { Readability } = require('@mozilla/readability');
  const { document } = parseHTML(html);
  const title = document.querySelector('title')?.textContent?.trim() || '';
  // Fallback: visible text of the body without navigation and forms.
  const body = String(html).replace(/<(nav|header|footer|aside|form|script|style)[\s\S]*?<\/\1>/gi, ' ');
  const m = body.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  const whole = () => htmlText(m ? m[1] : body);
  try {
    const article = new Readability(document, { charThreshold: 200 }).parse();
    if (article?.content && article.textContent?.trim().length > 200) {
      const text = htmlText(article.content);
      // Readability keeps one container. On short pages with several parts (Indian Kanoon:
      // the law's text, then an editorial comment) it can drop the main part. If the whole
      // page is not much longer, take all of it (trimToBudget keeps the relevant parts).
      const all = whole();
      return { title: article.title || title, text: all.length < text.length * 2 && all.length < 12000 ? all : text };
    }
  } catch { /* Readability failed: fall back to the whole page text below */ }
  return { title, text: whole() };
}

let pdfjsPromise = null;
async function pdfToText(data, { maxPages = 40 } = {}) {
  pdfjsPromise ||= import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfjs = await pdfjsPromise;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, useSystemFonts: false }).promise;
  let title = '';
  try { title = (await doc.getMetadata())?.info?.Title || ''; } catch { /* no metadata: the title stays empty */ }
  const pages = [];
  const n = Math.min(doc.numPages, maxPages);
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    const lines = [];
    for (const item of content.items) {
      line += item.str;
      if (item.hasEOL) { lines.push(line); line = ''; }
    }
    if (line) lines.push(line);
    pages.push(lines.join('\n'));
  }
  // pageTexts: for the saved copy (page numbers); partial: pages beyond the limit were not read.
  return { title, text: clean(pages.join('\n\n')), pages: doc.numPages, pageTexts: pages.map(clean), partial: doc.numPages > n };
}

// YouTube: read the caption track listed in the watch page. YouTube changes
// this often; when it fails, the user can open "Show transcript" on YouTube,
// select the text and tap the stickman instead.
async function youtubeTranscript(url) {
  const id = (url.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1];
  if (!id) throw new Error('Not a YouTube video link');
  const page = await (await fetchWithTimeout(`https://www.youtube.com/watch?v=${id}&hl=en`)).text();
  const title = (page.match(/<title>([^<]*)<\/title>/) || [])[1]?.replace(/ - YouTube$/, '') || '';
  const m = page.match(/"captionTracks":(\[.*?\])/);
  if (!m) throw new Error("This video has no captions I can read. Select its transcript on YouTube and tap me.");
  const tracks = JSON.parse(m[1]);
  const track = tracks.find((t) => /^en/.test(t.languageCode) && t.kind !== 'asr') || tracks.find((t) => /^en/.test(t.languageCode)) || tracks[0];
  const xml = await (await fetchWithTimeout(track.baseUrl)).text();
  const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '');
  const parts = [...xml.matchAll(/<(?:text|p)[^>]*>([\s\S]*?)<\/(?:text|p)>/g)].map((x) => decode(x[1]).trim()).filter(Boolean);
  if (!parts.length) throw new Error("I can't download this video's transcript. On YouTube, click '...more' → 'Show transcript', select it, and tap me.");
  // Group caption fragments into ~paragraphs of 6 lines for trimming.
  const paras = [];
  for (let i = 0; i < parts.length; i += 6) paras.push(parts.slice(i, i + 6).join(' '));
  return { title, text: clean(paras.join('\n\n')) };
}

async function fromUrl(url) {
  if (/youtube\.com|youtu\.be/i.test(url)) return { kind: 'youtube transcript', ...(await youtubeTranscript(url)) };
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Couldn't open the link (HTTP ${res.status})`);
  const type = res.headers.get('content-type') || '';
  if (type.includes('pdf') || /\.pdf($|\?)/i.test(url)) {
    return { kind: 'pdf', ...(await pdfToText(Buffer.from(await res.arrayBuffer()))) };
  }
  const html = await res.text();
  return { kind: 'web page', ...(await htmlToArticle(html, url)) };
}

async function fromFile(file) {
  const ext = path.extname(file).toLowerCase();
  const data = fs.readFileSync(file);
  if (ext === '.pdf') return { kind: 'pdf', ...(await pdfToText(data)), title: path.basename(file) };
  if (ext === '.html' || ext === '.htm') return { kind: 'web page', ...(await htmlToArticle(data.toString('utf8'))) };
  const text = clean(data.toString('utf8'));
  const code = looksLikeCode(text);
  return { kind: code ? 'code' : 'text', title: path.basename(file), text, ...(code ? { original: data.toString('utf8') } : {}) };
}

/**
 * Build the context for one request.
 * input: { text?, url?, file?, focus? }
 * returns { kind, title, text, focus, source? } (text already trimmed, source not), or throws.
 */
async function buildContext(input) {
  let doc;
  const question = clean(input.question || '').slice(0, 500);
  let focus = clean(input.focus || '') || question;
  const raw = clean(input.text || '');

  // A link typed into the ask box ("explain https://… like a kid"): read that page, like
  // Claude Code reads a link it is given; the rest of what was typed is the instruction.
  if (question && !input.file && !input.url && !raw) {
    const m = question.match(/\bhttps?:\/\/[^\s<>"']+|\bwww\.[^\s<>"']+\.[a-z]{2,}[^\s<>"']*/i);
    if (m) {
      const link = m[0].replace(/[).,;!?]+$/, '');
      const rest = clean(question.replace(m[0], ' ')).replace(/^[\s:,-]+|[\s:,-]+$/g, '');
      return buildContext({ url: /^www\./i.test(link) ? `https://${link}` : link, question: rest || 'explain what this page is about' });
    }
  }
  // Just a typed question, nothing attached.
  if (question && !input.file && !input.url && !raw) {
    return { kind: 'question', title: '', focus: '', question, text: '' };
  }

  if (input.file) doc = await fromFile(input.file);
  else if (input.url) doc = await fromUrl(input.url);
  else if (raw && isUrl(raw)) doc = await fromUrl(raw);
  else if (raw) {
    // Selected/copied text: it IS the focus. Short selections go as-is.
    const code = looksLikeCode(raw);
    const kind = code ? 'code' : 'selected text';
    const sent = trimToBudget(raw, question, code ? 1400 : BUDGET_TOKENS);
    return { kind, title: '', focus: '', question, text: sent, excerpt: sent !== raw, source: { kind, title: '', text: code ? String(input.text) : raw } };
  } else {
    throw new Error('nothing to explain');
  }

  if (!doc.text || doc.text.length < 20) throw new Error("I couldn't find readable text there");
  if (focus.length > FOCUS_MAX_CHARS) focus = focus.slice(0, FOCUS_MAX_CHARS) + '…';
  const text = trimToBudget(doc.text, focus || doc.title || '', BUDGET_TOKENS);
  // source: everything that was read, for follow-ups (brain/threads.js). Code keeps its indentation.
  const source = { kind: doc.kind, title: doc.title || '', text: doc.original || doc.text, pages: doc.pageTexts, partial: !!doc.partial };
  return { kind: doc.kind, title: doc.title || '', focus: question ? '' : focus, question, text, excerpt: text !== doc.text || !!doc.partial, source };
}

module.exports = { buildContext, trimToBudget, approxTokens };
