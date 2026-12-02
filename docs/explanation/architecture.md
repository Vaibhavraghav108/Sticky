# Architecture

Sticky runs an Electron main process, a desktop renderer, and separate PDF-reader and profile windows. Source inspection baseline: 2026-12-02, commit `37bb0fa`; working-tree ask-box changes are separate work. This describes implementation, not a claim of complete platform testing.

## Request and playback flow

```mermaid
flowchart LR
  Input[Question, text, file, URL, or circled region] --> Main[main.js and preload.js]
  Main --> Brain[brain/index.js]
  Brain --> Context[Extraction, audience, thread context]
  Context --> Cache{Local cache}
  Cache -->|miss| Claude[Claude CLI]
  Claude --> Lines[Streamed action lines]
  Cache -->|hit| Lines
  Lines --> Queue[StepQueue]
  Queue --> Runner[ScreenRunner / ReaderRunner]
  Runner --> Stage[Canvas stage and DOM cards]
```

[Brain](../../brain/index.js) cancels an earlier request when a new one starts. [Context extraction](../../brain/context.js) reads selected/copied text, text/code files, URLs, or PDFs. General content is trimmed toward 1,100 estimated tokens; code has a larger budget. PDF extraction reads at most 40 pages. Reader requests already contain page text. YouTube fetching is unreliable; users can supply transcript text.

[Claude adapter](../../brain/claude.js) starts the installed CLI with a replacement system prompt, disabled tools, isolated settings, and streaming JSON input/output. The brain uses a private temporary working directory, with a user-data fallback if creation fails. Full CLI-added context has not been audited (I-1).

Settings → AI chooses the provider. [ai.js](../../brain/ai.js) routes every request to the Claude adapter or to [codex.js](../../brain/codex.js) (`codex exec --json`, read-only, user config ignored). [providers.js](../../brain/providers.js) finds each CLI, checks login, and runs the install (Claude: official installer script; Codex: `npm install -g --prefix ~/.local @openai/codex`) or browser login only when the user presses the button. Codex limits: no system-prompt flag (prompt is prepended), no token streaming (lesson starts after the full answer), no prewarm, tools cannot be disabled. Cache keys for non-Claude providers are separate.

Opening the ask box can prewarm a CLI process. It expires after 60 seconds and is discarded on incompatible requests or cache hits. [Prompts](../../brain/prompt.js) separate desktop, circle, reader, chat, and learned-move contracts; changes require appropriate version invalidation.

The local cache incorporates prompt/input/model context. Replays avoid a new lesson-generation call, but a changed thread or audience can change the cache key. Very short answers are not always cached. [Settings and data](../reference/settings-and-data.md) describes stored content.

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

Circle capture temporarily obtains a local desktop image in [screenshot.js](../../brain/screenshot.js), using the GNOME portal or Electron desktop capture. `explainScreen` requires an area, crops/resizes it, clears the full image, and sends only the crop. The screenshot helper itself can accept no area; callers must preserve the stricter product boundary. Circle follow-ups may reuse the crop in memory for ten minutes. Screenshots require OS permission on macOS.

Page text and model output are untrusted. The CLI has no app tools; the runner accepts its action language. SVG cards are sanitized in `screen.js`. These controls are not a claim that every input path has undergone a security audit.

## Reader, memory, and growth

The app renders PDFs itself with pdf.js. Quotes are mapped to page text rectangles by [quote.js](../../reader/quote.js). Reader chat uses a second Brain so a doubt does not cancel the main generation stream. At a step boundary, the reader snapshots the board, plays the detour, restores the snapshot, and resumes. Reader marks/chat have open issues I-2–I-6.

Memory selects a small audience description per request: domain, level, matching topics/terms, and preferences. `meta` and `learn` lines are intercepted before rendering. Cached lessons do not reapply learning updates. User feedback changes levels; visible chips offer Undo.

Growth tracks lesson outcomes separately from learner knowledge. It can shorten lessons after early stops, recognize repeated questions, and learn a reusable recipe after a batch of three watched desktop lessons. Recipe learning uses a separate call to protect first-answer latency. Reader chat does not use desktop conversation threads or growth.

## Voice and generated pictures

[voice.js](../../brain/voice.js) manages a [worker](../../brain/voice-worker.mjs) running Kokoro locally. Model loading/download status reaches Settings. [Renderer voice](../../renderer/voice.js) prefetches speech for incoming lines and coordinates playback with bubbles, pause, and stop. Voice is off by default; the current fp32 model is about 326 MB. Reader/chat speech is not wired. Licensing and distribution questions remain open in I-43–I-45.

Generated SVG pictures use a separate Claude call and stream named groups to DOM cards. They add latency and usage beyond the main lesson. This differs from the still-planned sandboxed JavaScript drawing-function escape hatch.

See [history](../../history.md) for the engine, provider, picture, and voice decisions; [testing](../how-to/testing.md) for evidence limits.
