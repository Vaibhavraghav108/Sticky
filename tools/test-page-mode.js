// Page mode test harness (§3.8o): loads the REAL extension into Chromium, opens a web
// page, puts the stickman on it the same way the toolbar button does, plays a lesson and
// saves frames. No mouse needed (headless), so it works with the screen off.
//
//   node tools/test-page-mode.js                       # sample blog + built-in test script
//   SCRIPT=<file> node tools/test-page-mode.js         # your own page-mode script (no Claude)
//   ASK="what is an antigen?" SELECT="antigen" node tools/test-page-mode.js
//                                                      # real Claude call through the app's
//                                                      # page bridge (costs tokens, ~$0.001 Haiku)
// env: PAGE (file or http URL, default tools/fixtures/sample-blog.html), SHOT_DIR (default
//      shots/page), SHOT_EVERY (ms, 700), SHOT_TOTAL (ms, 120000), WIDTH/HEIGHT (1366x768),
//      CHROME (browser binary; default: Playwright's Chromium, chromium, google-chrome),
//      TIER (fast|smart|best), DEPTH (simple|deep), HEADFUL=1 (show the window),
//      NO_APP=1 (with ASK: pretend the app isn't running, to see the error).
// Needs Node 22+ (built-in WebSocket client). Run `node tools/build-extension.js` first
// (done automatically).

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const OUT = path.resolve(process.env.SHOT_DIR || path.join(ROOT, 'shots', 'page'));
const EVERY = Number(process.env.SHOT_EVERY) || 700;
const TOTAL = Number(process.env.SHOT_TOTAL) || 120000;
const W = Number(process.env.WIDTH) || 1366, H = Number(process.env.HEIGHT) || 768;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEFAULT_SCRIPT = `
mark id=m1 text="antibodies" in=4
point who=me at=m1
+say who=me text="Antibodies are tiny sticky catchers in your blood."
pluck id=w1 from=m1 to=me
icon id=germ kind=germ near=m1 label="germ: the bad guy"
+icon id=shield kind=shield below=germ label="antibody: grabs it"
arrow from=shield to=germ label="sticks to"
say who=me text="Each one fits only one germ, like a key."
+send item=w1 to=germ
mark id=m2 text="memory cells" style=circle
point who=me at=m2
+say who=me text="Memory cells remember the germ for years!"
box id=mem near=m2 label="memory" value=""
pluck id=w2 from=m2 to=mem
bars id=speed items="first time=14; with vaccine=2" label="days to fight back" near=mem pick="with vaccine"
scroll to=up
say who=me text="That is how a vaccine trains your body."
+pose who=me pose=thumbsup
`;

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const pw = path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    for (const d of fs.readdirSync(pw).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        const p = path.join(pw, d, sub);
        if (fs.existsSync(p)) return p;
      }
    }
  } catch {}
  for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    try { return execFileSync('which', [name]).toString().trim(); } catch {}
  }
  throw new Error('No Chromium found: set CHROME=/path/to/chrome (branded Chrome 137+ ignores --load-extension; use Chromium or Chrome for Testing)');
}

// Tiny DevTools-protocol client over the browser's WebSocket (flattened sessions).
class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.calls = new Map();
    this.handlers = [];
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.calls.has(m.id)) {
        const { resolve, reject } = this.calls.get(m.id);
        this.calls.delete(m.id);
        m.error ? reject(new Error(m.error.message)) : resolve(m.result);
      } else for (const h of this.handlers) h(m);
    };
  }
  ready() { return new Promise((r, j) => { this.ws.onopen = r; this.ws.onerror = j; }); }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.calls.set(id, { resolve, reject }));
  }
  on(fn) { this.handlers.push(fn); }
}

function serve(file) {
  const dir = path.dirname(file);
  const server = http.createServer((req, res) => {
    const p = path.join(dir, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^([/\\])+/, ''));
    if (!p.startsWith(dir)) { res.writeHead(403); return res.end(); }
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/${path.basename(file)}` })));
}

async function main() {
  execFileSync(process.execPath, [path.join(__dirname, 'build-extension.js')], { stdio: 'inherit' });
  // A test copy of the extension that may run on the local test page without a click
  // (the real one only gets a page when the user presses the button: activeTab).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-page-test-'));
  const extCopy = path.join(tmp, 'ext');
  fs.cpSync(EXT, extCopy, { recursive: true });
  const man = JSON.parse(fs.readFileSync(path.join(extCopy, 'manifest.json'), 'utf8'));
  man.host_permissions = ['http://127.0.0.1/*', 'http://localhost/*', 'https://*/*'];
  fs.writeFileSync(path.join(extCopy, 'manifest.json'), JSON.stringify(man, null, 2));

  let pageUrl = process.env.PAGE || path.join(__dirname, 'fixtures', 'sample-blog.html');
  let server = null;
  if (!/^https?:/.test(pageUrl)) ({ server, url: pageUrl } = await serve(path.resolve(pageUrl)));

  // Real Claude call: run the app's page bridge right here (same code as main.js).
  let bridge = null;
  if (process.env.ASK != null && !process.env.NO_APP) {
    fs.mkdirSync(OUT, { recursive: true });
    // Keep what was sent and what came back next to the frames.
    const pp = require('../brain/pageprompt');
    const build = pp.buildPageMessage;
    pp.buildPageMessage = (...a) => { const r = build(...a); fs.writeFileSync(path.join(OUT, 'user.txt'), r.user); return r; };
    const { attachPageMode } = require('../brain/pagebridge');
    const { PageBrain } = require('../brain/page');
    const explain = PageBrain.prototype.explain;
    PageBrain.prototype.explain = async function (...a) {
      const r = await explain.apply(this, a);
      if (r?.lines) fs.writeFileSync(path.join(OUT, 'script.txt'), r.lines.join('\n') + '\n');
      fs.writeFileSync(path.join(OUT, 'usage.json'), JSON.stringify({ ...r, lines: undefined }, null, 2));
      return r;
    };
    const dataDir = process.env.DATA_DIR || path.join(tmp, 'data');
    const port = 47300 + Math.floor(Math.random() * 500);
    bridge = attachPageMode({ dataDir, port, getSettings: () => ({ tier: process.env.TIER || 'fast', depth: process.env.DEPTH || 'simple' }), PageBrain });
    await bridge.ready;
    bridge.port = port;
  }

  const profile = path.join(tmp, 'profile');
  const chrome = findChrome();
  const args = [
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    `--disable-extensions-except=${extCopy}`, `--load-extension=${extCopy}`, `--window-size=${W},${H}`,
    '--hide-scrollbars', '--force-device-scale-factor=1', '--disable-features=LocalNetworkAccessChecks',
  ];
  if (!process.env.HEADFUL) args.unshift('--headless=new');
  const proc = spawn(chrome, [...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let wsUrl = null;
  proc.stderr.on('data', (d) => { const m = String(d).match(/DevTools listening on (ws:\S+)/); if (m) wsUrl = m[1]; });
  for (let i = 0; i < 100 && !wsUrl; i++) await sleep(100);
  if (!wsUrl) throw new Error('Chromium did not start');
  const cdp = new CDP(wsUrl);
  await cdp.ready();

  const cleanup = () => {
    try { proc.kill(); } catch {}
    server?.close();
    bridge?.ready.then((s) => s?.close());
  };
  process.on('exit', cleanup);

  // Page tab.
  const { targetInfos } = await cdp.send('Target.getTargets');
  let page = targetInfos.find((t) => t.type === 'page' && t.url === 'about:blank') || targetInfos.find((t) => t.type === 'page');
  const { sessionId: ps } = await cdp.send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  await cdp.send('Page.enable', {}, ps);
  await cdp.send('Runtime.enable', {}, ps);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, ps);
  let contentCtx = null;
  cdp.on((m) => {
    if (m.sessionId !== ps) return;
    if (m.method === 'Runtime.executionContextCreated') {
      const c = m.params.context;
      if (c.auxData?.type === 'isolated' && /Stickman/.test(c.name)) contentCtx = c.id;
    }
    if (m.method === 'Runtime.consoleAPICalled') {
      const text = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
      if (!/^\[sticky-shot\]/.test(text)) console.log(`[page:${m.params.type}] ${text}`);
    }
    if (m.method === 'Runtime.exceptionThrown') console.log('[page:exception]', m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  });
  await cdp.send('Page.navigate', { url: pageUrl }, ps);
  await sleep(1500);

  // The extension's service worker (not Chrome's own built-in ones): inject like the
  // toolbar button does.
  let ss = null;
  const tried = new Set();
  for (let i = 0; i < 80 && !ss; i++) {
    const { targetInfos: ts } = await cdp.send('Target.getTargets');
    for (const t of ts.filter((x) => x.type === 'service_worker' && x.url.startsWith('chrome-extension://') && !tried.has(x.targetId))) {
      tried.add(t.targetId);
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
      const r = await cdp.send('Runtime.evaluate', { expression: 'chrome.runtime.getManifest().name', returnByValue: true }, sessionId);
      if (/Stickman/.test(r.result?.value || '')) { ss = sessionId; break; }
    }
    if (!ss) await sleep(100);
  }
  if (!ss) throw new Error('extension service worker not found (did the extension load?)');
  const swEval = (expr) => cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, ss);
  for (let i = 0; i < 50; i++) {
    if ((await swEval('typeof stickyInject')).result?.value === 'function') break;
    await sleep(100);
  }
  if (bridge) await swEval(`chrome.storage.local.set({ token: ${JSON.stringify(bridge.token)}, port: ${bridge.port} })`);
  // NO_APP=1 with ASK: the app is not running (checks the error the user sees).
  if (process.env.NO_APP) await swEval('chrome.storage.local.set({ token: "0000-0000-0000-0000-0000-0000", port: 47999 })');
  const inj = await swEval(`stickyInject(${JSON.stringify(pageUrl.split('#')[0])})`);
  if (!inj.result?.value?.ok) throw new Error(`inject failed: ${JSON.stringify(inj.result?.value || inj)}`);
  for (let i = 0; i < 60 && !contentCtx; i++) await sleep(100);
  if (!contentCtx) throw new Error('content script context not found');
  const pageEval = async (expr) => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, contextId: contentCtx, awaitPromise: true, returnByValue: true }, ps);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  for (let i = 0; i < 60; i++) { if (await pageEval('!!window.__stickyPage?.test')) break; await sleep(100); }
  await sleep(800); // stickman pops in, ask box opens

  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/^f\d+\.png$/.test(f)) fs.rmSync(path.join(OUT, f));
  let n = 0;
  const shot = async () => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, ps);
    fs.writeFileSync(path.join(OUT, `f${String(n++).padStart(3, '0')}.png`), Buffer.from(data, 'base64'));
  };
  await shot(); // the ask box, as the user first sees it

  const select = process.env.SELECT || '';
  if (process.env.ASK != null) {
    await pageEval(`window.__stickyPage.test.ask(${JSON.stringify(process.env.ASK)}, { select: ${JSON.stringify(select)} })`);
  } else {
    const script = process.env.SCRIPT ? fs.readFileSync(process.env.SCRIPT, 'utf8') : DEFAULT_SCRIPT;
    await pageEval('window.__stickyPage.test.closeAsk()');
    await pageEval(`window.__stickyPage.test.playText(${JSON.stringify(script)}, { select: ${JSON.stringify(select)} })`);
  }
  const t0 = Date.now();
  let wasPlaying = false, doneAt = 0;
  while (Date.now() - t0 < TOTAL) {
    const tick = Date.now();
    await shot();
    const st = await pageEval('window.__stickyPage.test.state()');
    if (st.playing) wasPlaying = true;
    if (wasPlaying && !st.playing && !doneAt) doneAt = Date.now();
    if (doneAt && Date.now() - doneAt > 1500) break;
    await sleep(Math.max(0, EVERY - (Date.now() - tick)));
  }
  console.log(`saved ${n} frames to ${OUT} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  cleanup();
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
