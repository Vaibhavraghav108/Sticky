"""Contact sheet and board-use measure for one replayed lesson (tools/bench-render.js runs it).

    myenv/bin/python -I tools/bench-sheet.py <frames dir> <out.jpg> [--n 8] [--every 2500]

Reads the overlay frames that `npm run shot` saved (transparent PNGs of the whole work area),
and writes:
  - <out.jpg>: up to n frames spread over the lesson, flattened on white, cropped to what was
    drawn, tiled 2 across (so each stays legible when a vision model shrinks the sheet to about
    1,500 px) with the time of each frame. This is what the judge looks at.
  - one JSON line on stdout with measures that need no AI:
      board   the paper's box in frame pixels (null for a lesson with no board)
      used    mean share of the board's cells (a 10 x 6 grid) with something drawn in them,
              over frames that have a board: low = small things in a big empty board (I-100)
      usedMax the highest share in any frame
      blank   frames (of those with a board) where under 5% of the cells are used
      frames  frames read; tiles: frames on the sheet
Pillow comes from myenv/ (AGENTS.md rule 6). No network, no AI.
"""
import json, os, sys
from PIL import Image, ImageDraw

PAPER = (255, 252, 244)  # the board's paper (renderer: board fill, sampled from a frame)
COLS, ROWS = 10, 6       # board cells for the "used" measure
INK_MIN = 4              # drawn pixels a cell needs (after the 4x shrink) to count as used


def near(c, ref, tol):
    return abs(c[0] - ref[0]) <= tol and abs(c[1] - ref[1]) <= tol and abs(c[2] - ref[2]) <= tol


def paper_box(im):
    """The board: the bounding box of paper-coloured, nearly opaque pixels (sampled on a 4 px grid)."""
    small = im.resize((im.width // 4, im.height // 4), Image.NEAREST)
    px = small.load()
    xs, ys = [], []
    for y in range(small.height):
        for x in range(small.width):
            r, g, b, a = px[x, y]
            if a > 200 and near((r, g, b), PAPER, 4):
                xs.append(x)
                ys.append(y)
    if len(xs) < 2000:  # too little paper: no board in this frame
        return None
    # Only rows and columns that are mostly paper: the lesson-controls bar above the board has a
    # paper-like fill too, but it is far narrower than the board.
    def span(vals, size):
        count = [0] * size
        for v in vals:
            count[v] += 1
        keep = [i for i, c in enumerate(count) if c >= 0.5 * max(count)]
        return keep[0], keep[-1]
    x0, x1 = span(xs, small.width)
    y0, y1 = span(ys, small.height)
    return (x0 * 4, y0 * 4, x1 * 4 + 4, y1 * 4 + 4)


def used_cells(im, box):
    """Share of board cells with ink (anything not paper), inside a 3% inset so the frame line is not counted."""
    x0, y0, x1, y1 = box
    ix, iy = (x1 - x0) * 0.03, (y1 - y0) * 0.03
    x0, y0, x1, y1 = int(x0 + ix), int(y0 + iy), int(x1 - ix), int(y1 - iy)
    crop = im.crop((x0, y0, x1, y1))
    small = crop.resize((max(1, crop.width // 4), max(1, crop.height // 4)), Image.NEAREST)
    px = small.load()
    counts = [[0] * COLS for _ in range(ROWS)]
    for y in range(small.height):
        cy = min(ROWS - 1, y * ROWS // small.height)
        for x in range(small.width):
            r, g, b, a = px[x, y]
            if a > 120 and not near((r, g, b), PAPER, 18):
                counts[cy][min(COLS - 1, x * COLS // small.width)] += 1
    return sum(1 for row in counts for n in row if n >= INK_MIN) / (COLS * ROWS)


def main():
    args = sys.argv[1:]
    if len(args) < 2:
        print(__doc__)
        sys.exit(2)
    src, out = args[0], args[1]
    n = int(args[args.index('--n') + 1]) if '--n' in args else 8
    every = int(args[args.index('--every') + 1]) if '--every' in args else 2500
    names = sorted(f for f in os.listdir(src) if f.startswith('frame-') and f.endswith('.png'))
    frames = []
    for i, name in enumerate(names):
        im = Image.open(os.path.join(src, name)).convert('RGBA')
        bbox = im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
        if bbox:
            frames.append((i, im, bbox))
    if not frames:
        print(json.dumps({'frames': len(names), 'tiles': 0, 'board': None, 'used': 0, 'usedMax': 0, 'blank': 0}))
        return

    # Measures on every frame with a board.
    used, board, has = [], None, []
    for _, im, _ in frames:
        b = paper_box(im)
        has.append(bool(b))
        if b:
            board = board or b
            used.append(used_cells(im, b))
    # A board lesson ends with the board gone (only the stickman and the "Lesson finished" bar):
    # those last frames say nothing about the lesson. Only for the app's see-through overlay
    # frames: an opaque page (a spike animation) can have paper-like colours in some frames, and
    # cutting there dropped half a lesson (2026-12-08).
    overlay = any(im.getchannel('A').getextrema()[0] < 255 for _, im, _ in frames)
    if overlay and any(has):
        last = max(i for i, h in enumerate(has) if h)
        frames = frames[:last + 1]

    # The sheet: frames spread over the lesson, all cropped to the union of what was drawn.
    pick = [frames[round(k * (len(frames) - 1) / max(1, n - 1))] for k in range(min(n, len(frames)))]
    seen, tiles = set(), []
    for f in pick:
        if f[0] not in seen:
            seen.add(f[0])
            tiles.append(f)
    ux0 = min(b[0] for _, _, b in tiles); uy0 = min(b[1] for _, _, b in tiles)
    ux1 = max(b[2] for _, _, b in tiles); uy1 = max(b[3] for _, _, b in tiles)
    tw = 760
    th = max(1, round((uy1 - uy0) * tw / max(1, ux1 - ux0)))
    cols = min(2, len(tiles))
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * tw + (cols + 1) * 8, rows * (th + 26) + (rows + 1) * 8), (210, 210, 210))
    draw = ImageDraw.Draw(sheet)
    for k, (i, im, _) in enumerate(tiles):
        flat = Image.new('RGB', im.size, (255, 255, 255))
        flat.paste(im, mask=im.getchannel('A'))
        tile = flat.crop((ux0, uy0, ux1, uy1)).resize((tw, th), Image.LANCZOS)
        x = 8 + (k % cols) * (tw + 8)
        y = 8 + (k // cols) * (th + 26 + 8)
        draw.text((x + 2, y + 4), f'{k + 1}. t={i * every / 1000:.0f}s', fill=(20, 20, 20), font_size=16)
        sheet.paste(tile, (x, y + 22))
    sheet.save(out, quality=85)
    print(json.dumps({
        'frames': len(names), 'tiles': len(tiles), 'board': board,
        'used': round(sum(used) / len(used), 3) if used else None,
        'usedMax': round(max(used), 3) if used else None,
        'blank': sum(1 for u in used if u < 0.05),
    }))


if __name__ == '__main__':
    main()
