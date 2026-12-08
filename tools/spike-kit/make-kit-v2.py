"""Spike 2, round 2: kit v2 = the AI-written kit plus three fixes found by the judge (2026-12-09).

    python3 -I tools/spike-kit/make-kit-v2.py <kit.js> <kit-v2.js>

1. K.clear({ keep: [nodes], ms }): fade out and remove everything on the canvas except the kept
   nodes, so arrows, labels and highlights from an earlier idea do not linger.
2. Text never lands on other text: every frame, each block of text the parts draw (labels, names,
   numbers, pills) is checked against the text already drawn this frame and the title and caption
   bands; if it would overlap, it slides up or down to the nearest free place. Older text stays,
   newer text moves. Speech bubbles and the title/caption chrome are not moved.
3. Glows are emphasis for the current step: they switch off when the next step starts.
4. K.paused = true stops the kit's clock (the app's Pause button).
The source is edited by exact string replacement, so a kit that differs fails loudly here.
"""
import sys

src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf8').read()


def sub(old, new):
    global s
    assert s.count(old) == 1, ('not found once', old[:70], s.count(old))
    s = s.replace(old, new)


# --- 2. text avoidance: wrap lines() and drawLabel() ---------------------------------------------
sub("""  // Draws fitted lines centred vertically on y.
  function lines(c, f, x, y, color, bold, align) {
    c.font = font(f.size, bold);""", """  // v2: text avoidance. `placed` holds this frame's text rectangles in canvas px (null = off:
  // chrome, bubbles). inLabel > 0 while drawLabel draws its own text (it moves pill and text).
  let placed = null;
  let inLabel = 0;
  const TOP_BAND = 70, BOTTOM_BAND = 92;
  function toCanvas(c, x, y, w, h) {
    const m = c.getTransform();
    const pts = [[x, y], [x + w, y + h]].map(([px, py]) => [(m.a * px + m.c * py + m.e) / dpr, (m.b * px + m.d * py + m.f) / dpr]);
    const x0 = Math.min(pts[0][0], pts[1][0]), y0 = Math.min(pts[0][1], pts[1][1]);
    return { x: x0, y: y0, w: Math.abs(pts[1][0] - pts[0][0]), h: Math.abs(pts[1][1] - pts[0][1]), k: Math.abs(m.d) / dpr || 1 };
  }
  const hits = (a, b) => a.x < b.x + b.w + 2 && b.x < a.x + a.w + 2 && a.y < b.y + b.h + 2 && b.y < a.y + a.h + 2;
  const freeAt = (r) => r.y >= TOP_BAND && r.y + r.h <= H - BOTTOM_BAND && !placed.some((p) => hits(r, p));
  // How far (canvas px, down positive) to move rect r so it overlaps no placed text; 0 if none fits.
  function avoid(r) {
    if (!placed || r.w <= 0 || r.h <= 0) return 0;
    const clash = placed.some((p) => hits(r, p)) || (r.y < TOP_BAND && r.y + r.h > TOP_BAND - 40) || r.y + r.h > H - BOTTOM_BAND;
    if (!clash) return 0;
    const stepPx = Math.max(6, r.h / 2);
    for (let i = 1; i <= 24; i++) {
      for (const dir of [1, -1]) {
        const dy = dir * i * stepPx;
        if (freeAt({ ...r, y: r.y + dy })) return dy;
      }
    }
    return 0;
  }
  function textRect(c, f, x, y, align) {
    const h = f.lines.length * f.lh;
    const left = align === 'left' ? x : align === 'right' ? x - f.width : x - f.width / 2;
    return toCanvas(c, left, y - h / 2, f.width, h);
  }

  // Draws fitted lines centred vertically on y.
  function lines(c, f, x, y, color, bold, align) {
    if (placed && !inLabel && f && f.lines && f.lines.length) {
      const r = textRect(c, f, x, y, align || 'center');
      const dy = avoid(r);
      if (dy) y += dy / r.k;
      placed.push({ ...r, y: r.y + dy });
    }
    c.font = font(f.size, bold);""")

sub("""    const left = o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2;
    const top = y - h / 2;
    c.save();
    if (o.bg !== false && o.bg !== null) {""", """    const left = o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2;
    let top = y - h / 2;
    if (placed && !inLabel) { // v2: the pill and its text move together
      const r = toCanvas(c, left, top, w, h);
      const dy = avoid(r);
      if (dy) { y += dy / r.k; top += dy / r.k; }
      placed.push({ ...r, y: r.y + dy });
    }
    inLabel++;
    c.save();
    if (o.bg !== false && o.bg !== null) {""")
sub("""    lines(c, f, left + w / 2, y + 1, K.color(o.color, 'ink'), bold, 'center');
    c.restore();
    return { x: left, y: top, w, h };""", """    lines(c, f, left + w / 2, y + 1, K.color(o.color, 'ink'), bold, 'center');
    c.restore();
    inLabel--;
    return { x: left, y: top, w, h };""")

sub("""    const sorted = nodes.slice().sort((a, b) => (num(a.z, 0) - num(b.z, 0)) || (a._order - b._order));
    sorted.forEach(drawNode);
    try {""", """    const sorted = nodes.slice().sort((a, b) => (num(a.z, 0) - num(b.z, 0)) || (a._order - b._order));
    placed = []; // v2: text avoidance for the parts' text this frame
    inLabel = 0;
    try { sorted.forEach(drawNode); } finally { placed = null; inLabel = 0; }
    try {""")

# --- 3. glows end with their step ------------------------------------------------------------------
sub("""        setCaption(s.caption);
        K.tween(chrome, { dot: current - 1 }, 350, 'inOut');""", """        setCaption(s.caption);
        for (const n of nodes) if (n._glow > 0.01) n.glow(false); // v2: emphasis is for one step
        K.tween(chrome, { dot: current - 1 }, 350, 'inOut');""")

# --- 1. K.clear ------------------------------------------------------------------------------------
sub("""  K.end = function () {""", """  // v2: K.clear({ keep: [nodes], ms }) or K.clear([nodes]): remove everything else (fades, ms 400).
  K.clear = function (opts) {
    const o = Array.isArray(opts) ? { keep: opts } : obj(opts);
    const keep = new Set((Array.isArray(o.keep) ? o.keep : []).filter(Boolean));
    const ms = clamp(num(o.ms, 400), 0, 3000);
    return Promise.all(nodes.filter((n) => !keep.has(n)).map((n) => n.remove(ms))).then(() => K);
  };

  K.end = function () {""")

# --- 4. pause (the app's Pause button): while K.paused, the kit's clock stands still -----------------
sub("""    const dt = clamp(stamp - lastStamp, 0, 100);
    lastStamp = stamp;""", """    const dt = K.paused ? 0 : clamp(stamp - lastStamp, 0, 100); // v2: K.paused freezes tweens and waits
    lastStamp = stamp;""")

open(dst, 'w', encoding='utf8').write(s)
print('kit v2:', dst, len(s), 'chars')
