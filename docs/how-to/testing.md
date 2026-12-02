# Test and debug Sticky

Run commands from the repository root after `npm install`. `package.json` currently provides `start` and `shot`, not an aggregate `npm test` script. Choose checks for the changed subsystem.

## Node checks

```bash
node brain/memory.test.mjs
node brain/growth.test.mjs
node brain/threads.test.mjs
node reader/quote.test.mjs
node tools/test-memory-prompt.js
node tools/test-memory-wiring.js
node tools/test-moves.mjs
```

Inspect a test's prerequisites before running it. Listing these commands is not a claim that every check was rerun for the documentation rewrite. `test-moves.mjs` compares motion math against the source convention.

## Renderer and desktop checks

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/test-desktop-design.js
node tools/test-ui-scenarios.js all
node tools/test-mac-selection.js all
```

The first uses the real renderer with fake IPC. The latter two drive macOS apps and real input: quit your normal Sticky instance first and keep the desktop available. Check fixture assertions when UI intentionally changes; do not equate a stale selector failure with a product regression.

On Ubuntu, an agent shell may report `No usable sandbox` because of user-namespace restrictions. Add `--no-sandbox` only to a test invocation when required; do not change production defaults.

## Replay without Claude

```bash
npm run shot
SHOT_DEMO=hunter npm run shot
SHOT_SCRIPT=/absolute/path/to/lesson.txt npm run shot
SHOT_SETTINGS=1 npm run shot
SHOT_MOVES='backflip;wave' npm run shot
SHOT_DRAG=throw npm run shot
SHOT_LESSONS=play npm run shot
```

Default captures go to ignored `shots/`. Override `SHOT_DIR`, `SHOT_TOTAL` (milliseconds), and `SHOT_EVERY` (milliseconds). For a user's bad lesson, find the relevant JSON in their `cache/`, extract its script lines into a text file, then use `SHOT_SCRIPT`. Plain replay does not regenerate streamed SVG pictures.

Keep the screen awake: GNOME idle blanking previously reduced rendering to about 1 fps and invalidated timing and overlap conclusions. Real mouse input can change or stop an overlay capture (I-21). Run these when nobody uses the desktop. `--shot` isolates some state, not every cache/log write; see [data reference](../reference/settings-and-data.md#test-isolation).

Useful modes: `SHOT_IDLE=1`, `SHOT_HOUR=8`, `SHOT_IDLE_MODE=lively`, `SHOT_SIZE=1.35`, `SHOT_SETTINGS=voice`, `SHOT_SETTINGS=fun`, `SHOT_DRAG=place`, `SHOT_DRAG=high`, `SHOT_TIER=fast|smart|best` (model slider), `SHOT_ANSWER=quick|board|auto`, `SHOT_DEMO=dns SHOT_BOARD_MOVE=1` (drag, resize and reset the whiteboard). Friend-game checks must use Lively mode to exercise interruption behavior; Still mode previously hid a real bug.

## Live AI checks

These use the installed Claude CLI and can consume tokens:

```bash
SHOT_ASK='How does a vaccine work?' npm run shot
SHOT_EXPLAIN='https://example.com' npm run shot
SHOT_SCREEN='What does this mean?' SHOT_CIRCLE='100,100,500,300' npm run shot
```

The last captures real desktop content within the chosen region. Use sample material, never private content. For scripted fixtures:

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/render-fixtures.js
node tools/test-scenarios.js quick-tts
```

[scenarios.json](../../tools/scenarios.json) defines quick answers, board lessons, Circle follow-ups/clicks, and multi-page thread scenarios. The harness writes reports and contact sheets under `shots/scenarios/`, refuses a blanked GNOME screen, and uses fixture screenshots. Scenarios can make live Claude calls. Overlap sampling is diagnostic, not proof that nothing overlapped.

## PDF reader

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/make-sample-pdf.js
SHOT_READER="$PWD/shots/sample.pdf" SHOT_READER_SCRIPT=reader/demo-lines.txt npm run shot
SHOT_READER="$PWD/shots/sample.pdf" SHOT_READER_SCRIPT=reader/demo-lines.txt SHOT_READER_CHAT=reader/demo-chat-lines.txt npm run shot
```

`SHOT_READER_EXPLAIN=1` and `SHOT_READER_ASK='question'` instead trigger real AI calls. Reader captures are `reader-NNN.png`. Scanned PDFs, multi-column quote accuracy, permissions, and human interaction require separate testing.

## README images

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/capture-docs.js
```

This captures the real renderer into `docs/images/ask.png`, `whiteboard.png`, and `circle.png`, using canned script events and sample reading content. It does not call Claude, capture the actual desktop, or write user data. It opens a visible Electron window. Images demonstrate presentation; they do not prove live AI output, OS capture permissions, or full interaction behavior. Inspect every PNG before publishing and refresh when the pictured UI changes materially.

## Evidence and known gaps

Earlier evidence is imported from the original project notes, not rerun by this rewrite:

| Date | Platform | Evidence | Limits |
| --- | --- | --- | --- |
| 2026-11-27–30 | Ubuntu GNOME/Wayland via XWayland | Owner used ask/lessons; automated cached replays, demos, idle/friend captures | Many later surfaces lacked human verification |
| 2026-11-28 | macOS | Selection/UI harness results and PDF reader frame captures recorded | Permission denial paths and real-world PDFs incomplete |
| 2026-11-29 | macOS / platform not always recorded | Reader chat, memory tests and live prompts | Do not infer full-platform approval |
| 2026-12-01 | Ubuntu GNOME/Wayland | Scenario rerun reported quick/Circle/thread success | Board runs interrupted by real input; overlap work incomplete |
| 2026-12-02 | Ubuntu | Owner reported Kokoro speech worked well | Hinglish, speech speed, licensing and other platforms unresolved |

New verification belongs in [changelog.md](../../changelog.md), including command, date, platform, result, and limits. Open test gaps remain in [issues.md](../../issues.md).

For macOS selection permissions, launch-chain Accessibility matters: a terminal launch can inherit terminal authorization. Standalone testing can use `open -n node_modules/electron/dist/Electron.app --args "$PWD"`. Circle capture separately needs Screen Recording permission. No blanket claim of macOS or Windows support is warranted by an isolated renderer capture.
