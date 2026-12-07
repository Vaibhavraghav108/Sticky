#!/usr/bin/python3
"""Spike for glide-to-ask guidance (not part of the app): capture ONE window on GNOME Wayland.

Asks the ScreenCast portal for a single window (the desktop shows its picker), then grabs frames
of only that window from the PipeWire stream: one now, then one every few seconds, so a click in
that window shows up in the next frame. persist_mode=2 returns a restore token; run again with
--restore and the same window comes back without the picker (if the desktop allows it).

Nothing is sent anywhere. Frames and a report go to OUT (default <tmp>/sticky-window-spike).

  /usr/bin/python3 tools/spike-window.py [--restore] [--frames 4] [--every 3]

Run with the system python3 (it has gi and GStreamer), not myenv.
"""
import json, os, sys, tempfile, time
import gi
gi.require_version('Gst', '1.0')
from gi.repository import Gio, GLib, Gst

OUT = os.environ.get('SPIKE_OUT') or os.path.join(tempfile.gettempdir(), 'sticky-window-spike')
TOKEN_FILE = os.path.join(OUT, 'restore-token')
args = sys.argv[1:]
FRAMES = int(args[args.index('--frames') + 1]) if '--frames' in args else 4
EVERY = float(args[args.index('--every') + 1]) if '--every' in args else 3.0
os.makedirs(OUT, exist_ok=True)

bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
sender = bus.get_unique_name()[1:].replace('.', '_')
PORTAL, OBJ, SC = 'org.freedesktop.portal.Desktop', '/org/freedesktop/portal/desktop', 'org.freedesktop.portal.ScreenCast'
n = [0]

def request(method, sig, args_in, opts, timeout=120):
    """Call a portal method and wait for its Response signal. -> (code, results)"""
    n[0] += 1
    tok = 'stickywin%d_%d' % (os.getpid(), n[0])
    path = '/org/freedesktop/portal/desktop/request/%s/%s' % (sender, tok)
    loop, out = GLib.MainLoop(), {}
    def on(conn, s, p, iface, signal, params):
        out['code'], out['r'] = params.unpack()
        loop.quit()
    sub = bus.signal_subscribe(None, 'org.freedesktop.portal.Request', 'Response', path, None, 0, on)
    opts = dict(opts, handle_token=GLib.Variant('s', tok))
    bus.call_sync(PORTAL, OBJ, SC, method, GLib.Variant(sig, (*args_in, opts)), None, 0, -1, None)
    GLib.timeout_add_seconds(timeout, loop.quit)
    loop.run()
    bus.signal_unsubscribe(sub)
    return out.get('code', 9), out.get('r', {})

report = {'restore': '--restore' in args}
t0 = time.time()
code, r = request('CreateSession', '(a{sv})', (), {'session_handle_token': GLib.Variant('s', 'stickysess%d' % os.getpid())})
if code != 0: sys.exit('CreateSession failed: %s' % code)
session = r['session_handle']
sel = {
    'types': GLib.Variant('u', 2),          # WINDOW only
    'multiple': GLib.Variant('b', False),
    'cursor_mode': GLib.Variant('u', 1),    # hidden: the cursor is not in the frames
    'persist_mode': GLib.Variant('u', 2),   # remember the choice until revoked
}
if '--restore' in args and os.path.exists(TOKEN_FILE):
    sel['restore_token'] = GLib.Variant('s', open(TOKEN_FILE).read().strip())
code, r = request('SelectSources', '(oa{sv})', (session,), sel)
if code != 0: sys.exit('SelectSources failed: %s' % code)
t_pick = time.time()
code, r = request('Start', '(osa{sv})', (session, ''), {})
if code != 0: sys.exit('Start refused or cancelled: %s' % code)
report['pickSeconds'] = round(time.time() - t_pick, 2)
streams = r.get('streams', [])
if not streams: sys.exit('no stream')
node, props = streams[0]
report['stream'] = {'node': node, **{k: (list(v) if isinstance(v, tuple) else v) for k, v in props.items()}}
if 'restore_token' in r:
    open(TOKEN_FILE, 'w').write(r['restore_token'])
    report['gotRestoreToken'] = True
fdlist = Gio.UnixFDList.new()
res, fds = bus.call_with_unix_fd_list_sync(PORTAL, OBJ, SC, 'OpenPipeWireRemote', GLib.Variant('(oa{sv})', (session, {})), None, 0, -1, fdlist, None)
fd = fds.get(res.unpack()[0])

# Frames: the stream runs; each snapshot takes the latest frame from an appsink.
Gst.init(None)
pipe = Gst.parse_launch('pipewiresrc fd=%d path=%d always-copy=true ! videoconvert ! video/x-raw,format=RGB ! appsink name=sink max-buffers=1 drop=true sync=false' % (fd, node))
sink = pipe.get_by_name('sink')
pipe.set_state(Gst.State.PLAYING)
report['frames'] = []
for i in range(FRAMES):
    if i: time.sleep(EVERY)
    ts = time.time()
    sample = sink.emit('try-pull-sample', 5 * Gst.SECOND)
    if not sample:
        report['frames'].append({'i': i, 'error': 'no frame in 5 s'}); continue
    caps = sample.get_caps().get_structure(0)
    w, h = caps.get_value('width'), caps.get_value('height')
    buf = sample.get_buffer()
    ok, info = buf.map(Gst.MapFlags.READ)
    data = bytes(info.data); buf.unmap(info)
    # Save as PNG through GdkPixbuf-free raw → PPM (no extra modules); convert later if needed.
    stride = len(data) // h
    with open(os.path.join(OUT, 'frame-%d.ppm' % i), 'wb') as f:
        f.write(b'P6 %d %d 255\n' % (w, h))
        for row in range(h): f.write(data[row * stride: row * stride + w * 3])
    report['frames'].append({'i': i, 'w': w, 'h': h, 'ms': round((time.time() - ts) * 1000), 'atS': round(time.time() - t0, 2)})
    print('[window] frame %d %dx%d' % (i, w, h), flush=True)
pipe.set_state(Gst.State.NULL)
bus.call_sync(PORTAL, session, 'org.freedesktop.portal.Session', 'Close', None, None, 0, -1, None)
json.dump(report, open(os.path.join(OUT, 'report.json'), 'w'), indent=2)
print(json.dumps(report), flush=True)
