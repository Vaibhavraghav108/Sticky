// Profile window: onboarding card (first launch / "About me...") and the memory panel.
// All data is rendered with DOM APIs + textContent (model and user strings pass through here).
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const LEVEL_NAMES = { new: 'New', learning: 'Learning', comfortable: 'Comfortable', expert: 'Expert' };
  const EXAMPLES = ['nurse learning to code', 'retired, curious about space', '10 years old, love dinosaurs', '2nd-year law student'];
  const app = document.getElementById('app');
  let snap = null;
  let mode = 'onboarding';
  let confirming = false;
  let stick = null;
  let ob = null; // onboarding state

  const lname = (l) => LEVEL_NAMES[l] || l;
  const levels = () => (snap && snap.levels) || ['new', 'learning', 'comfortable', 'expert'];

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid);
    return el;
  }
  function s(tag, attrs, ...kids) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    for (const kid of kids) el.append(kid);
    return el;
  }

  // Original stick figure: round head, thin limbs, simple face. Classes drive the animations.
  function makeStick() {
    return s('svg', { viewBox: '0 0 76 88', class: 'stk wave', 'aria-hidden': 'true' },
      s('path', { class: 'arm-l', d: 'M32 44 L16 58' }),
      s('path', { class: 'arm-r', d: 'M38 44 L56 30' }),
      s('path', { d: 'M35 38 L35 62 M35 62 L22 82 M35 62 L48 82' }),
      s('circle', { class: 'head-c', cx: 35, cy: 22, r: 16 }),
      s('circle', { class: 'eye', cx: 29.5, cy: 20, r: 2.2 }),
      s('circle', { class: 'eye', cx: 40.5, cy: 20, r: 2.2 }),
      s('circle', { class: 'cheek', cx: 25, cy: 26, r: 3 }),
      s('circle', { class: 'cheek', cx: 45, cy: 26, r: 3 }),
      s('path', { d: 'M30 27 Q35 32 40 27' }));
  }
  function anim(cls, ms) {
    if (!stick) return;
    stick.classList.remove('hop', 'cheer');
    void stick.getBoundingClientRect();
    stick.classList.add(cls);
    if (cls === 'hop') setTimeout(() => stick && stick.classList.remove('hop'), ms || 500);
  }

  // ---------- onboarding ----------
  function renderOnboarding() {
    // picks: { key, domain, label, level, focus, custom, was }. Re-opening ("About me…") starts
    // from what is saved, so pressing Done without retyping keeps the about-me and the levels
    // (issue I-11: it used to start empty and Done wiped the saved about-me).
    if (!ob) ob = {
      about: snap.about || '',
      picks: (snap.domains || []).filter((d) => d.id !== 'general').map((d) => {
        const level = d.explicit || d.level, focus = d.focus || '';
        return { domain: d.id, label: d.label, level, focus, was: { level, focus } };
      }),
    };
    mode = 'onboarding';
    app.replaceChildren();
    stick = makeStick();

    const domains = snap.allDomains.filter((d) => d.id !== 'general');
    const chipBox = h('div', { class: 'chips' });
    const picksBox = h('div', { id: 'picks' });
    const picksSec = h('section', { class: 'sec' }, h('h2', { text: 'How well do you know them?' }), picksBox);

    function refreshPicks() {
      picksBox.replaceChildren();
      picksSec.hidden = ob.picks.length === 0;
      for (const p of ob.picks) {
        const lv = h('div', { class: 'lv' }, levels().map((l) => h('button', {
          type: 'button', text: lname(l), 'aria-pressed': String(p.level === l),
          onclick: () => { p.level = l; refreshPicks(); anim('hop'); },
        })));
        const focus = h('input', {
          type: 'text', maxLength: 40, value: p.focus || '', placeholder: 'Which part? (optional)', 'aria-label': 'Which part of ' + p.label,
          oninput: (e) => { p.focus = e.target.value; },
          onkeydown: (e) => { if (e.key === 'Enter') e.preventDefault(); },
        });
        picksBox.append(h('div', { class: 'pickrow' }, h('div', { class: 'lab', text: p.label }), lv, focus));
      }
    }
    function refreshChips() {
      chipBox.replaceChildren();
      for (const d of domains) {
        const on = ob.picks.some((p) => !p.custom && p.domain === d.id);
        chipBox.append(h('button', {
          type: 'button', class: 'chip', text: d.label, 'aria-pressed': String(on),
          onclick: () => {
            if (on) ob.picks = ob.picks.filter((p) => p.custom || p.domain !== d.id);
            else { ob.picks.push({ domain: d.id, label: d.label, level: snap.defaultLevel || 'learning', focus: '' }); anim('hop'); }
            refreshChips(); refreshPicks();
          },
        }));
      }
      for (const p of ob.picks.filter((x) => x.custom)) {
        chipBox.append(h('button', {
          type: 'button', class: 'chip', 'aria-pressed': 'true', title: 'Remove', text: p.label + ' ✕',
          onclick: () => { ob.picks = ob.picks.filter((x) => x !== p); refreshChips(); refreshPicks(); },
        }));
      }
      chipBox.append(h('button', { type: 'button', class: 'chip add', text: '+ add your own', onclick: () => { addRow.hidden = false; nameIn.focus(); } }));
    }

    const nameIn = h('input', { type: 'text', maxLength: 40, placeholder: 'e.g. watercolour, contract law', 'aria-label': 'Your own topic' });
    const closest = h('select', { 'aria-label': 'Closest domain' },
      snap.allDomains.map((d) => h('option', { value: d.id, text: 'Closest: ' + d.label })));
    function addCustom() {
      const name = nameIn.value.trim().slice(0, 40);
      if (!name) return;
      const d = snap.allDomains.find((x) => x.id === closest.value) || snap.allDomains[0];
      ob.picks.push({ domain: d.id, label: name, level: snap.defaultLevel || 'learning', focus: name, custom: true });
      nameIn.value = ''; addRow.hidden = true;
      anim('hop'); refreshChips(); refreshPicks();
    }
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } });
    const addRow = h('div', { class: 'addrow', hidden: true }, nameIn, closest, h('button', { type: 'button', text: 'Add', onclick: addCustom }));

    let ex = 0;
    const aboutIn = h('input', {
      type: 'text', id: 'about', class: 'aboutin', maxLength: 80, value: ob.about, placeholder: EXAMPLES[0], 'aria-label': 'About you',
      oninput: (e) => { ob.about = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Enter') e.preventDefault(); },
    });
    const rot = setInterval(() => { if (!aboutIn.isConnected) return clearInterval(rot); ex = (ex + 1) % EXAMPLES.length; aboutIn.placeholder = EXAMPLES[ex]; }, 3000);

    const submit = async (fn) => {
      for (const b of app.querySelectorAll('.foot button')) b.disabled = true;
      try { await fn(); } finally { for (const b of app.querySelectorAll('.foot button')) b.disabled = false; }
    };
    const done = () => submit(async () => {
      anim('cheer');
      await new Promise((r) => setTimeout(r, 450));
      await window.profile.onboard({
        // Only new or changed picks: an untouched one keeps the score it has learned since.
        picks: ob.picks.filter((p) => !p.was || p.was.level !== p.level || p.was.focus.trim() !== (p.focus || '').trim())
          .map((p) => ({ domain: p.domain, level: p.level, focus: (p.focus || '').trim().slice(0, 40) })),
        about: ob.about.trim().slice(0, 80),
      });
    });
    const skip = () => submit(() => window.profile.skip());

    app.append(
      h('div', { class: 'scroll' },
        h('div', { class: 'head' }, stick, h('div', null, h('h1', { text: "Hi! Let's get to know each other." }), h('p', { text: 'Takes about 15 seconds. All optional.' }))),
        h('section', { class: 'sec' }, h('h2', { text: 'What are you into, or want to learn?' }), chipBox, addRow),
        picksSec,
        h('section', { class: 'sec' }, h('h2', { text: 'Tell me about yourself' }), aboutIn)),
      h('div', { class: 'foot' },
        h('button', { type: 'button', id: 'skip', text: 'Skip', onclick: skip }),
        h('button', { type: 'button', id: 'done', class: 'primary', text: 'Done', onclick: done })));
    refreshChips(); refreshPicks();
  }

  // ---------- panel ----------
  async function edit(op) {
    const next = await window.profile.edit(op);
    if (next) { snap = next; renderPanel(); }
  }
  function xBtn(label, fn) {
    return h('button', { type: 'button', class: 'x', text: '✕', title: 'Remove', 'aria-label': 'Remove ' + label, onclick: fn });
  }
  function levelChips(cur, explicit, onPick) {
    return h('div', { class: 'lv' }, levels().map((l) => h('button', {
      type: 'button', class: explicit && cur === l ? 'set' : '', text: lname(l), 'aria-pressed': String(cur === l),
      title: explicit && cur === l ? 'set by you' : '', onclick: () => onPick(l),
    })));
  }
  function lvSelect(cur, onPick) {
    return h('select', { 'aria-label': 'Level', onchange: (e) => onPick(e.target.value) },
      levels().map((l) => h('option', { value: l, text: lname(l), selected: l === cur })));
  }
  function domainCard(d) {
    const focus = h('input', {
      type: 'text', class: 'focusin', maxLength: 40, value: d.focus || '', placeholder: 'which part? (optional)', 'aria-label': 'Focus for ' + d.label,
      onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
      onblur: (e) => { if (e.target.value.trim() !== (d.focus || '')) edit({ op: 'setFocus', domain: d.id, focus: e.target.value.trim().slice(0, 40) }); },
    });
    const card = h('div', { class: 'card' },
      h('div', { class: 'top' }, h('span', { class: 'lab', text: d.label }), xBtn(d.label, () => edit({ op: 'removeDomain', domain: d.id }))),
      levelChips(d.level, d.explicit, (l) => edit({ op: 'setLevel', domain: d.id, level: l })),
      h('div', { class: 'row' }, h('span', { class: 'k', text: 'Focus' }), focus));
    const list = (key, items, mk) => {
      if (!items || !items.length) return;
      card.append(h('div', { class: 'row' }, h('span', { class: 'k', text: key }), items.map(mk)));
    };
    list('Topics', d.topics, (t) => h('span', { class: 'pill' },
      h('span', { class: 't', text: t.name + ' ·' }),
      lvSelect(t.level, (l) => edit({ op: 'setLevel', domain: d.id, topic: t.name, level: l })),
      xBtn(t.name, () => edit({ op: 'removeTopic', domain: d.id, topic: t.name }))));
    list('Knows', d.known, (t) => h('span', { class: 'pill' }, h('span', { class: 't', text: t }), xBtn(t, () => edit({ op: 'removeTerm', domain: d.id, term: t }))));
    list('Tricky', d.struggled, (t) => h('span', { class: 'pill bad' }, h('span', { class: 't', text: t }), xBtn(t, () => edit({ op: 'removeTerm', domain: d.id, term: t }))));
    list('Notes', d.notes, (t, i) => h('span', { class: 'pill note' }, h('span', { class: 't', text: t }), xBtn('note', () => edit({ op: 'removeNote', domain: d.id, index: i }))));
    return card;
  }
  function renderPanel() {
    mode = 'panel';
    stick = null;
    const keep = app.querySelector('.scroll');
    const top = keep ? keep.scrollTop : 0;
    app.replaceChildren();
    const aboutIn = h('input', {
      type: 'text', class: 'aboutin', maxLength: 80, value: snap.about || '', placeholder: 'About you, e.g. ' + EXAMPLES[0], 'aria-label': 'About you',
      onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
      onblur: (e) => { if (e.target.value.trim() !== (snap.about || '')) edit({ op: 'setAbout', about: e.target.value.trim().slice(0, 80) }); },
    });
    const toggle = h('div', { class: 'toggle', role: 'group', 'aria-label': 'Memory' },
      h('button', { type: 'button', text: 'On', 'aria-pressed': String(!!snap.enabled), onclick: () => edit({ op: 'setEnabled', on: true }) }),
      h('button', { type: 'button', text: 'Off', 'aria-pressed': String(!snap.enabled), onclick: () => edit({ op: 'setEnabled', on: false }) }));

    const empty = !snap.domains.length && !snap.about;
    const body = h('div', { class: 'scroll' });
    body.append(h('div', { class: 'head' }, makeStickStatic(), h('div', null, h('h1', { text: 'Learning profile' }))));
    if (empty) {
      body.append(h('div', { class: 'empty' }, h('div', { text: "I don't know much about you yet." }),
        h('button', { type: 'button', class: 'primary', text: "Let's get to know each other", onclick: () => { ob = null; renderOnboarding(); } })));
    } else {
      body.append(
        h('div', { class: 'bar' }, h('span', { text: 'Memory' }), toggle),
        h('div', { class: snap.enabled ? '' : 'off' }, aboutRow(aboutIn), snap.domains.map(domainCard)));
      body.append(addField());
    }
    const foot = h('div', { class: 'foot' });
    if (confirming) {
      foot.append(h('span', { class: 'confirm' }, 'Sure? This wipes what I know.',
        h('button', { type: 'button', class: 'forget', text: 'Yes, forget', onclick: async () => {
          const next = await window.profile.forget();
          confirming = false; if (next) snap = next; ob = null; renderOnboarding();
        } }),
        h('button', { type: 'button', text: 'Cancel', onclick: () => { confirming = false; renderPanel(); } })));
    } else {
      foot.append(h('button', { type: 'button', class: 'forget', text: 'Forget everything', onclick: () => { confirming = true; renderPanel(); } }),
        h('button', { type: 'button', class: 'primary', text: 'Close', onclick: () => window.profile.close() }));
    }
    app.append(body, foot);
    body.scrollTop = top;
  }
  function aboutRow(input) {
    return h('div', { class: 'card' }, h('div', { class: 'top' }, h('span', { class: 'lab', text: 'About you' })), input);
  }
  function makeStickStatic() { const e = makeStick(); e.setAttribute('class', 'stk'); e.style.width = '52px'; e.style.height = '60px'; return e; }
  function addField() {
    const have = new Set(snap.domains.map((d) => d.id));
    const avail = snap.allDomains.filter((d) => !have.has(d.id));
    if (!avail.length) return h('div');
    const dsel = h('select', { 'aria-label': 'Domain' }, avail.map((d) => h('option', { value: d.id, text: d.label })));
    const lsel = h('select', { 'aria-label': 'Level' }, levels().map((l) => h('option', { value: l, text: lname(l), selected: l === (snap.defaultLevel || 'learning') })));
    const row = h('div', { class: 'addrow', hidden: true }, dsel, lsel,
      h('button', { type: 'button', class: 'primary', text: 'Add', onclick: () => edit({ op: 'addDomain', domain: dsel.value, level: lsel.value }) }));
    return h('div', { class: 'sec' }, h('button', { type: 'button', class: 'chip add', text: '+ Add a field', onclick: () => { row.hidden = !row.hidden; if (!row.hidden) dsel.focus(); } }), row);
  }

  // ---------- boot ----------
  function show(init) {
    snap = init.snapshot;
    if (init.mode === 'panel') renderPanel(); else { ob = null; renderOnboarding(); }
  }
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (mode === 'onboarding') window.profile.skip(); else if (confirming) { confirming = false; renderPanel(); } else window.profile.close();
  });
  window.profile.onUpdate((next) => {
    if (!next) return;
    snap = next;
    if (mode === 'panel' && !app.contains(document.activeElement && document.activeElement.closest('input'))) renderPanel();
  });
  window.profile.init().then(show).catch((e) => console.error('profile init failed', e));
  window.__profileTest = { get snap() { return snap; }, show };
})();
