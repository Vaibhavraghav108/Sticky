# AGENTS.md: Stickman Tutor (project memory and handoff)

This file is the shared memory for AI coding agents (Claude Code, Codex, etc.) and for
humans picking up the project. **Read it fully before changing anything.** It records
what the project is, every decision made so far and why, how the code works, what has
and hasn't been verified, and exactly where to continue. Keep it up to date: when you
make a significant decision or finish a milestone, update the relevant section.

`CLAUDE.md` just imports this file, so Claude Code and Codex read the same thing.

---

## 0. START HERE: where we left off (keep this section current)

**Last updated: 2026-12-02 (model slider, whiteboard only on request, movable board: §3.8ae, branch `model-slider-board`). Before: 2026-12-02 (Kokoro voice and the voice picker merged into `main`, §3.8ad). Before: 2026-12-01 (threads, code cards, click lifts the dim, scenario tests + tester agent, §3.8ac; quick answers, §3.8ab; Circle it, §3.8aa).**

### What the app is today
A working Electron overlay. Tap the stickman → ask box (type a question, attach a file, and/or
use freshly selected/copied text) → the Claude CLI streams a compact script → our engine acts it
out on a whiteboard docked bottom-right, in numbered scenes pitched at the user's level in that
field (per-user memory, §3.8r). **Quick answers** (§3.8ab): every question starts with no board; Claude
answers simple ones in bubbles + a note card next to the stickman and opens the whiteboard only for real
lessons (ask box switch Auto · Quick · Whiteboard). Prompts: desktop **v30** (+ recipe hash), circle **s1-<hash>**,
reader **r4**, chat **c4**, move-learning **m2** (`brain/prompt.js`). **Circle it** (§3.8aa):
circle a part of the screen, ask, and the stickman explains it right there (screen dimmed, no
board unless a drawing helps). The browser extension (page mode) was **removed** on 2026-12-01.

What exists, by area (details in the § named):
- **Lessons:** verbs for people, objects, data and crowds (§3.8a–j), auto-layout (§3.8c),
  every sentence shown (§3.8i), recipes as data in `data/recipes.txt` (§3.8l), Brief/Detailed
  depth, Fast/Smart/Best = Haiku/Sonnet/Opus (§3.8d, §3.8n), pre-warmed Claude (§3.8n).
- **Lesson controls** (desktop-controls redesign, commit 83fc2e8): Pause/Resume, Speed, Stop
  above the board; **Esc stops** a lesson (global key only while one plays); after a lesson:
  Replay (free), Go deeper / Too simple / Too hard; the bar fades after 25 s.
  Verified by `env -u ELECTRON_RUN_AS_NODE npx electron tools/test-desktop-design.js`
  (real renderer, fake IPC).
- **Right-click / tray menu** (`buildMenuTemplate()` in main.js): Ask, Explain selected/copied
  text, Circle part of the screen (Ctrl+Alt+C), Open a file, Read a PDF together, Stop / Replay, My lessons,
  Play with my friend (when the friend setting is on), Try a demo (DNS, recursion, bird hunter, witness positions), Learning
  profile, Settings, Quit. All settings live in the **Settings panel** (§3.8n, §3.8s, §3.8w).
- **Other surfaces:** Circle it (§3.8aa), PDF reader + reader chat (§3.8p, §3.8q),
  user memory with onboarding and a Learning profile panel (§3.8r).
- **Alive:** face and moods, squash & stretch, effects (§3.8g–h); idle life (§3.8s); 2,401
  ready-made moves from Mascotte Stickman, MIT (§3.8u); grab and throw (tumbles and bounces in one piece, jelly wobble, sits up before standing:
  §3.8v); a Size setting (Small/Normal/Big/Huge, §3.8v); a friend who plays games with ours (football, badminton, sword fight, energy battle,
  boxing, catch, archery duel, staff fight; it only visits when ours is alone) and two-player moves, macOS window
  climbing (§3.8w, all under Settings → Just for fun).
- **Growth** (§3.8t): lesson journal, moves learned once per 3 watched lessons, shorter lessons
  for users who stop early, "asked before", prefers-deep. **My lessons** (§3.8v) replays saved
  lessons for free.
- **Off by default:** colour pictures (beta, §3.8m), the friend.

**Honest status:** most of sessions 3–10 is verified by unit tests, live Claude calls and frame
captures only. The owner has used the ask box and lessons by hand on Ubuntu (test log below);
most newer features (reader, memory, page mode, idle, growth, moves, throw, fun features) have **not
been tried by a human yet**, and nothing from session 9–10 has run on a Mac.

### Git
https://github.com/Vaibhavraghav108/Sticky. `main` has everything: sessions 2–10 (page mode,
reader/chat/memory via PR #6, desktop-controls redesign, idle-and-growth, growth-cost, ready-made
moves, and `throw-and-lessons`, merged 2026-11-30: throw + My lessons (§3.8v), all moves with props +
32 duos, a visiting friend with eight games, size setting, window climbing (§3.8w); sounds, music,
scenery, tricks, ragdoll, mouse play and "Show me something fun" were built and then removed at the
owner's request). On 2026-12-02 the `screenshot-page-mode` work (extension removed, Circle it, quick answers, threads, code cards, scenario tests: §3.8aa–ac) was committed and merged into `main` at the owner's request. New work goes on a new branch; merge only when the owner says (dev rule 4). All old feature
branches were deleted (local and GitHub) on 2026-11-30 after checking each was merged: only `main` is left. `RESUME.md` is gone. `myenv/`, `node_modules/`, `shots/`
are git-ignored; run `npm install` after cloning.

**Open issues:** see [`issues.md`](issues.md) (dev rule 5).

**Decision of session 4 (do not re-litigate):** keep our engine (Claude writes short
scripts). Measured in §3.8k: Claude writing raw animation JS costs 7–12x the tokens,
can't start until the whole file is written (14–19 s for one scene), Haiku draws it
wrong, Opus works but plain. The engine is a **language**: a fixed set of general
building blocks, never per-topic code (owner asked twice; verified no topic-specific
code in the engine). Growth from now on should be **data**, plus a small escape hatch.

### Waiting on the owner (try by hand, then decide)
0. **Voice (merged, §3.8ad):** owner tried it ("it worked well"). Voice picker with samples on branch
   `voice-picker` (merged into `main` 2026-12-02). Still to decide: Hinglish, and the licence question (I-43)
   before selling.
1. **Session 10 (merged into `main`):** fling the stickman (fast drag, let go) and drop it
   slowly; right-click → My lessons… → ▶; Settings → Just for fun → "A friend" on, then leave
   it alone ~40 s (a friend visits: football, badminton, swords, archery…, then leaves) or
   right-click → Play with my friend;
   rest the mouse on the stickman (it fights it) and swipe fast through it; right-click → Show
   me something fun. Decide whether a slow drop should fall to the floor (I-22), then whether
   to merge.
2. **Moves (merged):** leave it alone for a minute (dances, flips, gestures), a lesson with a
   happy moment (small jump for joy), DevTools `playMove('backflip')`.
3. **Session 9 (merged):** Esc during a lesson, also with Brave focused (I-14); leave it alone
   20 s / 1 min / 5 min; Settings → "When I'm not busy"; a few real lessons until the first
   "📘 Learned a new move" chip (after the 3rd watched lesson) and a later lesson reusing it.
4. **Reader, chat, memory:** right-click → Read a PDF together…, first-launch onboarding,
   Learning profile…, Too simple / Too hard, Undo on a "Memory updated" chip.
5. **Threads and code** (§3.8ac, uncommitted): circle a coding problem → "what is this asking?" →
   "help me write the code" (expect a code card with Copy, fitting the editor's starter code); tap
   the stickman mid-lesson (it pauses, the box says 🧵 …); click the dimmed screen (the lesson goes
   on); + New / ▾ in the ask box. Decide I-36 (follow-ups after a circle use Sonnet).
6. **Quick answers** (§3.8ab, uncommitted): ask "which tts can I use?" (expect: bubbles + a note card
   by the stickman, no board), then "how does a vaccine work?" (expect: the whiteboard). Try the
   Answer switch in the ask box (Auto · Quick · Whiteboard) and Go deeper after a quick answer.
7. **Circle it** (§3.8aa, uncommitted on `screenshot-page-mode`): restart the app, tap the
   stickman → ✎ Circle (or Ctrl+Alt+C) → draw a loop round a word/sentence → "what does this
   mean?" (expect: no board, an answer next to the circle) → then circle a diagram and ask "how
   does this work?" (expect: the board slides in). Esc or a click on the dimmed screen closes it.
   Questions: is the dim too dark, is Sonnet's ~$0.015-0.03 per circle OK.
8. **Settings panel by hand** (Linux + Mac): clicks, Esc, click-away. Sonnet's cost per lesson
   is an estimate until real Smart runs are logged.
9. **Mac friend:** window climbing (I-23), and all of sessions 9–10 on macOS.

### Resume here (paused 2026-12-01 at the owner's request)
Scenario rerun with the screen awake (§3.8ac): quick-tts, circle-code, circle-click and the blog
thread all OK (click doesn't stop, follow-up writes code, summary covers 4 pages); two board
lessons were stopped by a real mouse click on Stop (`[stop-by]` log), not the app. Still to do:
1. Replay the 5 cached lessons with the overlap check (baseline 52 pairs) and report before/after;
   run it while nobody uses the screen (`tools/test-scenarios.js` now refuses a blank screen).
2. Fix the last overlaps: a `send` card waiting at an actor stop sits on its body
   (`holdPoint` in `do_send`; card=4242 on the spy, 42%); a table over the narrator during `lookup`.
3. Re-run board-vaccine (cached, free); optional second tester-agent run; owner decides I-36.

### Next engineering steps (agreed order)
1. **Escape hatch:** when nothing fits, Claude (Opus) writes a small drawing function
   (20–40 lines) for just that object/motion; it runs sandboxed (no node, no files; like
   the `exp/harness.js` setup in §3.8k), is cached and reused; popular ones get promoted
   into the engine. Validate output, time-limit it.
2. **Last general building blocks:** timeline (change over time), places/zones and maps
   (territory acquired, "inside the body"), `turn into` (one thing becomes another).
   After these, new topics should need data only.
3. **Haiku quality gaps:** never uses `zoom` in Detailed mode (enforce in the engine, or
   default to Opus for Detailed); sometimes pairs a `say` with only a pose/mood (~4 of 10 in
   a v18 robot lesson); `spawn` with a PLACES word in the label becomes an icon, so a later
   `walk` on it fails; lessons got shorter with recipes (25–33 lines vs the 28–42 target);
   doesn't write `anim` lines (I-18).
4. **Lessons:** skip to next scene; chapters / "go deeper on this part" (click a thing in the
   finished picture) to keep big topics cheap; page lessons don't use the pre-warm yet; page
   mode and the reader don't use growth.
5. **User-defined recipes:** Claude defines a recipe in a lesson and we save it (growth's
   learned moves already do this per user, §3.8t; keep saved ones out of the static prompt).
6. **Older items:** screenshot input; legal/professional mode; I-1 re-check of what the CLI
   sends before selling (§3.8n: the CLI now runs in a private `mkdtemp` dir); a Claude API
   provider before charging money (§6 selling checklist).
7. **Pictures:** colour pictures stay off by default (owner didn't like them). If the owner
   still wants "less plain" objects, make the line icons livelier (colour accents, thicker key
   lines) rather than emoji. Don't make emoji the default again unasked.

**Testing tips:** frame captures need the **screen awake** (GNOME's idle blank screen gives
~1 fps and ~10x slow motion, §3.8h). Test runs open a real overlay: a person's mouse over it
changes what is captured (I-21). `--shot` runs never save settings or the home spot. From an
agent's shell Electron may need `--no-sandbox` (§7, I-17). Real Claude calls for tests: the
`node <scratch>/one.js` pattern (§7 "Comparing models").

**How the owner works / communicates:** writes informal English (typos are normal); wants
plain-language explanations and honest status (what works, what doesn't). Prefers
seeing results (frame captures) over long text. Building this as a product to sell,
so efficiency (tokens, speed, cost) and polish matter; asks what things cost. Tests on
Ubuntu (GNOME/Wayland). A friend continues on a Mac (merges Mac fixes via PRs). Wants
the stickman **cute and alive** (but running, not flying; no automatic camera zoom),
lessons pitched at the user's level where **every sentence is shown as animation**,
with an option to go deeper. Questions whether the design scales ("are we adding things
forever?"): answer with measurements. Cares about safe commands (flagged an unchecked
`rm -rf`). Asks for commits/pushes explicitly; no AI credit in commits or PRs (dev rule 6).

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
| (request) Eyes should follow the mouse | | Main process polls the cursor (50 ms) → eyes watch it; turns around when idle and the cursor is behind it. Linux/XWayland: may not update over native Wayland apps (§3.8h) |
| "Can it explain how a transformer works inside?" | Haiku's lesson was correct but shallow: icons + arrows, chances as text | Added `row`, `links`, `bars`, `grid`, `vector`; re-test used a vector, attention links, an attention grid and next-word bars (§3.8h) |
| "It still explains with sentences; every sentence should show an animation" (war example) | 0 of 8 sentences had an action | Prompt v15 rule + engine fallback (point + glow at what the sentence mentions): 13 of 15 paired (§3.8i) |
| American Civil War lesson | Armies were single stickmen; a fort became a person | `group`, `attack` (fight cloud / volley), `act` (build, eat, push, plant), places are icons (§3.8j) |
| "Are we adding things to the engine forever? Why not let Claude write the JS?" | | Experiment §3.8k: keep the engine; grow via data (recipes, pictures) + sandboxed escape hatch |
| Eyes follow the mouse (Ubuntu, Wayland) | Eyes didn't follow, it didn't turn left when the mouse went left | Cause: GNOME Wayland hides the mouse from apps (even XWayland) except over their own window; GNOME 50 blocks `Shell.Eval`. A GNOME Shell extension (D-Bus) and stronger eyes/turning/head tilt were built, then **all removed at the owner's request** (session 5). Eye-follow is back to the session 4 behaviour; don't re-add these unasked |
| Colour pictures (Fluent Emoji, session 6) | "I didn't find them good, you can remove them" | Off by default (line icons, exactly as before session 6); kept as "Colour pictures (beta)" in Settings / the menu (`pictures` in settings.json). The vague-kind fix (`kind=cell label="camera…"` → camera) now works for line icons too (§3.8n) |
| (request) "Better UI and settings, low latency and cost" | Settings only in the right-click menu | Settings panel (§3.8n) and pre-warmed Claude; usage/cost shown in the panel |
| (request) "It should not stay idle; do some cute animation" + time of day | | Idle life (§3.8s): stretch, look around, idea, yawn; sit and kick, read, doodle a heart, juggle, butterfly, morning coffee; nap with Zzz (sooner at night); wakes when the mouse comes near. Setting Lively/Calm/Still. Frame captures of every act (`SHOT_IDLE=1`) |
| (request) "It should keep growing with the user, like Hermes" | | Growth (§3.8t): journal, learned moves, pace, asked-before, prefers-deep, chips with Undo. Tests + live Haiku runs + an app capture |
| (request) "Show a way to stop the lesson" | No stop key while it explains (only clicking the stickman or the menu's Stop) | **Esc stops the lesson.** `Runner.onPlaying` tells main.js when a lesson starts/ends; main holds `Escape` as a global shortcut ONLY while one plays (released right after, so Esc stays the other apps' key). Verified with a frame capture (XTEST Esc 10 s into the DNS demo: the lesson stops, the stickman goes home). Not verified: Esc pressed by hand while a native Wayland app (e.g. Brave) has focus, since XWayland key grabs may not see it |
| Dragged ours somewhere, with the friend on | It started fighting right there (the cursor still rested on it), and after a game/lesson it walked back to the corner | Mouse fight waits until the cursor has left after a tap/drag; the drop or landing spot is its new resting place, the friend comes to it (§3.8v). Frame capture `SHOT_DRAG=place` |
| Put ours high up the screen, friend on the floor; moved the mouse onto the stickman | The friend never came up to it; a mouse swipe knocked it off and it fell | The friend walks under it and jumps up, they play up there, the friend hops down after; the mouse knock-over is removed (§3.8v, §3.8w). Frame capture `SHOT_DRAG=high` |
| (request) Remove "Show me something fun", use those moves in fights; no friend at start-up; fight properly | | Menu removed; the friend only visits when ours is alone (walks in, 2-3 games, leaves; leaves when the user is back); fights face off each exchange, answers timed to the blow, hits flinch; archery duel and staff fight added (§3.8w) |
| Right-click → Play with my friend → Football / Badminton | They only talked and left; asked to remove the mouse fight | Idle timer cancelled the game when ours spoke (Lively mode; tests had used Still): `canAct` fixed (§3.8w). Mouse fight removed. Verified with `SHOT_IDLE_MODE=lively` captures |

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
   real windows. Exception, **Circle it** (owner decision 2026-12-01, replacing the browser
   extension's page mode): after the user circles part of the screen, it may dim the screen and
   draw marks, pointers and lines on the overlay over the real things in that part. It never
   clicks or types into other apps, and only the circled part is ever sent (never the whole
   screen; owner: "no user will give the full screen").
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

### 3.8h Motion polish (session 4, 2026-11-28)
Engine-only (0 tokens) except the pose list in the prompt (v13).
- **Easing** (`clock.js`): `ease.walk` (speed ramps up over 15%, cruises, ramps down;
  walk tweens are 10% longer to make up for it), `ease.smooth` (smootherstep, for
  things gliding into place), `ease.softBack` (small overshoot).
- **Arcs:** `move` lifts the thing on a small arc and sets it down (+ pulse); `send`
  hops use `smooth` and the card "plops" (scale 1.12 → 1) at each stop.
- **Follow-through** (`Stickman.update`): when it starts moving the body lags back
  (`vel.lean -= 1.4`); when it stops it tips forward and the head nods
  (`vel.lean += 2.4`, `vel.tilt += 1.3`), then the springs settle it.
- **Secondary motion:** head and body bob while talking; head tilts when curious
  or confused; sad droops (head down, arms in); happy and standing = tiny bounce;
  carried cards bob and carried objects sway with the steps (`stage.js`).
- **Pointing:** pulls the hand back first, then thrusts out with a small overshoot.
- **New poses:** `sit` (on the floor, legs out), `big` ("this big"), `stop` (palm out),
  `scratch` (scratching head, animated), `type` (typing, animated), `thumbsup`, `nod`
  (animated, 0.9 s), `raise` (hand up to ask). Each has a face mood (POSE_MOOD) and
  POSE_ALIASES words (typing, thumbs_up, wide, halt, puzzled, yes, ask…). Old alias
  `sit → crouch` is now the real `sit`.
- Verified with frame captures (gesture test script + all 4 demos, no errors).
- **Eyes follow the mouse** (owner request): main.js polls `screen.getCursorScreenPoint()`
  every 50 ms (only sends on change, skipped in shot mode) → `cursor` IPC →
  `me.watchPoint(pt, 4 s)`; when idle and the cursor is behind it, it turns around.
  Linux caveat: under XWayland the cursor is only known over X11 windows, so over
  native Wayland apps the eyes don't update. A GNOME Shell extension fix (D-Bus) was
  built in session 5 and removed at the owner's request, together with stronger eye
  movement / quicker turning / head tilt toward the mouse; don't re-add them unasked.
  `SHOT_EYES=1` moves a fake cursor in a circle.
- **"How does a transformer work?" test (Haiku, v13):** simple 43 lines $0.0011, deep
  50 lines $0.0007. Kid-level and correct, but shallow inside: attention = two brains
  with arrows, probabilities as text in a box, layers as cubes; no `zoom` in deep
  mode (Haiku ignores it). Missing engine pieces for ML/maths topics: bar charts,
  attention lines with weights, vectors/grids of numbers. See §6 roadmap.
- **Data pictures (built after that test, prompt v14):**
  - `row id items="The,cat,sat"`: a row of cards, ids `id1, id2…`; `this.rowIds` maps a
    row id to its cards (so `links to=<row>` means all of them).
  - `links from to=a,b|row weights="0.6,0.3"`: `Links` prop, curved lines, thickness and
    opacity by weight, % label on strong ones, strongest target bumps + sparkles.
    `noBlock` (layout ignores it); ends follow the things.
  - `bars id items="good=70; fine=20" [pick=good|max]`: `Bars` prop, bars grow one after
    another; same id again animates to the new values; pick turns green + sparkle.
  - `grid id values="1,2; 3,4" [rows=] [cols=]` and `vector id values="…"`: `Grid` prop,
    coloured cells (diverging blue/orange if negatives, else white→orange), fill in.
  - Prompt rule: numbers/chances/amounts are pictures (bars/grid/links), never text in a box.
  - Re-test (Haiku deep, "how does a transformer work"): it used vector, links between
    word-stickmen (60%/30%), an attention grid, two bar charts with picks; 48 lines,
    $0.0013. Still no `zoom` from Haiku.
- **Layout:** `STAGE.y0` 12 → 66 in layout.js so nothing is placed in the title strip
  (a bar chart landed next to a scene title).
- **Frame loop backup** (`Stage.schedule`): rAF plus a 40 ms timer, whichever comes
  first. Found while testing: with the screen blank (GNOME idle, not locked) the window
  got 1 fps and lessons ran ~10x slow motion (the clock only advances ≤60 ms per frame).
  The timer did not help in that state (the whole renderer seems throttled), so frame
  captures need an awake screen; the backup still covers cases where only rAF stops.

### 3.8i Show every sentence (prompt v15, 2026-11-28)
Owner: "it still explains with sentences; every sentence should show an animation".
- **Prompt rule (first rule of HOW TO EXPLAIN):** each say/think is only a caption; the
  line after it, starting with `+`, shows it at the same moment. No two says in a row,
  no say while nothing moves; a pose or mood alone doesn't count; if a sentence can't be
  shown, cut it. The example was rewritten so every say has a `+` action.
- **Engine check** (`Runner.showSentence`, `mentioned`): `exec` counts steps that show
  something (`shownCount`; speech, wait, mood and talking poses like explain/think don't
  count). 350 ms after a sentence starts (time for a streamed `+` line to arrive), if
  nothing new was shown, the engine finds the board thing the sentence talks about (word
  overlap with ids, labels, texts, icon names; stop-words ignored) and the speaker
  points at it while it pulses under a yellow glow that fades when the sentence ends.
- **New mood:** `angry` (brows down in the middle, tight mouth); Haiku asked for it.
- **Measured** (Haiku, simple, "how did the American Civil War happen…"): 15 says, 13
  paired with a `+` action, 1 say-after-say (v14 transformer lesson: 8 says, 0 paired).
  Same size and cost as before (51 lines, 1,010 output tokens, $0.0013). Weak spots for
  step 2: armies are single stickmen, "Fort Sumter" became a stickman that gets shot,
  long actor labels overlap each other.
- **Plan agreed with the owner** (the engine is a language, not a growing list of
  scenes): step 2 groups/crowds + an attack/act verb; step 3 a cartoon-style picture
  set (check the licence first: Fluent Emoji / Twemoji); step 4 timeline, places/zones,
  "turns into". After that, growth should be data (pictures, recipes, `missing.jsonl`),
  not engine code.

### 3.8j Groups, fights, daily life (step 2, prompt v16)
- **`group id n at [label] [color] [kind] [flag=1] [rows=]`**: a crowd/army/team.
  People kinds (soldier, worker, villager…, or the HUMAN set) make stickmen in rows
  (42 apart, back rows higher and offset); other kinds (tank, cell…) make icons
  (`noPlace`, formation kept). Members `id1..idN` (`groupId` set; `revive` doesn't
  scatter them). One `Label` for the whole group; `flag=1` puts a flag in member 1's hand.
- **Group dispatch** (`exec` → `groupDo` for GROUPABLE actions with a group id): say/think
  = first standing member; walk/run/jump/move/fly keep formation (label moves along),
  `to=<group>` stops in front of it, and a group **never marches into another group**
  (stops 40 short of its span, or of its `heading` if it's marching at the same time);
  fall `n=` = how many (front ones first); shoot = up to 4 members, random standing
  targets in the other group; others = every member, staggered.
- **`attack who at [with] [losses] [lose] [winner]`**: melee (sword/fist/default): the
  attackers run up keeping spacing, a `Scuffle` fight cloud (jiggling puffs, fists/feet,
  stars) hides the clash, screen shakes. Ranged (gun/rifle/arrow/bow/cannon/stone/laser):
  a volley via `do_shoot`. Then `losses` of the losing side fall (nearest first; objects
  get a cross), `lose` of the winners; winners cheer + sparkle. `winner=<defender>` flips
  who loses. `at=x,y` picks the nearest other group/person. Attackers get the angry face.
- **`act who how on [kind]`**: build/make/fix/repair (hammer in hand, 4 blows, the thing
  redraws itself piece by piece, dust, sparkle), eat/drink (3 bites, it shrinks, happy),
  push/pull (both slide with dust), plant/grow (crouch, thing grows from 0), hit → attack.
  A group acts together, spread out (`_dx`). `kind=` creates the thing if it doesn't exist.
- Aliases: `march`→walk, `charge` (attack if it has `at`), `fight`/`battle`→attack,
  `build`/`eat`→act.
- **Places aren't people:** `spawn` whose id/label contains a PLACES word (fort, castle,
  city, factory, bridge…) makes that icon instead of a stickman.
- **Actor labels wrap** to 2 lines (max ~96 px) so neighbours' names don't overlap.
- **Measured** ("how did the American Civil War happen…", Haiku simple, v16): 54 lines,
  $0.0014, 13/15 sentences paired; Haiku used `group` for both armies and `attack`
  (`at=` a spot → now resolved to the nearest army). Replayed: armies with labels, stop
  apart, volley, the right side falls. Still plain-looking objects (step 3).

### 3.8k Experiment: engine script vs Claude writing raw JS (2026-11-28)
Owner asked whether Claude should just write the animation JS instead of us growing the
engine. Same one-scene request (two armies of 6, march, Union volley, 3 Confederates fall,
Union cheers, 3 captions), one run each:

| | output tokens | ready to start | cost | result |
|---|---|---|---|---|
| A1 engine script, Haiku | 266 | 1.4 s (streams) | $0.0003 | faces, flags off, guns, dust, falls, cheer |
| A2 engine script, Opus | 289 | 2.2 s (streams) | $0.041 | same + flags, `attack`, sparkles |
| B1 raw canvas JS, Haiku | 3,251 | 13.8 s (whole file first) | $0.0018 | ran, but soldiers drawn stacked in one column: wrong |
| B2 raw canvas JS, Opus | 1,965 | 18.5 s (whole file first) | $0.047 | correct and clean, but plain (no faces, no style) |

JS ran in a sandboxed offscreen Electron window (no node, no files): 0 page errors for
both. Takeaways: scripts are ~10x fewer tokens and start ~10x sooner; Haiku can't write
reliable animation code; Opus can write one small correct scene in ~2k tokens, so a
full lesson in raw JS would be ~10–20k tokens and $0.3–0.5 with Opus, with a long wait.
**Decision (recommended to the owner): keep the engine, add the hybrid escape hatch:**
data libraries (pictures, recipes) for growth, and for the rare missing piece Claude
(Opus) writes a small sandboxed drawing function that is cached and reused.
Harness and scripts: scratchpad `exp/` (run.js, harness.js), not in the repo.

### 3.8l Recipes (session 5, prompt v17)
Named combinations of existing actions, kept as **data** in `data/recipes.txt`. Claude
writes one line (`battle a=union b=south alabel="North"` or `battle union south`); the
engine expands it into that recipe's script lines and plays them. Adding a recipe = edit
the data file; no engine code, and the prompt lists it automatically.
- **Format** (documented at the top of the data file): `recipe NAME param param|alias=default`
  header, `| description` (what Claude sees), then ordinary script lines (`+` = parallel).
  Placeholders `{p}`, `{list.3}`, `{count:list}`, `{across:list.3}` / `{ring:list.3}` (spots
  for item 3 spread left to right / in a ring), `{uid}`. A key whose whole value is an
  empty `{p}` is dropped. Line guards: `[new]` = only if the line's id/who doesn't exist
  yet (so `battle` reuses armies Claude already made), `[if list.3]` / `[if p]`.
- **Code:** `renderer/engine/recipes.js` (parse + expand, topic-free), `Runner.runRecipe`
  (plays the lines like a mini script, recipes may nest 4 deep, checked before the normal
  `do_` methods so `battle` the recipe wins over the old `battle` → attack alias),
  `Runner.exists`, `parseLine` keeps extra bare words in `step._args` (positional params).
  `main.js readRecipes()` passes the file to the renderer in the load query; `brain/prompt.js`
  reads the same file and builds the RECIPES section (one signature line each, ~260 tokens
  in the static prompt). `PROMPT_VERSION` = `v17-<hash of the file>`, so editing recipes
  invalidates the script cache.
- **Recipes:** `battle a b [alabel] [blabel] [n=5] [with=gun] [winner] [losses=3]`, `trade a b
  [give] [get]`, `journey who stops="A,B,C"` (2–5 stops, map pins, dashed roads), `growth
  items="1900=5; 1950=20"` (bars appear one time step after another; first piece of the
  "timeline" building block), `cycle items="sea,cloud,rain,river" [thing]` (ring + arrows +
  a card travels round).
- **Verified** with frame captures: a replay of all 5 (no warnings); positions fixed so the
  first army and the journey don't start on top of the narrator.
- **Measured** (Haiku, simple, one run each, first call so the prompt cache was written):
  "how did the American Civil War happen": 25 lines, 514 output tokens, first line 1.6 s,
  total 4.6 s, **$0.0012** (v16: 54 lines, 1,010 tokens, $0.0014); it made both armies and
  then used `battle`. "how does the water cycle work": 33 lines, 655 tokens, 5.4 s,
  **$0.0013**; it used `cycle` for the recap. Input ≈ 4.8k tokens (whole static prompt).

### 3.8m Colour pictures (session 6, 2026-11-29)
**Since session 7: OFF by default** (owner: "I didn't find them good"). Everything below
only applies when the "Colour pictures (beta)" setting is on (`setPictures(true)` in
iconlib.js; `pictures` in settings.json, `SHOT_PICTURES=1` for frame captures).
Owner: "objects look plain". Lessons now use colour cartoon pictures; the line icons stay as
the fallback. **0 tokens and no prompt change** (the picture list is never sent to Claude;
PROMPT_VERSION still v17, so cached scripts replay with pictures).
- **Source:** Microsoft Fluent Emoji, Flat style, **MIT** (checked the repo's LICENSE file
  via the GitHub API on 2026-11-29), from the Iconify package `@iconify-json/fluent-emoji-flat`
  (dev dep). Keywords from `emojilib` (MIT). Licence text: `renderer/assets/pictures/LICENSE`
  (keep it in the shipped app). Licence survey done for the owner: Fluent MIT, Noto images
  Apache 2.0, Twemoji graphics CC-BY 4.0 (needs credit), Lucide ISC (outline, adds nothing over
  Tabler), game-icons CC-BY 3.0 (credit per artist), OpenMoji CC-BY-SA (avoid: share-alike).
  Only one style is used so pictures don't mix looks.
- **Build:** `node tools/build-pictures.js` → `renderer/assets/pictures/<name>.svg` (1,586
  files, 2.7 MB, skin-tone variants dropped; loaded only when used) + `renderer/assets/pictures.js`
  (106 KB index: name → [category rank, keywords]). Fluent has no country flags.
- **Lookup** (`findIcon` in iconlib.js), in order: picture synonyms (`PIC_SYNONYMS`, data:
  sea → water-wave, fort → castle, virus → microbe…) / exact picture name → line icon exact
  name + old `SYNONYMS` (server, router, cell…) → picture search (whole words of the name,
  then emojilib keywords; never a smiley face for a thing, keyword hits must be objects not
  symbols; multi-word kinds try the last word) → the old Tabler fallbacks. `LINE_ONLY` keeps
  line icons for weapons and tools held along the arm (emoji draw them diagonally; the pistol
  emoji is a water gun), `flag` (takes the army colour), and server/database/router/file/cell.
  `findIcon(kind, { lineOnly: true })` is the fallback if a picture fails to load (600 ms cap).
- **Drawing** (`Icon.drawPicture`): each picture is rendered once into a sprite (256 px +
  thin ink outline + white halo, so it matches the ink lines and reads on any background,
  `makeSprite`). "Draws itself": the ink outline is traced round (clock sweep), then the
  colour pops in. A `color=` (e.g. a group's side) shows as a soft ground patch. Held
  pictures scale 0.45 and are never mirrored (text on a newspaper). Emoji animals mostly face
  left: `FACES_LEFT` (data) mirrors them so flying/swimming goes head first. `FLAPPERS` gained
  the picture birds/insects.
- **Vague kinds** (`specificKind`): Haiku wrote `icon kind=cell label="camera: the eyes"` for
  13 of 15 icons in a real robot-sensors lesson (`cell` is an example word in the prompt).
  If the kind is vague (cell, thing, object, item…) and a label/id word has a picture, that
  word is drawn instead; not if the label contains the kind ("white blood cell"). Picture
  words only (line-icon names include verbs: "sends" → send). Replay: camera, microphone,
  battery, thermometer, speaker, cup instead of hexagons.
- **Verified** with frame captures: a test script (house, castle, tree, sea, rain, germ,
  computer, server stays a line icon, money, apple held and eaten, bird flying both ways, a
  group of tanks), a 50-picture animal/vehicle gallery, and all 4 demos (no errors).

### 3.8n Settings, pre-warm, polish (session 7, 2026-11-29)
Owner: "test the product, make it better looking, good UI and settings, keep latency, cost
and tokens low; the colourful objects didn't look good, you can remove them".
- **Pictures off by default.** `iconlib.js setPictures(on)` (default false; clears the lookup
  cache). Off = exactly the pre-session-6 line lookup. Setting `pictures` in settings.json,
  passed in the load query and live via the `pictures:on|off` command. All picture code stays.
- **Vague kinds for line icons:** `specificKind` now also works with pictures off: a label/id
  word counts if it is in the line `SYNONYMS` table or an exact Tabler/custom name, minus a
  stop-list of verbs/adjectives (`NOT_THINGS`: send, check, search, left, change…; "sends"
  used to become a paper plane). Robot-sensors replay: camera, microphone, radar (sensor,
  LiDAR), battery, thermometer, cup, rotate (encoder) instead of 13 `cell` hexagons;
  "ultrasonic: sends sound" stays a cell. Prompt v18 also says "kind is the real thing, never
  a filler like cell" and the icon example list no longer contains `cell` (that example is
  probably why Haiku used it); a fresh v18 robot lesson used no filler kinds.
- **Nature words** (line `SYNONYMS`, data): sea/ocean/lake/river/wave → ripple, rain →
  cloud-rain, storm → cloud-storm, snow/ice → snowflake, fog → mist, steam/vapour → cloud,
  island → beach, plus camera, microphone, sensor/lidar → radar, battery, thermometer, sound
  → volume, wall, cup. Three old synonyms pointed at names Tabler doesn't have (police, cow,
  knife): fixed or removed (checked with a script that resolves every synonym).
- **Icon labels** wrap (≤ 150 px, max 3 lines) and their real width/height is part of
  `Icon.bounds()`, so auto-layout keeps neighbours' labels apart (two icons 140 apart had
  their labels run into each other). Arrows still aim at `bodyBounds()`.
- **`walk`/`run` on an icon** (Haiku: `walk who=robot` where the robot is an icon) moves the
  thing (`do_move`, stops beside a target thing) instead of being skipped.
- **Settings panel** (`renderer/settings.js` + `settings.css`; menu → "Settings…"): a paper
  sheet above the stickman's head with a tail, same look as the ask box (Patrick Hand, ink
  border, yellow marker highlight on the chosen option). Quality (Fast/Smart/Best with cost
  per lesson), depth (Simple/Deep), speed (Slow 0.6 / Normal 1 / Quick 1.3), Colour pictures
  (beta) switch, usage (lessons and $ today / all time, from usage.jsonl), keyboard
  shortcuts (⌘⌥ on Mac), "Forget saved explanations". Saved through `set-setting` IPC
  (main.js validates each key: `SETTING_OK`), the menu uses the same `setSetting()`, and
  both stay in sync (`settings-changed`). Linux: the panel's rect is added to the hit region
  (`stage.extraScreenRects`); macOS: `isInteractive` includes it. Closes on Esc, ×, clicking
  the stickman, or clicking another app (window blur). Cost per lesson = the measured
  average of the last 20 real runs of that tier once there are ≥3, else defaults: Fast
  $0.001, Smart $0.02 (estimate: Sonnet 5.5 is $2/$10 per 1M tokens, half of Opus 5.5's
  $4/$20; never measured here), Best $0.04 (§3.8d). `SHOT_SETTINGS=1 npm run shot` opens it.
- **Pre-warmed Claude.** Measured: the CLI needs **~1.0 s** to start before it even reads the
  question (stream-json `system:init` 987 ms after writing stdin; a process started 5 s
  earlier answered init in 59 ms). With plain-text stdin the CLI gives up after 3 s of empty
  stdin ("no stdin data received in 3s"), so the question is now sent as one stream-json line
  (`--input-format stream-json`). `Brain.prewarm(tier)` starts a process when the ask box
  opens (IPC `prewarm`); nothing reaches the API until the question is written, so an unused
  one costs no tokens; it is killed after 60 s, on a tier change, or on quit. `explain()` also
  starts Claude at once, in parallel with fetching the page/PDF, and kills it on a cache hit.
  The usage log has `warmAgeMs` (how long Claude had been starting when the question came).
  Real Haiku lessons (v18, one run each): cold 1.69 s to the first line, warm 1.19 s (water
  cycle) and 1.68 s (robot, but that run also wrote the 4.7k-token prompt cache); tiny
  prompt: first token 2.15 s cold vs 1.22 s warm.
- **Privacy:** the CLI ran in `<userData>/claude-workdir` (path contains the username). It
  now runs in a private `mkdtemp` dir (`/tmp/sticky-XXXX`, 0700), removed on quit (path
  checked). `--system-prompt` replaces the default prompt (which is where cwd/env info
  lives); the CLI debug log says "project memory is off". The CLI still adds ~600 tokens of
  its own per call (measured with a 5-word system prompt: 640 input tokens); its content
  couldn't be seen (the model refuses to echo it).
- **Prompt v18 / tokens:** merged duplicated HOW TO EXPLAIN rules (cause/effect twice,
  speech length twice, clear-then-title), added the no-filler-kind rule and "places are
  icons": 10,863 → 10,758 chars (−1%). Our prompt is ~4,000 tokens (input 4,669 = 4,085
  cached + 584 per call). Honest finding: trimming the prompt isn't worth much. The CLI uses
  a **1-hour prompt cache**, so after the first lesson of the hour the prompt costs 10%:
  measured v18 Haiku lesson **$0.00045** with the cache warm vs **$0.0014** on a cache write.
  Output tokens (500–1,000 per lesson) are now most of the cost.
- **Crowds as one stickman** (Haiku, v18 Civil War: `spawn id=north_army label="Union army"`):
  `spawn` whose id/label has a crowd word (army, troops, soldiers, crowd, team, workers…,
  `CROWDS` in runner.js) makes a `group` of 5 instead (soldiers for army words), moved off the
  narrator; `to=` then marches the group. Not when a word names one person of it (`ONE_OF`:
  "team lead", "army general", captain, king…; session 8 fix: "team lead" became 5 people).
- **Usage numbers:** failed runs count toward cost but not as lessons (session 8).
- **Verified** with frame captures: settings panel, the robot-sensors replay (line icons),
  three fresh v18 lessons, the picture test with pictures off and on, all 4 demos. Not
  verified by hand: real clicks in the panel on Linux (setShape) and macOS.

### 3.8o Page mode: the stickman on the web page (session 6, 2026-11-29) — REMOVED 2026-12-01
**Removed** with the browser extension (owner: "we don't need a stickman extension, our normal
Sticky can do it with the screenshot"; also "remove the scrolling"). Replaced by Circle it
(§3.8aa). The code is in git history (`main`) and in `~/sticky-backups/before-extension-removal-2026-12-01.tgz`
(the uncommitted screenshot/tour/picture work). Kept for the record:
Owner: "when I'm reading a blog, instead of the whiteboard the stickman should work with the
whole screen: point out the words, take out the word, make me visualize on the whole page,
scroll up and down, without disturbing the user experience." Rule 3 changed for this (§1).
- **Shape:** a Chrome MV3 extension in `extension/` (Firefox-compatible manifest keys; not
  tested in Firefox). Permissions: `activeTab`, `scripting`, `storage` only: nothing runs on a
  site until the user presses the toolbar button or **Ctrl+Shift+Y** (Mac Cmd+Shift+Y); then
  `background.js` injects `content.js`, which `import()`s `page/main.js` from the extension.
  The **same engine** runs in the page: `tools/build-extension.js` copies `renderer/engine/*`,
  icons, pictures, font and recipes into `extension/shared/` (ignored by git; Chrome won't
  follow symlinks out of an unpacked extension). Run it after engine changes.
- **Overlay:** a `<sticky-page-overlay>` element with a closed shadow root: full-window canvas,
  `pointer-events: none` (the page stays fully usable), z-index max; only a small div over the
  stickman catches clicks (ask / stop). Font loaded from bytes (`new FontFace(name, buffer)`), so
  page CSP can't block it. Verified on a page with `default-src 'self'` CSP: engine, font and
  colour pictures all load (Chrome lets content scripts load web-accessible extension files).
- **Coordinates** (`page/pagestage.js`, `PageStage extends Stage`): stage units are PAGE units
  (document px / scale, scale = clamp(window height / 820, 0.8, 1), stickman about 95-117 px), so
  everything drawn next to a paragraph scrolls with it; `ox/oy` follow `scrollX/Y` every frame.
  Only actors with `rides` (the stickman "me") move with the window, so it is always on screen.
  No whiteboard, no camera (`closeup`/`zoom` become a scroll / a heading). Loose props get a
  paper card behind them; actors get a soft shadow (they "stand on the page"). Scene titles,
  if used, sit fixed at the top centre on a paper strip (the page prompt says not to use them).
- **Claude's numbers:** an `x,y` from Claude still means the 1000x600 picture: `PageRunner`
  maps it once per line to that spot of the visible window (`mapStep`, `_pm` flag). Engine
  hooks added for this (additive): `Runner.clampPt()` method (page: clamp to the window),
  `layout.setLayoutBounds()` (page: the visible window), `stage.extraObstacles()` read by
  `layout.obstacles()` (page: the page's text blocks, menus, side bars and pictures at weight
  0.35, so things go into the margins when there are margins), `Bubble.limits`.
- **Layout on the page:** things with no position flow into the wider margin (`freeArea`); the
  reading column is found from where most text is (`PageText.column`, weighted by text length,
  so side bars don't count). The stickman stands **beside** the words, in the margin, at the
  height where its arm points level at them (`markSpot`), stays in the margin it is in unless the
  words are near the other edge, and goes home to the nearer bottom corner. A far point gets a
  dotted arrow from the hand to the words. Arrows that cross the text fade to 30% after 2.6 s.
  A mark in the bottom quarter of the window (or under the top strip) first scrolls the page so
  it sits at 42% height.
- **New verbs** (page mode only; forgiving like the rest):
  - `mark id text="exact words" [in=<block>] [style=highlight|underline|circle|box]`:
    `PageText.find` (TreeWalker over text nodes, per-block normalized index: case, quotes,
    dashes, spaces) tries block `in` first, then blocks nearest the screen; exact (whole words
    preferred), else the longest run of the phrase's words that is on the page (Haiku wrote
    "like a key fits only one lock", the page says "the way a key fits only one lock": found).
    The result is a DOM Range; `PageMark` (`page/pagemark.js`) draws over its line boxes every
    frame, counts as a heavy obstacle (weight 3: nothing is placed on the words being explained),
    and is a normal thing for point/arrow/near=/highlight/circle. Also `mark target=m1 style=circle`
    restyles, `highlight text="..."` / `underline text="..."` work. The user's selection is mark
    `sel` (shown as soon as the lesson starts). Marks survive `clear` (the words are still there).
  - `point who=me at=<mark>`: walks beside the words, points, the words glow.
  - `pluck id from=<mark> [text="key word"] [to=me|<box>|<thing>]`: a copy of the words appears
    exactly over them at the page's font size, peels off (rises, turns into a yellow card,
    shrinks to card size), a dashed outline stays on the original; then it flies to a hand, a
    box or a free spot beside the words. Long phrases are cut to about 22 characters (a long card
    covered the page wherever it was carried, MDN test).
  - `scroll to=<mark|thing|block number>|down|up|top|bottom`: on the engine clock
    (`window.scrollTo` each frame, `behavior: 'instant'` so CSS smooth-scrolling doesn't fight
    it); the stickman rides along with a "pulling" pose.
- **Protocol:** extension `background.js` to app `brain/pagebridge.js`, a hand-rolled RFC 6455
  WebSocket server (about 100 lines, no new npm dependency; Node has a WebSocket client but no
  server) on `127.0.0.1:47213` (`settings.pagePort` to change). Accepts only `/page?token=<code>`
  (constant-time compare) and an extension Origin (or none); web pages get 403, wrong codes 401
  (tested: good code → hello, wrong/no code → refused, 100 KB message parsed).
  The code (96 bits, `xxxx-...`, file `<userData>/page-token.txt`, mode 600) is shown by the app
  menu **Page mode: pair a browser...** (Copy code) and pasted into the extension's options page.
  Messages: ext→app `{type:'hello'}`, `{type:'explain', question, selection, title, url, blocks,
  visible}`, `{type:'cancel'}`; app→ext `{type:'hello', tier, depth}`, `start`/`line`/`end`/`error`.
  The WebSocket lives in the service worker, so the page never sees the code and local-network
  rules for web pages don't apply.
- **Brain:** `brain/page.js` (`PageBrain`, its own request slot, so a page lesson and a desktop
  lesson don't cancel each other; same cache folder and `usage.jsonl`, kind `page`) and
  `brain/pageprompt.js`: `PAGE_SYSTEM_PROMPT` = the static desktop prompt + a page-mode part
  (about 560 tokens: the 4 verbs, "explain THIS page: mark, point, pluck, then show", no x,y, no
  title/closeup/zoom, shorter lessons, a 13-line example), its own version `p1-<hash>-<PROMPT_VERSION>` (so it follows the desktop prompt, now v18).
  User message: `TYPE: web page`, site **host name only** (not the full URL), title, selection
  (mark sel), question, depth, `VISIBLE NOW: blocks a-b`, then `PAGE BLOCKS` `[n] text`. Blocks:
  text grouped by nearest block-level element, from 1.5 screens above to 2.5 below (nav, footer,
  scripts skipped); the app keeps the visible blocks (up to 70% of the budget) and fills the rest
  with `trimToBudget` (1,100 tokens total).
- **Measured** (Haiku, simple, one run each, 2026-11-29, page prompt p1):

  | page, question | lines | output tok | first line | total | cost |
  |---|---|---|---|---|---|
  | sample blog (`tools/fixtures`), "what are antibodies and antigens?" + selection; first call, prompt cache written (6,725 input) | 31 | 705 | 2.0 s | 5.7 s | $0.0017 |
  | Wikipedia "Photosynthesis" (headless got a 429 error page; Haiku said so on the page, then explained) | 26 | 1,659 (deliberated) | 7.4 s | 9.3 s | $0.0011 |
  | MDN "How does the Internet work?", selection only | 20 | 430 | 1.8 s | 4.4 s | $0.0006 |

  Page system prompt about 5.0k tokens (4,999 cache-read on repeats); user message 0.9-1.5k.
  Haiku used mark (exact and paraphrased phrases, all found), point, pluck, underline/box/
  circle styles, scroll, clear. It still wrote some `at=x,y` (mapped to the window) and long
  plucks (now cut; the prompt now asks for `text="the key word"`).
- **Harness:** `node tools/test-page-mode.js` (see §7) loads the real extension into
  Playwright's Chromium (headless, so the screen can be off), opens a page, injects like the
  button, plays a script or a real `ASK=`, saves frames (and `user.txt`, `script.txt`,
  `usage.json` for real calls). The test copy of the extension gets host permissions so it can
  be injected without a click; the shipped manifest has none.
- **Not done / known limits:** not tried by a human, not on a Mac, not in Firefox; inner
  scrolling boxes (web apps) don't scroll; dense pages with side bars everywhere have no free
  margins (pictures land on the side bars); the desktop stickman doesn't hand over to page mode
  when tapped over a browser (optional idea); YouTube transcript panel not read yet; Chrome's
  PDF viewer can't be scripted. Page text goes to Claude as-is (a test on Wikimedia's error
  page sent the IP address shown on that page): same trust model as explaining a selection.
- **Merged into the main folder in session 8** (2026-11-29). Fixes while merging: `PageBrain`
  runs Claude in the desktop Brain's private temp dir (it still used `<userData>/claude-workdir`,
  the path with the username; `workDir` getter, the Brain is made 300 ms after start-up on
  Linux); a plucked card with no `to=` treats the page text as solid while it is placed and
  settles (`stage.textWeight = 3`; it landed on the line above "memory cells"); bubbles that
  rode along onto the text are re-placed when the speaker stops (`Runner.followBubbles`, also
  on the desktop board). Page lessons don't use the pre-warmed Claude yet.

### 3.8p Reader stage: read a PDF with the stickman (PROTOTYPE, 2026-11-28)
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

### 3.8q Reader chat: doubts as detours that keep the main topic (2026-11-29)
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

### 3.8r User memory: explain at the user's level, per domain (BUILT, frame captures only, 2026-11-29)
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

### 3.8s Idle life (session 9, 2026-11-29)
Owner: "our stickman should not stay idle, it should do some cute animation" + "a sleepy yawn late
at night, a coffee cup in the morning". All local, 0 tokens. `renderer/idle.js` (`Idle`, made in
app.js; `window.idle` in DevTools).
- **Tiers by how long it's been left alone** (Lively; Calm is about 2x slower, Still = none):
  20 s small acts (stretch, lookAround, idea = scratch → think → aha + sparkle, yawn), 60 s medium
  acts too (sit and kick its legs, read a tiny book, doodle a heart/star in the air with a finger,
  juggle three balls, a butterfly flies by and it follows a few steps, coffee), 300 s (150 s from
  22:00 to 5:00) it yawns, sits and falls asleep (head droops, "z Z z"). Rest 10–22 s between acts.
  Morning (5–11): the first medium act of the day is coffee (sips with eyes closed, steam). Night:
  yawns are 4x as likely.
- **Wakes** when the mouse comes within ~150 px of its head (`near()`; cursor from main.js, or
  hovering it): surprised hop, then a wave. Asleep it doesn't turn to watch the mouse.
- **Never in the way:** `canAct()` = no lesson, ask box, settings, drag/press, memory chip, bubble.
  Anything else needing it calls `interrupt()`: a token bump stops the act at its next await
  (`step()`), props `idle-*` and effects with `idle` are removed at once, pose back to stand. It
  stays at its home corner (the butterfly walk goes back home).
- **Engine additions (additive):** poses stretch, yawn, read (sitting), sip, juggle; moods sleepy,
  sleep, yawn; Stickman flags `kick`, `doze`, `calm`. `calm` poses and `lowFps` effects (Zzz) keep
  the stage at the ~20 fps idle rate (a 5-minute nap doesn't run at 60 fps).
- **Setting** `idle` (lively | calm | still) in settings.json, the Settings panel ("When I'm not busy").
  Not in the right-click menu: since the desktop-controls redesign all settings live in the panel. Frame captures default to still (no surprise acts in other tests).
- **Dev:** `SHOT_IDLE=1 npm run shot` plays every act, sleeps, then a fake cursor wakes it;
  `SHOT_HOUR=8` pretends it's 8 am; `SHOT_IDLE_MODE=lively` lets the timer run in captures.

### 3.8t Growth: the stickman grows with the user (session 9, 2026-11-29)
Owner: "whoever is using it, it should keep growing with the user, like Hermes". Hermes' pattern:
a user model + skills learned from experience and reused + learning from outcomes. Ours:
memory (§3.8r) is the user model; **moves** (recipes, §3.8l format) are the skills; how each lesson
ended is the outcome. `brain/growth.js` (`Growth`, `<userData>/growth.json`, local only).
- **Journal:** per lesson the question (≤80 chars), domain (from `meta`), finished/stopped and how
  far (`played`), Go deeper or not, moves used. ≤200, facts only, never lesson text.
- **Outcome:** the renderer reports it when a Claude lesson leaves the stage
  (`runner.lastOutcome`: stopped, steps played, lines received; IPC `lesson-outcome`, matched by
  request id). played ≥ 0.85 or not stopped = watched. Stopped before 60%: memory's
  "lessonDone" (understood) is no longer counted for it (it used to be, even after Esc).
- **Moves (skills):** watched lessons' scripts wait in a batch (`growth.queueForMove`, memory
  only, ≤60 lines each); every **3** watched lessons ONE small Haiku call
  (`Brain.learnMove(batch)`, `MOVE_PROMPT` m2: SCRIPT 1..3, reply `from N` + the move) writes the
  most reusable move
  (`recipe NAME params` / `| desc` / 3–8 key=value lines with {params} / `end`) or `none`.
  `parseBlock` gates it: name not an action/built-in/`example_move`, 2–12 lines, every line
  key=value, at least one {param}, no title/clear/zoom/say/think/meta/learn; same lines under
  another name = not new. Kept moves are offered only on a **clear match** (2+ shared words, or a
  word of the move's own name; the field alone never counts): `YOUR RECIPES` lines in
  the user message (max 2) + their text sent to the renderer (`{type:'recipes'}` →
  `runner.addRecipes`; built-in names are never replaced). `tidy()` at start-up drops moves used
  once and untouched for 60 days, merges duplicates, max 40.
  - **Why a separate call:** asking for the move inside the lesson (first, or "after the last
    line") made Haiku plan: first line ~2 s → 11–18 s, 3–6x output tokens. Measured. Haiku also
    copied the prompt's example move, so the prompt describes the shape in words only. The move
    call: ~3 s after the lesson (while it walks home), $0.0004–0.0006 usually (once ~$0.001 when it
    deliberated), counted in usage cost but not as a lesson.
  - **Cost/latency fix (branch `growth-cost`, 2026-11-29):** one call per lesson cost about as
    much as the lesson itself with the prompt cache warm ($0.0005 vs $0.00045). Batched: one call
    for 3 real scripts measured $0.00073 / 186 output tokens / 3.5 s (3 single calls ≈ $0.0015).
    Weak offers made Haiku plan (I-15); with clear matches only, live Haiku first lines: offered
    and used 1.9 / 1.7 s, no offer 1.7 / 1.7 s, the kitchen question (no longer offered) 2.0 s.
    Batch scripts are lost if the app quits before 3 (by design: lesson text is never saved).
- **Asked before:** a question ≥70% similar (shorter one inside the longer) within 60 days →
  `ASKED BEFORE: "…" N days ago` (prompt: another everyday comparison, one extra line on the key
  step) + chip "🔁 You asked this before". Not for Go deeper.
- **Pace:** stopped early (<60%) in 2 of the last 4 lessons → lessons get shorter: the user
  message says `DEPTH: short` and its last line "Keep it SHORT: at most 24 lines, 2 or 3 scenes"
  (a separate PACE line was ignored by Haiku: 32–35 lines; with this 18–25). 3 watched in a row → back.
- **Prefers deep:** Go deeper twice in a field in the last 10 lessons → `PREFERS: deep` there.
- **Chips:** 📘 learned a move, 🐢 shorter, 🐇 back to full, 🔍 deeper in a field, 🔁 asked before
  (no Undo). Same chips as memory; ids `g-…` go to `growth.undo()` (an undone pace/deep sticks).
- **Prompt v20:** DEPTH short, HISTORY WITH THIS USER rules, YOUR RECIPES; no in-lesson move rule.
- **Measured** (Haiku, simple, four live runs of A bank queue → B kitchen orders → C bank queue
  again → [2 simulated early stops] → D rainbow): lessons $0.0006–0.0018, first line ~2 s (B with
  YOUR RECIPES offered: 2.1 / 7.3 / 8.4 s in three runs, I-15); moves learned: serve_in_turn,
  pass_along_chain, split_and_send_parts; C reused serve_in_turn once; asked-before and short pace
  fired as designed. App capture (`SHOT_GROWTH=<file> SHOT_ASK=…`): chip, 24-line 3-scene lesson.
- **Not done:** page mode and the reader don't use growth (overlay lessons only); no panel listing
  the learned moves yet (the memory panel could show them); recipes learned on one machine stay there.
- Tests: `node brain/growth.test.mjs` (12).

### 3.8u Ready-made moves: 2,349 body animations (session 10, 2026-11-30)
Owner liked https://github.com/Minecraft-2048/mascotte-stickman ("can we add all its animations?").
Its licence is **MIT** (copyright Minecraft_2048), so its motion data may ship in a paid product with
the licence kept: `renderer/assets/moves/LICENSE` (also copied into the extension). Only the MOTION is
used: our stickman keeps its own look, face and moods (product rule 4). Not taken (owner agreed): their
look (thick solid colour, solid head, no face = Alan Becker's style), Minecraft scenes, their
characters, window climbing (GNOME Wayland can't), anything that clicks other apps (spell checker,
ad skipping, prank mode). Polytes (itch.io, no licence stated): ideas only, no code.
- **Data:** their web export `docs/animations.json` (commit 9660f616): every animation as poses of 13
  numbers in degrees (x, air, body rotation, torso, head, front arm shoulder/elbow, back arm, front
  leg hip/knee, back leg). `node tools/build-moves.js <animations.json>` keeps every 2nd frame (~15 fps,
  the player interpolates), drops the 57 that need props we can't draw (balls, bows, ropes, beams) and
  writes `renderer/assets/moves.js` (1.7 MB base64 Int16, ~450 KB gzipped; loaded on first use by
  `renderer/engine/moves.js`). Families: dance 1,410, daily 165, gesture 166, fight 161, acrobatic 141,
  travel 105, emotion 105, sport 91, + stand/land/get-up.
- **Same joint convention as ours** (shoulders/hips from straight down, + = forward, elbows/knees relative),
  so the player maps degrees → radians 1:1. `Stickman.playMove(move, frames)` / `updateMove`: drives the
  joints directly after the springs (blend in/out 0.2 s), `bodyRot` = their rotation × facing, rotates
  around the **hip** during a move (ours rotates around the feet for falling), keeps the lowest body
  point on the ground + their air/x offset (×`MOVE_K`, their 38 px torso → ours), the face turns with
  the head (flips, lying down), symbols ♪ ! ? ♥ Zzz float, props (book, laptop, phone, guitar,
  umbrella, hammer, pencil, sword, barbell, microphone) are our line icons in the front hand.
  `bounds()` includes the symbols (Linux clips drawing to the hit shape). The stage stays at 60 fps
  while one plays.
- **Checked exactly:** `node tools/test-moves.mjs` ports their skeleton formula (Dessin.Calculer) and
  compares every bone direction for every move, facing both ways: 129,080 bones, worst 0.001°, always
  on the ground.
- **Search** (`findMove`, 0 tokens): words of the English names, aliases (celebrate → joy, sad →
  sadness, hello → wave…), fewer extra words win, dances only when a dance is asked, random among
  equals. `pickMove({family: weight})` for idle.
- **Idle life:** new acts `gesture` (small tier: gesture/emotion) and `move` (medium tier: dance,
  acrobatic, sport, daily, gesture, emotion, a little fight; calm mode / night: few dances, no fights),
  no repeat within the last 40, ≤8 s, interrupted like every act (`stopMove`).
- **Lessons:** `anim who what=<any move>` (+ `dance`, `celebrate`, `flip`, `backflip`, `cartwheel`,
  `bow`, `clap`; groupable), ≤4 s, follows the engine clock (pause, speed, stop). One prompt line
  (**v21**, ~40 tokens). Haiku didn't use it in two live lessons (vaccines, Wright brothers), so the
  engine adds one itself: `pose cheer` / `mood happy` → a short joy/victory move, at most once per
  scene, not awaited (lessons don't get longer), stopped when that stickman walks or poses.
- **Dev:** `SHOT_MOVES="backflip;wave;happy dance" npm run shot`; DevTools `playMove('cartwheel')`.

### 3.8v Grab and throw, My lessons (session 10, 2026-11-30)
- **Throw** (`renderer/throw.js`, ideas from Mascotte Stickman / Polytes, our own code): dragged, it
  hangs by the head (`dangle`). A release faster than `THROW_SPEED` (1,100 stage units/s, from the last
  90 ms of the drag) throws it: gravity, air drag, the body stays in one piece and tumbles
  (`Stickman.tumble`: rotates around the hip), bounces off the screen's left/right/top edges and off the
  floor (≤2; `gentle` knocks ≤1), lands at the home spot's height. **Wobble** (owner: "it should wobble
  when I throw and it bounces, so it looks real"): spring impulses only, no ragdoll: arms/legs swing
  with the spin, each bounce calls `wobble()` (jolts the joint spring velocities by impact speed +
  squash, then the springs settle it), and the landing does too. **Getting up** (owner: not through a
  push-up): on its feet → crouch, stand; on its back → `snapPose('lieback')` (lying, legs out), a
  moment with dizzy stars, sits up (`sit`), crouch, stand, head scratch. (The library's `getup` move
  went through a push-up and is no longer used here.) A slow drop still leaves it where it was put.
- **It stays where you put it** (owner, 2026-11-30; this reverses the session-2 "always back to the
  corner"): a slow drop or a throw's landing sets `stage.restSpot`; `stage.restPoint()` (that spot,
  else the corner) is where lessons (`Runner.endLesson`) and idle acts (`Idle.home`) return to. The
  floor for throws and the friend is still `homePoint()` (the screen bottom). Not saved across
  restarts; a screen resize resets it. The friend walks over to ours wherever it stands on the floor;
  left standing high up the screen, the friend walks under it and jumps up beside it (`approach` in
  friends.js), they play at that height (`floor: () => level` for the game), ours can't be knocked
  off its spot there (the friend takes the fall: `oursInAir`), and the friend hops back down after
  (`comeDown`). `SHOT_DRAG=high` tests it.
  `SHOT_DRAG=place` tests it (drag left, drop, cursor rests, a game, ours must not move).
- **Size** (Settings → Size: Small 0.7, Normal 1, Big 1.35, Huge 1.7; `size` in settings.json,
  `size:<v>` command, `SHOT_SIZE` for captures): `Stickman.size`. `rawSkeleton()` is the size-1
  skeleton that `draw()` scales on the canvas (lines and head grow too); `skeleton()` (and so
  `headPoint`, `holdPoint`, hit tests via `bounds()`) returns sized positions, and IK targets are
  unscaled into the raw space, so held things and bubbles line up. Ours and the friend share it;
  game and duo distances scale with it. **Lessons always use size 1** (the board layout is made for
  it): it shrinks/grows back smoothly when a lesson starts/ends (`runner.onPlaying` in app.js).
- **My lessons** (menu → "My lessons…", `renderer/lessons.js` + `lessons.css`): the saved desktop
  lessons, newest watched first (`Brain.listLessons`, 40), each with ▶; replaying is free (cache,
  `Brain.getLesson`, id must be 32 hex). New cache files keep `q` (question/title, ≤90 chars), kind,
  depth, tier, time; older ones are named after their first scene title, else their first sentence.
  Reader/chat/page lessons are left out (they need their page). IPC `lessons:list` / `lessons:get`
  (overlay only). Dev: `SHOT_LESSONS=1` (open) / `SHOT_LESSONS=play` (press the first ▶).
- **Testing note:** captures on 2026-11-30 were disturbed by a real mouse over the test window (rows
  lit up, the list scrolled, Stop pressed mid-replay). Captures can't tell a person's mouse from the
  code; when frames look odd, check for that first.

### 3.8w Just for fun: a friend and its games, two-player moves, mouse play, window climbing (session 10)
Owner (2026-11-30): add the rest of Mascotte Stickman's / Polytes' features that work (Mac too), keep
efficiency and cost; "later we decide what to keep". All local, **0 tokens**, no prompt change.
**Owner's decision (2026-11-30, later):** one friend only; the two should fight and play together
(swords, balls, football, badminton, aura); mouse play must work when hovering slowly; **removed:**
sounds, dancing to music, scenery, and (agent's call, "remove what's not worth keeping") the special
tricks (giant with screen shake, shrink, rainbow, split into three) and the `duos` switch. Their code
is gone (`sounds.js`, `scenery.js`, `brain/music.js` deleted; old keys are dropped from settings.json
on load). Don't re-add them unasked.
Settings → "Just for fun" (folded): `color` (ours), `friends` 0|1 (switch "A friend visits", default 0;
was 0-2, a saved 2 becomes 1), `climb` (on, macOS only).
- **All 2,401 moves + props:** the 57 prop moves are back; `renderer/engine/moveprops.js` ports their
  `Dessin.Objet` (balls kicked/thrown/rolled, bow + arrow, rope, beams, staff, shield, hoop, yo-yo,
  hammer, guitar, umbrella…) onto our joints in our ink style (no Minecraft items). Flying props
  widen `Stickman.bounds()`.
- **32 two-player moves** (high five, hug, rock paper scissors, duel, the mirror, boost up…): not in
  their web file; `tools/build-moves.js` takes their `ADeux()` from StickmanAnimations.cs, turns the
  string-building into JS with mechanical replacements and runs it in a `vm` sandbox with ports of
  `L`/`Courbe`/`Cles` (installing .NET to run their C# was refused by the safety check). English names
  and lines from StickmanLangue.cs. `DUOS` in moves.js (`duoList`, `duoSide`).
- **The friend visits** (`renderer/friends.js`; owner: "it should not respawn with his friend when I
  open the app, the friend is just for fun for the alone stickman"). Never there at start-up. When
  ours has been alone `VISIT_AFTER` (40 s: no tap, drag, ask box or lesson, not asleep; app.js
  `lastUser`/`aloneFor`), a friend in its own colour runs in from the screen edge away from ours,
  says hi, plays 2-3 things with ours (80% a **game**, else a two-player move; through `Idle.borrow`,
  retried if ours is busy for a moment), says bye and runs off the way it came (never through ours).
  The user coming back (`friends.userBack()` on a tap/drag/ask) sends it running off at once; a
  lesson removes it at once. Next visit 3-6 min later. Setting "A friend visits" (`friends` 0/1).
  Right-click → Play with my friend → a game makes it come over for that one game.
- **Games** (`renderer/games.js`, `playGame(name, friend, ours, ctx)`): built only from library moves
  played facing each other, timed so a hit lands when the other is ready (a move's "contact" = a
  fraction of its length), plus a `Flier` effect (ball or shuttlecock, idle effect so interrupts clean
  it up) that really travels between them. `football` (passes with prop-less kicks, dribble with the
  ball at the foot, a penalty: saved by a goalkeeper dive or a goal), `badminton` (rally, shuttle high
  in the air, the receiver's swing starts so it meets it, a smash ends it), `swords` (guard, 4
  slash/parry exchanges with sparks, riposte), `energy` (both gather an aura, energy ball vs shield,
  beams clash with sparks), `boxing` (guard bounce, blows vs dodges, final uppercut/kick), `catch`
  (ball thrown high hand to hand), `archery` (bows and shurikens from far apart vs shields and
  dodges), `staff` (staffs, nunchaku, giant hammer vs shields and dodges). **Coordination** (owner:
  "they should coordinate and fight each other correctly"): every exchange goes through
  `g.exchange(A, B, move, contact, answer)`: both face each other first (`faceOff`), B's answer
  (parry, shield, block, dodge) starts so it meets the blow at its contact moment; a block/parry =
  a spark between them, no answer = the blow lands: B flinches (`hit` pose, ouch face, spark on its
  chest, short recoil). Pools: swords = all sword attacks, boxing = 85 short punch/kick/elbow/knee
  moves, energy = energy ball/shockwave then a beam clash. A fight's loser is knocked into a short tumble (`throwMe`, gentle,
  vx 70-120) and gets up; if ours loses, its act ends there (it's flying). Right-click → "Play with my
  friend" (shown when the friend is on) starts one now (`game:<name>` command, `friends.play()`).
- **Ragdoll: REMOVED** (owner, 2026-11-30: "remove the ragdoll effect"; `engine/ragdoll.js` deleted).
  Dragged it hangs in the `dangle` pose; thrown see §3.8v. Don't re-add a floppy ragdoll unasked.
- **Mouse play: REMOVED** (owner, 2026-11-30: first "remove" the fast swipe that knocked it over, then
  "remove this fight with cursor feature"; `renderer/cursorplay.js` and the `mouse` setting are gone,
  old `mouse` keys are dropped from settings.json). The eyes still follow the mouse and it still
  waves when the cursor comes onto it. Don't re-add a mouse fight unasked.
- **Games must not be cancelled by ours talking** (bug the owner hit 2026-11-30: football and badminton
  "talked and left"): in Lively mode `Idle.tick` interrupts any act when `canAct()` is false, and
  `canAct` said "not free" while ours had a speech bubble ("Kick off!"), and while *any* stickman
  was flying (the friend's knockdown). Now `canAct` allows ours's bubble during a friend act
  (`idle.acting === 'friend'`) and only checks `isFlying(me)`. Frame captures ran with idle mode
  "still" (no timer), which is why this was missed: test games with `SHOT_IDLE_MODE=lively`.
- **Window climbing (macOS, NOT TESTED ON A MAC):** main.js `WIN_JXA` loop (CGWindowListCopyWindowInfo,
  positions only, no titles/permission), every 0.4 s, restarted every 5 min; `windows` IPC (front to
  back, overlay coordinates). Idle act `climb`: a visible stretch of a top edge (`edgeSpans`), walk, jump,
  `perch` pose (legs dangle, kick), rides along when the window moves, falls off (a gentle throw) when it
  closes/is covered, hops down after ~30 s. Tested on Linux with pretend windows (`SHOT_WINDOWS`).
- **Efficiency:** tokens 0. Stage capped at 30 fps outside lessons/drags/ask (`stage.capFps`). CPU
  measured (one core, 20 s, idle mode still): nothing 7.2%, 2 friends 8.8% (1 friend is now the max).
  moves.js 1.78 MB (~0.46 MB gzipped), loaded on first use. Linux: the friend is part of the click
  region (its box blocks clicks to apps under it). macOS climbing: one osascript process while on.
- **"Show me something fun" menu: REMOVED** (owner: those moves are for fighting with the friend). Swords,
  balls, bows, energy and martial-arts moves now play only in the friend's games; alone, idle life
  picks prop-free moves (dances, flips, gestures, daily life).
- **Verified** (frame captures, 2026-11-30): all 6 games (a friend-started game and a hug after a
  boxing match came up on their own too),
  the settings panel. Not yet by hand.
- **Verified 2026-11-30 (later):** no friend at start-up; a visit plays an archery duel and leaves, the
  next a staff fight (blocks, hits, knockout) and "Bye!" (frame captures).
- **Dev hooks:** `SHOT_GAMES="football;badminton;swords;energy;boxing;catch;archery;staff"` with
  `SHOT_FUN='{"friends":1}'` (a game can be skipped if the friend is busy at that moment: logged
  "NOT played"; each is a visit; the log also checks there's no friend at start-up; add
  `SHOT_IDLE_MODE=lively` to test like the real app), `SHOT_DRAG=place|high`, `SHOT_WINDOWS='[{"id":1,"x":300,"y":420,"w":620,"h":380}]'`, `SHOT_SETTINGS=fun`,
  `SHOT_DRAG=throw`. DevTools: `friends.play('football')`.

### Polish from trying the product (session 10)
- The finished lesson bar (Replay, Go deeper…) floated alone in mid-screen forever after the board
  faded: it now fades out after 25 s unless the mouse is on it (Replay stays in the menu).
- A capture's stray mouse wheel changed the bar's speed dropdown and **saved** speed=Quick to the
  owner's settings: test runs (`--shot`) never save settings now, and the wheel never changes that
  dropdown (scrolling a page under the bar could have changed the lesson speed). Owner's speed reset to 1.
- Replays of cached scripts no longer warn about `meta`/`learn` lines.

### 3.8x Page screenshot mode (branch `screenshot-page-mode`, 2026-11-30, uncommitted)
Owner: keep the extension, also give Claude a screenshot so it can explain ON a page's diagrams.
- `submit()` (extension/page/main.js) hides the overlay, asks background.js for
  `captureVisibleTab` (only the tab in front; JPEG ≤1024 px wide), lists the pictures on screen
  (`PageText.visibleImages`, img1..12 with their place in the screenshot) and sends both with the
  page text. `runClaude({ images })` sends the image as a content block (brain/claude.js).
- New in page scripts: `mark id img=N [part="x0,y0,x1,y1"] style=box|circle` (a picture or part of
  it, fractions), points `imgN:fx,fy` and `px:x,y` (any point key, and `draw points=`). They become
  page units, so drawings scroll with the page. `imgN` alone is a hidden anchor for point/arrow.
  Prompt p2 (`brain/pageprompt.js`): SCREENSHOT rules + example; the last message line says to
  explain ON the pictures when there are any.
- **No Haiku for screenshot mode (owner decision):** Haiku saw the image but never used the
  picture verbs; `PageBrain` turns Fast into Smart (Sonnet) when a screenshot goes.
- Measured on jalammar.github.io/illustrated-transformer ("what happens inside the black box?"):
  Sonnet 66 lines, first line 1.8 s, $0.053 on the first (cache-writing) call; framed the black
  box, input, output, encoders, decoders, drew a path and an arrow over the diagrams. Screenshot
  ~1-1.5k image tokens. Harness: `NOSANDBOX=1 PAGE=<url> SCROLL_TO="words" ASK=... TIER=smart
  node tools/test-page-mode.js` (saves screenshot.jpg, user.txt, script.txt). Open: I-29 (frames a
  bit off). Not tried by hand in Brave.
- **Circle to ask** (owner: "circle with a glow, that region is cropped and sent"): ask box →
  "✎ Circle it" → the page gets a crosshair layer (only while drawing; Esc cancels) → the drawn
  loop glows (`PageLoop` in pagemark.js, mark `circ`) → ask ("explain this one", or Enter). The
  background crops that area from the full-resolution capture (sharper than the 1024 px window
  shot); `px:x,y` and the picture list are in the crop's pixels; the message says THE USER CIRCLED
  + the blocks inside it. Measured: Sonnet, 49 lines, first line 1.7 s, $0.048 (cache write).
- **Whole page tour: REMOVED** (owner, 2026-11-30: "remove that whole page"; it took ~10 min and
  $0.16 per page). The button, `tour()`, the TOUR prompt part and the `recap` verb are gone. Don't
  re-add it unasked.
- Engine fixes found by these tests: a row of cards works as a place (`send from=<row>`,
  `near=<row>`: `Runner.point`, `rowBounds`). Prompt p3. Harness: `CIRCLE="x,y,w,h" ASK=…`
  (files per call: user-N.txt, script-N.txt, screenshot-N.jpg, usage.jsonl).

### 3.8y Pictures Claude draws itself + dimmed page (branch `screenshot-page-mode`, 2026-11-30, uncommitted)
Owner: "explain clearly with good diagrams" gave line icons and boxes; wants real drawings (like
textbook illustrations), drawn part by part while explaining, and the page dimmed so our things show.
- Script: `picture id=p1 about="..." parts="a,b,c" [title] [near=<mark>]` then `show id=p1 part=a`
  (+ the sentence). `brain/picture.js`: the `picture` line starts a second Sonnet call (Opus on Best)
  that writes an SVG (viewBox 800x500) with one top-level `<g id=part>` per part; `SvgSplitter`
  streams each finished group to the page (`{type:'pic'}` events). PageBrain sends `end` only after
  the pictures finish; the cache stores them (`pics`), so replays are free. Usage log kind `picture`.
- Page: `extension/page/pagepicture.js` (`PagePicture`): a paper card in the shadow DOM (not the
  canvas), glued to the page, sanitized SVG (no scripts, handlers, outside links/images). `show`
  waits for its part (`Runner.beforeStep`, a new hook in the shared runner, used only in page mode;
  "Let me draw it for you…" after 1.5 s), then pen-traces outlines, fades in colour, then labels;
  the part glows and the stickman points. Pictures survive `clear`; at the end every part shows and
  the card stays on the page (× closes it; the next lesson removes it). Placement avoids marks and the
  page's own pictures, then text. `p1:leaf` is a point (arrows, point).
- Prompt p4: YOUR OWN PICTURES rules + example; `THE USER WANTS DRAWINGS: yes` when the question
  has words like diagram/draw/clearly/nicely/better/detailed (`DRAW_WORDS`) or `msg.drawings`.
- Dim: `canvas.dim` under the cards and the main canvas, rgba(16,18,24,0.42) while a lesson plays
  (fades in/out), with holes over marks (words and picture marks stay bright). `api.dim` = 0 turns it off.
- Measured on en.wikipedia.org/wiki/Photosynthesis, "explain how photosynthesis works clearly with
  good diagrams" (Sonnet, two runs): script 53-54 lines, first line 1.9-2.0 s, $0.058 (cache write);
  picture 6-7 parts, first part 8.2-8.3 s, whole 20-23 s, $0.031-0.038. Frames: `shots/pic2-sheet.png`.

### 3.8z The typed text is the prompt; quick page lessons (2026-11-30, uncommitted)
Owner: page lessons were slow, didn't say what the topic was, went deep for a law student
(indiankanoon.org/doc/367586, Article 14); "whatever we type should act like a prompt, like a
chatbot" ("explain me like a kid", "with ease", "in Hinglish"); a link typed in the box should be
read like Claude Code reads it, then explained the way the prompt asks. Model: Clicky-style
(quick, points at the real thing, follows the request).
- **Prompt first** (desktop v22, page p5): THE USER ASKS is a chatbot prompt: its form, length,
  style ("like a kid" = level new, "with ease"), language ("in Hinglish" = Hindi in English letters,
  never Devanagari) and who they are ("I'm a law student") override the default rules.
- **Page lessons quick and connected:** line 2 = the big picture in one sentence while pointing at
  the heading; then the key points in page order, each mark → point → one say that links back;
  pictures only when they help, no invented characters unless asked; one-line takeaway. Default
  length simple 10-20 lines, deep 30-45. Site menus/ads are skipped.
- **No screenshot (so no forced Sonnet) on text pages:** a screenshot goes only for a circled part
  or when real pictures (≥160x110 px) are on screen; logos don't count. Before, every page ask
  sent one and Fast became Sonnet.
- **Page pace** (`PageRunner.pace`, read by `Runner.do_say` and the step gap; desktop unchanged):
  gap 200 ms (350), bubble hold 650 ms + 38 ms/char (1,100 + 55), typing 22 ms/char (30).
- **Memory in page mode:** `PageBrain(dataDir, { memory, onMemory })` (main.js passes both):
  AUDIENCE lines go in the page message (docKey = hash of host + path, never sent); `meta`/`learn`
  lines are applied and never reach the page.
- **Typed links:** desktop `buildContext` fetches a URL found in a typed question (the rest is the
  instruction, default "explain what this page is about"). Page mode: a link to another page is
  fetched by PageBrain and sent as LINKED PAGE (not marked: explained with our own drawings).
- **Reading fixes** (`brain/context.js`): Readability kept only Indian Kanoon's editorial comment
  and dropped the law's text: if the whole page text is < 2x Readability's (and < 12k chars), the
  whole text is used. `trimToBudget` dropped a paragraph bigger than the budget whole (only the
  site menu was left): long paragraphs are now cut at sentence ends first.
- **Measured** (Article 14 page, Haiku, law-student memory, first call so the prompt cache was
  written): before ("explain this article", Sonnet because of the screenshot) 60 lines, $0.023,
  over 116 s on the page (the capture ended first); after 36 lines, $0.0025, 78 s; "explain this
  article in hinglish like a kid" 25 lines, first line 1.3 s, 48 s, Hinglish throughout. Desktop
  "<link> explain me with ease in hinglish": 38 lines, first line 1.2 s, $0.0025. Haiku still
  writes some `title` lines and `x,y` in page mode (harmless: a top strip, mapped to the window).
- Harness: `MEMORY=<memory.json>` (a copy is used) and the log prints "lesson played N s".

### 3.8aa Circle it on the desktop (2026-12-01, uncommitted on `screenshot-page-mode`)
Owner: remove the extension, the desktop stickman should do it from a screenshot; then "only the
circle, no user will give the full screen"; then "no whiteboard by default: dim the background and
explain; the board only when it thinks it should (a word's meaning needs no drawing)".
- **Flow:** ask box → **✎ Circle** (or menu "Circle part of the screen…", Ctrl+Alt+C). The overlay
  hides itself (opacity 0, two frames), main takes a screenshot (`brain/screenshot.js`), a
  see-through layer with a crosshair takes the loop (Esc / right-click cancels), the loop glows
  (`ScreenMark` id `circ`, style loop) and the ask box reopens with "✎ the part you circled".
  Enter → main crops that part at full resolution (`prepareShot`: ≤1280 px wide JPEG) and drops
  the full screenshot at once (`lastShot = null`); it never reaches the renderer. A
  `{type:'screenmap'}` event tells the renderer where the image sits (overlay px), so Claude's
  pixels can be drawn back on the screen.
- **Screenshot speed (measured here, GNOME 50 Wayland):** desktop portal
  (`org.freedesktop.portal.Screenshot`, interactive=false, via a few lines of python3-gi) ~0.5-0.75 s
  (first of a session ~3 s); Electron `desktopCapturer` 4-6 s every time (PipeWire cast), so it is
  only the fallback (and the path on macOS/Windows: untested, I-30). The portal's PNG in ~/Pictures is
  read and deleted (only that file: checked path, extension and age).
- **Brain:** `input.screenshot` → `screenContext`, `SCREEN_PROMPT` = desktop prompt + CIRCLE MODE
  rules (`s1-<hash>`), the image as a content block, Fast → Smart (owner: no Haiku for screenshots),
  no My lessons entry (needs the screen). Cache key includes the image hash.
- **Script:** `mark id box="x0,y0,x1,y1" [style] [label]` (pixels of the image), `point who=me
  at=<mark>|circ|px:x,y`, `draw points="px:… px:…"`, `board`. Without `board` the lesson stays on the
  screen: the screen dims (`stage.dim`, holes over the circle and marks), the stickman runs beside
  the circle (`standBeside`; marks inside the circle → beside the circle, never on the words),
  bubbles may go anywhere on screen (`Bubble.limits`, `setLayoutBounds`), the Pause/Stop bar sits
  under the circle (`stage.barSpot`). Any board action (icon, arrow between board things, send,
  picture…) opens the board by itself (`OFF_BOARD_OK` in screen.js). The board moves to the left
  when the circle is on its spot (`stage.setBoardLeft`), cuts see-through windows over marks under
  it (`boardHoles`), and marks under it are layout obstacles. Marks, arrows and lines that reach the
  screen are `free` props (drawn outside the board's clip; on Linux only their outlines join the
  click region). Linux: while dimmed the whole screen is the click region, so **a click on the
  dimmed screen closes the lesson** (macOS: same, through `isInteractive`).
- **Pictures on the board:** `picture`/`show` (§3.8y) now work in desktop lessons when the question
  has drawing words (`DRAW_WORDS` → THE USER WANTS DRAWINGS: yes; rules in the desktop prompt).
  `BoardPicture` = a DOM SVG card on the board's right half; `end` waits for the drawing; cached.
  Replays without a live stream skip pictures.
- **Measured (Sonnet, live):** circled 720x140 chat line, "what does this mean?": 11 lines, no
  board, first line 1.7 s, $0.034 (prompt cache written); a circled 700x520 log, "explain this part
  with a diagram": 35 lines $0.014 (cache warm) + picture 5 parts, first part 7.9 s, whole 19 s,
  $0.033. Marks landed on the right lines/buttons. An early full-screen test: 53 lines, $0.047.
- **Not yet:** a human using it; macOS/Windows/KDE capture (I-30); the board can still cover a
  circle in the middle (I-31). Gone: the 📷 whole-screen option (owner).

### 3.8ab Quick answers: the whiteboard only when it helps (2026-12-01, uncommitted)
Owner: "I asked which TTS can I use and it started a visualization; it's a generic answer, it can
directly give me the answer". Claude decides in the same call (no extra cost); the user can override.
- **Every desktop question starts without the board** (circled or not). `ScreenRunner.beginQuick`:
  the stickman stays where it stands, bubbles and layout may use the whole screen (`Bubble.limits`,
  `setLayoutBounds`), the lesson bar sits beside its feet (`stage.barSpot`). `board` or any board
  action (title, icon…) opens the board as in Circle it (`openBoard`, `OFF_BOARD_OK`).
- **Note card** (`note id items="name: words; name: words" [title] [pick=]`, `NoteCard` in screen.js):
  a sticky note beside the stickman (free prop; placed away from the circle, marks, bubbles and the
  space above its head), items type in, `pick` sweeps a marker over one item, its bullet becomes a
  green tick, and the stickman points at it. On an open board it is placed like any board thing.
  Product rule 2 bent on purpose (owner OK): a few short lines, never paragraphs. The card stays up
  2.5-9 s after the answer (Stop skips it).
- **Answer setting** `answer` = auto | quick | board (settings.json, ask box switch "Answer: Auto ·
  Quick · Whiteboard", Settings panel "Answers"). main.js adds it to every desktop request; the brain
  (`answerMode`) turns it into `board` for Go deeper and for questions with BOARD_WORDS ("whiteboard",
  "visualize", "animate", "act it out", "teach me") or DRAW_WORDS, and sends it in the `start` event
  (`runner.nextAnswer`). Demos and SHOT_SCRIPT replays without a mode: board / auto (`SHOT_ANSWER`).
  My lessons replays start in auto (old scripts open the board at their first title).
- **Prompt v24:** ANSWER_RULES (quick answer vs whiteboard lesson, the note verb, a TTS example),
  `ANSWER: x` line in the user and screen messages, whiteboard lessons start with `board` (DNS example
  too); circle prompt s1 follows (hash).
- **Measured (Haiku, live, 2026-12-01):** "which tts can I use" 4 lines, first line 2.1 s, $0.0016
  (prompt cache write); "how does a vaccine work" `board` + 4 scenes, 22 lines, $0.0004; "what does
  idempotent mean" 2 lines (a note), 1.0 s, $0.0003; "best free code editor for python?" note + pick,
  1.0 s, $0.0003; "what is docker" a quick note, $0.0005. Frame captures: quick note at the corner,
  board lesson, note in Circle it. Not by hand yet.
- Known: answers under 3 lines are not cached (`scriptLines >= 3`), so asking again costs again
  (~$0.0003); the TTS question matches the prompt's example.

### 3.8ac Threads, code cards, click-through, scenario tests (2026-12-01, uncommitted)
Owner, after a LeetCode circle: cards covered the text, a click on the screen stopped the lesson,
"help me write the code" forgot the problem; and "I read a 20-page blog, ask about each page, then
summarize everything / explain it on the whiteboard: keep a memory per conversation, like chats".
- **Threads** (`brain/threads.js`, `<userData>/threads.json`, local; temp file in test runs,
  `SHOT_THREADS`): each question + a short note of the answer (says, note/code cards, `memo`) is a
  turn. The next desktop question gets `THREAD SO FAR` (oldest first, ~5,000 chars budget: newest
  turns in full, older ones question + memo only). A thread ends after 30 min with no question or
  on **+ New**; the ask box shows "🧵 title · n questions · + New · ▾" (▾ = earlier threads, pick to
  continue). `memo text="…"` (prompt): Claude's 1-2 line note of what the content/circle showed,
  never drawn. A follow-up within 10 min of a circle in the same thread gets that circled image
  again (`EARLIER CIRCLED PART`, Sonnet; `Brain.lastCircle`, memory only). Not for reader/chat.
  Tests: `node brain/threads.test.mjs`.
- **Tap during a lesson = pause + ask a follow-up** (it used to stop the lesson). Esc / closing the
  box resumes; a question replaces the lesson; Esc with no box open stops.
- **Click on the dimmed screen lifts the dim** (`ScreenRunner.liftDim`), the lesson goes on; then
  clicks reach the apps. It used to stop the lesson.
- **Code cards** (`CodeCard` in screen.js, a DOM card like the pictures): Claude writes
  `code id lang title` + `| line`… + `end` (`brain/codeblock.js` turns it into one JSON step;
  `mergeCodeBlocks` for replays); lines type in, simple colours, Copy (IPC `copy-text`) and ×;
  `code id line=3` lights a line and the stickman points. It stays after the lesson until × or the
  next lesson (`runner.pinned`, click region `pinnedRects`).
- **Cards on screen:** one note at a time (a new one replaces it), long words wrap, the note
  splitter no longer cuts code (`n -= v`); `placeCard` searches the whole screen and avoids the
  circle, marks, cards, bubbles, the space above the head and the stickman.
- **Whiteboard overlap:** `send` cards wait beside each stop (free side), not on it
  (`Runner.stopSpot`); bubbles have more places to go (`bubbleOffset`).
- **Prompt v27:** CODE block (keep the screen's starter signature), THIS CONVERSATION rules, memo;
  QUICK_WORDS ("what does this mean?", "define this", "translate this") → a quick answer on Auto.
- **Tester agent findings (2026-12-01) and fixes:** the board sat half on a big circled article →
  `placeBoardBeside` (the biggest free space beside the circle at ≥70% size, `stage.setBoardPlace`;
  else the board covers it as an opaque sheet, `boardOpaque`, marks under it hidden); mark labels sat
  on the page text → paper tags outside the circle with a dashed line (`placeMarkLabel`, 16 px);
  the circle's yellow fill muddied the text → outline glow only; `set` on a box now clears the
  cards that hid its value; `say`/`lookup` by a thing (an icon) → the narrator speaks for it and
  points (`Runner.speaker`); the lesson bar flashed at the end of a quick answer → hidden until a
  board has really been up. Thread lines carry no times (repeat questions hit the cache).
- **Testing:** `renderer/overlapcheck.js` (shot mode) logs `[overlap]` pairs that stay covered
  ≥0.6 s (text / circle / object / actor) and `[overlap-summary]` per lesson.
  `node tools/test-scenarios.js [names]` plays `tools/scenarios.json` (SHOT_SEQ steps: circle on a
  fixture screen, ask, wait, click, tap, Esc) and writes `shots/scenarios/report.md` + per-run
  `report.json`, `sheet.png` (frames over the fixture). Fixture screens: `tools/fixtures/*.html`
  (our own text) → `npx electron tools/render-fixtures.js` → `shots/fixtures/*.png`; test runs use
  them instead of the real screen (`SHOT_SCREENSHOT`, `fixture` arg; never outside shot mode).

### 3.8ad Voice: the stickman reads its bubbles aloud (2026-12-02, merged into `main`)
Owner: "for TTS can we use Kokoro or better". Picked Kokoro-82M (Apache-2.0 weights, runs on the CPU,
best quality for its size; Chatterbox/XTTS need a GPU, XTTS is non-commercial). 0 tokens.
- **Setting** `voice` (default off: a 326 MB one-time download), Settings → "Voice". `SHOT_VOICE=1` turns it on in captures.
- **Install:** `.npmrc` sets `onnxruntime-node-install-cuda=skip` (its Linux CUDA download 404s; we use the CPU).
- **Main:** `brain/voice.js` starts `brain/voice-worker.mjs` (a worker thread: `kokoro-js` +
  `onnxruntime-node`, never blocks the main process). Model downloads once into `<userData>/voice`
  (progress shown in the Settings note). IPC `voice:say` (text, voice → `{ sr, pcm }`), `voice:cancel`.
  Text is cleaned (emoji, arrows, markdown) before speaking.
- **Renderer:** `renderer/voice.js`. Every `say`/`think` line's audio is asked for the moment the line
  arrives (`StepQueue.prototype.push` hook in app.js), so it's ready when the stickman gets there.
  `Runner.do_say` starts the audio with the bubble and keeps the bubble (and the talking mouth) up
  until it ends (+350 ms); not ready after 2.5 s = that bubble stays silent (the lesson never waits
  longer). Pause suspends the audio, Stop cuts it. Voices: "me" = the user's pick (setting
  `voiceName`, default `af_heart`); helpers get one of 8 others by a hash of their id (group members
  share one; never the stickman's own voice).
- **Voice picker** (branch `voice-picker`, merged 2026-12-02, owner: "can't I use different voices?"): under the Voice
  switch, all 28 English voices of kokoro-js (`VOICES` / `VOICE_GROUPS` in renderer/voice.js),
  grouped American/British women/men, best first, stars from Kokoro's own grades (A/B ★★★, C ★★,
  D/F ★); a click picks it and plays a sample (`Voice.preview`). Kokoro also ships Hindi, Spanish,
  French, Italian, Japanese, Portuguese and Chinese voice files, but kokoro-js only speaks English. `SHOT_SETTINGS=voice` clicks Puck;
  `SHOT_VOICE_NAME` sets the voice in test runs.
- **Measured (Ryzen 5 5600H, 12 threads):** time to make ~3-4 s of speech: q8 (92 MB) ~2.8-4 s (≈1x
  real time, too slow), fp16 (163 MB) 1.3-2 s, **fp32 (326 MB, used) 1-1.6 s**; model load 0.8 s when
  downloaded. A replayed script and a live Haiku lesson ("how does a fridge keep food cold?", 34
  lines, 4 says): every sentence ready with 0 ms wait; PulseAudio shows the app's stream playing;
  frames look the same as without voice. Owner tried it by hand on Ubuntu: "it worked well".
- **Open:** I-43 (espeak-ng inside `phonemizer` is GPL-3.0), I-44 (download/runtime size), I-45
  (English voices only, speed setting doesn't change talking speed). Reader/chat don't speak yet.

### 3.8ae Model slider, whiteboard only on request, movable board (2026-12-02, branch `model-slider-board`)
Owner: "a slider Low/Medium/High = Haiku/Sonnet/Opus for everything; the whiteboard only when I click
the Whiteboard banner, otherwise the stickman explains on the overlay; the whiteboard is too big, let me
size it and move it anywhere".
- **Ask box:** the Auto · Quick · Whiteboard switch is gone. Now a **🧑‍🏫 Whiteboard** toggle
  (`settings.answer`: `quick` = off, `board` = on) and a 3-stop **model slider** (`settings.tier`: Low
  fast/Haiku, Medium smart/Sonnet, High best/Opus; the Settings panel says Low/Medium/High too).
- **The model is used for everything:** the forced Sonnet for Circle it / circle follow-ups (§3.8aa) is
  removed, pictures (§3.8y) use the slider's model too. Only the background move-learning call (§3.8t)
  stays on Haiku. Haiku on Circle it marked little in the 2026-11-30 tests: that is the user's trade-off now.
- **Whiteboard off = no paper, but drawings still come:** `answerMode` (brain) returns `board` only when
  the toggle is on (Go deeper and words like "visualize" no longer switch it); `auto` is kept only for
  tests (`SHOT_ANSWER=auto`), an old saved `auto` becomes `quick`. First version (v28) dropped every
  drawing with the board off; owner tried "how transformer works using diagrams" and got only sticky
  notes ("Claude can create diagrams, sketches, lines without a whiteboard"). Now (prompt **v29**) a
  `quick` lesson's first drawing line opens the same drawing area **bare** (`stage.bare`: no paper
  sheet, the screen dimmed behind so the ink reads; it is where the board would be, the user's size and
  place, with the same handles). ANSWER: quick tells Claude: never `board`, drawings appear on the
  screen; a fact = says + note; how/why or diagrams asked = draw it step by step. Demos and My lessons
  replays (`auto` / no mode) keep their paper board (`ScreenRunner.boardAllowed`).
- **Own pictures by the slider** (owner 2026-12-02, prompt **v30**): Low (Haiku) = ready-made pieces only
  (a `picture` line is dropped in the brain, never reaches the renderer); Medium (Sonnet) = `OWN PICTURES:
  one`: one picture of the main idea (§3.8y) plus pieces; High (Opus) = `OWN PICTURES: each`: 2-4 pictures,
  one per scene, all `picture` lines right after meta so they draw in parallel; a later picture waits off
  stage (`pic.waiting`) until its first `show`, then replaces the one before (`bringPicture`). The
  user's words (DRAW_WORDS) no longer decide it. Works with the board on or off. Live, "tell me how
  transformer works using diagrams", whiteboard off: Sonnet 1 picture (6 parts, first part 6.8 s)
  $0.038 + $0.035 = **$0.073**; Opus 3 pictures (4 parts each, first parts 6.3-9.2 s, ~20 s each, drawn
  while scene 1 plays) $0.083 + $0.164 = **$0.25**. Frame captures: both look like textbook diagrams with
  the pieces beside them. `SHOT_TIER=fast|smart|best` sets the slider in test runs.
- **Movable, resizable board** (`renderer/boardhandles.js`): while a lesson's board is up, a "⠿ drag to
  move ↺" pill above its top right and grips on the top-left and bottom-right corners. Dragging moves
  everything on the board with it (stage units); a corner scales it with the opposite corner fixed (the
  shape stays 1000x600: lessons are laid out on that grid); ↺ = default. Saved as `settings.board =
  { fx, fy, fs }` (paper's left/top as screen fractions, scale vs the default; `Stage.applyUserBoard`
  clamps it on screen). The Pause/Stop bar follows (`stage.barMoved` now set by lesson-controls). A
  circle lesson still places the board beside the circle; a drag then wins. Click region: Linux
  `extraScreenRects`, macOS `isInteractive`.
- **Verified** (frame captures): DNS demo with `SHOT_BOARD_MOVE=1` (real pointer events on the
  handles: move up-left, shrink from the corner to 82%, ↺ back), the board's contents and the bar
  follow; a script with title/icon/arrow under `SHOT_ANSWER=quick` skipped all three, note + bubbles
  only; ask box capture. Unit tests and `tools/test-desktop-design.js` pass. Not tried by hand yet
  (Linux click region on the handles, macOS).
- **Live Haiku, prompt v29, whiteboard off:** "tell me how transformer works using diagrams": no `board`
  line, 15 lines, 442 output tokens; a row of words, an embedding vector, links, an attention bar chart,
  icons, all drawn on the dimmed screen (frame capture). Its `links from=cat` failed (the row's cards
  are `words1..`, not `cat`).
- **Live Haiku, prompt v28 (older), whiteboard off:** "how does a vaccine work?" first gave 2 says (the
  system-prompt rule alone); with the step-by-step ask on the message's last line: 5 says, 4 note
  cards (one per step), 367 output tokens, no board lines. "which tts can I use?": 2 says.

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
                    elsewhere), right-click/tray menu, settings, selection reading,
                    Esc while a lesson plays, cursor poll, macOS window list (climbing),
                    reader/profile windows, Ctrl+Alt+E explain / Ctrl+Alt+Q quit,
                    --shot frame capture
preload.js          contextBridge `window.overlay`: setHitRects, setInteractive,
                    showMenu, onCommand, explain, cancel, onBrain, pathForFile, platform
brain/
  index.js          Brain: context → cache → Claude → stream lines; cancel; usage log;
                    meta/learn lines → memory; growth hooks; listLessons/getLesson
  context.js        text extraction (web/PDF/YouTube/file/selection) + trimToBudget
  claude.js         lean `claude -p` runner (flags above, stream-json input), finds the
                    claude binary; startClaude() = pre-warmed process (§3.8n)
  prompt.js         SYSTEM_PROMPT (static), PROMPT_VERSION (bump on change), user message;
                    READER/CHAT/MOVE prompts
  memory.js         per-user, per-domain level (§3.8r); memory.test.mjs
  growth.js         journal, learned moves, pace/asked-before/deeper (§3.8t); growth.test.mjs
  screenshot.js     Circle it: screenshot (GNOME portal / desktopCapturer), crop → JPEG (§3.8aa)
  picture.js        pictures Claude draws itself: a second call writes an SVG, part by part (§3.8y)
  voice.js, voice-worker.mjs  Kokoro text-to-speech in a worker thread (§3.8ad)
reader/             PDF reader window + chat (§3.8p, §3.8q): doc.js (pdf.js), quote.js,
                    marks.js, readerstage.js, readerrunner.js (detours), chat.js
profile/            onboarding + Learning profile window (§3.8r)
renderer/
  idle.js           idle life: small acts, naps, wake on mouse, moves, climbing (§3.8s, §3.8w)
  index.html        canvas + CSP + local font
  desktop.css       ask box and lesson bar styles
  lesson-controls.js Pause/Resume, Speed, Stop, Replay, feedback bar
  settings.js/.css  Settings panel (HTML over the canvas, like the ask box; §3.8n)
  lessons.js/.css   My lessons panel (§3.8v)
  boardhandles.js   move / resize the whiteboard (§3.8ae)
  throw.js          grab, fling, tumble, bounce, land (§3.8v)
  friends.js        the friend: wanders, games and two-player moves with ours (§3.8w)
  games.js          football, badminton, swords, energy, boxing, catch (§3.8w)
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
    iconlib.js      icon lookup (colour picture → hand-made/custom → synonyms → Tabler →
                    tags), picture sprites (§3.8m)
    stage.js        Stage: registry, frame loop, held-item hand IK, draw order,
                    hit rects, stage↔screen transform
    runner.js       Runner: plays a script; one `do_<action>` method per action; also
                    place() (auto-layout), clearBoard/revive (scene memory), settle,
                    arrangeBox, table/lookup, closeup/wide
    layout.js       auto-layout geometry: obstacles, nearest free spot, relations,
                    bubble spot
    recipes.js      recipes: parse data/recipes.txt, expand one recipe line (§3.8l)
    moves.js        ready-made moves: load, search (findMove/pickMove), duos (§3.8u)
    moveprops.js    props for moves: balls, bow, rope, beams… (§3.8w)
data/recipes.txt    the recipe library (data; also read by brain/prompt.js)
renderer/screen.js  ScreenRunner (the desktop runner): Circle it marks/pointing/dim, `board`,
                    BoardPicture (Claude's SVG pictures on the board) (§3.8aa)
renderer/assets/
  icons.js          4,606 Tabler icons (built by tools/build-icons.js)
  pictures/         1,586 Fluent Emoji SVGs + LICENSE; pictures.js = search index
                    (built by tools/build-pictures.js, §3.8m)
  moves.js, moves/LICENSE   2,401 moves + 32 duos (built by tools/build-moves.js, §3.8u)
tools/              build-* (icons, pictures, moves, tray icon) and test-*
                    harnesses (desktop design, UI/selection on macOS, memory, moves);
                    shot-profile.js, make-sample-pdf.js
```

### 4.1 Stickman rig (`stickman.js`)
- Bones (×`SIZE` = 1.3): spine 30, neck 5, head radius 10.5 (was 8.5; §3.8g), upper arm 16, forearm 15,
  thigh 19, shin 19 → roughly 117px tall.
- **Angle convention:** 0 = straight down, +π/2 = forward (the facing direction), π = up.
  Elbow and knee angles are relative to the parent bone. Pose keys: `lean, tilt, aS, aE,
  bS, bE, aH, aK, bH, bK` (a = front limb, b = back limb; S/E shoulder/elbow; H/K
  hip/knee).
- `POSES` (+ session 4: sit, big, stop, scratch, type, thumbsup, nod, raise, ready):
  stand, explain, point, think, cheer, shrug, crouch, write, catch, windup,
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
| `row` | `id`, `items` (cards are `id1`, `id2`…), placing, `label?` |
| `group` | `id`, `n`, `at`, `label?`, `color?`, `kind?`, `flag?`, `rows?` (members `id1..idN`) |
| `attack` | `who`, `at`, `with?`, `losses?`, `lose?`, `winner?` (aliases fight, battle, charge) |
| `act` | `who`, `how` (build, eat, push, pull, plant, hit), `on`, `kind?` |
| `links` | `from`, `to` (ids or a row id), `weights`, `color?` |
| `bars` | `id`, `items` ("name=value; …"), `label?`, `pick?`, placing |
| recipes (`battle`, `trade`, `journey`, `growth`, `cycle`) | see `data/recipes.txt` and §3.8l |
| `grid` / `vector` | `id`, `values` ("1,2; 3,4" / "1,2,3"), `rows?`, `cols?`, `label?`, placing |
| `mark` *(page mode)* | `id`, `text` (exact words from a page block), `in?` (block number), `style?` (highlight, underline, circle, box); or `target=<mark>` + `style` to restyle |
| `pluck` *(page mode)* | `id`, `from` (a mark or thing), `text?`, `to?` (actor, box, thing or point) |
| `scroll` *(page mode)* | `to` (mark/thing, block number, `down`, `up`, `top`, `bottom`), `ms?` |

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
- **Sessions 9–10 by a human** (see §0 "Waiting on the owner"): Esc, idle life, growth chips,
  moves, throw, My lessons, Just for fun; reader, memory and page mode as well. None on a Mac.

### Known rough edges / ideas
- **Thinking delay varies by topic:** concept and code prompts start in ~1.7–2.7 s, but story
  or sensitive prompts (shooting case, hunter story) still made Haiku think ~650–1,400
  tokens first (first line 5–9 s) despite the "don't deliberate" line. Ideas: a stronger
  instruction placed in the user message, a short prefill-style first line we emit
  ourselves, or the Claude API with thinking disabled (once there's an API provider).
- Auto-layout (§3.8c) stops overlaps when things are placed, but arrows can still cross
  things when no bend avoids them, and moving things aren't checked.
- **Haiku vs Opus:** Haiku ignores `clear`/`zoom` and sometimes refers to things it never
  created or invents actors (one script used the username as an actor: I-1).
  The engine absorbs most of it, but Opus lessons are clearly better. Idea: default to
  Best when the user picks Deep.
- Deep lessons take ~2 minutes to play; pause/speed/stop exist now, skip-scene doesn't.
- Dragging uses the stage scale; with multiple monitors the home spot is only on the
  primary display's work area.
- Actors can walk on top of boxes (no avoidance); fine for now.
- There's no "stage" for actors to stand on other than their own y. That's
  intentionally a free 2.5D floor.
- Animation polish to do: smear frames on fast throws, more icons. (Anticipation, faces,
  sitting and 2,401 ready-made moves are done: §3.8g, §3.8h, §3.8u.)

---

## 6. Roadmap: continue from here

### Step 1: AI brain: DONE (Claude). Ask box: DONE. Remaining polish:
- ~~Auto-layout + overlap avoidance~~: done (§3.8c). Possible later: real arrow routing.
- ~~Kid-level scenes, Deep mode, Go deeper, Opus tier~~: done (§3.8d).
- ~~Drag to fly, home spot~~: done (§3.8e).
- ~~Lesson controls: pause, replay~~: done (desktop-controls redesign). Still open: skip to
  next scene.
- ~~Data verbs: bars, rows + weighted links, grid/vector~~: done (§3.8h). Still open:
  engine-enforced zoom in Deep mode, or default to Best (Opus) when Deep is picked.
- "Go deeper on *this part*": click a thing in the finished picture to zoom into it.
- More verbs/poses as `missing.jsonl` shows demand; a pose editor for nicer moves.
- ~~Remember the last few lessons, with a replay button~~: done (My lessons, §3.8v).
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
Built as page mode (§3.8o), then **removed 2026-12-01** (owner: the desktop stickman can do it
with a screenshot; Circle it, §3.8aa). YouTube transcripts: circle the transcript panel.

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
SHOT_SETTINGS=1 npm run shot           # opens the settings panel (frame captures)
SHOT_IDLE=1 [SHOT_HOUR=8] npm run shot # every idle act, nap, fake cursor wakes it (§3.8s)
SHOT_GROWTH=<growth.json> SHOT_ASK=… npm run shot   # a lesson with that growth file (§3.8t)
node brain/growth.test.mjs             # growth unit tests (also memory.test.mjs,
                                       # reader/quote.test.mjs)
node tools/test-moves.mjs              # every move's bones vs Mascotte's formula (§3.8u)
env -u ELECTRON_RUN_AS_NODE npx electron tools/test-desktop-design.js   # ask box, settings,
                                       # pause/replay/stop, feedback (fake IPC, no Claude)
SHOT_MOVES="backflip;wave" npm run shot   # play moves; also SHOT_FUN, SHOT_IDLE_MODE,
                                       # SHOT_GAMES, SHOT_WINDOWS (§3.8w)
SHOT_DRAG=throw npm run shot           # two throws (§3.8v)
SHOT_LESSONS=1|play npm run shot       # My lessons panel, optionally press the first ▶
SHOT_DEMO=dns SHOT_BOARD_MOVE=1 npm run shot   # drag, resize and reset the whiteboard (§3.8ae)
SHOT_READER=<pdf> SHOT_READER_SCRIPT=reader/demo-lines.txt npm run shot   # PDF reader (§3.8p)
# If Electron/Chromium won't start ("No usable sandbox", Ubuntu AppArmor userns rule; seen when
# run from an agent's shell), add --no-sandbox for TEST runs only:
#   ELECTRON_OZONE_PLATFORM_HINT=x11 node_modules/.bin/electron . --ozone-platform=x11 --shot --no-sandbox
SHOT_SCREEN="what does this mean?" SHOT_CIRCLE="x,y,w,h" npm run shot   # Circle it on the real
                                       # screen (overlay px), real Sonnet call; saves screen.png +
                                       # screen.json in SHOT_DIR to composite the frames on (§3.8aa)
SHOT_SCRIPT=<file> SHOT_CIRCLE="x,y,w,h" npm run shot   # replay a circle lesson, no Claude call
                                       # (screenshot px = overlay px)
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
- **2026-12-02 (evening):** Model slider (Low/Medium/High = Haiku/Sonnet/Opus for everything), the
  whiteboard only when the ask box toggle is on (drawings still come on the bare screen), movable/resizable
  board, own pictures by the slider (Medium one, High one per scene) (§3.8ae). Prompt v30.
- **2026-12-02:** Kokoro voice (§3.8ad): built on `kokoro-voice`, tried by the owner, merged into `main`.
  Voice picker (28 English voices with samples) merged the same day.
- **2026-12-01 (evening):** Threads, code cards, click lifts the dim, tap pauses for a follow-up,
  overlap check + scenario tests (§3.8ac). Prompt v26.
- **2026-12-01 (later):** Quick answers (§3.8ab): no board by default, note cards, Answer switch
  (Auto · Quick · Whiteboard), prompt v24. Uncommitted on `screenshot-page-mode`.
- **2026-12-01:** Browser extension and page mode removed; Circle it on the desktop (§3.8aa):
  portal screenshot, crop, dimmed screen with marks, board only when needed, Claude's SVG pictures
  on the board. Prompts v23 / s1. Uncommitted on `screenshot-page-mode`.
- **2026-11-30 (session 10, end):** `throw-and-lessons` merged into `main` and pushed.
- **2026-11-30 (session 10, end):** AGENTS.md §0 rewritten as a current snapshot (what exists,
  git state, what waits on the owner, next steps); code map, status, roadmap and dev commands
  brought up to date with sessions 9–10.
- **2026-11-30 (session 10, later):** "Just for fun" (§3.8w): all 2,401 moves with props, 32 two-player
  moves, friends, true ragdoll, mouse play, tricks, scenery, sounds, music (Linux), window climbing (macOS, untested).
  Then, owner: no ragdoll (rigid throw with a spring wobble on bounces, sits up before standing),
  a Size setting. Before that, owner: one friend only, games between the two (football, badminton, swords, energy, boxing,
  catch: `renderer/games.js`), mouse fight fixed for slow hovering; sounds, music, scenery, tricks removed.
- **2026-11-30 (session 10, later):** Grab and throw with tumbling, bounces and the library's
  landing/get-up moves; "My lessons" panel to replay saved lessons for free (§3.8v).
- **2026-11-30 (session 10):** Growth cost fix merged (moves once per 3 lessons, clear-match offers).
  Reviewed Mascotte Stickman and Polytes; added Mascotte's 2,349 moves (MIT) to idle life and lessons
  (§3.8u), checked bone by bone against their formula. Tried the product with two live Haiku lessons:
  fixed the floating finished-lesson bar, test runs saving settings, wheel on the speed dropdown.
- **2026-11-29 (session 9):** Page mode setup steps for snap Brave given. Esc stops a lesson.
  Idle life (§3.8s) and growth (§3.8t). Growth went through four designs in live tests (in-lesson
  move "may" → never used; "every lesson" → Haiku planned 11–18 s and copied the example; after
  the last line → same; separate small call after a watched lesson → kept). Branch `idle-and-growth`.
- **2026-11-29:** Merged `main` (sessions 6–8: pictures, settings, pre-warm, page mode) into
  `pdf-reader-prototype` (reader, reader chat, user memory), then the branch into `main` (PR #6).
  Both sides had a "v18" prompt and §3.8m–o; the branch's sections are now §3.8p–r and the
  prompts v19 / r4 / c4 (main's rules, the branch's level-based audience wording). Pre-warm now
  starts Claude with the reader/chat prompt for reader requests; reader brains clean their temp dirs.
- **2026-11-29 (session 8):** "read RESUME.md and continue". Reviewed session 7's
  uncommitted code (left by an agent that stopped part-way): fixed crowd spawn turning "team
  lead" into 5 people and ignoring `to=`, failed runs counted as lessons. Ran the checks it
  never finished (4 demos, cached robot lesson replay, settings panel, crowd test: no
  errors). Merged page mode (§3.8o) from its worktree; fixed its Claude work dir (privacy),
  plucked cards landing on the page text, bubbles riding onto the text. RESUME.md is now
  out of date (everything in it is done or recorded here); delete it.
- **2026-11-29 (session 6, page mode):** Owner: the stickman should work on the web page
  itself (point at words, take a word out, scroll), not on a whiteboard. Product rule 3
  changed. Built the Chrome extension + page engine (§3.8o), the app's WebSocket bridge and
  page prompt, and a headless Chromium harness; 3 real Haiku calls ($0.0033 total).
  Built in a separate worktree; merged in session 8.
- **2026-11-29 (session 7):** Owner: "test the product, make it better looking, good UI and
  settings, low latency and cost; the colourful objects didn't look good, you can remove
  them". Pictures off by default (beta toggle), Settings panel, pre-warmed Claude (stream-json
  input), private temp dir for the CLI, prompt v18, icon labels wrap and count in layout,
  walk on an icon moves it, nature-word line icons (§3.8n). Same branch, uncommitted.
- **2026-11-29 (session 6):** Owner asked whether new features cost latency/tokens (answer:
  pictures, controls 0; building blocks ~50–100 cached prompt tokens; escape hatch only when
  used) and which free picture sets allow a paid product. Built colour pictures (§3.8m) from
  Fluent Emoji (MIT). On `session-6-cartoon-pictures`.
- **2026-11-28 (session 5):** Recipes (§3.8l): data file + expander + prompt v17; 5 recipes;
  verified by replay and two real Haiku lessons that used them. On `session-5-recipes`.
- **2026-11-28:** Merged session 2 + the Mac collaborator's PR #1 into `main`. Ask box
  follows the stickman and vanishes into it when unused. Camera built, then made
  Claude-only (`closeup`/`wide`) on owner feedback. `table`/`lookup`, richer DNS demo,
  prompt v10→v11, slower pacing. Drag-to-fly reverted to running (owner preferred it).
  Then "alive" (§3.8g): face and moods, blinking, squash & stretch, dust, sparkles,
  speed trails; prompt v12 (mood). Merged into `main`.
- **2026-11-28 (session 4):** Motion polish (§3.8h): easing, arcs, follow-through,
  secondary motion, pointing wind-up, 8 gestures; eyes follow the mouse; data pictures
  (row/links/bars/grid/vector) after the transformer test; show-every-sentence (v15,
  §3.8i); groups/attack/act after the Civil War test (v16, §3.8j); experiment engine vs
  raw JS → keep the engine, grow via data + escape hatch (§3.8k). Pushed on the branch.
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
