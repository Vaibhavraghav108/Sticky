// Page mode connection (§3.8o): a tiny WebSocket server on 127.0.0.1 that the browser
// extension talks to. Hand-rolled (RFC 6455 text frames, ~100 lines) so the app needs no
// new npm dependency; Node has a WebSocket client but no server.
//
// Security: listens on loopback only; a connection must present the pairing code
// (?token=…, compared in constant time) and come from a browser extension (or from a
// non-browser local client, which has no Origin); web pages are refused, so a site you
// visit can't drive the app. The code lives in <userData>/page-token.txt.
//
// Protocol (JSON text messages):
//   extension → app  {type:'hello'} | {type:'explain', question, selection, title, url, blocks, visible} | {type:'cancel'}
//   app → extension  {type:'hello', tier, depth} | {type:'start'|'line'|'end'|'error', id, line?, message?}

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 2 * 1024 * 1024;
const DEFAULT_PORT = 47213;
const TOKEN_RE = /^[0-9a-f]{4}(?:-[0-9a-f]{4}){5}$/;

function loadOrCreateToken(dir) {
  const file = path.join(dir, 'page-token.txt');
  try {
    const t = fs.readFileSync(file, 'utf8').trim();
    if (TOKEN_RE.test(t)) return t;
  } catch {}
  const t = crypto.randomBytes(12).toString('hex').match(/.{4}/g).join('-'); // 96 bits
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, t + '\n', { mode: 0o600 });
  return t;
}

class Conn {
  constructor(socket, onMessage, onClose) {
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.frags = null;
    this.open = true;
    this.onMessage = onMessage;
    socket.setNoDelay(true);
    socket.on('data', (d) => this.onData(d));
    socket.on('close', () => { this.open = false; onClose?.(this); });
    socket.on('error', () => {});
  }

  onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0, op = b[0] & 0x0f, masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      if (!masked || len > MAX_MESSAGE) return this.close(1002); // clients must mask
      if (b.length < off + 4 + len) return;
      const mask = b.subarray(off, off + 4);
      const data = Buffer.from(b.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = b.subarray(off + 4 + len);
      if (op === 0x8) return this.close(1000);
      if (op === 0x9) { this.frame(0xa, data); continue; }
      if (op === 0xa || op === 0x2) continue;
      if (op === 0x1) this.frags = [data];
      else if (op === 0x0 && this.frags) this.frags.push(data);
      else continue;
      if (fin) {
        const text = Buffer.concat(this.frags).toString('utf8');
        this.frags = null;
        let msg;
        try { msg = JSON.parse(text); } catch { continue; }
        try { this.onMessage(this, msg); } catch (err) { console.warn('[page-bridge] handler:', err?.message || err); }
      }
    }
  }

  frame(op, payload) {
    if (!this.open) return;
    const n = payload.length;
    const head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
    if (n >= 126 && n < 65536) { head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(n, 2); }
    else if (n >= 65536) { head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
    this.socket.write(Buffer.concat([head, payload]));
  }

  send(obj) { this.frame(0x1, Buffer.from(JSON.stringify(obj))); }

  close(code = 1000) {
    if (!this.open) return;
    const p = Buffer.alloc(2);
    p.writeUInt16BE(code);
    this.frame(0x8, p);
    this.open = false;
    this.socket.end();
  }
}

/**
 * @param {{ port?: number, token: string, onMessage: (conn: Conn, msg: object) => void, onClose?: (conn: Conn) => void }} opts
 * @returns {Promise<http.Server>}
 */
function startPageBridge({ port = DEFAULT_PORT, token, onMessage, onClose }) {
  const want = Buffer.from(token);
  const server = http.createServer((_req, res) => { res.writeHead(426, { 'content-type': 'text/plain' }); res.end('upgrade required\n'); });
  server.on('upgrade', (req, socket) => {
    const refuse = (code, why) => { socket.end(`HTTP/1.1 ${code} ${why}\r\nConnection: close\r\n\r\n`); };
    let u;
    try { u = new URL(req.url, 'http://127.0.0.1'); } catch { return refuse(400, 'Bad Request'); }
    const origin = String(req.headers.origin || '');
    if (origin && !/^(chrome-extension|moz-extension|safari-web-extension):\/\//.test(origin)) return refuse(403, 'Forbidden');
    const got = Buffer.from(u.searchParams.get('token') || '');
    if (u.pathname !== '/page' || got.length !== want.length || !crypto.timingSafeEqual(got, want)) return refuse(401, 'Unauthorized');
    const key = req.headers['sec-websocket-key'];
    if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') return refuse(400, 'Bad Request');
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    new Conn(socket, onMessage, onClose);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(server); });
  });
}

// The app's side: wire the bridge to a PageBrain. getSettings() → { tier, depth }.
function attachPageMode({ dataDir, workDir, port = DEFAULT_PORT, getSettings, PageBrain, log = console.log }) {
  const token = loadOrCreateToken(dataDir);
  const brain = new PageBrain(dataDir, { workDir });
  let owner = null; // the connection whose lesson is running
  const ready = startPageBridge({
    port,
    token,
    onMessage(conn, msg) {
      const { tier = 'fast', depth = 'simple' } = getSettings() || {};
      if (msg.type === 'hello') conn.send({ type: 'hello', app: 'stickman-tutor', tier, depth });
      else if (msg.type === 'explain') {
        owner = conn;
        brain.explain(msg, { tier, depth: msg.depth || depth }, (ev) => conn.send(ev)).catch((err) => conn.send({ type: 'error', message: String(err?.message || err) }));
      } else if (msg.type === 'cancel' && owner === conn) { brain.cancel(); owner = null; }
    },
    onClose(conn) { if (owner === conn) { brain.cancel(); owner = null; } },
  }).then((server) => { log(`[page-bridge] page mode listening on 127.0.0.1:${port}`); return server; })
    .catch((err) => { log(`[page-bridge] could not start on port ${port}: ${err.message}`); return null; });
  return { token, brain, ready };
}

module.exports = { startPageBridge, attachPageMode, loadOrCreateToken, DEFAULT_PORT };
