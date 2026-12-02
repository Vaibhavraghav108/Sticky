# Task changelog

Every task producing a lasting result belongs here: code, docs, or useful investigation findings. Skip routine Q&A/status checks. Major decisions get a summary here and full reasoning in [history.md](history.md). New entries use timestamps with timezone; historical imports retain only known dates.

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
