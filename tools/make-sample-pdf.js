// Builds a 2-page sample PDF ("How DNS works") for trying the reader stage:
//   npx electron tools/make-sample-pdf.js        → shots/sample.pdf
// It prints an inline HTML page with Electron's printToPDF, so the PDF has real,
// selectable text (what the reader's quote matcher needs). The quotes in
// reader/demo-lines.txt match this text.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'shots');
const OUT = path.join(OUT_DIR, 'sample.pdf');

const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 24mm 22mm; }
  body { font-family: Georgia, 'Times New Roman', serif; font-size: 13pt; line-height: 1.55; color: #111; }
  h1 { font-size: 26pt; margin: 0 0 14pt; }
  h2 { font-size: 17pt; margin: 18pt 0 6pt; }
  p { margin: 0 0 11pt; }
  .page { break-after: page; }
</style></head><body>
<div class="page">
  <h1>How DNS Works</h1>
  <p>The Domain Name System, or DNS, is the phonebook of the internet. Computers talk to each other using numbers called IP addresses, but people prefer to remember names like example.com.</p>
  <h2>Step one: ask for help</h2>
  <p>When you type a name into your browser, your computer asks a resolver for help. The resolver is a helper server that looks up the number for you.</p>
  <p>The resolver first checks its cache. A cache is a small memory of answers it has found recently, so it can reply very quickly.</p>
</div>
<div>
  <h2>Step two: asking the authoritative server</h2>
  <p>If the answer is not in the cache, the resolver asks the root server, then the top-level domain server, and finally the authoritative server for the site.</p>
  <p>The authoritative server knows the real address of the website. It sends the number back, and the resolver passes it to your browser.</p>
  <h2>Step three: connect</h2>
  <p>Your browser can now connect to the website using that number. This whole trip usually takes less than a tenth of a second.</p>
</div>
</body></html>`;

app.whenReady().then(async () => {
  if (app.dock) app.dock.hide();
  const w = new BrowserWindow({ show: false });
  try {
    await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(HTML)}`);
    const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(OUT, pdf);
    console.log('wrote', OUT, `(${pdf.length} bytes)`);
  } catch (err) {
    console.error('could not make the sample PDF:', err);
    process.exitCode = 1;
  }
  app.quit();
});
