// Continuous chat: a slim bar that stays while the stickman answers, so a follow-up needs no
// new tap, plus "History": the conversation so far as short cards (never a wall of text).
// The big ask box (app.js) stays the place to start: selection, file, circle, model.

const FOLD_MS = 60000; // a finished, untouched bar goes away after this
const LABELS = { preparing: 'Thinking…', playing: 'Explaining', paused: 'Paused', answering: 'Answering your question', done: 'Done', stopped: 'Stopped', error: 'Couldn’t answer' };
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const h = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };

const ENDED = { asked: 'Being answered…', stopped: 'Stopped', failed: 'Couldn’t answer' };

// One turn as a card: the question and one line of the answer; a click shows the rest.
function turnCard(t, overlay) {
  const card = h('article', 'turn');
  const head = h('button', 'turn-head');
  head.type = 'button';
  head.setAttribute('aria-expanded', 'false');
  const text = clip(t.memo || t.said.split(' / ')[0] || t.cards, 90);
  const gist = t.note || [ENDED[t.status], text].filter(Boolean).join(' · ');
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

export function createChat({ overlay, runner, stage, askDetour, askNew, stop, circle, newThread, isAskOpen, lessonBarShown }) {
  const el = h('div');
  el.id = 'chat-dock';
  el.hidden = true;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Chat with the stickman');
  el.innerHTML = `<div class="cd-log" role="log" aria-label="This conversation" hidden></div>
    <div class="cd-status"><i class="cd-dot" aria-hidden="true"></i><b class="cd-state" role="status"></b><span class="cd-q"></span>
      <button data-act="history" aria-expanded="false">History</button><button data-act="pause">Pause</button><button data-act="stop">Stop</button><button data-act="retry">Retry</button><button data-act="close" aria-label="Close chat">×</button></div>
    <div class="cd-row"><textarea rows="1" maxlength="500" aria-label="Follow-up question"></textarea>
      <button data-act="replace" title="Drop this lesson and start a new answer">New answer</button><button data-act="send">Ask ↵</button></div>
    <div class="cd-tools"><button data-act="file" title="Attach a file to the next question">📎 File</button><button data-act="circle">✎ Circle</button><button data-act="prev" aria-pressed="false" title="Send the part you circled earlier with this question">✎ Previous circle</button><button data-act="unfile" class="cd-file"></button>
      <span class="cd-thread"></span><button data-act="new" title="Start a new conversation">+ New</button></div>`;
  document.body.append(el);
  const $ = (s) => el.querySelector(s);
  const input = $('textarea'), log = $('.cd-log'), btn = (a) => $(`[data-act="${a}"]`);

  let phase = 'done';       // preparing | live | done | stopped | error
  let question = '';        // the one being answered
  let lastInput = null;     // what was sent, for Retry
  let recorded = true;      // the brain saved this turn in the thread
  let fresh = false;        // sent() came just before this 'start' (menu actions skip it)
  let holding = false;      // we paused the lesson (typing, or a tap on the stickman)
  let detour = null;        // { question } while a mid-lesson question is out
  let wanted = false;       // shown (hidden anyway while the big ask box is open)
  let idleSince = 0, hovered = false, timer = 0;
  let thread = null;        // the conversation the next question joins: { id, title, n, crop }
  let file = null;          // attached to the next question: { name, path }
  let usePrev = false;      // send the earlier circle with the next question (I-36)
  let attaching = false;

  const state = () => {
    if (runner.inPart || detour) return stage.clock.paused ? 'paused' : 'answering';
    if (runner.playing && stage.clock.paused) return 'paused';
    if (phase === 'live' || (phase === 'done' && runner.playing)) return 'playing';
    return phase;
  };
  // A question can only detour round a lesson that is already on stage.
  const canDetour = () => runner.playing && phase !== 'preparing';
  const prevOn = () => usePrev && !!thread?.crop;
  async function refreshThread() {
    try { thread = await overlay.threadInfo?.() || null; } catch { thread = null; }
    if (!thread?.crop) usePrev = false;
    if (wanted) render();
  }

  // Bottom middle; with a whiteboard up, beside it when there is room, so it hides no drawing.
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
    el.style.left = left;
    el.style.width = width;
  }

  function render() {
    const show = wanted && !isAskOpen();
    el.hidden = !show;
    if (!show) return;
    place();
    const s = state(), busy = runner.playing || s === 'preparing', bar = lessonBarShown();
    el.dataset.state = s;
    if ($('.cd-state').textContent !== LABELS[s]) $('.cd-state').textContent = LABELS[s];
    $('.cd-q').textContent = detour?.question || question;
    btn('pause').hidden = !runner.playing || bar; // the lesson bar already has Pause and Stop
    btn('pause').textContent = stage.clock.paused ? 'Resume' : 'Pause';
    btn('stop').hidden = !busy || (bar && runner.playing);
    btn('retry').hidden = busy || !['stopped', 'error'].includes(s) || !lastInput;
    // A file cannot join a lesson half way: it starts a new answer.
    const mid = canDetour() && !file, one = !file && (!!detour || runner.inPart);
    btn('replace').hidden = !mid || !input.value.trim();
    btn('send').textContent = mid ? 'Ask, then resume ↵' : canDetour() ? 'New answer ↵' : 'Ask ↵';
    btn('send').disabled = (!input.value.trim() && !file) || one;
    input.placeholder = file ? 'Ask about this file, or just press Enter' : one ? 'One question at a time…' : mid ? 'Ask about this. The lesson waits.' : 'Ask a follow-up…';
    btn('circle').title = busy ? 'Circle part of the screen (stops this lesson)' : 'Circle part of the screen to ask about it';
    btn('prev').hidden = !thread?.crop;
    btn('prev').setAttribute('aria-pressed', String(prevOn()));
    btn('unfile').hidden = !file;
    btn('unfile').textContent = file ? `📄 ${clip(file.name, 22)} ×` : '';
    btn('unfile').setAttribute('aria-label', file ? `Remove attached file ${file.name}` : '');
    $('.cd-thread').textContent = thread ? `${thread.temp ? '🕶' : '🧵'} ${thread.title}` : '';
    $('.cd-thread').title = thread ? `${thread.title} · ${thread.n} ${thread.n === 1 ? 'question' : 'questions'}` : '';
    const quiet = !busy && !input.value.trim() && !file && !attaching && !hovered && log.hidden && document.activeElement !== input;
    if (!quiet) idleSince = performance.now();
    else if (performance.now() - idleSince > FOLD_MS) hide();
  }

  function show() {
    wanted = true;
    idleSince = performance.now();
    if (!timer) timer = setInterval(render, 150);
    render();
    refreshThread();
  }
  function hide() {
    wanted = false;
    file = null;
    usePrev = false;
    release();
    clearInterval(timer);
    timer = 0;
    closeLog();
    el.hidden = true;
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
  function closeLog() {
    log.hidden = true;
    btn('history').setAttribute('aria-expanded', 'false');
  }
  const inFlight = () => (recorded || !question ? null : { q: question, note: LABELS[state()] });
  async function toggleLog() {
    if (!log.hidden) { closeLog(); return; }
    log.hidden = false;
    btn('history').setAttribute('aria-expanded', 'true');
    await fillHistory(log, overlay, inFlight());
  }
  function grow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(96, input.scrollHeight)}px`;
  }
  function submit({ replace = false } = {}) {
    const q = input.value.trim();
    const fresh = replace || !!file || !canDetour();
    if ((!q && !file) || (!fresh && (detour || runner.inPart))) return;
    const extra = { ...(file ? { file: file.path } : {}), ...(prevOn() ? { usePrevious: true } : {}) };
    input.value = '';
    file = null;
    usePrev = false; // one question only
    grow();
    closeLog();
    if (!fresh) {
      detour = { question: q, extra, ran: false };
      holding = false;
      stage.clock.paused = false;
      askDetour(q, extra);
    } else {
      detour = null;
      holding = false;
      askNew({ question: q, ...extra });
    }
    input.blur();
    overlay.blurWindow?.();
    render();
  }

  async function attach() {
    if (attaching) return;
    attaching = true;
    hold();
    try {
      const chosen = await overlay.attachFile?.();
      if (chosen && wanted) file = chosen;
    } finally {
      attaching = false;
      if (!file && !input.value.trim()) release();
      if (wanted) { overlay.focusWindow?.(); input.focus(); render(); }
    }
  }

  // Esc closes the innermost thing first. False = nothing of ours to close (app.js stops the lesson).
  function escape() {
    if (el.hidden) return false;
    if (!log.hidden) { closeLog(); return true; }
    if (holding || document.activeElement === input) {
      input.blur();
      release();
      overlay.blurWindow?.();
      return true;
    }
    if (!runner.playing && phase !== 'preparing') { hide(); return true; }
    return false;
  }

  input.addEventListener('input', () => { grow(); if (input.value.trim() || file) hold(); else release(); render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); escape(); }
  });
  // The overlay rarely has keyboard focus (and never takes it on its own): a click asks for it.
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, .cd-log')) return;
    if (!document.hasFocus() || document.activeElement !== input) {
      overlay.focusWindow?.();
      setTimeout(() => input.focus(), 30);
    }
  });
  el.addEventListener('pointerenter', () => { hovered = true; });
  el.addEventListener('pointerleave', () => { hovered = false; });
  el.addEventListener('click', (e) => {
    const act = e.target.closest('button[data-act]')?.dataset.act;
    if (act === 'send') submit();
    else if (act === 'replace') submit({ replace: true });
    else if (act === 'history') toggleLog();
    else if (act === 'file') attach();
    else if (act === 'unfile') { file = null; if (!input.value.trim()) release(); }
    else if (act === 'prev') { usePrev = !usePrev; input.focus(); }
    else if (act === 'circle') { const q = input.value.trim(); input.value = ''; grow(); release(); circle(q); }
    else if (act === 'new') { hide(); newThread(); }
    else if (act === 'pause') { holding = false; stage.clock.paused = !stage.clock.paused; }
    else if (act === 'stop') { stop(); }
    else if (act === 'retry' && lastInput) askNew(lastInput);
    else if (act === 'close') hide();
    if (act) render();
  });

  return {
    // What was just sent (for the status line and Retry).
    sent(data) {
      question = data.question || (data.screen ? 'Explain the circled part' : data.file ? 'Explain the file' : 'Explain this');
      // Retry cannot take the screenshot again: it sends the kept crop instead.
      lastInput = data.screen ? { question, usePrevious: true } : data;
      recorded = false;
      fresh = true;
    },
    started() {
      if (!fresh) { question = ''; lastInput = null; recorded = true; }
      fresh = false;
      phase = 'preparing'; detour = null; holding = false; closeLog(); show();
    },
    // The brain keeps a circled picture only once its answer is under way: look again.
    line() { if (phase === 'preparing') { phase = 'live'; refreshThread(); } },
    ended() { if (phase === 'preparing') phase = 'live'; },
    failed() { phase = 'error'; show(); },
    recorded() { recorded = true; refreshThread(); if (!log.hidden) fillHistory(log, overlay); },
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
      overlay.focusWindow?.();
      setTimeout(() => input.focus(), 40);
    },
    holding: () => holding,
    detouring: () => !!detour,
    type(q) { input.value = q; input.dispatchEvent(new Event('input')); },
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
