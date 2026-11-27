// Small, safe bridge between the overlay page and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  platform: process.platform,
  setHitRects: (rects) => ipcRenderer.send('hit-rects', rects),
  setInteractive: (on) => ipcRenderer.send('set-interactive', on),
  showMenu: () => ipcRenderer.send('show-menu'),
  onCommand: (fn) => ipcRenderer.on('command', (_e, cmd) => fn(cmd)),
});
