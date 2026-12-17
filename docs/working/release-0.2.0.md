# Release 0.2.0 tracker

What goes into Sticky 0.2.0, how far each part is, and the checks before release. Owner: Aditya (scope agreed 2026-12-12). Not released until every row is verified or deliberately dropped.

## Scope

| # | Feature | Status | Platforms checked | Record |
| --- | --- | --- | --- | --- |
| 1 | Auto-update | built, awaiting owner check | W (local feed) | D-042, I-249 |
| 2 | Start Sticky when the computer starts | built, awaiting owner check (needs an installed build) | W: switch greyed out under `npm start` | [autostart.js](../../brain/autostart.js) |
| 3 | "What's new" after an update | built, awaiting owner check; three lines written 2026-12-17 (updates itself, starts with the computer, Quiz me and Pin it), seen in a shot run on Linux | W (shot run) | [whatsnew.js](../../brain/whatsnew.js), [data/whats-new.json](../../data/whats-new.json) |
| 4 | Copy as picture; copy the drawing, model or text on its own | built, awaiting owner check; drawing, model and photo not yet tried in the app | W (test: text, answer picture) | chat.js `copyAs`, main.js `copy-image` |
| 5 | Quiz me | built, awaiting owner check; not yet run with a live AI | W (test, canned questions) | [quiz.js](../../brain/quiz.js) |
| 6 | Pin it (a sticky note on the desktop) | built, awaiting owner check | W (test) | [pins.js](../../renderer/pins.js) |
| 7 | Recap on request ("what did I learn this week?") | built, awaiting owner check; not yet run with a live AI | W (unit tests) | threads.js `asksHistory`, `episodes` |
| 8 | Guide on Windows and macOS | moved to 0.2.1 (decided 2026-12-17: launch 0.2.0 today; guide stays Linux-only until Windows and macOS are tested by Aditya and Chinmay) | — | D-030 |

The learning profile was removed for this release (D-043, Vaibhav, 2026-12-13), so Quiz me shows a score and no longer changes a level.

Not in 0.2.0: code signing (no budget, 2026-12-12); other languages ([D-031](../../history.md#d-031--english-only)).

## Installer checklist for each system

Chinmay (macOS) and Vaibhav (Linux) run this on the 0.2.0 build from the release workflow's artifacts; Aditya on Windows. Record date, OS and result in the table below.

1. Install from the dmg / AppImage / deb / setup .exe; open Sticky from the system's app list.
2. The stickman appears; the tray or menu-bar icon shows and its menu works.
3. Settings opens; the AI tab shows Claude Code or Codex as ready (or the setup box if neither is).
4. Ask one question; the answer card fills in.
5. Circle part of the screen and ask about it.
6. Settings → AI and cost → Updates says what this system does (Windows and AppImage: checks and installs; macOS and deb: tells you).
7. Quit from the tray menu; open again; settings are kept.

| System | Who | Date | Result |
| --- | --- | --- | --- |
| Windows 11 | Aditya | | |
| macOS | Chinmay | | |
| Linux | Vaibhav | | |

## Handoff

2026-12-12, Aditya's session (Windows 11): rows 1 to 7 built on `aditya/auto-update`, uncommitted, awaiting Aditya's checks in `npm start` (start at login and What's new need an installed build to see for real). `npm test` 258 passed; `tools/test-card-extras.js` passes. Next: Aditya checks, then commit; then Guide on Windows and macOS (row 8) on its own branch: a Sticky window picker from Electron's `desktopCapturer` window list, one-window captures each step, Screen Recording permission on macOS; Chinmay checks the Mac.
