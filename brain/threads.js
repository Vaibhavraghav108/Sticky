// Threads: short-term memory of one conversation, like a chat (owner, 2026-12-01: "I read a
// 20-page blog, ask about each page, then: everything we studied, in a short note, or on the
// whiteboard"). The next question in the same thread gets the thread in its message, so
// follow-ups ("help me write the code") know what "this" is. A thread ends when the user starts
// a new one, or after 30 minutes without a question (it stays in the list and can be picked again).
//
// Stored locally in SQLite (<userData>/history/history.sqlite): every question the moment it is
// asked, then its status, the whole answer script and short summaries (history.md D-022). Never
// screenshots. The long-term user model is brain/memory.js; this is separate.
//
// node:sqlite is synchronous and runs in the main process: each call touches a few rows. Move it
// to a worker if passage search (M2) makes it slow.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const IDLE_MS = 30 * 60 * 1000;   // no question for this long: the next one starts a new thread
const MAX_THREADS = 30;
const CONTEXT_CHARS = 5000;        // budget for the THREAD SO FAR lines (~1,200 tokens)
const MAX_QUESTION = 4000;         // a typed question is at most 500; this only stops abuse
const SCHEMA_VERSION = 1;

const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  at INTEGER NOT NULL, done_at INTEGER,
  status TEXT NOT NULL,                      -- asked | answered | stopped | failed
  input TEXT NOT NULL DEFAULT '',            -- the question exactly as typed
  q TEXT NOT NULL DEFAULT '',                -- the question as sent (a link taken out, spaces tidied)
  kind TEXT NOT NULL DEFAULT '',
  memo TEXT NOT NULL DEFAULT '', said TEXT NOT NULL DEFAULT '', cards TEXT NOT NULL DEFAULT '',
  board INTEGER NOT NULL DEFAULT 0,
  script TEXT NOT NULL DEFAULT '[]',         -- every line of the answer script (JSON array)
  error TEXT NOT NULL DEFAULT '',
  legacy INTEGER NOT NULL DEFAULT 0          -- imported from threads.json: summaries only
);
CREATE INDEX IF NOT EXISTS turns_by_thread ON turns(thread_id, id);
`;

// Opens the database, private to this user. A file that is not a database is set aside (never
// deleted) and a new one started, like a damaged threads.json used to be.
function openDb(file, now) {
  const made = fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  if (made) fs.chmodSync(path.dirname(file), 0o700); // only a folder we made, never e.g. the temp dir
  const open = () => {
    fs.closeSync(fs.openSync(file, 'a', 0o600));
    fs.chmodSync(file, 0o600);
    const db = new DatabaseSync(file);
    try {
      db.exec('PRAGMA busy_timeout = 2000; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
      const v = db.prepare('PRAGMA user_version').get().user_version;
      if (v > SCHEMA_VERSION) throw new Error(`history was written by a newer Sticky (schema ${v})`);
      db.exec(`BEGIN; ${SCHEMA} PRAGMA user_version = ${SCHEMA_VERSION}; COMMIT;`);
    } catch (e) { db.close(); throw e; }
    return db;
  };
  try { return open(); } catch (e) {
    if (e?.errcode !== 26 && e?.errcode !== 11) throw e; // 26 not a database, 11 corrupt
    const aside = `${file}.damaged-${now()}`;
    fs.renameSync(file, aside);
    console.warn(`[threads] history file is damaged, moved to ${aside}; starting fresh`);
    return open();
  }
}

class Threads {
  /** file: the SQLite database. legacy: an old threads.json to import once. */
  constructor(file, { now = () => Date.now(), legacy = null } = {}) {
    this.now = now;
    this.db = openDb(file, now);
    if (legacy) this.importJson(legacy);
    // A turn still 'asked' means the app quit or crashed while it was being answered.
    this.write(() => this.db.prepare("UPDATE turns SET status = 'stopped' WHERE status = 'asked'").run());
  }
  close() { this.db.close(); }

  // A failed write (disk full, locked file) must not break a lesson: log it and go on.
  write(fn) {
    try {
      this.db.exec('BEGIN IMMEDIATE');
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch { /* BEGIN itself failed: nothing to undo */ }
      console.warn('[threads] save failed:', e?.message || e);
      return null;
    }
  }
  meta(key) { return this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value || null; }
  setMeta(key, value) {
    if (value === null) this.db.prepare('DELETE FROM meta WHERE key = ?').run(key);
    else this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
  }

  // Conversations saved by the earlier version. Done once, in one transaction; the old file is
  // left as it was (going back to an older build still finds it).
  importJson(file) {
    if (this.meta('imported_json')) return;
    let d;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
      if (e?.code !== 'ENOENT') console.warn('[threads] cannot read the old threads.json, not imported:', e?.message || e);
      return;
    }
    if (!Array.isArray(d?.threads)) return;
    const done = this.write(() => {
      const thread = this.db.prepare('INSERT OR IGNORE INTO threads (id, title, created, updated) VALUES (?, ?, ?, ?)');
      const turn = this.db.prepare("INSERT INTO turns (thread_id, at, done_at, status, input, q, kind, memo, said, cards, board, legacy) VALUES (?, ?, ?, 'answered', ?, ?, ?, ?, ?, ?, ?, 1)");
      const num = (x) => (Number.isFinite(x) ? Math.round(x) : 0);
      const str = (x) => (typeof x === 'string' ? x : '');
      for (const t of d.threads) {
        if (!t || typeof t.id !== 'string' || !Array.isArray(t.turns) || !t.turns.length) continue;
        if (!thread.run(t.id, str(t.title), num(t.created), num(t.updated)).changes) continue;
        for (const x of t.turns) if (x) turn.run(t.id, num(x.at), num(x.at), str(x.q), str(x.q), str(x.kind), str(x.memo), str(x.said), str(x.cards), x.board ? 1 : 0);
      }
      if (typeof d.current === 'string' && this.get(d.current)) this.setMeta('current', d.current);
      this.setMeta('imported_json', this.now());
      return true;
    });
    if (done) console.log('[threads] imported the earlier conversations from threads.json');
  }

  row(id) { return id ? this.db.prepare('SELECT * FROM threads WHERE id = ?').get(id) || null : null; }
  count(id) { return this.db.prepare('SELECT COUNT(*) AS n FROM turns WHERE thread_id = ?').get(id).n; }
  // A thread with its turns, oldest first.
  get(id) {
    const t = this.row(id);
    if (!t) return null;
    const turns = this.db.prepare('SELECT * FROM turns WHERE thread_id = ? ORDER BY id').all(id)
      .map((x) => ({ ...x, board: !!x.board, legacy: !!x.legacy, script: JSON.parse(x.script) }));
    return { id: t.id, title: t.title, created: t.created, updated: t.updated, turns };
  }
  // The thread a question asked now belongs to (null = it will start a new one).
  current() {
    const t = this.row(this.meta('current'));
    if (!t || this.now() - t.updated > IDLE_MS) return null;
    return this.get(t.id);
  }
  // { id, title, n } of one thread. A thread whose first answer is not in yet has no title.
  summary(id) {
    const t = this.row(id);
    if (!t) return null;
    const first = t.title ? '' : this.db.prepare('SELECT q, input FROM turns WHERE thread_id = ? ORDER BY id LIMIT 1').get(id);
    return { id: t.id, title: t.title || clip(first?.q || first?.input || 'Conversation', 48), n: this.count(id) };
  }
  // For the ask box: { id, title, n } or null.
  info() { const t = this.current(); return t && t.turns.length ? this.summary(t.id) : null; }
  // For History: the current thread's turns (without the long scripts), or null.
  turns() { const t = this.current(); return t && t.turns.length ? { id: t.id, title: this.summary(t.id).title, turns: t.turns.map(({ script, ...x }) => x) } : null; }
  // A question is being asked: its thread (made if needed) and the lines for Claude.
  prepare() {
    let t = this.current();
    if (!t) {
      t = { id: crypto.randomBytes(6).toString('hex'), turns: [] };
      this.write(() => {
        this.db.prepare('DELETE FROM threads WHERE id NOT IN (SELECT thread_id FROM turns)').run();
        this.db.prepare('INSERT INTO threads (id, created, updated) VALUES (?, ?, ?)').run(t.id, this.now(), this.now());
        this.db.prepare('DELETE FROM threads WHERE id NOT IN (SELECT id FROM threads ORDER BY updated DESC, rowid DESC LIMIT ?)').run(MAX_THREADS);
        this.setMeta('current', t.id);
      });
    }
    return { id: t.id, lines: this.contextLines(t) };
  }
  // The question is saved as soon as it is asked. Returns the turn id (null: could not save).
  // Only asking, + New and picking a thread change the current thread.
  begin(threadId, { q = '', kind = '' } = {}) {
    return this.write(() => {
      if (!this.row(threadId)) return null;
      const at = this.now();
      const text = String(q || '').slice(0, MAX_QUESTION);
      const r = this.db.prepare("INSERT INTO turns (thread_id, at, status, input, q, kind) VALUES (?, ?, 'asked', ?, ?, ?)").run(threadId, at, text, text, clip(kind, 20));
      this.db.prepare('UPDATE threads SET updated = ? WHERE id = ?').run(at, threadId);
      this.setMeta('current', threadId);
      return Number(r.lastInsertRowid);
    });
  }
  // How a turn ended: status 'answered' | 'stopped' | 'failed', with what was written by then.
  // Never changes the current thread: the user may have pressed + New meanwhile (I-108).
  finish(turnId, { status = 'answered', q, kind, memo, said, cards, board, script = [], error = '', title = '' } = {}) {
    if (turnId == null) return null;
    return this.write(() => {
      const x = this.db.prepare("SELECT thread_id, q, kind FROM turns WHERE id = ? AND status = 'asked'").get(turnId);
      if (!x) return null; // already finished, or its thread is gone
      const at = this.now();
      this.db.prepare('UPDATE turns SET status = ?, done_at = ?, q = ?, kind = ?, memo = ?, said = ?, cards = ?, board = ?, script = ?, error = ? WHERE id = ?')
        .run(status, at, String(q ?? x.q).slice(0, MAX_QUESTION), clip(kind || x.kind, 20), String(memo || ''), String(said || ''), String(cards || ''), board ? 1 : 0, JSON.stringify(script), clip(error, 300), turnId);
      const name = status === 'answered' ? clip(title || memo || q || x.q || 'Conversation', 48) : '';
      this.db.prepare("UPDATE threads SET updated = ?, title = CASE WHEN title = '' THEN ? ELSE title END WHERE id = ?").run(at, name, x.thread_id);
      return this.summary(x.thread_id);
    });
  }
  // The question turned out to be empty (nothing to explain): forget it.
  drop(turnId) {
    if (turnId != null) this.write(() => this.db.prepare("DELETE FROM turns WHERE id = ? AND status = 'asked'").run(turnId));
  }
  // Ask and answer in one go (tests and tools).
  addTurn(id, turn) {
    const turnId = this.begin(id, turn);
    return turnId == null ? null : this.finish(turnId, turn);
  }
  // "+ New": the next question starts a new thread.
  startNew() { this.write(() => this.setMeta('current', null)); }
  // Pick an older thread from the list: it becomes current (and counts as used now).
  select(id) {
    if (!this.row(id)) return null;
    this.write(() => {
      this.db.prepare('UPDATE threads SET updated = ? WHERE id = ?').run(this.now(), id);
      this.setMeta('current', id);
    });
    return this.summary(id);
  }
  list() {
    const cur = this.current()?.id;
    return this.db.prepare('SELECT id, updated FROM threads WHERE id IN (SELECT thread_id FROM turns) ORDER BY updated DESC, rowid DESC LIMIT 20').all()
      .map((t) => ({ ...this.summary(t.id), updated: t.updated, current: t.id === cur }));
  }
  remove(id) {
    this.write(() => {
      this.db.prepare('DELETE FROM threads WHERE id = ?').run(id);
      if (this.meta('current') === id) this.setMeta('current', null);
    });
  }

  // THREAD SO FAR, oldest first. Newer turns keep everything; when the budget runs out, older
  // turns keep only the question and what the content showed (memo).
  contextLines(t) {
    if (!t || !t.turns.length) return [];
    // No times in here: the message must stay the same for the same conversation, so a repeat
    // replays from the cache for free.
    // The whole answer is stored; the note takes a clipped part of it.
    const unfinished = { stopped: 'stopped before the answer finished', failed: 'the answer failed', asked: 'not answered yet' };
    const full = (x, i) => [
      `[${i + 1}] ${x.kind === 'screen' ? 'circled part' : x.kind || 'question'}: ${clip(x.q, 200) || '(no words, just "explain")'}`,
      x.memo ? `    it showed: ${clip(x.memo, 260)}` : '',
      x.said ? `    you said: ${clip(x.said, 420)}` : '',
      x.cards ? `    on cards: ${clip(x.cards, 420)}` : '',
      x.board ? '    (you explained it on the whiteboard)' : '',
      unfinished[x.status] ? `    (${unfinished[x.status]})` : '',
    ].filter(Boolean).join('\n');
    const short = (x, i) => `[${i + 1}] ${clip(x.q, 200) || 'explain'}${x.memo ? ` (it showed: ${clip(x.memo, 260)})` : ''}${unfinished[x.status] ? ` (${unfinished[x.status]})` : ''}`;
    const parts = t.turns.map(full);
    let total = parts.reduce((a, p) => a + p.length, 0);
    for (let i = 0; i < parts.length - 2 && total > CONTEXT_CHARS; i++) {
      const s = short(t.turns[i], i);
      total -= parts[i].length - s.length;
      parts[i] = s;
    }
    while (total > CONTEXT_CHARS && parts.length > 2) total -= parts.shift().length;
    return [`THREAD SO FAR (this conversation, oldest first; ${t.turns.length} earlier ${t.turns.length === 1 ? 'question' : 'questions'}):`, ...parts];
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
      try { const s = JSON.parse(line); if (s.do === 'code') cards.push(`code ${s.title || s.lang || ''}: ${String(s.code || '').split('\n').slice(0, 8).join(' ⏎ ')}`); } catch { /* not a JSON line: nothing to summarise */ }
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

module.exports = { Threads, summarizeScript };
