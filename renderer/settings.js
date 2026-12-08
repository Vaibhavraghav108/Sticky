// Settings panel: a sheet of paper above the stickman's head (opened from the menu:
// "Settings…"). Same hand-drawn look as the ask box. Everything is saved by the main
// process in <userData>/settings.json; the right-click menu changes the same values.
//
// Linux note: the window is click-through outside its shape, and drawing outside the
// shape is clipped, so the panel's rectangle is added to the hit region (rects()).

const TIERS = [
  { id: 'fast', name: 'Low', model: 'Haiku' },
  { id: 'smart', name: 'Medium', model: 'Sonnet' },
  { id: 'best', name: 'High', model: 'Opus' },
];
const DEPTHS = [
  { id: 'simple', name: 'Brief', sub: 'the main ideas' },
  { id: 'deep', name: 'Detailed', sub: 'explore each part' },
];
// How a question is answered (also the Whiteboard banner in the ask box).
const ANSWERS = [
  { id: 'quick', name: 'On my screen', sub: 'no whiteboard' },
  { id: 'board', name: 'Whiteboard', sub: 'a full lesson' },
];
const SPEEDS = [
  { id: 0.6, name: 'Slow' },
  { id: 1, name: 'Normal' },
  { id: 1.3, name: 'Quick' },
];

const SIZES = [
  { id: 0.7, name: 'Small' },
  { id: 1, name: 'Normal' },
  { id: 1.35, name: 'Big' },
  { id: 1.7, name: 'Huge' },
];

const THEMES = [
  { id: 'auto', name: 'Auto' },
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
];

// Light/dark: Astryx tokens use light-dark(), which follows the page's color-scheme.
// Auto = follow the system; otherwise force it. Also called at start-up (app.js).
export function applyTheme(t) {
  document.documentElement.style.colorScheme = t === 'light' || t === 'dark' ? t : 'light dark';
}

const IDLES = [
  { id: 'lively', name: 'Lively' },
  { id: 'calm', name: 'Calm' },
  { id: 'still', name: 'Still' },
];

import { VOICES, VOICE_GROUPS } from './voice.js';

// "Just for fun" (all local, 0 tokens): ours colour and the extras' switches.
const COLOURS = ['#1f2328', '#2f6fdb', '#e0662a', '#1f9d55', '#b23ad6', '#c62f4a', '#0e8a8a', '#d6336c'];
const FUN_SWITCHES = [
  ['friends', 'A friend visits', 'when mine is left alone a while, a friend drops by to play (football, swords, archery…), then goes home'],
  ['climb', 'Climbs your windows', 'sits on top of your windows, rides along (macOS)', 'darwin'],
];

const TABS = [['ai', '✦', 'AI'], ['lessons', '✎', 'Lessons'], ['memory', '❖', 'Memory'], ['look', '☺', 'Stickman'], ['voice', '♪', 'Voice'], ['about', 'ⓘ', 'Usage']];
const perLesson = (v) => (v < 0.001 ? 'under $0.001' : v < 0.01 ? `~$${v.toFixed(3)}` : `~$${v.toFixed(2)}`);
// 3D models (already inside the totals above): how many, what they cost, their output tokens.
const models = (u) => {
  const line = (when, m) => `<br>3D models ${when}: <b>${m.n} · ${money(m.cost)} · ${m.output.toLocaleString()} output tokens</b>`;
  return u.total.models?.n ? `${line('today', u.today.models)}${line('all time', u.total.models)}` : '';
};
const money = (v) => (!v ? '$0' : v < 0.001 ? '<$0.001' : v < 1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`);

export function createSettings({ overlay, stage, me, voice = null, isBusy = () => false }) {
  const el = document.createElement('div');
  el.id = 'settings';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Settings');
  document.body.appendChild(el);

  let state = null; // { settings, usage, mod }
  let isOpen = false;
  let closing = null; // { rect } while the close animation plays
  let follow = 0;
  let cacheMsg = ''; // '', 'confirm', 'done', 'failed'
  let profileBusy = false;
  let funOpen = false;
  let tab = 'lessons';
  const busy = {}; // provider id → { kind: 'install'|'login', log: string, error?: string } while a button works
  const platform = overlay.platform || 'linux';
  el.addEventListener('toggle', (e) => { if (e.target.matches?.('details.fun')) funOpen = e.target.open; }, true);


  // Voice picker: one line showing the current voice; the 28 voices open on demand, one group at a time.
  let voiceOpen = false, voiceTab = null;
  function voicePicker(cur, opt) {
    const v = VOICES.find((x) => x.id === cur) || VOICES[0];
    const tab = voiceTab || (VOICE_GROUPS.find((g) => v.id.startsWith(g.prefix)) || VOICE_GROUPS[0]).prefix;
    const short = { 'af_': 'US women', 'am_': 'US men', 'bf_': 'UK women', 'bm_': 'UK men' };
    return `<div class="vpick"><div class="vsum"><span>Voice</span><b>${v.name}</b><small>${v.stars}</small></div>
      <div class="vtabs">${VOICE_GROUPS.map((g) => `<button data-vtab="${g.prefix}" class="${g.prefix === tab ? 'on' : ''}">${short[g.prefix] || g.name}</button>`).join('')}</div>
      <div class="opts small wrap voices">${VOICES.filter((x) => x.id.startsWith(tab)).map((x) => opt('voiceName', x, `<b>${x.name}</b><small>${x.stars}</small>`)).join('')}</div>
      <div class="note">Tap a name to hear it · ★★★ sounds the most natural</div></div>`;
  }
  el.addEventListener('toggle', (e) => { if (e.target.matches?.('details.vpick')) voiceOpen = e.target.open; }, true);

  // AI providers: which CLI thinks, whether it is installed / logged in, and the buttons that fix that.
  const provInfo = (id) => (state?.providers || []).find((p) => p.id === id);
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function providersPane(s, opt, card) {
    const list = state.providers || [];
    if (!list.length) return card('', '<div class="note">Could not check the AI tools.</div>', '', 'wide');
    const rows = list.map((p) => {
      const b = busy[p.id];
      const on = s.provider === p.id;
      let mark, what, action = '';
      if (!p.installed) {
        mark = 'no'; what = 'not installed';
        action = p.install?.missing ? `<small class="warn">${esc(p.install.missing)}</small>`
          : `<button class="link" data-act="install" data-id="${p.id}"${b ? ' disabled' : ''}>${b?.kind === 'install' ? 'Installing…' : 'Install'}</button><small class="cmd">runs: ${esc(p.install?.text)}</small>`;
      } else if (!p.loggedIn) {
        mark = 'no'; what = `installed${p.version ? ` · ${esc(p.version)}` : ''} · not logged in`;
        action = `<button class="link" data-act="login" data-id="${p.id}"${b ? ' disabled' : ''}>${b?.kind === 'login' ? 'Waiting for browser…' : 'Log in'}</button>`;
      } else { mark = 'ok'; what = `ready${p.version ? ` · ${esc(p.version)}` : ''}`; }
      const use = p.installed && p.loggedIn ? `<button class="opt${on ? ' on' : ''}" data-key="provider" data-val="${p.id}"><b>${on ? 'In use' : 'Use this'}</b></button>` : '';
      const note = p.id === 'codex' ? 'Streams lessons on supported Codex installations.' : '';
      return `<div class="vf ${mark}"><span class="sym">${mark === 'ok' ? '✓' : '○'}</span><span class="what">${esc(p.name)} <small>${esc(p.maker)} · ${what}</small>${note ? `<small>${note}</small>` : ''}${action}${b?.log ? `<small class="cmd">${esc(b.log)}</small>` : ''}${b?.error ? `<small class="warn">${esc(b.error)}</small>` : ''}</span>${use}</div>`;
    }).join('');
    return card('Thinks with', `<div class="vfiles">${rows}</div>`, 'Sticky uses the AI tool already on your computer, with your own login. Nothing is installed until you press Install.', 'wide');
  }
  overlay.onProviderProgress?.((p) => { if (busy[p.id]) { busy[p.id].log = p.line; if (isOpen && tab === 'ai') render(); } });

  function keys(mod) {
    const m = mod === 'mac' ? ['⌘', '⌥'] : ['Ctrl', 'Alt'];
    const k = (...p) => `<span>${p.map((x) => `<kbd>${x}</kbd>`).join(' ')}</span>`;
    return `
      ${k(...m, 'Space')}<span>ask a question</span>
      ${k(...m, 'E')}<span>explain the selected text</span>
      ${k(...m, 'Q')}<span>quit</span>
      ${k(...m, 'V')}<span>hold and talk (Settings → Voice → Talk to me)</span>
      <span><kbd>tap</kbd></span><span>ask · during a lesson: pause it and ask a follow-up</span>
      ${k('Esc')}<span>stop a lesson</span>`;
  }

  // Everything memory-related lives here: profile, conversations, saved explanations, lesson habits.
  function memoryPane(s, card) {
    const pe = state.profileEnabled; // true | false | null (store unavailable)
    const profile = card('Learning profile', `<div class="row${pe ? ' on' : ''}" data-profile-toggle role="switch" tabindex="0" aria-checked="${!!pe}"${pe === null || profileBusy ? ' aria-disabled="true"' : ''}>
        <div class="txt">Use my learning profile<small>${pe === false
          ? 'Automatic profile updates are paused. Sticky keeps your saved profile and leaves its details out of new requests.'
          : 'Sticky learns from your questions and can send your About you note, level, and relevant learning details to your AI provider.'}</small></div><div class="switch" aria-hidden="true"></div></div>
      <div class="foot"><button class="link" data-act="profile">Edit learning profile</button></div>`, pe === null ? 'The profile could not be read right now.' : '', 'wide');
    const conv = card('Desktop conversations', `<div class="note">Sticky saves your questions, answers, and source text on this device. A follow-up can send a conversation summary and relevant passages to your AI provider. This also works when your learning profile is off.</div>
      <div class="note">To reopen or delete a conversation, open the ask box and choose ▾. Deleting one also removes the saved explanations made only for it and its entries in the lesson journal. Your learning profile is not tied to one conversation and stays.</div>
      <div class="name">Conversations kept</div><div class="opts small">${[30, 100, 300].map((n) => `<button class="opt${(s.historyLimit || 30) === n ? ' on' : ''}" data-key="historyLimit" data-val="${n}"><b>${n}</b></button>`).join('')}</div>
      <div class="note">${state.historyStored == null ? 'History is unavailable.' : `${state.historyStored} of ${s.historyLimit || 30} saved.`} When it is full, saving a new conversation removes the oldest one.</div>
      <div class="note">Want one that is never saved? In the ask box choose “🕶 Temporary chat”: nothing is saved and your learning profile is not used until you switch it off.</div>
      <div class="note">Ask “what did we study last week?” and Sticky sends a short list of your other chats to your AI provider for that question only. Searching and renaming are in the ask box (▾).</div>
      <details><summary class="note">More limits</summary><div class="note">A new conversation starts after 30 minutes idle · about 1,250 tokens for the conversation note · up to about 1,100 for saved passages. A previous circle is sent again only when you choose Previous circle or retry a circle question.</div></details>`, '', 'wide');
    const status = { done: 'done ✓', failed: 'could not clear, try again' }[cacheMsg] || '';
    const cache = card('Saved explanations', cacheMsg === 'confirm'
      ? `<div class="note">Remove cached explanations, including the replays in My lessons? Your conversations and learning profile stay saved.</div>
         <div class="foot"><button class="link" data-act="clear-yes">Clear saved explanations</button> <button class="link" data-act="clear-no">Cancel</button></div>`
      : `<div class="note">Sticky saves explanations so you can replay them without another AI request. Animated whiteboard lessons that played well also answer the same question asked in other words.</div>
         <div class="foot"><button class="link" data-act="clear">Clear saved explanations</button><span class="done" role="status">${status}</span></div>`, '', 'wide');
    const habits = card('Lesson habits', '<div class="note">Sticky also remembers repeated questions, preferred pace and depth, and familiar animation moves. These can guide future desktop lessons even when your learning profile is off.</div>', '', 'wide');
    return profile + conv + cache + habits;
  }

  function render() {
    if (!state) return;
    const { settings: s, usage: u, mod } = state;
    const opt = (key, o, body) => `<button class="opt${s[key] === o.id ? ' on' : ''}" data-key="${key}" data-val="${o.id}">${body}</button>`;
    const card = (name, body, note = '', cls = '') => `<div class="card ${cls}">${name ? `<div class="name">${name}</div>` : ''}${body}${note ? `<div class="note">${note}</div>` : ''}</div>`;
    const sw = (k, name, sub, extra = '') => `<div class="card"><div class="row${s[k] ? ' on' : ''}" data-toggle="${k}" role="switch" tabindex="0" aria-checked="${!!s[k]}">
        <div class="txt">${name}${extra}<small>${sub}</small></div><div class="switch" aria-hidden="true"></div></div></div>`;
    const group = (key, list, fmt) => `<div class="opts">${list.map((o) => opt(key, o, fmt(o))).join('')}</div>`;
    const panes = {
      ai: providersPane(s, opt, card),
      lessons: `
        ${card('Model', group('tier', TIERS, (t) => `<b>${t.name}</b><small>${(provInfo(s.provider)?.tierLabels || {})[t.id] || t.model}</small>${s.provider === 'codex' ? '' : `<small class="cost">${perLesson(u.perLesson[t.id])} a lesson</small>`}`), s.provider === 'codex' ? 'Higher quality thinks longer, so the first step comes later.' : 'Used for everything, also Circle it. Low is fine for most things; High draws clearer lessons but costs ~40x more.', 'wide')}
        ${card('Answers', group('answer', ANSWERS, (d) => `<b>${d.name}</b><small>${d.sub}</small>`), 'The whiteboard comes only when you turn it on (here or in the ask box).', 'wide')}
        ${card('Lesson depth', group('depth', DEPTHS, (d) => `<b>${d.name}</b><small>${d.sub}</small>`), 'Your level is set in Memory → Learning profile.')}
        ${card('Speed', `<div class="opts small">${SPEEDS.map((v) => opt('speed', v, `<b>${v.name}</b>`)).join('')}</div>`)}
        ${sw('photos', 'Real pictures', 'whiteboard lessons may show a real photo or diagram from Wikimedia Commons; only the topic words are sent there')}`,
      memory: memoryPane(s, card),
      look: `
        ${card('Theme', `<div class="opts small">${THEMES.map((v) => opt('theme', v, `<b>${v.name}</b>`)).join('')}</div>`, 'Auto follows your computer.')}
        ${card('Size', `<div class="opts small">${SIZES.map((v) => opt('size', v, `<b>${v.name}</b>`)).join('')}</div>`, 'On the board during a lesson it is always the normal size.')}
        ${card("When I'm not busy", `<div class="opts small">${IDLES.map((v) => opt('idle', v, `<b>${v.name}</b>`)).join('')}</div>`, 'Lively: little acts and naps. Still: just breathes.')}
        ${card('My colour', `<div class="swatches">${COLOURS.map((c) => `<button class="sw${(s.color || '#1f2328').toLowerCase() === c ? ' on' : ''}" data-key="color" data-val="${c}" style="--c:${c}" aria-label="colour ${c}"></button>`).join('')}</div>`)}
        ${sw('pictures', 'Colour pictures', 'cartoon pictures instead of line drawings', ' <span style="color:var(--color-text-disabled)">(beta)</span>')}
        ${FUN_SWITCHES.filter(([, , , only]) => !only || only === platform).map(([k, name, sub]) => sw(k, name, sub)).join('')}`,
      voice: `
        ${card('', `<div class="row${s.voice ? ' on' : ''}" data-toggle="voice" role="switch" tabindex="0" aria-checked="${!!s.voice}">
          <div class="txt">Read aloud<small>${voiceNote(state.voiceStatus, s.voice)}</small></div><div class="switch" aria-hidden="true"></div></div>${voiceFilesBlock()}`, '', 'wide')}
        ${s.voice ? card('', voicePicker(s.voiceName, opt), '', 'wide') : ''}
        ${card('', `<div class="row${s.talk ? ' on' : ''}" data-toggle="talk" role="switch" tabindex="0" aria-checked="${!!s.talk}">
          <div class="txt">Talk to me<small>${talkNote(state.talkStatus, s.talk)}</small></div><div class="switch" aria-hidden="true"></div></div>${talkFilesBlock()}`, '', 'wide')}`,
      about: `
        ${card('Usage', `<div class="usage">Today: <b>${u.today.lessons} ${u.today.lessons === 1 ? 'lesson' : 'lessons'} · ${money(u.today.cost)}</b><br>All time: <b>${u.total.lessons} ${u.total.lessons === 1 ? 'lesson' : 'lessons'} · ${money(u.total.cost)}</b>${models(u)}</div>`, 'Prices are what Claude Code reports. Repeats are free: see Memory → Saved explanations.')}
        ${card('Shortcuts', `<div class="keys">${keys(mod)}</div>`, '', 'wide')}`,
    };
    el.innerHTML = `
      <button class="x" title="Close (Esc)">×</button>
      <h2>Settings</h2>
      <div class="shell">
        <nav class="tabs">${TABS.map(([id, icon, name]) => `<button data-tab="${id}" class="${id === tab ? 'on' : ''}"><i>${icon}</i>${name}</button>`).join('')}</nav>
        <div class="pane">${panes[tab]}</div>
      </div>`;
  }

  // What the voice is doing: the first time it downloads its model (326 MB, once).
  function voiceNote(st, on) {
    if (!on) return 'it reads its bubbles aloud · runs on your computer, free';
    if (st?.state === 'loading') return 'getting my voice ready…';
    if (st?.state === 'error') return "my voice didn't load, try turning it off and on";
    return 'it reads its bubbles aloud · runs on your computer, free';
  }
  // Hold-to-talk (setting `talk`): the key that works on this computer, and what isn't ready.
  function talkNote(st, on) {
    const key = st?.key?.key || (state.mod === 'mac' ? '⌘+⌥+V' : 'Ctrl+Alt+V');
    if (!on) return `hold ${key} and ask out loud · runs on your computer, free`;
    if (st?.key?.state === 'error') return `the talk key doesn't work: ${st.key.message}`;
    if (st?.hear?.state === 'error') return "my ears didn't load, try turning it off and on";
    if (st?.hear?.state === 'loading') return 'getting my ears ready…';
    if (st?.key?.how === 'toggle') return `press ${key}, ask, press it again · the microphone is on only then`;
    return `hold ${key}, ask, let go · the microphone is on only while you hold it`;
  }
  function talkFilesBlock() {
    const f = state.hearFiles;
    if (!f || !state.settings.talk) return '';
    const st = state.talkStatus?.hear || {};
    if (f.model.have || st.state === 'ready') return st.state === 'loading' ? '' : `<div class="vfiles"><div class="vf ok"><span class="sym">✓</span><span class="what">Ears ready <small>Whisper small · ${mb(f.model.bytes)}</small></span></div></div>`;
    let mark = 'no', sym = '○', what = 'not downloaded yet', bar = '';
    if (st.state === 'loading') {
      mark = 'dl'; sym = '↓';
      const total = st.total || f.model.bytes, done = st.loaded || (total * (st.progress || 0)) / 100;
      what = st.progress ? `downloading… ${mb(done)} of ${mb(total)} (${st.progress}%)` : 'starting the download…';
      bar = `<div class="vbar"><i style="width:${Math.max(0, Math.min(100, st.progress || 0))}%"></i></div>`;
    } else if (st.state === 'error') { mark = 'err'; sym = '✗'; what = 'download failed · turn Talk off and on to try again'; }
    return `<div class="vfiles tfiles"><div class="name">Downloads</div><div class="vf ${mark}"><span class="sym">${sym}</span><span class="what">Speech recognition <small>Whisper small · ${mb(f.model.bytes)} · ${what}</small></span></div>${bar}</div>`;
  }
  // What is downloaded and what isn't: the model (downloaded once) and the voices (come with
  // the app). While the model downloads: a bar with how many MB are done.
  const mb = (b) => `${Math.round(b / 1e6)} MB`;
  function voiceFilesBlock() {
    const f = state.voiceFiles;
    if (!f) return '';
    const st = state.voiceStatus || {};
    const have = f.model.have || st.state === 'ready';
    let mark = 'no', sym = '○', what = 'not downloaded yet · downloads once when you turn Voice on', bar = '';
    if (have) { mark = 'ok'; sym = '✓'; what = st.state === 'loading' ? 'downloaded · loading…' : 'downloaded'; }
    else if (st.state === 'loading') {
      mark = 'dl'; sym = '↓';
      const total = st.total || f.model.bytes, done = st.loaded || (total * (st.progress || 0)) / 100;
      what = st.progress ? `downloading… ${mb(done)} of ${mb(total)} (${st.progress}%)` : 'starting the download…';
      bar = `<div class="vbar"><i style="width:${Math.max(0, Math.min(100, st.progress || 0))}%"></i></div>`;
    } else if (st.state === 'error') { mark = 'err'; sym = '✗'; what = "download failed · turn Voice off and on to try again"; }
    if (mark === 'ok' && f.voices.have && st.state !== 'loading') return `<div class="vfiles"><div class="vf ok"><span class="sym">✓</span><span class="what">Voice ready <small>model + ${f.voices.count || 28} voices · ${mb(f.model.bytes + f.voices.bytes)}</small></span></div></div>`;
    return `<div class="vfiles">
      <div class="name">Downloads</div>
      <div class="vf ${mark}"><span class="sym">${sym}</span><span class="what">Voice model <small>Kokoro 82M · ${mb(f.model.bytes)} · ${what}</small></span></div>${bar}
      <div class="vf ${f.voices.have ? 'ok' : 'no'}"><span class="sym">${f.voices.have ? '✓' : '○'}</span><span class="what">${f.voices.count || 28} voices <small>${f.voices.have ? `${mb(f.voices.bytes)} · came with the app` : 'missing: reinstall the app'}</small></span></div>
    </div>`;
  }
  overlay.onVoiceStatus?.((st) => {
    if (!state) return;
    if (st.state === 'ready' && state.voiceFiles) state.voiceFiles.model.have = true;
    state.voiceStatus = st;
    if (!isOpen) return;
    // Download progress comes every 1%: swap just the Downloads block, not the whole panel.
    const box = el.querySelector('.vfiles:not(.tfiles)');
    if (st.state === 'loading' && st.progress && box) box.outerHTML = voiceFilesBlock();
    else render();
  });

  overlay.onTalkStatus?.((st) => {
    if (!state) return;
    if (st?.hear?.state === 'ready' && state.hearFiles) state.hearFiles.model.have = true;
    state.talkStatus = st;
    if (!isOpen) return;
    const box = el.querySelector('.tfiles');
    if (st?.hear?.state === 'loading' && st.hear.progress && box) box.outerHTML = talkFilesBlock();
    else render();
  });

  async function refresh() {
    try { state = await overlay.getSettings?.(); } catch { state = null; }
    if (!state) state = { settings: { tier: 'fast', depth: 'simple', answer: 'quick', speed: 1, pictures: false, photos: true, idle: 'lively' }, usage: { today: { lessons: 0, cost: 0 }, total: { lessons: 0, cost: 0 }, perLesson: { fast: 0.001, smart: 0.02, best: 0.04 } }, mod: 'ctrl' };
    render();
  }

  el.addEventListener('keydown', (e) => {
    if (e.target.matches('[data-toggle], [data-profile-toggle]') && [' ', 'Enter'].includes(e.key)) { e.preventDefault(); e.target.click(); }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button, [data-toggle], [data-profile-toggle]');
    if (!b || !state) return;
    if (b.dataset.tab) { tab = b.dataset.tab; render(); return; }
    if (b.dataset.vtab) { voiceTab = b.dataset.vtab; render(); return; }
    if (b.classList.contains('x')) return close();
    if ((b.dataset.act === 'install' || b.dataset.act === 'login') && !busy[b.dataset.id]) {
      const id = b.dataset.id, kind = b.dataset.act;
      busy[id] = { kind, log: '' };
      render();
      const r = await (kind === 'install' ? overlay.providerInstall(id) : overlay.providerLogin(id));
      delete busy[id];
      if (r?.status && state) state.providers = state.providers.map((p) => (p.id === id ? r.status : p));
      if (r && !r.ok && r.error) busy[id] = { kind, error: r.error };
      // Just became ready and nothing else is: use it.
      if (r?.status?.installed && r.status.loggedIn && !provInfo(state.settings.provider)?.loggedIn) { state.settings.provider = id; await overlay.setSetting?.('provider', id); }
      render();
      return;
    }
    if (b.dataset.act === 'profile') { close(); overlay.openProfile?.(); return; }
    if (b.hasAttribute('data-profile-toggle')) {
      if (state.profileEnabled == null || profileBusy) return;
      profileBusy = true;
      const want = !state.profileEnabled;
      state.profileEnabled = want; render();
      let got = null;
      try { got = await overlay.setProfileEnabled?.(want); } catch { /* keep null */ }
      profileBusy = false;
      if (typeof got === 'boolean') state.profileEnabled = got; else state.profileEnabled = !want; // failed: undo
      render();
      return;
    }
    if (b.dataset.act === 'clear') { cacheMsg = 'confirm'; render(); return; }
    if (b.dataset.act === 'clear-no') { cacheMsg = ''; render(); return; }
    if (b.dataset.act === 'clear-yes') {
      let ok = false;
      try { ok = !!(await overlay.clearCache?.()); } catch { ok = false; }
      cacheMsg = ok ? 'done' : 'failed';
      render();
      return;
    }
    let key = b.dataset.key, val = b.dataset.val;
    if (b.dataset.toggle) { key = b.dataset.toggle; val = !state.settings[key]; if (key === 'friends') val = val ? 1 : 0; }
    else if (key === 'speed' || key === 'size' || key === 'historyLimit') val = Number(val);
    if (key === 'voiceName') voice?.preview(val); // hear it, also when it was already picked
    if (!key) return;
    state.settings[key] = val; // show it at once; the main process confirms
    if (key === 'theme') applyTheme(val);
    render();
    me.squish?.(0.25); // a little nod
    await overlay.setSetting?.(key, val);
  });
  // The menu (or the other panel) changed something while we're open.
  overlay.onSettings?.((s) => { if (state) { state.settings = s; applyTheme(s.theme); if (isOpen) render(); } });

  function place() {
    const [hx, hy] = me.headPoint();
    const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
    const feetY = me.y * stage.s + stage.oy;
    // Taller than the screen ("Just for fun" open): it scrolls (only then: scrolling hides the tail).
    el.classList.toggle('tall', el.scrollHeight > window.innerHeight - 40);
    const w = el.offsetWidth || 404, h = el.offsetHeight || 440;
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, sx - w + 80));
    const below = sy - h - 34 < 12;
    const top = below ? Math.max(12, Math.min(window.innerHeight - h - 12, feetY + 24)) : sy - h - 34;
    el.classList.toggle('below', below);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.setProperty('--tail', `${Math.max(16, Math.min(w - 34, sx - left - 9))}px`);
  }

  window.addEventListener('resize', () => { if (isOpen) place(); });

  async function open() {
    if (isOpen) return;
    isOpen = true;
    openedAt = performance.now();
    closing = null;
    cacheMsg = '';
    await refresh();
    if (!isOpen) return;
    el.classList.remove('closing');
    el.classList.add('open');
    place();
    cancelAnimationFrame(follow);
    const tick = () => { if (!isOpen) return; place(); follow = requestAnimationFrame(tick); };
    follow = requestAnimationFrame(tick);
    if (!isBusy()) { me.setPose('explain'); me.setMood?.('happy', 1.5); }
    overlay.focusWindow?.();
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    cancelAnimationFrame(follow);
    const r = el.getBoundingClientRect();
    const [hx, hy] = me.headPoint();
    const sx = hx * stage.s + stage.ox, sy = hy * stage.s + stage.oy;
    el.style.setProperty('--dx', `${sx - (r.left + r.width / 2)}px`);
    el.style.setProperty('--dy', `${sy - (r.top + r.height / 2)}px`);
    // Keep the shrinking path inside the drawn/click region until it's gone (Linux).
    closing = { rect: { x: Math.min(r.left, sx) - 8, y: Math.min(r.top, sy) - 8,
      width: Math.max(r.right, sx) - Math.min(r.left, sx) + 16, height: Math.max(r.bottom, sy) - Math.min(r.top, sy) + 24 } };
    const mine = closing;
    el.classList.add('closing');
    el.classList.remove('open');
    setTimeout(() => {
      if (closing !== mine) return;
      closing = null;
      el.classList.remove('closing');
      if (!isBusy() && me.pose === 'explain') me.setPose('stand');
    }, 230);
    overlay.blurWindow?.();
  }

  document.addEventListener('keydown', (e) => { if (isOpen && e.key === 'Escape') { e.preventDefault(); close(); } });
  // Clicking another app closes it (Linux: clicks outside the shape go there and we blur).
  // A blur right after opening is the hand-over from the ask box (or the tray menu) settling,
  // not the user leaving: ignoring it keeps the panel from closing before it appears.
  let openedAt = 0;
  window.addEventListener('blur', () => { if (isOpen && performance.now() - openedAt > 600) close(); });

  return {
    open,
    close,
    toggle: () => (isOpen ? close() : open()),
    isOpen: () => isOpen,
    // Screen rectangles to add to the click/draw region.
    rects() {
      if (closing) return [closing.rect];
      if (!isOpen) return [];
      const r = el.getBoundingClientRect();
      return [{ x: r.left - 8, y: r.top - 8, width: r.width + 16, height: r.height + 24 }];
    },
    contains(x, y) {
      if (!isOpen) return false;
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
  };
}
