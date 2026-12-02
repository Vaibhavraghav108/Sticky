# README screenshot provenance

Captured on 2026-12-02 on macOS using [capture-docs.js](../../tools/capture-docs.js). These are actual Electron renderer captures with fake IPC, canned scripts, and sample DNS reading content. No Claude call or private desktop capture is involved.

- `ask.png`: current ask-box UI with sample selected text and a typed question.
- `whiteboard.png`: illustrative DNS scene and playback controls.
- `circle.png`: screen annotations and narration over sample reading material.

Source baseline: commit `37bb0fa`, plus existing uncommitted ask-box changes in `renderer/app.js`, `renderer/index.html`, and `renderer/desktop.css`. Those implementation edits belong to separate work and are not part of the documentation commit. The images do not establish user approval of that redesign. Refresh them if the final UI differs.

The capture helper crops the ask/board view for readability and leaves the Circle example in context. Appearance is rendered by application code; no generated mockup is substituted. These images do not validate OS screenshot permissions or live AI quality.
