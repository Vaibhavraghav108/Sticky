// Bridge for the reader window (separate from the overlay's preload.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('reader', {
  platform: process.platform,
  // → { name, bytes (Uint8Array), shot, script?, explain?, chatScript?, ask?, askQuestion? }
  // (the last four are dev hooks for frame captures: canned detour reply, real ask, label)
  init: () => ipcRenderer.invoke('reader:init'),
  // { file, page, pageCount, pageText, question?, depth }
  explain: (req) => ipcRenderer.send('reader:explain', req),
  cancel: () => ipcRenderer.send('reader:cancel'),
  // A doubt while the stickman explains (reply streams on onChat; same event shape as onBrain):
  // { page, pageCount, pageText, question, depth, topic: {page,titles,current,said,done}|null, history: [{role:'user'|'me',text}] }
  ask: (req) => ipcRenderer.send('reader:ask', req),
  cancelAsk: () => ipcRenderer.send('reader:askCancel'),
  onChat: (fn) => ipcRenderer.on('reader:chat', (_e, ev) => fn(ev)),
  onBrain: (fn) => ipcRenderer.on('reader:brain', (_e, ev) => fn(ev)),
  close: () => ipcRenderer.send('reader:close'),
  // Undo a "Memory updated" chip; feedback: 'tooSimple' | 'tooHard' about the last lesson
  undoMemory: (id) => ipcRenderer.send('memory:undo', String(id)),
  feedback: (kind) => ipcRenderer.send('reader:feedback', String(kind)),
  reportMissing: (type, name) => ipcRenderer.send('missing', { type, name }),
});
