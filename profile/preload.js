// Bridge for the profile window (onboarding card + "What I know about you" panel).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('profile', {
  // → { mode: 'onboarding'|'panel', snapshot }
  init: () => ipcRenderer.invoke('profile:init'),
  // { picks: [{ domain, level, focus }], about } → resolves when saved (main closes the window)
  onboard: (data) => ipcRenderer.invoke('profile:onboard', data),
  skip: () => ipcRenderer.invoke('profile:skip'),
  // op: { op:'setLevel'|'removeTopic'|'removeTerm'|'removeNote'|'removeDomain'|'setAbout'|'setFocus'|'setEnabled'|'addDomain', ... } → new snapshot
  edit: (op) => ipcRenderer.invoke('profile:edit', op),
  forget: () => ipcRenderer.invoke('profile:forget'),
  close: () => ipcRenderer.send('profile:close'),
  onUpdate: (fn) => ipcRenderer.on('profile:update', (_e, snap) => fn(snap)),
});
