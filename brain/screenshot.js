// A screenshot of the user's screen, for "explain my screen" and "circle it" (desktop app).
//
// Linux (GNOME on Wayland): the desktop portal's Screenshot call (org.freedesktop.portal.Screenshot,
// interactive=false), measured ~0.5 s (the first call of a session ~3 s). Electron's own
// desktopCapturer also works there but took 4-6 s every time (it starts a PipeWire screen cast).
// The portal writes a PNG into ~/Pictures; we read it and delete that one file at once.
// macOS / Windows (or when the portal fails): desktopCapturer (macOS asks for Screen Recording).
//
// Returns { img: nativeImage (full resolution), bounds: display bounds in DIP, workArea, ms, via }.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

// The portal answers with a signal on a request object; python3-gi ships with GNOME, so a
// few lines of Python are the simplest D-Bus client (no npm dependency).
const PORTAL_PY = `
import sys, time
from gi.repository import Gio, GLib
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
loop = GLib.MainLoop()
out = {}
tok = 'sticky%d' % int(time.time() * 1000)
sender = bus.get_unique_name()[1:].replace('.', '_')
path = '/org/freedesktop/portal/desktop/request/%s/%s' % (sender, tok)
def on(conn, s, p, iface, sig, params):
    code, r = params.unpack()
    out['code'] = code
    out['uri'] = r.get('uri', '')
    loop.quit()
bus.signal_subscribe(None, 'org.freedesktop.portal.Request', 'Response', path, None, 0, on)
bus.call_sync('org.freedesktop.portal.Desktop', '/org/freedesktop/portal/desktop', 'org.freedesktop.portal.Screenshot', 'Screenshot',
  GLib.Variant('(sa{sv})', ('', {'handle_token': GLib.Variant('s', tok), 'interactive': GLib.Variant('b', False)})), None, 0, 15000, None)
GLib.timeout_add(15000, loop.quit)
loop.run()
print('%s %s' % (out.get('code', 9), out.get('uri', '')))
`;

// The system Python, not whichever python3 is first on PATH: launched from a terminal with a
// virtual environment active (the repo's myenv), PATH's python3 has no `gi` module, the portal
// call died, and the desktopCapturer fallback asked to "Share screen" on every Circle.
const SYSTEM_PYTHON = ['/usr/bin/python3', '/bin/python3'].find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || 'python3';

function portalShot() {
  return new Promise((resolve, reject) => {
    execFile(SYSTEM_PYTHON, ['-I', '-c', PORTAL_PY], { timeout: 17000 }, (err, stdout) => {
      if (err) return reject(new Error(`portal: ${err.message.slice(0, 120)}`));
      const [code, uri] = String(stdout).trim().split(/\s+/);
      if (code !== '0' || !uri) return reject(new Error(code === '1' ? 'screenshot not allowed' : `portal answered ${code}`));
      let file;
      try { file = decodeURIComponent(new URL(uri).pathname); } catch { return reject(new Error('portal: bad uri')); }
      // Only ever touch the file the portal just made for us: a PNG in the user's home, fresh.
      const home = os.homedir();
      const ok = path.isAbsolute(file) && file.startsWith(home + path.sep) && /\.png$/i.test(file);
      if (!ok) return reject(new Error('portal: unexpected file'));
      let buf;
      try {
        const st = fs.statSync(file);
        if (Date.now() - st.mtimeMs > 20000) return reject(new Error('portal: stale file'));
        buf = fs.readFileSync(file);
      } catch (e) { return reject(new Error(`portal: ${e.message}`)); }
      try { fs.unlinkSync(file); } catch { /* the portal's temp file is already gone */ }
      resolve(buf);
    });
  });
}

async function captureScreen() {
  const { screen, nativeImage, desktopCapturer } = require('electron');
  const t0 = Date.now();
  const disp = screen.getPrimaryDisplay();
  const base = { bounds: disp.bounds, workArea: disp.workArea };
  if (process.platform === 'linux') {
    try {
      const img = nativeImage.createFromBuffer(await portalShot());
      if (!img.isEmpty()) return { ...base, img, ms: Date.now() - t0, via: 'portal' };
    } catch (e) { console.log('[screen] portal failed, trying desktopCapturer:', e.message); }
  }
  const sf = disp.scaleFactor || 1;
  const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(disp.bounds.width * sf), height: Math.round(disp.bounds.height * sf) } });
  const src = srcs.find((s) => String(s.display_id) === String(disp.id)) || srcs[0];
  if (!src || src.thumbnail.isEmpty()) throw new Error('could not take a screenshot');
  return { ...base, img: src.thumbnail, ms: Date.now() - t0, via: 'capturer' };
}

// What goes to Claude: the whole screen, or the part the user circled (area = overlay
// coordinates, i.e. DIP relative to the work area), as a JPEG at most 1280 px on its long side.
// map = where the sent image sits in overlay coordinates, so px:x,y can be drawn back.
// Height is capped too: a tall circle (700x2000) went out whole, and Claude shrinks anything over
// 1568 px itself, so the model's px:x,y no longer matched sentW/sentH. Not smaller than 1280:
// 1000 px would save ~500 image tokens (~$0.003 a circle) but makes small text and code harder to read.
function prepareShot(shot, area = null, { displays = null, maxSide = 1280 } = {}) {
  const size = shot.img.getSize();
  // The portal captures the whole desktop (every monitor); desktopCapturer gives the primary
  // display. With several monitors the image's origin is the union's top-left corner.
  let bounds = shot.bounds;
  if (shot.via === 'portal' && Array.isArray(displays) && displays.length > 1) {
    const x0 = Math.min(...displays.map((d) => d.bounds.x)), y0 = Math.min(...displays.map((d) => d.bounds.y));
    const x1 = Math.max(...displays.map((d) => d.bounds.x + d.bounds.width)), y1 = Math.max(...displays.map((d) => d.bounds.y + d.bounds.height));
    if (Math.abs(size.width / size.height - (x1 - x0) / (y1 - y0)) < 0.02) bounds = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  const k = size.width / bounds.width; // image px per DIP
  const offX = shot.workArea.x - bounds.x, offY = shot.workArea.y - bounds.y;
  let img = shot.img;
  let map = { x: -offX, y: -offY, w: bounds.width, h: bounds.height };
  if (area) {
    const x = Math.max(0, Math.round((area.x + offX) * k)), y = Math.max(0, Math.round((area.y + offY) * k));
    const w = Math.min(size.width - x, Math.round(area.w * k)), h = Math.min(size.height - y, Math.round(area.h * k));
    if (w < 8 || h < 8) throw new Error('the circled part is too small');
    img = img.crop({ x, y, width: w, height: h });
    map = { x: x / k - offX, y: y / k - offY, w: w / k, h: h / k };
  }
  return encodeShot(img, map, !!area, maxSide);
}

// A picture the user gave us (their own screenshot), shown on the overlay at `rect`: all of it
// goes, and the AI's px:x,y map onto where it is shown.
function preparePicture(img, rect, { maxSide = 1280 } = {}) {
  return encodeShot(img, { x: rect.x, y: rect.y, w: rect.w, h: rect.h }, true, maxSide);
}

function encodeShot(img, map, area, maxSide) {
  const s = img.getSize();
  if (Math.max(s.width, s.height) > maxSide) img = img.resize(s.width >= s.height ? { width: maxSide, quality: 'good' } : { height: maxSide, quality: 'good' });
  const out = img.getSize();
  const data = img.toJPEG(82).toString('base64');
  // The same pixels, raw, for snapping marks and flows onto the real thing (brain/snap.js).
  // They stay on this computer: only `data` (the JPEG) goes to the model.
  let pixels = null;
  try { const bmp = img.toBitmap(); if (bmp.length === out.width * out.height * 4) pixels = { data: bmp, w: out.width, h: out.height }; } catch { /* no raw pixels: Circle snapping is skipped for this image */ }
  return { data, mediaType: 'image/jpeg', w: out.width, h: out.height, area, pixels, map: { ...map, sentW: out.width, sentH: out.height } };
}

module.exports = { captureScreen, prepareShot, preparePicture };
