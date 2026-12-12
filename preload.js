// Small, safe bridge between the overlay page and the main process.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  platform: process.platform,
  setHitRects: (rects) => ipcRenderer.send('hit-rects', rects),
  setInteractive: (on) => ipcRenderer.send('set-interactive', on),
  holdPointer: (on) => ipcRenderer.send('hold-pointer', !!on), // a drag in progress keeps the mouse (Linux, dimmed)
  showMenu: () => ipcRenderer.send('show-menu'),
  onCommand: (fn) => ipcRenderer.on('command', (_e, cmd) => fn(cmd)),
  // input: { source: 'selection' } | { text } | { url } | { file }
  explain: (input) => ipcRenderer.send('explain', input),
  cancel: () => ipcRenderer.send('cancel'),
  // Screen mode: take a screenshot now (the overlay hides itself first); main keeps it.
  captureScreen: (fixture) => ipcRenderer.invoke('screen:capture', fixture || null), // fixture: test runs only
  dropScreen: () => ipcRenderer.send('screen:drop'),
  // The user's own screenshot (main.js setPicture): pasted, dropped, or new in their Screenshots folder.
  pictureFromData: (dataUrl) => ipcRenderer.invoke('pic:data', dataUrl),
  pictureFromFile: (file) => ipcRenderer.invoke('pic:file', file),
  dropPicture: () => ipcRenderer.send('pic:drop'),
  onPicture: (fn) => ipcRenderer.on('picture', (_e, info) => fn(info)),
  // A lesson started/ended: main listens for Esc (anywhere) only while one plays.
  lessonPlaying: (on) => ipcRenderer.send('lesson-playing', !!on),
  // How a Claude lesson ended (watched to the end, or stopped and how far): kit library, memory.
  lessonOutcome: (o) => ipcRenderer.send('lesson-outcome', o),
  onBrain: (fn) => ipcRenderer.on('brain', (_e, ev) => fn(ev)),
  // One part of the board explained again (I-74): its own brain, so the lesson keeps going.
  explainPart: (req) => ipcRenderer.send('explain-part', req),
  kitFailed: (m) => ipcRenderer.send('kit:failed', m), // a broken kit lesson: the engine's instead (D-032)
  cancelPart: () => ipcRenderer.send('cancel-part'),
  onBrainPart: (fn) => ipcRenderer.on('brain-part', (_e, ev) => fn(ev)),
  onCursor: (fn) => ipcRenderer.on('cursor', (_e, p) => fn(p)),
  pathForFile: (file) => webUtils.getPathForFile(file),
  reportMissing: (type, name) => ipcRenderer.send('missing', { type, name }),
  peekSelection: () => ipcRenderer.invoke('peek-selection'),
  selectionUsed: () => ipcRenderer.send('selection-used'),
  requestAccessibility: () => ipcRenderer.send('request-accessibility'),
  focusWindow: () => ipcRenderer.send('focus-window'),
  blurWindow: () => ipcRenderer.send('blur-window'),
  // Undo a "Memory updated" chip (change id from the brain's { type:'memory' } event)
  undoMemory: (id) => ipcRenderer.send('memory:undo', String(id)),
  prewarm: (kind) => ipcRenderer.send('prewarm', kind || ''),
  attachFile: () => ipcRenderer.invoke('attach-file'),
  lessonState: (state) => ipcRenderer.send('lesson-state', state),
  mathSvg: (tex) => ipcRenderer.invoke('math:svg', String(tex || '').slice(0, 400)),
  listLessons: () => ipcRenderer.invoke('lessons:list'),
  getLesson: (id) => ipcRenderer.invoke('lessons:get', id),
  goDeeper: () => ipcRenderer.send('lesson-deeper'),
  feedback: (kind) => ipcRenderer.send('lesson-feedback', kind),
  openProfile: () => ipcRenderer.send('learning-profile'),
  // Settings panel
  getSettings: () => ipcRenderer.invoke('get-settings'),
  // Auto-update (brain/updater.js): check now, restart into a downloaded version, open its release page.
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateRestart: () => ipcRenderer.send('update:restart'),
  updateOpen: () => ipcRenderer.send('update:open'),
  onUpdateState: (fn) => ipcRenderer.on('update-state', (_e, s) => fn(s)),
  setSetting: (key, value) => ipcRenderer.invoke('set-setting', key, value),
  clearCache: () => ipcRenderer.invoke('clear-cache'),
  setProfileEnabled: (on) => ipcRenderer.invoke('set-profile-enabled', !!on),
  // AI providers: install the CLI, browser login (each returns the new status). Progress lines arrive via onProviderProgress.
  providerInstall: (id) => ipcRenderer.invoke('provider:install', String(id)),
  providerLogin: (id) => ipcRenderer.invoke('provider:login', String(id)),
  onProviderProgress: (fn) => ipcRenderer.on('provider-progress', (_e, p) => fn(p)),
  threadInfo: () => ipcRenderer.invoke('threads:info'),
  threadTurns: () => ipcRenderer.invoke('threads:turns'),
  // A question typed while a lesson plays: answered as a detour, the lesson goes on after.
  explainAsk: (req) => ipcRenderer.send('explain-ask', req),
  threadList: () => ipcRenderer.invoke('threads:list'),
  threadFind: (q) => ipcRenderer.invoke('threads:find', String(q || '')),
  threadRename: (id, title) => ipcRenderer.invoke('threads:rename', String(id), String(title || '')),
  setTemporary: (on) => ipcRenderer.invoke('threads:temporary', !!on),
  threadNew: () => ipcRenderer.invoke('threads:new'),
  threadSelect: (id) => ipcRenderer.invoke('threads:select', String(id)),
  threadRemove: (id) => ipcRenderer.invoke('threads:remove', String(id)),
  // 3D model sandbox (D-019): three.js and the builder as text, for renderer/engine/sandbox3d.js.
  sandboxSources: () => ipcRenderer.invoke('sandbox-sources'),
  // A made model's part did not build in the sandbox: the brain may ask the modeller for it again.
  modelReport: (pic, problems) => ipcRenderer.send('model3d:report', { pic: String(pic || '').slice(0, 40), problems: (Array.isArray(problems) ? problems : []).slice(0, 16).map((p) => ({ part: String(p?.part || '').slice(0, 40), why: String(p?.why || '').slice(0, 200) })) }),
  modelPartFailed: (pic, part, error) => ipcRenderer.send('model3d:failed', { pic: String(pic || '').slice(0, 40), part: String(part || '').slice(0, 40), error: String(error || '').slice(0, 200) }),
  quizMake: (req) => ipcRenderer.invoke('quiz:make', { question: String(req?.question || '').slice(0, 300), answer: String(req?.answer || '').slice(0, 6000) }), // Quiz me
  quizCancel: () => ipcRenderer.send('quiz:cancel'),
  quizDone: (r) => ipcRenderer.send('quiz:done', { right: Number(r?.right) || 0, total: Number(r?.total) || 0 }),
  copyImage: (r) => ipcRenderer.invoke('copy-image', r && { x: +r.x, y: +r.y, w: +r.w, h: +r.h }), // Copy → as a picture
  copyText: (text) => ipcRenderer.send('copy-text', String(text || '').slice(0, 20000)), // code card Copy
  // Hold-to-talk (setting `talk`): the key went 'down' / 'up'; the recorded question → { text } (text '' = nothing heard).
  onTalk: (fn) => ipcRenderer.on('talk', (_e, what) => fn(what === 'down' ? 'down' : 'up')),
  onTalkStatus: (fn) => ipcRenderer.on('talk-status', (_e, s) => fn(s)),
  // Glide to ask: the cursor (overlay px) while the talk key is held, from main's polling.
  onGlide: (fn) => ipcRenderer.on('glide', (_e, p) => fn({ x: Number(p?.x) || 0, y: Number(p?.y) || 0 })),
  // Guidance (D-030): "how do I…" one step at a time in the ONE window the user shares.
  guideStart: (req) => ipcRenderer.invoke('guide:start', { goal: String(req?.goal || '').slice(0, 300) }),
  guideNext: () => ipcRenderer.send('guide:next'),
  guideTell: (text) => ipcRenderer.invoke('guide:tell', String(text || '')),
  guideStop: () => ipcRenderer.send('guide:stop'),
  onGuide: (fn) => ipcRenderer.on('guide', (_e, ev) => fn(ev)),
  hearText: (pcm) => ipcRenderer.invoke('hear:text', pcm instanceof Float32Array ? pcm : new Float32Array(0)),
  // A question asked out loud during a lesson: a short detour answer arrives through onBrainPart.
  askAside: (req) => ipcRenderer.send('ask-aside', req),
  onSettings: (fn) => ipcRenderer.on('settings-changed', (_e, s) => fn(s)),
});
