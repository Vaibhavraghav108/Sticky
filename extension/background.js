// Page mode, background part (Chrome MV3 service worker; Firefox loads it as a
// background script). Two jobs:
//   1. Toolbar button / Ctrl+Shift+Y → put the stickman on the current tab
//      (content.js, injected on demand: no access to any site until the user asks).
//   2. Relay: the page asks a question → WebSocket to the Stickman app on this computer
//      (ws://127.0.0.1:<port>/page?token=<pairing code>) → script lines back to the page.
//      The page never sees the pairing code, and only the app talks to Claude.

const DEFAULTS = { token: '', port: 47213 };

async function config() {
  return chrome.storage.local.get(DEFAULTS);
}

async function inject(tab) {
  if (!tab?.id) return { ok: false, error: 'no tab' };
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    return { ok: true };
  } catch (err) {
    // chrome:// pages, the Web Store, PDFs in the built-in viewer…: scripts are not allowed there.
    console.warn('[sticky] cannot run on this page:', err?.message || err);
    return { ok: false, error: String(err?.message || err) };
  }
}

chrome.action.onClicked.addListener((tab) => { inject(tab); });
// First install: open the pairing page.
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === 'install' && !(await config()).token) chrome.runtime.openOptionsPage();
});
chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd !== 'explain-page') return;
  if (!tab) [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  inject(tab);
});

// Used by tools/test-page-mode.js (through the DevTools protocol): inject into the tab
// whose address starts with `prefix` (or the active tab).
globalThis.stickyInject = async (prefix) => {
  const tabs = prefix ? await chrome.tabs.query({}) : await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const tab = prefix ? tabs.find((t) => t.url?.startsWith(prefix)) : tabs[0];
  return inject(tab);
};

// --- relay to the app -------------------------------------------------------------
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'sticky') return;
  let ws = null;
  const close = () => { try { ws?.close(); } catch {} ws = null; };
  const send = (msg) => { try { port.postMessage(msg); } catch {} };
  port.onDisconnect.addListener(close);
  port.onMessage.addListener(async (msg) => {
    if (msg?.type === 'cancel') {
      try { ws?.send(JSON.stringify({ type: 'cancel' })); } catch {}
      close();
      return;
    }
    if (msg?.type === 'options') { chrome.runtime.openOptionsPage(); return; }
    if (msg?.type !== 'explain') return;
    close();
    const { token, port: appPort } = await config();
    if (!token) {
      send({ type: 'error', code: 'pair', message: 'Pair me with the Stickman app first (see the page that just opened).' });
      chrome.runtime.openOptionsPage();
      return;
    }
    let opened = false, ended = false;
    try {
      ws = new WebSocket(`ws://127.0.0.1:${Number(appPort) || DEFAULTS.port}/page?token=${encodeURIComponent(token)}`);
    } catch (err) {
      send({ type: 'error', code: 'app', message: 'I could not reach the Stickman app. Is it running?' });
      return;
    }
    const sock = ws;
    sock.onopen = () => { opened = true; sock.send(JSON.stringify(msg)); };
    sock.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      send(m);
      if (m.type === 'end' || m.type === 'error') { ended = true; try { sock.close(); } catch {} }
    };
    sock.onerror = () => {};
    sock.onclose = () => {
      if (ws !== sock) return; // we closed it ourselves (stop, or a newer question)
      ws = null;
      if (!opened) send({ type: 'error', code: 'app', message: 'I could not reach the Stickman app. Is it running and paired?' });
      else if (!ended) send({ type: 'error', code: 'app', message: 'The Stickman app stopped answering.' });
    };
  });
});
