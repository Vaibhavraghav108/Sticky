# Kit explainer parts (not in the prompt)

These parts are in `renderer/kit/kit.js` but are left out of `kit-spec.md`, so Claude does not see
them. With them in the prompt, kit lessons used ~20-45% fewer output tokens but the judge scored them
lower in four rounds on 2026-12-09 (see I-161 in `issues.md`). Improve them, then move this text back
into `kit-spec.md` (it becomes part of the prompt) and test again.

Ready-made shapes: one call draws the whole thing and keeps its numbers consistent. Use one when it
shows the idea well; otherwise build with the general parts.
- `K.chain(items, { x, y, w = 1180, h, links, color, all })`: causes and effects in a row of
  boxes with arrows. `items`: strings or `{ label, sub, icon, color }` (at most 6). Only the first
  shows until `await c.next('arrow label')` draws the next arrow, runs a pulse along it and lights
  the next box (`links: [...]` labels the arrows up front; `all: true` shows everything at once).
  `await c.loop('label')` adds an arrow from the last back to the first (a cycle: a spiral,
  feedback); `await c.run()` pulses through the whole chain again (a recap); `c.light(i)`,
  `c.set(i, label, sub)`, `c.itemAt(i, 'top'|'bottom')` → `[x, y]`. For: why something happens,
  economics, history causes, biology processes, feedback loops.
- `K.trace(code, { x, y, w = 1040, title, vars })`: code that runs line by line. `code`: an array
  of lines or one string (at most 24 lines), shown with line numbers, a variables panel and an
  output panel. `await t.step(line, { vars: { total: 10 }, out: 'text' }, ms)`: highlights that
  line (numbered from 1), then updates those variables (they flash) and prints, then pauses
  (900 ms default). Write one `step` per line the computer runs, in the real order, with the real
  values. `t.line(n)`, `t.set(name, v)`, `t.print(text)`, `t.done()`, `t.lineAt(n)`,
  `t.varAt(name)` → `[x, y]`. For: loops, recursion, any "how does this code run".
- `K.graph({ x, y, w = 560, h = 380, xMin = 0, xMax = 10, yMin = 0, yMax = 10, xLabel, yLabel,
  xUnit, yUnit })`: axes in data units. `await g.line(name, [[x, y], ...] or (x) => y, { color,
  label })` draws a line or curve in; `await g.shift(name, dx, dy, ms)` moves a whole line (a
  demand curve shifting right); `await g.cross(a, b, { label })` marks where two lines cross, with
  dashed guides and the values on both axes, and follows them when they shift (the kit computes
  it: never write the numbers yourself; `g.crossAt(a, b)` → `{ x, y }` to say them);
  `await g.dot(name, x, y, { label, color, ms })` (call again to move it), `g.erase(name)`,
  `g.pointAt(x, y)` → `[x, y]` on the canvas. Units: `'$'` (and other money signs) go before the
  number, others after it. For: supply and demand, growth, speed and distance, any function.
  Pick xMax/yMax so the lines fill the graph and the difference you teach is big (compound vs simple
  interest: 30 years, not 4).
- `K.cycle(items, { x, y, r, center, all })`: steps round a ring that come back to the start. Items
  like `K.chain`'s (at most 8, the first at the top, clockwise; `center` = a title in the middle).
  `await c.next('arrow label')` draws the arrow round to the next item (after the last, back to
  the first); `await c.run(ms, laps)` goes round again (a recap); `c.light(i)`, `c.set(i, label,
  sub)`, `c.itemAt(i)`. For: water cycle, Krebs cycle, heart beat phases, engine strokes, any loop.
- `K.compare([nameA, nameB], rows, { x, y, w = 1000, colors, all })`: two things side by side.
  `rows`: `[aspect, A's value, B's value]` (at most 8). The names show first; `await t.next('a'|'b')`
  shows the next row and rings the side that wins it (`next()` rings none); `t.mark(i, 'a'|'b')`,
  `t.showAll()`, `t.rowAt(i, 'a'|'b')`. For: X vs Y, before and after, two methods.
- `K.timeline(events, { x, y, w = 1120, all })`: events in time order along a line. Events:
  `{ date, label, sub, icon, color }` (at most 8). The line shows first; `await t.next()` reveals the
  next event and rings it; `t.light(i)`, `t.showAll()`, `t.itemAt(i)`. For: history, a life, the
  steps of a discovery.

- `K.diagram(parts, links, { x = 640, y = 390, w = 1180, h = 500, dir = 'auto', hidden, arrowColor })`
  (2026-12-17, not yet in the prompt or judged): parts and how they connect, placed by the layout
  library dagre (`window.dagre`, sent in with the kit; without it a simple layered layout). `parts`:
  strings or `{ id, label, sub, icon, color }` (at most 14; `id` defaults to the label). `links`:
  `[from, to, label?]` or `{ from, to, label }` (at most 24). Each box is as wide as its words; the
  diagram reads left to right unless top to bottom lets the parts be clearly bigger (`dir: 'LR'` or
  `'TB'` to choose). A link back to an earlier part (a loop) is drawn as a dashed return arrow.
  Arrows bend only to go round a part. With `hidden: true`, `await d.next()` shows the next rank
  (its parts, then the arrows into them) and gives false when all are shown. `d.part(id)` and
  `d.link(a, b)` → the box or arrow node; `d.at(id, side)` → `[x, y]`; `d.light(id, color)`;
  `await d.flow(a, b, { text, color })` (a packet along a link); `d.ranks()`. `K.clear({ keep: [d] })`
  keeps its parts. For: processes with branches, flowcharts, networks, family trees, food webs,
  who-reports-to-whom.


# Left out of the prompt on 2026-12-09 (I-166)

Kit lessons written with these in `kit-spec.md` scored lower than the 2026-12-08 lessons in every
round judged side by side, so the owner chose the 2026-12-08 prompt (I-166). The code stays in
`kit.js`: `K.math` works when written by hand, `ring` still lights a part in its own shape (I-158),
and small text is still drawn 1.25x bigger. Add one back at a time and test.

(`K.math` went back into `kit-spec.md` on 2026-12-09.)

Ring wording (I-158): `await node.ring('a', 'Label', { color })` lights that part up in its own
shape (the other parts fade back; one part at a time) with the label beside the picture, unless the
drawn part already shows its name (`{ label: true }` forces it); `node.unring(part?)`.

Text size (Rules for the kit): text under 24 px is drawn 1.35x bigger than its size (the card is
shown at about 0.7 of the canvas): a `K.text` of size 20 takes about 27 px. Leave room for it; text
still wraps or shrinks inside widths and boxes.
