# Architecture

Sticky runs an Electron main process, a desktop renderer, and separate PDF-reader and profile windows. Source inspection baseline: 2026-12-02, commit `37bb0fa`; working-tree ask-box changes are separate work. This describes implementation, not a claim of complete platform testing.

## Request and playback flow

```mermaid
flowchart LR
  Input[Question, text, file, URL, or circled region] --> Main[main.js and preload.js]
  Main --> Brain[brain/index.js]
  Brain --> Context[Extraction, audience, thread context]
  Context --> Cache{Local cache}
  Cache -->|miss| Provider[Claude Code or Codex]
  Provider --> Lines[Action lines]
  Cache -->|hit| Lines
  Lines --> Queue[StepQueue]
  Queue --> Runner[ScreenRunner / ReaderRunner]
  Runner --> Stage[Canvas stage and DOM cards]
```

[Brain](../../brain/index.js) cancels an earlier request when a new one starts. [Context extraction](../../brain/context.js) reads selected/copied text, text/code files, URLs, or PDFs. General content is trimmed toward 1,100 estimated tokens; code has a larger budget. PDF extraction reads at most 40 pages. Reader requests already contain page text. YouTube fetching is unreliable; users can supply transcript text.

[Claude adapter](../../brain/claude.js) starts the installed CLI with a replacement system prompt, disabled tools, isolated settings, and streaming JSON input/output. The brain uses a private temporary working directory, with a user-data fallback if creation fails. Full CLI-added context has not been audited (I-1).

Settings → AI chooses the provider. [ai.js](../../brain/ai.js) routes each request to the installed CLI. [providers.js](../../brain/providers.js) handles discovery, install, and login. Cache keys are separate for each provider.

[Codex](../../brain/codex.js) uses the installed login and opens an ephemeral, read-only App Server thread. [The adapter](../../brain/codex-server.js) supplies Sticky's lesson prompt as base instructions and forwards answer text as it arrives. It disables personal MCP servers, hooks, plugins, shell tools, and web search for lessons. If App Server cannot set up a compatible thread, Sticky uses the isolated `codex exec --json` path. That path forwards completed messages. Sticky submits each turn through one path.

Opening the ask box can prewarm either CLI process. The process expires after 60 seconds and is discarded on incompatible requests or cache hits. [Prompts](../../brain/prompt.js) separate desktop, circle, reader, chat, and learned-move contracts. Changes to those contracts require version invalidation.

The local cache incorporates prompt/input/model context. Replays avoid a new lesson-generation call, but a changed thread or audience can change the cache key. Very short answers are not always cached. [Settings and data](../reference/settings-and-data.md) describes stored content.

## Picture layering

Generated pictures are HTML cards in `#pics-under`, a layer below the canvas; code cards stay in `#pics` above it because they have buttons. With `stage.picsUnder` set, [stage.js](../../renderer/engine/stage.js) cuts a window in the dim and the board paper where each picture is, so the picture shows through and every canvas thing (notes, mark labels, arrows, the stickman, bubbles) draws on top (I-76). Picture parts are tied to the lesson stream that requested them (`newPictureStream`).

## One part of a lesson again

During a desktop lesson, a tap on a board thing opens [partmenu.js](../../renderer/partmenu.js). "Show me again" replays that thing's steps from the runner's step history (no AI call). "Explain this part" goes to a separate brain in `main.js` (`explain-part`), so the lesson's own request is not cancelled; only that thing's script lines and scene titles are sent. Both play as a detour in `ScreenRunner`: the board is set aside, the detour plays, and the board is restored before the lesson resumes. The PDF reader keeps its own detour for chat doubts. A follow-up typed in the ask box still replaces the paused lesson (I-74).

## Module ownership

| Module | Responsibility |
| --- | --- |
| [main.js](../../main.js), [preload.js](../../preload.js) | Windows, IPC bridge, settings validation, selection, shortcuts, capture, voice lifecycle |
| [renderer/app.js](../../renderer/app.js) | Ask box, input, thread selection, streaming events, drag interactions |
| [renderer/screen.js](../../renderer/screen.js) | Desktop ScreenRunner, circle marks, quick notes, code and SVG cards |
| [renderer/engine/runner.js](../../renderer/engine/runner.js) | Shared action dispatch, scene memory, animation sequencing, fallback behavior |
| [stage.js](../../renderer/engine/stage.js), [clock.js](../../renderer/engine/clock.js) | Frame loop, transforms, hit bounds, timing, pause and abort |
| [stickman.js](../../renderer/engine/stickman.js), [props.js](../../renderer/engine/props.js) | Character rig, springs, IK, props and effects |
| [layout.js](../../renderer/engine/layout.js) | Placement, obstacle checks, bubble placement; not a guarantee against every overlap |
| [recipes.js](../../renderer/engine/recipes.js), [recipes.txt](../../data/recipes.txt) | Reusable action sequences as data |
| [iconlib.js](../../renderer/engine/iconlib.js), [moves.js](../../renderer/engine/moves.js), [moveprops.js](../../renderer/engine/moveprops.js) | Icon lookup, motion library, motion props |
| [idle.js](../../renderer/idle.js), [friends.js](../../renderer/friends.js), [games.js](../../renderer/games.js), [throw.js](../../renderer/throw.js) | Local companion behavior, friend games, throwing |
| [partmenu.js](../../renderer/partmenu.js) | Tap menu for one board thing: show again or explain (I-74) |
| [lesson-controls.js](../../renderer/lesson-controls.js), [settings.js](../../renderer/settings.js), [lessons.js](../../renderer/lessons.js) | Lesson controls, settings panel, cached-lesson browser |
| [memory.js](../../brain/memory.js), [growth.js](../../brain/growth.js), [threads.js](../../brain/threads.js) | Learner profile, outcomes/reusable moves, conversation summaries |
| [picture.js](../../brain/picture.js), [codeblock.js](../../brain/codeblock.js) | SVG generation and code-block collection |
| [reader/reader.js](../../reader/reader.js), [readerrunner.js](../../reader/readerrunner.js) | PDF window and lesson/chat detours |
| [profile/profile.js](../../profile/profile.js) | Onboarding and editable learning profile |

## Overlay and coordinates

Board scripts use a virtual 1000 × 600 stage. The board normally docks bottom-right and scales to fit. Circle lessons can move the board beside the selected region; if no adequate space exists it can cover that region with an opaque board. Screen marks retain screen coordinates while board objects use stage coordinates.

Linux launch uses XWayland. `setShape` includes all visible interactive bounds; drawing outside that shape is clipped. macOS/Windows use `setIgnoreMouseEvents` with forwarding and renderer hit detection. Add new surfaces to hit bounds as well as drawing code.

On macOS, the app hides its Dock icon and joins full-screen Spaces. Do not use `win.blur()` or change the transparent overlay to a panel without checking the documented regressions. Cursor tracking and global Esc have Wayland limitations. The overlay currently targets the primary display work area; multi-monitor behavior needs verification.

## Input and privacy boundaries

Selection precedence follows recent selection/copy actions. Linux uses PRIMARY and clipboard; Windows uses clipboard. macOS tries Accessibility selection first and can fall back to a targeted Cmd+C, restoring plain clipboard text. This is existing input-reading integration, not general app automation. Rich clipboard preservation and permission paths need care.

Circle capture temporarily obtains a local desktop image in [screenshot.js](../../brain/screenshot.js), using the GNOME portal (run with the system `/usr/bin/python3`, which has the `gi` module) or Electron desktop capture. The Electron fallback shows a "Share screen" dialog on GNOME Wayland. `explainScreen` requires an area, crops/resizes it, clears the full image, and sends only the crop. The screenshot helper itself can accept no area; callers must preserve the stricter product boundary. Circle follow-ups may reuse the crop in memory for ten minutes. Screenshots require OS permission on macOS.

`prepareShot` also returns the crop's raw pixels (`pixels`, from `nativeImage.toBitmap()`), which stay in the main process: only the JPEG goes to the provider. As each Circle script line streams in, [snap.js](../../brain/snap.js) corrects the model's pixel estimates against those pixels before the line is played or cached. A `mark … box=` is reframed to the objects it mostly covers: everything not connected to the colour regions around it, so a whole letter with its soft edges, or a chamber with its outline. A short text box grows along its line across letter-sized gaps measured from the letters already in the box. Flow and open `draw` paths are cut into ~18 px steps; each step slides along its normal onto the middle of a stroke that stands out from the colour past both its edges. A step counts only when a neighbouring step sees the same stroke (place, width, colour); steps between take interpolated shifts. Unsure cases keep the model's coordinates: photo-like busy areas, boxes over 35% of the crop, paths with too few confirmed steps.

Page text and model output are untrusted. The CLI has no app tools; the runner accepts its action language. SVG cards are sanitized in `screen.js`. These controls are not a claim that every input path has undergone a security audit.

## Reader, memory, and growth

The app renders PDFs itself with pdf.js. Quotes are mapped to page text rectangles by [quote.js](../../reader/quote.js). Reader chat uses a second Brain so a doubt does not cancel the main generation stream. At a step boundary, the reader snapshots the board, plays the detour, restores the snapshot, and resumes. Reader marks/chat have open issues I-2–I-6.

Memory selects a small audience description per request: domain, level, matching topics/terms, and preferences. A typed question picks a domain on one keyword; page or file text needs two. Words in the question such as "simple", "plain" or "like I'm 5" lower the level for that request only (`askedLevel` in [memory.js](../../brain/memory.js)). `meta` and `learn` lines are intercepted before rendering. Cached lessons do not reapply learning updates. User feedback changes levels; visible chips offer Undo.

Growth tracks lesson outcomes separately from learner knowledge. It can shorten lessons after early stops, recognize repeated questions, and learn a reusable recipe after a batch of three watched desktop lessons. Recipe learning uses a separate call to protect first-answer latency. Reader chat does not use desktop conversation threads or growth.

## Voice and generated pictures

[voice.js](../../brain/voice.js) manages a [worker](../../brain/voice-worker.mjs) running Kokoro locally. Model loading/download status reaches Settings. [Renderer voice](../../renderer/voice.js) splits each bubble into phrases (a short first phrase so speech starts quickly), prefetches them for incoming lines, trims Kokoro's silence, joins them with punctuation-based pauses, and coordinates playback with bubbles, pause, and stop. Voice is off by default; the current fp32 model is about 326 MB. With the voice on, `main.js` passes `voice: true`, the brain adds `VOICE: on` to the message and the model writes a teacher-style `speak=` line for each of the stickman's bubbles (spoken instead of the bubble text; none when the voice is off, so no tokens are spent). Delivery comes from the mood: Kokoro's `speed` (faster when happy or surprised, slower when thinking or confused), a beat of silence before an `aha`/`surprised` line, 0.5 s at `...`, and 0.9 s after a spoken question before the lesson goes on. Reader/chat speech is not wired. Licensing and distribution questions remain open in I-43–I-45.

Generated SVG pictures use a separate call to the same provider at the selected tier and stream named groups to DOM cards. Medium Codex requests a compact SVG and asks the lesson to open with built-in animation while the diagram draws.

See [history](../../history.md) for the engine, provider, picture, and voice decisions; [testing](../how-to/testing.md) for evidence limits.
