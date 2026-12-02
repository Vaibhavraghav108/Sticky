// Threads: short-term memory of one conversation, like a chat (owner, 2026-12-01: "I read a
// 20-page blog, ask about each page, then: everything we studied, in a short note, or on the
// whiteboard"). Each question and a short note of the answer is a turn. The next question in the
// same thread gets the thread in its message, so follow-ups ("help me write the code") know what
// "this" is. A thread ends when the user starts a new one, or after 30 minutes without a question
// (it stays in the list and can be picked again).
//
// Stored locally (<userData>/threads.json): questions and short text notes only, never
// screenshots. The long-term user model is brain/memory.js; this is separate and short-lived.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const IDLE_MS = 30 * 60 * 1000;   // no question for this long: the next one starts a new thread
const MAX_THREADS = 30;
const MAX_TURNS = 40;
const CONTEXT_CHARS = 5000;        // budget for the THREAD SO FAR lines (~1,200 tokens)

const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

class Threads {
  constructor(file, { now = () => Date.now() } = {}) {
    this.file = file;
    this.now = now;
    this.data = { v: 1, current: null, threads: [] };
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (d && Array.isArray(d.threads)) {
        // keep only well-shaped threads; a thread whose turns are not a list starts empty (and is dropped)
        const threads = d.threads.filter((t) => t && typeof t === 'object' && typeof t.id === 'string')
          .map((t) => ({ ...t, turns: Array.isArray(t.turns) ? t.turns.filter((x) => x && typeof x === 'object') : [], title: typeof t.title === 'string' ? t.title : '', updated: Number.isFinite(t.updated) ? t.updated : 0 }));
        this.data = { v: 1, current: typeof d.current === 'string' ? d.current : null, threads };
        this.prune();
      }
    } catch {}
  }
  // Threads with no turns are not kept (30 empties must not push real threads out); the current
  // one stays, so the thread a question is about to join survives until its first turn.
  prune() { this.data.threads = this.data.threads.filter((t) => t.turns.length || t.id === this.data.current); }
  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (e) { console.log('[threads] save failed', e.message); }
  }
  get(id) { return this.data.threads.find((t) => t.id === id) || null; }
  // The thread a question asked now belongs to (null = it will start a new one).
  current() {
    const t = this.get(this.data.current);
    if (!t) return null;
    return this.now() - t.updated > IDLE_MS ? null : t;
  }
  // For the ask box: { id, title, n } or null.
  info() { const t = this.current(); return t ? { id: t.id, title: t.title, n: t.turns.length } : null; }
  // A question is being asked: its thread (made if needed) and the lines for Claude.
  prepare() {
    let t = this.current();
    if (!t) {
      t = { id: crypto.randomBytes(6).toString('hex'), title: '', created: this.now(), updated: this.now(), turns: [] };
      this.data.current = t.id;
      this.prune();
      this.data.threads.unshift(t);
      this.data.threads = this.data.threads.slice(0, MAX_THREADS);
      this.save();
    }
    return { id: t.id, lines: this.contextLines(t) };
  }
  // turn: { q, kind, memo, said, cards, board }
  addTurn(id, turn) {
    const t = this.get(id);
    if (!t) return null;
    const clean = { at: this.now(), q: clip(turn.q, 200), kind: clip(turn.kind, 20), memo: clip(turn.memo, 260), said: clip(turn.said, 420), cards: clip(turn.cards, 420), board: !!turn.board };
    t.turns.push(clean);
    t.turns = t.turns.slice(-MAX_TURNS);
    t.updated = this.now();
    if (!t.title) t.title = clip(turn.title || turn.memo || turn.q || 'Conversation', 48);
    // The most recently used thread goes first in the list.
    this.data.threads = [t, ...this.data.threads.filter((x) => x !== t)];
    this.data.current = t.id;
    this.save();
    return { id: t.id, title: t.title, n: t.turns.length };
  }
  // "+ New": the next question starts a new thread.
  startNew() { this.data.current = null; this.prune(); this.save(); }
  // Pick an older thread from the list: it becomes current (and counts as used now).
  select(id) {
    const t = this.get(id);
    if (!t) return null;
    t.updated = this.now();
    this.data.current = t.id;
    this.data.threads = [t, ...this.data.threads.filter((x) => x !== t)];
    this.prune();
    this.save();
    return { id: t.id, title: t.title, n: t.turns.length };
  }
  list() {
    return this.data.threads.filter((t) => t.turns.length).slice(0, 20).map((t) => ({ id: t.id, title: t.title, n: t.turns.length, updated: t.updated, current: t.id === this.data.current && !!this.current() }));
  }
  remove(id) { this.data.threads = this.data.threads.filter((t) => t.id !== id); if (this.data.current === id) this.data.current = null; this.save(); }
  forgetAll() { this.data = { v: 1, current: null, threads: [] }; this.save(); }

  // THREAD SO FAR, oldest first. Newer turns keep everything; when the budget runs out, older
  // turns keep only the question and what the content showed (memo).
  contextLines(t) {
    if (!t || !t.turns.length) return [];
    // No times in here: the message must stay the same for the same conversation, so a repeat
    // replays from the cache for free.
    const full = (x, i) => [
      `[${i + 1}] ${x.kind === 'screen' ? 'circled part' : x.kind || 'question'}: ${x.q || '(no words, just "explain")'}`,
      x.memo ? `    it showed: ${x.memo}` : '',
      x.said ? `    you said: ${x.said}` : '',
      x.cards ? `    on cards: ${x.cards}` : '',
      x.board ? '    (you explained it on the whiteboard)' : '',
    ].filter(Boolean).join('\n');
    const short = (x, i) => `[${i + 1}] ${x.q || 'explain'}${x.memo ? ` (it showed: ${x.memo})` : ''}`;
    const parts = t.turns.map(full);
    let total = parts.reduce((a, p) => a + p.length, 0);
    for (let i = 0; i < parts.length - 2 && total > CONTEXT_CHARS; i++) {
      const s = short(t.turns[i], i);
      total -= parts[i].length - s.length;
      parts[i] = s;
    }
    while (total > CONTEXT_CHARS && parts.length > 2) total -= parts.shift().length;
    const n = t.turns.length, shown = parts.length;
    const count = shown < n ? `${n} earlier questions, ${shown} shown` : `${n} earlier ${n === 1 ? 'question' : 'questions'}`;
    return [`THREAD SO FAR (this conversation, oldest first; ${count}):`, ...parts];
  }
}

// What an answer said, for its turn: the says, the note/code cards and the memo line, from the
// script lines Claude wrote (raw lines; JSON code steps included).
function summarizeScript(lines) {
  const said = [], cards = [];
  let memo = '', board = false;
  const q = (line, key) => { const m = line.match(new RegExp(`\\b${key}=("([^"]*)"|(\\S+))`)); return m ? (m[2] ?? m[3]) : ''; };
  for (const raw of lines || []) {
    const line = String(raw).trim().replace(/^\+\s*/, '');
    const act = (line.match(/^(\w+)/) || [])[1]?.toLowerCase();
    if (line.startsWith('{')) {
      try { const s = JSON.parse(line); if (s.do === 'code') cards.push(`code ${s.title || s.lang || ''}: ${String(s.code || '').split('\n').slice(0, 8).join(' ⏎ ')}`); } catch {}
      continue;
    }
    if (act === 'say' || act === 'think') said.push(q(line, 'text'));
    else if (act === 'memo') memo = q(line, 'text') || line.replace(/^memo\s*/i, '');
    else if (act === 'note' && /items=/.test(line)) cards.push(`${q(line, 'title') ? `${q(line, 'title')}: ` : ''}${q(line, 'items')}`);
    else if (act === 'board' || act === 'title') board = true;
    else if ((act === 'table' || act === 'row' || act === 'bars') && cards.length < 6) cards.push(`${act}: ${q(line, 'rows') || q(line, 'items')}`);
  }
  return { said: said.filter(Boolean).join(' / '), cards: cards.join(' | '), memo, board };
}

module.exports = { Threads, summarizeScript, IDLE_MS };
