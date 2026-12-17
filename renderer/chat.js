// The answer card (docs/working/answer-card.md; was the one chat surface, D-027). One card beside
// the stickman holds asking, the answer, the lesson controls and the sources: the question in the
// header, the screenshot / selected text / file in the source strip, the answer text (notes.js
// AnswerNotes writes it into .ac-body), the step bar while an answer plays (lesson-controls.js
// binds its buttons), the chips after an answer, and the composer. The first question, the one
// asked halfway through a lesson and the follow-up all use the same text field.
//
// The markup is static (index.html, #chat); this file binds to it. Look: chat.css. Places:
// card-layout.js. app.js only routes events in and out (see createChat's parameters).

import { icon } from './chat-icons.js';
import { cardSpot, cardWidth, cardMaxH } from './card-layout.js';

const FIRST_MS = 30000; // an untouched, empty first prompt goes away after this
const ASK_WAIT_MS = 900; // wait this long for the selected text so the chip appears complete
const LABELS = { preparing: 'Thinking…', playing: 'Explaining', paused: 'Paused', answering: 'Answering your question', done: 'Done', stopped: 'Stopped', error: 'Couldn’t answer' };
// A drawing takes longer before its first step (13 s live on Sonnet against 2.4 s for a written
// answer, UI review 2026-12-11): the status says what is happening (R-4).
const DRAWING = 'Drawing it… (about 15 s)';
const WRITING = 'Writing the answer…';
const ENDED = { asked: 'Being answered…', stopped: 'Stopped', failed: 'Couldn’t answer' };
// Text size: Settings → Answers → Text size (setting `cardFont`; was A−/A+ in the header, R-7).
const FONTS = [13, 15, 17, 19];
// A one-line answer ("6", "HyperText Transfer Protocol"): Simpler, Example and Show me make no
// sense for it, so it gets Copy and Explain only (R-8).
const isOneLine = (lines) => lines.length === 1 && lines[0].kind !== 'row' && String(lines[0].text || '').length < 160;
const NUMBERED = /^\s*(step\s*)?\d+\s*[.):]/i;
// Where the learner dragged the card: kept for the next answers and the next start. Per-viewer
// convenience only, so a blocked localStorage just means the default place.
const KEY = 'sticky.answerCard';
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const savePrefs = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* not kept: fine */ } };
// The follow-ups the chips ask, in the current conversation.
const FOLLOW = { simpler: 'Say that more simply', example: 'Give me one concrete example', more: 'Explain that answer a little more, in a few sentences' };
// The first time the card opens it says how to ask (R-13); kept per viewer.
const WELCOME_KEY = 'sticky.welcomed';
// Starter questions on the empty card (owner 2026-12-15: "make it more interesting"): three at a
// time, picked at random each time the card opens empty, so a new user sees what Sticky can do (a
// written answer, a drawing, a 3D model) without having to think of a question. A click asks it.
// Only while nothing is typed or attached and no answer is shown: they never sit over an answer.
const STARTERS = [
  'Why is the sky blue?',
  'How does Wi-Fi work? Draw it',
  'Show me a jet engine in 3D',
  'How does the heart pump blood?',
  'Explain black holes like I’m 5',
  'How do vaccines work? Draw it',
  'What is compound interest? Give an example',
  'How does GPS know where I am?',
  'Show me a water molecule in 3D',
  'How does a rainbow form? Draw it',
  'What makes a plane fly?',
  'How does the internet find a website?',
];
function pickStarters(n = 3) {
  const pool = STARTERS.slice();
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
const setText = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };

// One turn as a flat row: the question and one line of the answer; a click shows the rest.
function turnCard(t, overlay) {
  const card = h('article', 'turn');
  const head = h('button', 'turn-head');
  head.type = 'button';
  head.setAttribute('aria-expanded', 'false');
  const text = clip(t.memo || t.said.split(' / ')[0] || t.cards, 90);
  const gist = t.note || [ENDED[t.status], text].filter(Boolean).join(': ');
  head.append(h('b', '', t.q || (t.kind === 'screen' ? 'Explain the circled part' : 'Explain this')), h('span', '', gist));
  const body = h('div', 'turn-body');
  body.hidden = true;
  for (const line of t.said.split(' / ').filter(Boolean)) body.append(h('p', '', line));
  if (t.cards) body.append(h('pre', '', t.cards.split(' | ').join('\n').split(' ⏎ ').join('\n')));
  if (t.said || t.cards) {
    const copy = h('button', 'turn-copy', 'Copy');
    copy.type = 'button';
    copy.addEventListener('click', () => { overlay.copyText?.(body.innerText.replace(/\n?Copy(ied)?$/, '')); copy.textContent = 'Copied'; });
    body.append(copy);
  }
  head.addEventListener('click', () => {
    if (!body.childElementCount) return;
    body.hidden = !body.hidden;
    head.setAttribute('aria-expanded', String(!body.hidden));
  });
  card.append(head, body);
  return card;
}

// Fill a role="log" element with the current conversation. `extra` = the question in flight.
export async function fillHistory(el, overlay, extra = null) {
  let thread = null;
  try { thread = await overlay.threadTurns?.() || null; } catch { /* no history: show what we have */ }
  const turns = [...(thread?.turns || [])];
  if (extra) turns.push(extra);
  el.replaceChildren(...(turns.length ? turns.map((t) => turnCard({ q: '', said: '', cards: '', memo: '', ...t }, overlay)) : [h('p', 'turn-none', 'Nothing in this conversation yet.')]));
  el.scrollTop = el.scrollHeight;
}

// Parameters (all from app.js, which owns the stage and the lesson):
//   askNew(data)        send a new question (drops a waiting detour first)
//   askDetour(q, extra) a question asked halfway through a lesson: answered, then the lesson goes on
//   circle(q)           start "Circle it" (app.js hides the card through suspend/resume)
//   newThread()         settle the lesson, then start a new conversation
//   stop()              stop the lesson
//   acknowledge()/settle()  the stickman's small nod when the card opens / goes away
//   dropCircle()        remove the glowing circle mark of an unsent circle
//   openSettings()      hand over to the Settings panel
//   showMe(q, lines)    draw the answer (the Show me chip)
//   pictureIt(q, lines) draw it again around the AI's own picture (the Picture it chip)
//   moved(rect)         the learner dragged the card: the stickman runs to its edge
//   picture             the user's screenshot (app.js, picture-card.js)
//   dropDrawing()       the finished drawing kept in its patch goes (the card closed, R-1)
export function createChat({ overlay, runner, stage, canGuide = false, pin = null, askDetour, askNew, stop, circle, newThread, acknowledge = () => {}, settle = () => {}, dropCircle = () => {}, openSettings = () => {}, intercept = () => false, picture = null, guiding = () => '', showMe = () => {}, pictureIt = () => {}, moved = () => {}, dropDrawing = () => {} }) {
  const el = document.getElementById('chat');
  const $ = (s) => el.querySelector(s);
  const input = $('#chat-input'), log = $('.ch-log'), all = $('.ch-all'), rows = $('.ch-rows'), find = $('.ch-find'), drawer = $('.ch-drawer');
  const answer = $('.ac-answer'), body = $('.ac-body'), head = $('.ac-head'), alts = $('.ac-alts');
  const btn = (a) => $(`[data-act="${a}"]`);
  for (const b of el.querySelectorAll('[data-icon]')) b.prepend(icon(b.dataset.icon));
  const sendLabel = $('.ch-send-label');
  btn('send').append(icon('arrow-up')); // after the label

  let quiz = null;          // Quiz me: { qs, at, picked, right, loading, error } (startQuiz)
  const quizEl = $('.ac-quiz');
  let phase = 'idle';       // idle | preparing | live | done | stopped | error
  let question = '';        // the one being answered
  let shownQ = '';          // the question in the header (stays with its answer)
  let errorText = '';
  let lastInput = null;     // what was sent, for Retry
  let recorded = true;      // the brain saved this turn in the thread
  let fresh = false;        // sent() came just before this 'start' (menu actions skip it)
  let holding = false;      // we paused the lesson (typing, or a tap on the stickman)
  let detour = null;        // { question } while a mid-lesson question is out
  let wanted = false;       // the card is up
  let suspended = false;    // hidden for a moment (Circle), draft kept
  let idleSince = 0, hovered = false, timer = 0;
  let thread = null;        // the conversation the next question joins: { id, title, n, crop, temp }
  let lastThread = null;    // the newest earlier conversation, offered when none is current
  let startedNew = false;   // "New" was pressed: do not offer to continue the old one
  let tempOn = false;       // Temporary chat
  let selection = '';       // selected or copied text that goes with the question
  let selSource = 'selected';
  let needsAccess = false;
  let slowRead = false;     // the selection is still being read
  let area = null;          // the part the user circled (overlay px); its screenshot is in main
  let file = null;          // attached to the next question: { name, path }
  let usePrev = false;      // send the earlier circle with the next question (I-36)
  let guideNext = false;    // Guide button: the next question is guidance in one shared window (I-244)
  let attaching = false;
  let pending = false;      // tapped: reading the selection before the card appears
  let openToken = 0;        // guards async reads against a closed or reopened card
  let epoch = 0;            // bumps when the conversation changes: late results are dropped
  let drawerMode = null;    // null | 'this' | 'all'
  let drawingNext = false;  // the answer being prepared is a drawing (brain 'start' kit: true)
  let qtype = '';           // the question's type (brain/qtype.js), for the chips after the answer
  let streamDone = false;   // the brain's 'end' came for this answer
  let welcome = '';         // the one-time "how to ask" line (R-13)
  let mod = 'Ctrl+Alt';
  let notes = null;         // AnswerNotes (runner.notes), written into .ac-body
  let controls = null;      // the lesson controls (lesson-controls.js), bound to the step bar
  let anchor = null;        // { x, bottom }: kept while a lesson plays (the stickman moves about)
  let dragging = false;
  let kitTitle = '';        // the drawing's title: the header's words when no question was typed
  // Earlier answers of this conversation, for ‹ 2 of 3 › (I-242, owner 2026-12-12: a new question
  // wiped the last answer). Each answer is kept as it was shown when the next one clears it:
  // { q, nodes, text, photo }. Read-only: its chips and Show me belong to the newest answer.
  // Kept while the card is closed and reopened; a new or other conversation starts empty.
  const PAST_MAX = 30;
  let past = [];
  let viewing = -1;         // index into past, or -1: the newest answer (the live card)
  let curQ = '';            // the question of the answer in the card, taken at its first line
  let curEpoch = -1;        // the conversation it belongs to (epoch at its first line)
  let curPhoto = null;      // its real photo, if any
  const prefs = loadPrefs(); // { fx, fb }
  const setFont = (f) => el.style.setProperty('--np-font', `${FONTS.includes(f) ? f : 15}px`);
  setFont(15);

  const state = () => {
    if (runner.inPart || detour) return stage.clock.paused ? 'paused' : 'answering';
    if (runner.playing && stage.clock.paused) return 'paused';
    if (runner.playing && phase === 'idle') return 'playing'; // a demo or replay, not asked here
    if (phase === 'live' || (phase === 'done' && runner.playing)) return 'playing';
    return phase;
  };
  // A question can only detour round a lesson that is already on stage.
  const canDetour = () => runner.playing && phase !== 'preparing';
  const prevOn = () => usePrev && !!thread?.crop && !area;
  // The user's screenshot (app.js, picture-card.js): it goes with every question while it is
  // held, so they can ask about it again; × on its chip drops it.
  const picOn = () => !!picture?.active() && !area && !file;
  const hasSource = () => !!(selection || file || area || picOn());
  const hasAnswer = () => !!notes?.open;
  const pastBody = h('div', 'ac-body ac-past');
  pastBody.hidden = true;
  answer.append(pastBody);

  async function refreshThread() {
    const mine = epoch;
    let t = null, last = null;
    try { t = await overlay.threadInfo?.() || null; } catch { t = null; }
    try { last = t ? null : (await overlay.threadList?.())?.[0] || null; } catch { last = null; }
    if (mine !== epoch) return; // the conversation changed while we asked
    thread = t;
    lastThread = last;
    if (t) tempOn = !!t.temp;
    if (!thread?.crop) usePrev = false;
    if (wanted) render();
  }
  // Switching conversation: nothing bound to the old one may leak into the next question.
  function leaveThread() {
    epoch++;
    forgetPast();
    usePrev = false;
    guideNext = false;
    file = null;
    selection = '';
    discardArea();
    question = '';
    lastInput = null;
    detour = null;
    holding = false;
    if (!runner.playing) phase = 'idle';
  }
  function discardArea() {
    if (!area) return;
    area = null;
    dropCircle();
    overlay.dropScreen?.();
  }

  // ---- where the card is ------------------------------------------------------------------------
  // Beside the stickman's resting spot (not its live place: in a lesson it runs about and points),
  // bottom-aligned above the bottom gap, on the side with more room (card-layout.js). Where the
  // learner dragged it wins. While a lesson plays the place is kept.
  function spot() {
    const W = innerWidth, H = innerHeight, w = cardWidth(W);
    if (anchor && (runner.playing || dragging)) return { ...anchor, w };
    const me = runner.main;
    let meX = W - 70;
    if (me) { const p = stage.restPoint(); meX = p[0] * stage.s + stage.ox; }
    anchor = { ...cardSpot({ W, H, meX, meW: 60, w, saved: prefs.fx != null ? prefs : null }), w };
    return anchor;
  }
  function place() {
    if (dragging) return;
    const p = spot();
    const L = `${p.x}px`, B = `${p.bottom}px`, Wd = `${p.w}px`, M = `${cardMaxH(innerHeight, p.bottom)}px`;
    if (el.style.left !== L) el.style.left = L;
    if (el.style.bottom !== B) el.style.bottom = B;
    if (el.style.width !== Wd) el.style.width = Wd;
    if (el.style.getPropertyValue('--ac-max') !== M) el.style.setProperty('--ac-max', M);
  }
  // Drag by the header: the card moves; let go, the stickman runs to its edge (app.js moved).
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    try { head.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    const r = el.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, left: r.left, bottom: innerHeight - r.bottom };
    dragging = true;
    el.classList.add('dragging');
    const move = (ev) => {
      const x = Math.max(4, Math.min(innerWidth - r.width - 4, start.left + ev.clientX - start.x));
      const b = Math.max(4, Math.min(innerHeight - 80, start.bottom - (ev.clientY - start.y)));
      el.style.left = `${x}px`;
      el.style.bottom = `${b}px`;
      anchor = { x, bottom: b };
    };
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
      dragging = false;
      el.classList.remove('dragging');
      if (!anchor) return;
      prefs.fx = anchor.x / innerWidth;
      prefs.fb = anchor.bottom / innerHeight;
      savePrefs(prefs);
      el.style.setProperty('--ac-max', `${cardMaxH(innerHeight, anchor.bottom)}px`);
      moved(rect());
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
  // The answer's real photo: { src, credit } or null. The credit line is the file's licence and author.
  function setPhoto(p) {
    if (p?.src) curPhoto = p;
    showPhoto(viewing >= 0 ? past[viewing]?.photo : p);
  }
  function showPhoto(p) {
    const f = $('.ac-photo');
    f.hidden = !p?.src;
    f.classList.remove('big');
    const img = f.querySelector('img');
    if (!p?.src) { img.removeAttribute('src'); f.querySelector('figcaption').textContent = ''; return; }
    img.src = p.src;
    f.querySelector('figcaption').textContent = String(p.credit || '').slice(0, 160);
  }
  // ---- earlier answers (‹ ›) --------------------------------------------------------------------
  // The answer in the card is going (a new answer, a chip's follow-up, × or Esc): keep it.
  function keepAnswer() {
    if (!notes?.open || curEpoch !== epoch) return;
    const text = notes.text();
    if (past.length && past[past.length - 1].text === text) return; // a replay of the same answer
    const nodes = [...body.childNodes].map((n) => n.cloneNode(true));
    for (const n of nodes) for (const o of n.querySelectorAll?.('.np-current, .np-new, .np-animating') || []) o.classList.remove('np-current', 'np-new', 'np-animating');
    past.push({ q: curQ || notes.heading || kitTitle || 'Earlier answer', nodes, text, photo: curPhoto });
    if (past.length > PAST_MAX) past.shift();
  }
  function forgetPast() { past = []; viewing = -1; pastBody.replaceChildren(); pastBody.hidden = true; body.hidden = false; }
  // Pages: the kept answers, then the newest (when the card has one).
  const pageCount = () => past.length + (hasAnswer() ? 1 : 0);
  const canPage = () => past.length > 0 && !runner.playing && phase !== 'preparing' && !detour && !guiding();
  function view(i) {
    viewing = i;
    const p = i >= 0 ? past[i] : null;
    pastBody.replaceChildren(...(p ? p.nodes.map((n) => n.cloneNode(true)) : []));
    pastBody.hidden = !p;
    body.hidden = !!p;
    showPhoto(p ? p.photo : curPhoto);
    drawerMode = null;
    answer.scrollTop = 0;
    render();
  }
  // step -1: earlier, +1: later. False when there is nowhere to go.
  function page(step) {
    if (!canPage()) return false;
    const to = (viewing < 0 ? past.length : viewing) + step; // past.length = the newest answer
    if (to < 0 || to > past.length || (to === past.length && !hasAnswer())) return false;
    view(to === past.length ? -1 : to);
    return true;
  }
  function renderPager() {
    const pager = $('.ac-pager');
    const on = canPage() && drawerMode == null;
    pager.hidden = !on;
    if (!on) return;
    const n = pageCount();
    const at = viewing >= 0 ? viewing : past.length; // past.length = the newest (or an empty card)
    setText($('.ac-pageno'), viewing >= 0 || hasAnswer() ? `${at + 1} of ${n}` : `${past.length} earlier`);
    btn('older').disabled = at <= 0;
    btn('newer').disabled = viewing < 0 || (viewing === past.length - 1 && !hasAnswer());
  }

  function rect() {
    if (el.hidden) {
      // Not shown: where it would be, as a composer (the drawing patch still keeps off it).
      const p = spot();
      return { x: p.x, y: innerHeight - p.bottom - 150, w: p.w, h: 150 };
    }
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  function sourceText() {
    if (slowRead) return 'Reading the text you selected…';
    if (area) return 'The part you circled';
    if (file) return file.name;
    if (picOn()) return picture.name?.() || 'Your screenshot';
    if (selection) return `With ${selSource} text: “${clip(selection, 60)}”`;
    return '';
  }

  // The header's question: the one being answered (or the detour's), else the answer's heading.
  function title(s) {
    const goal = guiding(); // a guide in progress: its goal, not a lesson's title
    if (goal) return goal;
    if (detour) return detour.question;
    if (viewing >= 0 && past[viewing]) return past[viewing].q;
    if (s === 'idle' && !hasAnswer()) return 'How can I help?';
    if (runner.kitCard?.title) kitTitle = runner.kitCard.title; // kept while a detour sets the drawing aside
    return shownQ || notes?.lines.find((l) => l.kind === 'head')?.text || kitTitle || 'Here’s how it works';
  }

  const renderAltsShown = () => { alts.hidden = !(notes?.alts || []).length; };
  function renderAlts() {
    const list = notes?.alts || [];
    alts.hidden = !list.length;
    for (const b of alts.querySelectorAll('.ac-alt')) b.remove();
    for (const a of list) {
      const b = h('button', 'ac-alt', a.label);
      b.type = 'button';
      b.title = a.question;
      b.addEventListener('click', () => ask(a.question));
      alts.append(b);
    }
  }

  // The screenshot in the source strip was already explained (its answer is in the card): an
  // empty Enter must not explain it again (V-2).
  let answeredPic = null;
  function reExplain() { return !!picOn() && !!answeredPic && picture?.thumb?.() === answeredPic && hasAnswer(); }
  // The status row's words while something is on its way (R-4), or '' (the step bar or nothing).
  function status(s) {
    if (s === 'preparing') return drawingNext ? DRAWING : LABELS.preparing;
    if (!runner.playing || detour || runner.inPart) return '';
    if (controls?.written?.() && !streamDone) return WRITING;
    // A drawing whose answer text came first: its first step is still being drawn.
    if (runner.kitLesson && !runner.kitCard && !runner.kitFailed && phase === 'live') return DRAWING;
    return '';
  }
  function render() {
    const show = wanted && !suspended;
    el.hidden = !show;
    if (!show) return;
    const s = state(), busy = runner.playing || s === 'preparing';
    el.dataset.state = s;
    el.classList.toggle('temp', tempOn);
    // A lesson or a new answer on its way always shows the newest page.
    if (viewing >= 0 && (busy || !past[viewing])) view(-1);
    const old = viewing >= 0; // an earlier answer is on show (‹ ›)
    el.classList.toggle('has-answer', hasAnswer() || old);
    el.classList.toggle('past', old);
    // Header: the question on one line (the whole of it on hover, R-14).
    const t = title(s);
    setText($('.ac-q'), t);
    if ($('.ac-q').title !== t) $('.ac-q').title = t;
    // The line shows only for a temporary chat (nothing is saved: worth seeing). It names it
    // "Temporary chat", not the first question: the header already shows the question, and a long
    // one cut "· nothing is saved" to "· nothing…" (I-243).
    setText($('.ch-title'), tempOn ? 'Temporary chat' : thread ? thread.title : 'New conversation');
    setText($('.ch-count'), tempOn ? '· nothing is saved' : thread ? `· ${thread.n} ${thread.n === 1 ? 'question' : 'questions'}` : '');
    const w = $('.ac-welcome');
    w.hidden = !(welcome && s === 'idle' && !hasAnswer() && viewing < 0);
    setText(w, welcome);
    // Starter questions: the empty card only (nothing typed, attached or answered, no drawer).
    const tryEl = $('.ac-try');
    const emptyCard = s === 'idle' && !hasAnswer() && viewing < 0 && !drawerMode && !detour && !guideNext && !guiding() && !input.value.trim() && !hasSource() && !runner.playing;
    if (emptyCard && !tryEl.childElementCount) {
      tryEl.replaceChildren(Object.assign(document.createElement('span'), { className: 'ac-try-lbl', textContent: 'Try:' }),
        ...pickStarters().map((q) => Object.assign(document.createElement('button'), { type: 'button', className: 'ac-try-q', textContent: q, title: 'Ask this' })));
      for (const b of tryEl.querySelectorAll('button')) b.dataset.act = 'try';
    } else if (!emptyCard && tryEl.childElementCount && (hasAnswer() || s !== 'idle')) tryEl.replaceChildren(); // new picks next time it is empty
    tryEl.hidden = !emptyCard;
    // Status: one row while something is on its way, with its one Stop (R-4): thinking, a drawing
    // being prepared, a written answer being written; then stopped or couldn't answer.
    const wait = status(s);
    const showState = !!wait || ((s === 'stopped' || s === 'error') && !runner.playing);
    $('.ch-state-row').hidden = !showState;
    el.classList.toggle('waiting', !!wait);
    setText($('.ch-state'), wait || (s === 'error' && errorText ? `${LABELS.error}: ${clip(errorText, 90)}` : LABELS[s] || ''));
    btn('cancel').hidden = !wait;
    btn('retry').hidden = busy || !['stopped', 'error'].includes(s) || !lastInput;
    // Source strip.
    const src = slowRead || hasSource();
    $('.ch-source').hidden = !src;
    $('.ch-source').classList.toggle('reading', slowRead);
    setText($('.ch-source-text'), sourceText());
    const thumb = btn('picture'), url = picOn() ? picture.thumb?.() : '';
    thumb.hidden = !url;
    if (url && thumb.firstChild.getAttribute('src') !== url) thumb.firstChild.setAttribute('src', url);
    thumb.setAttribute('aria-pressed', String(!!url && !!picture.shown?.()));
    const canPreview = !!selection && !file && !area;
    $('.ch-source-text').disabled = !canPreview && !url;
    if (!canPreview && !$('.ch-preview').hidden) $('.ch-preview').hidden = true;
    $('.ch-source-text').setAttribute('aria-expanded', String(!$('.ch-preview').hidden));
    btn('unsource').setAttribute('aria-label', file ? 'Remove attached file' : area ? 'Don’t use the circled part' : picOn() ? 'Put the screenshot away' : `Don’t use the ${selSource} text`);
    btn('unsource').hidden = slowRead;
    btn('allow').hidden = !needsAccess;
    // The answer, the step bar (lesson-controls.js) and the chips after it.
    answer.hidden = !hasAnswer() && !old;
    renderPager();
    controls?.render();
    // The chips fit the answer (R-8): a one-line answer gets Copy and Explain; Show me is the
    // yellow one only for a how or compare question or an answer in steps; Replay drawing only
    // after a drawing (lesson-controls.js).
    // An earlier answer gets Copy only: the other chips act on the newest answer.
    const after = hasAnswer() && !busy && drawerMode == null && !old;
    const lines = notes?.lines || [];
    const oneLine = isOneLine(lines);
    $('.ac-actions').hidden = !(after || (old && drawerMode == null) || (!busy && !old && controls?.replayable() && controls?.drawn()));
    for (const a of ['simpler', 'example']) btn(a).hidden = !after || oneLine;
    btn('more').hidden = !after || !oneLine;
    btn('copy').hidden = !(after || (old && drawerMode == null));
    btn('quiz').hidden = !after || oneLine;
    btn('pin').hidden = !pin || !(after || (old && drawerMode == null));
    if (quiz && (old || !hasAnswer() || busy)) endQuiz(); // the answer it was about is gone
    if (quiz) $('.ac-actions').hidden = true; // one thing at a time: the quiz, then the chips
    btn('showme').hidden = !after || oneLine || !!controls?.drawn() || !!controls?.drawFailed?.() || !!notes?.busy;
    // Picture it (owner 2026-12-17): only once a drawing has played, to draw it again on a picture;
    // not when that drawing already had its own picture (runner.kitSvgAll, app.js): the owner's
    // butterfly got the same picture and stages twice for $0.055.
    const hadPicture = (runner.kitSvgAll || []).some((ev) => ev.head);
    btn('pictureit').hidden = !after || oneLine || !controls?.drawn() || hadPicture || !!notes?.busy;
    $('.ac-note').hidden = !(hasAnswer() && !old && controls?.drawFailed?.());
    if (old) { alts.hidden = true; btn('replay').hidden = true; } else renderAltsShown();
    btn('showme').classList.toggle('ac-yellow', ['how', 'compare'].includes(qtype) || lines.some((l) => NUMBERED.test(l.text || '')));
    // The one text field and its one primary button. While a lesson plays the question is a detour:
    // the button still says Ask, the field says the lesson pauses (R-7).
    const q = input.value.trim();
    const mid = canDetour() && !file && !area, one = !file && !area && (!!detour || runner.inPart);
    btn('replace').hidden = !mid || !q;
    const guide = !!guiding();
    // While an answer plays the button is Ask (a question about it); Explain (the attached picture or
    // text, again) only when nothing plays (N-3: a yellow "Explain" mid-answer restarted it).
    // The screenshot already answered (V-2): the default is a follow-up, not the same picture
    // explained again (another paid call); a typed question about it still goes.
    const reAsk = !q && reExplain();
    const guideOn = guideNext && canGuide && !guide;
    const label = guide ? 'Tell Sticky' : guideOn ? 'Guide me' : !q && hasSource() && !runner.playing && !reAsk ? 'Explain' : 'Ask';
    setText(sendLabel, label);
    btn('send').disabled = guideOn ? !q : (!q && !hasSource()) || one || reAsk;
    // During a lesson the empty field needs no button: Ask appears as you type (fewer controls).
    btn('send').hidden = runner.playing && !q && !guide;
    // "The lesson pauses" only while a drawing or lesson plays; a written answer has nothing to pause (N-4).
    const ph = guide ? 'Answer Sticky, or type stop' : guideOn ? 'What do you want to do? I\'ll guide you step by step' : one ? 'One question at a time…' : mid && !controls?.written?.() ? 'Ask a question (the lesson pauses)' : mid ? 'Ask a follow-up…' : file ? 'Ask about the file, or press Enter' : picOn() && reAsk ? 'Ask a follow-up about the picture…' : picOn() ? 'Ask about the picture, or press Enter' : area ? 'Ask about the circled part, or press Enter' : hasAnswer() || thread ? 'Ask a follow-up, or something new…' : 'Ask anything, or paste a link…';
    if (input.placeholder !== ph) input.placeholder = ph;
    // Tools: File and Circle (always in the card, R-10), hidden while a lesson plays (both would
    // start a new answer; Stop first). Previous circle when the conversation holds one.
    btn('file').hidden = btn('circle').hidden = runner.playing || s === 'preparing';
    // Guide (I-244): guidance only when asked for, since it shares a window. canGuide: Linux (portal), Windows and macOS (brain/windowcast-electron.js).
    btn('guide').hidden = !canGuide || !!guide || runner.playing || s === 'preparing';
    btn('guide').setAttribute('aria-pressed', String(guideOn));
    btn('prev').hidden = !thread?.crop || !!area;
    btn('prev').setAttribute('aria-pressed', String(prevOn()));
    btn('temp').setAttribute('aria-pressed', String(tempOn));
    // The hint only on the empty first card (R-7).
    $('.ch-hint').hidden = !(s === 'idle' && !hasAnswer() && viewing < 0);
    $('.ch-tools').hidden = btn('file').hidden && btn('prev').hidden && $('.ch-hint').hidden;
    btn('history').setAttribute('aria-expanded', String(drawerMode != null));
    drawer.hidden = drawerMode == null;
    place();
    // An untouched, empty first prompt goes away after a while; a card with an answer stays
    // until × (it is there to be read).
    const quiet = !busy && phase === 'idle' && !hasAnswer() && viewing < 0 && !q && !hasSource() && !attaching && !pending && !hovered && drawerMode == null && document.activeElement !== input;
    if (!quiet) idleSince = performance.now();
    else if (performance.now() - idleSince > FIRST_MS) hide();
  }

  function show() {
    wanted = true;
    suspended = false;
    idleSince = performance.now();
    if (!timer) timer = setInterval(render, 150);
    render();
    refreshThread();
  }
  // keepFocus: handing over to another panel (Settings) that needs the window focused.
  // clear: × or Esc (done with this answer): its text goes too.
  function hide(keepFocus = false, { clear = false } = {}) {
    const was = wanted && !suspended;
    wanted = false;
    suspended = false;
    openToken++;
    pending = false;
    slowRead = false;
    file = null;
    selection = '';
    usePrev = false;
    guideNext = false;
    drawerMode = null;
    discardArea();
    release();
    clearInterval(timer);
    timer = 0;
    $('.ch-preview').hidden = true;
    if (viewing >= 0) view(-1);
    if (clear && !runner.playing) { notes?.clear(); shownQ = ''; if (phase !== 'preparing') phase = 'idle'; dropDrawing(); }
    if (welcome) { welcome = ''; try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* shown again: fine */ } }
    if (document.activeElement === input || el.contains(document.activeElement)) { document.activeElement.blur(); if (!keepFocus) overlay.blurWindow?.(); }
    el.hidden = true;
    if (was) settle();
  }
  function hold() {
    if (guiding()) return; // a guide waits for the person anyway, and nothing would start it again (I-257)
    if (!runner.playing || stage.clock.paused) return;
    holding = true;
    stage.clock.paused = true;
  }
  function release() {
    if (!holding) return;
    holding = false;
    stage.clock.paused = false;
  }
  function focusInput(delay = 40) {
    overlay.focusWindow?.();
    setTimeout(() => { if (wanted && !suspended) input.focus(); }, delay);
  }

  // ---- opening: the explicit summon (tap, menu, shortcut, circle return) ---------------------
  // Reads the selected or copied text first, so the card appears complete, then takes the keys.
  async function open({ area: circled = null, question: typed = '', read = true } = {}) {
    if (pending) return;
    const token = ++openToken;
    suspended = false;
    startedNew = false;
    selection = '';
    selSource = 'selected';
    needsAccess = false;
    slowRead = false;
    file = null;
    area = circled;
    if (picOn()) read = false; // the screenshot is what this question is about
    if (typed) { input.value = typed; grow(); }
    $('.ch-preview').hidden = true;
    acknowledge(); // the stickman's nod: it heard the tap while the text is read
    let readP = null, first = null;
    const LATE = Symbol('late');
    if (read && !circled) {
      pending = true;
      readP = Promise.resolve(overlay.peekSelection?.()).catch((err) => { console.warn('could not read selection:', err?.message || err); return null; });
      first = await Promise.race([readP, sleep(ASK_WAIT_MS).then(() => LATE)]);
    }
    if (token !== openToken) return; // tapped again / closed while reading
    pending = false;
    const late = first === LATE;
    const apply = (r) => { selection = String(r?.text || ''); selSource = r?.source === 'copied' ? 'copied' : 'selected'; needsAccess = !!r?.needsAccess; };
    if (!late) apply(first);
    slowRead = late;
    show();
    if (late) {
      const r = await readP;
      if (token !== openToken || !wanted) return;
      slowRead = false;
      apply(r);
      render();
    }
    if (token !== openToken || !wanted) return;
    focusInput();
  }

  // ---- history and all chats (a header button in both looks) ----------------------------------
  const inFlight = () => (recorded || !question ? null : { q: question, note: LABELS[state()] });
  function closeDrawer() { drawerMode = null; render(); }
  async function showDrawer(mode) {
    drawerMode = mode;
    for (const b of el.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === mode));
    log.hidden = mode !== 'this';
    all.hidden = mode !== 'all';
    render();
    if (mode === 'this') await fillHistory(log, overlay, inFlight());
    else { find.value = ''; await fillList(); }
  }
  async function toggleHistory() {
    if (drawerMode) { closeDrawer(); return; }
    await showDrawer(thread ? 'this' : 'all');
  }
  async function fillList() {
    const mine = epoch;
    const q = find.value.trim();
    const list = (q ? await overlay.threadFind?.(q) : await overlay.threadList?.()) || [];
    if (mine !== epoch || drawerMode !== 'all') return;
    rows.replaceChildren(...(list.length ? list : [{ none: true, q }]).map((t) => {
      if (t.none) return h('p', 'turn-none', t.q ? 'Nothing found' : 'No earlier conversations yet');
      const row = h('div', 'ch-row');
      const pick = h('button', 'ch-pick');
      pick.type = 'button';
      pick.dataset.id = t.id;
      if (t.current) pick.setAttribute('aria-current', 'true');
      pick.append(h('span', 'ch-r-title', t.title), h('span', 'ch-r-n', String(t.n)), h('span', 'ch-r-ago', ago(t.updated)));
      pick.setAttribute('aria-label', `${t.title}, ${t.n} ${t.n === 1 ? 'question' : 'questions'}, ${ago(t.updated)}`);
      const edit = h('button', 'ch-icon');
      edit.type = 'button';
      edit.dataset.rename = t.id;
      edit.title = 'Rename this conversation';
      edit.setAttribute('aria-label', `Rename conversation: ${t.title}`);
      edit.append(icon('pencil'));
      const del = h('button', 'ch-icon ch-del');
      del.type = 'button';
      del.dataset.del = t.id;
      del.title = 'Delete this conversation';
      del.setAttribute('aria-label', `Delete conversation: ${t.title}`);
      del.append(icon('trash'));
      row.append(pick, edit, del);
      return row;
    }));
  }
  find.addEventListener('input', () => fillList());
  find.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (find.value) { find.value = ''; fillList(); } else { closeDrawer(); input.focus(); }
  });
  rows.addEventListener('click', async (e) => {
    const edit = e.target.closest('button[data-rename]');
    if (edit) {
      const row = edit.closest('.ch-row'), name = row.querySelector('.ch-r-title');
      const field = h('input', 'ch-rename');
      field.maxLength = 48;
      field.value = name.textContent;
      field.setAttribute('aria-label', 'New name');
      let finished = false;
      const done = async (save) => {
        if (finished) return;
        finished = true;
        const t = field.value.trim();
        if (save && t && t !== name.textContent) { const r = await overlay.threadRename?.(edit.dataset.rename, t); if (r) await refreshThread(); }
        await fillList();
      };
      field.addEventListener('keydown', (k) => { if (k.key === 'Enter') { k.preventDefault(); done(true); } else if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); done(false); } });
      field.addEventListener('blur', () => done(true));
      row.replaceChildren(field);
      field.focus();
      field.select();
      return;
    }
    const del = e.target.closest('button[data-del]');
    if (del) {
      // Deleting cannot be undone: the first click only asks.
      if (!del.classList.contains('sure')) { del.classList.add('sure'); del.replaceChildren(h('span', 'ch-lbl', 'Delete?')); return; }
      const wasCurrent = !!thread && thread.id === del.dataset.del;
      if (wasCurrent && (runner.playing || phase === 'preparing')) await stop();
      await overlay.threadRemove?.(del.dataset.del);
      if (wasCurrent) leaveThread();
      await refreshThread();
      await fillList();
      return;
    }
    const pick = e.target.closest('button[data-id]');
    if (!pick) return;
    await switchTo(pick.dataset.id);
  });
  async function switchTo(id) {
    // The old lesson and its detour settle first, so nothing plays into the new conversation.
    if (runner.playing || phase === 'preparing') await stop();
    await overlay.threadSelect?.(id);
    leaveThread();
    drawerMode = null;
    startedNew = false;
    await refreshThread();
    focusInput(0);
  }
  async function startNew() {
    await newThread(); // settles the lesson, then asks the brain for a new conversation
    leaveThread();
    thread = null;
    startedNew = true;
    drawerMode = null;
    notes?.clear();
    forgetPast(); // the clear above kept the old conversation's answer
    shownQ = '';
    render();
    refreshThread();
    focusInput(0);
  }

  // ---- sending ---------------------------------------------------------------------------------
  function grow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(120, input.scrollHeight)}px`;
    input.style.overflowY = input.scrollHeight > 120 ? 'auto' : 'hidden';
  }
  function submit({ replace = false } = {}) {
    const q = input.value.trim();
    const hasSrc = hasSource();
    // Taken by someone else (a guide in progress listens to what is typed): not a lesson question.
    if (q && !hasSrc && intercept(q)) {
      input.value = '';
      grow();
      release();
      render();
      return;
    }
    // Guide on: the words are the goal, in the one window the user shares; anything attached stays.
    if (guideNext && canGuide) {
      if (!q) return;
      guideNext = false;
      input.value = '';
      grow();
      drawerMode = null;
      detour = null;
      askNew({ question: q, guide: true });
      input.blur();
      render();
      return;
    }
    const fresh2 = replace || !!file || !!area || picOn() || !canDetour();
    if ((!q && !hasSrc) || (!fresh2 && (detour || runner.inPart))) return;
    if (!q && reExplain()) return; // Enter on an empty field does not re-explain the same screenshot (V-2)
    const extra = prevOn() ? { usePrevious: true } : {};
    let data;
    if (area) data = { question: q, screen: { area }, ...extra };
    else if (file) data = { question: q, file: file.path, ...extra };
    else if (picOn()) { answeredPic = picture.thumb?.() || null; data = { question: q || 'Explain this screenshot', picture: { rect: picture.rect() } }; }
    else data = { question: q, ...(selection ? { text: selection } : {}), ...extra };
    if (hasSrc) overlay.selectionUsed?.();
    input.value = '';
    selection = '';
    file = null;
    area = null; // keep the circle mark: the lesson points at it
    usePrev = false; // one question only
    $('.ch-preview').hidden = true;
    grow();
    drawerMode = null;
    if (!fresh2) {
      detour = { question: q, extra, ran: false };
      holding = false;
      stage.clock.paused = false;
      askDetour(q, { ...(data.usePrevious ? { usePrevious: true } : {}) });
    } else {
      detour = null;
      holding = false;
      if (!runner.playing) settle(); // the nod: it took the question
      askNew(data);
    }
    input.blur();
    overlay.blurWindow?.();
    render();
  }
  // A chip's question (Simpler, Example, another meaning): asked like a typed one, in this
  // conversation; written: true keeps Simpler and Example a written answer (the brain draws none).
  function ask(q, extra = {}) {
    if (runner.playing || phase === 'preparing') return;
    detour = null;
    askNew({ question: q, ...extra });
    render();
  }

  async function attach() {
    if (attaching) return;
    attaching = true;
    const mine = epoch;
    hold();
    try {
      const chosen = await overlay.attachFile?.();
      // A picture goes to the screenshot strip (shown, and read as a picture), not in as a document.
      if (chosen && wanted && mine === epoch && /\.(png|jpe?g|webp|bmp)$/i.test(chosen.path) && picture) { selection = ''; discardArea(); await picture.fromFile(chosen.path); }
      else if (chosen && wanted && mine === epoch) { file = chosen; selection = ''; discardArea(); }
    } finally {
      attaching = false;
      if (!file && !input.value.trim()) release();
      if (wanted) { overlay.focusWindow?.(); input.focus(); render(); }
    }
  }

  // Esc (I-241): the history drawer closes by itself; then app.js stops what plays, then closes
  // the card, one per press.
  function closeLayer() {
    if (el.hidden || !drawerMode) return false;
    closeDrawer();
    return true;
  }
  // Esc in the text field. True = handled here; false = app.js's escapeAll takes the press (it
  // stops what plays, or closes the card: one layer per press, I-241).
  function escape() {
    if (el.hidden) return false;
    if (drawerMode) { closeDrawer(); return true; }
    // Typing paused the lesson (or a draft is written): Esc leaves the field and the lesson goes on.
    if (holding) {
      input.blur();
      release();
      overlay.blurWindow?.();
      if (phase === 'idle' && !runner.playing && !hasAnswer()) hide();
      return true;
    }
    // An empty field is not a layer of its own: leaving it took an extra press (I-235).
    input.blur();
    return false;
  }

  // ---- settings (text size) -----------------------------------------------------------------------
  // The model choice is in Settings only now (R-10); the card reads its text size.
  function takeSettings(s) {
    if (!s) return;
    if (s.cardFont) setFont(Number(s.cardFont));
    if (wanted) render();
  }
  overlay.getSettings?.().then((st) => { takeSettings(st?.settings); if (st?.mod === 'mac') mod = '⌘⌥'; }).catch(() => {});
  overlay.onSettings?.((s) => takeSettings(s));

  // ---- events ---------------------------------------------------------------------------------
  // Paste or drop a picture (a screenshot) into the card: it goes in the source strip and is asked
  // about (owner 2026-12-09: "can't paste it"). A file copied in a file manager comes as a path.
  async function takePicture(files) {
    const f = [...(files || [])].find((x) => /^image\//.test(x.type));
    if (!f || !picture) return false;
    selection = '';
    file = null;
    discardArea();
    const p = overlay.pathForFile?.(f);
    if (p) await picture.fromFile(p);
    else await picture.fromData(await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }));
    hold();
    render();
    input.focus();
    return true;
  }
  input.addEventListener('paste', (e) => {
    const files = e.clipboardData?.files;
    if (files?.length && [...files].some((x) => /^image\//.test(x.type))) { e.preventDefault(); takePicture(files); }
  });
  el.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  el.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); takePicture(e.dataTransfer.files); } });
  input.addEventListener('input', () => { grow(); if (input.value.trim() || file || picOn()) hold(); else release(); render(); });
  // Alt+← / Alt+→: the earlier and later answers (I-242). Plain arrows move the text cursor.
  addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !wanted || suspended) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (page(e.key === 'ArrowLeft' ? -1 : 1) || canPage()) e.preventDefault();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { e.preventDefault(); if (escape()) e.stopPropagation(); } // false: the window's handler stops the lesson
  });
  // The overlay rarely has keyboard focus (and never takes it on its own): a click asks for it.
  el.addEventListener('pointerdown', (e) => {
    // A click in the text field focuses it in the page, but not the window: when another app has
    // the keyboard (after a glide, I-142) the typing went there. So it asks for the window too.
    if (e.target === input && !document.hasFocus()) { overlay.focusWindow?.(); return; }
    if (e.target.closest('button, a, input, select, .ch-log, .ac-answer, .ac-head')) { if (!document.hasFocus()) overlay.focusWindow?.(); return; }
    if (!document.hasFocus() || document.activeElement !== input) {
      overlay.focusWindow?.();
      setTimeout(() => input.focus(), 30);
    }
  });
  el.addEventListener('pointerenter', () => { hovered = true; });
  el.addEventListener('pointerleave', () => { hovered = false; });
  // Quiz me (release 0.2.0, brain/quiz.js): three questions about the answer in the card, one at
  // a time, in place of the chips. Right: the stickman hops. Leaving the answer (a new question, paging, closing) ends it.
  const hx = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function startQuiz() {
    const me = (quiz = { qs: [], at: 0, picked: -1, right: 0, loading: true });
    quizEl.hidden = false;
    drawQuiz();
    render();
    const r = await overlay.quizMake?.({ question: shownQ || question, answer: notes?.text?.() || '' }).catch(() => null);
    if (quiz !== me) return; // ended meanwhile
    quiz.loading = false;
    if (r?.ok && r.questions?.length) quiz.qs = r.questions;
    else quiz.error = r?.error || 'I couldn’t make a quiz just now.';
    drawQuiz();
  }
  function pickQuiz(i) {
    const q = quiz?.qs[quiz.at];
    if (!q || quiz.picked >= 0) return;
    quiz.picked = i;
    if (i === q.right) { quiz.right++; window.dispatchEvent(new CustomEvent('sticky-quiz', { detail: { right: true } })); }
    drawQuiz();
  }
  function drawQuiz() {
    if (!quiz) return;
    const close = '<button type="button" class="ac-link" data-act="quizend">Close quiz</button>';
    if (quiz.loading) { quizEl.innerHTML = `<p class="qz-head">Making 3 questions…</p>${close}`; return; }
    if (quiz.error) { quizEl.innerHTML = `<p class="qz-head">${hx(quiz.error)}</p>${close}`; return; }
    if (quiz.at >= quiz.qs.length) {
      const n = quiz.qs.length, all = quiz.right === n;
      quizEl.innerHTML = `<p class="qz-head">${quiz.right} of ${n} right${all ? '! You’ve got it.' : '. Ask me about the one you missed.'}</p><button type="button" class="ac-chip" data-act="quizend">Done</button>`;
      return;
    }
    const q = quiz.qs[quiz.at], done = quiz.picked >= 0;
    quizEl.innerHTML = `<p class="qz-head">Question ${quiz.at + 1} of ${quiz.qs.length}</p><p class="qz-q">${hx(q.q)}</p>
      <div class="qz-opts">${q.options.map((o, i) => `<button type="button" data-act="quizpick" data-i="${i}" ${done ? 'disabled' : ''} class="qz-opt${done && i === q.right ? ' right' : ''}${done && i === quiz.picked && i !== q.right ? ' wrong' : ''}">${hx(o)}</button>`).join('')}</div>
      ${done ? `<p class="qz-why">${quiz.picked === q.right ? 'Right! ' : 'Not quite. '}${hx(q.why)}</p><button type="button" class="ac-chip" data-act="quiznext">${quiz.at === quiz.qs.length - 1 ? 'See my score' : 'Next question'}</button>` : ''}
      ${close}`;
  }
  function endQuiz() {
    if (quiz?.loading) overlay.quizCancel?.();
    quiz = null;
    quizEl.hidden = true;
    quizEl.innerHTML = '';
  }
  // Pin it (release 0.2.0, renderer/pins.js): the answer's main point as a note on the desktop.
  // Text the user selected in the answer wins; otherwise its first line (the short answer).
  function pinIt(b) {
    const sel = String(window.getSelection?.() || '').trim();
    const inCard = sel && el.contains(window.getSelection().anchorNode);
    const first = viewing >= 0 ? String(past[viewing]?.text || '').split(/\n/).find((l) => l.trim()) : (notes?.lines || []).find((l) => l.text?.trim())?.text;
    const text = inCard ? sel : first;
    if (!text) return;
    pin(text, viewing >= 0 ? past[viewing]?.q : (shownQ || question));
    b.textContent = 'Pinned ✓';
    setTimeout(() => { b.textContent = 'Pin it'; }, 1400);
  }
  // Copy (release 0.2.0): a small menu of what can be copied on its own. The text, the whole
  // answer card as a picture, and, when they are showing, the drawing, the 3D model and the
  // photo. Pictures are taken from Sticky's own window (main.js copy-image), as seen.
  const px = (b) => ({ x: b.x * stage.s + stage.ox, y: b.y * stage.s + stage.oy, w: b.w * stage.s, h: b.h * stage.s });
  function copyTargets() {
    const t = [{ what: 'text', label: 'Text' }, { what: 'card', label: 'Answer as a picture' }];
    if (viewing >= 0) return t; // an earlier answer: its drawing and model are not on screen
    if (runner.kitCard?.rect?.()) t.push({ what: 'drawing', label: 'Drawing' });
    if ([...stage.props.values()].some((p) => p.kind === 'card3d' && p.alpha > 0.5)) t.push({ what: 'model', label: '3D model' });
    if (!$('.ac-photo').hidden) t.push({ what: 'photo', label: 'Photo' });
    return t;
  }
  function closeCopyMenu() { $('.ac-copymenu')?.remove(); btn('copy').setAttribute('aria-expanded', 'false'); }
  function toggleCopyMenu(b) {
    if ($('.ac-copymenu')) { closeCopyMenu(); return; }
    const m = document.createElement('div');
    m.className = 'ac-copymenu';
    m.setAttribute('role', 'menu');
    for (const t of copyTargets()) {
      const i = document.createElement('button');
      Object.assign(i, { type: 'button', textContent: t.label });
      i.dataset.act = 'copyas'; i.dataset.what = t.what; i.setAttribute('role', 'menuitem');
      m.append(i);
    }
    b.after(m);
    m.style.left = `${b.offsetLeft}px`;
    b.setAttribute('aria-expanded', 'true');
    m.querySelector('button')?.focus();
  }
  const box = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
  function rectOf(what) {
    // The card from its top to the end of the answer: the question and answer, not the chips or
    // the text field, which mean nothing in a picture someone else sees.
    if (what === 'card') { const c = el.getBoundingClientRect(), shown = (viewing >= 0 ? $('.ac-past') : null) || answer; return { x: c.left, y: c.top, w: c.width, h: Math.min(c.height, shown.getBoundingClientRect().bottom - c.top + 10) }; }
    if (what === 'photo') return box($('.ac-photo img').getBoundingClientRect());
    if (what === 'drawing') return runner.kitCard?.rect?.();
    if (what === 'model') { const c = [...stage.props.values()].find((p) => p.kind === 'card3d' && p.alpha > 0.5); return c && px(c.drawnBounds?.() || c.bounds()); }
    return null;
  }
  async function copyAs(what) {
    closeCopyMenu();
    let ok = true;
    if (what === 'text') { if (viewing >= 0) overlay.copyText?.(past[viewing]?.text || ''); else notes?.copy(); }
    else {
      // Two frames: the menu is gone from the picture before it is taken.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const r = rectOf(what);
      ok = !!r && !!(await overlay.copyImage?.({ x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }).catch(() => false));
    }
    const c = btn('copy');
    c.textContent = ok ? 'Copied ✓' : 'Couldn’t copy';
    setTimeout(() => { c.textContent = 'Copy'; }, 1400);
  }
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.ac-copymenu')) { e.stopPropagation(); closeCopyMenu(); btn('copy').focus(); } }, true);
  document.addEventListener('pointerdown', (e) => { if ($('.ac-copymenu') && !e.target.closest('.ac-copymenu, [data-act="copy"]')) closeCopyMenu(); });
  el.addEventListener('click', async (e) => {
    const tab = e.target.closest('button[data-tab]')?.dataset.tab;
    if (tab) { await showDrawer(tab); return; }
    const b = e.target.closest('button[data-act]');
    const act = b?.dataset.act;
    if (!act) return;
    if (act === 'send') submit();
    else if (act === 'try') ask(b.textContent);
    else if (act === 'replace') submit({ replace: true });
    else if (act === 'history') await toggleHistory();
    else if (act === 'file') await attach();
    else if (act === 'unsource') {
      if (picOn()) picture.drop();
      discardArea();
      selection = '';
      file = null;
      $('.ch-preview').hidden = true;
      overlay.selectionUsed?.(); // don't offer this one again
      if (!input.value.trim()) release();
      input.focus();
    } else if (act === 'picture') picture?.toggle?.();
    else if (act === 'prev') { usePrev = !usePrev; input.focus(); }
    else if (act === 'guide') { guideNext = !guideNext; input.focus(); }
    else if (act === 'circle') { const q = input.value.trim(); release(); suspended = true; el.hidden = true; circle(q); }
    else if (act === 'new') await startNew();
    else if (act === 'cancel') stop();
    else if (act === 'retry' && lastInput) askNew(lastInput);
    else if (act === 'settings') { hide(true); openSettings(); return; }
    else if (act === 'close') { if (runner.playing || phase === 'preparing') await stop(); hide(false, { clear: true }); return; }
    else if (act === 'allow') { overlay.requestAccessibility?.(); setText(btn('allow').querySelector('.ch-lbl'), 'Switch it on in System Settings, then restart me'); }
    else if (act === 'temp') {
      if (runner.playing || phase === 'preparing') await stop();
      tempOn = !!(await overlay.setTemporary?.(!tempOn));
      leaveThread();
      thread = null;
      await refreshThread();
      input.focus();
    } else if (act === 'showme') showMe(shownQ || question, notes?.lines || []);
    else if (act === 'pictureit') pictureIt(shownQ || question, notes?.lines || []);
    else if (act === 'simpler' || act === 'example' || act === 'more') ask(FOLLOW[act], { written: true });
    else if (act === 'photo') $('.ac-photo').classList.toggle('big');
    else if (act === 'older' || act === 'newer') { page(act === 'older' ? -1 : 1); return; }
    else if (act === 'copy') { toggleCopyMenu(b); return; }
    else if (act === 'quiz') { startQuiz(); return; }
    else if (act === 'pin') { pinIt(b); return; }
    else if (act === 'quizpick') { pickQuiz(Number(b.dataset.i)); return; }
    else if (act === 'quiznext') { quiz.at++; quiz.picked = -1; drawQuiz(); return; }
    else if (act === 'quizend') { endQuiz(); render(); return; }
    else if (act === 'copyas') { await copyAs(b.dataset.what); return; }
    render();
  });
  $('.ch-source-text').addEventListener('click', () => {
    if (picOn() && !selection) { picture.toggle?.(); render(); return; }
    if (!selection || file || area) return;
    $('.ch-preview').hidden = !$('.ch-preview').hidden;
    setText($('.ch-preview'), selection);
    render();
  });
  addEventListener('resize', () => { anchor = null; if (wanted) render(); });

  return {
    open,
    submitNow: () => submit(), // the menu's recap: open with the question, then send it
    // The answer text (runner.notes) is written into the card.
    attachNotes(n) {
      notes = n;
      n.attach(body);
      n.onChange = () => {
        // The answer's first line: remember what it answers, for ‹ › later.
        if (n.lines.length && curEpoch < 0) { curQ = shownQ || ''; curEpoch = epoch; }
        if (n.open && !wanted && runner.playing) show(); else if (wanted) render();
      };
      n.onClear = () => { keepAnswer(); curQ = ''; curEpoch = -1; curPhoto = null; };
      n.onAlt = () => renderAlts();
      n.cardRect = () => (el.hidden ? null : (() => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })());
    },
    setControls(c) { controls = c; },
    refresh() { if (wanted && !suspended) render(); },
    // What was just sent (for the header and Retry).
    sent(data) {
      question = data.shown || data.question || (data.screen ? 'Explain the circled part' : data.file ? 'Explain the file' : data.picture ? 'Explain this screenshot' : 'Explain this');
      if (!data.animate) shownQ = question; // "Show me" keeps its answer's question in the header
      errorText = '';
      // Retry cannot take the screenshot again: it sends the kept crop instead.
      lastInput = data.screen ? { question, usePrevious: true } : data;
      recorded = false;
      fresh = true;
      phase = 'preparing';
    },
    // kit: this answer is a drawing (the status says "Drawing it…"); qtype: brain/qtype.js.
    started({ kit = false, qtype: type = '' } = {}) {
      setPhoto(null);
      if (!fresh) { question = ''; lastInput = null; recorded = true; }
      fresh = false;
      drawingNext = !!kit;
      qtype = String(type || '');
      streamDone = false;
      phase = 'preparing'; detour = null; holding = false; drawerMode = null;
      if (viewing >= 0) view(-1);
      show();
    },
    // The brain keeps a circled picture only once its answer is under way: look again.
    line() { if (phase === 'preparing') { phase = 'live'; refreshThread(); } },
    ended() { streamDone = true; if (phase === 'preparing') phase = 'live'; },
    // First launch (R-13): the card opens once, empty, with a line on how to ask.
    welcome() {
      try { if (localStorage.getItem(WELCOME_KEY)) return false; } catch { /* no storage: show it */ }
      welcome = `Type a question, or press ${mod === '⌘⌥' ? '⌘ ⌥ C' : 'Ctrl+Alt+C'} to circle something on your screen.`;
      show();
      return true;
    },
    // The status row has the card (thinking, a drawing being prepared): no step bar (R-4).
    statusOnly: () => wanted && !suspended && !!status(state()),
    // A real photo for a written answer (Wikimedia Commons, brain/photo.js): shown above the answer.
    photo(p) { setPhoto(p); },
    failed(message = '') { phase = 'error'; errorText = String(message || ''); show(); },
    recorded() { recorded = true; refreshThread(); if (drawerMode === 'this') fillHistory(log, overlay); },
    stopped() { detour = null; holding = false; if (phase === 'preparing' || phase === 'live') phase = 'stopped'; },
    // A lesson started or ended (lesson-controls.js): the card shows while one plays.
    playing(on) {
      if (on && picOn()) answeredPic = picture.thumb?.() || null; // this answer is about the screenshot (V-2)
      if (on) { if (!runner.nextKeepNotes && !runner.animOnly) kitTitle = ''; if (!wanted) { if (phase === 'idle' && !fresh) shownQ = ''; show(); } return; }
      if (phase === 'live') phase = runner.lastOutcome?.stopped ? 'stopped' : 'done';
      holding = false;
      // The lesson ended before the detour got a turn: ask it as a normal follow-up instead.
      if (detour && !detour.ran && !runner.lastOutcome?.stopped) { const d = detour; detour = null; askNew({ question: d.question, ...d.extra }); }
      detour = null;
      idleSince = performance.now();
      if (wanted) render();
    },
    detourStarted() { if (detour) detour.ran = true; },
    detourEnded() { detour = null; recorded = true; },
    // A tap on the stickman (or the menu's Ask) while a lesson plays: it waits, we get the keys.
    askDuringLesson() {
      show();
      hold();
      focusInput();
    },
    // Hidden for a moment so Circle can screenshot and draw; the draft stays.
    suspend() { if (wanted) { suspended = true; el.hidden = true; } },
    resume() { if (wanted && suspended) { suspended = false; render(); } },
    focus() { show(); focusInput(); },
    holding: () => holding,
    preparing: () => phase === 'preparing',
    detouring: () => !!detour,
    isOpen: () => wanted && !suspended,
    isPending: () => pending,
    // Cancel a tap that is still reading the selection.
    cancelOpen() { if (pending) { pending = false; slowRead = false; openToken++; } },
    // The user is writing a question (as opposed to an answer being read).
    composing: () => pending || (wanted && !suspended && ((phase === 'idle' && !hasAnswer()) || !!input.value.trim() || hasSource() || drawerMode != null || document.activeElement === input)),
    draft: () => input.value.trim(),
    debug: () => ({ wanted, suspended, phase, pending, drawerMode, source: sourceText(), selection, file: file?.name || '', area: !!area, picture: picOn(), tempOn, thread: thread?.title || '' }),
    type(q) { if (!wanted || suspended) show(); input.value = q; input.dispatchEvent(new Event('input')); },
    submit,
    release,
    escape,
    closeLayer,
    hide,
    rect,
    // The learner dropped the stickman somewhere else: the card goes back beside it.
    unpin() { delete prefs.fx; delete prefs.fb; savePrefs(prefs); anchor = null; if (wanted) render(); },
    dragging: () => dragging,
    rects() {
      if (dragging) return [{ x: 0, y: 0, width: innerWidth, height: innerHeight }]; // keep the mouse while dragging (Linux)
      if (el.hidden) return [];
      const r = el.getBoundingClientRect();
      return [{ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8 }];
    },
    contains(x, y) { return this.rects().some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height); },
  };
}
