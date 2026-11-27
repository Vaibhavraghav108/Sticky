# AGENTS.md: Stickman Tutor (project memory and handoff)

This file is the shared memory for AI coding agents (Claude Code, Codex, etc.) and for
humans picking up the project. **Read it fully before changing anything.** It records
what the project is, every decision made so far and why, how the code works, what has
and hasn't been verified, and exactly where to continue. Keep it up to date: when you
make a significant decision or finish a milestone, update the relevant section.

`CLAUDE.md` just imports this file, so Claude Code and Codex read the same thing.

---

## 1. The vision (from the project owner)

When you're reading something you don't understand (a PDF, a blog post, a web page,
a piece of code), you shouldn't have to copy it into a chatbot and read a long text
answer. **Reading explanations is tiring; people understand faster by seeing.**

So the idea is a **small stickman, drawn with thin lines, that always floats on top of the
desktop.** You tap it, it takes what you're looking at (screenshot, page URL, selected
text or code), sends it to an AI (**Claude Code or Codex**, the user can choose either),
and the AI decides how the stickman should **act the concept out**:

- the stickman moves, points, walks, jumps, throws and carries things
- it **spawns extra stickmen** when the idea needs several actors (client and server,
  one per recursive call…)
- it **creates its own props**: boxes, arrows, icons, labels, and text that writes
  itself out letter by letter like an LLM streaming
- e.g. **recursion:** each call is a stickman; values are carried in hands, dropped into
  boxes and passed back up
- e.g. **"how the internet works":** stickmen pass packets, a DNS stickman looks up
  addresses in a phonebook, arrows draw themselves to servers

### Hard requirements and preferences (do not drift from these)

1. **No generated video.** Animation is live, on an overlay over the desktop.
2. **Visual first, minimal reading.** Speech bubbles stay short (one sentence). Never
   fall back to paragraphs of text.
3. **The stickman makes its own props on its own stage.** It does **not** grab or move
   real windows or real page text (we considered that and the owner explicitly
   preferred self-made props; it's also simpler and works on Wayland).
4. **Style inspiration** is Alan Becker's *Animator vs. Animation* (the energy of a
   stick figure that's alive on a computer). **But the character must be original.**
   Do not copy Becker's characters, colours, look or scenes. We build in the genre and
   don't recreate his work.
5. **Both Claude Code and Codex** should be usable as the "brain", through the user's
   existing subscriptions (no separate API bill needed).
6. The owner doesn't want to hand-animate. All animation is **procedural in code**;
   agents tune it from feedback ("walk is too slow", "throw should be snappier").
7. `myenv/` is a **Python** venv in the repo root (git-ignored). Keep Python tooling
   (e.g. the future code tracer) inside it. Node deps stay local in `node_modules/`.
   Don't install anything system-wide.

---

## 2. Research done (Nov 2026): what already exists

There is **no existing project that does this combination.** Closest pieces:

| Repo | What it is | Relevance |
|---|---|---|
| https://github.com/Nishant8677/ClickTutor_AI | PyQt6 transparent overlay, OCR + vision LLM, animated highlights | Screen-understanding pipeline idea; no stickman |
| https://github.com/gonemedia/aipointer | Point at screen and ask (binaries only) | Text answers only |
| https://github.com/Raphael00110/Stickman-Buddy | Stickman desktop pet + local Ollama chat | Doesn't read the screen or teach |
| https://github.com/pwdro2brb/stickman-desktop | Stickman overlay agent | Only sees window titles |
| https://github.com/faisalforreal/stickman-animation | Stickman rig, 2-bone IK, storyboard runner (video) | Rigging ideas |
| https://github.com/monolabsdev/desktop-copilot, Peekoo, WindowPet, QimoBar | Tauri desktop pets/overlays | Overlay window techniques |
| https://github.com/IMMINJU/claude-pet, https://github.com/KebeliSamet0/clawd | Claude-themed desktop pets | Mascots only |
| Generative Manim, Manimator, Code2Video | LLM → Manim video | Prompting ideas for "concept → scenes"; video output is not what we want |
| https://pythontutor.com | Real execution traces → visualisation | **Model for the code tracer (see roadmap)** |

---

## 3. Key architecture decisions (and why)

### 3.1 The AI writes a *script*, never animation code
The AI outputs a short JSON list of high-level actions (`spawn`, `walk`, `write`,
`pickup`, `throw`, `arrow`, …). A fixed, hand-built engine plays them.
- **Reliable:** the engine only accepts known actions; bad steps are skipped and the
  show can't crash. Generated code would break often.
- **Fast and cheap:** a 20-step script is a few hundred tokens.
- **Streamable:** steps can play while the rest is still being generated.

### 3.2 For code, trace the real execution (planned)
For "explain this recursion/loop", **run the code with a tracer** (Python
`sys.settrace`; Babel instrumentation for JS) to get the real calls, returns and
values, and map them to script steps. The LLM only picks the metaphor and short
narration. That way the animation can never show wrong values.

### 3.3 Electron now, Tauri possible later
- The owner's machine (Ubuntu, **GNOME on Wayland**) had Node but not Rust or the
  WebKitGTK dev libraries that Tauri needs. Electron works with npm alone and no sudo.
- The engine is plain browser JS (canvas), so moving to Tauri later means rewriting
  only `main.js`/`preload.js`.
- Electron version installed: **45.5.0**.

### 3.4 Linux/Wayland specifics
- Wayland doesn't let apps keep windows always-on-top, read the global cursor, or take
  free screenshots. We **force XWayland** (`--ozone-platform=x11` +
  `ELECTRON_OZONE_PLATFORM_HINT=x11` in `npm start`).
- **Click-through on Linux** uses `win.setShape(rects)`: the window's shape is set to
  the union of everything currently drawn (stickmen, bubbles, props, stage backdrop).
  Outside the shape, clicks go to the apps underneath. Note that **drawing outside the
  shape is clipped**, so everything drawn must be included in `stage.allBounds()`.
- **macOS/Windows** instead use `setIgnoreMouseEvents(true, { forward: true })`. The
  renderer toggles `set-interactive` on mousemove depending on whether the cursor is
  over the stickman or stage. **Untested on Mac so far.**

### 3.5 Stage is docked bottom-right
Scripts use a virtual **1000 x 600** coordinate space. It's scaled (max 1.0, at most
~58% of screen width and ~62% of height) and docked at the bottom-right corner so the
page being read stays visible. The main stickman idles in the bottom-right corner, runs
onto the stage when a lesson starts, and runs back afterwards. During a lesson a faint
paper backdrop is drawn behind the stage for readability on any background.

### 3.6 Look
- Thin ink lines (`#1f2328`, 2–2.4px) with a **white halo** underneath so they read on
  dark and light backgrounds.
- Hand-drawn feel: shapes are turned into slightly wobbly polylines with a **fixed seed
  per prop** (no jitter between frames) and can be drawn partially, so boxes, arrows
  and icons draw themselves.
- Font: **Patrick Hand** (local, from `@fontsource/patrick-hand`).
- Helper stickmen get accent colours (blue, orange, green, purple, red, teal) and a
  label under their feet.

---

## 4. How the code works

```
package.json        npm start / npm run shot (Electron, forced X11 on Linux)
main.js             Electron main: transparent frameless always-on-top window over the
                    work area, click-through (setShape on Linux / ignoreMouseEvents
                    elsewhere), right-click menu, Ctrl+Alt+Q quit, --shot frame capture
preload.js          contextBridge `window.overlay`: setHitRects, setInteractive,
                    showMenu, onCommand, platform
renderer/
  index.html        canvas + CSP + local font
  app.js            creates Stage, main stickman "me", Runner; mouse: click = play next
                    demo / stop, drag = carry it by the head, hover = wave;
                    window.play(script) for DevTools
  demos.js          hand-written lessons: `dns`, `recursion` (reference scripts)
  engine/
    clock.js        Clock with tweens (promises), global speed, abort()/reset()
    sketch.js       hand-drawn helpers: sketchPath (seeded wobble), drawPaths
                    (partial draw + halo), drawText, measure, wrap, colours, font
    stickman.js     Stickman class: skeleton, POSES, walk/run cycle, springs, IK
    props.js        Label (text / value chip), Box, Icon, Arrow, Mark
                    (highlight/cross/circle), Bubble, Poof
    stage.js        Stage: registry, frame loop, held-item hand IK, draw order,
                    hit rects, stage↔screen transform
    runner.js       Runner: plays a script; one `do_<action>` method per action
```

### 4.1 Stickman rig (`stickman.js`)
- Bones (×`SIZE` = 1.3): spine 30, neck 5, head radius 8.5, upper arm 16, forearm 15,
  thigh 19, shin 19 → roughly 117px tall.
- **Angle convention:** 0 = straight down, +π/2 = forward (the facing direction), π = up.
  Elbow and knee angles are relative to the parent bone. Pose keys: `lean, tilt, aS, aE,
  bS, bE, aH, aK, bH, bK` (a = front limb, b = back limb; S/E shoulder/elbow; H/K
  hip/knee).
- `POSES`: stand, explain, point, think, cheer, shrug, crouch, write, catch, windup,
  release, jump, wave, dangle.
- Every joint is a **damped spring** toward the pose target (k 170/c 15 idle, k 320/c 30
  while moving), which gives follow-through and overshoot. Idle breathing adds small
  sine motion.
- **Walk/run cycle** is procedural; the phase advances with the distance actually
  travelled, so the feet don't slide. Run = more lean and bigger swings.
- Feet stay on the ground: the hip height is computed from the legs' vertical extent.
- **Arm IK** (`ik()`, analytic two-bone, elbow chosen to point down): `reach.a`/`reach.b
  = { pt, w }` blends the hand from its normal position (w=0) to a target (w=1). Used for
  pointing, writing (hand follows the text cursor), picking up, and holding.
- **Turning** smooths `facingVis` toward ±1, so the figure squashes through zero width,
  like a quick spin.
- A tiny eye dot shows which way it's looking.

### 4.2 Runner (`runner.js`)
- `play(script)`: `beginLesson()` (backdrop fades in, "me" runs to [90,540]) → each step
  in order → `endLesson()` (everything fades out, helpers despawn, "me" runs home).
- `stop()`: `clock.abort()` makes every tween finish instantly, the loop exits, then
  the clock is reset so the exit animation plays.
- `exec(step)` calls `do_<step.do>`; unknown actions or missing ids only warn.
- Helpers: `point(ref)` (centre of an id or a literal [x,y]), `edgePoint` (arrow ends
  stop at bounding boxes), `standPoint(actor, ref)` (stand beside a thing), `walkTo`
  (walk under 260 units, run above).
- Carrying: `actor.held = prop; prop.holder = actor`; the stage positions held props in
  front of the chest and IK's both hands onto them each frame. Taking a value out of a
  box leaves its text as the box's value (like a returned value staying in its frame).

### 4.3 Script format (this is what the AI must output)
Coordinates are in stage units (1000 x 600). The main stickman id is `"me"`. Any
position can be `[x,y]` or an id.

| Action | Fields |
|---|---|
| `spawn` / `despawn` | `id`, `at` ([x,y] or an actor id to "split off" from), `to?`, `label?`, `color?` |
| `walk` / `run` / `jump` | `who`, `to` |
| `pose` | `who`, `pose`, `at?`, `ms?` |
| `point` / `face` | `who`, `at` |
| `say` / `think` | `who`, `text`, `ms?` (bubble types out, then auto-hides) |
| `write` | `id`, `text`, `at`, `who?`, `size?`, `color?` |
| `text` | `id`, `text`, `at`, `size?` |
| `token` | `id`, `text`, `at` \| `holder` \| `in` |
| `box` | `id`, `at`, `label?`, `value?`, `w?`, `h?`, `who?` |
| `icon` | `id`, `kind` (laptop, server, book, globe, cloud, database, file, person, lock), `at`, `label?`, `who?` |
| `arrow` | `from`, `to`, `label?`, `bend?` (default 0.15), `dashed?` |
| `highlight` / `cross` / `circle` | `target` |
| `pickup` | `who`, `item` |
| `drop` | `who`, `into?` (box id) \| `at?` |
| `throw` | `who`, `item?`, `to` (actor = they catch it; box = it lands inside; or a point) |
| `set` | `id`, `text` \| `value` |
| `move` | `id`, `to`, `ms?` |
| `remove` | `id` \| `ids` |
| `clear`, `wait` (`ms`) | |
| `together` | `steps: [...]` (run in parallel) |

See `renderer/demos.js` for two complete, tested examples.

---

## 5. Status

### Done and verified (on Ubuntu, GNOME Wayland via XWayland)
- Overlay window, transparent, always on top; main stickman idles bottom-right.
- Engine: about 30 actions, 14 poses, walk/run, IK, carrying, throwing and catching,
  boxes holding values, self-drawing shapes, typing text, speech bubbles, spawn/despawn
  poofs.
- Both demos play start to finish with no console errors. This was verified with
  `npm run shot` frame captures: the stickman enters, writes, spawns helpers, throws
  and catches, boxes update 1 → 2 → 6, the circle and highlight appear, and the
  stickman returns home.

### Not yet verified
- **Real click-through on GNOME** (setShape under XWayland): whether clicks pass to
  apps outside the stickman/stage. The owner needs to test it.
- **macOS:** the setIgnoreMouseEvents+forward path, always-on-top over full-screen apps
  (may need `win.setAlwaysOnTop(true, 'screen-saver')` + `app.dock.hide()`), and
  Retina scaling.
- Multi-monitor (window currently covers the primary display's work area only).

### Known rough edges / ideas
- Bubbles aren't clamped to the stage edges (they can go off-screen at the far right).
- Actors can walk on top of boxes (no avoidance); fine for now.
- There's no "stage" for actors to stand on other than their own y. That's
  intentionally a free 2.5D floor.
- Animation polish to do: squash-and-stretch on landing, anticipation before walks,
  smear frames on fast throws, facial expressions (eyes/mouth), sitting pose, more icons.

---

## 6. Roadmap: continue from here

### Step 1: Connect the AI brain (next task)
Goal: tap the stickman → send context → script streams in → stickman plays it live.

1. **Provider adapter** (in the Electron main process, Node):
   - **Claude Code:** spawn `claude -p --output-format stream-json --verbose` (or the
     Claude Agent SDK, `@anthropic-ai/claude-agent-sdk`) with a system prompt. This uses
     the user's Claude subscription.
   - **Codex:** `codex exec --json` (or `@openai/codex-sdk`), using the user's ChatGPT
     subscription.
   - Both should be selectable from the right-click menu and remembered in a config file.
   - Verify current CLI flags with `claude --help` / `codex exec --help` before coding.
     They change between versions. Installed when written: Claude Code 2.1.332,
     codex-cli 0.169.0.
2. **System prompt** = the script spec from §4.3 + the rules: max ~25 steps, bubbles ≤ 12
   words, prefer showing over saying, use spawned stickmen for separate roles, stay
   inside 1000 x 600, keep "me" as the narrator, end with a one-line takeaway. Include
   both demos as few-shot examples. Keep this prompt **static**, so prompt caching
   applies.
3. **Output as JSON Lines** (one step per line). Parse each complete line as it arrives
   and push it into a queue the Runner consumes, so animation starts after the first
   step (~1–2 s) instead of after the whole response. Runner needs a `playStream()` that
   awaits the next step from the queue.
4. **Input context:** start with the **clipboard / selected text** (cheapest, works
   everywhere: on Linux read the PRIMARY selection with Electron `clipboard.readText('selection')`).
   Then add screenshots via `desktopCapturer` (on Wayland this goes through the portal
   permission dialog); crop/downscale before sending.
5. While waiting for the first step, show a "thinking" idle (think pose + "hmm…" bubble).
6. Validate each step loosely (known action, required fields); skip bad ones.

### Step 2: Code tracer (uses `myenv`)
Python script `tracer/trace.py`, run with `myenv/bin/python -I`, which executes a
snippet with `sys.settrace` in a sandboxed subprocess with time and step limits, and
emits call/return/line events + local values as JSON. A mapper turns the events into
script steps (each call = spawn a helper with the call as its label; return = carry
the value back and despawn). The LLM only adds narration. Later: JS via Babel
instrumentation.

### Step 3: Browser extension
A small Chrome/Firefox extension that sends the page URL, title and selected text to
the app over a localhost WebSocket (only accept connections from the extension).

### Step 4: Latency and cost
- Keep a warm CLI session instead of spawning per tap.
- Two-tier: a fast/cheap model gives an instant first reaction + outline; a stronger
  model fills in the script.
- Cache scripts by a hash of the input content, so replays are instant and free.
- Prefer text over images; crop and downscale screenshots.

### Step 5: Polish
Voice (local TTS such as Piper, optional), more poses and icons, stage dragging and
resizing, bubble clamping, a settings panel, and packaging (electron-builder) for Mac
and Linux.

---

## 7. Development workflow

```bash
npm install          # local deps only (electron, @fontsource/patrick-hand)
npm start            # run the overlay
npm run shot         # auto-play both demos and save PNG frames to ./shots
                     # env: SHOT_DIR, SHOT_EVERY (ms, default 1500), SHOT_TOTAL (ms, default 30000)
```
- **Checking animations without watching:** run `npm run shot`, then composite the
  transparent frames onto a coloured background and tile them into a contact sheet
  (PIL is available in `myenv`). Look at the sheet. This is how the demos were verified.
- Renderer console output is forwarded to the terminal as `[renderer:N] …`.
- In DevTools you can call `play([...steps])` to try a script directly.
- Coding style: plain ES modules, no bundler and no framework; keep the engine
  dependency-free. Comments explain *why*. Keep actions forgiving (warn and skip, never
  throw out of `exec`).

### Notes for macOS
- `npm start` sets `ELECTRON_OZONE_PLATFORM_HINT`/`--ozone-platform=x11`; these are
  harmless on macOS. If they cause trouble, add a separate `start:mac` script without them.
- Consider `app.dock.hide()` so the overlay doesn't show in the Dock, and
  `win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`.
- Screen recording permission is needed later for screenshots (System Settings →
  Privacy & Security → Screen Recording).

---

## 8. History
- **2026-11-27:** Research, design decisions and the first engine + two demos built
  (Claude Code session, Opus 5.5). The old contents of this folder (an unrelated
  "Ground Truth" Python project) were deleted at the owner's request; only `myenv/` was
  kept.
