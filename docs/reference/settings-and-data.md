# Settings and local data

Implementation references: [main.js](../../main.js) (`SETTING_OK`, `loadSettings`, `setSetting`), [settings.js](../../renderer/settings.js), and the brain modules below. Baseline inspected 2026-12-02.

## Settings

Settings live in `<userData>/settings.json`; main validates updates and broadcasts changes. The Settings panel is the user-facing entry point. Brief/Detailed labels map to `simple/deep` internally.

| Key | Accepted values / behavior |
| --- | --- |
| `provider` | `claude` (default) or `codex`: which installed CLI answers. Changed in Settings → AI |
| `tier` | `fast`, `smart`, `best` (shown as Low, Medium, High in the chat) select Haiku, Sonnet, Opus in Claude Code or low, medium, high effort on the model selected by Codex. This applies to all requests, including Circle it and pictures, except guidance ("how do I…"): its steps always use `smart` (Sonnet, or medium effort in Codex), because Haiku pointed at the wrong thing in 14 of 20 eval cases ([brain/guidance.js](../../brain/guidance.js) `GUIDE_TIER`). |
| `depth` | `simple`, `deep` |
| `answer` | `quick` (default: explain on the screen, drawings on the bare dimmed screen) or `board` (paper whiteboard). The chat's Whiteboard switch. `auto` exists only for tests (`SHOT_ANSWER`); a saved `auto` becomes `quick` |
| `board` | `null` or `{ fx, fy, fs }`: the whiteboard's saved left/top (screen fractions) and scale, set by dragging its handles |
| `speed` | `0.6`, `1`, `1.3`; animation speed, not speech rate |
| `size` | `0.7`, `1`, `1.35`, `1.7`; lessons use size 1 |
| `pictures` | Boolean; optional colour pictures, default off |
| `photos` | Boolean, default on: whiteboard lessons may show a real photo or diagram from Wikimedia Commons (Settings → Lessons → Real pictures). Only the search words the model chose are sent to Wikimedia, with a generic app name; nothing from the screen |
| `idle` | `lively`, `calm`, `still` |
| `color` | Six-digit hex colour |
| `friends` | `0` or `1`; default off |
| `climb` | Boolean; macOS window-edge behavior, verification pending |
| `voice` | Boolean; local speech, default off |
| `voiceName` | English Kokoro voice ID; default `af_heart`; picker list in [voice.js](../../renderer/voice.js) |
| `talk` | Boolean, default off: hold Ctrl+Alt+V (Cmd+Option+V on macOS) to ask out loud (Settings → Voice → Talk to me). Turning it on loads Whisper (downloads it the first time) and starts the key backend |

The tier is never upgraded for images (Low on Circle it marks less). Own pictures follow the tier: Low none, Medium one, High one per scene. Real pictures work at every tier; the call that finds their parts uses Haiku for Low (measured ~$0.0004 a photo) and Sonnet for Medium and High (~$0.008). Settings usage figures combine logged usage with built-in estimates when history is insufficient. Lessons are counted without their pictures, photos and 3D models; 3D models get their own line (count, cost, output tokens), already included in the totals. They are not a published pricing guarantee. Failed requests can cost tokens without counting as successful lessons.

## Stored data

Default user-data roots: `~/.config/stickman-tutor` on Linux and `~/Library/Application Support/stickman-tutor` on macOS. Electron's `app.getPath('userData')` is authoritative.

| Path under user data | Contents and retention |
| --- | --- |
| `kit-library.json` | Kit lessons that played well ([kitlib.js](../../brain/kitlib.js), D-032): question, its content words, depth, audience level, kit code version and script; up to 300; replayed for the same question in other words. Cleared with Settings → Clear saved explanations. |
| `cache/` | Generated scripts and associated metadata/pictures, including real pictures as data URLs (about 100 to 400 KB each) with their credit; up to 400 files; used for repeats and My lessons. Picture and photo lines that never got an image are left out. A 3D part that was rebuilt after a failure is stored with its fixed code. The cache key includes the system prompt's version, which differs per answer form (quick, board, auto) and per picture/photo/voice setting, so a cached lesson replays only for the same form |
| `usage.jsonl` | Request timing, usage, estimated cost, success/cache status, the Codex lesson transport (`app-server` or `exec`), `kit: true` for kit lessons (D-032), and for whiteboard lessons a `check` quality summary from `brain/lessoncheck.js` (score, scenes, talk, change, reveals, rebuilt, moods, meActs, flag count, and the unscored longSays, remade, unused and echoes), and `textChars`, the visible characters the model wrote (compare with output tokens to see how much was hidden thinking). Real pictures log `kind: photo` with found, tries, the Commons page, parts found, time and cost. Drawn pictures (`kind: picture`), AI-built 3D models (`kind: model3d`, with `what` = the model id and `make` = what was asked for, first 120 characters) and re-asks for a 3D part that failed to build (`kind: model3d-fix`, `what` = `<model>.<part>`) are logged as soon as their own call ends, so a lesson stopped early still records them (`cancelled: true`; a call stopped before it finished reports no tokens or cost). The terminal also prints a readable `[cost] 3D model …` line for each model and part re-ask. Settings → Usage ([usage.js](../../brain/usage.js)) counts only lessons as lessons: picture, photo, `model3d` and `model3d-fix` rows are parts of the lesson logged after them (their cost goes into that lesson's average), and learned-move rows are neither |
| `guide-window` | Guidance ([D-030](../../history.md#d-030--guidance-sends-only-the-one-window-the-user-picked)): the desktop portal's restore token for the one window the user picked (mode 0600). Deleted when sharing or finding that window fails, so the picker shows again. Guidance steps are logged in `usage.jsonl` as `kind: guide` |
| `guide.log` | Guidance: what the last guide did (window sharing steps, where the window was found, each step's reply, why it ended). This computer only, mode 0600, replaced at each guide |
| `missing.jsonl` | Unknown actions/icons/quotes encountered during playback |
| `memory.json` | Structured learner profile, domains, topics, terms, notes, Undo log |
| `growth.json` | Bounded lesson outcome journal, reusable moves, pace and depth preferences |
| `history/history.sqlite` | Up to 30, 100 or 300 desktop threads (Settings → Memory, `historyLimit`; the oldest goes when full). Every question from the moment it is asked, its status (answered, stopped, failed), the whole answer script and short summaries, and the text that was selected, attached or read from a link, split into passages (up to 200,000 characters per source, 20 sources per thread), unencrypted. No screenshots. The ask box's history list deletes a conversation with its text, also from an old `threads.json`; it also removes the saved lessons made only for it and its questions from the lesson journal; memory entries (`memory.json`) are not tied to one conversation and stay (I-110). With memory switched off the "about me" line is not sent (I-109). A damaged file is renamed `.damaged-<time>`, not deleted |
| `threads.json` | Written by earlier versions; imported into the history database once and left in place |
| `voice/` | Downloaded Kokoro model cache |
| `hear/` | Downloaded Whisper small model cache (about 490 MB), used when `talk` is on. Recordings are never stored |
| `models/` | The 3D model library ([modellib.js](../../brain/modellib.js)): the code of AI-built models that passed the free checks, one JSON file each (about 15 to 60 KB), up to 200, least used removed first. Replayed by later lessons that ask for the same thing. Emptied by "Forget saved explanations". |

Outside user data, turning `talk` on on Linux writes `~/.local/share/applications/stickman-tutor.desktop` (hidden, `NoDisplay=true`): the GlobalShortcuts portal identifies the app by it. GNOME remembers the allowed shortcut; it can be changed or removed in GNOME Settings → Keyboard → Shortcuts. The Esc key for stopping lessons and guides binds under a second hidden file, `stickman-tutor-esc.desktop`, because GNOME keeps one shortcut list per app and a second bind under the same app replaced the first (I-151).

Settings → Memory holds the memory controls: the learning-profile switch (`memory.json` `enabled`, set through the overlay-only `set-profile-enabled` call), an explanation of desktop conversations and their limits, **Clear saved explanations** (lesson cache only) and a note on lesson habits. The detailed profile editor stays in its own window.

A temporary chat (chat, "Temporary chat") keeps its thread in memory only and is gone when switched off or when the app quits; it writes no history, lesson, journal or profile entry. 

Memory, growth, and threads are local files, but selected audience facts and thread summaries are included in relevant Claude requests. Local storage does not mean no content is sent to Claude. Cached scripts and conversation summaries may contain user-provided content.

A follow-up with no content of its own can also carry up to about 1,100 tokens of the saved text, chosen locally ([retrieval.js](../../brain/retrieval.js)); rewording requests carry none. The thread note is held near 1,250 estimated tokens ([note.js](../../brain/note.js)): newest turns in full, older ones shortened without an AI call. The last circled image is held in memory, never in the history database, until another circle, deletion of its conversation or quitting; it is sent again only when "Previous circle" is switched on, or on Retry of a circle question. A full captured desktop image is dropped after cropping. Learned-move batch scripts are held in memory until a batch is processed.

Memory uses per-domain levels with scores and explicit overrides. Model `learn` updates require a user question, are capped, and cannot be learned from cached replay. Inspect [memory.js](../../brain/memory.js) before changing persistence or learning rules; [growth.js](../../brain/growth.js) and [threads.js](../../brain/threads.js) own their separate schemas.

The overlay's resting spot is not persisted across restarts. Reader split/zoom preferences use the reader's local storage. Clearing cached explanations (which also empties `models/`) does not mean clearing all memory, thread, or usage files.

## Test isolation

`--shot` prevents settings saves and uses temporary memory, growth, and history files unless explicit `SHOT_MEMORY`, `SHOT_GROWTH`, or `SHOT_THREADS` paths are supplied. It can still read existing settings, use the cache, and write logs. For fully isolated renderer captures use [capture-docs.js](../../tools/capture-docs.js), which stubs IPC and never starts the brain.
