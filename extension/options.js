const DEFAULTS = { token: '', port: 47213 };
const $ = (id) => document.getElementById(id);
const status = (text, cls = '') => { $('status').textContent = text; $('status').className = cls; };

chrome.storage.local.get(DEFAULTS).then(({ token, port }) => {
  $('token').value = token;
  $('port').value = port;
});

async function save() {
  const token = $('token').value.trim().toLowerCase();
  const port = Number($('port').value) || DEFAULTS.port;
  await chrome.storage.local.set({ token, port });
  return { token, port };
}

$('save').addEventListener('click', async () => {
  await save();
  status('Saved. Testing…');
  test();
});
$('test').addEventListener('click', async () => { await save(); test(); });

async function test() {
  const { token, port } = await chrome.storage.local.get(DEFAULTS);
  if (!token) return status('Paste the pairing code first.', 'bad');
  let done = false;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/page?token=${encodeURIComponent(token)}`);
  const fail = (why) => { if (!done) { done = true; status(why, 'bad'); } };
  const timer = setTimeout(() => { fail('No answer from the app. Is it running?'); try { ws.close(); } catch {} }, 4000);
  ws.onopen = () => ws.send(JSON.stringify({ type: 'hello' }));
  ws.onmessage = (e) => {
    clearTimeout(timer);
    let m = {};
    try { m = JSON.parse(e.data); } catch {}
    if (m.type === 'hello') { done = true; status(`Connected to the Stickman app (${m.tier === 'best' ? 'Opus' : m.tier === 'smart' ? 'Sonnet' : 'Haiku'}, ${m.depth || 'simple'}). Ready!`, 'ok'); }
    ws.close();
  };
  ws.onclose = (e) => { clearTimeout(timer); fail(e.code === 1006 ? 'The app refused the code, or it is not running. Check both.' : `Closed (${e.code}).`); };
}
