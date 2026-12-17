// The answer text (owner, 2026-12-09, D-034): the plain answer a good chatbot would give to the
// same prompt. Claude writes it as `answer text="..." [kind=head|item|row|tip|alt]` lines
// (brain/prompt.js ANSWER_TEXT); each line appears when the runner plays it. Since the answer
// card (docs/working/answer-card.md) the lines live in the card's answer area (renderer/chat.js
// hosts them); this module only writes them, it does not place anything.
//
// kind=alt (an ambiguous word's other meanings, "Python turtle: the drawing module") is not a
// line: it goes to the card's header as a chip (onAlt). An unknown kind is written as a point.

const clipText = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
// Markdown a model writes anyway (**bold**, a leading "- " or "# ") is stripped: the panel styles.
const plain = (t) => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*(#+|[-*•])\s+/, '').trim();
// A new table when a row's cell count differs from its table's header (pure: notes.test.mjs).
export const newTable = (headerCells, cells) => headerCells > 0 && cells !== headerCells;
// Is this note line worth its own animation? A point, a tip, a table body row: yes. A heading, a
// table's header row, or a line of one or two words: no (nothing to act out). Pure: notes.test.mjs.
export function animatable(kind, text, headerRow = false) {
  if (kind === 'head' || headerRow) return false;
  return String(text || '').replace(/[|:•\-]/g, ' ').trim().split(/\s+/).filter(Boolean).length >= 3;
}
// What "Animate this" sends: the line's exact wording, its section heading, and for a table row
// its column names, so "Appreciation | Rupee gets stronger | $1 = Rs 85 → Rs 80" reads as
// "Term: Appreciation; Easy meaning: …". Pure: notes.test.mjs.
export function noteIdea({ kind, text, heading = '', columns = null }) {
  let said = String(text || '').trim();
  if (kind === 'row' && columns?.length) {
    const cells = said.split('|').map((c) => c.trim());
    said = cells.map((c, i) => (columns[i] ? `${columns[i]}: ${c}` : c)).join('; ');
  }
  return { text: said, heading: String(heading || '').trim() };
}
// The question "Animate this" asks (app.js animateNote): the idea's words only. Pure: notes.test.mjs.
export function animateQuestion({ text, heading }) {
  return `Animate this one idea from my notes on the whiteboard${heading ? ` (from the part "${heading}")` : ''}:\n"${text}"\n` +
    'Act it out in 2 or 3 short steps: keep what stays the same in view, show what changes with objects and movement, and say what to notice. ' +
    'Use its own numbers and names. Finish with one short line on what changed. Write no answer lines: my notes already say it.';
}

// An `alt` line's chip label and what a click on it asks: "Python turtle: the drawing module"
// → "Python turtle", "I meant Python turtle". Pure: notes.test.mjs.
export function altChip(text) {
  const t = plain(text);
  const label = (t.split(/:\s/)[0] || t).trim().slice(0, 40);
  return label ? { label, question: `I meant ${label}` } : null;
}
// What the card's "Show me" asks: the same question, drawn, with the answer text kept (the card
// already says it). Pure: notes.test.mjs.
export function showMeQuestion(question, lines = []) {
  const said = lines.filter((l) => l.kind !== 'head').slice(0, 6).map((l) => `- ${l.text}`).join('\n');
  return `Show me this as a drawing: ${String(question || '').trim()}\n` +
    (said ? `My notes already say:\n${said}\n` : '') +
    'Act it out in 3 to 5 short drawn steps, one idea each, in the order of my notes. Write no answer lines: my notes already say it.';
}

// The Picture it chip (owner 2026-12-17): the drawing did not land, so the same answer is drawn
// again around the AI's own picture (the brain allows one: input.ownPicture, brain/index.js).
export function pictureItQuestion(question, lines = []) {
  const said = lines.filter((l) => l.kind !== 'head').slice(0, 6).map((l) => `- ${l.text}`).join('\n');
  return `Show me this as a picture: ${String(question || '').trim()}\n` +
    (said ? `My notes already say:\n${said}\n` : '') +
    'The drawing did not help me. Explain it again on one picture of the real thing, part by part, in 4 to 6 short steps. Write no answer lines: my notes already say it.';
}

const KINDS = new Set(['head', 'item', 'row', 'tip']);
// A numbered line: "1. …", "Step 2: …" (R-15: shown without a bullet dot).
export const NUMBERED = /^\s*(step\s*)?\d+\s*[.):]/i;
// "Heading: 1. first step" → the heading and the step (pure: notes.test.mjs).
export const STEP_AFTER_TERM = /^([^:]{2,60}):\s+((?:step\s*)?1\s*[.)]\s+.+)$/i;
// "2. Winds roll…" → { n: '2', rest: 'Winds roll…' }; "Step 3: …" too. Null when not numbered.
export function stepNumber(text) {
  const m = String(text || '').match(/^\s*(?:step\s*)?(\d{1,2})\s*[.):]\s*(.*)$/i);
  return m ? { n: m[1], rest: m[2] } : null;
}
// Code in a line (R-16): `backticked`, or a call with code-like arguments such as range(1, 5),
// print('hi') or len(). "pump(s)" and "f(x)" stay words. Pure: notes.test.mjs.
const CODE = /`([^`\n]+)`|\b([A-Za-z_][\w.]*\((?:|[^()\n]*[\d,'"=][^()\n]*)\))/g;
export function codeSpans(text) {
  const out = [];
  let last = 0;
  const t = String(text || '');
  for (const m of t.matchAll(CODE)) {
    if (m.index > last) out.push({ text: t.slice(last, m.index) });
    out.push({ text: m[1] ?? m[2], code: true });
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push({ text: t.slice(last) });
  return out;
}
// Text into an element, with code spans as <code>.
function fill(el, text) {
  for (const p of codeSpans(text)) el.append(p.code ? h('code', '', p.text) : document.createTextNode(p.text));
  return el;
}

export class AnswerNotes {
  // host: the card's answer area (an element); the card calls attach() once.
  constructor({ onCopy } = {}) {
    this.onCopy = onCopy;
    this.body = null;
    this.lines = [];   // { kind, text, el } in order, for Copy and the step highlight
    this.alts = [];    // { label, question } from kind=alt lines
    this.table = null;
    this.heading = '';
    this.onChange = null; // the card re-renders (a line came, or the answer was cleared)
    this.onAlt = null;
    this.onAnimate = null; // "Show me" on one line (app.js animateNote)
    this.onClear = null;   // just before the answer is cleared (chat.js keeps it for ‹ ›)
    this.onShowAll = null;
    this.playing = false;
    this.busy = false;
  }
  attach(body) { this.body = body; }
  get open() { return this.lines.length > 0; }
  get dragging() { return false; } // the card owns dragging now (ScreenRunner.pinnedContains asks)

  // One answer line. Returns its element (the runner points at it), or null.
  add({ text, kind = 'item' } = {}) {
    let t = plain(text);
    if (!t || !this.body) return null;
    kind = String(kind || 'item').toLowerCase();
    if (kind === 'alt') {
      const chip = altChip(t);
      if (chip && !this.alts.some((a) => a.label === chip.label) && this.alts.length < 4) { this.alts.push(chip); this.onAlt?.(this.alts); }
      return null;
    }
    if (!KINDS.has(kind)) kind = 'item'; // forgiving: an unknown kind is a point
    if (kind === 'tip') t = t.replace(/^remember:\s*/i, '') || t; // the card writes "Remember:" itself
    // "How a tornado forms: 1. Warm air rises…" (owner's card, 2026-12-12): a heading run into its
    // first step. It is written as the heading, then step 1, so the steps line up (I-239).
    const run = kind === 'item' && t.match(STEP_AFTER_TERM);
    if (run) { this.add({ text: run[1], kind: 'head' }); t = run[2]; }
    let row;
    if (kind === 'row') {
      const cells = t.split('|').map((c) => c.trim());
      // Consecutive rows make one table; its first row is the header. A row with another number of
      // cells starts a new table (tester run 1, 2026-12-09).
      if (this.table && newTable(this.table.rows[0]?.cells.length || 0, cells.length)) this.table = null;
      if (!this.table) {
        this.table = h('table', 'np-table');
        this.body.append(this.table);
      }
      const first = !this.table.rows.length;
      row = this.table.insertRow();
      for (const c of cells) row.append(fill(h(first ? 'th' : 'td'), c));
    } else {
      this.table = null;
      if (kind === 'head') row = h('h3', 'np-h', t);
      else if (kind === 'tip') row = fill(h('p', 'np-tip'), t);
      else {
        row = h('p', 'np-item');
        // A numbered step: its number in a drawn circle (.np-n), the text after it.
        const num = stepNumber(t);
        if (num) { row.classList.add('np-num'); row.append(h('span', 'np-n', num.n)); }
        const body = num ? num.rest : t;
        // "Term: meaning" → the term in bold (a short term, not a sentence with a colon in it).
        const m = body.match(/^([^:]{1,40}):\s+(.+)$/);
        if (m && m[1].split(/\s+/).length <= 5) row.append(h('b', '', `${m[1]}:`), document.createTextNode(' '), fill(document.createDocumentFragment(), m[2])); // the highlighter stops at the colon
        else fill(row, body);
        // The answer's first sentence, before any heading: the plain answer, not a point.
        if (!this.lines.length && !num) row.className = 'np-lead';
      }
      this.body.append(row);
    }
    this.lines.push({ kind, text: t, el: row });
    if (kind === 'head') this.heading = t;
    // "Show me" on one line (owner 2026-12-10, was "Animate this"): that idea drawn. Shown on hover
    // or keyboard focus, never on headings or a table's header row, and only after the answer.
    const headerRow = kind === 'row' && row.cells?.[0]?.tagName === 'TH';
    if (this.onAnimate && animatable(kind, t, headerRow)) {
      const idea = noteIdea({ kind, text: t, heading: this.heading, columns: kind === 'row' ? [...this.table.rows[0].cells].map((c) => c.textContent) : null });
      const b = h('button', 'np-anim', 'Show me');
      b.type = 'button';
      b.title = 'Draw just this idea';
      b.setAttribute('aria-label', `Show me: ${clipText(idea.text, 80)}`);
      b.addEventListener('click', (e) => { e.stopPropagation(); if (!this.busy && !this.playing) this.onAnimate(idea, row); });
      if (kind === 'row') row.cells[row.cells.length - 1]?.append(b); // in its last cell: an extra column made the table scroll sideways
      else row.append(b);
      row.classList.add('np-can-anim');
    }
    for (const o of this.body.querySelectorAll('.np-new')) o.classList.remove('np-new');
    row.classList.add('np-new');
    row.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    this.onChange?.();
    return row;
  }
  setPlaying(on) { this.playing = !!on; this.body?.classList.toggle('np-playing', this.playing); }
  // The line being drawn ("Show me" on it): marked, the other buttons quiet. null ends it and
  // gives the keyboard back to that line's button.
  setAnimating(row) {
    const was = this.body?.querySelector('.np-animating');
    was?.classList.remove('np-animating');
    this.busy = !!row;
    this.body?.classList.toggle('np-busy', this.busy);
    if (row) { row.classList.add('np-animating'); const b = row.querySelector('.np-anim'); if (b) b.textContent = 'Drawing…'; return; }
    const b = was?.querySelector('.np-anim');
    if (b) { b.textContent = 'Show me'; if (this.body?.contains(b)) b.focus({ preventScroll: true }); }
  }
  // The kit step playing now: its answer line is marked (card-layout.js stepLine picks it).
  setCurrent(i) {
    for (const o of this.body?.querySelectorAll('.np-current') || []) o.classList.remove('np-current');
    const l = this.lines[i];
    if (!l?.el) return;
    l.el.classList.add('np-current');
    l.el.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }
  // The answer as plain text (Copy): headings on their own line, table rows with " | ".
  text() {
    return this.lines.map((l) => ({ ...l, text: String(l.text).replace(/`([^`\n]+)`/g, '$1') })).map((l) => (l.kind === 'head' ? `\n${l.text}` : l.kind === 'row' ? l.text : l.kind === 'tip' ? `Remember: ${l.text.replace(/^remember:\s*/i, '')}` : `• ${l.text}`)).join('\n').trim();
  }
  copy() { this.onCopy?.(this.text()); }
  // The runner asks the panel to keep off things: the card places itself (chat.js), so nothing.
  place() { this.onChange?.(); }
  // The card's rect (screen px): speech bubbles keep off it (layout.js obstacles).
  rect() { return this.cardRect?.() || null; }
  contains() { return false; } // the card is in the click region on its own (chat.rects)
  // A point beside a line, for the stickman to point at (screen px).
  pointAt(row, fromX) {
    const r = row?.getBoundingClientRect?.();
    if (!r || !r.width) return null;
    return [fromX < r.left ? r.left - 4 : r.right + 4, r.top + r.height / 2];
  }
  clear() {
    this.onClear?.(); // the card keeps the answer going away, for ‹ › (chat.js, I-242)
    this.body?.replaceChildren();
    this.lines = [];
    this.alts = [];
    this.table = null;
    this.heading = '';
    this.busy = false;
    this.onAlt?.(this.alts);
    this.onChange?.();
  }
}
