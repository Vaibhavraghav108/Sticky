# Stickman Tutor

A stickman that lives on your desktop and **acts out** explanations: it spawns helpers,
draws boxes and arrows, writes text, and carries and throws values around, instead of
giving you a wall of text.

## Run

```bash
npm install     # first time only (everything stays in ./node_modules)
npm start
```

Needs [Claude Code](https://claude.com/claude-code) installed and logged in (`claude`).

| Do this | What happens |
|---|---|
| Left-click the stickman (or `Ctrl+Alt+Space`) | A text box opens: type a question and press Enter. Selected text (Linux) / copied text (Mac/Windows) is attached automatically; Enter on an empty box explains it. Click again while it plays to stop |
| Drop a PDF, code file, link or text onto the stickman | It explains that |
| `Ctrl+Alt+E` | Explain the current selection without clicking |
| Drag the stickman | Picks it up by the head and moves it |
| Right-click the stickman | Menu: ask, explain a file, quality (Fast/Smart/Best), demos (DNS, recursion, bird hunter, witness positions), stop, speed, colour pictures (beta), Settings…, quit |
| `Ctrl+Alt+Q` | Quit |

`npm run shot` plays both demos and saves frames to `./shots` (for checking animations
without watching the screen).

## Page mode (browser extension)

The stickman can also explain the web page you are reading **on the page itself**: it
highlights the real words, points at them, lifts a word off the page and draws in the
margins, and scrolls. Build with `node tools/build-extension.js`, load `extension/` unpacked
in Chrome, pair it from the app's right-click menu, then press Ctrl+Shift+Y on any page.
See [extension/README.md](extension/README.md).

## How it works

```
selection / file / link → brain/context.js (extract + trim to ~1,100 tokens)
  → cache → brain/claude.js (lean `claude -p`, streamed) → one action per line
  → renderer plays each line as it arrives
```
A typical web page costs ~3k input + ~350 output tokens on Haiku (about $0.001),
the first movement comes ~2–3 s after the tap, and repeats are free from the cache.
See AGENTS.md for the measurements and every design decision.

```
main.js            Electron: transparent always-on-top window; only the parts in use catch clicks
brain/             content extraction + trimming, Claude Code runner, prompt, cache
tools/build-icons.js  builds renderer/assets/icons.js from Tabler Icons (MIT)
tools/build-pictures.js  builds renderer/assets/pictures/ (colour pictures, beta setting, off by default) from Microsoft Fluent Emoji Flat (MIT); licence in that folder
renderer/
  app.js           mouse, drag & drop, menu commands, streaming AI lines into the runner
  settings.js/.css Settings panel (quality + cost, depth, speed, pictures, usage, shortcuts)
  demos.js         hand-written example lessons (same steps Claude generates)
  engine/
    stickman.js    skeleton, poses, walk/run cycle, springy joints, arm IK
    props.js       text, value chips, boxes, icons, arrows, highlight/cross/circle, bubbles
    runner.js      runs a lesson script step by step (all the actions below)
    stage.js       frame loop, drawing, click regions
    sketch.js      hand-drawn wobbly lines that can "draw themselves"
    clock.js       tweens / timing
    lineformat.js  parses the compact lines Claude writes; queue for streaming
```

On Linux it runs through XWayland (`--ozone-platform=x11`) because Wayland doesn't let
apps keep windows on top or pass clicks through.

## Lesson script format

Claude writes one action per line (`throw who=me to=dns`); each line becomes one step. Coordinates are in a 1000 x 600 stage. The main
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
| `icon` | `id`, `kind` (any noun: matched against ~4,600 line icons, e.g. house, car, bird, pistol, brain), `at` or `holder`, `label?`, `size?` |
| `shoot` | `who`, `at`, `with?` (bullet, arrow, stone, beam) |
| `fall` / `rise` | `who` or `id`, `to?`, `side?` |
| `fly` | `id` or `who`, `path` ("x,y x,y ..."), `ms?` |
| `hold` | `who`, `item` |
| `measure` | `from`, `to`, `text` (distance ruler) |
| `shock` / `shake` | `who`, `text?` / `ms?` |
| `draw` | `id`, `points`, `closed?`, `label?` |
| `arrow` | `from`, `to`, `label?`, `bend?`, `dashed?` |
| `highlight` / `cross` / `circle` | `target` |
| `pickup` / `drop` / `throw` | `who`, `item`, `into` / `at` / `to` |
| `set` | `id`, `text` or `value` (change a value in place) |
| `move` / `remove` / `clear` / `wait` | |
| `together` | `steps: [...]` (runs in parallel) |

Unknown actions or missing ids are skipped with a warning, so an imperfect script never
crashes the show.

## Next steps

1. Python code tracer (in `myenv`) so code is animated from its real execution.
2. Browser extension (page context and YouTube transcripts).
3. Product work: Claude API provider, packaging, onboarding. See AGENTS.md §6.
