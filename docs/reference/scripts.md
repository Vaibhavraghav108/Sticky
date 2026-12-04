# Lesson script reference

The wire format is one action per line: `action key=value`. Quote multi-word values; points use `x,y`. A leading `+` runs alongside the preceding action. JSON step objects are also accepted. `me` is the narrator. Board coordinates use a 1000 × 600 virtual space.

[brain/prompt.js](../../brain/prompt.js) defines model-facing instructions; [lineformat.js](../../renderer/engine/lineformat.js) parses lines; [runner.js](../../renderer/engine/runner.js) implements shared actions. This is a navigation reference, not a second exhaustive parser specification.

## Shared board actions

| Group | Actions and principal fields |
| --- | --- |
| Actors | `spawn id at label color`, `despawn id`, `group id n at label kind` |
| Movement | `walk/run/jump who to`, `move id to ms`, `fly id path ms`, `fall who`, `rise who` |
| Expression | `pose who pose`, `point/face who at`, `mood who mood`, `anim who what` |
| Narration | `say/think who text`, optional `ms`, `mood`; `say … speak="…"` = what is said aloud when the voice is on (the bubble keeps `text`) |
| Scene | `title text`, `clear`, `zoom target title`, `closeup target`, `wide` |
| Labels and objects | `write/text id text`, `token id text holder/in`, `box id label value`, `icon id kind label holder` |
| Relations | `arrow from to label`, `measure from to text`, `draw id points` (a `draw` with `kind`/`at` but no points is drawn as an icon), `highlight/cross/circle target` |
| Values | `pickup/hold who item`, `drop who into/at`, `throw who item to`, `send item from via to text`, `set id value/text` |
| Tables | `table id rows="key=value; key=value"`, `lookup who in key` |
| Data | `row id items`, `links from to weights`, `bars id items="name=value; ..."`, `grid/vector id values` |
| Step tracing | `compare a b` (two cards rise; the sign shows <, >, = or ≠), `swap a b` (trade places; row card names stay with positions, so `nums1` is always the leftmost card); `set id=<row> text="1,3,5,8"` updates every card. Bare numbers such as `id2` name a card of the last row |
| Grid operations | `scan id grid with=<filter grid> stride label` (sliding window; with a filter, multiply and add into a new grid id; without, `size` and `how=max\|avg\|sum\|min`), `reduce id grid size how label` (pooling: blocks become one cell) |
| Crowds and action | `attack who at with losses winner`, `act who how on kind`, `shoot who at with` |
| Effects and control | `shock who text`, `shake ms`, `remove id/ids`, `wait ms`, JSON `together` with `steps` |

Place objects with `at=x,y`, relative keys (`right`, `left`, `above`, `below`, `near`), or automatic flow. Placement seeks free space; movement and dense layouts can still overlap. Unknown actions or missing references warn/skip. Some malformed output is normalized: animals/places spawned as people become icons; crowd labels can become groups; walking an icon moves it.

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
- `note id items="name: words; name: words" title pick`: short list card; a new note replaces the earlier one.
- `mark id box="x0,y0,x1,y1" style label [color]`: mark pixels within the sent crop. `style=pulse` adds rings that throb (a heart, a pump, a signal). `color=red|blue|green|orange|purple|yellow|pink|teal|black` (default orange). `px:x,y` addresses crop pixels in supported position fields. Labels go in the margin outside the circle, on the mark's side, with a leader line.
- `arrow from=<mark> to=<mark> label`: an arrow between two marks, drawn on the screen without a board.
- `draw id points="px:x,y …" [closed=1] label`: a path over the screen; `closed=1` outlines an area.
- Circle `mark … box=` and `flow`/`draw … points=` coordinates are snapped onto the real words, parts and strokes of the circled image on the user's computer before playback and caching ([snap.js](../../brain/snap.js); see the architecture). Scripts replayed with `SHOT_SCRIPT` are not snapped.
- `flow id points="px:x,y …" [color] [label]` or `flow id from=<mark> to=<mark> [via="px:…"]`: something moving along a path on the page. The track draws itself, then arrowheads keep gliding along it until the lesson ends (blood in a vessel, current in a wire, data along a diagram line). The dim gets a bright band along the path. Implemented as `ScreenFlow`, a screen mark: it stays across scenes, `point` works on it, and its label goes in the margin by the path's middle.
- `picture id about parts title` and `show id part`: generated SVG card with named parts; requires picture events from the brain. Plain script replay alone does not regenerate pictures. On the screen (no board) the card is smaller and placed beside the stickman; it does not open a board. Pictures render under the canvas, so canvas things (notes, labels, arrows, bubbles) always draw on top.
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

Prompt version baseline on 2026-12-04: desktop `v37-<recipe hash>`, Circle `s1-<hash>`, reader `r5`, chat `c5`, learned moves `m2`. Check exports in `brain/prompt.js` when changing them; these values are not a substitute for the source.
