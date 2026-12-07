// Check of Linux click-through while the screen is dimmed (I-136), on the real window system:
// a see-through overlay shaped to its whole area (as Sticky is while dimmed) must keep its drawing
// shape but take the mouse only where brain/pass-through.js says the cursor is over something of
// Sticky's. Reads the overlay's X11 BOUNDING (drawing) and INPUT shapes back (python3 + libXext, X11 or
// XWayland) after each step. No fake input: XTest does not move the pointer on GNOME XWayland, and
// this never clicks anything.
//
//   env -u ELECTRON_RUN_AS_NODE npx electron tools/test-clickthrough.js --ozone-platform=x11 --no-sandbox
//
// Prints one line per case and exits 0 when every case is as expected.
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const { shouldIgnore } = require('../brain/pass-through');

const AREA = { x: 140, y: 140, width: 500, height: 300 };
const SHAPES = `
import ctypes, sys
X = ctypes.cdll.LoadLibrary('libX11.so.6'); E = ctypes.cdll.LoadLibrary('libXext.so.6')
X.XOpenDisplay.restype = ctypes.c_void_p
class R(ctypes.Structure): _fields_ = [('x', ctypes.c_short), ('y', ctypes.c_short), ('w', ctypes.c_ushort), ('h', ctypes.c_ushort)]
E.XShapeGetRectangles.restype = ctypes.POINTER(R)
E.XShapeGetRectangles.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int)]
d = X.XOpenDisplay(None)
if not d: sys.exit('no display')
w = int(sys.argv[1]); out = []
for kind in (0, 2):  # ShapeBounding, ShapeInput
    n, o = ctypes.c_int(), ctypes.c_int()
    rs = E.XShapeGetRectangles(d, w, kind, ctypes.byref(n), ctypes.byref(o))
    area = sum(rs[i].w * rs[i].h for i in range(n.value))
    out.append(f'{n.value}:{area}')
print(' '.join(out))
`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const overlay = new BrowserWindow({ ...AREA, frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, focusable: false, hasShadow: false, show: true });
  await overlay.loadURL('data:text/html,<body style="margin:0;background:rgba(16,18,24,0.45)"></body>');
  await sleep(500);
  const xid = overlay.getNativeWindowHandle().readUInt32LE(0);
  const full = AREA.width * AREA.height;
  const shapes = async () => { await sleep(250); const [b, i] = execFileSync('python3', ['-c', SHAPES, String(xid)]).toString().trim().split(' ');
    // The X server sends a click to a window only inside BOTH its bounding (drawing) and input
    // regions. Chromium leaves the input region as the whole window (raw ${full}) and, ignoring
    // the mouse, makes it one 1x1 pixel; so the region that takes clicks is the drawing shape or nothing.
    const draw = +b.split(':')[1], raw = +i.split(':')[1];
    if (raw !== full && raw > 1) console.log(`note: unexpected raw input region ${raw}`);
    return { draw, input: raw <= 1 ? 0 : Math.min(draw, raw) }; };
    const cases = [];
  const check = (what, got, want) => cases.push([what, `draw ${got.draw}, input ${got.input}`, `draw ${want.draw}, input ${want.input}`, got.draw === want.draw && got.input === want.input]);

  overlay.setShape([{ x: 0, y: 0, width: AREA.width, height: AREA.height }]); // drawn everywhere (a dim)
  check('dimmed, cursor over a Sticky thing: takes the mouse', await shapes(), { draw: full, input: full });
  const hit = [{ x: 0, y: 0, width: 100, height: 100 }];
  const b = overlay.getBounds();
  const away = shouldIgnore(hit, { x: b.x + 300, y: b.y + 200 }, b);
  overlay.setIgnoreMouseEvents(away);
  check(`cursor away from it (ignore=${away}): mouse goes through, dim still drawn`, await shapes(), { draw: full, input: 0 });
  overlay.setShape([{ x: 0, y: 0, width: AREA.width, height: AREA.height - 4 }]);
  check('new shape while letting through: still through', await shapes(), { draw: AREA.width * (AREA.height - 4), input: 0 });
  const over = shouldIgnore(hit, { x: b.x + 50, y: b.y + 50 }, b);
  overlay.setIgnoreMouseEvents(over);
  check(`cursor back over it (ignore=${over}): takes the mouse again`, await shapes(), { draw: AREA.width * (AREA.height - 4), input: AREA.width * (AREA.height - 4) });
  // The dim ends: the shape shrinks to Sticky's things and only they take the mouse (as before I-136).
  overlay.setIgnoreMouseEvents(true); overlay.setIgnoreMouseEvents(false);
  overlay.setShape([{ x: 0, y: 0, width: 100, height: 100 }]);
  check('dim over, small shape after letting through: input is only the shape', await shapes(), { draw: 10000, input: 10000 });
  let ok = true;
  for (const [what, got, want, pass] of cases) { ok &&= pass; console.log(`${pass ? 'PASS' : 'FAIL'} ${what}: ${got} (want ${want})`); }
  app.exit(ok ? 0 : 1);
});
