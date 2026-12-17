// Bridge for the hidden window-share page (renderer/cast.html, brain/windowcast-electron.js).
// Only these few messages cross; the page gets no other access.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('stickyCast', {
  onOpen: (fn) => ipcRenderer.on('cast:open', (_e, id) => fn(String(id))),
  onShot: (fn) => ipcRenderer.on('cast:shot', (_e, reqId) => fn(reqId)),
  onStop: (fn) => ipcRenderer.on('cast:stop', () => fn()),
  ready: (size) => ipcRenderer.send('cast:ready', size),
  grid: (m) => ipcRenderer.send('cast:grid', m),
  shot: (m) => ipcRenderer.send('cast:frame', m),
  ended: () => ipcRenderer.send('cast:ended'),
  error: (message) => ipcRenderer.send('cast:error', String(message)),
});
