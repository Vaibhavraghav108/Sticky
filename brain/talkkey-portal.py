# Hold-to-talk key on Linux Wayland, through the desktop's GlobalShortcuts portal
# (org.freedesktop.portal.GlobalShortcuts). The portal reports the key going down (Activated,
# repeated while held) and up (Deactivated) whichever app is focused; an X11 key hook only sees
# keys while an X11 window is focused. Run by brain/talkkey.js with the system python3 (python3-gi
# ships with GNOME). argv[1]: the app id (a .desktop file of that name must exist), argv[2]: the
# preferred trigger, e.g. CTRL+ALT+v (the desktop asks the user once, and may give another key).
# Prints one JSON object per line: {"type":"ready","trigger":...} | {"type":"down"} | {"type":"up"}
# | {"type":"error","message":...}. Or argv[2]: a JSON list of shortcuts, [{"id","trigger",
# "description"}] (brain/portalkeys.js: the app's keys, and Esc while something plays); every
# message then says which one ("id"). Stops when stdin closes (the app quit).
import json, random, sys, threading
from gi.repository import Gio, GLib

APP_ID, TRIGGER = sys.argv[1], sys.argv[2]
KEYS = json.loads(TRIGGER) if TRIGGER.startswith('[') else [{'id': 'talk', 'trigger': TRIGGER, 'description': 'Hold to talk to the stickman'}]
IDS = [k['id'] for k in KEYS]
P, O = 'org.freedesktop.portal.Desktop', '/org/freedesktop/portal/desktop'
I = 'org.freedesktop.portal.GlobalShortcuts'
loop = GLib.MainLoop()


def say(**m):
    print(json.dumps(m), flush=True)


def fail(msg):
    say(type='error', message=str(msg))
    loop.quit()


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
sender = bus.get_unique_name()[1:].replace('.', '_')
session = {}


def request(method, args_fmt, args, on_done):
    """Call a portal method that answers with a Response signal on a request object."""
    token = 'sticky%d' % random.randint(0, 1 << 30)
    path = '/org/freedesktop/portal/desktop/request/%s/%s' % (sender, token)

    def on_response(_c, _s, _p, _i, _sig, params, *_a):
        code, results = params.unpack()
        if code != 0:
            fail('%s was refused (%d)' % (method, code))
        else:
            on_done(results)

    bus.signal_subscribe(P, 'org.freedesktop.portal.Request', 'Response', path, None, 0, on_response)
    args[-1]['handle_token'] = GLib.Variant('s', token)
    bus.call_sync(P, O, I, method, GLib.Variant(args_fmt, tuple(args)), None, 0, -1, None)


def on_bound(results):
    shortcuts = results.get('shortcuts') or []
    triggers = {s[0]: s[1].get('trigger_description', '') for s in shortcuts}
    say(type='ready', trigger=next(iter(triggers.values()), ''), triggers=triggers)


def on_created(results):
    session['handle'] = results['session_handle']
    request('BindShortcuts', '(oa(sa{sv})sa{sv})', [
        session['handle'],
        [(k['id'], {
            'description': GLib.Variant('s', k['description']),
            'preferred_trigger': GLib.Variant('s', k['trigger']),
        }) for k in KEYS],
        '', {}], on_bound)


def on_key(_c, _s, _p, _i, sig, params, *_a):
    handle, shortcut_id = params.unpack()[0:2]
    if handle == session.get('handle') and shortcut_id in IDS:
        say(type='down' if sig == 'Activated' else 'up', id=shortcut_id)


def watch_stdin():
    # The parent closes our stdin when it stops (or dies): leave then.
    try:
        sys.stdin.read()
    finally:
        GLib.idle_add(loop.quit)


try:
    # Unsandboxed apps must say who they are before using a portal (xdg-desktop-portal 1.19+).
    try:
        bus.call_sync(P, O, 'org.freedesktop.host.portal.Registry', 'Register',
                      GLib.Variant('(sa{sv})', (APP_ID, {})), None, 0, -1, None)
    except GLib.Error as e:
        if 'UnknownMethod' not in str(e) and 'UnknownInterface' not in str(e):
            raise
    # Sender None: matched on the interface and path, as in the GNOME 50 test that saw the
    # signals (2026-12-06); the session handle check in on_key keeps other apps' keys out.
    bus.signal_subscribe(None, I, 'Activated', O, None, 0, on_key)
    bus.signal_subscribe(None, I, 'Deactivated', O, None, 0, on_key)
    request('CreateSession', '(a{sv})', [{'session_handle_token': GLib.Variant('s', 'sticky' if IDS == ['talk'] else 'sticky_' + IDS[0])}], on_created)
except Exception as e:  # no portal, no GlobalShortcuts, refused...
    fail(e)
else:
    threading.Thread(target=watch_stdin, daemon=True).start()
    loop.run()
