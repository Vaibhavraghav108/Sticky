# Animation kit `K` (spike 2, 2026-12-08)

One global object `K`, plain JavaScript, no libraries, for 1280 x 720 animated lessons on one canvas.
Lessons are short scripts that call `K`; the kit does the drawing, layout details, easing and timing.

## Look
- Light background `#f7f5f0`; ink `#1f2937`; rounded shapes; line width 3 for outlines.
- Palette (use these names anywhere a `color` is taken): `blue #2f6fde`, `red #e0453a`, `green #1f9d55`,
  `orange #e8590c`, `purple #7c4dff`, `teal #0f9d9a`, `yellow #f2b705`, `pink #e64980`, `grey #6b7280`.
  A colour can also be any CSS colour.
- Text: system sans-serif. Labels 20 px default, titles 28 px bold, captions 26 px.
- Every new thing fades and scales in (250 ms, slight overshoot) when shown; removal fades out.

## Runtime
- `K.lesson({ title })`: makes the canvas (1280 x 720, scaled for devicePixelRatio), starts the one
  requestAnimationFrame loop, draws: the title top-left, step dots top-right, the caption bar at the
  bottom (dark pill, white 26 px text, max width 1100, wraps to 2 lines). The app calls it before
  your first step: never call it yourself.
- `K.step(caption, fn)`: queues a step. Steps run in order: the caption changes (crossfade), the step
  dot advances, then `await fn()`. After the last step: wait 1500 ms, set `window.__done = true`.
  Steps may be queued while earlier steps play (a streamed lesson adds steps as they arrive);
  `K.end()` marks that no more steps will come (only then is `__done` set).
- `K.wait(ms)` → Promise. `K.t` = seconds since the lesson started.
- `K.tween(obj, props, ms = 600, ease = 'inOut')` → Promise: animates numeric props of any object.
  Eases: `linear`, `in`, `out`, `inOut`, `back` (overshoot), `elastic`.
- Everything runs from the one clock; nothing uses setTimeout chains for animation.

## Nodes (everything made returns one)
Common fields and methods: `x`, `y`, `scale`, `alpha`, `color`;
`show(ms)` (made things start hidden only if `{ hidden: true }` was passed; otherwise they appear),
`hide(ms)`, `moveTo(x, y, ms)` → Promise, `pulse()` (a quick scale bump), `glow(on = true, color)`
(soft coloured halo), `say(text, ms = 2500)` (a small callout bubble above it), `remove()`,
`at(side)` → `[x, y]` for `'top' | 'bottom' | 'left' | 'right' | 'center'`.

## General parts
- `K.text(text, { x, y, size = 20, color = 'ink', bold, align = 'center' })`
- `K.box(label, { x, y, w = 180, h = 80, color = 'blue', sub, icon })`: rounded card, label bold, an
  optional grey sub-line and an optional icon (an icon kind, below) on its left.
  `.setLabel(text)`, `.setSub(text)`.
- `K.icon(kind, { x, y, size = 64, label, color })`: a line icon, label below. `kind` is the plain
  word for the thing itself: `plane`, `moon`, `bee`, `castle`, `crown`, `butterfly`, `tooth`, `ship`…
  The app finds it among about 4,600 icons, so never put a near thing in its place (no `document`
  for a plane, no `sun` for the Moon). The kit draws its own for `laptop`, `phone`, `server`,
  `router`, `cloud`, `database`, `person`, `globe`, `lock`, `key`, `document`, `gear`, `chip`,
  `bulb`, `sun`, `drop`, `leaf`, `mountain`, `wave`, `factory`, `house`, `battery`, `magnet`, `eye`,
  `clock`, `search`. A word with no icon draws a labelled circle (never throws). An icon is a
  marker; a thing whose shape or position teaches gets a picture or a K.custom drawing.
- `K.arrow(from, to, { label, color = 'ink', curve = 0, dashed, width = 4 })`: `from`/`to` are nodes
  or `[x, y]`; a node end attaches to its nearest edge. Draws itself in (400 ms). Label in a pill at
  the middle. `.setLabel(text)`.
- `K.packet(from, to, { text, color = 'orange', ms = 900, curve = 0 })` → Promise: a labelled chip
  travels from one node/point to the other, then fades.
- `K.flow(points, { color = 'red', dots = 14, speed = 120, width = 10, label, loop = true })`: a soft
  track along the points (nodes or `[x, y]`, smoothed into a curve) with dots gliding along it,
  forever (until `.stop()`). `.setColor(c)`, `.setSpeed(px per s)`.
- `K.cards(values, { x, y, w = 70, gap = 14, label })`: a row of value cards centred on x.
  `.compare(i, j)` → Promise (both lift, a `<`/`>`/`=` sign between them), `.swap(i, j)` → Promise
  (arc past each other), `.mark(i, color)`, `.unmark(i)`, `.set(i, v)`, `.pointer(name, i, color)`
  (a labelled arrow under card i; calling again with the same name moves it), `.dim(i)`,
  `.values` (current order).
- `K.bars(values, { x, y, w = 500, h = 260, labels, color = 'blue', max })`: a bar chart, bottom-left
  at x, y. `.set(i, v, ms)`, `.mark(i, color)`.
- `K.grid(rows, { x, y, cell = 44, label, color })`: a grid of numbers (array of arrays) centred on
  x, y. `.window(r, c, h, w, color)` (a frame over cells; moving it again animates), `.clearWindow()`,
  `.set(r, c, v)`, `.mark(r, c, color)`, `.cellPos(r, c)` → `[x, y]`.
- `K.layers(sizes, { x, y, w = 600, h = 360, labels })`: a neural network (columns of circles,
  faint links). `.fire(layer, ms)` → Promise (a wave of activations to that layer),
  `.highlight(layer, color)`. Numbers on it: `.value(layer, i, v, color)` puts a number on a node
  (null removes it); `await .weight(layer, i, j, v, ms)` gives the link from node i of layer to
  node j of the next layer a weight: its number, thickness and colour (green +, red -); set it
  again to animate the change (learning). `await .back(layer, ms)` runs the error backward from
  the output to layer, in red. `.at(layer, i)` and `.linkAt(layer, i, j, f)` give [x, y] to aim
  K.arrow or K.packet at. Keep networks small when numbers are shown (2-3 nodes a layer).
- `K.meter(label, { x, y, w = 260, max = 100, unit = '', color = 'red', value = 0 })`: a labelled
  horizontal gauge with the number. `.set(v, ms)` → Promise.
- `K.list(title, items, { x, y, w = 300 })`: a panel with a title and items. `.active(i)` (highlight
  one), `.done(i)` (tick), `.setItem(i, text)`.
- `K.custom(draw, { x, y })`: escape hatch: `draw(ctx, t, node)` is called every frame inside the
  node's transform (origin at x, y). For anything the kit has no part for. The camera frames it by
  what it draws (a drawing over nearly the whole canvas counts as a backdrop and is not framed).

## Domain parts
- `K.heart({ x, y, size = 1 })`: a front-view diagram of the heart (the heart's right side on the
  viewer's left), about 440 x 440 at size 1, with vessels. Parts: `RA`, `RV`, `LA`, `LV`, `aorta`,
  `pulmonaryArtery`, `venaCava`, `pulmonaryVeins`, `tricuspid`, `pulmonary` (valve), `mitral`,
  `aortic`, `septum`. Blue (oxygen-poor) on the right side, red (oxygen-rich) on the left.
  `.phase(name, ms)` → Promise, name `'fill' | 'atria' | 'ventricles' | 'relax'`: chambers squeeze or
  relax, valves open/shut correctly for that phase, blood dots move the right way.
  `.beat(on = true, bpm = 60)` (loops the four phases), `.highlight(part, color)`, `.label(part, text)`
  (a leader-line label outside the heart), `.pos(part)` → `[x, y]`, `.volume(part)` (mL, for a meter).
- `K.engine({ x, y, size = 1 })`: a cutaway of one engine cylinder (about 360 x 480 at size 1):
  cylinder, piston, connecting rod, crankshaft, intake and exhaust valves with ports, spark plug.
  Parts: `cylinder`, `piston`, `rod`, `crankshaft`, `intakeValve`, `exhaustValve`, `sparkPlug`,
  `intakePort`, `exhaustPort`. `.stroke(name, ms)` → Promise, name `'intake' | 'compression' |
  'power' | 'exhaust'`: the piston and crank move, valves open/close, fuel-air mix (blue dots) comes
  in, a spark flash and orange burning gas on power, grey exhaust out. `.run(rpm)` loops strokes,
  `.stop()`, `.highlight(part, color)`, `.label(part, text)`, `.pos(part)`.

## Kit v2 additions (2026-12-09)
- `K.clear({ keep: [nodes], ms = 400 })` (or `K.clear([nodes])`) → Promise: fades out and removes
  everything except the kept nodes (arrows, labels, flows and packets included). Use it when the
  lesson moves to a new idea; keep only what the next idea builds on.
- Text never lands on other text: a label that would overlap other text slides up or down to the
  nearest free place, and nothing is drawn in the title band (top 70 px) or the caption band
  (bottom 92 px). Still place things with room for their labels.
- A glow lasts for its step: glows switch off when the next step starts.

## Formulas (2026-12-09)
- `K.math(tex, { x, y, size = 44, color, label })`: a formula, typeset properly from TeX
  (`'a^2 + b^2 = c^2'`, `'\\frac{d}{dx} x^2 = 2x'`: double each backslash inside a JS string).
  `await m.ready()`; `await m.show(tex)` changes it in place (a step of working, a value put in);
  `\\color{red}{...}` highlights a part. Every formula, equation or unit sum goes in `K.math`,
  never in `K.text`.

## Photos (app, 2026-12-09)
- `K.photo(id, { x, y, w = 480, h = 360, title })` → node: a framed real photo or textbook diagram
  that the app found for a script line `photo id=<id> of="search words" parts="a,b"` (the kit
  itself never fetches). Until it arrives the frame shows the title; it fades in when it comes,
  with its credit underneath. `await node.ready()` → true when it is there, false when no picture
  will come (then the frame is gone: carry on with drawings in its place). `await node.ring('a', 'Label', { color })` rings a part
  named in parts= with a label; `node.unring(part?)`; `node.has(part)`.

## Pictures (app, 2026-12-09)
- `K.picture(id, { x, y, w = 560, h = 380, title })` → node: a coloured SVG picture the app's
  illustrator draws for a script line `picture id=<id> about="…" parts="a,b,c"`, arriving part by
  part while the lesson plays. Nothing shows until a part is shown. `await node.ready()` → true
  when it is coming, false when it will not. `await node.show('a')` waits for that part and draws
  it (a wipe); `node.showAll()`, `node.hide(part?)`, `node.has(part)`.
  `await node.ring('a', 'Label', { color })`, `node.unring(part?)`.
  `node.at('a')` → `{ x, y }` on the canvas, to aim an arrow, a packet or a flow at a part
  (photos have `at` too).

## 3D models (app, 2026-12-09)
- `K.model3d(id, { x, y, w = 600, h = 420 })` → node that keeps a place on the canvas for a 3D
  model the app's modeller builds for a script line `model3d id=<id> make="…" parts="a,b"`. The
  app lays its own turning 3D card over that place (the kit never runs 3D code). All methods give
  promises: `ready(ms)` → true once the first part is built, false when no model comes;
  `show(part?)` (the next part when none is named; the teacher points at it), `cut(on?)`,
  `explode(on?)`, `run(on?)` (parts spin, flows run), `spin(on?)`, `view('front'|'side'|'top'|'tilt'|'back')`,
  `glow(part | [parts] | undefined = off)`, `labels(on?)`, `set({ … })`, `at(part)` → `{ x, y }` on
  the canvas. Removing the node (or `K.clear`) hides the model.

## Rules for the kit
- Never throw from a lesson call: bad arguments are clamped or ignored with `console.warn`.
- All methods that animate return Promises; others return the node (chainable).
- Hit nothing outside 0..1280 x 0..720; parts are drawn at the size given, centred on x, y unless said.
