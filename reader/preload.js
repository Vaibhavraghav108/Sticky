// Bridge for the reader window (separate from the overlay's preload.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('reader', {
  platform: process.platform,
  // → { name, bytes (Uint8Array), shot, script? }
  init: () => ipcRenderer.invoke('reader:init'),
  // { file, page, pageCount, pageText, question?, depth }
  explain: (req) => ipcRenderer.send('reader:explain', req),
  cancel: () => ipcRenderer.send('reader:cancel'),
  onBrain: (fn) => ipcRenderer.on('reader:brain', (_e, ev) => fn(ev)),
  close: () => ipcRenderer.send('reader:close'),
  reportMissing: (type, name) => ipcRenderer.send('missing', { type, name }),
});
