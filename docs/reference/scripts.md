# Lesson script reference

The wire format is one action per line: `action key=value`. Quote multi-word values; points use `x,y`. When a words value is left unquoted (`pick=Left ventricle`), the bare words after it stay part of it for `text`, `label`, `title`, `pick`, `of`, `make`, `about`, `name`, `speak`, `caption` and `kind` (I-90). A leading `+` runs alongside the preceding action. JSON step objects are also accepted. `me` is the narrator. Board coordinates use a 1000 × 600 virtual space.

[brain/prompt.js](../../brain/prompt.js) defines model-facing instructions; [lineformat.js](../../renderer/engine/lineformat.js) parses lines; [runner.js](../../renderer/engine/runner.js) implements shared actions. This is a navigation reference, not a second exhaustive parser specification.

## Shared board actions

| Group | Actions and principal fields |
| --- | --- |
| Actors | `spawn id at label color`, `despawn id`, `group id n at label kind` |
| Movement | `walk/run/jump who to`, `move id to ms`, `fly id path ms`, `fall who`, `rise who` |
| Expression | `pose who pose`, `point/face who at`, `mood who mood`, `anim who what` |
| Narration | `say/think who text`, optional `ms`, `mood`; `say … speak="…"` = what is said aloud when the voice is on (the bubble keeps `text`); `*word*` in it stresses that word (a short pause, said slower). One speaker says one thing at a time: a `+say` or `+think` by an actor who is still talking waits until the earlier sentence ends (I-85). A bare `[happy]` after a say or think is read as its mood |
| Scene | `title text`, `clear`, `zoom target title`, `closeup target`, `wide` |
| Labels and objects | `write/text id text`, `token id text holder/in`, `box id label value`, `icon id kind label holder` |
| Relations | `arrow from to label`, `measure from to text`, `draw id points` (a `draw` with `kind`/`at` but no points is drawn as an icon), `highlight/cross/circle target` |
| Values | `pickup/hold who item`, `drop who into/at`, `throw who item to`, `send item from via to text`, `set id value/text` |
| Tables | `table id rows="key=value; key=value"`, `lookup who in key` |
| Data | `row id items` (a short row grows its cards to about two thirds of the board width, or the widest free stretch beside a 3D card or picture, up to font size 36; I-100), `links from to weights`, `bars id items="name=value; ..."`, `grid/vector id values` |
| Step tracing | `compare a b` (two cards rise; the sign shows <, >, = or ≠), `swap a b` (trade places; row card names stay with positions, so `nums1` is always the leftmost card); `set id=<row> text="1,3,5,8"` updates every card. Bare numbers such as `id2` name a card of the last row |
| AI-built 3D models | `model3d id make="what to build and what must show inside" parts="a,b,c" label` asks a second AI call (the modeller; Sonnet, Opus when the slider is on its best model) to build the real thing in three.js, part by part in the order of `parts=`, while the lesson goes on ([model3d.js](../../brain/model3d.js)). Its code runs only in the 3D sandbox; see the architecture. Nothing shows until `show id part` (or `show id=jet part=fan`); until then the space shows "building the 3D model…" (I-102). The shown part appears, glows and the stickman points at it; the first `show` also brings in parts the modeller added beyond the list. On the same card: `cut=on` (cuts the parts the modeller marked as skin), `run=on` (parts marked to spin turn about their axis and the first path the modeller wrote streams, `colors=` sets its colours), `view=front\|side\|top\|back\|tilt` (side = the profile), `explode=on`, `glow=<part>`, `flow=<part,part,…>`, `spin=<parts>`; `flow id on=<model> path="a,b"` also drives the model's flow. The learner drags to turn, scrolls to zoom, and double-clicks to open (cut, or explode when nothing is skin). Part names and their leader lines go round the stickmen and speech bubbles (I-91). The model floats: no card, paper or backdrop is drawn behind it, on the board or the desktop ([D-021](../../history.md#d-021--3d-models-float-on-the-screen-and-the-learners-zoom-stays)). The learner's zoom stays until the learner zooms back out: no script line changes it (`view`, `cut`, `explode`, `show`, `title`, a picture moving it aside), and the lesson's own framing applies under it. On the board, with no place given, the card goes on the right side; it stays on the board across `title`s (a `show` also brings it back after `clear` or `zoom`), and when a picture or photo comes in it moves to the left side, smaller (I-87, I-91). The model stays on screen after the lesson, with a close ×, and works with the whiteboard on or off. A part over the vertex budget is rebuilt with fewer segments on its round shapes; a part whose code fails (syntax or runtime error) is asked for once more from the modeller with its error, at most two parts a model, during a live lesson only (I-88). Parts that still fail are skipped with a warning. A finished model is checked for floating and tiny parts (a flagged part uses the same repair budget); a model that passes is kept in the model library: a later lesson asking for the same thing replays it free, and when it has at least half the requested parts the modeller writes only the missing ones. Modeller helpers (prompt `m3d-v4`): `lathe`, `extrude`, `tube`, `blob`, `shell` (a hollow lathe wall with thickness), `sweep` (a cross-section along a curve), `roundBox`, `bladeRing`, `box`, `cyl`, `ball`, `torus`, and `at`, `group`, `mirror`, `around`, `row`, `mat`. |
| 3D cards | `model3d id layout=axis\|nest\|ring\|row\|free label size` makes an empty card; `part3d <card> <part> kind=… r len r2 stages blades teeth turns color label inside=<part> from=<part> to=<part> at="x,y,z"` adds one part, placed by the layout (kinds: `fan`, `casing`, `tube`, `cone`, `ring`, `flame`, `cylinder`, `disc`, `rod`, `shaft`, `box`, `ball`, `shell`, `gear`, `coil`, `pipe`; words such as turbine, nozzle, sphere map onto them; an unknown kind becomes a cylinder with a warning). `molecule id name=water\|CO2\|… ` or `atoms="C O O" bonds="1=2 1=3"` makes a molecule card with textbook bond angles. On any card (same id again, or as its own line such as `cut jet`, `spin jet.fan`, `glow target=water.O1`, `angle id=water`, `view jet side`): `view=front\|side\|top\|tilt\|back`, `spin=on\|off` (whole model) or `spin=fan,turbine` (parts), `glow=<parts>\|off`, `cut=on\|off` (casings and shells; nests lose a wedge), `explode=on\|off`, `flow=on\|<part,part,…>\|off colors=blue,orange`, `labels=on\|off`, `angle=<three parts>\|off`. `point … at=jet.fan` points at a part; a bare part name (`send from=turbine to=nozzle`) also resolves. Board only (made models above are not). Kit and molecule cards float and zoom like made models (D-021). A sentence that mentions a 3D model gets no highlighter bar under it (the stickman still points at it). |
| Grid operations | `scan id grid with=<filter grid> stride label` (sliding window; with a filter, multiply and add into a new grid id; without, `size` and `how=max\|avg\|sum\|min`), `reduce id grid size how label` (pooling: blocks become one cell) |
| Crowds and action | `attack who at with losses winner`, `act who how on kind`, `shoot who at with` |
| Effects and control | `shock who text`, `shake ms`, `remove id/ids`, `wait ms`, JSON `together` with `steps` |

Place objects with `at=x,y`, relative keys (`right`, `left`, `above`, `below`, `near`), or automatic flow. Placement seeks free space; movement and dense layouts can still overlap. A `move` whose target lies on a 3D model goes to the nearest free spot instead (I-91). Unknown actions or missing references warn/skip. Some malformed output is normalized: animals/places spawned as people become icons; crowd labels can become groups; walking an icon moves it.

A `title` can clear an occupied board. Scene memory revives referenced icons, boxes, labels, grids, bar charts and tables from earlier scenes; a row card brings back its whole row. `zoom` opens a conceptual inside view; `closeup` changes the camera. Automatic camera following is disabled.

```text
board
title text="1. Find the address"
icon id=browser kind=laptop label="Browser" at=250,300
icon id=dns kind=book label="DNS directory" right=browser
say who=me text="Your browser asks DNS for the website address."
+ arrow from=browser to=dns label="asks"
```

## Desktop and Circle actions

Implemented in [screen.js](../../renderer/screen.js):

- `board`: open the whiteboard from a quick or Circle answer. Allowed only when the Whiteboard switch is on (D-015, D-016).
- Whiteboard off (`ANSWER: quick`): nothing opens. Actions outside the on-page set (`icon`, `title`, `token`, `row`, `bars`, `table`, `send`, `board`…) are skipped with a console warning instead of opening a drawing area, and no generated pictures are requested (D-016). The on-page set is `OFF_BOARD_OK` plus `arrow` between marks and `draw` with `px:` points.
- `note id items="name: words; name: words" title pick`: short list card; a new note replaces the earlier one. `pick` matches an item by number, exact name, then the name sharing the longest start with it (I-90). On the screen, notes and code cards avoid mark labels, and mark labels avoid cards (I-98).
- `mark id box="x0,y0,x1,y1" style label [color]`: mark pixels within the sent crop. `style=pulse` adds rings that throb (a heart, a pump, a signal). `color=red|blue|green|orange|purple|yellow|pink|teal|black` (default orange). `px:x,y` addresses crop pixels in supported position fields. Labels go in the margin outside the circle, on the mark's side, with a leader line.
- `arrow from=<mark> to=<mark> label`: an arrow between two marks, drawn on the screen without a board.
- `draw id points="px:x,y …" [closed=1] label`: a path over the screen; `closed=1` outlines an area.
- Circle `mark … box=` and `flow`/`draw … points=` coordinates are snapped onto the real words, parts and strokes of the circled image on the user's computer before playback and caching ([snap.js](../../brain/snap.js); see the architecture). Scripts replayed with `SHOT_SCRIPT` are not snapped.
- `flow id points="px:x,y …" [color] [label]` or `flow id from=<mark> to=<mark> [via="px:…"]`: something moving along a path on the page. The track draws itself, then arrowheads keep gliding along it until the lesson ends (blood in a vessel, current in a wire, data along a diagram line). The dim gets a bright band along the path. Implemented as `ScreenFlow`, a screen mark: it stays across scenes, `point` works on it, and its label goes in the margin by the path's middle.
- `picture id about parts title` and `show id part`: generated SVG card with named parts; requires picture events from the brain. Plain script replay alone does not regenerate pictures. On the board the card waits off stage until its first `show` or `flow` (it used to sit empty, titled, for scenes before that; I-92). On the screen (no board) the card is smaller and placed beside the stickman; it does not open a board. With Medium (one picture a lesson), a lesson that already started a `model3d … make=` gets no picture (I-94). Pictures render under the canvas, so canvas things (notes, labels, arrows, bubbles) always draw on top.
- `photo id of="search words" parts="a,b_c" title` and `show id part`: a real photo or diagram from Wikimedia Commons in the same card ([photo.js](../../brain/photo.js)). The brain searches, downloads a ~900 px copy and asks the model once where each part is; `show` then rings that one part (the last ring fades, any order) and the stickman points at it. A credit line (author, licence, Wikimedia Commons) sits under the picture. Whiteboard lessons only, at most two a lesson, and only with the `photos` setting on. The brain drops a photo line in a lesson that already builds a `model3d … make=`, in the `tech`, `maths`, `business` and `law` domains, and when its search words share no word with the question, page or script so far (`photoFits`, I-86, I-93). No picture found: a drawn `picture` instead if the model slider draws pictures, else the card goes away. Replays without the brain need `SHOT_PICS` (see testing).
- Pictures and photos sketch themselves in: an edge drawing of the photo is revealed by scribbling pencil strokes over about 2.6 s, then the photo fades in under it.
- `flow id on=<picture or photo> path="part,part,part" [color] [label]`: animation on a picture. A smooth track draws itself through the centres of those parts in order, then glowing beads with tails keep moving along it (blood through the heart, water up a stem). Parts not yet shown are found from their drawn shapes or rings. Without `on=`, a `path` whose parts all belong to one picture also counts. Earlier flows on the same picture keep running, paler, and only the newest keeps its label (I-89). A path part the picture does not have (the lungs on a heart diagram) breaks the track there instead of joining its neighbours across the picture; the beads jump the gap.
- `code id lang title`, pipe-prefixed source lines, `end`: dedicated code card. `code id line=3` emphasizes a line. See [codeblock.js](../../brain/codeblock.js).

```text
code id=example lang=python title="A small function"
| def double(value):
|     return value * 2
end
```

## Reader actions

[ReaderRunner](../../reader/readerrunner.js) adds `page n`, `scroll quote=`, quote-based pointing/highlight/underline/circle, `note quote= text=`, and `pluck quote= id=`. Quotes refer to text in the app's PDF reader, not arbitrary application DOM. Reader chat adds `chat` and `back` through its own prompt and runner. See [demo-lines.txt](../../reader/demo-lines.txt) and [demo-chat-lines.txt](../../reader/demo-chat-lines.txt).

## Metadata and recipes

The brain intercepts `meta domain=`, `learn ...`, and `memo text=`; these are not animation steps. Memory changes are gated and bounded; cached replays do not reapply `learn`. `memo` records a concise thread summary.

[recipes.txt](../../data/recipes.txt) is the canonical recipe format and built-in library (`battle`, `trade`, `journey`, `growth`, `cycle`). Recipes expand into existing actions, can use parameters and guards, and may nest up to four levels. Recipe content contributes to the prompt version hash. Learned recipes are separate per-user data and cannot replace built-in names.

Prompt versions on 2026-12-06: desktop `v44-<recipe hash>-<form letter><hash of the prompt text>` (one system prompt per answer form: `q` quick, `b` board, `a` auto; board prompts differ by own pictures, real photos and voice), Circle `s2-<hash>`, modeller `m3d-v3`, reader `r5`, chat `c5`, learned moves `m2`. See `systemFor` in `brain/prompt.js` (I-101). Check exports in `brain/prompt.js` when changing them; these values are not a substitute for the source.
