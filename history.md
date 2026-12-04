# Major decision history

This file records why major choices were made. Current behavior lives in [docs](docs/explanation/architecture.md); task results live in [changelog.md](changelog.md). Read relevant entries when changing an established choice, revisiting a rejected approach, or resolving an unclear constraint. Routine fixes do not require reading the whole file.

Historical entries below were extracted from the former AGENTS.md. Their dates are known; exact times were not recorded. Full original notes are recoverable with `git show 37bb0fa:AGENTS.md`. Historical measurements are observations from those runs, not current price or performance guarantees.

## D-016 — Whiteboard off means nothing opens; Circle animates the page itself

Date: 2026-12-04. Status: implemented, awaiting user verification (I-78). Supersedes the owner's 2026-12-02 "bare drawing area" choice (Whiteboard off still drew icons and diagrams in a dimmed area where the board would be) and the picture-card part of D-015.
Context: with the Whiteboard switch off, the owner still saw a small whiteboard-like area appear (board things such as icons opened the bare drawing area) and generated pictures ("drawing its own images"). The owner wants the stickman to teach on the website itself, for example animating blood moving through the arteries of a heart diagram, without opening anything or using images.
Decision: Whiteboard off = no board, no bare drawing area and no generated pictures. Board-only actions are skipped (warned), not drawn. Circle gets on-page animation: `flow` (arrowheads gliding along a path through the real vessel, wire or line, coloured by kind) and `mark style=pulse` (a beating part), plus `color=` on marks. Questions without a Circle answer with bubbles, moods, poses and a note card, because the app cannot see the page unless the user circles it (only the circled crop is ever sent).
Alternatives: keep the bare drawing area (the owner's complaint); a picture card beside the stickman (the owner does not want images when the board is off); capturing the active window for every question so the stickman can draw on it (rejected: AGENTS.md allows sending only the circled region).
Consequences: Whiteboard-off answers cost less (no picture calls, about $0.03 to $0.07 each). A how-question asked without Circle and with the board off gets no diagram; the user circles the thing or turns the board on. Flow accuracy depends on the model's pixel estimates; a point a few pixels outside a thin vessel shows. The tap menu (I-74) only works on whiteboard lessons.
References: [screen.js](renderer/screen.js) `ScreenFlow`, `do_flow`, `exec`; [prompt.js](brain/prompt.js) `SCREEN_RULES`, `ANSWER_RULES`; [index.js](brain/index.js) own pictures; I-78.

## D-015 — Circle explains on the page; the board only on request

Date: 2026-12-04. Status: implemented, awaiting user verification (I-76). Supersedes the "open a board only when drawing helps" part of D-008. Partly superseded by D-016 the same day: with the Whiteboard off there are no picture cards, and board-only actions are skipped instead of opening a board.

Context: the owner circled things on websites and got a whiteboard-like layout: a picture, `icon` or `arrow` opened a board (paper, or a paperless board layout in quick mode) and the stickman ran to its corner, away from the circled thing. The owner asked that a circled thing be explained in place, with highlights, labels, arrows, drawn shapes and images, without opening a window or whiteboard.
Decision: in Circle, the board opens only when the Whiteboard switch is on (`ANSWER: board`). Otherwise the model walks through the circled thing itself: numbered marks, arrows between marks, drawn paths and outlines (`draw … closed=1`), mood on its says. A generated picture is allowed as a smaller card beside the stickman, only when the circled part is plain text; never for a diagram, chart or photo. Only the circled crop is sent (unchanged).
Alternatives: keep letting the model open a board when it judged a drawing helpful (the owner's complaint); HeyClicky-style full-screen watching (rejected again: AGENTS.md forbids sending the full screen); drawing board-style icons straight onto the page (they still lay out as a board and cover the page).
Consequences: a how-question about plain text gets less animation in Circle than a whiteboard lesson; the Whiteboard switch is the way to get one. Board-only actions (`icon`, `token`, `row`, `bars`, `table`) still open a board if a model writes them. New on-page shapes (callouts, number badges, a magnifier) remain future work.
References: [prompt.js](brain/prompt.js) `SCREEN_RULES`, [screen.js](renderer/screen.js) `OFF_BOARD_OK`, I-76.

## D-012 — Agent-first documentation and user-verified commits

Date: 2026-12-02. Status: accepted; owner approved merging the implementation on 2026-12-02.

Context: a 2,229-line AGENTS.md mixed rules, current architecture, obsolete experiments, and contradictory status labels.
Decision: use a short mandatory agent guide, README with real screenshots, task-oriented current docs, timestamped changelog, decision history, and one issue tracker. Agents maintain docs for agents first and the owner second. Commit task changes after user confirmation; push and merge only when requested.
Alternatives: keep one growing file, or archive the whole diary as current repository documentation. Rejected because stale details would compete with current instructions.
Consequences: facts need one authoritative location; major decisions also receive changelog summaries linked here. Original diaries remain in Git. History is consulted selectively, not ignored or loaded on every task. This supersedes the old explicit-commit-request rule and PM exception unless the owner gives another task-specific workflow.
References: [AGENTS.md](AGENTS.md), [documentation procedure](docs/how-to/documentation.md).

## D-011 — General app control is a future capability

Date: 2026-12-02. Status: planned.

Context: the original product boundary prohibited driving other apps, apart from limited selection reading and screen annotation.
Decision: retain current explanatory behavior while allowing a future app-control feature. Define scope and permissions before implementing it.
Alternatives: preserve a permanent ban, or treat this decision as authorization to implement control immediately. Neither reflects the owner's request.
Consequences: documentation must distinguish current capability from future direction. Circle's crop-only sending rule remains in force.
References: [product design](docs/explanation/product-design.md#current-boundaries-and-future-direction).

## D-010 — Local opt-in voice with a voice picker

Date: 2026-12-02. Status: accepted.

Context: the owner wanted spoken bubbles and a choice of voices without extra AI tokens.
Decision: run Kokoro in a worker thread, prefetch bubble audio, and keep speech off by default. Provide English voice samples and helper voices.
Alternatives: other speech models were considered; the recorded selection favored CPU performance and quality. Those comparisons were not revalidated by the documentation rewrite.
Consequences: a large one-time model download and runtime packaging cost; English/Hinglish and speech-speed limits; bundled phonemizer licensing requires review before sale. The owner reported speech worked well on Ubuntu. This does not verify other platforms.
References: commits `f0e3d87`, `89a339f`; I-43–I-45 in [issues](issues.md); [architecture](docs/explanation/architecture.md#voice-and-generated-pictures).

## D-009 — Quick answers, threads, and follow-ups

Date: 2026-12-01. Status: accepted; merged 2026-12-02.

Context: a generic TTS question unnecessarily opened a lesson; a coding follow-up forgot the circled problem; clicking the dimmed screen stopped playback.
Decision: start desktop questions without a board, open one when useful, keep concise thread context, use dedicated code cards, pause on a stickman tap for follow-ups, and lift dimming on background clicks without stopping.
Alternatives: always use a board or treat every question independently. Rejected because they interrupt simple answers and continuing work.
Consequences: notes may contain a few short lines; code cards need dedicated layout. Reusing a crop for ten minutes preserves details but may increase follow-up cost (I-36).
References: commit `2ef677c`; [product design](docs/explanation/product-design.md).

## D-008 — Desktop Circle replaces the browser extension

Date: 2026-12-01. Status: accepted; supersedes the 2026-11-29 page-mode design.

Context: page mode required an extension; the owner preferred the desktop companion and explicitly rejected sending the whole screen.
Decision: remove the extension and page scrolling. Capture locally, send only the circled crop, annotate on the desktop, and open a board only when drawing helps. Screenshot requests use at least Smart because the recorded Haiku runs did not use image-marking verbs effectively.
Alternatives: whole-screen uploads, an extension, and a whole-page tour. The owner rejected these; the tour had also been slow and costly in recorded runs.
Consequences: OS screenshot permissions, crop coordinate mapping, and overlay placement become central. The current brain can generate streamed SVG diagrams separately; this is not arbitrary generated animation JavaScript.
References: commit `2ef677c`; [architecture](docs/explanation/architecture.md#input-and-privacy-boundaries).

## D-007 — Companion motion and feature removals

Date: 2026-11-28–30. Status: accepted; earlier drag-to-fly and corner-return choices superseded.

Context: the owner wanted a cute, active companion but disliked floating travel, automatic camera motion, ragdolls, and cursor fighting.
Decision: run to/from lessons, permit explicit close-ups only, play imported motion data with an original character, use rigid throwing with spring wobble, and keep a session-local resting spot. One optional friend visits and plays coordinated games; it is absent at startup.
Alternatives: flying home, automatic camera following, floppy ragdoll throws, mouse fights, sounds/music, scenery, special tricks, and a "Show me something fun" menu were built or explored and removed. A GNOME cursor-tracking extension was also removed at the owner's request.
Consequences: do not restore removed behavior unasked. Motion-library licenses must remain with distributed assets. Test friend games with Lively idle mode, since Still mode concealed a speech-triggered cancellation bug. Slow-drop behavior and macOS climbing remain unresolved checks.
References: merge `d604f4c`; [product design](docs/explanation/product-design.md#depth-knowledge-and-personality); I-22–I-23.

## D-006 — Separate knowledge level, lesson depth, and growth

Date: 2026-11-29. Status: accepted.

Context: a person can be expert in one field and new in another. Asking for longer explanations is different from needing simpler vocabulary.
Decision: store per-domain learner levels and structured facts, keep Brief/Detailed independent, expose memory changes with Undo, and track lesson outcomes separately. Learn reusable moves in a separate call after three watched desktop lessons, offering only strong matches.
Alternatives: one global age/level, raw conversation history as the learner model, or learning a move within every lesson request. Recorded in-lesson move experiments delayed the first answer; per-lesson calls added avoidable cost.
Consequences: bounded local stores and explicit update gates; separate threads later provide short-term conversation context. Reader growth remains unfinished. No extra call is needed solely to update learner facts.
References: [memory and growth architecture](docs/explanation/architecture.md#reader-memory-and-growth), [data reference](docs/reference/settings-and-data.md).

## D-005 — Own the PDF surface and resume after doubts

Date: 2026-11-28–29. Status: accepted; prototype-level verification.

Context: explanations need to point at PDF text, while questions should not derail the main lesson.
Decision: render PDFs inside the app, anchor marks by quotes, and treat reader questions as detours that snapshot and restore the main board at step boundaries.
Alternatives: drive an external PDF viewer or rely only on a prompt to remember where a lesson stopped.
Consequences: a separate window and chat brain; quote matching and snapshot restoration need tests. Scanned PDFs/OCR and broader document workflows remain planned.
References: [reader](reader/readerrunner.js), [testing](docs/how-to/testing.md#pdf-reader).

## D-004 — Line icons by default; colour pictures optional

Date: 2026-11-29. Status: accepted; supersedes colour pictures as the default.

Context: the owner found the colour picture treatment unsatisfactory.
Decision: use line icons by default, retaining Fluent Emoji as an optional beta setting. Lookup data stays local rather than inflating the prompt.
Alternatives: restore emoji by default or add topic-specific drawings to the engine. Neither is authorized by this decision.
Consequences: keep asset licenses and fallback behavior; improve general lookup and line-art polish when needed.
References: [iconlib.js](renderer/engine/iconlib.js), [picture license](renderer/assets/pictures/LICENSE).

## D-014 — Stream Codex lessons through App Server

Date: 2026-12-02. Status: implemented, awaiting user verification (I-59).

Context: the Codex adapter waited for a complete answer before Sticky could play the first action. Claude already played complete lines while generation was running.

Decision: use the installed Codex App Server with one ephemeral, read-only thread per lesson or picture request. Initialize the process while the ask box is open and feed answer deltas to the existing line buffer. Keep the installed login and isolate lesson requests from personal tool and hook settings.

Alternatives: the existing `codex exec --json` path is retained for installations where an isolated App Server thread cannot be established. A direct API integration would need separate provider setup.

Consequences: the first action can play before the rest of the answer finishes. The wait still depends on the model, reasoning effort, and how soon it produces a complete action. Fallback is limited to setup failures so Sticky does not resubmit a started turn.

References: [architecture](docs/explanation/architecture.md#request-and-playback-flow), I-59.

## D-013 — Selectable CLI provider (Claude Code or Codex), with one-click install

Date: 2026-12-02. Status: implemented, awaiting user verification (I-58). Supersedes the "Claude only" part of D-002.

Context: owner wants the app to run on either Claude Code or the ChatGPT Codex CLI, and to install a missing one from inside the app.
Decision: a small provider layer (`brain/ai.js`, `providers.js`, `codex.js`). Both use the user's own CLI login; no API keys stored. Install runs only after the user presses Install, shows its command first, and writes to the user's home (no sudo).
Consequences at the time: Codex used the non-streaming `exec` path in a read-only empty temp directory. D-014 added the streaming path. Privacy review (I-1) also applies to Codex. Direct API providers remain undecided.
Alternatives: API-key providers (more setup, key storage); bundling the CLIs (size, licensing).

## D-003 — Keep the action engine; grow through data

Date: 2026-11-28. Status: accepted; JavaScript drawing escape hatch planned.

Context: the owner questioned whether new topics would require endless engine additions.
Decision: use general actions, object libraries, and recipes; reserve a validated, time-limited sandboxed drawing function for rare gaps in a future design.
Alternatives: have the model generate all animation JavaScript. In one recorded comparison, engine output used 266/289 tokens and started in 1.4/2.2 seconds; raw JavaScript used 3,251/1,965 tokens and waited 13.8/18.5 seconds for complete output. One raw-JS result drew the scene incorrectly. These are historical samples, not benchmarks of current models.
Consequences: no per-topic engine code; data additions scale the vocabulary. The experiment's scratch `exp/` harness was not committed and must not be documented as an available tool.
References: [script reference](docs/reference/scripts.md), [recipe data](data/recipes.txt).

## D-002 — Claude CLI only at runtime

Date: 2026-11-27. Status: accepted; the "only" part superseded 2026-12-02 by D-013.

Context: the app needed a fast, compact, streamable generation path using the user's installed tools.
Decision: use Claude CLI only for runtime AI generation, with disabled tools and compact action lines. Development agents remain unrestricted.
Alternatives: a Codex runtime adapter was measured and deferred; historical tests had larger context and no partial action stream. A direct API provider remains a future product decision, not current implementation.
Consequences: installed CLI/login required; privacy context and commercial terms need review before selling. Old model cost measurements are not current prices.
References: [claude.js](brain/claude.js), I-1 and planned release work in [issues](issues.md).

## D-001 — Electron overlay and an original procedural character

Date: 2026-11-27. Status: accepted.

Context: the first target was Ubuntu GNOME/Wayland, with Node available and Tauri prerequisites absent.
Decision: build a live Electron overlay and plain canvas engine, with compact streamed action scripts, a docked stage, and an original thin-line character. Use XWayland on Linux.
Alternatives: generated video would not provide the desired live interaction; Tauri was deferred rather than ruled out.
Consequences: Electron packaging overhead, OS-specific click-through and permissions, and a browser-oriented engine. A future shell migration would require reassessing all native integrations, not merely renaming two files.
References: [architecture](docs/explanation/architecture.md).
