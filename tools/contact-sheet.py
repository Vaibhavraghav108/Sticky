# Contact sheet for a test run (tools/test-scenarios.js): frames laid over the screen the
# stickman was looking at (screen-N.png, the fixture), else a plain grey-blue background.
# Usage: myenv/bin/python -I tools/contact-sheet.py <run dir>   → <run dir>/sheet.png
import glob, json, os, re, sys
from PIL import Image, ImageDraw

d = sys.argv[1]
frames = sorted(glob.glob(os.path.join(d, 'frame-*.png')))
if not frames:
    sys.exit('no frames')
# When each screen was taken (log line "[screen-file] {n, at}") → which background a frame gets.
shots = []
try:
    for line in open(os.path.join(d, 'log.txt'), encoding='utf8'):
        m = re.search(r'\[screen-file\] (\{.*?\})', line)
        if m:
            o = json.loads(m.group(1))
            shots.append((o['at'] / 1000.0, os.path.join(d, 'screen-%d.png' % o['n'])))
except OSError:
    pass
picked = frames
step = max(1, len(picked) // 18)
picked = picked[::step][:18]
tiles = []
cache = {}
for f in picked:
    im = Image.open(f).convert('RGBA')
    t = os.path.getmtime(f)
    bg_file = None
    for at, sf in shots:
        if at <= t + 0.5:
            bg_file = sf
    if bg_file and os.path.exists(bg_file):
        if bg_file not in cache:
            cache[bg_file] = Image.open(bg_file).convert('RGBA')
        bg = cache[bg_file].resize(im.size)
    else:
        bg = Image.new('RGBA', im.size, (120, 150, 180, 255))
    bg = bg.copy()
    bg.alpha_composite(im)
    w = 720
    tile = bg.resize((w, int(im.size[1] * w / im.size[0]))).convert('RGB')
    ImageDraw.Draw(tile).text((8, 6), os.path.basename(f), fill=(255, 0, 120))
    tiles.append(tile)
cols = 3
w, h = tiles[0].size
rows = (len(tiles) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows), 'white')
for i, t in enumerate(tiles):
    sheet.paste(t, ((i % cols) * w, (i // cols) * h))
sheet.save(os.path.join(d, 'sheet.png'))
print(os.path.join(d, 'sheet.png'), len(tiles))
