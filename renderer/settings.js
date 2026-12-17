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
// How a question is answered (docs/working/answer-card.md). The values stay 'quick' and 'board'
// (brain and main.js use them): 'quick' draws only when the question asks for it ("how does…",
// "compare…", "show me"), 'board' draws every answer.
const ANSWERS = [
  { id: 'quick', name: 'Draw when I ask', sub: 'written answers; Show me or "draw it" draws one' },
  { id: 'board', name: 'Always draw', sub: 'every answer gets a drawing' },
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

// Light/dark: The theme variables (theme.css) use light-dark(), which follows the page's color-scheme.
// Auto = follow the system; otherwise force it. Also called at start-up (app.js).
export function applyTheme(t) {
  document.documentElement.style.colorScheme = t === 'light' || t === 'dark' ? t : 'light dark';
}

const IDLES = [
  { id: 'lively', name: 'Lively' },
  { id: 'calm', name: 'Calm' },
  { id: 'still', name: 'Still' },
];

// "Just for fun" (all local, 0 tokens): ours colour.
const COLOURS = ['#1f2328', '#2f6fdb', '#e0662a', '#1f9d55', '#b23ad6', '#c62f4a', '#0e8a8a', '#d6336c'];

// The answer card's text size (setting `cardFont`; was A−/A+ in the card's header, UI review R-7).
const FONTS = [
  { id: 13, name: 'Small' },
  { id: 15, name: 'Normal' },
  { id: 17, name: 'Big' },
  { id: 19, name: 'Huge' },
];

// Four tabs (UI review R-11, 2026-12-11; were six: Talk held one switch, Shortcuts sat under Usage).
// The old ids stay ('lessons' is Answers, 'look' is Stickman); talk and about lead to their new homes.
const TABS = [['ai', '✦', 'AI and cost'], ['lessons', '✎', 'Answers'], ['look', '☺', 'Stickman'], ['memory', '❖', 'Memory and history']];
const TAB_ALIAS = { talk: 'look', about: 'ai' };
const perLesson = (v) => (v < 0.001 ? 'under $0.001' : v < 0.01 ? `~$${v.toFixed(3)}` : `~$${v.toFixed(2)}`);
// 3D models (already inside the totals above): how many, what they cost, their output tokens.
const models = (u) => {
  const line = (when, m) => `<br>3D models ${when}: <b>${m.n} · ${money(m.cost)} · ${m.output.toLocaleString()} output tokens</b>`;
  return u.total.models?.n ? `${line('today', u.today.models)}${line('all time', u.total.models)}` : '';
};
const money = (v) => (!v ? '$0' : v < 0.001 ? '<$0.001' : v < 1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`);

export function createSettings({ overlay, stage, me, isBusy = () => false }) {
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
  let funOpen = false;
  let tab = 'lessons';
  const busy = {}; // provider id → { kind: 'install'|'login', log: string, error?: string } while a button works
  el.addEventListener('toggle', (e) => { if (e.target.matches?.('details.fun')) funOpen = e.target.open; }, true);

  // AI providers: which CLI thinks, whether it is installed / logged in, and the buttons that fix that.
  const provInfo = (id) => (state?.providers || []).find((p) => p.id === id);
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function providersPane(s, opt, card) {
    const list = state.providers || [];
    if (!list.length) return card('', '<div class="note">Could not check the AI tools.</div>', '', 'wide');
    const rowOf = (p) => {
      const b = busy[p.id];
      const on = s.provider === p.id;
      let mark, what, action = '';
      if (p.apiKey) return apiKeyRow(p, b, on);
      if (!p.installed) {
        mark = 'no'; what = 'not installed';
        action = p.install?.missing ? `<small class="warn">${esc(p.install.missing)}</small>`
          : `<button class="link" data-act="install" data-id="${p.id}"${b ? ' disabled' : ''}>${b?.kind === 'install' ? 'Installing…' : 'Install'}</button><small class="cmd">runs: ${esc(p.install?.text)}</small>`;
      } else if (!p.loggedIn) {
        mark = 'no'; what = `installed${p.version ? ` · ${esc(p.version)}` : ''} · not logged in`;
        action = `<button class="link" data-act="login" data-id="${p.id}"${b ? ' disabled' : ''}>${b?.kind === 'login' ? 'Waiting for browser…' : 'Log in'}</button>`;
      } else { mark = 'ok'; what = `ready${p.version ? ` · ${esc(p.version)}` : ''}`; }
      const use = p.installed && p.loggedIn ? `<button class="opt${on ? ' on' : ''}" data-key="provider" data-val="${p.id}"><b>${on ? 'In use' : 'Use this'}</b></button>` : '';
      const note = p.id === 'codex' ? 'Streams lessons on supported Codex installations.' : !p.installed || !p.loggedIn ? 'Recommended.' : '';
      return `<div class="vf ${mark}"><span class="sym">${mark === 'ok' ? '✓' : '○'}</span><span class="what">${esc(p.name)} <small>${esc(p.maker)} · ${what}</small>${note ? `<small>${note}</small>` : ''}${action}${b?.log ? `<small class="cmd">${esc(b.log)}</small>` : ''}${b?.error ? `<small class="warn">${esc(b.error)}</small>` : ''}</span>${use}</div>`;
    };
    // Two groups (owner 2026-12-15, "good settings ui"): the AI apps on this computer (a Claude or
    // ChatGPT plan) and the user's own API keys (no install, pay per answer). What is in use now
    // is said first, in the hand font, so nobody has to read five rows to find it.
    const cli = list.filter((p) => !p.apiKey).map(rowOf).join('');
    const keys = list.filter((p) => p.apiKey).map(rowOf).join('');
    const none = !list.some((p) => p.installed && p.loggedIn);
    const cur = provInfo(s.provider);
    const label = (TIERS.find((t) => t.id === s.tier) || {}).name || '';
    const now = none || !cur?.loggedIn
      ? '<div class="setup"><b>Let’s get Sticky thinking.</b> Pick one: <b>Install</b> Claude Code (best if you have a Claude plan) and <b>Log in</b> in the browser window that opens, or <b>Add key</b> from Anthropic, OpenAI (ChatGPT) or Google (Gemini) below (or set up your own OpenAI-compatible endpoint, such as OmniRoute): no install, pay only for what you use. It takes about a minute.</div>'
      : `<div class="now"><span class="now-lbl">I’m thinking with</span><span class="now-name">${esc(cur.name)}</span><span class="now-model">${esc(label)}${cur.tierLabels?.[s.tier] ? ` · ${esc(cur.tierLabels[s.tier])}` : ''}</span></div>`;
    return card('Thinks with', `${now}
      <div class="grp"><div class="grp-h">On this computer <small>uses your Claude or ChatGPT plan</small></div><div class="vfiles">${cli}</div></div>
      <div class="grp"><div class="grp-h">Your own API key <small>no install · pay per answer · saved encrypted on this computer</small></div><div class="vfiles">${keys}</div></div>`,
    'Nothing is installed until you press Install. A key is checked before it is saved and is never shown again.', 'wide');
  }
  // API keys for Anthropic, OpenAI and Gemini (D-044): no CLI. A key is checked by the app, saved
  // encrypted, and never shown again; only "key saved" and Remove come back.
  const keyDraft = {}; // provider id → what is typed in its box
  const keyErr = {}; // provider id → the last error
  const keyOpen = {}; // provider id → its paste box is open (closed rows keep the list short)
  // GPT and Gemini follow prompts written and tuned on Claude: marked beta until they are checked.
  const BETA = new Set(['openai', 'gemini', 'custom']);
  // The custom endpoint (brain/custom-api.js): pick a service, paste its key; the model is optional
  // (the service's own auto model, or one picked from the list the endpoint sent back).
  const SERVICES = [['omniroute', 'OmniRoute'], ['openrouter', 'OpenRouter'], ['opencode', 'OpenCode Zen'], ['other', 'Other (type the URL)']];
  const keyModels = {}; // provider id → models the endpoint offered on the last Save
  function customFields(p, field, saveBtn) {
    const svc = keyDraft[`${p.id}:service`] || 'omniroute';
    const pick = `<select class="apikey" data-id="${p.id}" data-field="service" aria-label="Service">${SERVICES.map(([v, n]) => `<option value="${v}"${v === svc ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
    const models = keyModels[p.id] || [];
    const list = models.length ? `<datalist id="models-${p.id}">${models.map((m) => `<option value="${esc(m)}">`).join('')}</datalist>` : '';
    const model = field('model', 'text', svc === 'omniroute' ? 'model: empty = auto, or your combo’s name' : svc === 'openrouter' ? 'model: empty = openrouter/auto' : 'model (Save shows the list)', 'Model').replace('<input ', `<input list="models-${p.id}" `);
    return `<span class="keyrow">${pick}</span>${svc === 'other' ? `<span class="keyrow">${field('url', 'text', 'base URL, e.g. https://example.com/v1', 'Base URL')}</span>` : ''}<span class="keyrow">${model}${list}</span><span class="keyrow">${field('key', 'password', svc === 'omniroute' ? 'API key (empty if your OmniRoute needs none)' : 'API key', 'API key')}${saveBtn}</span><small>Paste the key; the model is optional. An OmniRoute combo: type the combo’s name as the model and OmniRoute handles the fallback. Your questions and selected regions go to this service.</small>`;
  }
  function apiKeyRow(p, b, on) {
    const ready = p.loggedIn;
    // The custom endpoint (brain/custom-api.js) shows its model and base URL, never its key.
    const what = ready ? (p.endpoint ? `${p.endpoint.service} · ${p.endpoint.model}` : 'key saved') : p.custom ? 'not set up' : 'no key yet';
    const open = !ready && (keyOpen[p.id] || keyErr[p.id] || keyDraft[p.id] || keyDraft[`${p.id}:service`]);
    const saveBtn = `<button class="link" data-act="apikey-save" data-id="${p.id}"${b ? ' disabled' : ''}>${b?.kind === 'save' ? 'Checking…' : 'Save'}</button>`;
    const field = (name, type, ph, label) => `<input class="apikey" data-id="${p.id}" data-field="${name}" type="${type}" autocomplete="off" spellcheck="false" placeholder="${esc(ph)}" value="${esc(keyDraft[`${p.id}:${name}`] || '')}" aria-label="${esc(label)}">`;
    const action = ready
      ? `<button class="link" data-act="apikey-remove" data-id="${p.id}"${b ? ' disabled' : ''}>${p.custom ? 'Remove endpoint' : 'Remove key'}</button>`
      : !open ? `<button class="link" data-act="apikey-open" data-id="${p.id}">${p.custom ? 'Set up' : 'Add key'}</button>`
      : p.custom ? customFields(p, field, saveBtn)
      : `<span class="keyrow"><input class="apikey" data-id="${p.id}" type="password" autocomplete="off" spellcheck="false" placeholder="${esc(p.placeholder || '')}" value="${esc(keyDraft[p.id] || '')}" aria-label="${esc(p.name)}"><button class="link" data-act="apikey-save" data-id="${p.id}"${b ? ' disabled' : ''}>${b?.kind === 'save' ? 'Checking…' : 'Save'}</button></span><small>Get a key at ${esc(p.where || '')}. You pay per answer (${esc(p.cheap || '')}).</small>`;
    const use = ready ? `<button class="opt${on ? ' on' : ''}" data-key="provider" data-val="${p.id}"><b>${on ? 'In use' : 'Use this'}</b></button>` : '';
    const beta = BETA.has(p.id) ? ' <span class="beta" title="Sticky was tuned on Claude: answers from this AI may be less polished">beta</span>' : '';
    return `<div class="vf ${ready ? 'ok' : 'no'}"><span class="sym">${ready ? '✓' : '○'}</span><span class="what"><span>${esc(p.name)}${beta}</span><small>${esc(p.maker)} · ${what}</small>${action}${keyErr[p.id] ? `<small class="warn">${esc(keyErr[p.id])}</small>` : ''}</span>${use}</div>`;
  }
  // A service change redraws the row (the URL box shows only for Other).
  el.addEventListener('change', (e) => { if (e.target.matches?.('select.apikey')) { keyDraft[`${e.target.dataset.id}:service`] = e.target.value; keyModels[e.target.dataset.id] = []; render(); } });
  el.addEventListener('input', (e) => { if (e.target.matches?.('input.apikey')) keyDraft[e.target.dataset.field ? `${e.target.dataset.id}:${e.target.dataset.field}` : e.target.dataset.id] = e.target.value; });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('input.apikey')) { e.preventDefault(); el.querySelector(`[data-act="apikey-save"][data-id="${e.target.dataset.id}"]`)?.click(); } });
  // Updates (D-042): this version, what the updater is doing, and its one next step. The switch
  // stops all checking. In `npm start` the updater is off and the card says so.
  function updatesPane(s, card) {
    const u = state.update;
    if (!u) return '';
    const v = (x) => esc(x || '');
    const line = {
      off: s.autoUpdate === false ? 'Not checking for updates.' : 'Updates come with installed versions of Sticky.',
      idle: 'Will check for updates shortly.', checking: 'Checking for updates…', none: 'You have the newest version.',
      downloading: `Downloading version ${v(u.version)}… ${u.percent || 0}%`,
      ready: `Version ${v(u.version)} is ready. It installs when you quit Sticky.`,
      available: `Version ${v(u.version)} is out.`,
      error: 'Could not check for updates just now. Sticky will try again later.',
    }[u.mode === 'off' ? 'off' : u.status] || ''; // off (npm start, or the switch off) keeps status idle
    const act = u.status === 'ready' ? '<button class="link" data-act="update-restart">Restart now to update</button>'
      : u.status === 'available' ? '<button class="link" data-act="update-open">Download it</button>'
      : u.mode !== 'off' && ['none', 'error', 'idle'].includes(u.status) ? '<button class="link" data-act="update-check">Check now</button>' : '';
    const swRow = `<div class="row${s.autoUpdate !== false ? ' on' : ''}" data-toggle="autoUpdate" role="switch" tabindex="0" aria-checked="${s.autoUpdate !== false}"><div class="txt">Check for updates<small>looks at Sticky's GitHub releases now and then; sends nothing about you</small></div><div class="switch" aria-hidden="true"></div></div>`;
    return card('Updates', `<div class="upd">Sticky ${v(u.current)} · ${line} ${act}</div>${swRow}`, '', 'wide');
  }
  overlay.onUpdateState?.((u) => { if (state) { state.update = u; if (isOpen && tab === 'ai') render(); } });
  overlay.onProviderProgress?.((p) => { if (busy[p.id]) { busy[p.id].log = p.line; if (isOpen && tab === 'ai') render(); } });
  const showTab = (t) => { tab = TAB_ALIAS[t] || t; render(); };

  function keys(mod) {
    const m = mod === 'mac' ? ['⌘', '⌥'] : ['Ctrl', 'Alt'];
    const k = (...p) => `<span>${p.map((x) => `<kbd>${x}</kbd>`).join(' ')}</span>`;
    return `
      <span><kbd>tap</kbd></span><span>tap me to ask · during a lesson: pause it and ask</span>
      ${k(...m, 'Space')}<span>ask a question</span>
      ${k(...m, 'C')}<span>circle part of the screen and ask about it</span>
      ${k(...m, 'E')}<span>explain the selected text</span>
      ${k(...m, 'V')}<span>hold and talk · hold and glide over something to ask about it (needs Talk to me)</span>
      ${k('Esc')}<span>stop the answer or drawing · press again to close the card</span>
      ${k('Alt', '←', '→')}<span>earlier and later answers (also ‹ › in the card)</span>
      ${k(...m, 'Q')}<span>quit</span>`;
  }

  // Everything memory-related lives here: conversations, saved explanations.
  function memoryPane(s, card) {
    const conv = card('Desktop conversations', `<div class="note">Sticky saves your questions, answers, and source text on this device. A follow-up can send a conversation summary and relevant passages to your AI provider.</div>
      <div class="note">To reopen, search, rename or delete a conversation, tap me and press History (⟲) at the top of the card. Deleting one also removes the saved explanations made only for it.</div>
      <div class="name">Conversations kept</div><div class="opts small">${[30, 100, 300].map((n) => `<button class="opt${(s.historyLimit || 30) === n ? ' on' : ''}" data-key="historyLimit" data-val="${n}"><b>${n}</b></button>`).join('')}</div>
      <div class="note">${state.historyStored == null ? 'History is unavailable.' : `${state.historyStored} of ${s.historyLimit || 30} saved.`} When it is full, saving a new conversation removes the oldest one.</div>
      <div class="note">Want one that is never saved? In History press Temporary: nothing is saved until you switch it off.</div>
      <div class="note">Ask “what did we study last week?” and Sticky sends a short list of your other chats to your AI provider for that question only.</div>
      <details><summary class="note">More limits</summary><div class="note">A new conversation starts after 30 minutes idle · about 1,250 tokens for the conversation note · up to about 1,100 for saved passages. A previous circle is sent again only when you choose Previous circle or retry a circle question.</div></details>`, '', 'wide');
    const status = { done: 'done ✓', failed: 'could not clear, try again' }[cacheMsg] || '';
    const cache = card('Saved explanations', cacheMsg === 'confirm'
      ? `<div class="note">Remove cached explanations, including the replays in My lessons? Your conversations stay saved.</div>
         <div class="foot"><button class="link" data-act="clear-yes">Clear saved explanations</button> <button class="link" data-act="clear-no">Cancel</button></div>`
      : `<div class="note">Sticky saves explanations so you can replay them without another AI request. Drawings that played well also answer the same question asked in other words.</div>
         <div class="foot"><button class="link" data-act="clear">Clear saved explanations</button><span class="done" role="status">${status}</span></div>`, '', 'wide');
    return conv + cache;
  }

  function render() {
    if (!state) return;
    const { settings: s, usage: u, mod } = state;
    const opt = (key, o, body) => `<button class="opt${s[key] === o.id ? ' on' : ''}" data-key="${key}" data-val="${o.id}">${body}</button>`;
    const card = (name, body, note = '', cls = '') => `<div class="card ${cls}">${name ? `<div class="name">${name}</div>` : ''}${body}${note ? `<div class="note">${note}</div>` : ''}</div>`;
    const sw = (k, name, sub, extra = '') => `<div class="card"><div class="row${s[k] ? ' on' : ''}" data-toggle="${k}" role="switch" tabindex="0" aria-checked="${!!s[k]}">
        <div class="txt">${name}${extra}<small>${sub}</small></div><div class="switch" aria-hidden="true"></div></div></div>`;
    const group = (key, list, fmt) => `<div class="opts">${list.map((o) => opt(key, o, fmt(o))).join('')}</div>`;
    // The model note says what a drawing really runs on (R-12): every drawing uses at least Medium
    // (brain/index.js kitTier), so Low's price is for written answers only.
    const modelNote = s.provider === 'codex' ? 'Higher quality thinks longer, so the first step comes later.'
      : `Used for everything, also Circle it. Low is fine for written answers. Drawings always use Medium or better (${perLesson(u.perLesson.smart)} each).`;
    const panes = {
      ai: `
        ${providersPane(s, opt, card)}
        ${updatesPane(s, card)}
        ${card('Model', group('tier', TIERS, (t) => `<b>${t.name}</b><small>${(provInfo(s.provider)?.tierLabels || {})[t.id] || t.model}</small>${!['claude', 'api'].includes(s.provider) ? '' : `<small class="cost">${perLesson(u.perLesson[t.id])} ${t.id === 'fast' ? 'a written answer' : 'an answer'}</small>`}`), modelNote, 'wide')}
        ${card('Usage', `<div class="usage">Today: <b>${u.today.lessons} ${u.today.lessons === 1 ? 'answer' : 'answers'} · ${money(u.today.cost)}</b><br>All time: <b>${u.total.lessons} ${u.total.lessons === 1 ? 'answer' : 'answers'} · ${money(u.total.cost)}</b>${models(u)}</div>`, 'Prices are what Claude Code reports, or for an API key its usage at list prices. Repeats are free: see Memory and history → Saved explanations.', 'wide')}`,
      lessons: `
        ${card('Answers', group('answer', ANSWERS, (d) => `<b>${d.name}</b><small>${d.sub}</small>`), 'Show me on any answer draws it, whichever you pick.', 'wide')}
        ${card('Depth', group('depth', DEPTHS, (d) => `<b>${d.name}</b><small>${d.sub}</small>`), 'For one answer, just say it: “like I’m 5”, “in detail”.')}
        ${card('Drawing speed', `<div class="opts small">${SPEEDS.map((v) => opt('speed', v, `<b>${v.name}</b>`)).join('')}</div>`)}
        ${sw('waitSteps', 'Wait for me', 'a drawing stops after each step until you press Next')}
        ${card('Text size', `<div class="opts small">${FONTS.map((v) => opt('cardFont', v, `<b>${v.name}</b>`)).join('')}</div>`, 'The answer card’s text.')}
        ${sw('photos', 'Real pictures', 'answers and drawings may show a real photo or diagram from free libraries (Wikimedia Commons, Wikipedia, Openverse, NASA); only the search words are sent there')}
        ${sw('pictures', 'Colour pictures', 'cartoon pictures instead of line drawings', ' <span style="color:var(--color-text-disabled)">(beta)</span>')}`,
      memory: memoryPane(s, card),
      look: `
        ${card('Theme', `<div class="opts small">${THEMES.map((v) => opt('theme', v, `<b>${v.name}</b>`)).join('')}</div>`, 'Auto follows your computer.')}
        ${card('Size', `<div class="opts small">${SIZES.map((v) => opt('size', v, `<b>${v.name}</b>`)).join('')}</div>`, 'While I draw I am always the normal size.')}
        ${card("When I'm not busy", `<div class="opts small">${IDLES.map((v) => opt('idle', v, `<b>${v.name}</b>`)).join('')}</div>`, 'Lively: little acts and naps. Still: just breathes.')}
        ${card('My colour', `<div class="swatches">${COLOURS.map((c) => `<button class="sw${(s.color || '#1f2328').toLowerCase() === c ? ' on' : ''}" data-key="color" data-val="${c}" style="--c:${c}" aria-label="colour ${c}"></button>`).join('')}</div>`)}
        ${card('', `<div class="row${s.talk ? ' on' : ''}" data-toggle="talk" role="switch" tabindex="0" aria-checked="${!!s.talk}">
          <div class="txt">Talk to me<small>${talkNote(state.talkStatus, s.talk)}</small></div><div class="switch" aria-hidden="true"></div></div>${talkFilesBlock()}`, '', 'wide')}
        ${state.autostart?.supported ? sw('startAtLogin', 'Start with my computer', state.autostart.note || 'I come out when you log in, ready to help') : sw('startAtLogin', 'Start with my computer', 'only in the installed Sticky, not npm start').replace('class="row', 'aria-disabled="true" class="row off-na')}
        ${sw('watchShots', 'Show my new screenshots', 'a screenshot you take pops up beside me so you can ask about it; it goes to the AI only when you ask')}
        ${card('Keys', `<div class="keys">${keys(mod)}</div>`, '', 'wide')}`,
    };
    el.innerHTML = `
      <button class="x" title="Close (Esc)">×</button>
      <h2>Settings</h2>
      <div class="shell">
        <nav class="tabs">${TABS.map(([id, icon, name]) => `<button data-tab="${id}" class="${id === tab ? 'on' : ''}"><i>${icon}</i>${name}</button>`).join('')}</nav>
        <div class="pane">${panes[tab]}</div>
      </div>`;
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
  const mb = (b) => `${Math.round(b / 1e6)} MB`;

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
    if (e.target.matches('[data-toggle]') && [' ', 'Enter'].includes(e.key)) { e.preventDefault(); e.target.click(); }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button, [data-toggle]');
    if (!b || !state) return;
    if (b.dataset.tab) { tab = TAB_ALIAS[b.dataset.tab] || b.dataset.tab; render(); return; }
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
    if (b.dataset.act === 'apikey-open') {
      keyOpen[b.dataset.id] = true;
      render();
      el.querySelector(`input.apikey[data-id="${b.dataset.id}"]`)?.focus(); // the custom row: its first box, the URL
      return;
    }
    if ((b.dataset.act === 'apikey-save' || b.dataset.act === 'apikey-remove') && !busy[b.dataset.id]) {
      const id = b.dataset.id;
      const save = b.dataset.act === 'apikey-save';
      keyErr[id] = '';
      const custom = !!provInfo(id)?.custom;
      if (save && !custom && !String(keyDraft[id] || '').trim()) { keyErr[id] = 'Paste your API key first.'; render(); return; }
      const service = keyDraft[`${id}:service`] || 'omniroute';
      if (save && custom && service === 'other' && !String(keyDraft[`${id}:url`] || '').trim()) { keyErr[id] = 'Enter the base URL first.'; render(); return; }
      // The custom endpoint is saved as one JSON string (brain/custom-api.js parses it).
      const payload = custom ? JSON.stringify({ service, baseURL: service === 'other' ? keyDraft[`${id}:url`] || '' : '', model: keyDraft[`${id}:model`] || '', key: keyDraft[`${id}:key`] || '' }) : keyDraft[id];
      busy[id] = { kind: save ? 'save' : 'remove' };
      render();
      let r;
      try { r = await (save ? overlay.apiKeySave(id, payload) : overlay.apiKeyRemove(id)); } catch (err) { r = { ok: false, error: String(err?.message || err) }; }
      delete busy[id];
      if (r?.ok) {
        keyDraft[id] = '';
        keyDraft[`${id}:key`] = ''; // the URL and model stay typed, for a quick re-setup after Remove
        keyOpen[id] = false;
        // The provider may have changed (saved → this one; removed → another ready one): reload it all.
        await refresh();
        return;
      }
      keyErr[id] = r?.error || 'Could not save the key.';
      if (Array.isArray(r?.models)) keyModels[id] = r.models;
      render();
      return;
    }
    if (b.dataset.act === 'update-check') { overlay.updateCheck?.(); return; }
    if (b.dataset.act === 'update-restart') { overlay.updateRestart?.(); return; }
    if (b.dataset.act === 'update-open') { overlay.updateOpen?.(); return; }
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
    if (b.getAttribute('aria-disabled') === 'true') return;
    if (b.dataset.toggle) { key = b.dataset.toggle; val = !state.settings[key]; }
    else if (key === 'speed' || key === 'size' || key === 'historyLimit' || key === 'cardFont') val = Number(val);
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
    // 16 px from every screen edge (R-11: it touched the right edge).
    const left = Math.max(16, Math.min(window.innerWidth - w - 16, sx - w + 80));
    const below = sy - h - 34 < 16;
    const top = below ? Math.max(16, Math.min(window.innerHeight - h - 16, feetY + 24)) : Math.max(16, sy - h - 34);
    el.classList.toggle('below', below);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.setProperty('--tail', `${Math.max(16, Math.min(w - 34, sx - left - 9))}px`);
  }

  window.addEventListener('resize', () => { if (isOpen) place(); });

  // keep: stay open when the window loses focus, until the user clicks in the panel or closes
  // it. For the first-run setup (I-248): Windows often gives focus back to the previous app right
  // after start, and the panel closing on that blur would vanish before it was seen.
  let keep = false;
  async function open({ keep: k = false } = {}) {
    keep = k;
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
  window.addEventListener('blur', () => { if (isOpen && !keep && performance.now() - openedAt > 600) close(); });
  el.addEventListener('pointerdown', () => { keep = false; }); // used once: back to the usual behaviour

  return {
    open,
    close,
    toggle: () => (isOpen ? close() : open()),
    isOpen: () => isOpen,
    showTab, // SHOT_SETTINGS=tab:<name> (also the old talk and about)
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
