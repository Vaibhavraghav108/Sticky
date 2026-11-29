# AGENTS.md: Stickman Tutor (project memory and handoff)

This file is the shared memory for AI coding agents (Claude Code, Codex, etc.) and for
humans picking up the project. **Read it fully before changing anything.** It records
what the project is, every decision made so far and why, how the code works, what has
and hasn't been verified, and exactly where to continue. Keep it up to date: when you
make a significant decision or finish a milestone, update the relevant section.

`CLAUDE.md` just imports this file, so Claude Code and Codex read the same thing.

---

## 0. START HERE: where we left off (keep this section current)

**Last updated: 2026-11-28 (session 2 + macOS PR merged into `main`).**

**State:** working Electron overlay. Tap the stickman → ask box (type a question and/or
use freshly selected text) → Claude Code streams a compact script → our engine acts it
out on a whiteboard docked bottom-right, in numbered scenes written for a 10-year-old.
Right-click menu: Explain **Simple / Deep**, **Go deeper on the last lesson**, Quality
**Fast (Haiku) / Smart (Sonnet) / Best (Opus)**, 4 demos (DNS, recursion, bird hunter,
witness positions), speed, stop. Drag the stickman by its head; it **runs** onto the
board for a lesson and runs back to the bottom-right corner (drag-to-fly was tried and
removed, §3.8e). It has a **face with moods**, blinks, squashes and stretches, and kicks up
dust (§3.8g). Drop a file/link on it to explain that. Prompt **v12**: fuller scenes
(≥3 labelled parts each), `table`/`lookup` to show what happens inside, `closeup`
only when Claude asks for it, slower pacing (§3.8f).

**Git:** https://github.com/Vaibhavraghav108/Sticky. **`main` has everything** up to the
end of session 3 (merged 2026-11-28): session 2, the Mac PRs #1–#3 (full-screen overlay,
re-tap fix, menu bar icon) and session 3 (ask box follow and vanish, `table`/`lookup`,
`closeup`, moods/face/squash/effects, prompt v12, slower pacing, drag-to-fly removed).
Session 3 has only been checked with frame captures on Linux; nobody has used it by hand
yet, and it has never run on a Mac. Work on a branch (dev rule 4). `myenv/`,
`node_modules/` and `shots/` are git-ignored; run `npm install` after cloning (no new npm
deps in session 3).

**Open issues:** see [`issues.md`](issues.md) (dev rule 5).

**Next steps:**
0. **PDF reader prototype** (branch `pdf-reader-prototype`, PR #6, §3.8h): works in frame captures
   (replay + one real Sonnet lesson). Owner to try it by hand: right-click → "Read a PDF with me…".
   **Reader chat** (branch `reader-chat`, stacked on #6, §3.8i): ask doubts in a chat panel while
   the page is explained; each doubt is a detour and the main lesson resumes. Frame captures only.
   **User memory** (branch `user-memory`, stacked on #6, §3.8j): per-domain level (new → expert),
   onboarding, memory panel, visible "Memory updated" chips. Built; checked with live calls and frame
   captures. Owner to try: first launch onboarding, the panel, Too simple/hard, Undo.
1. **Owner to try session 2 on the real desktop** (`npm start`), and the Mac collaborator
   on macOS: Simple vs Deep, Best (Opus), drag-to-fly, landing, flying home. Nothing
   from session 2 has been used by a human yet; all checks were frame captures.
2. **Privacy check (before selling):** in one Haiku script an actor was named `asta`, the
   username, probably from the working-directory path Claude Code puts in its context.
   Check what the CLI sends with `--system-prompt` and run it in a neutral temp dir.
3. **Screenshot input** ("explain my screen"): not built. On GNOME Wayland it needs the
   xdg-desktop-portal permission dialog (Electron `desktopCapturer`); on macOS, the
   Screen Recording permission. Send downscaled/cropped, only on explicit request
   (images cost far more tokens than text). Text sources stay the default.
4. **Legal / professional mode** (discussed for a lawyer use case): neutral precise tone,
   timeline strip, top-down map view, numbered evidence markers, "illustrative only"
   label, stick to stated facts and mark assumptions. Partly covered already by
   shoot/fall/measure + the `case` demo.

**How the owner works / communicates:** writes informal English (typos are normal); wants
plain-language explanations and honest status (what works, what doesn't). Prefers
seeing results (frame captures) over long text. Building this as a product to sell,
so efficiency (tokens, speed) and polish matter. Tests on Ubuntu (GNOME/Wayland). A
friend continues on a Mac. Wants the stickman to feel **cute and alive** (flying when
dragged, landing and standing, not floating around), and lessons a **10-year-old** can
follow, with an option to go deeper. Cares about safe commands (flagged an unchecked
`rm -rf`). Asks for commits/pushes explicitly.

### Owner test log (real usage feedback, newest last)
| What they tried | What went wrong | Fix |
|---|---|---|
| Click stickman to open the ask box | Nothing appeared; `sel.trim is not a function` | Electron 45 `clipboard.readText()` returns a Promise; `readSelection()` now awaits it; the box opens even if the read fails |
| Ask box auto-attached text | It attached old terminal text they had highlighted | Only attach selections that are new since app start / the last question |
| "a bird is flying over a village, a hunter came, shot him down, take him to his house" | Bird was a stickman; gun appeared near the narrator, not the hunter | `spawn` of an animal/object makes an icon; `icon at=<actor>` goes into the hand; prompt v5 rules; airborne birds flap and bob |
| "how does a vaccine work" | Things drawn huge, outside the whiteboard | Claude wrote `size=60` (pixels); sizes over 4 are now treated as pixels and clamped 0.35–2.2; props are clipped to the board; a long `shock` text becomes "!" + a speech bubble; prompt v6 |
| Same vaccine lesson (after fix) | Labels and arrows overlap | Auto-layout (§3.8c): verified by replaying the cached vaccine script; arrow labels and bubbles no longer cover things |
| Asked to compare Haiku vs Opus on "how the internet works in detail" | Wants lessons a 10-year-old understands, plus a deeper mode explaining every part | Opus tier, Simple/Deep, title/send/zoom verbs, scene memory, prompt v9 (§3.8d) |
| "If I move the stickman it should fly; after a lesson it should come back to where I dragged it" | It always ran back to the bottom-right corner | Drag-to-fly + saved home spot, flies to/from lessons (§3.8e) |
| Same feature, first version | "It keeps floating, I don't want that" | It now does a small landing and **stands** at the drop spot; it never idles floating |
| macOS, over a full-screen app: tap stickman, close the box, tap again | Second tap lagged and the box didn't open until switching apps and back | `win.blur()` on macOS is orderOut + orderBack, which kicked the overlay out of the full-screen Space state and left the app active with no key window. `blur-window` is now a no-op on macOS, and the window uses `acceptFirstMouse: true`. Fix written 2026-11-28, waiting for a retest on the Mac |
| Opened the ask box, then dragged the stickman | The box stayed where it was | The box follows the stickman every frame while open (flips below it near the top of the screen) |
| Wish: box shouldn't hang around unused | (request) | An empty box with no typing for 9 s shrinks and flies into the stickman's head; it reaches out, then gives a little hop. Esc/click/blur close the same way. Typed text is never thrown away |
| Automatic camera (zooms/pans to follow every step) | "I don't like this camera zooming thing" | Removed. The camera only moves on `closeup` (Claude decides) and goes back on `wide` / next scene (§3.8f) |
| DNS demo | "Very few objects; show how it checks inside the phonebook" | DNS demo rebuilt (4 scenes, router, house analogy, recap); new `table` + `lookup`: the phonebook opens into a table, DNS points at each row, misses fade, the match turns green. Prompt v10/v11: ≥3 labelled parts per scene, concrete example, show the inside |
| Lessons | "A little fast, the user can't keep up" | Bubbles stay up 1.1 s + 55 ms/char (was 0.65 s + 32 ms), typing 30 ms/char, 350 ms between steps, 700 ms after each title |
| (request) "Make it cute and alive: face, squash/stretch, dust and motion effects" | | Built §3.8g: face with 9 moods, blinking, glances, foot tap while waiting, squash & stretch, anticipation, dust, run lines, speed trails, sparkles, poofs; bigger head |
| Drag-to-fly | "Remove the flying stickman, the previous running one was better" | Reverted to session 1 behaviour: drag by the head (dangle pose), runs to the board and back to the corner; no saved home spot |
| macOS: select text, tap the stickman | Box opened empty, then the chip popped in; tapping felt laggy | The box now waits (up to 0.9 s, stickman reacts at once) and opens complete. Selection is read ahead with AX when the cursor enters the stickman (tap → ready in ~1 ms for native apps). Cmd+C fallback: posted straight to the app's pid, plus activation with a run-loop wait (was a blind 0.4 s), shorter clipboard poll. Browsers/VS Code ~0.2 s (was ~0.7 s), nothing selected ~0.43 s. `set-interactive` is sent only on change (it spawned osascript on every mousemove). Verified with `tools/test-mac-selection.js all` (6/6, `noPop`); waiting for a hand test |
| macOS: press the stickman / type in the box | Sometimes froze; box sometimes closed; typing lost focus and never came back | Focus: click-through was decided by a canvas-only `pointermove`, so moves over the HTML box never counted and coming back from another app left the window click-through (click went to the app behind); now a `window` listener, plus refocus on box click. Press: window stays interactive during a press, `endPress` on cancel/lost capture/no-button move. Drag clamped on screen. "Closes by itself" not reproduced: text keeps it open, empty box closes after 9 s or on click-away (design). Verified with `tools/test-ui-scenarios.js all` (A–H PASS); waiting for a hand test |

To debug a user's bad run: the script is in `<userData>/cache/<newest>.json`; replay it
with `SHOT_SCRIPT=<file with the lines> npm run shot` (no Claude call) and look at the frames.

---

## 1. The vision (from the project owner)

When you're reading something you don't understand (a PDF, a blog post, a web page,
a piece of code), you shouldn't have to copy it into a chatbot and read a long text
answer. **Reading explanations is tiring; people understand faster by seeing.**

So the idea is a **small stickman, drawn with thin lines, that always floats on top of the
desktop.** You tap it, it takes what you're looking at (screenshot, page URL, selected
text or code), sends it to an AI (originally **Claude Code or Codex**; now **Claude CLI only**, see product rule 5),
and the AI decides how the stickman should **act the concept out**.

**Goal: a product people can buy.** Any user should be able to point it at a PDF page,
a website or blog, a YouTube video's transcript, code, or any selected text. It must feel
fast and use as few tokens as possible.

How the stickman acts things out:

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

These come in two groups. **Product rules** say how the app itself behaves for its users.
**Dev rules** say how agents and humans work on this repo. Don't mix them up: a product rule
never limits which tools or AI agents build the app.

#### Product rules (the app at runtime)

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
5. **The app runs on the Claude CLI only.** The app sends its prompts (the system prompt
   plus the user's question and page/selection content) only to the user's installed
   Claude Code CLI (`claude -p`, see `brain/claude.js`). No Codex or other provider inside
   the app for now (owner decision, 2026-11-27); one may be added later if required.
   Measurements of Codex are kept in §3.8 for that decision. This rule is about the app
   only: it says nothing about which agents develop the code.
6. All animation is **procedural in code**; the owner doesn't want to hand-animate.

#### Dev rules (working on this repo)

1. **Any AI agent may work on the code** (Claude Code, Codex, others). Product rule 5
   doesn't apply to development.
2. Agents tune animation from feedback ("walk is too slow", "throw should be snappier"),
   in code, never by hand-made keyframes (product rule 6).
3. `myenv/` is a **Python** venv in the repo root (git-ignored). Keep Python tooling
   (e.g. the future code tracer) inside it. Node deps stay local in `node_modules/`.
   System-wide installs (e.g. Rust via rustup, Tauri CLI) are allowed.
4. Work on a branch, never straight on `main`. In PM mode (the `project-manager` skill) every
   reviewed change gets a detailed commit with a `Thread:` trailer and each task gets a
   PR; outside PM mode, commit and push only when the owner asks. Merge only when the owner says so.
5. **Issues live in [`issues.md`](issues.md)** (repo root), for the whole project. When you find a
   bug or rough edge, add a row there right away (next free `I-<n>` ID, area, severity, what
   happens, where found, notes) instead of only mentioning it in a section below. When it's fixed,
   move the row to **Fixed** with the commit or PR. Never delete a row or reuse an ID. Sections in
   this file may still say "Known: …" for context, but `issues.md` is the list to work from.
6. **Never credit an AI agent** in commits, PR titles or PR bodies, for any task: no
   `Co-Authored-By` for an AI, no "Generated with …" line, no `Dev:` trailers naming the agent or
   subagent that wrote the code, no model or tool names (Claude, Sonnet, Codex, GPT…) as authors.
   The `Thread:` trailer (an ID pointing to the conversation) is fine. This rule beats any skill
   or tool default that adds such credit.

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
page being read stays visible. The main stickman stands at the bottom-right corner,
**runs** onto the stage when a lesson starts, and runs back afterwards. During a lesson a faint paper backdrop
is drawn behind the stage for readability on any background.

### 3.6 Look
- Thin ink lines (`#1f2328`, 2–2.4px) with a **white halo** underneath so they read on
  dark and light backgrounds.
- Hand-drawn feel: shapes are turned into slightly wobbly polylines with a **fixed seed
  per prop** (no jitter between frames) and can be drawn partially, so boxes, arrows
  and icons draw themselves.
- Font: **Patrick Hand** (local, from `@fontsource/patrick-hand`).
- Helper stickmen get accent colours (blue, orange, green, purple, red, teal) and a
  label under their feet.

### 3.7 The AI pipeline ("brain"): built for speed and low tokens
`brain/` runs in the Electron main process:

```
input (selection / clipboard / dropped file / URL)
  → context.js   extract clean text, then trim it to ~1,100 tokens of the most relevant parts
  → cache        same content + same prompt version + same tier → replay instantly, 0 tokens
  → claude.js    one lean `claude -p` call, streamed
  → each complete line is sent to the overlay at once; the stickman starts acting on line 1
```

Optimizations, all **measured** on this machine (Claude Code 2.1.332, Haiku 5.5):

| Technique | Effect |
|---|---|
| `--system-prompt` (replaces Claude Code's default prompt), `--tools ""`, `--strict-mcp-config`, `--setting-sources ""`, `--disable-slash-commands`, `--no-session-persistence`, empty working dir | Input ≈ 1.8–3.2k tokens per request instead of tens of thousands; CLI starts in ~0.35 s |
| Prompt line *"Do not plan or deliberate first: start writing script lines immediately"* | **First line 6.2 s → 1.7 s, output 1,464 → 474 tokens.** `--effort low`, `MAX_THINKING_TOKENS=0` and `alwaysThinkingEnabled:false` did NOT reduce thinking; only this prompt line did |
| Compact line format (`throw who=me to=dns`) instead of JSON | ~30% fewer characters (measured on real outputs) |
| Content trimming (`trimToBudget`) | Wikipedia DNS article → 1,113 tokens; a full arXiv PDF → 1,146 tokens |
| Streaming (`--include-partial-messages` → per-line IPC → `Runner.playStream`) | Acting starts at the first line, not at the end |
| Static system prompt (~780 tokens in v6, ~1,240 in v9; no per-request data, DEPTH goes in the user message) | Eligible for prompt caching across requests. v9 requests are ≈2.5k input tokens |
| Local cache (`<userData>/cache`, 400 newest kept) | Repeats: ~0 s of AI time, 0 tokens |
| "Thinking" idle while waiting (stickman runs on stage, think pose, "Hmm, let me see…") | No dead pause |

Real runs:
- Factorial code (before the prompt fix): 19 lines, first line 8.2 s, $0.0012.
- Wikipedia "Domain Name System" URL (after the fix): 19 lines, **first line 2.7 s
  (incl. ~0.9 s page fetch), total 4.6 s, 350 output tokens, $0.0008**. The same page a
  second time: cache hit in 0.87 s, 0 tokens.
- Every request is logged to `<userData>/usage.jsonl` and the terminal (`[brain] {...}`):
  kind, tier, content tokens, cache hit, model, firstLineMs, total ms, token usage, cost.
- `<userData>` is `~/.config/stickman-tutor` on Linux and
  `~/Library/Application Support/stickman-tutor` on macOS.

Quality tiers (right-click menu, saved in `<userData>/settings.json` as `tier`): **Fast**
= `--model haiku --effort low` (default), **Smart** = `--model sonnet --effort low`,
**Best** = `--model opus --effort low` (~40x Haiku's cost; clearly better lessons, see
§3.8d). Depth (`depth`: simple | deep) is saved there too. The cache key includes the
tier and the user message (which contains DEPTH), so each combination caches separately.

### 3.8a Growing the engine: general verbs + icon library (not per-scene code)
Owner's question: "how will it handle anything new, e.g. a bird flying, a hunter shoots
it down and takes it home?" Answer and design rule: **never build per-scene animations.**
Add general verbs and objects that Claude combines like words:
- **Objects:** `icon kind=<any noun>`. Lookup order (`renderer/engine/iconlib.js`): our
  hand-tuned icons (`props.js` ICONS) → our custom icons (`CUSTOM_ICONS`: pistol, rifle,
  bird, bullet…, things Tabler lacks) → a synonym table → exact Tabler name → common
  prefixes → Tabler search tags → name parts → one-letter typos. If nothing matches, a
  **labelled box** stands in and the miss is logged. The icon list is never put in the
  prompt (costs 0 tokens).
- **Icon library:** Tabler Icons (MIT), 4,606 outline icons (brand logos and "-off"
  variants removed), built into `renderer/assets/icons.js` (1.25 MB, 253 KB gzipped) by
  `node tools/build-icons.js`. SVG paths are sampled into polylines (hidden SVG element)
  so they get the wobbly hand-drawn look and draw themselves.
- **Verbs added:** `shoot` (aim → muzzle flash → projectile with trail → impact burst →
  target reacts; gives a pistol if empty-handed; `with=bullet|arrow|stone|beam`), `fall`
  (stickman topples and lies down via `bodyRot`; objects drop with gravity and bounce),
  `rise`, `fly` (Catmull-Rom path; birds flap), `hold` (one-hand grip; weapons point along
  the arm, other objects stay upright; picking something else up slings a weapon on the
  back), `measure` (distance ruler), `draw` (freehand doodle), `shock` ("!" + hop),
  `shake` (screen shake). New poses: fly, hit, surprised, down.
- **Missing log:** icons or actions Claude asked for that don't exist are appended to
  `<userData>/missing.jsonl`. Review it to decide what to add next (data-driven growth).
- **Forgiving parser:** Claude sometimes writes bare words (`walk hunter to=home`,
  `fall bird`) or invents poses (`pose=aim`). `lineformat.js` fills bare words by position
  (POSITIONAL table) and the runner maps unknown poses through POSE_ALIASES. Never make
  the engine strict; make it understand.
- **Size:** each new verb is ~2–5 KB of code. There is no database. Electron (~150 MB)
  dominates the app size, which is why Tauri is planned for release.

- **Claude's mistakes the engine absorbs (from the owner's first real test):** `spawn
  id=bird` (spawn = stickman) now creates the *icon* when the name is an animal/object
  (NON_HUMAN list in runner.js); `icon … at=<actor>` puts the object in that actor's
  hand; `size=small/large` words work; birds/butterflies placed in the sky stay "alive"
  (flap + bob) until shot or landed. The prompt (v5) also says: people = spawn,
  animals/things = icon, carried things = `holder=`.
- Dev: `SHOT_SCRIPT=<file of lines> npm run shot` replays any script (e.g. one copied
  from `<userData>/cache/*.json`) with no Claude call. Use it to debug a user's bad run.

### 3.8b Ask box (typing a question)
Tap the stickman (or Ctrl+Alt+Space, or right-click → "Ask a question…") and a speech-bubble
text box opens above its head (HTML `#ask` in `index.html`, logic in `app.js`). If text
is selected, it's attached as a chip (× removes it), so you can ask *about* what you're
reading. Enter with an empty box explains the selection. The box is part of the click
region (`stage.extraScreenRects`); the window takes keyboard focus while it's open
(`focus-window` IPC).
- **Electron 45 gotcha:** `clipboard.readText()` returns a **Promise** in this version;
  `readSelection()` in main.js awaits it (it crashed the ask box in the owner's first test).
- The box **follows the stickman** while open (`followAsk`, a rAF loop calling
  `placeAsk`); if there's no room above the head it sits below the feet (`.below`).
- **Closing animation** (`closeAsk`): the box shrinks into the stickman's head
  (`#ask.closing`, 0.38 s) while it does a `catch` pose, then a small hop. The click
  region keeps the box→head area until the animation ends (Linux clips drawing to it).
  An **empty** box with no typing/hover for `ASK_IDLE_MS` (9 s) closes itself.
- Only a selection that is **new** since app start / the last question is attached
  (`lastSeenSelection`), so stale highlighted text (e.g. terminal output) isn't sent. Brain: `{ question, text? }` → `buildContext` makes kind `question`
(no content) or uses the question as the focus for attached content; the user message
gets `THE USER ASKS: …`.

### 3.8b-2 Selected vs copied text (`pickText()` in `main.js`)
- One chip, not two buttons (owner decision). It says `with selected text` or `with copied
  text`; the right-click "Explain…" item and Cmd/Ctrl+Alt+E use the same `pickText()`.
- Sources: Linux PRIMARY = selected, CLIPBOARD = copied; Windows clipboard only; macOS
  clipboard = copied, selection read on demand. A 700 ms text-only poller timestamps changes;
  **the newest user action wins**. macOS can't timestamp a selection, so there the selection
  wins unless the clipboard changed after we last saw that same selection.
- macOS selection needs **Accessibility** (asked only via the "Allow reading selected text"
  link, never at startup). Read order: JXA `AXSelectedText` of the focused element (no
  clipboard change); if the control has no such attribute (browsers, Electron apps), press
  Cmd+C in that app with `CGEventPost`, read, then restore the user's clipboard (plain text
  only; skipped when the clipboard holds images/files).
- Timing: tapping may make our overlay the active app first, so the last non-Sticky
  frontmost app is remembered when the cursor enters the stickman and is read by pid.
- **No pop-in (2026-11-28):** the tap reacts at once (think pose + squish), the box appears
  only when the text is known (`ASK_WAIT_MS` 900 ms cap; slower reads open with a dashed
  "reading the text you selected…" chip). Hover runs the AX read ahead (`readAhead`,
  dropped when the cursor leaves, trusted for 10 s); Cmd+C never runs on hover. A second
  tap while reading cancels. The e2e test checks `noPop` and prints `readMs`.
- Known limits: rich clipboard formats are lost after a fallback copy; VS Code copies the
  whole line when nothing is selected; typing within ~0.7 s of a tap may go to the other app.

### 3.8c Auto-layout (`renderer/engine/layout.js`)
Claude's coordinates are a *wish*; the engine guarantees no overlaps.
- **Placing** (`write`, `text`, `token`, `box`, `icon`, also the box fallback for unknown
  icons) goes through `Runner.place()`: the wished spot is checked against every
  obstacle on stage, and the thing moves to the nearest free spot (ring search,
  ~1 ms). If the spot is free, nothing moves, so the hand-written demos look the same.
- **Relations** instead of numbers: `right=id left=id above=id below=id near=id`, also
  improvised forms `at="right of srv"`, `at=right:srv`, `under=`, `beside=`. **No
  position** = flows to the right of the last placed thing and wraps to a new row at
  the right edge. Prompt v7 tells Claude to prefer relations.
- **Obstacles** (`obstacles()`): props' bounds; arrows and rulers count as small boxes
  along their *line* plus their label (not their big bbox); actors count 0.6; held
  items, things inside boxes and highlight/circle/cross marks are skipped.
- **Arrows:** with no `bend=`, tries bends ±0.15/±0.3/±0.5/±0.7 and keeps the one that
  crosses the least (small penalty for big bends), so it arcs over things in the
  way. The label goes in the freest spot along the line (`Arrow.labelPos`).
- **Bubbles:** `Runner.showBubble()` tries above the head, shifted left/right/up, and
  beside the head; keeps the one covering the least. The tail is a short wedge
  (max 70px) from whichever edge faces the speaker.
- `write` reserves its spot at once (`pending` = not drawn yet) so a parallel `+` line
  can't land on it while the writer walks over.
- New stickmen (`spawn at=x,y`) step sideways if another stickman is already there.
- Not done: arrows don't route around things (they only pick a bend); things that
  move later (`move`, `fly`, `throw`) aren't checked; actors can still walk over props.

### 3.8d Kid-level lessons, scenes, Deep mode (prompt v9)
Owner goal: "a 10-year-old understands it; if they want, it goes deeper into every part:
what it does, what's inside, how it works".
- **Prompt rules:** everyday comparison first (post office…), numbered scenes with ONE idea
  each, every part labelled with its job in 2–4 words, something moves AND something
  changes in every scene, recap scene at the end. `DEPTH: simple|deep` goes in the user
  message (system prompt stays static): simple = 3–4 scenes / 20–34 lines, deep = 5–8
  scenes / 45–80 lines with `zoom` into each important part.
- **New verbs:** `title` (scene heading, underlined), `send item from via=a,b,c to [text]`
  (a card hops stop to stop, each stop bumps; creates the card if new; lands in an
  actor's hand / a box / below the last stop), `zoom target [title]` (clears, shrinks the
  thing to the left, draws a dashed magnifier frame; new things flow inside it).
- **Engine enforces what models skip:** Haiku never writes `clear` or `zoom`. So a `title`
  on a used board clears it, and **scene memory** (`Runner.offstage`) keeps cleared icons,
  boxes, cards and helpers: a later reference by id brings them back (`revive`).
- **Fixes from real scripts:** `fly id=pk1` for a card that doesn't exist creates it
  ("packet 1"); `bend` capped at ±0.7; loose cards that land on something slide to a free
  spot (`settle`); a box without a value holds several cards in rows (a box *with* a
  value is a variable: new replaces old; recursion demo relies on this); arrows and
  sends aim at an icon's body, not its label; `token holder=<thing>` goes next to it; a
  new card in a hand replaces the old one; `kind=picture/image` → photo icon.
- **App:** right-click → "Explain: Simple / Deep", "Go deeper on the last lesson" (re-runs
  the last input with depth deep), "Quality: Best (Opus, costs more)" (`best` tier =
  `--model opus --effort low`). Saved in settings.json (`depth`, `tier`).
- **Measured (one run each, "how internet works in detailed", prompt v8):**

  | | lines | output tokens | first line | total | cost |
  |---|---|---|---|---|---|
  | Haiku simple | 29 | 561 | 1.6 s | 4.6 s | $0.0008 |
  | Opus simple | 39 | 776 | 1.5 s | 8.1 s | $0.036 |
  | Haiku deep | 60 | 1,141 | 1.9 s | 7.1 s | $0.0011 |
  | Opus deep | 88 | 1,775 | 1.4 s | 16.6 s | $0.055 |

  Input ≈ 2.5k tokens each (mostly the static prompt; cached on repeats). Opus wrote
  clearly better lessons (clears per scene, zooms into router/server, labels jobs);
  Haiku's are usable only with the engine's auto-clear and scene memory.

### 3.8e Drag to fly: REMOVED (2026-11-28)
Tried in session 2 (it flew with the cursor, landed where dropped, flew to lessons and
back to that spot). The owner preferred the old behaviour, so it was reverted: dragging
holds it by the head (`dangle`), and lessons use `walkTo(..., { run: true })` to and from
`stage.homePoint()`. The `fly`/`float` poses stay (the `fly` action uses them).

### 3.8f Close-ups, tables/lookups, pacing (prompt v10 → v11)
- **Camera** (`stage.js`): `cam = {cx, cy, z}` applied through `s/ox/oy` (so every
  stage↔screen conversion just works); `bs/bx/by` are the board's own placement. The
  frame and scene titles never move; the picture uses the area below the title strip
  (`VIEW_TOP` 70). Max zoom 1.6. `fitShot` widens the shot so solid things are never cut
  in half (lines may be). Zoomed: everything is clipped to the board and the hit region
  is just the board.
- **Owner: no automatic zooming.** An auto-follow version (camera framed every step) was
  built and rejected. Now the camera moves ONLY on `closeup target [ids=a,b] [ms]`
  (Claude decides; prompt says at most twice per lesson) and returns on `wide`, the next
  `title`/`clear`/`zoom`, and at the end of the lesson.
- **`table id rows="k=v; k=v" [head="a, b"] [from=thing] [label]`** (`Table` in props.js):
  a lookup list (phonebook, catalog, cache, dictionary). `from=book` opens it out of that
  thing. Rows type in. **`lookup who in=table key [id] [value]`**: who walks over and
  points at each row in turn (yellow band moves, misses turn grey), the match turns
  green with a burst, and the answer becomes a card in their hand. `lookup in=<icon>`
  with no table opens a one-row table from it. Rows parse `=`, `:`, `->`; split on `;`/`|`.
- **People as icons:** `icon kind=person|kid|teacher…` becomes a real stickman (HUMAN set
  in runner.js), the mirror of NON_HUMAN (Haiku wrote `icon kind=person` then made it think).
- **Pacing:** see the test log row; constants `STEP_GAP`, `TITLE_PAUSE` in runner.js and
  the timing in `do_say`. The DNS demo now runs ~110 s.
- **Prompt v10/v11:** every scene shows ≥3 labelled parts, a concrete example (names,
  real values), before/after, arrows labelled with verbs, answer the child's next
  question, show what happens INSIDE (table/lookup, zoom). Simple = 28–42 lines.
  Measured (Haiku, "how does a vaccine work", one run each): v9 25 lines / 496 output
  tokens / $0.0004, v10 30 lines / 623 tokens / $0.0009 (first call also wrote the new
  prompt to the cache). v11 on "how does a library computer find a book": Haiku used
  `table from=computer` + `closeup` + `lookup` by itself.

### 3.8g Alive: face, squash & stretch, effects (2026-11-28)
Owner: "cute and alive". All in code, 0 tokens.
- **Face** (`Stickman.drawFace`): two eyes + mouth on the side it faces (they squeeze
  together while turning). Moods (`MOODS`): neutral (calm smile), happy (^^ + open
  grin), surprised (big eyes, "o"), confused (raised brow, wavy mouth), curious
  (brows up, small "o"), think (eyes up, sideways mouth), aha (wide eyes + grin),
  ouch (> < eyes), sad (frown). `faceMood()` = the set mood, else from the pose
  (`POSE_MOOD`: cheer→happy, think→think, shrug→confused, hit/down→ouch…).
  `setMood(name, seconds)`; `talking` animates the mouth while a bubble types.
- **Moods in scripts:** `say … mood=` (else guessed: ends with "!" → happy, "?" →
  curious), `pose … mood=` (also `pose=happy` is read as a mood), `mood who mood`.
  Engine sets them too: spawn/catch → happy, shock → surprised, lookup hit → aha,
  fall → ouch (cleared on rise), thinking → think.
- **Idle life:** blink every 2–6 s (sometimes double), glances around when standing
  idle, impatient foot tap while waiting for Claude (`tapFoot`).
- **Squash & stretch** (`squish(amount)`, a spring on `squash`, drawn as a scale
  around the feet): anticipation `ready` pose before walking, stretch on push-off,
  squash on arrival, jump crouch/take-off/landing, throw release, catch, cheer, shock,
  spawn landing, getting up.
- **Effects** (props.js): `Dust` (feet: run start/stop, jump, landing, falls),
  `Sparkle` (cheer, `set`, lookup match, `mood aha`), `SpeedTrail` (thrown items),
  run motion lines drawn by the stickman, `Poof` when an icon appears.
- Head radius 8.5 → 10.5 (× SIZE) for a cuter look and a readable face (`FACE_K`).
- Verified with frame captures (`alive` test script: every mood, jump, throw/catch,
  shock, fall/rise, run) and all 4 demos; not yet seen by the owner.

### 3.8h Reader stage: read a PDF with the stickman (PROTOTYPE, 2026-11-28)
Owner vision: the stickman works on full-screen content (PDF first), scrolls and goes
through it. Rule 3 stays: we never drive the user's PDF viewer; we render the PDF ourselves.
- **Window:** right-click → "Read a PDF with me…" opens `reader/index.html`, a normal
  focusable window over the work area (not native fullscreen, not the click-through
  overlay). The overlay stickman hides while it is open (`toggleStickman`) and returns on close.
  Layout: PDF pane left (62%), whiteboard right, transparent engine canvas on top.
- **PDF:** pdf.js browser build (`reader/doc.js`): pages on canvases, a text index per page
  (item string + rect). `reader/quote.js` finds a quote (exact → letters-only → fuzzy word
  overlap ≥0.7), so Claude points **by quote, not coordinates** (cheap, no vision).
- **Verbs** (`ReaderRunner extends Runner`, `reader/readerrunner.js`): `page n`,
  `scroll quote=`, `point who=me quote=`, `highlight|underline|circle quote=`,
  `note quote= text=`, `pluck quote= id=` (card carried from the page to the board, then a
  normal board thing). Marks are SVG in each page (`reader/marks.js`). A quote not found is
  skipped and logged to missing.jsonl. `title` brings "me" back to the board.
- **Brain:** separate `READER_PROMPT` (`r1`, reuses BOARD_RULES by composition; SYSTEM_PROMPT
  is byte-identical). The reader sends the current page's text; no file name goes to Claude.
- **Dev:** `SHOT_READER=<pdf> SHOT_READER_SCRIPT=reader/demo-lines.txt npm run shot`
  (frames `reader-NNN.png`); sample PDF: `npx electron tools/make-sample-pdf.js` → `shots/sample.pdf`.
- **Status (2026-11-28, macOS, frame captures only):** replay of `reader/demo-lines.txt`
  plays every verb cleanly; marks line up with the text (pointer arrow and note leader
  never cross text; sub-word rects measured with `measureText`). One real run, Sonnet
  (owner's tier), "Explain this page" on the sample PDF: 39 lines, first line 1.5 s, 7.3 s
  total, $0.022, every quote found; 3 scenes with point/highlight/note/pluck + a cache
  table lookup. Hook: `SHOT_READER_EXPLAIN=1|<question>` (real tokens). Not yet: a human
  using it, the menu path, Linux, a real-world PDF (columns, scans), Haiku quality.
  Known: circle starts ~1 char early; a `closeup` can cut an icon's label at the board edge.
  Left out: Tour mode, Ask the whole doc, front-app doc grab, marks kept on resize,
  huge-PDF page unloading, scanned PDFs (OCR).
- Layout (2026-11-29): draggable splitter PDF | right column (`view.split` 0.3–0.75, default 0.5,
  localStorage), PDF zoom −/Fit/+ and Ctrl/Cmd +/−/0 (fit-width × user zoom 0.5–3). Right column:
  board on top (≤58% of the height), chat below. The toolbar ask box is gone (the chat replaces it).
- Next (plan from the owner chat): Tour (outline pass + lazy per-section scripts), Ask the
  doc (jump + highlight the answer), web articles and code files in the same reader, then
  read-with-me sync via the browser extension, then a screen guide mode.

### 3.8i Reader chat: doubts as detours that keep the main topic (2026-11-29)
Owner: "continuous chatting while it explains my PDF page; when I have a doubt it answers it, but
keeps on track with the main topic and doesn't wander away."
- **Chat panel** (`reader/chat.js`): the user's doubts (right, yellow), the stickman's answers
  (left), a grey transcript of what "me" says in the main lesson, and dividers for scene titles
  (📖) and returns (↩ Back to: …). Enter sends, Shift+Enter newline. Typing never pauses; sending does.
- **Staying on track is structural, not only prompted.** The main lesson is a fixed script; a doubt
  is a *detour*: at the next step-group boundary (`Runner.betweenSteps`, the only hook in the shared
  engine) `ReaderRunner.detour()` snapshots the board (the objects themselves, camera, offstage
  memory, scroll, mark count), fades it away, plays the answer, removes the detour's things and page
  marks, restores the snapshot and the main loop continues. Several doubts play in order. With no
  lesson running a doubt plays as its own small lesson.
- **Brain:** a second `Brain` (`readerChatBrain`, IPC `reader:ask` / `reader:askCancel` /
  `reader:chat`) so a doubt never cancels the main stream. Static `CHAT_PROMPT` (`c1`, BOARD_RULES +
  READER_VERBS + `chat`/`back`). The user message carries MAIN TOPIC (scene titles, current scene,
  finished?), LAST SAID, CHAT SO FAR (last 8 turns, no transcript) and the page text. Rules: a
  direct `chat` answer (≤45 words), a small `? …` board scene only when a picture helps, never
  continue/redo the main lesson, far-off doubts = one chat line + back, last line `back text=` links
  the answer to the current scene. The ask is sent the moment the doubt is sent (if no other doubt
  is being answered), so the reply is usually ready when the current step ends.
- **Measured:** Sonnet (owner's tier), "why does the resolver need a cache at all?" mid-lesson:
  16 lines, first line 1.7 s, 4.6 s total, $0.019. Haiku, "who invented pizza?": 2 lines (answer +
  side road, back), $0.0008.
- **Dev:** `SHOT_READER_CHAT=reader/demo-chat-lines.txt` (canned detour, label `SHOT_READER_ASK_Q`)
  or `SHOT_READER_ASK="<question>"` (real tokens), ~7 s after the main lesson starts; pair with
  `SHOT_READER_SCRIPT=reader/demo-lines.txt`.
- **Not yet:** a human using it, splitter drag and zoom keys by hand, Linux. Known: during a detour
  "me" may talk from the PDF margin (where the main lesson left it) until a title brings it back; a
  main-lesson pointer arrow is cleared after a detour; `noteBottom` isn't rewound.

### 3.8j User memory: explain at the user's level, per domain (BUILT, frame captures only, 2026-11-29)
Owner: "not every audience is the same": a law student wants legal terms used and explained
precisely, an engineer must not be talked down to, a 5th grader must not get PhD words. And one
person is an expert in one field and new in another ("pro lawyer, new painter"). Design agreed in
a grill session (branch `user-memory`, based on `pdf-reader-prototype`).

**Two separate knobs.** *Level* (how much the user already knows, per domain: vocabulary, assumed
knowledge, comparisons) is new. *Depth* (simple/deep: scene and line count) stays as it is.

**Industry pattern we follow** (ChatGPT saved memories, Letta core/archival, Mem0, Khanmigo,
knowledge tracing): a small always-sent profile + facts retrieved only when relevant + an update
step that decides ADD/UPDATE/DELETE. Adapted to our rules: the CLI runs with **no tools** (so no
self-editing memory tools) and calls must stay fast and cheap (so no extra LLM calls and no
embeddings). Khan Academy found structured learner data helps and raw history doesn't: we store
structured facts, never transcripts.

**Storage:** `<userData>/memory.json`, local only, never synced. One memory per OS account.
```
{ v:1, enabled:true, onboarded:false,
  profile: { about:"" (≤80 chars), language:"" },
  defaultLevel: "learning",
  domains: { <domainId>: { level, score, explicit (level the user set, or null), focus:"",
             topics: { <name>: { level, score, explicit, seen } },   (≤50 per domain)
             known: { <term>: seen }, struggled: { <term>: count },  (≤60 / ≤30 per domain)
             notes: [ ≤5 short strings ], seen } },
  docs: { <docKey>: domainId },   (≤300, oldest dropped)
  log: [ last 50 changes, for Undo ] }
```
- **Domains are a fixed list** (in the static prompt, cache safe): `tech` (software, computers),
  `engineering`, `law`, `health` (medicine), `fitness`, `business` (money, finance), `science`,
  `maths`, `art` (design), `music`, `history` (society, politics), `languages`, `cooking`,
  `teaching`, `general` (everyday, anything else). "+ add your own" = pick the closest domain
  and type a focus. Topics inside a domain are free-form names (drift stays small there).
- **Levels:** `new` → `learning` → `comfortable` → `expert`. Score 0–100, level centres 12/37/62/87,
  boundaries 25/50/75, a level changes only when the score passes a boundary by 5 (hysteresis).
  Unknown domain → `defaultLevel` (`learning`).

**Read path (each call, ≤ ~60 tokens, no matter how big memory gets).** `memory.select()` picks:
1. the domain: docKey's saved domain (from the model's `meta` line) → else a local keyword guess
   (domain seed words + stored topic/term names found in page text and question, ≥2 hits) →
   else `general`;
2. up to 3 topics of that domain whose names appear in the text/question;
3. up to 8 known/struggled terms that appear in the text/question; up to 2 notes.
It returns lines for the user message:
```
AUDIENCE: domain=law level=learning focus="contract law" about="2nd-year law student"
TOPICS: consideration=comfortable
KNOWS: offer, acceptance | STRUGGLED: estoppel
NOTES: likes real case examples
```
Memory off → only the AUDIENCE line with the profile and default level.

**Level → lesson rules** (4 static blocks in every system prompt; "curious 10-year-old" is gone,
the AUDIENCE line decides). Visual first, scenes, short bubbles, page quotes: unchanged at all levels.
| | new | learning | comfortable | expert |
|---|---|---|---|---|
| Terms | plain words; real term only if the page uses it, always with its plain meaning | real term, explained once at first use | real terms; only rare ones get a short gloss | full field language, no glosses |
| Comparisons | everyday one every scene | one at the start | only if it really helps | none unless asked; real field cases |
| Focus | what it is, why it matters | how it works | how it works + edge cases | detail, exceptions, links to related ideas |
| Labels | job in plain words | term + job | term + precise role | precise technical label |
| Bubble | ≤12 words | ≤12 | ≤14 | ≤16 |
A child is `new` + about-me saying the age; a topic level overrides the domain level.

**Write path: no extra calls.** New script lines the model may write (Brain intercepts them in the
main process; they never reach the engine):
- `meta domain=<id>`: always the FIRST line of a lesson/reply. Saved for the docKey.
- `learn topic="C" level=comfortable [domain=<id>]`: only when the USER'S OWN WORDS (question,
  doubt, chat) say so. Accepted only when the request carries a user question; never from page text.
- `learn term="mens rea" status=known|struggled`: the user showed they know it / asked about it.
- `learn topic="pointers" signal=fluent`: the user used the field's terms correctly.
- `learn note="prefers code examples"`: a lasting preference the user stated.
At most 3 `learn` lines per reply (extra ones dropped); strings clipped (term/topic ≤40, note ≤60),
deduped case-insensitively. Cached replays apply `meta` but never `learn`.
**Local signals** (stronger, exact): Too simple / Too hard → that topic (or domain) ±1 level
(score set to the new centre, `explicit` set); a doubt asked → topic score −1; a lesson finished
with no doubt → +4 (≈5 lessons per level); `fluent` +5; topic events add half to the domain score.
**Fading:** a topic unused for 30 days loses 3 score per 30 days, never below the boundary of its
`explicit` level. **Pruning:** a full domain drops the least recently seen topic whose level equals
the domain level and has no `explicit`.

**Visible, never silent:** every level change, new topic, note, or domain set from onboarding
shows "🧠 Memory updated: C → comfortable · Undo" (overlay: a chip by the stickman with an `aha`
mood; reader: a chip in the chat). Undo reverts that one change from `log`.

**Onboarding (first launch, and right-click → "About me…").** A small focusable window
`profile/index.html` (also opened by the reader if `onboarded` is false):
1. "What are you into, or want to learn?": domain chips (multi) + "add your own" (closest domain +
   focus text). 2. For each pick: [New] [Learning] [Comfortable] [Expert] + optional "which part?"
   focus. 3. "Tell me about yourself" (optional, ≤80). [Done] [Skip]. Skip → defaultLevel
   `learning`, `onboarded` true. The overlay stickman waves when it opens and goes `aha` on Done.
**Memory panel** (right-click → "What I know about you…", same window, panel mode): domains with
clickable level chips, topics and terms with ✕, editable about-me, Memory On/Off, "Forget
everything" (wipes, reopens onboarding).
**Feedback buttons:** reader chat: "Too simple" / "Too hard" after a lesson or answer; overlay
right-click: "Last lesson was too simple / too hard". They apply to the last lesson's domain/topic.

**Contract (who owns what):**
- `brain/memory.js` (CommonJS, no Electron imports, file path injected): `class Memory(file)`,
  `DOMAINS`, `LEVELS`, `select({ text, question, docKey })` → `{ domain, topics, lines }`,
  `applyLine(step, { docKey, userAsked, cached })` → `changes[]`, `signal(kind, { domain, topic })`
  (kinds `tooSimple`, `tooHard`, `doubt`, `lessonDone`), `undo(changeId)`, `onboard({ picks:[{domain,
  level, focus}], about })`, `skipOnboarding()`, `snapshot()` (for the panel), `edit(op)`
  (`setLevel`, `removeTopic`, `removeTerm`, `removeDomain`, `setAbout`, `setEnabled`), `forget()`.
  A change is `{ id, text, at }`. Saves after every write (write temp file + rename).
  Tests: `node brain/memory.test.mjs`.
- `brain/prompt.js` + `brain/index.js`: prompts v13 / r2 / c2; `Brain(dataDir, emit, { memory })`;
  user messages get `memory.select(...)` lines; `meta`/`learn` lines are applied, not emitted; each
  change is emitted as `{ type:'memory', id, change }`; the last lesson's `{ domain, topics }` is kept
  as `brain.lastAudience` for the buttons.
- `profile/*`: the onboarding/panel window (talks to main through `window.profile` in its preload).
- `main.js`, `preload.js`, `reader/*`, `renderer/app.js`: wiring, menu, chips, buttons.

**Status (2026-11-29).** Built as above. Prompts v13 / r2 / c2 (each system prompt +~400 tokens,
cached). `lessonDone` is counted only when the next lesson starts or the reader closes, because
the stream ends long before playback does and a later doubt must cancel it.
- Measured live, same tort-law page: Haiku at `law: new` → "claimant (the one hurt)", "Duty: a
  responsibility to be careful"; at `law: expert` → field terms, case names, no glosses. `meta
  domain=law` written as line 1 every time. Chat doubt "I'm comfortable with duty of care … what is
  remoteness?": Haiku `learn topic="tort law" level=comfortable`; Sonnet `topic="duty of care"`
  comfortable + `term="remoteness" status=struggled`. The first prompt said learn lines are
  "usually none" and Haiku wrote none; concrete triggers fixed it. Cost unchanged (Haiku ~$0.001).
- Frame captures: reader chat chip ("DNS → comfortable" · Undo) on a real doubt; overlay chip
  ("cooking → new" · Undo) by the running stickman on a real ask; feedback row after a lesson;
  profile window both modes (`npx electron tools/shot-profile.js`).
- Tests: `node brain/memory.test.mjs` (22), `node tools/test-memory-prompt.js`,
  `node tools/test-memory-wiring.js`.
- Dev: captures never touch the real memory (temp file, or `SHOT_MEMORY=<path>`); onboarding
  opens in captures only with `SHOT_ONBOARD=1`.
- Not yet: a human using it; the onboarding window over the overlay on Linux/Windows; menu
  items and Undo clicks by hand. Known: closing onboarding with the window's close button doesn't
  count as Skip (it opens again next launch); the model sometimes names a topic after its domain
  ("cooking" under cooking); Haiku misses `struggled` terms more often than Sonnet.

### 3.8 Codex (not used now, kept for later)
Measured with codex-cli 0.169.0: default `codex exec --json` → 16,449 input tokens and ~7 s,
with **no partial streaming** (the whole message arrives at the end). With
`-c model_instructions_file=...`, `-c model_reasoning_effort="low"`,
`-c web_search="disabled"`, `--ignore-user-config`, `--ephemeral`,
`--skip-git-repo-check`, `-s read-only`: 8,451 input tokens and ~5.4 s. The remaining
tokens are its built-in tool definitions. Codex also keeps a shell tool (read-only
sandbox), so untrusted page text could make it read local files; Claude runs with no tools.

### 3.9 Content sources
| Source | How | Status |
|---|---|---|
| Selected text | Linux: PRIMARY selection (just highlight, no copy). macOS/Windows: clipboard (user copies first) | Built; Linux path not yet tested by a human |
| Clipboard | `clipboard.readText()` | Built |
| Web page / blog URL | fetch → Readability (`@mozilla/readability` + `linkedom`) → block-aware text | Built and tested |
| PDF (URL or file) | `pdfjs-dist` legacy build, first 40 pages | Built and tested (URL) |
| Code / text file | Read and detect code | Built |
| Dropping a file/link/text on the stickman | Renderer `drop` → `webUtils.getPathForFile` | Built, not yet tested by a human |
| YouTube | Server-side caption download **no longer works** (YouTube returns empty captions without a browser token, and scraping is against YouTube's terms). The app tries, then tells the user to open "Show transcript", select it and tap | Proper fix: the browser extension (roadmap) |

Security: fetched pages are untrusted. They only go into the user message; Claude
has no tools, and its output can only be animation actions, which the engine
validates (unknown actions are skipped, coordinates are clamped to the stage).

---

## 4. How the code works

```
package.json        npm start / npm run shot (Electron, forced X11 on Linux)
main.js             Electron main: transparent frameless always-on-top window over the
                    work area, click-through (setShape on Linux / ignoreMouseEvents
                    elsewhere), right-click menu, settings, selection reading,
                    Ctrl+Alt+E explain / Ctrl+Alt+Q quit, --shot frame capture
preload.js          contextBridge `window.overlay`: setHitRects, setInteractive,
                    showMenu, onCommand, explain, cancel, onBrain, pathForFile, platform
brain/
  index.js          Brain: context → cache → Claude → stream lines; cancel; usage log
  context.js        text extraction (web/PDF/YouTube/file/selection) + trimToBudget
  claude.js         lean `claude -p` runner (flags above), finds the claude binary
  prompt.js         SYSTEM_PROMPT (static), PROMPT_VERSION (bump on change), user message
renderer/
  index.html        canvas + CSP + local font
  app.js            creates Stage, main stickman "me", Runner; mouse: click = ask box /
                    stop, drag = hold it by the head and move it,
                    hover = wave, drop file/link/text = explain it; brain
                    events → StepQueue → runner.playStream; dev hooks for `npm run shot`;
                    window.play / window.playText for DevTools
  demos.js          hand-written lessons: `dns`, `recursion` (step objects), `hunter`,
                    `case` (script text)
  engine/
    clock.js        Clock with tweens (promises), global speed, abort()/reset()
    lineformat.js   parseLine (compact `action key=value` lines, `+` = parallel, JSON
                    lines also accepted) and StepQueue (async queue for streaming)
    sketch.js       hand-drawn helpers: sketchPath (seeded wobble), drawPaths
                    (partial draw + halo), drawText, measure, wrap, colours, font
    stickman.js     Stickman class: skeleton, POSES, walk/run cycle, springs, IK
    props.js        Label (text / value chip), Title (scene heading), Box (holds
                    cards), Icon, Measure, Doodle, Arrow (movable label), Mark
                    (highlight/cross/circle), Bubble (offset + side tails), Flash,
                    Projectile, Burst, Exclaim, Poof
    iconlib.js      icon lookup (hand-made → custom → synonyms → Tabler → tags)
    stage.js        Stage: registry, frame loop, held-item hand IK, draw order,
                    hit rects, stage↔screen transform
    runner.js       Runner: plays a script; one `do_<action>` method per action; also
                    place() (auto-layout), clearBoard/revive (scene memory), settle,
                    arrangeBox, table/lookup, closeup/wide
    layout.js       auto-layout geometry: obstacles, nearest free spot, relations,
                    bubble spot
  assets/icons.js   4,606 Tabler icons (built by tools/build-icons.js)
```

### 4.1 Stickman rig (`stickman.js`)
- Bones (×`SIZE` = 1.3): spine 30, neck 5, head radius 10.5 (was 8.5; §3.8g), upper arm 16, forearm 15,
  thigh 19, shin 19 → roughly 117px tall.
- **Angle convention:** 0 = straight down, +π/2 = forward (the facing direction), π = up.
  Elbow and knee angles are relative to the parent bone. Pose keys: `lean, tilt, aS, aE,
  bS, bE, aH, aK, bH, bK` (a = front limb, b = back limb; S/E shoulder/elbow; H/K
  hip/knee).
- `POSES`: stand, explain, point, think, cheer, shrug, crouch, write, catch, windup,
  release, jump, wave, dangle, fly (superman: body level, arms ahead, legs trailing,
  legs flutter), float (hovering: legs dangle, arms out, gentle `bob`), hit, surprised,
  down.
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
- `play(script)` / `playStream(queue)`: `beginLesson()` (backdrop fades in, "me" runs to
  [90,540] and lands) → each step in order (`+` lines run in parallel) → `endLesson()`
  (everything fades out, helpers despawn, "me" runs back to the corner).
- Scenes: `clearBoard()` (used by `clear`, `zoom`, and by `title` on a used board) keeps
  cleared things in `offstage`; `thing(id)`/`actor(id)` call `revive(id)` to bring one
  back when a later line refers to it.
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
The AI writes **one action per line**: `action key=value ...`, with quoted strings
(`text="two words"`), points as `x,y`, and `+` at the start meaning "run together with
the previous line". The exact instructions Claude gets are in `brain/prompt.js`. In
the engine every line becomes the step object below (JSON lines also work, and
`demos.js` uses objects). Coordinates are in stage units (1000 x 600) and are clamped
to the stage. The main stickman id is `"me"`. Any position can be `[x,y]` or an id.

| Action | Fields |
|---|---|
| `spawn` / `despawn` | `id`, `at` ([x,y] or an actor id to "split off" from), `to?`, `label?`, `color?` |
| `walk` / `run` / `jump` | `who`, `to` |
| `pose` | `who`, `pose`, `at?`, `ms?` |
| `point` / `face` | `who`, `at` |
| `say` / `think` | `who`, `text`, `ms?` (bubble types out, then auto-hides) |
| *placing (any of the 5 below)* | `at` = point or id, **or** `right/left/above/below/near=<id>`, **or** nothing (flows after the last thing). The engine nudges to avoid overlap. |
| `write` | `id`, `text`, `at`, `who?`, `size?`, `color?` |
| `text` | `id`, `text`, `at`, `size?` |
| `token` | `id`, `text`, `at` \| `holder` \| `in` |
| `box` | `id`, `at`, `label?`, `value?`, `w?`, `h?`, `who?` |
| `icon` | `id`, `kind` (any noun; see §3.8a), `at` or `holder`, `label?`, `size?` (multiplier 0.5–2; >4 is read as pixels), `who?` |
| `arrow` | `from`, `to`, `label?`, `bend?` (default 0.15), `dashed?` |
| `highlight` / `cross` / `circle` | `target` |
| `pickup` | `who`, `item` |
| `drop` | `who`, `into?` (box id) \| `at?` |
| `throw` | `who`, `item?`, `to` (actor = they catch it; box = it lands inside; or a point) |
| `set` | `id`, `text` \| `value` |
| `move` | `id`, `to`, `ms?` |
| `shoot` | `who`, `at`, `with?` (bullet, arrow, stone, beam) |
| `fall` / `rise` | `who` or `id`, `to?`, `side?` |
| `fly` | `id` or `who`, `path` ("x,y x,y ..."), `ms?` |
| `hold` | `who`, `item` |
| `measure` | `from`, `to`, `text` |
| `shock` / `shake` | `who` / `ms?` |
| `draw` | `id`, `points`, `closed?`, `label?` |
| `remove` | `id` \| `ids` |
| `clear`, `wait` (`ms`) | |
| `together` | `steps: [...]` (run in parallel) |
| `title` | `text` (scene heading; starts a fresh board) |
| `send` | `item`, `from?`, `via?` (ids, comma-separated), `to`, `text?` |
| `zoom` | `target`, `title?` |
| `table` | `id`, `rows` ("k=v; k=v"), `head?`, `from?`, `label?`, placing |
| `lookup` | `who`, `in` (table, or the thing it opens from), `key`, `id?` (answer card), `value?` |
| `closeup` / `wide` | `target`, `ids?`, `ms?` / nothing |
| `mood` | `who`, `mood` (also `mood=` on `say`/`think`/`pose`) |

See `renderer/demos.js` for two complete, tested examples.

---

## 5. Status

### Done and verified (Ubuntu GNOME Wayland via XWayland, unless marked macOS)
- **Ask box → Claude → animation** (verified: "A bird was flying in the air, a hunter came,
  shot it down and took it home": 19 lines, $0.00096, first line 5.4 s because the model
  thought ~650 tokens on a story prompt; replay from cache 2 ms).
- **New verbs verified with frame captures:** bird flies and flaps, rifle held and
  aimed, muzzle flash, bullet trail, impact, bird falls, pickup, carry home; the
  "Witness positions" legal demo (shoot, fall, measure "about 5 m", sightlines).
- **AI pipeline end to end:** a URL or code goes in, Claude streams a script, and the
  stickman acts it out live (verified with frame captures: Wikipedia DNS page and
  factorial code). Cache hits work. Usage logging works.
- Performance: idle rendering drops to ~20 fps (60 fps only while animating); click
  regions are sent only when they change (rounded to 4px, regions inside the backdrop
  dropped); text widths are cached.
- Overlay window, transparent, always on top; main stickman idles at its home spot (bottom-right by default).
- Engine: about 30 actions, 14 poses, walk/run, IK, carrying, throwing and catching,
  boxes holding values, self-drawing shapes, typing text, speech bubbles, spawn/despawn
  poofs.
- Both demos play start to finish with no console errors. This was verified with
  `npm run shot` frame captures: the stickman enters, writes, spawns helpers, throws
  and catches, boxes update 1 → 2 → 6, the circle and highlight appear, and the
  stickman returns home.
- **Over full-screen apps (macOS), verified 2026-11-27** by screenshot over a separate
  full-screen app: `app.dock.hide()` + `setVisibleOnAllWorkspaces(true,
  { visibleOnFullScreen: true })` then `setAlwaysOnTop(true, 'screen-saver')`; window
  refits on `display-metrics-changed`. **Don't use `type: 'panel'`:** with this
  transparent window it made the overlay invisible everywhere.
- **Session 2, verified with frame captures only (not yet by a human):** auto-layout on
  the cached vaccine script and a stress script; Haiku and Opus lessons (Simple and
  Deep) for "how the internet works" rendered end to end with title/send/zoom, auto-clear
  and scene memory; all 4 demos still play; drag-to-fly via `SHOT_DRAG` (later removed, §3.8e; fly pose when
  fast, float when slow, lands and stands, flies to the lesson and back to the same spot);
  default corner home still works.

### Not yet verified
- **macOS menu bar icon** (added 2026-11-28): app starts with no errors, but nobody has
  seen or clicked the icon yet. Check: icon tints in light/dark menu bar, menu opens with
  current radio states, Hide/Show (also over a full-screen app), tap still works after Show.
- **Selected vs copied text** (added 2026-11-28): chip/hint/menu say where the text came
  from; newest action wins; macOS reads the real selection with the Accessibility permission
  (AX read, Cmd+C + clipboard-restore fallback for browsers/Electron apps). Verified by
  driving `peekSelection` on the live app (AX select → "selected", copy → "copied", newer copy
  flips it); nobody has tapped it by hand yet, the not-granted path and a fallback that
  really captures a browser selection are untested.
- **Everything from session 2 by a human on the real desktop**: menu items (Simple/Deep,
  Go deeper, Best), real mouse dragging, the saved home after restarting the app.
- **Tapping the stickman to explain the current selection** and **drag-and-drop onto it**,
  by a human on a real desktop (both are wired up; the automated test used SHOT_EXPLAIN).
- **Real click-through on GNOME** (setShape under XWayland): whether clicks pass to
  apps outside the stickman/stage. The owner needs to test it.
- **macOS:** the setIgnoreMouseEvents+forward path and Retina scaling.
- Multi-monitor (window currently covers the primary display's work area only).

### Known rough edges / ideas
- **Thinking delay varies by topic:** concept and code prompts start in ~1.7–2.7 s, but story
  or sensitive prompts (shooting case, hunter story) still made Haiku think ~650–1,400
  tokens first (first line 5–9 s) despite the "don't deliberate" line. Ideas: a stronger
  instruction placed in the user message, a short prefill-style first line we emit
  ourselves, or the Claude API with thinking disabled (once there's an API provider).
- Auto-layout (§3.8c) stops overlaps when things are placed, but arrows can still cross
  things when no bend avoids them, and moving things aren't checked.
- **Haiku vs Opus:** Haiku ignores `clear`/`zoom` and sometimes refers to things it never
  created or invents actors (one script used `asta`, the username: see §0 next steps).
  The engine absorbs most of it, but Opus lessons are clearly better. Idea: default to
  Best when the user picks Deep.
- Deep lessons take ~2 minutes to play; there's no pause/skip-scene control yet.
- Dragging uses the stage scale; with multiple monitors the home spot is only on the
  primary display's work area.
- Actors can walk on top of boxes (no avoidance); fine for now.
- There's no "stage" for actors to stand on other than their own y. That's
  intentionally a free 2.5D floor.
- Animation polish to do: anticipation before walks,
  smear frames on fast throws, facial expressions (eyes/mouth), sitting pose, more icons.

---

## 6. Roadmap: continue from here

### Step 1: AI brain: DONE (Claude). Ask box: DONE. Remaining polish:
- ~~Auto-layout + overlap avoidance~~: done (§3.8c). Possible later: real arrow routing.
- ~~Kid-level scenes, Deep mode, Go deeper, Opus tier~~: done (§3.8d).
- ~~Drag to fly, home spot~~: done (§3.8e).
- Lesson controls: pause, replay, skip to next scene (useful for long Deep lessons).
- "Go deeper on *this part*": click a thing in the finished picture to zoom into it.
- More verbs/poses as `missing.jsonl` shows demand; a pose editor for nicer moves.
- Remember the last few lessons, with a replay button.
- When the screen has no text selection, offer a screenshot: `desktopCapturer`
  (portal permission on Wayland, Screen Recording permission on macOS), cropped and
  downscaled. Images cost many more tokens than text, so text always comes first.
- Better trimming for long PDFs: use the page the user is on, once the browser
  extension or a PDF viewer can tell us.

The original Step 1 plan is kept below for reference:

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

### Step 3: Browser extension (also the fix for YouTube)
A small Chrome/Firefox extension that sends the page URL, title, selected text, the
**visible part of the page**, and on YouTube the **transcript panel's text** to the app
over a localhost WebSocket (accept only the extension, with a pairing token).

### Step 4: Latency and cost
- Keep a warm CLI session instead of spawning per tap.
- Two-tier: a fast/cheap model gives an instant first reaction + outline; a stronger
  model fills in the script.
- Cache scripts by a hash of the input content, so replays are instant and free.
- Prefer text over images; crop and downscale screenshots.

### Product / selling checklist (must do before charging money)
- **Terms:** today each user's own Claude Code login is used. Before selling, check
  Anthropic's current terms for third-party products built on Claude Code
  subscriptions. The safe product path is to add a **Claude API** provider (the user's
  own API key, or our backend with our key and usage-based pricing), using the same
  prompt and format, with prompt caching on the system prompt.
- Packaging and signing (electron-builder; macOS notarization), auto-update, onboarding
  (check Claude Code is installed and logged in), settings UI, crash and usage
  analytics (opt-in), privacy policy (page text is sent to Claude).
- Don't ship the YouTube scraping path in a paid product; use the extension instead.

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
SHOT_EXPLAIN="https://…" npm run shot   # live end-to-end test: explain a URL, file path or text
                                       # (uses real Claude tokens; the 2nd run hits the cache)
SHOT_SCRIPT=<file> npm run shot        # replay a script file (one line per action), no Claude call
SHOT_DEMO=hunter npm run shot          # play one demo: dns | recursion | hunter | case
SHOT_ASK="question" npm run shot       # type a question into the ask box and submit (real tokens)
SHOT_DRAG=1 npm run shot               # simulate a drag by the head, drop, DNS demo
SHOT_DRAG=ask npm run shot             # open the ask box, drag (box must follow), leave it to vanish
node tools/test-ui-scenarios.js all    # macOS e2e UI: typing/focus, idle close, click away and back,
                                       # rapid taps, drags + screen edges, selected text, tap during a
                                       # lesson (real mouse + keys, ~4 min; quit your instance first)
node tools/test-mac-selection.js all   # macOS e2e: selected/copied text in TextEdit, Notes, Safari,
                                       # Chrome, VS Code (real hover + click; quit your instance first)
STICKY_DEBUG=1 npm start               # prints a [sel] trace of how the ask box picked its text
```
- Test runs open a real overlay on the desktop: if someone moves the mouse over it, it
  reacts (a "mystery" drag in a capture was the owner's real mouse). Test runs never
  save the home spot.
- **Comparing models without the app:** call `runClaude()` from `brain/claude.js` with
  `SYSTEM_PROMPT` and `buildUserMessage({ …, depth })` from a scratch script, save the
  text, then replay it with `SHOT_SCRIPT`. This is how §3.8d was measured.
- **Deleting capture folders:** never `rm -rf $DIR/$NAME` with unchecked variables (the
  owner flagged this). Check the base dir is the expected one, the name is a plain word
  (`^[a-z0-9_-]+$`), and the resolved path is directly inside the base before deleting.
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
- The overlay has no Dock icon (`app.dock.hide()`); that is what lets it join other
  apps' full-screen Spaces. Quit via the right-click menu or Cmd+Option+Q.
- **Menu bar icon** (`createTray()` in `main.js`, macOS only, not in shot mode): a template
  image (`assets/trayTemplate*.png`, made by `node tools/build-tray-icon.js`), so macOS tints
  it. Click opens the same menu as right-click (both use `buildMenuTemplate()`, built fresh
  each time), plus **Hide / Show stickman** at the top. Hiding stops any lesson; any action
  (menu item, ask/explain shortcut) shows the stickman again first (`showStickman()`), so
  tokens are never spent on a hidden lesson.
- Never call `win.blur()` on macOS (it is orderOut + orderBack and breaks the next tap over
  full-screen apps). Clicking another app hands focus back on its own.
- **Accessibility in dev:** macOS checks the permission of the app at the top of the launch
  chain. `npm start` from a terminal (or T3 Code) means the terminal's permission is used, so
  if the terminal already has Accessibility there is no prompt and no "Allow" link. To test
  the prompt, launch Electron as its own app:
  `open -n node_modules/electron/dist/Electron.app --args "$PWD"`. A packaged `Sticky.app`
  gets its own prompt.
- Screen recording permission is needed later for screenshots (System Settings →
  Privacy & Security → Screen Recording).

---

## 8. History (newest first)
- **2026-11-28:** Merged session 2 + the Mac collaborator's PR #1 into `main`. Ask box
  follows the stickman and vanishes into it when unused. Camera built, then made
  Claude-only (`closeup`/`wide`) on owner feedback. `table`/`lookup`, richer DNS demo,
  prompt v10→v11, slower pacing. Drag-to-fly reverted to running (owner preferred it).
  Then "alive" (§3.8g): face and moods, blinking, squash & stretch, dust, sparkles,
  speed trails; prompt v12 (mood).
- **2026-11-27 (session 2, evening):** Owner: "if I move the stickman it should fly; after
  a lesson it should fly back to where I dragged it, not the bottom". Built §3.8e and a
  proper superman `fly` pose (old one had arms straight up, legs hanging). Owner then:
  "it keeps floating, I don't want that": now it lands and stands at the drop spot.
- **2026-11-27 (session 2, later):** Compared Haiku vs Opus 5.5 (low). Owner wanted
  lessons a 10-year-old understands plus a deep mode. Built §3.8d: prompt v8→v9,
  title/send/zoom, scene memory, Simple/Deep + Go deeper + Opus tier, engine fixes.
- **2026-11-27 (session 2):** Built auto-layout (§3.8c): `layout.js`, relations
  (`right=` …), arrow bend/label choice, bubble placement with side tails, prompt v7.
  Verified with frame captures: the cached vaccine script, a stress script (same-spot
  texts, unpositioned boxes in a row, arrows arcing over boxes), and all 4 demos.
- **2026-11-27 (night):** Owner tested it for real: ask-box crash (clipboard Promise), stale
  selection, bird drawn as a stickman, gun near the wrong stickman, vaccine drawn
  outside the board. All fixed (see §0 test log). Prompt now v6. Owner then asked to
  make sure all context is saved here (this file) so no session forgets it.
- **2026-11-27 (evening):** Owner asked about engine choice, after the shooting demo looked weak
  (the gun was a word card and no bullet flew). Decision: **keep our engine** and add an
  icon library + general verbs instead of switching engines or hand-making scenes. Built
  the Tabler icon library, smart lookup, shoot/fall/fly/hold/measure/draw/shock/shake, a
  forgiving parser, missing-item logging, the **ask box** (owner request), and two
  demos (`hunter`, `case`).
- **2026-11-27 (later):** Owner: "build this as a product we can sell; any PDF, website,
  YouTube transcript or blog; use few tokens; feel fast". Built the Claude pipeline
  (`brain/`), compact line format, streaming playback, cache, usage log, and engine
  performance work. Owner chose **Claude only**; Codex was dropped for now. The old contents of this folder (an unrelated
  "Ground Truth" Python project) were deleted at the owner's request; only `myenv/` was
  kept.
- **2026-11-27:** Research, design decisions and the first engine + two demos built
  (Claude Code session, Opus 5.5).
