// Small, safe bridge between the overlay page and the main process.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  platform: process.platform,
  setHitRects: (rects) => ipcRenderer.send('hit-rects', rects),
  setInteractive: (on) => ipcRenderer.send('set-interactive', on),
  showMenu: () => ipcRenderer.send('show-menu'),
  onCommand: (fn) => ipcRenderer.on('command', (_e, cmd) => fn(cmd)),
  // input: { source: 'selection' } | { text } | { url } | { file }
  explain: (input) => ipcRenderer.send('explain', input),
  cancel: () => ipcRenderer.send('cancel'),
  // A lesson started/ended: main listens for Esc (anywhere) only while one plays.
  lessonPlaying: (on) => ipcRenderer.send('lesson-playing', !!on),
  // How a Claude lesson ended (growth: watched to the end, or stopped and how far).
  lessonOutcome: (o) => ipcRenderer.send('lesson-outcome', o),
  onBrain: (fn) => ipcRenderer.on('brain', (_e, ev) => fn(ev)),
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
  prewarm: () => ipcRenderer.send('prewarm'),
  attachFile: () => ipcRenderer.invoke('attach-file'),
  lessonState: (state) => ipcRenderer.send('lesson-state', state),
  listLessons: () => ipcRenderer.invoke('lessons:list'),
  getLesson: (id) => ipcRenderer.invoke('lessons:get', id),
  goDeeper: () => ipcRenderer.send('lesson-deeper'),
  feedback: (kind) => ipcRenderer.send('lesson-feedback', kind),
  openProfile: () => ipcRenderer.send('learning-profile'),
  // Settings panel
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSetting: (key, value) => ipcRenderer.invoke('set-setting', key, value),
  clearCache: () => ipcRenderer.send('clear-cache'),
  onSettings: (fn) => ipcRenderer.on('settings-changed', (_e, s) => fn(s)),
  onMusic: (fn) => ipcRenderer.on('music', (_e, m) => fn(m)),
  onWindows: (fn) => ipcRenderer.on('windows', (_e, w) => fn(w)),
});
