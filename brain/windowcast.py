#!/usr/bin/python3
"""Guidance (glide to ask, D-030): stream ONE window the user picked, for brain/windowcast.js.

Run with the system python3 (gi + GStreamer). Usage: windowcast.py <restore-token-file>

The ScreenCast portal shows the desktop's picker (types=WINDOW) unless the token file holds a
token from an earlier pick (persist_mode=2: remembered until the user revokes it). Frames come
from the PipeWire stream through GStreamer; only the latest is kept (PipeWire sends a frame only
when the window changes, so waiting for a "new" one could wait forever).

stdout, one JSON object per line:
  {"type":"ready","w":..,"h":..}      the stream runs
  {"type":"change","frac":..,"act":[[x0,y0,x1,y1,cells],..],"base":[..],"nb":..}
                                      something really changed (not a blinking caret): frac is the
                                      share of grid cells that changed since the last look, act
                                      their boxes (window px), base the boxes that differ from the
                                      frame taken with the last "shot", nb how many cells (<=10/s)
  {"type":"shot","path":..,"w":..,"h":..}  the latest frame, raw BGRA rows, written to path
  {"type":"error","message":..}
stdin, one command per line: "shot <path>" | "stop"
"""
import json, os, sys, threading, time
# -I (from windowcast.js) leaves this folder off the path: add it, for changegrid.py only.
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import changegrid
import gi
gi.require_version('Gst', '1.0')
from gi.repository import Gio, GLib, Gst

token_file = sys.argv[1] if len(sys.argv) > 1 else ''
out_lock = threading.Lock()
def say(**m):
    with out_lock:
        sys.stdout.write(json.dumps(m) + '\n'); sys.stdout.flush()

bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
sender = bus.get_unique_name()[1:].replace('.', '_')
PORTAL, OBJ, SC = 'org.freedesktop.portal.Desktop', '/org/freedesktop/portal/desktop', 'org.freedesktop.portal.ScreenCast'
n = [0]

def request(method, sig, args_in, opts, timeout=180):
    n[0] += 1
    tok = 'stickyguide%d_%d' % (os.getpid(), n[0])
    path = '/org/freedesktop/portal/desktop/request/%s/%s' % (sender, tok)
    loop, out = GLib.MainLoop(), {}
    def on(conn, s, p, iface, signal, params):
        out['code'], out['r'] = params.unpack()
        loop.quit()
    sub = bus.signal_subscribe(None, 'org.freedesktop.portal.Request', 'Response', path, None, 0, on)
    bus.call_sync(PORTAL, OBJ, SC, method, GLib.Variant(sig, (*args_in, dict(opts, handle_token=GLib.Variant('s', tok)))), None, 0, -1, None)
    GLib.timeout_add_seconds(timeout, loop.quit)
    loop.run()
    bus.signal_unsubscribe(sub)
    return out.get('code', 9), out.get('r', {})

def fail(msg):
    say(type='error', message=msg)
    sys.exit(1)

code, r = request('CreateSession', '(a{sv})', (), {'session_handle_token': GLib.Variant('s', 'stickyguide%d' % os.getpid())})
if code != 0: fail('could not start screen sharing (%s)' % code)
session = r['session_handle']
sel = {'types': GLib.Variant('u', 2), 'multiple': GLib.Variant('b', False),
       'cursor_mode': GLib.Variant('u', 1), 'persist_mode': GLib.Variant('u', 2)}
try:
    tok = open(token_file).read().strip() if token_file else ''
    if tok: sel['restore_token'] = GLib.Variant('s', tok)
except OSError:
    pass
code, r = request('SelectSources', '(oa{sv})', (session,), sel)
if code != 0: fail('could not choose a window (%s)' % code)
sys.stderr.write('sources chosen\n'); sys.stderr.flush()
sys.stderr.write('waiting for the window to be picked (restore token: %s)\n' % ('yes' if 'restore_token' in sel else 'no')); sys.stderr.flush()
code, r = request('Start', '(osa{sv})', (session, ''), {})
if code == 1: fail('the window picker was closed without picking a window')
if code != 0: fail('no window was shared (%s)' % code)
streams = r.get('streams', [])
if not streams: fail('no window was shared')
if r.get('restore_token') and token_file:
    try:
        fd = os.open(token_file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        os.write(fd, r['restore_token'].encode()); os.close(fd)
    except OSError:
        pass
node = streams[0][0]
res, fds = bus.call_with_unix_fd_list_sync(PORTAL, OBJ, SC, 'OpenPipeWireRemote', GLib.Variant('(oa{sv})', (session, {})), None, 0, -1, Gio.UnixFDList.new(), None)
pw_fd = fds.get(res.unpack()[0])

Gst.init(None)
# Two branches: the full frame (kept, never copied, until a "shot" asks for it) and a grey grid of
# block averages for change detection (brain/changegrid.py). The leaky queues mean a slow branch
# only ever drops frames; it never holds the stream up.
pipe = Gst.parse_launch(
    'pipewiresrc fd=%d path=%d always-copy=true ! videoconvert ! video/x-raw,format=BGRA ! tee name=t '
    't. ! queue leaky=downstream max-size-buffers=1 ! appsink name=sink emit-signals=true max-buffers=1 drop=true sync=false '
    't. ! queue leaky=downstream max-size-buffers=1 ! %s ! appsink name=grid emit-signals=true max-buffers=1 drop=true sync=false'
    % (pw_fd, node, changegrid.scale_caps()))
sink, gridsink = pipe.get_by_name('sink'), pipe.get_by_name('grid')
state = {'sample': None, 'w': 0, 'h': 0, 'grid': None, 'fresh': False, 'ready': False}
detector = changegrid.Detector()
EVERY_MS = 100  # look at the newest grid at most 10 times a second (frames come only on change)

def on_sample(appsink):
    # Only a reference: copying a 9 MB frame on every repaint cost more than everything else.
    s = appsink.emit('pull-sample')
    if not s: return Gst.FlowReturn.OK
    st = s.get_caps().get_structure(0)
    state.update(sample=s, w=st.get_value('width'), h=st.get_value('height'))
    if not state['ready']:
        state['ready'] = True
        say(type='ready', w=state['w'], h=state['h'])
    return Gst.FlowReturn.OK

def on_grid(appsink):
    s = appsink.emit('pull-sample')
    if not s: return Gst.FlowReturn.OK
    buf = s.get_buffer()
    ok, info = buf.map(Gst.MapFlags.READ)
    if not ok: return Gst.FlowReturn.OK
    g = bytes(info.data); buf.unmap(info)
    if len(g) == changegrid.GW * changegrid.GH:  # GRAY8 rows of 240 are already 4-byte aligned
        state['grid'] = g; state['fresh'] = True
    return Gst.FlowReturn.OK

def evaluate():
    if state['fresh'] and state['w']:
        state['fresh'] = False
        ev = detector.feed(state['grid'], time.monotonic(), state['w'], state['h'])
        if ev: say(type='change', **ev)
    return True

sink.connect('new-sample', on_sample)
gridsink.connect('new-sample', on_grid)
pipe.set_state(Gst.State.PLAYING)

def frame_bytes():
    """(data, w, h) of the newest frame; the size comes from the same sample as the pixels."""
    s = state['sample']
    st = s.get_caps().get_structure(0)
    buf = s.get_buffer()
    ok, info = buf.map(Gst.MapFlags.READ)
    if not ok: raise OSError('frame not readable')
    try: return bytes(info.data), st.get_value('width'), st.get_value('height')
    finally: buf.unmap(info)

def commands():
    for line in sys.stdin:
        parts = line.strip().split(' ', 1)
        if parts[0] == 'stop': break
        if parts[0] == 'shot' and len(parts) == 2:
            if state['sample'] is None:
                say(type='error', message='no frame yet'); continue
            try:
                grid = state['grid']
                data, w, h = frame_bytes()
                stride = len(data) // h if h else 0
                fd = os.open(parts[1], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
                with os.fdopen(fd, 'wb') as f:
                    if stride == w * 4: f.write(data)
                    else:
                        for row in range(h): f.write(data[row * stride: row * stride + w * 4])
                if grid is not None: detector.set_base(grid)  # progress is measured from here on
                say(type='shot', path=parts[1], w=w, h=h)
            except OSError as e:
                say(type='error', message='frame not written: %s' % e)
    loop.quit()

loop = GLib.MainLoop()
threading.Thread(target=commands, daemon=True).start()
GLib.timeout_add(EVERY_MS, evaluate)  # also keeps the loop waking so a quit from the thread is seen
loop.run()
pipe.set_state(Gst.State.NULL)
try: bus.call_sync(PORTAL, session, 'org.freedesktop.portal.Session', 'Close', None, None, 0, -1, None)
except Exception: pass
