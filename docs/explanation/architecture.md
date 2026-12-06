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

Opening the ask box can prewarm either CLI process. The process expires after 60 seconds and is discarded on incompatible requests or cache hits. [Prompts](../../brain/prompt.js) separate desktop, circle, reader, chat, and learned-move contracts. Desktop and Circle requests get one static system prompt per answer form (`systemFor`): a quick answer (Whiteboard off) carries only the stickman's own actions, note and code cards, the 3D lines, memory, thread and language rules (about 9.2k characters instead of 28.6k); a whiteboard lesson carries the board, recipes and teaching rules, plus own pictures only on Medium and High, real photos only when they are on, and the spoken-teacher rules only with the voice on. Prewarm picks the same variant from Settings, so each variant keeps the provider's prompt cache. The version (cache key) is a hash of the exact text (I-101). A question written in Hinglish adds a `LANGUAGE: Hinglish` line and a last-line reminder to the user message (`languageOf`, I-97). Changes to those contracts require version invalidation.

The local cache incorporates prompt/input/model context. Replays avoid a new lesson-generation call, but a changed thread or audience can change the cache key. Very short answers are not always cached. [Settings and data](../reference/settings-and-data.md) describes stored content.

## Picture layering

Generated pictures are HTML cards in `#pics-under`, a layer below the canvas; code cards stay in `#pics` above it because they have buttons. With `stage.picsUnder` set, [stage.js](../../renderer/engine/stage.js) cuts a window in the dim and the board paper where each picture is, so the picture shows through and every canvas thing (notes, mark labels, arrows, the stickman, bubbles) draws on top (I-76). Picture parts are tied to the lesson stream that requested them (`newPictureStream`).

## 3D cards

A 3D card ([card3d.js](../../renderer/engine/card3d.js)) is a board prop whose inside is rendered by three.js into one shared off-screen WebGL canvas, then copied onto the card in the 2D frame, so the dim, the camera, layout, bubbles and pointing work as for any prop. three.js is imported from `node_modules` the first time a card is made; until then, and without WebGL, the card draws each part's outline flat. The card knows no topic: its model is a list of parts from [kit3d.js](../../renderer/engine/kit3d.js) (plain data and maths, tested in Node), which places parts by layout (axis, nest, ring, row, free), spans casings and shafts, arcs pipes, and computes exploded offsets and flow paths. The card adds cutaway (world-space clipping planes on casing and shell materials, a wedge for nests), exploded view, spinning parts, particle flows, glow, element letters and labels (rows above and below for axis and row layouts, side columns otherwise). Kit models re-frame every frame so the model as it now looks fills the room the labels leave. Molecules use the same card through [molecule-shape.js](../../renderer/engine/molecule-shape.js), which turns atoms and bonds into balls and sticks with textbook bond angles. A drag on a card turns it at any time (`runner.card3dAt`, `renderer/app.js`); a tap without moving opens the part menu during a lesson. Runner `point()` resolves `card.part` and, as a last resort, a bare part name. See [D-017](../../history.md#d-017--threejs-for-3d-cards-inside-the-2d-lesson-one-general-card-and-a-building-kit).

The card draws no paper, frame or backdrop: the model floats on the board or the desktop ([D-021](../../history.md#d-021--3d-models-float-on-the-screen-and-the-learners-zoom-stays)). The WebGL picture is copied in with a soft canvas shadow (dark, offset down) and a faint light rim, both following its alpha; a floor shadow is drawn under it; texts have halos and leader lines a light under-stroke. When the model's projected box reaches the view's edge, the picture goes through a 2D copy whose outer band is faded (`fadeEdges`), so it is never cut in a hard line. Two rectangles matter: `bounds()` is the fixed layout box, used by placement, `placeCard`, `makeRoomForPicture`, bubbles and pointing; `drawnBounds()` is what the last frame drew (model box, labels, texts, the close button), used by `card3dAt` (drag and wheel), by [stage.js](../../renderer/engine/stage.js) `allBounds`/`freeScreenRects` (the Linux window shape, so a wheel beside the model reaches the app underneath) and by `screen.js` `pinnedRects` and the overlap checker. Off the board, floating models are drawn after the board's props and before the actors and bubbles, so a zoomed model stays under the stickman and its speech.

The wheel (`wheelOn3d` in [app.js](../../renderer/app.js)) calls `card.zoomAt(deltaY, cursor, screen)`. The card keeps the learner's zoom apart from the lesson: `mag` (eased toward `magTo`, 0.5 to 6), `viewOff` (how far the grown view moved) and `pan` (the camera's shift). The view's size and centre (`vw`, `vh`, `vx`, `vy`) are getters: up to 2.4 times (or the screen) the view grows round the cursor, beyond that the camera moves in and shifts so the cursor's point stays still (`stepZoom`, `clampView`, `clampPan`). `fitStep` measures the lesson's framing with `neutral` set (unzoomed, unpanned), so re-framing never undoes the zoom; the camera distance is the lesson's distance times `grow / mag`. Lesson actions only touch the model (parts, cut, explode, yaw and pitch), and the same card object is kept across titles, `clear`, being moved aside and being pinned after the lesson, so the zoom lasts until the learner zooms back to 1, where it snaps and everything is as framed.

## AI-built 3D models and the sandbox

A `model3d … make=` line starts a parallel modeller call ([model3d.js](../../brain/model3d.js)): the model writes three.js code in sections (`@common`, `@part name | label | skin, spin=x`, `@path name`), and each section is sent to the overlay as it finishes, as a picture event (`m3d: true`) that is cached and replayed like pictures. The code never runs in the overlay or in Node. [sandbox3d.js](../../renderer/engine/sandbox3d.js) makes a hidden `<iframe sandbox="allow-scripts">` ([sandbox3d.html](../../renderer/sandbox3d.html)): an opaque origin without the app bridge, storage or the overlay's DOM, under a policy that forbids every network request (fetch, XHR and `file:` reads were checked blocked on Linux, 2026-12-05). Inside it a module worker loads three.js and [model3d-build.js](../../renderer/engine/model3d-build.js) from source text the main process supplies (`sandbox-sources`), runs one part at a time, and is terminated when a part takes over 5 s. A part comes back as plain typed arrays (positions, normals, indices, colours, material numbers), which the overlay checks (counts, finite numbers, size caps per part and per model) before building its own meshes. [card3d.js](../../renderer/engine/card3d.js) shows them as a made card: parts hidden until shown, skins cut away, spinning parts, the modeller's paths as particle flows, zoom and double-click to open. On the board, a made card stays across scene titles (it is the lesson's centrepiece; `ScreenRunner.clearBoard`), is placed on the right side by default, and moves to the left side, smaller, when a picture or photo arrives (`makeRoomForPicture`). If a part's code fails in the sandbox during a live lesson, the overlay reports it (`model3d:failed`), and the brain asks the modeller once for that part with its error (`repairPart`; at most two parts a model, each logged as `model3d-fix`); the fixed section replaces the broken one in the cache. A part over the vertex budget is first rebuilt in the sandbox with fewer segments on the helpers' round shapes (`DETAIL_STEPS`, I-88). Made cards are re-added pinned when the lesson ends. They are lit like a product photo: an environment map pre-filtered from a small built-in studio scene (soft boxes; three's `RoomEnvironment` imports the bare `three` name, which this page cannot resolve), a cool rim light, a key light with soft shadows fitted to the model each frame (cut-away skins cast none), neutral tone mapping (the glowing part skips it, so its yellow stays clear) and an oval floor shadow drawn in 2D (the lit backdrop was removed with the card, D-021). Kit cards and molecules keep their flat textbook light. See [D-019](../../history.md#d-019--the-ai-writes-3d-models-as-threejs-code-run-in-a-sandbox).

## One part of a lesson again

During a desktop lesson, a tap on a board thing opens [partmenu.js](../../renderer/partmenu.js). "Show me again" replays that thing's steps from the runner's step history (no AI call). "Explain this part" goes to a separate brain in `main.js` (`explain-part`), so the lesson's own request is not cancelled; only that thing's script lines and scene titles are sent. Both play as a detour in `ScreenRunner`: the board is set aside, the detour plays, and the board is restored before the lesson resumes. The PDF reader keeps its own detour for chat doubts. A follow-up typed in the ask box still replaces the paused lesson (I-74).

## Module ownership

| Module | Responsibility |
| --- | --- |
| [main.js](../../main.js), [preload.js](../../preload.js) | Windows, IPC bridge, settings validation, selection, shortcuts, capture, voice lifecycle |
| [renderer/chat.js](../../renderer/chat.js) | Chat bar during answers (with File, Circle, Previous circle and + New), History cards. Mid-lesson questions go to a second brain in main.js (`explain-ask`) that shares the thread, and play as a board detour |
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
| [threads.js](../../brain/threads.js) | Conversation history in SQLite (`node:sqlite`): questions saved when asked, status and script per turn, search, rename, a memory-only store for temporary chats, and the list of other chats for history questions ([D-026](../../history.md#d-026--temporary-chats-a-visible-history-limit-and-history-questions), [D-022](../../history.md#d-022--conversation-history-in-sqlite-saved-when-asked)) |
| [note.js](../../brain/note.js) | Builds the "thread so far" note within its budget: latest turns in full, older turns as lines and exact figures |
| [retrieval.js](../../brain/retrieval.js) | Splits saved source text into passages and picks what a follow-up sends, without an AI call |
| [usage.js](../../brain/usage.js) | Settings usage summary from `usage.jsonl`: lessons, cost, 3D models, average cost a lesson |
| [picture.js](../../brain/picture.js), [photo.js](../../brain/photo.js), [codeblock.js](../../brain/codeblock.js) | SVG generation, real pictures from Wikimedia Commons, code-block collection |
| [reader/reader.js](../../reader/reader.js), [readerrunner.js](../../reader/readerrunner.js) | PDF window and lesson/chat detours |
| [profile/profile.js](../../profile/profile.js) | Onboarding and editable learning profile |

## Overlay and coordinates

Board scripts use a virtual 1000 × 600 stage. The board normally docks bottom-right and scales to fit. Circle lessons can move the board beside the selected region; if no adequate space exists it can cover that region with an opaque board. Screen marks retain screen coordinates while board objects use stage coordinates.

Linux launch uses XWayland. `setShape` includes all visible interactive bounds; drawing outside that shape is clipped. macOS/Windows use `setIgnoreMouseEvents` with forwarding and renderer hit detection. Add new surfaces to hit bounds as well as drawing code.

On macOS, the app hides its Dock icon and joins full-screen Spaces. Do not use `win.blur()` or change the transparent overlay to a panel without checking the documented regressions. Cursor tracking and global Esc have Wayland limitations. The overlay currently targets the primary display work area; multi-monitor behavior needs verification.

## Input and privacy boundaries

Selection precedence follows recent selection/copy actions. Linux uses PRIMARY and clipboard; Windows uses clipboard. macOS tries Accessibility selection first and can fall back to a targeted Cmd+C, restoring plain clipboard text. This is existing input-reading integration, not general app automation. Rich clipboard preservation and permission paths need care.

Circle capture temporarily obtains a local desktop image in [screenshot.js](../../brain/screenshot.js), using the GNOME portal (run with the system `/usr/bin/python3`, which has the `gi` module) or Electron desktop capture. The Electron fallback shows a "Share screen" dialog on GNOME Wayland. `explainScreen` requires an area, crops/resizes it, clears the full image, and sends only the crop. The screenshot helper itself can accept no area; callers must preserve the stricter product boundary. The last crop stays in memory and a follow-up sends it again only when the user switches on "Previous circle" (D-024). Screenshots require OS permission on macOS.

`prepareShot` also returns the crop's raw pixels (`pixels`, from `nativeImage.toBitmap()`), which stay in the main process: only the JPEG goes to the provider. As each Circle script line streams in, [snap.js](../../brain/snap.js) corrects the model's pixel estimates against those pixels before the line is played or cached. A `mark … box=` is reframed to the objects it mostly covers: everything not connected to the colour regions around it, so a whole letter with its soft edges, or a chamber with its outline. A short text box grows along its line across letter-sized gaps measured from the letters already in the box. Flow and open `draw` paths are cut into ~18 px steps; each step slides along its normal onto the middle of a stroke that stands out from the colour past both its edges. A step counts only when a neighbouring step sees the same stroke (place, width, colour); steps between take interpolated shifts. Unsure cases keep the model's coordinates: photo-like busy areas, boxes over 35% of the crop, paths with too few confirmed steps.

Page text and model output are untrusted. The CLI has no app tools; the runner accepts its action language. SVG cards are sanitized in `screen.js`. These controls are not a claim that every input path has undergone a security audit.

## Reader, memory, and growth

The app renders PDFs itself with pdf.js. Quotes are mapped to page text rectangles by [quote.js](../../reader/quote.js). Reader chat uses a second Brain so a doubt does not cancel the main generation stream. At a step boundary, the reader snapshots the board, plays the detour, restores the snapshot, and resumes. Reader marks/chat have open issues I-2–I-6.

Memory selects a small audience description per request: domain, level, matching topics/terms, and preferences. A typed question picks a domain on one keyword; page or file text needs two. Words in the question such as "simple", "plain" or "like I'm 5" lower the level for that request only (`askedLevel` in [memory.js](../../brain/memory.js)). `meta` and `learn` lines are intercepted before rendering. Cached lessons do not reapply learning updates. User feedback changes levels; visible chips offer Undo.

Growth tracks lesson outcomes separately from learner knowledge. It can shorten lessons after early stops, recognize repeated questions, and learn a reusable recipe after a batch of three watched desktop lessons. Recipe learning uses a separate call to protect first-answer latency. Reader chat does not use desktop conversation threads or growth.

## Voice and generated pictures

[voice.js](../../brain/voice.js) manages a [worker](../../brain/voice-worker.mjs) running Kokoro locally. Model loading/download status reaches Settings. [Renderer voice](../../renderer/voice.js) splits each bubble into phrases (a short first phrase so speech starts quickly), prefetches them for incoming lines, trims Kokoro's silence, joins them with punctuation-based pauses, and coordinates playback with bubbles, pause, and stop. Voice is off by default; the current fp32 model is about 326 MB. With the voice on, `main.js` passes `voice: true`, the brain adds `VOICE: on` to the message and the model writes a teacher-style `speak=` line for each of the stickman's bubbles (spoken instead of the bubble text; none when the voice is off, so no tokens are spent). Delivery comes from the mood: Kokoro's `speed` (faster when happy or surprised, slower when thinking or confused), a beat of silence before an `aha`/`surprised` line, 0.5 s at `...`, and 0.9 s after a spoken question before the lesson goes on. Reader/chat speech is not wired. Licensing and distribution questions remain open in I-43–I-45.

Generated SVG pictures use a separate call to the same provider at the selected tier and stream named groups to DOM cards. Medium Codex requests a compact SVG and asks the lesson to open with built-in animation while the diagram draws.

Real pictures ([photo.js](../../brain/photo.js)): a `photo` line makes the brain search Wikimedia Commons (no key; generic User-Agent), rank the hits (English or language-free files first; logos, flags and odd shapes skipped), download a ~900 px thumbnail from `upload.`/`thumb.wikimedia.org` only, and read its true size from the file header. One vision call (Haiku for Low, Sonnet otherwise) answers YES/NO and gives a box per part; see-through diagrams are put on white first with Electron's `nativeImage`, because on black their labels and leader lines vanish. A NO tries the next hit once. The result travels as the drawn pictures' `pic` events: a head with the picture's own size, one `{ photo, credit }` event, and each part as a hand-drawn ring path plus label. The renderer's `BoardPicture.setPhoto` builds the `<image>` itself from a `data:image/(jpeg|png|webp)` URL (the SVG sanitizer still drops `<image>` from SVG text), and the overlay's CSP allows `img-src data:`. On a photo, `show` rings only the current part. Results are kept for the session and in the lesson cache.

See [history](../../history.md) for the engine, provider, picture, and voice decisions; [testing](../how-to/testing.md) for evidence limits.
