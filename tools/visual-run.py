#!/usr/bin/env python3
"""Replay a canned Circle script over a fixture and composite the frames (zero AI cost).

  python3 tools/visual-run.py <fixture> "<x,y,w,h in the 1920x1080 fixture>" <script.txt> [out-name] [--no-composite] [--glide]

--glide: the part is glided over (SHOT_GLIDE: a glowing trail for 1.5 s, then the lesson on it with
no outline) instead of circled (SHOT_CIRCLE).

Why scaling: Sticky resizes the fixture PNG to the work area of the machine, so a point in
the 1920x1080 page is at (x*W/1920, y*H/1080) in the overlay. Scripts here are written in
fixture pixels (px:/box= are relative to the circle) and scaled for the run. Set STICKY_WA=WxH
to override the work area (default: read from the first frame).
Output: shots/<out-name>/frame-NNN.png plus comp-NNN.png (frame over the fixture) and contact.png.
"""
import os, re, subprocess, sys, tempfile, glob
from PIL import Image

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if not a.startswith('--')]
fixture, circle, script = args[0], [float(v) for v in args[1].split(',')], args[2]
out = args[3] if len(args) > 3 else os.path.splitext(os.path.basename(script))[0]
outdir = os.path.join(root, 'shots', out)
W, H = (int(v) for v in os.environ.get('STICKY_WA', '1849x1164').split('x'))
sx, sy = W / 1920, H / 1080

def scale(m):
    x, y = float(m.group(2)), float(m.group(3))
    return f'{m.group(1)}{round(x*sx)},{round(y*sy)}'
def scale4(m):
    a = [float(v) for v in m.group(2).split(',')]
    return m.group(1) + '"' + ','.join(str(round(v*(sx if i % 2 == 0 else sy))) for i, v in enumerate(a)) + '"'
text = open(script).read()
text = re.sub(r'(box=)"([^"]+)"', scale4, text)
text = re.sub(r'(px:)(-?[\d.]+),(-?[\d.]+)', scale, text)
text = re.sub(r'(at=)(\d+),(\d+)', scale, text)
tmp = tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False); tmp.write(text); tmp.close()
c = f'{round(circle[0]*sx)},{round(circle[1]*sy)},{round(circle[2]*sx)},{round(circle[3]*sy)}'
env = dict(os.environ, SHOT_DIR=outdir, SHOT_SCREENSHOT=fixture, SHOT_SCRIPT=tmp.name,
           **{('SHOT_GLIDE' if '--glide' in sys.argv else 'SHOT_CIRCLE'): c},
           SHOT_TOTAL=os.environ.get('SHOT_TOTAL', '32000'), SHOT_EVERY=os.environ.get('SHOT_EVERY', '1500'),
           XDG_CONFIG_HOME=tempfile.mkdtemp())
env.pop('ELECTRON_RUN_AS_NODE', None)
for k in ('SHOT_ASK', 'SHOT_EXPLAIN', 'SHOT_SCREEN', 'SHOT_GLIDE' if '--glide' not in sys.argv else 'SHOT_CIRCLE'): env.pop(k, None)  # never a real AI call
r = subprocess.run(['npm', 'run', 'shot', '--', '--no-sandbox'], cwd=root, env=env, capture_output=True, text=True, timeout=300)
open(os.path.join(root, 'shots', out + '.log'), 'w').write(r.stdout + r.stderr)
frames = sorted(glob.glob(os.path.join(outdir, 'frame-*.png')))
if not frames: sys.exit('no frames; see shots/%s.log' % out)
fw, fh = Image.open(frames[0]).size
if (fw, fh) != (W, H): print(f'warning: frame is {fw}x{fh}, expected {W}x{H}; set STICKY_WA={fw}x{fh}')
if '--no-composite' not in sys.argv:
    base = Image.open(os.path.join(root, 'shots', 'fixtures', fixture + '.png')).convert('RGBA').resize((fw, fh))
    comps = []
    for f in frames:
        im = base.copy(); im.alpha_composite(Image.open(f).convert('RGBA'))
        p = f.replace('frame-', 'comp-'); im.convert('RGB').save(p); comps.append(p)
    print(len(comps), 'composites in', outdir)
print('log:', os.path.join(root, 'shots', out + '.log'))
