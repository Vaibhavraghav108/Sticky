# Lesson script reference

The wire format is one action per line: `action key=value`. Quote multi-word values; points use `x,y`. A leading `+` runs alongside the preceding action. JSON step objects are also accepted. `me` is the narrator. Board coordinates use a 1000 × 600 virtual space.

[brain/prompt.js](../../brain/prompt.js) defines model-facing instructions; [lineformat.js](../../renderer/engine/lineformat.js) parses lines; [runner.js](../../renderer/engine/runner.js) implements shared actions. This is a navigation reference, not a second exhaustive parser specification.

## Shared board actions

| Group | Actions and principal fields |
| --- | --- |
| Actors | `spawn id at label color`, `despawn id`, `group id n at label kind` |
| Movement | `walk/run/jump who to`, `move id to ms`, `fly id path ms`, `fall who`, `rise who` |
| Expression | `pose who pose`, `point/face who at`, `mood who mood`, `anim who what` |
| Narration | `say/think who text`, optional `ms`, `mood` |
| Scene | `title text`, `clear`, `zoom target title`, `closeup target`, `wide` |
| Labels and objects | `write/text id text`, `token id text holder/in`, `box id label value`, `icon id kind label holder` |
| Relations | `arrow from to label`, `measure from to text`, `draw id points`, `highlight/cross/circle target` |
| Values | `pickup/hold who item`, `drop who into/at`, `throw who item to`, `send item from via to text`, `set id value/text` |
| Tables | `table id rows="key=value; key=value"`, `lookup who in key` |
| Data | `row id items`, `links from to weights`, `bars id items="name=value; ..."`, `grid/vector id values` |
| Crowds and action | `attack who at with losses winner`, `act who how on kind`, `shoot who at with` |
| Effects and control | `shock who text`, `shake ms`, `remove id/ids`, `wait ms`, JSON `together` with `steps` |

Place objects with `at=x,y`, relative keys (`right`, `left`, `above`, `below`, `near`), or automatic flow. Placement seeks free space; movement and dense layouts can still overlap. Unknown actions or missing references warn/skip. Some malformed output is normalized: animals/places spawned as people become icons; crowd labels can become groups; walking an icon moves it.

A `title` can clear an occupied board. Scene memory revives referenced objects from earlier scenes. `zoom` opens a conceptual inside view; `closeup` changes the camera. Automatic camera following is disabled.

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

- `board`: open the whiteboard from a quick or Circle answer.
- `note id items="name: words; name: words" title pick`: short list card; a new note replaces the earlier one.
- `mark id box="x0,y0,x1,y1" style label`: mark pixels within the sent crop. `px:x,y` addresses crop pixels in supported position fields.
- `picture id about parts title` and `show id part`: generated SVG card with named parts; requires picture events from the brain. Plain script replay alone does not regenerate pictures.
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

Prompt version baseline on 2026-12-02: desktop `v27-<recipe hash>`, Circle `s1-<hash>`, reader `r4`, chat `c4`, learned moves `m2`. Check exports in `brain/prompt.js` when changing them; these values are not a substitute for the source.
