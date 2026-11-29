// Injected into the page when the user clicks the toolbar button or presses the
// shortcut. Loads the page-mode code (ES modules from the extension) once; a second
// click just opens the ask box again.
(() => {
  const api = window.__stickyPage;
  if (api) { api.open?.(); return; }
  window.__stickyPage = { open() { this.wantOpen = true; } };
  import(chrome.runtime.getURL('page/main.js'))
    .then((m) => m.start(window.__stickyPage))
    .catch((err) => console.error('[sticky] page mode could not start:', err));
})();
