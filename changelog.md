# Task changelog

Every task producing a lasting result belongs here: code, docs, or useful investigation findings. Skip routine Q&A/status checks. Major decisions get a summary here and full reasoning in [history.md](history.md). New entries use timestamps with timezone; historical imports retain only known dates.

## 2026-12-05T01:10:00+05:30 — Landing page for sticky.chinmaysingh.me with a heart preview video (incomplete: awaiting user verification)

- Added: [site/](site/README.md), a light-theme, mobile-first landing page (Vite, React, Tailwind v4, shadcn/ui, Motion), ending with both cofounders linked to their GitHub profiles. A "light on tokens" section itemises one lesson (cached instructions, trimmed input, short script output, zero for local animation/voice/replays), with medians from the owner's `usage.jsonl` (Dec 2026: Haiku ≈ 812 output tokens, ≈ $0.001; Sonnet ≈ $0.04). Design spec, mockup and storyboard by Codex in `site/design/`; copy follows the README (in development, no packaged release, Claude Code/Codex CLI, Circle sends only the crop, local voice).
- Added: [tools/capture-heart-video.js](tools/capture-heart-video.js) and [tools/encode-heart-video.sh](tools/encode-heart-video.sh). The real renderer plays a canned Circle lesson over a heart diagram (Wikimedia, ZooFari, CC BY-SA 3.0) opened from a generic search results page: a cursor circles it, Sticky pulses the chambers and runs flows through the vessels while the Kokoro voice speaks; frames and voice are recorded with real timing (60 s, 720p/1080p mp4, webm, captions).
- Changed after a real browser pass (390 px and 1440 px, live deploy): page reordered as promise and demo → how it works → features grid (new) → screenshots → pace → cost → privacy → team; the Claude Code/Codex CLI detail moved from the hero, privacy and cost sections into one FAQ answer. Fixed: hero arrow pointed away from the video; duplicate sound buttons; tab strip cut off on phones; 16 px menu close button; menu links fighting the menu's focus return; long feature cards on phones.
- Added: how-it-works steps now show real frames and short loops cut from the preview video (`site/public/steps/`, reusable `LoopClip` that plays only while visible and shows a still with reduced motion), each with tags for the other cases it covers; a "Who it's for" section (students, developers, professionals, researchers, parents and teachers, curious minds) with an example question each.
- Changed: each of the 8 feature cards now shows a real capture instead of a paragraph: the circle and voice cards loop short clips from the preview video (voice with a "Hear him" toggle), the others are stills of the real renderer with canned content (selected text in the ask box, an attached file, a code card, the follow-up box over a paused lesson, a Hindi lesson) and a PDF-reader frame; text is cut to a title and a few words, and stills open larger in a dialog. Made by [tools/capture-feature-shots.js](tools/capture-feature-shots.js) and [tools/encode-feature-shots.sh](tools/encode-feature-shots.sh).
- Removed (owner, 2026-12-05): the FAQ section and its nav link, kept in code for later. With it, the page no longer says which AI CLI Sticky needs or that there is no packaged release (the hero still says "In development").
- Removed (owner, 2026-12-05): every early-access button (header, hero, footer link, closing section) until there is a sign-up service; the hero's main button is now "See what he can do". The custom domain sticky.chinmaysingh.me is connected (owner) and serves this build. Vaibhav Raghav's name confirmed by the owner.
- Added: favicon set from the site's stickman mark (yellow disc): `favicon.svg`, `favicon.ico`, 32 px PNG, Apple touch icon, 192/512 px icons and `site.webmanifest`; it replaces the purple "S" placeholder.
- Verification (macOS, 2026-12-05): `npm run build` passes; page checked in a 390 px Electron window (no horizontal overflow apart from the scrollable tab strip) and in 1280 px headless Chrome; video frames and audio levels checked. Not verified: owner review, real phones, Safari autoplay.

## 2026-12-05T00:22:00+05:30 — Pre-merge check of the lesson-quality branch before its first push to main

- Result: all automated checks pass; the `lesson-quality` work (I-72 steps 1–5, I-74–I-79, teacher-style voice lines) was committed and merged to `main` at the owner's request ("before this first push onto the main check everything"). Items still marked awaiting user verification keep that status; the push is not a per-item sign-off.
- Verification (Linux, 2026-12-05): `node --test` codex (3), snap (8), lessoncheck (7); memory (25), growth (15), threads (17), reader quote, memory prompt and wiring, `tools/test-moves.mjs`: all pass. `node --check` on every changed script. Electron desktop harness (`tools/test-desktop-design.js`): PASS. Nine isolated `npm run shot` replays with canned scripts and no AI calls (default demo, AlexNet scan and bubble sort with the Whiteboard on, bubble sort with it off, the heart Circle fixture, settings, lessons panel, moves, drag): no renderer errors; frames checked by eye; with the Whiteboard off, board lines logged `whiteboard off: skipped` and the stickman only talked. No live AI call or voice playback was rerun for this check.
- Not included: `renderer/engine/molecule.js` (a 3D molecule card, unfinished and not wired; the owner is deciding between a 2D canvas and three.js).

## 2026-12-04T23:44:06+05:30 — The stickman talks like a teacher when the voice is on (incomplete: awaiting user verification)

- Added: with the voice on, Claude writes a spoken line per bubble (`say … speak="…"`, desktop prompt `v37`, `VOICE: on` in the message): 10 to 25 words of natural speech that lead the eyes ("watch this"), build up with "..." before the key idea, ask and wait, and react; the bubble keeps its short text. Kokoro delivery follows the mood (speed 0.9 to 1.06, a beat before "aha", pauses at "..." and after questions). `lessoncheck` reports `spoken` (share of the stickman's says with a spoken line); the bench has `--voice`.
- Dropped (owner, 2026-12-04): a Chatterbox trial for emotional speech. Its English model is about 3.2 GB (plus ~1.5 GB of PyTorch), against Kokoro's 326 MB; the owner stopped the download before any audio was made, and the test script, environment and downloaded files were deleted. Real emotion would need a much smaller local model or an optional cloud voice.
- Verification (Linux, 2026-12-04): live Haiku bench with `--voice` (heart, compound-interest; $0.003, 1,603 output tokens for both): every bubble got a spoken line, numbers spelled out, "Here's the trick..." build-ups and "See how…?" questions. Before/after audio of the compound-interest lesson rendered with the app's Kokoro model and timing rules (`shots/voice-demo/`). Lesson checker (7) passed. Not verified: the owner's listening judgement; in-app playback with the new lines; Medium/High models.

## 2026-12-04T23:31:10+05:30 — Circle marks and flows snap onto the real words, parts and vessels (incomplete: awaiting user verification)

- Added (I-79): [brain/snap.js](brain/snap.js). As each Circle line streams in, `mark` boxes are reframed to the objects they mostly cover (whole letters, a chamber with its outline), short text boxes grow along their line to finish a cut-off word, and `flow`/open `draw` paths slide onto the middle of the stroke they follow (steps confirmed by their neighbours). Runs on the user's computer on the crop's raw pixels (`prepareShot` returns `pixels`; only the JPEG goes to the provider); no AI call. Snapped lines are what play and what is cached.
- Verification (Linux, 2026-12-04): `node --test brain/snap.test.mjs` 8 passing (cut/loose/nested boxes, a busy area left alone, a curved vessel, soft-edged letters, line rewriting, speed: worst-case large box ~75 ms). Heart fixture, the earlier live Sonnet script pushed 8–14 px off on purpose: all 4 chamber boxes and the 4 vessel flows returned to the chamber edges and vessel centres (within ~2 px); flows through solid chamber fills and the over-large pulse box were left as written. Anti-aliased page text (12 cases: cut short, too wide, shifted): all 12 snapped to the word. Inside Electron, the crop's pixels matched the PNG and snapping the 25-line script took 62 ms. Before/after replay compared visually. Not verified: real websites and photos, macOS/Windows bitmap order (only colour distances are used, so channel order does not matter).

## 2026-12-04T23:01:50+05:30 — Whiteboard off opens nothing; Circle animates the page with flows and pulses (incomplete: awaiting user verification)

- Changed (I-78, [D-016](history.md)): with the Whiteboard switch off, board things (icons, titles, rows, tokens…) are skipped instead of opening the bare drawing area, `board` does nothing, and no generated pictures are requested. Desktop prompt `v36`: a whiteboard-off how-question is a short story with moods and a step note card. The tap menu (I-74) is limited to whiteboard lessons.
- Added: `flow` (arrowheads gliding along a path through the real vessel, wire or line, with a bright band in the dim) and `mark style=pulse` (throbbing rings), and `color=` on marks and flows. The Circle prompt teaches them with a heart example; labels are capped at 6. Flow labels sit by the path's middle; mark labels now avoid the stickman's speech bubble area.
- Verification (Linux, 2026-12-04): canned heart script on a generated heart-diagram fixture with the Whiteboard off (no AI call): no board appeared, the test `title` and `icon` lines were skipped with warnings, the four flows animated inside the vessels with labels, the heart pulsed, the dim kept bright bands along the flows. One live Circle ("how does the heart work?", Sonnet, isolated `XDG_CONFIG_HOME`, $0.054): no board and no picture; it used a pulsing heart, six coloured flows through the vessels and chambers, four numbered chamber marks, a voiced doubt and moods curious, confused, aha, surprised, happy; 9 labels crowded the margin (cap added afterwards, not re-run). Lesson checker (6), memory (25), motion and desktop renderer harness passed. Not verified: real websites with real photos/drawings (flow accuracy on thin vessels), macOS/Windows.

## 2026-12-04T21:08:12+05:30 — Circle explains on the page; pictures no longer hide notes and arrows; the stickman shows feelings and plays a part (incomplete: awaiting user verification)

- Fixed (I-76): pictures were HTML above the canvas and hid notes, mark labels, arrows and speech bubbles. They now render in a layer under the canvas (`#pics-under`); the stage cuts a window in the dim and board paper where a picture is (`Stage.cutPicWindows`). Code cards stay above (they have buttons). The sentence highlighter no longer paints over pictures.
- Fixed (I-76): a cached lesson's picture parts could be lost or applied to the previous lesson's picture of the same id when they arrived while that lesson was ending (`ScreenRunner.newPictureStream`).
- Changed (D-015): Circle explains on the page unless the Whiteboard switch is on. `picture`/`show` no longer open a board: the picture is a smaller card placed beside the stickman, clear of the circle and marks. Circle prompt: walk through the circled thing with numbered marks, arrows between marks and drawn paths/outlines; never a picture for a circled diagram, chart or photo. Circle prompt hash changed (`s1-c7a6bb32`).
- Improved (I-77): Circle mark labels go in the margin on the mark's own side and avoid the stickman.
- Added (I-72 step 5): desktop prompt `v35`: clear by default (plain words, a new term with its meaning, one idea per bubble) and "me is a character": moods as feelings change (at least 3), play a part in the story, say the user's likely doubt aloud. `lessoncheck` reports `moods` and `meActs` (not scored); the bench shows both.
- Verification (Linux, 2026-12-04, Electron 45.5.0): a scratch renderer harness streamed fake lessons with pictures (no AI call): quick mode showed note card, picture and bubble together; board mode showed the picture through the paper; the owner's cached n8n Circle lesson kept the stickman by the marks with the picture as a side card. Live Haiku bench (dns, heart, compound-interest, french-revolution, vaccine; $0.004): mean score 91, mean moods 1.8 (past cached lessons: about 0.1), stickman acting in 2 of 5 (carried the $100 to the bank; carried the vaccine piece to the body); dns had no moods; Haiku did not use the doubt rule; two lessons rebuilt an object. Live Circle on a generated test flowchart with "how does this work?" (Sonnet, isolated `XDG_CONFIG_HOME`): first run walked the diagram on the page with numbered marks, arrows, a traced reply path and a voiced doubt, but drew a duplicate picture ($0.052 + $0.034); after the picture rule, the second run drew none ($0.052) and labels sat beside their marks. Lesson checker (6), memory (25), motion and desktop renderer harness passed. Not verified: Circle on a real website with a real mouse circle; macOS/Windows.

## 2026-12-04T20:29:58+05:30 — Tap a board thing to see it again or have it explained; Circle it no longer asks to share the screen (incomplete: awaiting user verification)

- Added (I-74): during a lesson, a tap on a board thing pauses it and opens a menu ([partmenu.js](renderer/partmenu.js)). "Show me again, slowly" replays that thing's scene at 60% speed with a close-up, first rebuilding things it uses from earlier scenes (no AI call). "Explain this part" sends only that thing's script lines (clipped in `main.js`) to a separate brain, so the lesson's stream continues; the answer streams in as a detour. Both put the board aside, play on a clean board, restore it, and resume ([screen.js](renderer/screen.js) `requestPart`/`detourBoard`; step history and `thingAt`/`partSteps` in [runner.js](renderer/engine/runner.js)). Test hook: `SHOT_PART="again:<id>@<ms>"` or `explain:…`.
- Fixed (I-75): Circle it on GNOME ran the screenshot portal with PATH's `python3`; with the repo's `myenv` active that Python lacks `gi`, so the portal failed and Electron's screen cast asked to "Share screen" each time. It now runs `/usr/bin/python3`.
- Verification (Linux, 2026-12-04, Electron 45.5.0): replayed the canned AlexNet lesson with `SHOT_PART=again:fmap@30000`: the scan replayed slowly with the photo and filter rebuilt, the board came back, and the lesson finished. The first run exposed a bug (history cleared before the replay read it), fixed. `SHOT_PART=explain:fmap@30000` on Haiku: one call, $0.0004, first line 1.53 s, an 8-line scene re-running the scan with captions, then the board restored. The answer called the edges "bright-to-dark" where this filter marks dark-to-bright (model accuracy). A direct portal call with the system Python returned success without a dialog. Lesson checker, memory, motion and desktop renderer harness tests passed. Not verified: a real mouse tap (the test hook calls the same function), macOS/Windows click-through, Circle it in the app after the portal fix.

## 2026-12-04T19:27:42+05:30 — Lesson quality checker, 30-question bench, `scan`/`reduce` grid operations, one-world lesson rules, and compare/swap step tracing (incomplete: awaiting user verification)

- Context: a tester found an AlexNet lesson was "small text and normal images" (I-72). Cached AlexNet lessons had 8–13 bubbles, 5–12 static picture reveals, and at most one `send`; the mechanism was never shown.
- Added: [lessoncheck.js](brain/lessoncheck.js) scores a whiteboard script with no AI call (talk vs change lines per scene, still scenes, rebuilt objects such as `photo2`, picture-heavy lessons). Every real board lesson now logs a `check` summary in `usage.jsonl`. [lesson-bench.js](tools/lesson-bench.js) scores a cache folder or a script, or runs the 30 varied questions in [lesson-bench.json](tools/lesson-bench.json) through the real brain in a throwaway data folder.
- Added: `scan` (a window slides over a grid; with a filter it multiplies and adds, and each result flies into a new grid that fills cell by cell; the first two stops are slow, with the sum written out) and `reduce` (pooling: each block becomes one cell, the winner ringed). Grids, bar charts and tables now return by id after a title clears the board, like icons. Desktop prompt `v32` lists both actions and asks for them when the idea is a computation on numbers (about +180 prompt tokens). Circle inherits both (its version hash changes automatically); the reader (`r5`) and reader-chat (`c5`) prompts share the action list, so they gain the two actions but not the rule. Canned lesson: [alexnet-scan.txt](tools/lessons/alexnet-scan.txt).
- Live bench (Claude Low/Haiku, 5 questions, $0.004 total, median first line 1.55 s, mean score 80): Haiku used `scan`/`reduce` in both calculation questions (AlexNet, image blur) and in none of the others. Fixed from that run: Haiku copied the word `grid` from the syntax line (`v31`), so the blur scan was skipped; the syntax now names every key (`v32`), and the engine scans the `with=` grid as a blur when no source grid exists. Haiku also wrote each scan twice (alone, then as a caption's `+` line); a repeated identical scan now only pulses the existing result. Replaying the live blur script showed the new grid's wide label over the source grid and the sum line over its bottom row: grid bounds now include label width, and the sum line sits under both grids ("avg of these 9 = 0.54" for windows over 4 cells).
- Step 3 (desktop prompt `v33`, about +120 tokens): one world per lesson (an id keeps its thing all lesson and comes back when used; never copies like `photo2`), at most 3 say/think per scene, no set-up-only scenes, grids bigger than the filter, and "proper/technical" requests get the real mechanism and terms. The DNS example no longer recreates the laptop each scene; replaying it in the renderer showed the laptop revived in scenes 2 and 3.
- Same 10 questions on Claude Low/Haiku, before (`v32`) → after (`v33`): mean score 83 → 87; lessons with rebuilt objects 6 → 0; bubbles per lesson 7.1 → 6.3; output tokens 6,738 → 5,905; cost $0.005 → $0.006; median first line 1.60 → 1.45 s. Still scenes did not improve (8 of 38 → 9 of 42 scenes). Bubble sort scored 54: Haiku wrote an unsupported `swap` action and wrong card ids, so nothing moved (needs the planned step tracer). One run per prompt; scores vary between runs.
- Step 4 start (desktop prompt `v34`): `compare` and `swap` on row cards (slot names stay with positions), `set` on a row id updates every card, a revived row card brings its whole row back, and bare `id2`-style names map to the last row's cards. Canned [bubble-sort.txt](tools/lessons/bubble-sort.txt) replayed correctly (5,1,4,2 → 1,2,4,5). Live Haiku on 3 algorithm questions ($0.003): bubble sort now uses compare/swap (score 54 → 66; it skips some comparisons) and its `set` on the row, unsupported in that run, was added and replayed; binary search (64) and recursion (64) used neither and need pointer and call-stack actions.
- Baseline (free, user's cache, 63 board lessons): mean score 76; 19 lessons rebuild objects across scenes. The four AlexNet lessons scored 58–92.
- Verification (Linux, 2026-12-04, Electron 45.5.0, Node 24.22.2): `node --test brain/lessoncheck.test.mjs` (5 passed), `node brain/memory.test.mjs` (25 passed). Replayed the canned AlexNet lesson through the real renderer three times with `SHOT_SCRIPT` and inspected frames: the window, filter multipliers, flying results, sum line, pool ring and revived grids render; computed values match a hand calculation. Not verified: a live lesson using `scan`/`reduce`, a live bench run (costs usage), or user review.
- Branch: `lesson-quality` (made from the `codex-streaming` working tree, whose uncommitted changes it still carries); not committed.

## 2026-12-04T13:23:03+05:30 — Fix blank Quick lessons, expert jargon on simple questions, and late voice (incomplete: awaiting user verification)

- Changed: `draw` with icon arguments now draws the icon (I-68); a typed question picks its domain on one keyword, and "simple/plain/like I'm 5" in the question lowers the level for that request (I-69); speech is made and played phrase by phrase with silence trimmed (I-70).
- Verification (Linux, 2026-12-04, Electron 45.5.0, Node 24.22.2): replayed the user's two cached vaccine scripts through the real renderer full-screen in Quick mode (no AI calls): the first now shows its pathogen and vaccine icons at 2.5 s instead of nothing for 15 s. On a copy of the real profile, both vaccine questions select `domain=health level=learning` (was `general`/expert). Muted replay with the real Kokoro worker and voice `bm_fable`: first speech 858→482 ms and 1380→397 ms after the bubble on two cached replies. Memory (25, incl. 2 new), growth, threads, codex, quote, memory-prompt/wiring and moves tests passed; `tools/test-desktop-design.js` passed 8 consecutive runs after 2 timing failures under load (I-71). Not verified: a live lesson or the voice heard by the user.
- Branch: working tree of `codex-streaming` (files separate from the Codex work); not committed.

## 2026-12-04T12:14:11+05:30 — Audited Sticky for a 2027 pilot

- Result: recommended a one-platform pilot for adult programming learners centered on Circle, source-grounded explanations, and short practice checks. Compared the public Sticky repository with live tutoring, desktop companion, and code visualization products. Findings are tracked in [issues](issues.md) as I-62 through I-64.
- Verification (Linux, Xvfb, Node 24.22.2, Electron 45.5.0): audited the working tree on `codex-streaming` at `6200dc3`, including uncommitted streaming code. Node tests, memory prompt and wiring checks, motion checks, and the Electron desktop renderer harness passed. Normal app launch, onboarding Skip persistence, and both installed-provider status checks passed. A sample PDF replay showed the follow-up detour and return to the lesson. The DNS whiteboard moved, resized, and reset. Renderer diagnostics reported overlaps during the whiteboard and Circle runs.
- Two uncached Low-effort Codex App Server Circle runs used the synthetic coding fixture and separate test profiles. The first playable line arrived in 4.47 s and 5.44 s, and generation finished in 6.51 s and 7.62 s. The first answer accepted an unsupported premise about a running total. The second correctly explained `XC = 100 − 10 = 90` and rendered a mark. These are two samples, and the synthetic capture bypassed OS permissions and real input.
- Dependency install passed with `npm ci` on npm 11.19.1. The fresh Electron binary download did not complete during the check. Launch with the freshly installed dependencies and the existing Electron 45.5.0 binary passed. `npm audit` flagged four high-severity package entries. Live Claude generation, voice playback, real capture permissions, and Windows/macOS were outside this run. User verification and commit pending.

## 2026-12-02T17:08:56+05:30 — Measured a transformer lesson with built-in drawing

- Result: a Medium Codex whiteboard lesson for “How do transformers work in AI?” used built-in actions only. The test disabled generated pictures in memory without changing the app's picture policy.
- Verification (Linux, 2026-12-02, Codex CLI 0.169.0): one prewarmed App Server run with an empty Sticky cache produced 51 parsed lines in 18.73 s. The first speech line arrived at 7.22 s. Usage was 11,631 input tokens (9,984 provider-cached) and 948 output tokens. The earlier compact-SVG run on the same question logged 18,280 combined input and 3,595 combined output tokens over two requests, plus 56.51 s from submission to completion. Output was checked at the line parser. Desktop playback was outside this check.
- Finding: the usage summary counts picture requests as lessons. See I-61.
- Follow-up (Linux, 2026-12-02, Codex CLI 0.169.0): the same topic at Medium with an explicit original-sketch constraint produced 23 coordinate-based `draw` commands in 40 parsed lines without an illustrator request. It logged 11,722 input tokens (9,984 provider-cached) and 1,564 output tokens. The first stroke command arrived at 16.66 s, first speech at 18.12 s, and completion at 29.92 s. The existing renderer reveals strokes progressively. Hand tracing was not implemented or timed.

## 2026-12-02T17:04:16+05:30 — Faster Medium Codex diagrams

Status: implemented, awaiting user verification.

- Changed: Medium Codex uses a compact SVG prompt at the same effort and opens the lesson with built-in visual steps ahead of the first generated diagram reveal.
- Verification (Linux, 2026-12-02, Codex CLI 0.169.0): on one uncached transformer lesson per configuration, illustration time fell from 72.0 to 43.7 s and full request time fell from 77.0 to 56.5 s. First speech line delivery went from 6.3 to 14.3 s. Both runs emitted all four requested diagram parts. A compact-only trial completed in 50.7 s but put the first speech after a diagram reveal, which could stall playback until the first part arrived at 39.2 s. Kept the early lesson opening. Timing was measured at the Brain and line parser.
- Reference: I-60. Commit pending user verification.

## 2026-12-02T16:51:44+05:30 — Codex lesson streaming

Status: implemented, awaiting user verification.

- Changed: Codex prewarms App Server when the ask box opens and sends streaming answer text to the existing lesson player. Incompatible setups use the existing CLI transport.
- Verification (Linux, 2026-12-02, Codex CLI 0.169.0): live text and image input passed. Mock checks confirmed legacy fallback and active cancellation without resubmission. The Brain forwarded live lesson lines at 5.2 s and ended the request at 8.1 s. On one matched Low-tier text prompt, the first playable line arrived at 3.8 s with prewarmed App Server, 5.5 s with cold Codex exec, and 1.9 s with cold Claude Haiku. Node streaming and memory/growth/thread regression checks passed. Desktop playback and macOS still await verification.
- Decision: [D-014](history.md#d-014--stream-codex-lessons-through-app-server). Commit pending user verification.
- Follow-up benchmark (Linux, 2026-12-02, Codex CLI 0.169.0): three live Low-effort text questions used App Server with about 1.8 s of prewarm and separate empty Sticky caches. First parsed lesson line / request completion: DNS 2.40 / 3.37 s, rainbows 3.00 / 8.80 s, TCP handshake 2.76 / 6.74 s. First speech lines arrived in 2.40, 4.48, and 3.85 s respectively. Timed via the Brain and renderer line parser.

## 2026-12-02 — Model slider, whiteboard only on request, movable board; merged with the remote main (incomplete: awaiting user verification)

- Changed: ask box Whiteboard toggle and Low/Medium/High model slider (replaces Auto · Quick · Whiteboard) inside the redesigned composer card; the tier is used for everything (no forced Sonnet for circles); drawings come on the bare dimmed screen when the whiteboard is off (prompt v30); own pictures by tier; movable/resizable whiteboard (`renderer/boardhandles.js`, `board` setting). The slider shows effort names with Codex.
- Merge: branch `model-slider-board` (`76a74f9`) merged with remote `main` (settings tabs, ask-box redesign, docs rewrite, provider choice) on branch `merge-remote-main`. Conflicts resolved by keeping the remote layouts and putting the toggle and slider where the answer switch was; settings cards renamed Model / Answers.
- Verification (Ubuntu, 2026-12-02): before the merge, frame captures of board move/resize (`SHOT_DEMO=dns SHOT_BOARD_MOVE=1`), quick mode, live Haiku/Sonnet/Opus runs, unit tests and `tools/test-desktop-design.js`. After the merge: see the merge commit. Not tried by hand.

## 2026-12-02 — AI provider choice and one-click install (incomplete: awaiting user verification)

- Changed: Settings → AI tab lists Claude Code and Codex with installed / logged-in state, Install and Log in buttons, and a "Use this" choice; `provider` setting; Codex adapter; provider-aware error messages and cache keys.
- Verification (macOS, 2026-12-02): syntax checks pass; provider detection finds both installed CLIs; a live Claude request through the new router succeeded; the Codex request reached Codex and returned its error (spend cap), confirming spawn and error handling. Not verified: a successful Codex answer, the install and login buttons, the new tab on screen (I-58).
- Decision: [D-013](history.md#d-013--selectable-cli-provider-claude-code-or-codex-with-one-click-install). Branch `ai-providers`, not committed.

## 2026-12-02T15:38:34+05:30 — Documentation rewrite

Status: user accepted the result and requested merge to main at 2026-12-02T15:40:24+05:30.

- Changed: replaced the monolithic agent diary with a concise guide and task-specific documentation; rewrote README with real renderer images; extracted major decisions; corrected stale issue references and preserved unfinished work in the tracker.
- Rules: agent-first plain English, Diátaxis structure, evidence labels, selective history reading, timestamped task records, and documentation plus local commit after user verification. Push and merge remain explicit requests.
- Verification: source inspection against `37bb0fa` and the working tree on macOS, 2026-12-02; thread tests (17 passed), PDF quote checks passed. The isolated Electron capture completed successfully; all three PNGs were visually inspected. All 143 local file/heading links passed a repository check; `git diff --check` and `node --check tools/capture-docs.js` passed. No live Claude calls were made. npm config and Node module-format warnings are tracked as I-47 and I-57. Existing ask-box implementation edits remain unrelated and unstaged.
- Decisions: [documentation workflow](history.md#d-012--agent-first-documentation-and-user-verified-commits); [future app control](history.md#d-011--general-app-control-is-a-future-capability).
- Reference: branch `docs-update`; implementation commit `1c1a37b`. I-46 is fixed.

## 2026-12-02 — Settings and voice download status

Historical import; exact completion time and user verification not recorded in the old docs. Git confirms merge `37bb0fa`, implementation `902d3a5`.

- Changed: wider tabbed Settings, collapsed voice picker, download status, ask-box settings button.
- Verification: implementation/Git inspection during documentation rewrite; no new full interaction test claimed.

## 2026-12-02 — Local speech and voice picker

Historical import; exact time not recorded. Merged in `91d213d` and `89a339f`.

- Changed: local Kokoro speech, worker prefetch, English voice choices and samples.
- Verification: earlier Ubuntu capture/live-call notes; owner reported speech worked well. This does not verify every voice or platform.
- Decision: [D-010](history.md#d-010--local-opt-in-voice-with-a-voice-picker).

## 2026-12-01 — Circle, quick answers, threads, and code cards

Historical import; exact time not recorded. Merged 2026-12-02 in `2ef677c`.

- Changed: removed extension/page mode; crop-only Circle input; optional board; concise notes; follow-up threads; code cards; click lifts dim; tap pauses to ask.
- Verification: earlier Ubuntu fixture scenarios and cached replays; board overlap work and human/platform checks remain open.
- Decisions: [D-008](history.md#d-008--desktop-circle-replaces-the-browser-extension), [D-009](history.md#d-009--quick-answers-threads-and-follow-ups).

## 2026-11-30 — Companion moves, throwing, and visiting friend

Historical import; exact time not recorded. Merged in `d604f4c`.

- Changed: motion library and props, rigid throwing, resting spot, size control, My lessons, one visiting friend with eight games. Removed rejected mouse fights, ragdolls, sounds/music, scenery, tricks, and fun-menu behavior.
- Verification: historical motion-math checks and Ubuntu captures; macOS climbing remains unverified.
- Decision: [D-007](history.md#d-007--companion-motion-and-feature-removals).

## 2026-11-28–29 — Reader, learner memory, growth, recipes, and appearance

Historical import; exact times not recorded. Detailed implementation chronology remains in Git (`git show 37bb0fa:AGENTS.md`).

- Changed: PDF reader and detour chat, per-domain learner levels, visible memory updates, separate outcome-driven growth, batched reusable moves, data recipes, optional colour pictures, prewarming and Settings.
- Verification: old unit checks, live calls, and frame captures; human verification incomplete. See [evidence table](docs/how-to/testing.md#evidence-and-known-gaps).
- Decisions: [engine/data](history.md#d-003--keep-the-action-engine-grow-through-data), [line icons](history.md#d-004--line-icons-by-default-colour-pictures-optional), [reader](history.md#d-005--own-the-pdf-surface-and-resume-after-doubts), [knowledge/depth/growth](history.md#d-006--separate-knowledge-level-lesson-depth-and-growth).

## 2026-11-27 — Initial overlay and generation pipeline

Historical import; exact time not recorded.

- Changed: original procedural character, Electron overlay, demos, compact streaming scripts, Claude CLI adapter, caching, selection/file/URL inputs, and initial layout fixes.
- Verification: historical Ubuntu owner usage and captures; later behavior and verification supersede the initial snapshot.
- Decisions: [Electron/live character](history.md#d-001--electron-overlay-and-an-original-procedural-character), [runtime provider](history.md#d-002--claude-cli-only-at-runtime).
