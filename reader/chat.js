// The chat panel of the reader: the user's doubts (right, yellow), the stickman's short
// answers (left, white), a quiet transcript of what the stickman says in the main lesson
// (small, grey), and dividers for scene titles and for "back to the lesson".
// Pure DOM: no engine here. reader.js wires it to the runner and to the brain.

const HISTORY_TURNS = 8;   // what the model gets as `history`
const HISTORY_CHARS = 300;
const NEAR_BOTTOM = 40;    // px: closer than this to the bottom counts as "following"

export class Chat {
  /**
   * @param {{ list: HTMLElement, input: HTMLTextAreaElement, sendBtn: HTMLElement, status: HTMLElement,
   *           onSend: (text: string, turn: object) => void }} o
   */
  constructor({ list, input, sendBtn, status, onSend }) {
    this.list = list;
    this.input = input;
    this.statusEl = status;
    this.onSend = onSend;
    this.turns = [];          // { role: 'user' | 'me', text, pending? } doubts and chat answers (not the transcript)
    this.follow = true;       // auto-scroll to the bottom unless the user scrolled up
    this.thinking = false;
    this.queued = 0;
    this.memory = new Map();  // change id -> { el, label, undo } (memory chips in the list)
    this.feedbackRow = null;  // the live "How was that?" row
    list.addEventListener('scroll', () => {
      this.follow = list.scrollTop + list.clientHeight >= list.scrollHeight - NEAR_BOTTOM;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.submit(); }
    });
    sendBtn.addEventListener('click', () => { this.submit(); input.focus(); });
  }

  submit() {
    const text = this.input.value.trim().slice(0, 500);
    if (!text) return;
    this.input.value = '';
    const turn = this.addUser(text);
    this.onSend?.(text, turn);
  }

  _add(cls, text) {
    const el = document.createElement('div');
    el.className = `m ${cls}`;
    el.textContent = text;
    this.list.append(el);
    if (this.follow) this.list.scrollTop = this.list.scrollHeight;
    return el;
  }

  addUser(text) {
    this._add('user', text);
    const turn = { role: 'user', text, pending: true }; // pending = the model has not been asked yet
    this.turns.push(turn);
    this.follow = true; // sending always jumps to the bottom
    this.list.scrollTop = this.list.scrollHeight;
    return turn;
  }

  addMe(text) {
    this._add('me', text);
    this.turns.push({ role: 'me', text });
  }

  addLine(text) { this._add('line', text); }                         // main-lesson transcript
  addDivider(text, kind = '') { this._add(`div ${kind}`.trim(), text); }
  addError(text) { this._add('err', text); }

  // "🧠 Memory updated: … · Undo" row. `onUndo(id)` asks main to revert it; markUndone(id) greys it.
  addMemory(change, onUndo) {
    if (!change || change.id == null || this.memory.has(change.id)) return;
    const el = this._add('mem', '');
    const label = document.createElement('span');
    label.textContent = String(change.text || '🧠 Memory updated').slice(0, 140); // textContent only
    const undo = document.createElement('button');
    undo.textContent = 'Undo';
    undo.onclick = () => { undo.disabled = true; onUndo?.(change.id); };
    el.append(label, undo);
    this.memory.set(change.id, { el, label, undo });
  }
  markUndone(id) {
    const m = this.memory.get(id);
    if (!m) return;
    m.label.textContent = '↩ Undone';
    m.undo.remove();
    m.el.classList.add('undone');
  }

  // "How was that?  [Too simple] [Too hard]": only the newest row is alive, older ones go.
  // `onPick('tooSimple' | 'tooHard')`; after a click the row says "Thanks!".
  addFeedback(onPick) {
    this.feedbackRow?.remove();
    const el = this._add('fb', '');
    const label = document.createElement('span');
    label.textContent = 'How was that?';
    el.append(label);
    const btns = [['Too simple', 'tooSimple'], ['Too hard', 'tooHard']].map(([text, kind]) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.onclick = () => {
        for (const x of btns) x.disabled = true;
        label.textContent = 'Thanks!';
        for (const x of btns) x.remove();
        onPick?.(kind);
      };
      el.append(b);
      return b;
    });
    this.feedbackRow = el;
  }

  // Last few doubts + chat answers, without the doubt being asked now and without doubts
  // still waiting in the queue (the model has not seen those yet).
  history(self) {
    return this.turns
      .filter((t) => t !== self && !t.pending)
      .slice(-HISTORY_TURNS)
      .map((t) => ({ role: t.role, text: t.text.slice(0, HISTORY_CHARS) }));
  }

  setThinking(on) { this.thinking = !!on; this._status(); }
  setQueued(n) { this.queued = n; this._status(); }
  _status() {
    const parts = [];
    if (this.thinking) parts.push('thinking…');
    if (this.queued > 0) parts.push(`queued (${this.queued})`);
    this.statusEl.textContent = parts.join('  ·  ');
  }
}
