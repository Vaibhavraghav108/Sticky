# Stickman Tutor

A stickman that lives on your desktop and **acts out** explanations: it spawns helpers,
draws boxes and arrows, writes text, and carries and throws values around, instead of
giving you a wall of text.

## Run

```bash
npm install     # first time only (everything stays in ./node_modules)
npm start
```

| Do this | What happens |
|---|---|
| Left-click the stickman | Plays the next demo (click again to stop) |
| Drag the stickman | Picks it up by the head and moves it |
| Right-click the stickman | Menu: demos, stop, speed, quit |
| `Ctrl+Alt+Q` | Quit |

`npm run shot` plays both demos and saves frames to `./shots` (for checking animations
without watching the screen).

## How it works

```
main.js            Electron: transparent always-on-top window; only the parts in use catch clicks
renderer/
  app.js           mouse handling, menu commands, demo selection
  demos.js         hand-written lesson scripts (what Claude/Codex will generate later)
  engine/
    stickman.js    skeleton, poses, walk/run cycle, springy joints, arm IK
    props.js       text, value chips, boxes, icons, arrows, highlight/cross/circle, bubbles
    runner.js      runs a lesson script step by step (all the actions below)
    stage.js       frame loop, drawing, click regions
    sketch.js      hand-drawn wobbly lines that can "draw themselves"
    clock.js       tweens / timing
```

On Linux it runs through XWayland (`--ozone-platform=x11`) because Wayland doesn't let
apps keep windows on top or pass clicks through.

## Lesson script format

A lesson is a JSON list of steps. Coordinates are in a 1000 x 600 stage. The main
stickman is `"me"` and starts at `[90, 540]`. Anywhere a position is expected you can
also pass the id of an actor or prop.

| Action | Fields |
|---|---|
| `spawn` / `despawn` | `id`, `at`, `to?`, `label?`, `color?` (blue, orange, green, purple, red, teal) |
| `walk` / `run` / `jump` | `who`, `to` |
| `pose` | `who`, `pose` (stand, explain, point, think, cheer, shrug, crouch, wave, catch), `at?`, `ms?` |
| `point` / `face` | `who`, `at` |
| `say` / `think` | `who`, `text` (speech bubble, typed out) |
| `write` | `id`, `text`, `at`, `who?` (stickman writes it by hand), `size?` |
| `text` | `id`, `text`, `at` (just appears) |
| `token` | `id`, `text`, `at` or `holder` or `in` (a value card you can carry) |
| `box` | `id`, `at`, `label?`, `value?`, `w?`, `h?`, `who?` |
| `icon` | `id`, `kind` (laptop, server, book, globe, cloud, database, file, person, lock), `at`, `label?` |
| `arrow` | `from`, `to`, `label?`, `bend?`, `dashed?` |
| `highlight` / `cross` / `circle` | `target` |
| `pickup` / `drop` / `throw` | `who`, `item`, `into` / `at` / `to` |
| `set` | `id`, `text` or `value` (change a value in place) |
| `move` / `remove` / `clear` / `wait` | |
| `together` | `steps: [...]` (runs in parallel) |

Unknown actions or missing ids are skipped with a warning, so an imperfect script never
crashes the show.

## Next steps

1. Connect Claude Code (`claude -p --output-format stream-json`) and Codex (`codex exec --json`)
   so tapping the stickman sends your selected text, page or screenshot and the
   returned script plays while it streams in.
2. Python code tracer (in `myenv`) so code is animated from its real execution.
3. Browser extension to send the current page or selection.
