// Renders the test fixture pages (tools/fixtures/*.html) to PNG "screens" for
// tools/test-scenarios.js: Circle it tests use them instead of the real screen
// (SHOT_SCREENSHOT), so a test never captures what is really on the owner's desktop.
//
//   env -u ELECTRON_RUN_AS_NODE npx electron tools/render-fixtures.js [--no-sandbox]
// → shots/fixtures/<name>.png at 1920x1080

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, 'fixtures');
const OUT = path.join(__dirname, '..', 'shots', 'fixtures');

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ width: 1920, height: 1080, show: false, useContentSize: true, webPreferences: { offscreen: true, javascript: false } });
  for (const f of fs.readdirSync(SRC).filter((n) => n.endsWith('.html')).sort()) {
    await win.loadFile(path.join(SRC, f));
    await new Promise((r) => setTimeout(r, 400));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, f.replace(/\.html$/, '.png')), img.toPNG());
    console.log('rendered', f, JSON.stringify(img.getSize()));
  }
  app.quit();
});
