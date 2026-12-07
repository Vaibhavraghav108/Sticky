"""Guidance (D-030): what changed in the shared window, for brain/windowcast.py.

GStreamer shrinks each frame to a GW x GH grey grid whose cells are block AVERAGES (videoscale
method=bilinear2 is a multi-tap filter: every source pixel counts; plain "bilinear" reads only
2 taps, so a word in a field could fall between them and vanish; measured 2026-12-07). Small
local changes survive that: a typed word, a spreadsheet cell, a focus ring, a dropdown opening.
The old detector sampled single pixels ~30 px apart and missed typing (owner's run, 2026-12-07).

Two comparisons per evaluated grid:
  activity  this grid against the previous one: something is happening now (timing, highlight)
  progress  this grid against the base (the grid when the step's picture was taken)
Changed cells are grouped into clusters (boxes). A text caret blinking is ignored: it toggles the
SAME small box on and off, so a small cluster whose box was already seen (within BLINK_KEEP s) is
a blink, not activity. A keystroke moves the caret and adds a letter, so its box differs.

No numpy in the system Python: the grid is small (36,000 cells) and rows that did not change
are skipped by comparing whole rows (a C-level bytes compare) before looking at cells.
"""

GW, GH = 240, 150      # about 8x8 window px per cell on a 1920x1200 window
BLOCK_MIN = 10         # grey levels a cell's average must move to count (0..255)
BIG_SHARE = 0.04       # more cells than this changed: one big change, no need to group
BLINK_KEEP = 3.0       # s: a caret blinks about every 0.5 s; remember its box this long
CARET_W, CARET_H = 24, 72   # window px: a cluster at most this size may be a caret (or a spinner)
MAX_BOXES = 8


def scale_caps():
    """The GStreamer chain from BGRA frames to the averaged grey grid."""
    return ('videoconvert ! video/x-raw,format=GRAY8 ! videoscale method=bilinear2 add-borders=false'
            ' ! video/x-raw,format=GRAY8,width=%d,height=%d,pixel-aspect-ratio=1/1' % (GW, GH))


def changed_cells(a, b, gw=GW, thr=BLOCK_MIN):
    """Indices of cells whose grey differs by more than thr."""
    out = []
    if a is None or b is None or len(a) != len(b):
        return out
    for s in range(0, len(a), gw):
        ra, rb = a[s:s + gw], b[s:s + gw]
        if ra == rb:
            continue
        for x in range(gw):
            d = ra[x] - rb[x]
            if d > thr or d < -thr:
                out.append(s + x)
    return out


def clusters(cells, gw=GW, gh=GH):
    """Groups of touching cells (8-neighbours) → [[x0, y0, x1, y1, count], ...], largest first."""
    if not cells:
        return []
    if len(cells) > BIG_SHARE * gw * gh:  # a scroll or a new page: one box, no grouping cost
        xs = [i % gw for i in cells]; ys = [i // gw for i in cells]
        return [[min(xs), min(ys), max(xs), max(ys), len(cells)]]
    left = set(cells)
    out = []
    while left:
        start = left.pop()
        stack = [start]
        x0 = x1 = start % gw; y0 = y1 = start // gw; n = 0
        while stack:
            c = stack.pop(); n += 1
            cx, cy = c % gw, c // gw
            if cx < x0: x0 = cx
            if cx > x1: x1 = cx
            if cy < y0: y0 = cy
            if cy > y1: y1 = cy
            for dy in (-1, 0, 1):
                ny = cy + dy
                if ny < 0 or ny >= gh: continue
                for dx in (-1, 0, 1):
                    nx = cx + dx
                    if nx < 0 or nx >= gw: continue
                    k = ny * gw + nx
                    if k in left:
                        left.discard(k); stack.append(k)
        out.append([x0, y0, x1, y1, n])
    out.sort(key=lambda c: -c[4])
    return out


class Detector:
    """Feed it grids; it says when something real happened and where (window px)."""

    def __init__(self, gw=GW, gh=GH):
        self.gw, self.gh = gw, gh
        self.base = None
        self.prev = None
        self.blinks = {}  # small box (x0, y0, x1, y1) → [last time seen, times seen]

    def set_base(self, grid):
        self.base = grid
        if self.prev is None: self.prev = grid

    def _px(self, c, w, h):
        sx, sy = w / self.gw, h / self.gh
        return [int(c[0] * sx), int(c[1] * sy), int((c[2] + 1) * sx), int((c[3] + 1) * sy), c[4]]

    def _small(self, c, w, h):
        return (c[2] - c[0] + 1) * w / self.gw <= CARET_W and (c[3] - c[1] + 1) * h / self.gh <= CARET_H

    def _is_blink(self, c, now, w, h):
        """A small box seen before (same cells' box) is a caret blink. New small boxes are
        remembered and still count once (a keystroke, a ticked box)."""
        if not self._small(c, w, h): return False
        key = tuple(c[:4])
        seen = self.blinks.get(key)
        if seen is None:
            self.blinks[key] = [now, 1]; return False
        seen[0] = now; seen[1] += 1
        return True

    def feed(self, grid, now, w, h):
        """→ None (nothing real moved) or {'frac', 'act': [boxes], 'base': [boxes], 'nb'}.
        A box is [x0, y0, x1, y1, cells] in window px, largest first."""
        if self.prev is None or len(self.prev) != len(grid):
            self.prev = grid
            if self.base is None or len(self.base) != len(grid): self.base = grid
            return None
        act_cells = changed_cells(self.prev, grid, self.gw)
        self.prev = grid
        if not act_cells: return None
        for k in [k for k, v in self.blinks.items() if now - v[0] > BLINK_KEEP]: del self.blinks[k]
        act = [c for c in clusters(act_cells, self.gw, self.gh) if not self._is_blink(c, now, w, h)]
        if not act: return None
        # Progress: what differs from the base now, minus a caret that happens to be on or off
        # (a small box that has toggled at least twice; a box seen once may be a real letter).
        base = [c for c in clusters(changed_cells(self.base, grid, self.gw), self.gw, self.gh)
                if not (self._small(c, w, h) and self.blinks.get(tuple(c[:4]), (0, 0))[1] >= 2)]
        return {
            'frac': round(sum(c[4] for c in act) / (self.gw * self.gh), 4),
            'act': [self._px(c, w, h) for c in act[:MAX_BOXES]],
            'base': [self._px(c, w, h) for c in base[:MAX_BOXES]],
            'nb': sum(c[4] for c in base),
        }
