# Test and debug Sticky

Run commands from the repository root after `npm install`. Choose checks for the changed subsystem.

## All unit tests

```bash
npm test          # node --test over brain/, renderer/, renderer/engine/ and tools/ (*.test.mjs); no AI, no window
npm run test:py   # guidance's change grid (needs the system Python with GStreamer and cairo)
```

`npm test` also runs in GitHub Actions on every push and pull request ([.github/workflows/test.yml](../../.github/workflows/test.yml), Ubuntu, Node 24, `npm ci --ignore-scripts`, so Electron is not downloaded). It does not cover the rendered, desktop or live AI checks below.

## Node checks

```bash
node --test brain/codex.test.mjs
node --test brain/audience.test.mjs
node brain/threads.test.mjs
node --test brain/pass-through.test.mjs   # Linux click-through through the dim: hit rects and cursor decision (I-136)
node --test brain/note.test.mjs           # the thread note and its budget
node brain/history-wiring.test.mjs        # saving questions and answers, fake provider
node tools/test-memory-recall.js --live   # real AI calls: see docs/working/short-term-memory.md
node tools/test-memory-recall.js --live --long   # 4 real calls: numbers buried in a long document
node tools/test-memory-recall.js --live --recap   # 12 real calls: five pages, then a recap
node tools/test-memory-recall.js --live --circle   # 4 real calls; first run tools/render-fixtures.js in Electron
node tools/test-memory-recall.js --live --shorter   # 6 real calls: is "shorter" shorter?
node tools/test-audience-prompt.js
node tools/test-moves.mjs
node --test brain/qtype.test.mjs brain/answermode.test.mjs   # question types and when an answer is drawn (D-036)
node --test renderer/card-layout.test.mjs                    # the answer card, drawing patch and screenshot places; the kit step's answer line
```

All three also run in `npm test` (234 passed on 2026-12-11, Linux).

Inspect a test's prerequisites before running it. Listing these commands is not a claim that every check was rerun for the documentation rewrite. `test-moves.mjs` compares motion math against the source convention.

## Renderer and desktop checks

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/test-desktop-design.js   # also each Settings tab: one nav width, labels clear of the cards (I-266); shots/design-settings-<tab>.png
env -u ELECTRON_RUN_AS_NODE npx electron tools/test-answer-pager.js   # earlier answers (‹ ›, Alt+arrows) and Esc one layer per press (I-241, I-242)
env -u ELECTRON_RUN_AS_NODE npx electron tools/test-card-extras.js    # the card's Copy menu (text, answer as a picture), Quiz me with canned questions, Pin it; own data folder (COPY_SHOT, QUIZ_SHOT, PIN_SHOT=<png> save pictures)
env -u ELECTRON_RUN_AS_NODE npx electron tools/test-stickman-place.js   # where he goes when a guide or a question starts, and bubbles at the screen's top (I-250..I-252); frames in shots/place-*.png
node tools/test-ui-scenarios.js all
node tools/test-mac-selection.js all
```

Linux click-through while the screen is dimmed (I-136): `env -u ELECTRON_RUN_AS_NODE npx electron tools/test-clickthrough.js --ozone-platform=x11 --no-sandbox` opens a small see-through overlay at 140..640 × 140..440, changes its shape and mouse-ignore state as `main.js` does, and reads the X11 drawing and input shapes back (python3 with libX11 and libXext). It sends no input. It does not prove a click reaches another app: on GNOME XWayland XTest fake input does not move the pointer, so that needs a real mouse. `node --test brain/pass-through.test.mjs` checks the hit-rect messages and the cursor decision.

The first uses the real renderer with fake IPC; it drives the answer card (`#chat`) and passed on 2026-12-11 (Linux), after failing before the card on "history reachable without a current conversation". The latter two drive macOS apps and real input: quit your normal Sticky instance first and keep the desktop available. Check fixture assertions when UI intentionally changes; do not equate a stale selector failure with a product regression.

On Ubuntu, Electron may abort before any window opens with either of two Chromium sandbox errors: `No usable sandbox` (AppArmor restricts unprivileged user namespaces), or `The SUID sandbox helper binary was found, but is not configured correctly` (`node_modules/electron/dist/chrome-sandbox` is not owned by root with mode 4755), followed by a `SIGTRAP` exit. Add `--no-sandbox` only to a test invocation when required, for example `env -u ELECTRON_RUN_AS_NODE npx electron tools/test-desktop-design.js --no-sandbox`; do not change production defaults (I-17).

### Window tests off your screen (Linux)

Every Electron test and `npm run shot` opens real windows. To keep them off your desktop (and away from your mouse, I-21), run them on a hidden Wayland display with a private session bus (I-271):

```bash
# once per login: a headless GNOME Shell with its own display "sticky-hidden" (leave it running)
dbus-run-session -- gnome-shell --headless --wayland --no-x11 --virtual-monitor 1920x1080 --wayland-display=sticky-hidden &

# a renderer test
XDG_CONFIG_HOME=$(mktemp -d) dbus-run-session -- env -u ELECTRON_RUN_AS_NODE -u DISPLAY \
  WAYLAND_DISPLAY=sticky-hidden ELECTRON_OZONE_PLATFORM_HINT=wayland \
  node_modules/.bin/electron tools/test-desktop-design.js --ozone-platform=wayland --no-sandbox

# frame captures: STICKY_OZONE=wayland makes tools/start.js (npm start, npm run shot) and tools/bench-render.js use Wayland
XDG_CONFIG_HOME=$(mktemp -d) SHOT_DIR=/tmp/frames STICKY_OZONE=wayland dbus-run-session -- env -u ELECTRON_RUN_AS_NODE -u DISPLAY \
  WAYLAND_DISPLAY=sticky-hidden npm run shot -- --no-sandbox
```

- **Why the private bus:** on Wayland, Electron registers its global shortcuts through xdg-desktop-portal on the session bus. On your real bus that can pop a permission dialog on your screen even though the window is hidden (seen 2026-12-16, Linux: `org.freedesktop.portal.Request.Close` in the log). `dbus-run-session` starts a private bus and portal that live only for that run. A `Failed to call method: org.freedesktop.portal.Request.Close` line and a `secrets` warning from the private portal are harmless.
- **Why the temporary config folder:** the app reads and writes its settings, history and caches there; a fresh one keeps your real data out of the test and the test out of your data.
- **Defaults stay X11:** without `STICKY_OZONE=wayland`, `tools/start.js` and `tools/bench-render.js` pass `--ozone-platform=x11`, which needs `DISPLAY` (the real screen). The app itself needs X11 for its overlay (see README); Wayland is only for these hidden test runs.
- Frames are captured from the app's own window (`capturePage`), so they work on the hidden display. Checks that need the real desktop (click-through, global keys, Circle's screen capture, guidance) are not covered by these runs.

## Lesson quality

```bash
node --test brain/lessoncheck.test.mjs
node --test brain/snap.test.mjs                     # Circle snapping on made-up images
node --test renderer/engine/molecule-shape.test.mjs # 3D molecule shapes: textbook angles, flat rings
node --test renderer/engine/kit3d.test.mjs          # 3D kit: layouts, spans, explode, pipes, flows
node --test renderer/engine/label-sides.test.mjs    # 3D part names: nearest side, in order, no crossing leaders (I-140)
node --test brain/photo.test.mjs                    # real pictures: parsing, ranking, boxes, sizes (no network, no AI)
node --test renderer/engine/model3d-build.test.mjs  # 3D builder: helpers, mirror/instances, failures, paths, checks
node --test brain/model3d.test.mjs                  # 3D modeller: line parsing, streamed sections, its prompt example builds, part repair
node --test brain/recipeblock.test.mjs              # a lesson's own recipe … end block: parsing and checks
node --test brain/prompt.test.mjs                   # per-form system prompts: quick prompt has no board rules, versions differ, language line
node --test renderer/engine/lineformat.test.mjs     # script line parser: unquoted multi-word values, bare [mood], junk lines
node --test brain/modellib.test.mjs                 # 3D model library: subject matching, replay, adapt, clear
node --test renderer/engine/model3d-check.test.mjs  # free 3D model checks: floating and tiny parts
node --test brain/usage.test.mjs                    # Settings usage: pictures, photos and 3D models are parts of a lesson, not lessons
node tools/lesson-bench.js cache                    # score lessons in the app's cache (free)
node tools/lesson-bench.js script tools/lessons/alexnet-scan.txt
node tools/lesson-bench.js live --tier fast --limit 5   # real AI calls: costs usage
node tools/bench-render.js shots/bench/<run>             # replay each script in the app, measure the screen (no AI call)
node tools/bench-render.js shots/bench/<run> --judge     # plus one vision call per lesson (smart tier): costs usage
```

[bench-render.js](../../tools/bench-render.js) scores what the learner sees, where `lessoncheck` scores only the script text. For each `<name>.txt` in the folder (with `<name>.pics.json` when there is one) it replays the lesson with `npm run shot` in a temporary config folder, reads the app's own logs (`[lesson-end]`, `[overlap-summary]` from [overlapcheck.js](../../renderer/overlapcheck.js), renderer warnings), and makes a contact sheet of up to 8 frames with [bench-sheet.py](../../tools/bench-sheet.py) (`myenv/` Python with Pillow). The sheet also gives **board use**: the mean share of a 10 × 6 grid of board cells with something drawn in them (low means small things on a big empty board, I-100). With `--judge`, the sheet and the question go to the selected provider with a fixed rubric (understand, visual, readable, layout, motion, correct, overall, 1 to 10) and the three main problems and fixes. Output: `<run>/render-<time>/report.md`, `results.json`, the sheets and the frames. Options: `--only a,b`, `--limit n`, `--every ms` (2500), `--max ms` (180000 per lesson), `--tiles n`, `--judge-tier fast|smart|best`. It needs a display and opens the real overlay, so keep the mouse off it (I-21); a lesson takes about as long as it plays.

The judge sees still frames, not motion or speech, and it can be wrong: on 2026-12-08 it said a DNS table highlighted the wrong row when the sheet showed the right one. Treat its scores as a trend over many lessons and read the sheets before acting on one lesson's problems. Compare runs with the same judge tier.

[lessoncheck.js](../../brain/lessoncheck.js) is a heuristic: it counts whether scenes show changes or only talk, and flags still scenes, objects rebuilt per scene, and picture-heavy lessons. It does not judge correctness. It also reports `moods` (different feelings the stickman shows) and `meActs` (lines where the stickman takes part in the story), and `longSays` (bubbles over the learner level's word limit), `remade` (a thing written out again with the same id in a later scene, where naming it would bring it back), `unused` (made and never named again) and `echoes` (a `speak=` that only repeats its bubble); these are measured, not scored, so bench scores stay comparable. `live` runs [lesson-bench.json](../../tools/lesson-bench.json) (30 questions over ten explanation shapes) through the real brain in a temporary data folder, then writes `shots/bench/<time>/report.md`, a replayable `<name>.txt` per question and, when it had pictures or photos, `<name>.pics.json`. Real pictures are on (`--no-photos` turns them off); in plain Node the vision call sees see-through diagrams on black, so its rings can be worse than in the app. Compare runs with the same provider, tier and depth.

For a live Circle check without touching the app's real cache, usage log or settings, point the config folder at a temporary directory and use a fixture image (never a capture of a real desktop; `SHOT_SCREENSHOT` takes the file name in `shots/fixtures`, with or without `.png`, and a name that is not there stops the capture instead of using the real screen): `XDG_CONFIG_HOME=$(mktemp -d) SHOT_TIER=smart SHOT_SCREENSHOT=<name in shots/fixtures> SHOT_SCREEN="how does this work?" SHOT_CIRCLE="x,y,w,h" npm run shot` (Linux; costs usage). Composite the frames over `screen.png` in the shot folder to see the result. Without an AI call, replay a hand-written Circle script with `SHOT_CIRCLE="x,y,w,h" SHOT_SCRIPT=/absolute/path/to/lesson.txt npm run shot` (pixel coordinates are relative to the circle; a fresh config has Draw when I ask, and a canned script replays as a written answer unless `SHOT_ANSWER=board`, so board lines log `whiteboard off: skipped`), and composite the frames over the fixture yourself.

## Try the chat UI by hand

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/chat-playground.js
```

The answer card is the `#chat` element (text field `#chat-input`; [D-036](../../history.md#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words)); the old `#ask` box, `#chat-dock`, notes panel and floating lesson bar are gone. `tools/test-desktop-design.js` and the capture scripts drive `#chat`; the capture and bench tools still assume the old layout in places (I-181). `tools/test-ui-scenarios.js` and `tools/test-mac-selection.js` were changed to match but have not been run since (they need macOS and real input; I-117). The playground only needs the renderer files and the same IPC.

A normal window with the real renderer and thread store, canned answers, a temporary data folder, no AI calls and no screen capture. The **Playground** menu makes the next answer fail, pretends 31 minutes passed, starts Circle it or starts over. It does not prove overlay focus, click-through or global Esc: check those in the real app.

## Replay without Claude

```bash
npm run shot
SHOT_DEMO=dns npm run shot
SHOT_SCRIPT=/absolute/path/to/lesson.txt npm run shot
SHOT_SETTINGS=1 npm run shot
SHOT_IDLE=1 SHOT_WHATSNEW=0.2.0 npm run shot   # "What's new" as after an upgrade to that version (lines from data/whats-new.json); without SHOT_IDLE the test lesson plays and the lines are skipped
SHOT_QUIZ=<file of JSON lines> npm run shot   # Quiz me answers from the file, no AI call (format: brain/quiz.js)
SHOT_SETUP_AI=none SHOT_EYES=1 npm run shot   # first-run AI setup as a new user sees it: every provider shown as not installed, Settings opens on AI and stays (I-248); logs [setup-ai]. Close any running Sticky first: they share the data and graphics cache
SHOT_MOVES='backflip;wave' npm run shot
SHOT_DRAG=throw npm run shot
SHOT_ANSWER=board SHOT_SCRIPT=/absolute/path/to/lesson.txt SHOT_ASIDE=/absolute/path/to/aside.txt SHOT_TALK=/absolute/path/to/question.wav@9000 npm run shot   # hold-to-talk without a microphone: the recorded question is heard by the real Whisper and answered with the canned aside (no AI call); logs [talk] heard and [talk] aside
SHOT_GLIDE="x,y,w,h" SHOT_SCREENSHOT=blog-1 SHOT_SCRIPT=/absolute/path/to/lesson.txt npm run shot   # glide to ask without a key or mouse: a fake glide over that part (glowing trail, 1.5 s), then the lesson on it with no outline; logs [glide] test area. Or: python3 tools/visual-run.py blog-1 "530,100,860,540" tools/lessons/visual-light.txt glide-light --glide
SHOT_PICTURE=forex-page SHOT_SCRIPT=/absolute/path/to/lesson.txt npm run shot   # a fixture (shots/fixtures/<name>.png) arrives as a just-taken screenshot: a thumbnail in the answer card, then the script plays on it with its marks hidden until the thumbnail is clicked (add SHOT_PIC_OPEN=<ms> to click it then; logs [picopen]) (its px in the size the AI gets: longest side 1280). Without SHOT_SCRIPT, add SHOT_ASK=__open__ (else the demos play)
SHOT_SHAPE=1 SHOT_PICTURE=forex-page SHOT_SCRIPT=/absolute/path/to/lesson.txt npm run shot   # logs the overlay's drawing region as [shape] [[x,y,w,h],…]: Linux draws only inside it (X11 shape) but shot frames ignore it, so check that the picture and the drawing patch are in it (I-180)
SHOT_GUIDE=$PWD/tools/lessons/guide-demo.txt SHOT_SCREENSHOT=forex-page npm run shot   # guidance without a window share or AI calls: the file's reply lines play as steps 4 s apart (badge, orange ring, stickman pointing), then done
SHOT_GUIDE=$PWD/tools/lessons/guide-demo.txt SHOT_GUIDE_PICK=1 SHOT_SCREENSHOT=forex-page npm run shot   # the Windows/macOS window picker with five made-up windows (I-273); no steps follow
/usr/bin/python3 -I brain/changegrid_test.py   # guidance's change detector on drawn frames through the real GStreamer shrink: typed words and cell values seen, a blinking caret not (system Python, no screen share)
env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron --no-sandbox --ozone-platform=x11 tools/guide-eval --tier smart --cases menu-add,ide-run --max-calls 2   # guidance box accuracy on local scenes (REAL model calls: one per case, plus one per boxed case with --zoom <tier>); --dry is free
SHOT_DRAG=turn3d SHOT_SCRIPT=/absolute/path/to/3d-lesson.txt npm run shot   # drags the first 3D card after 9 s; logs [turn3d] yaw before -> after
SHOT_DRAG=zoom3d SHOT_ANSWER=quick SHOT_TOTAL=95000 SHOT_PICS=$PWD/tools/lessons/jet-3d.pics.json SHOT_SCRIPT=$PWD/tools/lessons/jet-3d.txt npm run shot   # 8 wheel notches in over the model after 9 s, its zoom logged every 4 s through the lesson, after it, then 8 notches out
SHOT_DRAG=spin3d SHOT_ANSWER=board SHOT_EVERY=1000 SHOT_TOTAL=50000 SHOT_PICS=$PWD/tools/lessons/pi-3d.pics.json SHOT_SCRIPT=$PWD/tools/lessons/pi-3d.txt npm run shot   # once the model shows 4 parts, a slow 8 s drag turns it about a full turn (part names while turning); logs [spin3d]
SHOT_DRAG=move3d SHOT_ANSWER=quick SHOT_EVERY=1000 SHOT_TOTAL=45000 SHOT_PICS=$PWD/tools/lessons/pi-3d.pics.json SHOT_SCRIPT=$PWD/tools/lessons/pi-3d.txt npm run shot   # once the model shows 4 parts, drags it by its name pill 45 % of the screen (or board) to the left; logs [move3d] grip hit, cursor, before -> after, and the spot 6 s later
SHOT_ANSWER=quick SHOT_PICS=$PWD/tools/lessons/pi-board-3d.pics.json SHOT_SCRIPT=$PWD/tools/lessons/pi-board-3d.txt npm run shot   # a library Pi model whose board is marked skin (stays solid), names on what is seen, a run=on flow (I-138..I-140); composite frames over shots/fixtures/dark-terminal.png
SHOT_PICS=/absolute/path/to/name.pics.json SHOT_SCRIPT=/absolute/path/to/name.txt npm run shot   # a lesson with its saved pictures or photos, no calls (a cached 3D model's one { head, pieces } entry is accepted as it is)
SHOT_LESSONS=play npm run shot
SHOT_ANSWER=board SHOT_PICS=$PWD/tools/lessons/jet-3d.pics.json SHOT_SCRIPT=$PWD/tools/lessons/jet-3d.txt npm run shot   # a made 3D jet through the real sandbox, no calls
```

`SHOT_DRAG=zoom3d` proves the 3D zoom persists (D-021): every `[zoom3d]` line shows `mag` (1 = as the lesson framed it), the grown view, the camera pan, and lesson state (`cut`, `explode`, `flow`, `pinned`, `playing`). The `zoomed in`, every `during lesson` and the `after lesson` line must show the same `mag` while `cut`, `explode` and `flow` change; `zoomed out` must show `mag 1.00`, `off 0,0`, `pan 0.00,0.00`. Give `SHOT_TOTAL` enough time for the lesson to end (the jet replay takes about 75 s quick, longer on the board). The events are synthetic; a real mouse wheel and touchpad need a hand check.

`tools/lessons/jet-3d.pics.json` is built from the hand-written model code in `tools/lessons/jet-3d.model.txt`; rebuild it after editing that file (see the `jet-3d` entry in the changelog). `SHOT_ANSWER=quick` replays the same lesson as a written answer.

Default captures go to ignored `shots/`. Override `SHOT_DIR`, `SHOT_TOTAL` (milliseconds), and `SHOT_EVERY` (milliseconds). For a user's bad lesson, find the relevant JSON in their `cache/`, extract its script lines into a text file, then use `SHOT_SCRIPT`. Plain replay does not regenerate streamed SVG pictures or photos; pass their saved events with `SHOT_PICS` (the live bench writes `<name>.pics.json`). Environment values must not contain spaces, or the shot run breaks; if the repository path has one (for example a folder named `Ground Truth`), link the folder to a path without one (`ln -s "$PWD" /tmp/sticky`) and use that path.

Keep the screen awake: GNOME idle blanking previously reduced rendering to about 1 fps and invalidated timing and overlap conclusions. Real mouse input can change or stop an overlay capture (I-21). Run these when nobody uses the desktop. `--shot` isolates some state, not every cache/log write; see [data reference](../reference/settings-and-data.md#test-isolation).

Useful modes: `SHOT_IDLE=1`, `SHOT_HOUR=8`, `SHOT_IDLE_MODE=lively`, `SHOT_SIZE=1.35`, `SHOT_SETTINGS=tab:<id>` (opens that tab: `ai` for AI and cost, `lessons` for Answers, `look` for Stickman, `memory`; the old `talk` and `about` open Stickman and AI and cost), `SHOT_ASK=__welcome__` (the first-launch welcome line on the empty card), `SHOT_ANIMATE_WAIT=<ms>` (delays the canned Show me drawing, to see "Drawing it…"), `SHOT_SETTINGS=gear` (opens the chat and clicks its ⚙ button), `SHOT_DRAG=place` (logs `[place] dropped at` x, y), `SHOT_DRAG=high`, `SHOT_TIER=fast|smart|best` (model slider), `SHOT_THEME=light|dark` (Settings → Theme), `SHOT_ANSWER=quick|board|auto`, `SHOT_DEMO=dns SHOT_BOARD_MOVE=1` (drag, resize and reset the whiteboard). Idle-interruption checks must use Lively mode; Still mode previously hid a real bug.

## Test on the Mac from the Linux box

Write and test on Linux, then run the same working tree (uncommitted edits included) on the Mac with one command:

```bash
npm run mac            # sync, npm ci only if package-lock.json changed, restart app, stream log
npm run mac -- stop    # quit the Mac copy
npm run mac -- log     # stream the log again
npm run mac -- shell   # shell in the Mac folder
npm run mac -- sync    # sync only
```

[tools/mac.sh](../../tools/mac.sh) uses rsync over SSH, not Git, so nothing is pushed. It skips `.git/`, `node_modules/` and everything in `.gitignore`. The Mac copy lives in `~/sticky-test`, separate from any Mac checkout.

One-time setup:

1. Mac: System Settings → General → Sharing → Remote Login on. Stay logged in to the desktop.
2. Mac: install Node (same major as Linux) so `zsh -lc 'node -v'` works over SSH.
3. Linux: `ssh-copy-id you@mac-address`, then add a `Host mac` entry to `~/.ssh/config`. Tailscale is the easy way to reach the Mac from anywhere.
4. Optional: `~/.config/sticky-mac.env` (all worktrees) or `.env.mac` at the repo root (one worktree, ignored) with `STICKY_MAC_HOST=...` and `STICKY_MAC_DIR=...`.

The app starts in the Mac's logged-in GUI session through `launchctl asuser`. macOS may ask for Screen Recording or Accessibility permission for Electron on first run; grant it on the Mac.

`SHOT_TALK=<file.wav>@<ms>` feeds that recording (a WAV of 16-bit PCM or 32-bit float, any rate; the first channel, resampled to 16 kHz) to hold-to-talk at that time. It needs the Whisper model already downloaded (or it downloads, about 490 MB); point `XDG_CONFIG_HOME` at a temporary folder with `stickman-tutor/hear` linked to the real model folder to keep other state isolated. `node --test brain/talkkey.test.mjs` checks the hold key's down/up logic; the real key, the portal permission dialog and a real microphone need a person.

## Kit lessons

Kit lessons (D-032) replay without an AI call from a script of `kit` blocks: `SHOT_ANSWER=board SHOT_SCRIPT="$PWD/tools/kit-demos/heart.txt" npm run shot`, or many at once with `node tools/bench-render.js <folder of .txt scripts>`. `SHOT_ESC="12000"` presses the global Esc at those times after start-up (logs `[esc] stop (test)`; one layer per press, I-241: `SHOT_ESC=13000,18000` with the heart demo stops the drawing, then closes the card). `SHOT_CONTROL="pause@9000,pause@15000,stop@22000"` clicks the answer card's real step-bar buttons at those times and logs `[control]`; any `data-act` works: `pause` (a toggle), `back`, `next`, `didntGet` (an AI call), `stop`, and `bigger` (⤢/⤡: the drawing patch to the board's size and back). A kit lesson draws in the drawing patch beside the card; with `SHOT_BOARD_MOVE=1` (engine board, or ⤢) the kit card should follow the board. A step stuck in a loop should log `kit card stopped: its code was stuck` within about 3 s while the lesson goes on. `SHOT_KIT_BREAK=error` (or `stuck`) breaks a live kit lesson's first step, to check the engine fallback: the log shows `[kit] lesson 1 broken (…): the engine's lesson instead`, then an engine lesson for the same question (two calls). A live kit lesson (costs usage, about $0.02–0.05 with Sonnet): `XDG_CONFIG_HOME=$(mktemp -d) SHOT_TIER=smart SHOT_ANSWER=board SHOT_ASK='How does a fridge keep food cold?' npm run shot` (a how question is drawn with `SHOT_ANSWER=quick` too; a Low request runs on Medium and logs `"tier":"smart","chosenTier":"fast"`); the `[brain]` line shows `"kit":true` and `firstLineMs`. `STICKY_KIT=0` gives the same question the engine's lesson, for comparison. The Low fallback (I-159; only with `STICKY_KIT_LOW=1`, which keeps Haiku for trials): `STICKY_KIT_LOW=1 STICKY_KIT_LOW_WAIT_MS=500 SHOT_TIER=fast SHOT_ASK='What causes inflation?'` always falls back (Haiku writes nothing before about 1.2 s): the log shows `Low kit lesson silent after 500 ms`, then `[kit] lesson 1 broken (slow start)` and an engine lesson (two Haiku calls). A live Circle kit lesson needs a drawn answer (a how question, draw words, or Always draw): for Always draw write `{"answer":"board"}` to `stickman-tutor/settings.json` in the temporary config folder, then run with `SHOT_SCREENSHOT`, `SHOT_SCREEN` and `SHOT_CIRCLE` as in the Circle check above; the usage line shows `"kind":"screen","kit":true`. `STICKY_KIT_CIRCLE=0` gives the engine's Circle lesson instead. Own pictures in kit lessons: a question whose answer has a real look ("How do our lungs work?") usually gets a `picture` line; the usage log then has a `"kind":"picture"` line, and the frames show its parts appearing over several steps. `KIT_PICTURES=0` turns them off for a comparison. 3D in kit lessons: ask for it ("Show me a jet engine in 3D and how it works"); the usage log has a `"kind":"model3d"` line, and the frames should show the model over the kit's canvas from about step 2, its parts shown and glowing as the captions name them. A cache file with its `pics` replays the same with `SHOT_SCRIPT` and `SHOT_PICS` (no AI call). A kit script replayed with `SHOT_SCRIPT` and `SHOT_PICS` (or as `<name>.txt` and `<name>.pics.json` in a `tools/bench-render.js` folder; a cache file's `lines` and `pics` work as they are) plays as a kit lesson, its pictures shown by `K.photo`. Kit library: run a live kit question to the end, then a reworded one with the same `XDG_CONFIG_HOME`; the first logs `[kitlib] kept "…"`, the second a `[brain]` line with `"library":{…}` and no model call.

## Live AI checks

These use the selected CLI and can consume allowance:

```bash
SHOT_ASK='How does a vaccine work?' npm run shot
SHOT_EXPLAIN='https://example.com' npm run shot
SHOT_SCREEN='What does this mean?' SHOT_CIRCLE='100,100,500,300' npm run shot
```

For provider latency checks, use the same text question, tier, and answer mode with an isolated, empty cache for each run. Compare `firstLineMs` with `ms` in `usage.jsonl`. Claude lessons also log `apiStartMs`, the time from sending the question to the API's first event (it includes the CLI's start, about 0.2-0.5 s, when no warm process was ready). `firstLineMs` minus `apiStartMs` is the time Claude spent writing the first line; when a later first line comes with a later `apiStartMs`, the service was slower, not the prompt (I-164). Compare runs from the same hour: the API's first event varied from 0.9 to 4.9 s for a one-word Sonnet reply on 2026-12-09. For Codex, `transport: "app-server"` identifies streaming and `transport: "exec"` identifies the compatibility path.

The last captures real desktop content within the chosen region. Use sample material, never private content. For scripted fixtures:

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/render-fixtures.js
node tools/test-scenarios.js quick-tts
```

[scenarios.json](../../tools/scenarios.json) defines quick answers, board lessons, Circle follow-ups/clicks, and multi-page thread scenarios. The harness writes reports and contact sheets under `shots/scenarios/`, refuses a blanked GNOME screen, and uses fixture screenshots. Scenarios can make live Claude calls. Overlap sampling is diagnostic, not proof that nothing overlapped.

`SHOT_SEQ` (a JSON list, the format at `runSeq` in [app.js](../../renderer/app.js)) also runs on its own with `npm run shot`: typed questions (one typed while a lesson plays is a mid-lesson question), waits, clicks, keys, and `{"chip":"<data-act>"}`, a click on an answer-card chip if it is shown (logs `[seq] chip … clicked|hidden|no button`; with `"look":true` it only logs `shown` or `hidden`). A drawing, then Picture it (two live calls and a picture, about $0.10; Linux, hidden display, 2026-12-17): `SHOT_TIER=smart SHOT_TOTAL=200000 SHOT_SEQ='[{"ask":"How does a fridge keep food cold? Draw it"},{"wait":"end"},{"chip":"pictureit"},{"wait":"end"}]' npm run shot`; the log has `[pictureit]` and a `"kind":"picture"` usage line.

## README images

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/capture-docs.js
```

This captures the real renderer into `docs/images/ask.png`, `whiteboard.png`, and `circle.png`, using canned script events and sample reading content. It does not call Claude, capture the actual desktop, or write user data. It opens a visible Electron window. Images demonstrate presentation; they do not prove live AI output, OS capture permissions, or full interaction behavior. Inspect every PNG before publishing and refresh when the pictured UI changes materially.

## Evidence and known gaps

Earlier evidence is imported from the original project notes, not rerun by this rewrite:

| Date | Platform | Evidence | Limits |
| --- | --- | --- | --- |
| 2026-11-27–30 | Ubuntu GNOME/Wayland via XWayland | Owner used ask/lessons; automated cached replays, demos, idle captures | Many later surfaces lacked human verification |
| 2026-11-28 | macOS | Selection/UI harness results recorded | Permission denial paths incomplete |
| 2026-11-29 | macOS / platform not always recorded | Memory tests and live prompts | Do not infer full-platform approval |
| 2026-12-01 | Ubuntu GNOME/Wayland | Scenario rerun reported quick/Circle/thread success | Board runs interrupted by real input; overlap work incomplete |

New verification belongs in [changelog.md](../../changelog.md), including command, date, platform, result, and limits. Open test gaps remain in [issues.md](../../issues.md).

For macOS selection permissions, launch-chain Accessibility matters: a terminal launch can inherit terminal authorization. Standalone testing can use `open -n node_modules/electron/dist/Electron.app --args "$PWD"`. Circle capture separately needs Screen Recording permission. No blanket claim of macOS or Windows support is warranted by an isolated renderer capture.
