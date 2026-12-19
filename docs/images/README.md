# README screenshot provenance

## README video (2026-12-19)

The README plays the 2-minute walkthrough (720p, 8.5 MB) from a GitHub upload (`user-attachments`), added on GitHub by the owner. No copy of the video or its poster is kept in the repository; the 1080p master stays local in `shots/sticky-2min/`.

## README screenshots (2026-12-16)

Since 2026-12-19 the README shows only `readme-hero.png`, `readme-circle.gif`, `readme-3d.gif` and `readme-guide.png`. The other files below are kept but not shown.


`readme-*.png`, `readme-circle.gif` and `readme-3d.gif` were captured on 2026-12-16 on Linux (X11, offscreen Electron with `--ignore-gpu-blocklist`) by the project walkthrough capture script (`shots/project-walkthrough/capture.cjs`, local and not in Git), run with `STICKY_SOURCE` set to this repository at commit `31dfdf9`. The script loads the real renderer with fake IPC, canned answer lines, canned quiz questions, the `tools/lessons/jet-3d.txt` lesson and a sample DNS page. No AI call and no private desktop content. The GIFs are every second captured frame, scaled to 720 px wide; `readme-3d.gif` is cropped to the board and card.

- `readme-hero.png`: answer card, pinned note and the stickman beside a sample page.
- `readme-selection.png`, `readme-starters.png`, `readme-answer.png`, `readme-quiz.png`, `readme-dark.png`, `readme-setup.png`, `readme-guide.png`: the named screens.
- `readme-circle.gif`: Circle marking up the sample page. `readme-3d.gif`: the 3D jet lesson.

The pinned note from the first scene stays in later scenes because the script keeps one profile. The "Show me" drawing patch captured blank offscreen, so no kit drawing is shown.

## Older images (2026-12-02)


Captured on 2026-12-02 on macOS using [capture-docs.js](../../tools/capture-docs.js). These are actual Electron renderer captures with fake IPC, canned scripts, and sample DNS reading content. No Claude call or private desktop capture is involved.

- `ask.png`: current ask-box UI with sample selected text and a typed question.
- `whiteboard.png`: illustrative DNS scene and playback controls.
- `circle.png`: screen annotations and narration over sample reading material.

Source baseline: commit `37bb0fa`, plus existing uncommitted ask-box changes in `renderer/app.js`, `renderer/index.html`, and `renderer/desktop.css`. Those implementation edits belong to separate work and are not part of the documentation commit. The images do not establish user approval of that redesign. Refresh them if the final UI differs.

The capture helper crops the ask/board view for readability and leaves the Circle example in context. Appearance is rendered by application code; no generated mockup is substituted. These images do not validate OS screenshot permissions or live AI quality.
