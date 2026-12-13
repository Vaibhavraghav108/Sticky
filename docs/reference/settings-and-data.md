# Settings and local data

Implementation references: [main.js](../../main.js) (`SETTING_OK`, `loadSettings`, `setSetting`), [settings.js](../../renderer/settings.js), and the brain modules below. Baseline inspected 2026-12-02.

## Settings

Settings live in `<userData>/settings.json`; main validates updates and broadcasts changes. The Settings panel is the user-facing entry point. Brief/Detailed labels map to `simple/deep` internally.

| Key | Accepted values / behavior |
| --- | --- |
| `provider` | `claude` (default) or `codex`: which installed CLI answers. Changed in Settings → AI and cost |
| `autoUpdate` | Boolean, default on: an installed Sticky checks GitHub releases for a new version (Settings → AI and cost → Check for updates; [D-042](../../history.md#d-042--auto-update-from-github-releases-with-electron-updater)). Ignored by `npm start` and test runs. Downloaded updates wait in a cache folder (`%LOCALAPPDATA%\stickman-tutor-updater` on Windows) |
| `startAtLogin` | Boolean: Settings → Stickman → **Start with my computer**. Not kept in `settings.json`: the system's own startup list is the record ([autostart.js](../../brain/autostart.js)), Electron's login item on Windows and macOS (an unsigned Mac may ask for approval in System Settings → General → Login Items, or not take effect) and `~/.config/autostart/sticky.desktop` on Linux. Only the installed app; under `npm start` the switch is greyed out |
| `lastVersion` | Not a user setting: the last Sticky version that started, so the first start of a newer one says its "What's new" lines once ([whatsnew.js](../../brain/whatsnew.js), [data/whats-new.json](../../data/whats-new.json)). A new user (no `settings.json` and no old `memory.json`) hears none |
| `tier` | `fast`, `smart`, `best` (shown as Low, Medium, High in Settings → AI and cost, the only place to change it since the 2026-12-11 UI review) select Haiku, Sonnet, Opus in Claude Code or low, medium, high effort on the model selected by Codex. This applies to all requests, including Circle it and pictures, except guidance ("how do I…"): its steps always use `smart` (Sonnet, or medium effort in Codex), because Haiku pointed at the wrong thing in 14 of 20 eval cases ([brain/guidance.js](../../brain/guidance.js) `GUIDE_TIER`). |
| `depth` | `simple`, `deep` |
| `answer` | Settings → Answers → Answers ([D-036](../../history.md#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words)): `quick` = **Draw when I ask** (default: a written answer, drawn for Show me or explicit draw words, D-039; [index.js](../../brain/index.js) `answerMode`) or `board` = **Always draw**. A drawing is a kit lesson in a patch beside the answer card. `auto` exists only for tests (`SHOT_ANSWER`); a saved `auto` becomes `quick` |
| `board` | `null` or `{ fx, fy, fs }`: the engine whiteboard's saved left/top (screen fractions) and scale, set by dragging its handles |
| `speed` | `0.6`, `1`, `1.3`; drawing speed (Settings → Answers → Drawing speed; the card's speed menu was removed in the 2026-12-11 UI review). Written answers are not paced |
| `waitSteps` | `false` (default) or `true`: Settings → Answers → **Wait for me**. A drawing stops after each step (once its hold time has passed) until Next or Back; Next glows yellow while it waits (I-234) |
| `cardFont` | `13`, `15` (default), `17`, `19`: the answer card's text size in px (Settings → Answers → Text size; replaced the card's A−/A+ and the `font` value in `sticky.answerCard`, UI review R-7) |
| `size` | `0.7`, `1`, `1.35`, `1.7`; lessons use size 1 |
| `pictures` | Boolean; optional colour pictures, default off |
| `photos` | Boolean, default on: drawn lessons and written answers (not about a screenshot) may show a real photo or diagram from free libraries (Wikimedia Commons, Wikipedia, Openverse, and NASA for space topics); in a written answer it appears in the answer card (Settings → Answers → Real pictures). Only the search words the model chose are sent to those libraries, with a generic app name; nothing from the screen |
| `idle` | `lively`, `calm`, `still` |
| `color` | Six-digit hex colour |
| `talk` | Boolean, default off: hold Ctrl+Alt+V (Cmd+Option+V on macOS) to ask out loud (Settings → Stickman → Talk to me). Turning it on loads Whisper (downloads it the first time) and starts the key backend |
| `watchShots` | Boolean, default on: a new screenshot in Pictures/Screenshots (or a "Screenshot…" image in Pictures or on the Desktop) shows in Sticky as a thumbnail in the answer card, which opens (Settings → Stickman → Show my new screenshots). The picture is kept in memory in the main process and sent to the AI only when a question is asked about it ([main.js](../../main.js) `startScreenshotWatch`) |

`loadSettings` deletes the keys of removed features (`friends`, `climb`, `voice`, `voiceName`, `fullChat` and older ones; [D-035](../../history.md#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth); `fullChat` went in the 2026-12-11 UI review: Circle is always in the card, the model is in Settings and Temporary chat in History).

Settings has four tabs: **AI and cost** (provider, model, usage, updates), **Answers** (when to draw, depth, drawing speed, text size, real and colour pictures), **Stickman** (theme, size, idle, colour, Talk to me, new screenshots, keys) and **Memory and history**. `SHOT_SETTINGS=tab:talk` and `tab:about` still open the Stickman and AI and cost tabs.

The tier is never upgraded for images (Low on Circle it marks less). A drawing (kit lesson) asked on Low runs on Medium (Sonnet; `kitTier`, [D-036](../../history.md#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words)); written answers keep the chosen tier. Own pictures follow the tier: Low none, Medium one, High one per scene. Real pictures work at every tier; the call that finds their parts uses Haiku for Low (measured ~$0.0004 a photo) and Sonnet for Medium and High (~$0.008). Settings usage figures combine logged usage with built-in estimates when history is insufficient. Lessons are counted without their pictures, photos and 3D models; 3D models get their own line (count, cost, output tokens), already included in the totals. They are not a published pricing guarantee. Failed requests can cost tokens without counting as successful lessons.

The overlay also keeps one per-viewer preference in the renderer's `localStorage`: `sticky.answerCard`, the answer card's dragged place (`fx`, `fb`: screen fractions; an old `font` value is ignored, see `cardFont`), and `sticky.welcomed`, set once the first-launch "how to ask" line has been shown (UI review R-13), plus `sticky.launches` (a launch count) and `sticky.askHints` (how many "Tap me to ask!" hints were shown; at most 6, only in the first 3 launches). A blocked `localStorage` just means the default place and no hints. The old notes panel's key `sticky.notesPanel` is no longer read or written.

## Stored data

Default user-data roots: `~/.config/stickman-tutor` on Linux and `~/Library/Application Support/stickman-tutor` on macOS. Electron's `app.getPath('userData')` is authoritative.

| Path under user data | Contents and retention |
| --- | --- |
| `kit-library.json` | Kit lessons that played well ([kitlib.js](../../brain/kitlib.js), D-032): watched to the end, at least 3 kit steps, and no step that failed, warned about a missing object or lost code lines (`kitKeepable`, UI review R-3): question, its content words, depth, audience level, kit code version and script; up to 300; replayed for the same question in other words. Cleared with Settings → Clear saved explanations. |
| `cache/` | Generated scripts and associated metadata/pictures, including real pictures as data URLs (about 100 to 400 KB each) with their credit; up to 400 files; used for repeats and My lessons. Picture and photo lines that never got an image are left out. A 3D part that was rebuilt after a failure is stored with its fixed code. The cache key includes the system prompt's version, which differs per answer form (quick, board, auto) and per picture/photo setting, so a cached lesson replays only for the same form |
| `usage.jsonl` | Request timing, usage, estimated cost, success/cache status, the Codex lesson transport (`app-server` or `exec`), `kit: true` for kit lessons (D-032), `qtype` (the question's type) and, when a Low kit lesson ran on Medium, `tier` with `chosenTier` (D-036), and for whiteboard lessons a `check` quality summary from `brain/lessoncheck.js` (score, scenes, talk, change, reveals, rebuilt, moods, meActs, flag count, and the unscored longSays, remade, unused and echoes), and `textChars`, the visible characters the model wrote (compare with output tokens to see how much was hidden thinking). Real pictures log `kind: photo` with found, tries, the Commons page, parts found, time and cost. Drawn pictures (`kind: picture`), AI-built 3D models (`kind: model3d`, with `what` = the model id and `make` = what was asked for, first 120 characters) and re-asks for a 3D part that failed to build (`kind: model3d-fix`, `what` = `<model>.<part>`) are logged as soon as their own call ends, so a lesson stopped early still records them (`cancelled: true`; a call stopped before it finished reports no tokens or cost). The terminal also prints a readable `[cost] 3D model …` line for each model and part re-ask. Settings → AI and cost → Usage ([usage.js](../../brain/usage.js), shown as "answers") counts only lessons as lessons: picture, photo, `model3d` and `model3d-fix` rows are parts of the lesson logged after them (their cost goes into that lesson's average). **Quiz me** logs `kind: quiz`: its cost counts, it is not an answer |
| `guide-window` | Guidance ([D-030](../../history.md#d-030--guidance-sends-only-the-one-window-the-user-picked)): the desktop portal's restore token for the one window the user picked (mode 0600). Deleted when sharing or finding that window fails, so the picker shows again. Guidance steps are logged in `usage.jsonl` as `kind: guide` |
| `guide.log` | Guidance: what the last guide did (window sharing steps, where the window was found, each step's reply, why it ended). This computer only, mode 0600, replaced at each guide |
| Local storage `sticky.pins` | **Pin it** notes ([pins.js](../../renderer/pins.js)): up to 5, each the pinned text (240 characters at most), the question it came from and its place on the screen. Kept in the overlay's local storage in the data folder until the user unpins them |
| `missing.jsonl` | Unknown actions/icons/quotes encountered during playback |
| `memory.json` | Left over from the learning profile removed in D-043. No longer read or written; its presence only marks someone who used Sticky before. Safe to delete |
| `history/history.sqlite` | Up to 30, 100 or 300 desktop threads (Settings → Memory, `historyLimit`; the oldest goes when full). Every question from the moment it is asked, its status (answered, stopped, failed), the whole answer script and short summaries, and the text that was selected, attached or read from a link, split into passages (up to 200,000 characters per source, 20 sources per thread), unencrypted. No screenshots. The answer card's history list deletes a conversation with its text, also from an old `threads.json`; it also removes the saved lessons made only for it (I-110). A damaged file is renamed `.damaged-<time>`, not deleted |
| `threads.json` | Written by earlier versions; imported into the history database once and left in place |
| `hear/` | Downloaded Whisper small model cache (about 490 MB), used when `talk` is on. Recordings are never stored |
| `models/` | The 3D model library ([modellib.js](../../brain/modellib.js)): the code of AI-built models that passed the free checks, one JSON file each (about 15 to 60 KB), up to 200, least used removed first. Replayed by later lessons that ask for the same thing. Emptied by "Forget saved explanations". |

Outside user data, turning `talk` on on Linux writes `~/.local/share/applications/stickman-tutor.desktop` (hidden, `NoDisplay=true`): the GlobalShortcuts portal identifies the app by it. GNOME remembers the allowed shortcut; it can be changed or removed in GNOME Settings → Keyboard → Shortcuts. The app's own keys (Ctrl+Alt+Space, C, E, Q) are bound the same way on Wayland at every start, under `stickman-tutor-keys.desktop` (I-253). The Esc key for stopping lessons and guides binds under a second hidden file, `stickman-tutor-esc.desktop`, because GNOME keeps one shortcut list per app and a second bind under the same app replaced the first (I-151).

Settings → Memory holds an explanation of desktop conversations and their limits, and **Clear saved explanations** (lesson cache only).

A temporary chat (chat, "Temporary chat") keeps its thread in memory only and is gone when switched off or when the app quits; it writes no history or lesson. 

Memory and threads are local files, but selected audience facts and thread summaries are included in relevant Claude requests. Local storage does not mean no content is sent to Claude. Cached scripts and conversation summaries may contain user-provided content.

A follow-up with no content of its own can also carry up to about 1,100 tokens of the saved text, chosen locally ([retrieval.js](../../brain/retrieval.js)); rewording requests carry none. The thread note is held near 1,250 estimated tokens ([note.js](../../brain/note.js)): newest turns in full, older ones shortened without an AI call. The last circled image is held in memory, never in the history database, until another circle, deletion of its conversation or quitting; it is sent again only when "Previous circle" is switched on, or on Retry of a circle question. A full captured desktop image is dropped after cropping.

[threads.js](../../brain/threads.js) owns the schema of saved conversations.

The overlay's resting spot is not persisted across restarts. Clearing cached explanations (which also empties `models/`) does not mean clearing all memory, thread, or usage files.

## Test isolation

`--shot` prevents settings saves and uses a temporary history file unless an explicit `SHOT_THREADS` path is supplied. It can still read existing settings, use the cache, and write logs. For fully isolated renderer captures use [capture-docs.js](../../tools/capture-docs.js), which stubs IPC and never starts the brain.
