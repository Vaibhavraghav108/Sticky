// Threads: short-term memory of one conversation, like a chat (owner, 2026-12-01: "I read a
// 20-page blog, ask about each page, then: everything we studied, in a short note, or on the
// whiteboard"). The next question in the same thread gets the thread in its message, so
// follow-ups ("help me write the code") know what "this" is. A thread ends when the user starts
// a new one, or after 30 minutes without a question (it stays in the list and can be picked again).
//
// Stored locally in SQLite (<userData>/history/history.sqlite): every question the moment it is
// asked, then its status, the whole answer script and short summaries (history.md D-022), and the
// text the user selected or attached, split into passages (brain/retrieval.js). Never
// screenshots.
//
// node:sqlite is synchronous and runs in the main process: saving one 40-page PDF and searching
// it take milliseconds. Move it to a worker if that stops being true.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const { normalize, splitPassages, choose, queryTerms } = require('./retrieval');
const { threadNote } = require('./note');

const IDLE_MS = 30 * 60 * 1000;   // no question for this long: the next one starts a new thread
const MAX_THREADS = 30;            // the default; Settings → Memory chooses (LIMITS)
const LIMITS = [30, 100, 300];
const MAX_QUESTION = 4000;         // a typed question is at most 500; this only stops abuse
const MAX_SOURCE_CHARS = 200000;   // one source (a 40-page PDF is about 120,000)
const MAX_SOURCES = 20;            // per thread, the oldest goes first
const SCHEMA_VERSION = 2;          // 2: saved source text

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
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  hash TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
  partial INTEGER NOT NULL DEFAULT 0,        -- only part of the original could be kept
  created INTEGER NOT NULL,
  UNIQUE (thread_id, hash)
);
CREATE TABLE IF NOT EXISTS turn_sources (
  turn_id INTEGER NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
  source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  PRIMARY KEY (turn_id, source_id)
);
CREATE TABLE IF NOT EXISTS passages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL, page INTEGER, heading TEXT NOT NULL DEFAULT '', text TEXT NOT NULL,
  search TEXT NOT NULL                       -- heading and text in one spelling (normalize)
);
CREATE INDEX IF NOT EXISTS passages_by_source ON passages(source_id, ord);
-- Word search. The mark category keeps Hindi words whole (unicode61 alone splits them).
CREATE VIRTUAL TABLE IF NOT EXISTS passages_fts USING fts5(search, content='passages', content_rowid='id', tokenize="porter unicode61 categories 'L* N* Co M*'");
CREATE TRIGGER IF NOT EXISTS passages_added AFTER INSERT ON passages BEGIN
  INSERT INTO passages_fts (rowid, search) VALUES (new.id, new.search);
END;
CREATE TRIGGER IF NOT EXISTS passages_removed AFTER DELETE ON passages BEGIN
  INSERT INTO passages_fts (passages_fts, rowid, search) VALUES ('delete', old.id, old.search);
END;
INSERT INTO passages_fts (passages_fts, rank) VALUES ('secure-delete', 1);
`;

// Opens the database, private to this user. A file that is not a database is set aside (never
// deleted) and a new one started, like a damaged threads.json used to be.
function openDb(file, now) {
  // ':memory:' = a temporary conversation: nothing touches the disk and it ends with the process.
  if (file === ':memory:') {
    const db = new DatabaseSync(file);
    db.exec(`PRAGMA foreign_keys = ON; ${SCHEMA} PRAGMA user_version = ${SCHEMA_VERSION};`);
    return db;
  }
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

// A question about the user's own past chats: it names themselves, the past and what they did.
const HISTORY_WORDS = /\b(what|which|did|do|have|had|was|were|i|we|my|our|us|me|the|a|an|about|study|studied|learn|learned|learnt|read|discuss|discussed|talk|talked|cover|covered|ask|asked|chat|chats|conversation|conversations|question|questions|lesson|lessons|yesterday|today|last|this|week|month|time|session|earlier|previous|previously|before|ago|history|past|old|remind|tell|show|list)\b/gi;
// "Recap" (release 0.2.0, the menu's "What did I learn this week?"): this week, today, recently
// and "so far" count as the past too, and "recap my week" / "summarise what I learned" ask for it.
const RECAP = /\b(recap|sum+ari[sz]e|summary)\b/i;
function asksHistory(q) {
  const me = /\b(i|we|my|our|us)\b/i.test(q);
  if (/\bwill\b/i.test(q)) return false; // the future ("what will I learn this week"), not history
  if (me && RECAP.test(q) && /\b(week|today|month|learn(ed|t)?|stud(y|ied)|so far|recently)\b/i.test(q)) return true;
  return me
    && /\b(yesterday|today|recently|so far|(last|this) (week|month|time|session)|earlier|previous(ly)?|before|ago|history|past|old)\b/i.test(q)
    && /\b(ask(ed)?|stud(y|ied)|learn(ed|t)?|read|discuss(ed)?|talk(ed)?|cover(ed)?|chats?|conversations?|questions?|lessons?)\b/i.test(q);
}

class Threads {
  /** file: the SQLite database. legacy: an old threads.json to import once. */
  constructor(file, { now = () => Date.now(), legacy = null, limit = MAX_THREADS } = {}) {
    this.now = now;
    this.limit = LIMITS.includes(limit) ? limit : MAX_THREADS;
    this.legacy = legacy;
    this.db = openDb(file, now);
    if (legacy) this.importJson(legacy);
    // A turn still 'asked' means the app quit or crashed while it was being answered.
    this.write(() => this.db.prepare("UPDATE turns SET status = 'stopped' WHERE status = 'asked'").run());
  }
  close() { this.db.close(); }
  // How many conversations are kept; the oldest goes when a new one would exceed it.
  setLimit(n) { if (LIMITS.includes(n)) this.limit = n; }
  stored() { return this.db.prepare('SELECT COUNT(*) AS n FROM threads WHERE id IN (SELECT thread_id FROM turns)').get().n; }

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
  prepare(question = '') {
    let t = this.current();
    if (!t) {
      t = { id: crypto.randomBytes(6).toString('hex'), turns: [] };
      this.write(() => {
        this.db.prepare('DELETE FROM threads WHERE id NOT IN (SELECT thread_id FROM turns)').run();
        this.db.prepare('INSERT INTO threads (id, created, updated) VALUES (?, ?, ?)').run(t.id, this.now(), this.now());
        this.db.prepare('DELETE FROM threads WHERE id NOT IN (SELECT id FROM threads ORDER BY updated DESC, rowid DESC LIMIT ?)').run(this.limit);
        this.setMeta('current', t.id);
      });
    }
    // earlier: this conversation's earlier questions (oldest first), read again only for the
    // learner's age (brain/audience.js ageOf): a follow-up keeps "I'm 8" without storing it.
    return { id: t.id, lines: this.contextLines(t, question), earlier: t.turns.map((x) => String(x?.q || '')).filter(Boolean) };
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
    return this.db.prepare('SELECT id, updated FROM threads WHERE id IN (SELECT thread_id FROM turns) ORDER BY updated DESC, rowid DESC LIMIT ?').all(this.limit)
      .map((t) => ({ ...this.summary(t.id), updated: t.updated, current: t.id === cur }));
  }
  // The user renames a conversation.
  rename(id, title) {
    const name = clip(title, 48);
    if (!name || !this.row(id)) return null;
    this.write(() => this.db.prepare('UPDATE threads SET title = ? WHERE id = ?').run(name, id));
    return this.summary(id);
  }
  // Search every conversation (title, questions, answers) by words: newest first.
  find(query) {
    const terms = queryTerms(String(query || '')).slice(0, 6);
    if (!terms.length) return this.list();
    const like = (t) => `%${t.replace(/[\\%_]/g, '\\$&')}%`;
    const hit = terms.map(() => "(lower(t.title) LIKE ? ESCAPE '\\' OR lower(u.input) LIKE ? ESCAPE '\\' OR lower(u.q) LIKE ? ESCAPE '\\' OR lower(u.memo) LIKE ? ESCAPE '\\' OR lower(u.said) LIKE ? ESCAPE '\\')").join(' AND ');
    const args = terms.flatMap((w) => Array(5).fill(like(w)));
    const cur = this.current()?.id;
    return this.db.prepare(`SELECT t.id, t.updated FROM threads t WHERE t.id IN (SELECT t2.id FROM threads t2 JOIN turns u ON u.thread_id = t2.id WHERE ${hit.replaceAll('t.', 't2.')}) ORDER BY t.updated DESC, t.rowid DESC LIMIT 20`).all(...args)
      .map((t) => ({ ...this.summary(t.id), updated: t.updated, current: t.id === cur }));
  }
  // For a question about the user's own history ("what did we study last week?"): a short block
  // about OTHER conversations, newest first, only those in the time asked for (and matching any
  // topic words). '' when the question is not about history. Local; no AI call decides this.
  episodes(question, { exclude = null, budget = 2200 } = {}) {
    const q = String(question || '');
    if (!asksHistory(q)) return '';
    const now = this.now(), day = 86400000;
    const since = /\b(yesterday)\b/i.test(q) ? now - 2 * day : /\b(today|earlier today)\b/i.test(q) ? now - day : /\b((last|this) week|recently|my week)\b/i.test(q) ? now - 8 * day : /\b(last|this) month\b/i.test(q) ? now - 32 * day : 0;
    // A recap ("what did I learn"): each chat also says what its answers said, so the recap can
    // tell what was learned, not only what was asked.
    const learned = RECAP.test(q) || /\blearn(ed|t)?\b/i.test(q);
    const topic = queryTerms(q.replace(HISTORY_WORDS, ' ')).slice(0, 4);
    let rows = this.list().filter((t) => t.id !== exclude && t.updated >= since);
    if (topic.length) { const ids = new Set(this.find(topic.join(' ')).map((t) => t.id)); const m = rows.filter((t) => ids.has(t.id)); if (m.length) rows = m; }
    const when = (at) => { const d = Math.floor((now - at) / day); return d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
    const lines = [];
    let used = 0;
    for (const t of rows.slice(0, 8)) {
      const turns = this.db.prepare('SELECT q, input, said FROM turns WHERE thread_id = ? ORDER BY id').all(t.id);
      const asked = turns.map((x) => clip(x.q || x.input, 70)).filter(Boolean);
      const said = learned ? turns.map((x) => clip(x.said, 110)).filter(Boolean).slice(0, 2).join(' / ') : '';
      const line = `- ${when(t.updated)}, "${t.title}" (${t.n} ${t.n === 1 ? 'question' : 'questions'}): ${asked.slice(0, 4).join(' | ')}${said ? ` (answered: ${said})` : ''}`;
      if (used + line.length > budget) break;
      lines.push(line);
      used += line.length;
    }
    if (!lines.length) return 'OTHER CONVERSATIONS: the user asks about their history, but nothing saved matches. Say so; never guess what they studied.';
    return `OTHER CONVERSATIONS (the user asked about their own history; these are their earlier chats, newest first, possibly not all of them; answer from this list only, never guess):\n${lines.join('\n')}`;
  }
  // The user deletes a conversation: its turns, source text and search words go, and so does the
  // copy an earlier version left in threads.json. True = gone.
  remove(id) {
    const ok = this.write(() => {
      this.db.prepare('DELETE FROM threads WHERE id = ?').run(id);
      if (this.meta('current') === id) this.setMeta('current', null);
      return true;
    });
    if (ok && this.legacy) this.removeFromJson(this.legacy, id);
    return !!ok;
  }
  // What a conversation left behind elsewhere, to find it again when the conversation is deleted:
  // its questions and the starts of its saved texts, in the form lessons are filed under
  // (whitespace tidied, 90 characters, lower case).
  footprint(id) {
    const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 90).toLowerCase();
    const questions = this.db.prepare('SELECT q, input FROM turns WHERE thread_id = ?').all(id).flatMap((t) => [tidy(t.q), tidy(t.input)]);
    const starts = this.db.prepare('SELECT p.text FROM passages p JOIN sources s ON s.id = p.source_id WHERE s.thread_id = ? AND p.ord = 0').all(id).map((r) => tidy(r.text));
    return { id, keys: [...new Set([...questions, ...starts].filter(Boolean))] };
  }
  removeFromJson(file, id) {
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(d?.threads) || !d.threads.some((t) => t?.id === id)) return;
      d.threads = d.threads.filter((t) => t?.id !== id);
      if (d.current === id) d.current = null;
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(d), { mode: 0o600 });
      fs.renameSync(`${file}.tmp`, file);
    } catch (e) { if (e?.code !== 'ENOENT') console.warn('[threads] could not remove the conversation from the old threads.json:', e?.message || e); }
  }

  // The text a question came with, kept whole (before it is trimmed for the first answer).
  // source = { kind, title, text, pages?, partial? }. The same text twice is stored once.
  addSource(threadId, turnId, source) {
    const full = String(source?.text || '');
    if (full.trim().length < 2) return null;
    return this.write(() => {
      if (!this.row(threadId)) return null;
      const hash = crypto.createHash('sha256').update(full).digest('hex');
      let id = this.db.prepare('SELECT id FROM sources WHERE thread_id = ? AND hash = ?').get(threadId, hash)?.id;
      if (!id) {
        const tooBig = full.length > MAX_SOURCE_CHARS;
        let room = MAX_SOURCE_CHARS;
        const pages = source.pages?.map((p) => { const kept = String(p).slice(0, room); room -= kept.length; return kept; });
        id = Number(this.db.prepare('INSERT INTO sources (thread_id, hash, kind, title, partial, created) VALUES (?, ?, ?, ?, ?, ?)')
          .run(threadId, hash, clip(source.kind, 20), clip(source.title, 80), source.partial || tooBig ? 1 : 0, this.now()).lastInsertRowid);
        const add = this.db.prepare('INSERT INTO passages (source_id, ord, page, heading, text, search) VALUES (?, ?, ?, ?, ?, ?)');
        splitPassages({ kind: source.kind, text: full.slice(0, MAX_SOURCE_CHARS), pages }).forEach((p, i) => add.run(id, i, p.page, p.heading, p.text, normalize(`${p.heading}\n${p.text}`)));
      }
      if (turnId != null) this.db.prepare('INSERT OR IGNORE INTO turn_sources (turn_id, source_id) VALUES (?, ?)').run(turnId, id);
      this.db.prepare('DELETE FROM sources WHERE thread_id = ? AND id NOT IN (SELECT id FROM sources WHERE thread_id = ? ORDER BY id DESC LIMIT ?)').run(threadId, threadId, MAX_SOURCES);
      return Number(id);
    });
  }
  // The thread's saved sources with their passages, the one asked about most recently last.
  sources(threadId) {
    const list = this.db.prepare('SELECT s.id, s.kind, s.title, s.partial, MAX(COALESCE(ts.turn_id, 0)) AS used FROM sources s LEFT JOIN turn_sources ts ON ts.source_id = s.id WHERE s.thread_id = ? GROUP BY s.id ORDER BY used, s.id').all(threadId);
    const passages = this.db.prepare('SELECT id, ord, page, heading, text FROM passages WHERE source_id = ? ORDER BY ord');
    return list.map((s) => ({ id: s.id, kind: s.kind, title: s.title, partial: !!s.partial, passages: passages.all(s.id) }));
  }
  // Passage ids of this thread matching any of the words, best first. Never another thread's.
  search(threadId, terms) {
    const match = terms.map((t) => `"${t.replace(/"/g, '')}"`).join(' OR ');
    if (!match) return [];
    return this.db.prepare('SELECT p.id FROM passages_fts JOIN passages p ON p.id = passages_fts.rowid JOIN sources s ON s.id = p.source_id WHERE passages_fts MATCH ? AND s.thread_id = ? ORDER BY bm25(passages_fts) LIMIT 20').all(match, threadId).map((r) => r.id);
  }
  // What goes with a follow-up that brought no text of its own (brain/retrieval.js choose).
  recall(threadId, question) {
    try {
      return choose({ sources: this.sources(threadId), question, search: (terms) => this.search(threadId, terms) });
    } catch (e) { console.warn('[threads] cannot search the saved text:', e?.message || e); return null; }
  }

  // THREAD SO FAR for the next question (brain/note.js).
  contextLines(t, question = '') { return threadNote(t?.turns, question); }
}

// What an answer said, for its turn: the says, the note/code cards and the memo line, from the
// script lines Claude wrote (raw lines; JSON code steps included). When the answer has answer
// lines (the notes panel, D-034), those are what it said: the says only repeat them shorter.
function summarizeScript(lines) {
  const said = [], cards = [], answers = [];
  let memo = '', board = false;
  const q = (line, key) => { const m = line.match(new RegExp(`\\b${key}=("([^"]*)"|(\\S+))`)); return m ? (m[2] ?? m[3]) : ''; };
  for (const raw of lines || []) {
    const line = String(raw).trim().replace(/^\+\s*/, '');
    const act = (line.match(/^(\w+)/) || [])[1]?.toLowerCase();
    if (line.startsWith('{')) {
      try { const s = JSON.parse(line); if (s.do === 'kit') { board = true; if (s.caption) said.push(String(s.caption)); continue; } if (s.do === 'code') { const all = String(s.code || '').split('\n'); cards.push(`code ${s.title || s.lang || ''}${all.length > 8 ? ' (first 8 lines only)' : ''}: ${all.slice(0, 8).join(' ⏎ ')}`); } } catch { /* not a JSON line: nothing to summarise */ }
      continue;
    }
    if (act === 'answer') { const t = q(line, 'text'), k = q(line, 'kind'); if (t) answers.push(k === 'head' ? `${t}:` : k === 'alt' ? `(other meaning) ${t}` : t); continue; }
    if (act === 'say' || act === 'think') said.push(q(line, 'text'));
    else if (act === 'memo') memo = q(line, 'text') || line.replace(/^memo\s*/i, '');
    else if (act === 'note' && /items=/.test(line)) cards.push(`${q(line, 'title') ? `${q(line, 'title')}: ` : ''}${q(line, 'items')}`);
    else if (act === 'board' || act === 'title') board = true;
    else if ((act === 'table' || act === 'row' || act === 'bars') && cards.length < 6) cards.push(`${act}: ${q(line, 'rows') || q(line, 'items')}`);
  }
  return { said: (answers.length ? answers : said).filter(Boolean).join(' / '), cards: cards.join(' | '), memo, board };
}

module.exports = { Threads, summarizeScript, asksHistory, LIMITS };
