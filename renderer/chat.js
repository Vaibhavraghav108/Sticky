// One chat surface (D-027). A single composer at the bottom of the desktop: the first question,
// the question asked halfway through a lesson, and the follow-up after it all use the same
// textarea, which never changes. This module owns it: selection chip, File, Circle, Previous
// circle, Temporary chat, Whiteboard and Model, History and All chats. app.js only routes
// events in and out (see createChat's parameters).
//
// The markup is static (index.html, #chat); this file binds to it. Look: chat.css, Astryx tokens.

import { icon } from './chat-icons.js';

const FIRST_MS = 30000; // an untouched, empty first prompt goes away after this
const FOLD_MS = 60000;  // a finished, untouched composer goes away after this
const ASK_WAIT_MS = 900; // wait this long for the selected text so the chip appears complete
const LABELS = { preparing: 'Thinking…', playing: 'Explaining', paused: 'Paused', answering: 'Answering your question', done: 'Done', stopped: 'Stopped', error: 'Couldn’t answer' };
const MODEL_STOPS = [{ tier: 'fast', level: 'Low', name: 'Haiku', effort: 'Low effort' }, { tier: 'smart', level: 'Medium', name: 'Sonnet', effort: 'Medium effort' }, { tier: 'best', level: 'High', name: 'Opus', effort: 'High effort' }];
const ENDED = { asked: 'Being answered…', stopped: 'Stopped', failed: 'Couldn’t answer' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
const setText = (el, v) => { if (el.textContent !== v) el.textContent = v; };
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
//   circle(q)           start "Circle it" (app.js hides the composer through suspend/resume)
//   newThread()         settle the lesson, then start a new conversation
//   stop()              stop the lesson
//   acknowledge()/settle()  the stickman's small nod when the composer opens / goes away
//   dropCircle()        remove the glowing circle mark of an unsent circle
//   openSettings()      hand over to the Settings panel
export function createChat({ overlay, runner, stage, askDetour, askNew, stop, circle, newThread, lessonBarShown, acknowledge = () => {}, settle = () => {}, dropCircle = () => {}, openSettings = () => {}, intercept = () => false }) {
  const el = document.getElementById('chat');
  const $ = (s) => el.querySelector(s);
  const input = $('#chat-input'), log = $('.ch-log'), all = $('.ch-all'), rows = $('.ch-rows'), find = $('.ch-find'), drawer = $('.ch-drawer');
  const btn = (a) => $(`[data-act="${a}"]`);
  for (const b of el.querySelectorAll('[data-icon]')) b.prepend(icon(b.dataset.icon));
  const sendLabel = $('.ch-send-label');
  btn('send').append(icon('arrow-up')); // after the label

  let phase = 'idle';       // idle | preparing | live | done | stopped | error
  let question = '';        // the one being answered
  let lastInput = null;     // what was sent, for Retry
  let recorded = true;      // the brain saved this turn in the thread
  let fresh = false;        // sent() came just before this 'start' (menu actions skip it)
  let holding = false;      // we paused the lesson (typing, or a tap on the stickman)
  let detour = null;        // { question } while a mid-lesson question is out
  let wanted = false;       // the composer is up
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
  let attaching = false;
  let pending = false;      // tapped: reading the selection before the composer appears
  let openToken = 0;        // guards async reads against a closed or reopened composer
  let epoch = 0;            // bumps when the conversation changes: late results are dropped
  let drawerMode = null;    // null | 'this' | 'all'
  let answerMode = 'quick', tierNow = 'fast', provider = 'claude';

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
  const hasSource = () => !!(selection || file || area);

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
    usePrev = false;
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

  // Bottom middle; with a whiteboard up, beside it when there is room, so it hides no drawing.
  // (A crowded desktop may be overlapped: the owner accepted that for now.)
  function place() {
    let left = '', width = '';
    if (stage.backdrop.alpha > 0.05 || stage.bare) {
      const free = [{ x: 0, w: stage.bx }, { x: stage.bx + 1000 * stage.bs, w: innerWidth - stage.bx - 1000 * stage.bs }];
      const side = free.sort((a, b) => b.w - a.w)[0];
      if (side.w >= 344) {
        const w = Math.min(520, side.w - 24);
        width = `${w}px`;
        left = `${side.x + side.w / 2}px`;
      }
    }
    if (el.style.left !== left) el.style.left = left;
    if (el.style.width !== width) el.style.width = width;
  }

  function sourceText() {
    if (slowRead) return 'Reading the text you selected…';
    if (area) return 'The part you circled';
    if (file) return file.name;
    if (selection) return `With ${selSource} text: “${clip(selection, 60)}”`;
    return '';
  }

  function render() {
    const show = wanted && !suspended;
    el.hidden = !show;
    if (!show) return;
    place();
    const s = state(), busy = runner.playing || s === 'preparing', bar = lessonBarShown();
    el.dataset.state = s;
    el.classList.toggle('temp', tempOn);
    // Header: the conversation.
    const resume = !thread && !startedNew ? lastThread : null;
    setText($('.ch-title'), thread ? thread.title : tempOn ? 'Temporary chat' : 'New conversation');
    setText($('.ch-count'), thread ? `${thread.n} ${thread.n === 1 ? 'question' : 'questions'}` : '');
    btn('continue').hidden = !resume;
    if (resume) setText(btn('continue').querySelector('.ch-lbl'), `Continue “${clip(resume.title, 28)}”`);
    // Status line: one polite region, only once something is happening or has happened.
    const showState = s !== 'idle';
    $('.ch-state-row').hidden = !showState;
    setText($('.ch-state'), showState ? LABELS[s] || '' : '');
    setText($('.ch-q'), showState ? detour?.question || question : '');
    btn('pause').hidden = !runner.playing || bar; // the lesson bar already has Pause and Stop
    setText(btn('pause').querySelector('.ch-lbl'), stage.clock.paused ? 'Resume' : 'Pause');
    btn('stop').hidden = !busy || (bar && runner.playing);
    btn('retry').hidden = busy || !['stopped', 'error'].includes(s) || !lastInput;
    // Source chip.
    const src = slowRead || hasSource();
    $('.ch-source').hidden = !src;
    $('.ch-source').classList.toggle('reading', slowRead);
    setText($('.ch-source-text'), sourceText());
    const canPreview = !!selection && !file && !area;
    $('.ch-source-text').disabled = !canPreview;
    if (!canPreview && !$('.ch-preview').hidden) $('.ch-preview').hidden = true;
    $('.ch-source-text').setAttribute('aria-expanded', String(!$('.ch-preview').hidden));
    btn('unsource').setAttribute('aria-label', file ? 'Remove attached file' : area ? 'Don’t use the circled part' : `Don’t use the ${selSource} text`);
    btn('unsource').hidden = slowRead;
    btn('allow').hidden = !needsAccess;
    // The one text field and its one primary button.
    const q = input.value.trim();
    const mid = canDetour() && !file && !area, one = !file && !area && (!!detour || runner.inPart);
    btn('replace').hidden = !mid || !q;
    const label = mid ? 'Ask, then resume' : !q && hasSource() ? 'Explain' : canDetour() ? 'New answer' : 'Ask';
    setText(sendLabel, label);
    btn('send').disabled = (!q && !hasSource()) || one;
    const ph = file ? 'Ask about this file, or just press Enter' : area ? 'Ask about the circled part, or just press Enter' : one ? 'One question at a time…' : mid ? 'Ask about this. The lesson waits.' : thread ? 'Ask a follow-up, or something new…' : 'Ask anything, or paste a link…';
    if (input.placeholder !== ph) input.placeholder = ph;
    // Tools.
    btn('circle').title = busy ? 'Circle part of the screen (stops this lesson)' : 'Circle part of the screen to ask about it';
    setText(btn('circle').querySelector('.ch-lbl'), busy ? 'Circle (stops lesson)' : 'Circle');
    btn('prev').hidden = !thread?.crop || !!area;
    btn('prev').setAttribute('aria-pressed', String(prevOn()));
    btn('temp').setAttribute('aria-pressed', String(tempOn));
    // Answer options, always visible (owner decision, design B).
    const sw = btn('board');
    sw.setAttribute('aria-checked', String(answerMode === 'board'));
    const i = Math.max(0, MODEL_STOPS.findIndex((m) => m.tier === tierNow));
    for (const b of el.querySelectorAll('[data-tier]')) {
      b.setAttribute('aria-checked', String(b.dataset.tier === tierNow));
      b.tabIndex = b.dataset.tier === tierNow ? 0 : -1;
    }
    setText($('.ch-model-name'), provider === 'codex' ? MODEL_STOPS[i].effort : MODEL_STOPS[i].name);
    btn('history').setAttribute('aria-expanded', String(drawerMode != null));
    drawer.hidden = drawerMode == null;
    const quiet = !busy && !q && !hasSource() && !attaching && !pending && !hovered && drawerMode == null && document.activeElement !== input;
    if (!quiet) idleSince = performance.now();
    else if (performance.now() - idleSince > (phase === 'idle' ? FIRST_MS : FOLD_MS)) hide();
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
  function hide(keepFocus = false) {
    const was = wanted && !suspended;
    wanted = false;
    suspended = false;
    openToken++;
    pending = false;
    slowRead = false;
    file = null;
    selection = '';
    usePrev = false;
    drawerMode = null;
    discardArea();
    release();
    clearInterval(timer);
    timer = 0;
    $('.ch-preview').hidden = true;
    if (document.activeElement === input) { input.blur(); if (!keepFocus) overlay.blurWindow?.(); }
    el.hidden = true;
    if (was) settle();
  }
  function hold() {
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
  // Reads the selected or copied text first, so the composer appears complete, then takes the keys.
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

  // ---- history and all chats ------------------------------------------------------------------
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
        const title = field.value.trim();
        if (save && title && title !== name.textContent) { const r = await overlay.threadRename?.(edit.dataset.rename, title); if (r) await refreshThread(); }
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
    render();
    refreshThread();
    focusInput(0);
  }

  // ---- sending ---------------------------------------------------------------------------------
  function grow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(120, input.scrollHeight)}px`;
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
    const fresh2 = replace || !!file || !!area || !canDetour();
    if ((!q && !hasSrc) || (!fresh2 && (detour || runner.inPart))) return;
    const extra = prevOn() ? { usePrevious: true } : {};
    let data;
    if (area) data = { question: q, screen: { area }, ...extra };
    else if (file) data = { question: q, file: file.path, ...extra };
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

  async function attach() {
    if (attaching) return;
    attaching = true;
    const mine = epoch;
    hold();
    try {
      const chosen = await overlay.attachFile?.();
      if (chosen && wanted && mine === epoch) { file = chosen; selection = ''; discardArea(); }
    } finally {
      attaching = false;
      if (!file && !input.value.trim()) release();
      if (wanted) { overlay.focusWindow?.(); input.focus(); render(); }
    }
  }

  // Esc closes the innermost thing first. False = nothing of ours to close (app.js stops the lesson).
  function escape() {
    if (el.hidden) return false;
    if (drawerMode) { closeDrawer(); return true; }
    // An answer is being written or played and nothing is typed: Esc stops it (returns false so
    // the caller stops), it does not just leave the text field (owner, 2026-12-07).
    if (!holding && !input.value.trim() && (runner.playing || phase === 'preparing')) { input.blur(); return false; }
    if (holding || document.activeElement === input) {
      input.blur();
      release();
      overlay.blurWindow?.();
      if (phase === 'idle' && !runner.playing) hide();
      return true;
    }
    if (!runner.playing && phase !== 'preparing') { hide(); return true; }
    return false;
  }

  // ---- answer options (the Whiteboard switch and Model, always visible) ---------------------------
  function takeSettings(s) {
    if (!s) return;
    if (s.answer) answerMode = s.answer === 'board' ? 'board' : 'quick';
    if (s.tier) tierNow = s.tier;
    if (s.provider) provider = s.provider;
    if (wanted) render();
  }
  overlay.getSettings?.().then((st) => takeSettings(st?.settings)).catch(() => {});
  overlay.onSettings?.((s) => takeSettings(s));
  const pickTier = (tier) => { tierNow = tier; overlay.setSetting?.('tier', tier); render(); };
  $('.ch-model').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const i = MODEL_STOPS.findIndex((m) => m.tier === tierNow);
    const next = MODEL_STOPS[Math.max(0, Math.min(2, i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1)))];
    pickTier(next.tier);
    $(`[data-tier="${next.tier}"]`).focus();
  });

  // ---- events ---------------------------------------------------------------------------------
  input.addEventListener('input', () => { grow(); if (input.value.trim() || file) hold(); else release(); render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { e.preventDefault(); if (escape()) e.stopPropagation(); } // false: the window's handler stops the lesson
  });
  // The overlay rarely has keyboard focus (and never takes it on its own): a click asks for it.
  el.addEventListener('pointerdown', (e) => {
    // A click in the text field focuses it in the page, but not the window: when another app has
    // the keyboard (after a glide, I-142) the typing went there. So it asks for the window too.
    if (e.target === input && !document.hasFocus()) { overlay.focusWindow?.(); return; }
    if (e.target.closest('button, a, input, .ch-log')) return;
    if (!document.hasFocus() || document.activeElement !== input) {
      overlay.focusWindow?.();
      setTimeout(() => input.focus(), 30);
    }
  });
  el.addEventListener('pointerenter', () => { hovered = true; });
  el.addEventListener('pointerleave', () => { hovered = false; });
  el.addEventListener('click', async (e) => {
    const tab = e.target.closest('button[data-tab]')?.dataset.tab;
    if (tab) { await showDrawer(tab); return; }
    const act = e.target.closest('button[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'send') submit();
    else if (act === 'replace') submit({ replace: true });
    else if (act === 'history') await toggleHistory();
    else if (act === 'file') await attach();
    else if (act === 'unsource') {
      discardArea();
      selection = '';
      file = null;
      $('.ch-preview').hidden = true;
      overlay.selectionUsed?.(); // don't offer this one again
      if (!input.value.trim()) release();
      input.focus();
    } else if (act === 'prev') { usePrev = !usePrev; input.focus(); }
    else if (act === 'circle') { const q = input.value.trim(); release(); suspended = true; el.hidden = true; circle(q); }
    else if (act === 'new') await startNew();
    else if (act === 'continue' && lastThread) await switchTo(lastThread.id);
    else if (act === 'pause') { holding = false; stage.clock.paused = !stage.clock.paused; }
    else if (act === 'stop') { stop(); }
    else if (act === 'retry' && lastInput) askNew(lastInput);
    else if (act === 'settings') { hide(true); openSettings(); return; }
    else if (act === 'close') hide();
    else if (act === 'allow') { overlay.requestAccessibility?.(); setText(btn('allow').querySelector('.ch-lbl'), 'Switch it on in System Settings, then restart me'); }
    else if (act === 'board') { answerMode = answerMode === 'board' ? 'quick' : 'board'; overlay.setSetting?.('answer', answerMode); }
    else if (act === 'temp') {
      if (runner.playing || phase === 'preparing') await stop();
      tempOn = !!(await overlay.setTemporary?.(!tempOn));
      leaveThread();
      thread = null;
      await refreshThread();
      input.focus();
    }
    if (act === 'close' || act === 'settings') return;
    render();
  });
  for (const b of el.querySelectorAll('[data-tier]')) b.addEventListener('click', () => { pickTier(b.dataset.tier); input.focus(); });
  $('.ch-source-text').addEventListener('click', () => {
    if (!selection || file || area) return;
    $('.ch-preview').hidden = !$('.ch-preview').hidden;
    setText($('.ch-preview'), selection);
    render();
  });

  return {
    open,
    // What was just sent (for the status line and Retry).
    sent(data) {
      question = data.question || (data.screen ? 'Explain the circled part' : data.file ? 'Explain the file' : 'Explain this');
      // Retry cannot take the screenshot again: it sends the kept crop instead.
      lastInput = data.screen ? { question, usePrevious: true } : data;
      recorded = false;
      fresh = true;
      phase = 'preparing';
    },
    started() {
      if (!fresh) { question = ''; lastInput = null; recorded = true; }
      fresh = false;
      phase = 'preparing'; detour = null; holding = false; drawerMode = null; show();
    },
    // The brain keeps a circled picture only once its answer is under way: look again.
    line() { if (phase === 'preparing') { phase = 'live'; refreshThread(); } },
    ended() { if (phase === 'preparing') phase = 'live'; },
    failed() { phase = 'error'; show(); },
    recorded() { recorded = true; refreshThread(); if (drawerMode === 'this') fillHistory(log, overlay); },
    stopped() { detour = null; holding = false; if (phase === 'preparing' || phase === 'live') phase = 'stopped'; },
    playing(on) {
      if (on) return;
      if (phase === 'live') phase = runner.lastOutcome?.stopped ? 'stopped' : 'done';
      holding = false;
      // The lesson ended before the detour got a turn: ask it as a normal follow-up instead.
      if (detour && !detour.ran && !runner.lastOutcome?.stopped) { const d = detour; detour = null; askNew({ question: d.question, ...d.extra }); }
      detour = null;
      idleSince = performance.now();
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
    // The user is writing a question (as opposed to a finished answer's bar being visible).
    composing: () => pending || (wanted && !suspended && (phase === 'idle' || !!input.value.trim() || hasSource() || drawerMode != null || document.activeElement === input)),
    draft: () => input.value.trim(),
    debug: () => ({ wanted, suspended, phase, pending, drawerMode, source: sourceText(), selection, file: file?.name || '', area: !!area, tempOn, thread: thread?.title || '' }),
    type(q) { if (!wanted || suspended) show(); input.value = q; input.dispatchEvent(new Event('input')); },
    submit,
    release,
    escape,
    hide,
    rects() {
      if (el.hidden) return [];
      const r = el.getBoundingClientRect();
      return [{ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8 }];
    },
    contains(x, y) { return this.rects().some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height); },
  };
}
