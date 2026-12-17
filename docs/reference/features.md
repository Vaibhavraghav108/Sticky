# Features

Every feature Sticky has, what was removed, and what is only planned. **Check here before starting new work:** if a feature is listed, improve it instead of building it again, and if it is under Removed, read its decision before bringing it back.

This is an index. How each feature behaves lives in [product design](../explanation/product-design.md) and [settings and data](settings-and-data.md); open bugs and planned work live in [issues.md](../../issues.md). Update this page in the same task that adds, removes or verifies a feature.

**Status words:** *verified* = a team member confirmed it in the app; *awaiting* = built and checked by tests or replays, not yet confirmed by a person; *partial* = some cases confirmed. **Platforms** lists where a person or a recorded check saw it work: L = Linux, M = macOS, W = Windows. A platform not listed has not been checked there. Inventory taken 2026-12-12 from the docs and issues; statuses are only as current as those records.

## Asking

| Feature | What it does | Status | Platforms | Code / record |
| --- | --- | --- | --- | --- |
| Starter questions | The empty card offers three clickable questions ("Try:"), picked at random | implemented, awaiting owner verification (2026-12-15) | L | [chat.js](../../renderer/chat.js) `STARTERS` |
| Answer card | One card beside the stickman: ask, the answer, step bar, sources, chips (Show me, Simpler, Example, Copy) | awaiting (D-036, I-186) | L; W (a live answer, 2026-12-12) | [chat.js](../../renderer/chat.js), [notes.js](../../renderer/notes.js) |
| Picture it | A chip after a drawing that had no picture of its own: the same answer drawn again around the AI's own coloured picture, explained part by part on it (about $0.05) | implemented, awaiting owner verification (2026-12-17) | L (live, hidden display) | [chat.js](../../renderer/chat.js), [notes.js](../../renderer/notes.js) `pictureItQuestion`, [index.js](../../brain/index.js) `ownPicture` |
| Written answers first | The answer text, shaped by the question type (define, how, compare, page, solve) | awaiting (D-034, D-039) | L, W | [qtype.js](../../brain/qtype.js), [prompt.js](../../brain/prompt.js) |
| Notebook look | Dotted paper, highlighter, hand-font headings, sticky-note tip; light and dark | awaiting (I-239) | L | [chat.css](../../renderer/chat.css) |
| Earlier answers pager | ‹ 2 of 3 › and Alt+← / Alt+→ through this conversation's answers | awaiting (I-242) | L | [chat.js](../../renderer/chat.js) |
| Esc one layer per press | Closes the top layer, then what plays, then the card | awaiting on L (I-241); W verified 2026-12-12 (Aditya) | L, W | [app.js](../../renderer/app.js) `escapeAll` |
| Selected / copied text | New selection or copy is attached to the next question | verified (older) | L; M needs Accessibility | [main.js](../../main.js) `pollOnce` |
| Open or drop a file / URL / PDF | Explain the content of a file, link or dropped text | verified (older) | L | [context.js](../../brain/context.js) |
| Circle | Draw around part of the screen; only that crop is sent; marks and notes on the page | verified (older; D-015, D-016); W 2026-12-12 (Aditya) | L, M, W | [screen.js](../../renderer/screen.js) |
| Glide to ask | Hold Ctrl+Alt+V, glide over a region, speak; the trail's box is sent | verified 2026-12-07 | L | [glide.js](../../renderer/glide.js), [tracker](../working/glide-ask.md) |
| Screenshots | A new screenshot shows as a thumbnail; opens on click; sent only when asked about | awaiting on L (I-243); W verified 2026-12-12 (Aditya) | L, W | [main.js](../../main.js) `startScreenshotWatch` |
| Guidance | **Guide** toggle: step-by-step help in one window the user shares | verified on Linux (guidance, 2026-12-07); Guide toggle awaiting (I-244); Windows and macOS built 2026-12-17 for 0.2.1, awaiting owner check (I-273) | L; W and M not yet tried (window picker and capture tested on Linux X11 only) | [guide.js](../../renderer/guide.js), [guidance.js](../../brain/guidance.js), D-030 |
| Hold-to-talk | Hold Ctrl+Alt+V, ask out loud; Whisper runs locally | partial (I-122); W verified 2026-12-12 (Aditya) | L, W | [talk.js](../../renderer/talk.js), [speech.js](../../brain/speech.js), D-028 |
| Threads and follow-ups | Follow-ups get earlier turns' summaries and matching source parts | verified (older) | L | [threads.js](../../brain/threads.js), [tracker](../working/short-term-memory.md) |
| History drawer | This chat / All chats: search, reopen, rename, delete; Temporary chat | awaiting (D-026, D-027) | L, M | [chat.js](../../renderer/chat.js) |
| Quiz me | Chip on an answer: three multiple-choice questions about it, one at a time, with a score | awaiting (release 0.2.0) | W (canned questions, test) | [quiz.js](../../brain/quiz.js), [chat.js](../../renderer/chat.js) `startQuiz` |
| Pin it | Chip on an answer: its first line (or the selected text) stays on the desktop as a sticky note; up to 5; drag, × | awaiting (release 0.2.0) | W (test) | [pins.js](../../renderer/pins.js) |
| Copy menu | Copy → Text, Answer as a picture, and when shown Drawing, 3D model, Photo, as pictures on the clipboard | awaiting (release 0.2.0); text and answer picture checked by test | W | [chat.js](../../renderer/chat.js) `copyAs`, [main.js](../../main.js) `copy-image` |
| Recap | Menu → What did I learn this week?; typed "what did I learn today / recap my week" works too; answered from saved chats | awaiting (release 0.2.0) | W (unit tests only) | [threads.js](../../brain/threads.js) `episodes` |
| Two AI providers | Claude Code or Codex CLI, chosen in Settings → AI; Low/Medium/High model | verified (older; D-013, D-014); Windows CLI start fixed I-245 | L, M, W | [providers.js](../../brain/providers.js) |
| API keys (Anthropic, OpenAI, Gemini) | No CLI: paste your own API key in Settings → AI; checked, saved encrypted, Low/Medium/High pick that company's models (D-044) | implemented, awaiting owner verification (I-260); not checked with a real key | L | [apikeys.js](../../brain/apikeys.js) |
| Other endpoint (OpenAI-compatible) | Settings → AI: pick OmniRoute, OpenRouter, OpenCode Zen or any URL, paste the key; model optional (the service's auto model, or a model or OmniRoute combo name); one model for every tier | implemented, awaiting owner verification (I-262); not checked with a real service | L (fake endpoint) | [custom-api.js](../../brain/custom-api.js) |
| Install a CLI from Settings | One-click install and login of Claude Code or Codex | verified on L (older); W Codex fix awaiting (I-246) | L | [providers.js](../../brain/providers.js) |
| First-run AI setup | No AI ready at start: Settings opens on AI with setup steps; switches to the other AI if only it is ready | screen verified 2026-12-12 (Aditya); full install untested (I-248) | W | [main.js](../../main.js) `checkAiSetup` |

## Drawing and showing

| Feature | What it does | Status | Platforms | Code / record |
| --- | --- | --- | --- | --- |
| Kit drawings (Show me) | Claude draws with the animation kit in a patch beside the card, step by step | verified 2026-12-09 (D-032, I-152); later changes awaiting, incl. staggered entrances, draw-on boxes and text, packet trails (2026-12-16); any icon kind from the app's 4,600 line icons, and the prompt says so (2026-12-17); prompt k2: own drawings for physical setups, pictures for history scenes, unused pictures stopped, ring labels and edge parts kept in frame (2026-12-17, I-274 to I-280); prompt k3: a machine drawn as the machine, spread on a map; formulas and pictures made second in a step appear; custom drawings and arrow labels kept in frame (2026-12-17, I-282 to I-284); `K.diagram` auto-layout with dagre, not yet in the prompt (2026-12-17) | L | [renderer/kit/](../../renderer/kit/), [kitcard.js](../../renderer/engine/kitcard.js) |
| Step bar and pacing | Previous/next, pause, I don't get it, Slower, Wait for me | awaiting (I-234) | L | [lesson-controls.js](../../renderer/lesson-controls.js) |
| Fits the learner's age | A child, teen or older adult named in the question ("I'm 8", "class 4", "my grandma") gets words and a drawing pace for that age; nothing is stored | implemented, awaiting owner verification (D-045, 2026-12-16) | L (tests and off-screen renders only) | [audience.js](../../brain/audience.js) `ageOf`, [kit.js](../../renderer/kit/kit.js) `K._style` |
| Narration in bubbles | The stickman says each step in his own words | awaiting (D-040, I-233) | L | [prompt.js](../../brain/prompt.js) |
| Engine whiteboard lessons | Scripted lessons on a movable whiteboard (old path; still used as a fallback) | verified (older) | L, M | [renderer/engine/](../../renderer/engine/), [scripts reference](scripts.md) |
| Maths formulas | `K.math` TeX in drawings via MathJax | awaiting (I-162, D-033) | L | [mathsvg.js](../../brain/mathsvg.js) |
| Real pictures | Photos and diagrams from Commons, Wikipedia, Openverse, NASA, parts ringed | awaiting (I-189, I-240; D-018, D-037) | L | [photo.js](../../brain/photo.js) |
| Own SVG pictures | The AI draws a coloured picture whose parts appear one by one | verified (older) | L | [index.js](../../brain/index.js) `drawPicture` |
| 3D models | AI-built three.js models in a sandbox; drag, zoom, cutaway; kept in a model library | awaiting (I-80, I-83, I-121, I-237); W verified 2026-12-12 (Aditya) | L, W | [card3d.js](../../renderer/engine/card3d.js), [modellib.js](../../brain/modellib.js), D-017, D-019, D-021 |
| My lessons | Replay saved lessons with no new AI call; kit library reuses watched lessons | verified (older) | L | [lessons.js](../../renderer/lessons.js), [kitlib.js](../../brain/kitlib.js) |
| Demos | Right-click → Try a demo (DNS, recursion), no AI call | verified (older) | L, M | [demos.js](../../renderer/demos.js) |

## The stickman

| Feature | What it does | Status | Platforms | Code / record |
| --- | --- | --- | --- | --- |
| Procedural stickman | Original character with poses, moods, face, beats while talking | verified (older; D-001) | L, M, W | [stickman.js](../../renderer/engine/stickman.js) |
| Idle life | Lively / calm / still idle acts, no AI | verified (older) | L | [idle.js](../../renderer/idle.js) |
| Drag and throw | Slow drag places; fast release throws with tumble and bounce | verified (older; D-007) | L | [throw.js](../../renderer/throw.js) |
| Runs to lessons | Runs to the card or board and back; no camera following | verified (older) | L | [app.js](../../renderer/app.js) |
| Size, colour, theme | Settings → Stickman | verified (older) | L | [settings.js](../../renderer/settings.js) |

## App and install

| Feature | What it does | Status | Platforms | Code / record |
| --- | --- | --- | --- | --- |
| Global shortcuts | Ctrl+Alt+Space ask, E explain, C circle, Q quit (Cmd+Option on macOS) | verified (older) | L, M; W Q not checked | [main.js](../../main.js) |
| Right-click menu | Ask, Circle, Explain, Open a file, My lessons, demos, Settings, Quit | verified (older) | L, M, W | [main.js](../../main.js) `buildMenuTemplate` |
| Tray / menu bar icon | macOS menu bar icon; Windows tray icon (2026-12-12) | verified (M older; W 2026-12-12) | M, W | [main.js](../../main.js) `createTray` |
| Installers | Windows setup .exe, macOS .dmg, Linux AppImage and .deb, built with electron-builder | W verified 2026-12-12 (Aditya); M, L awaiting (D-041) | W | [package.json](../../package.json) `build`, [release how-to](../how-to/release.md) |
| Auto-update | Installed copies check GitHub releases; Windows and AppImage download and install on quit, macOS and deb point to the release page; Settings → AI and cost → Check for updates | awaiting (D-042, I-249); download checked on W with a local feed | W (local feed only) | [updater.js](../../brain/updater.js), [release how-to](../how-to/release.md#updates) |
| Start with my computer | Settings → Stickman switch; installed app only | awaiting (release 0.2.0); switch checked greyed out under `npm start` | W | [autostart.js](../../brain/autostart.js) |
| What's new | First start of a newer version: the stickman says its lines from data/whats-new.json | awaiting (release 0.2.0) | W (shot run) | [whatsnew.js](../../brain/whatsnew.js) |
| Logo | The stickman waving on a saffron tile; tray uses his face | verified 2026-12-12 (Aditya) | W | [tools/build-logo.mjs](../../tools/build-logo.mjs), [assets/logo.svg](../../assets/logo.svg) |
| Usage log | Per-request cost and timing, shown in Settings → AI and cost | verified (older) | L | [usage.js](../../brain/usage.js) |

## Removed: do not rebuild without the team agreeing

| Feature | Removed | Why / decision |
| --- | --- | --- |
| Visiting friend and two-player games; macOS window climbing | 2026-12-11 | No learning value ([D-035](../../history.md#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth)) |
| Spoken voice (Kokoro text-to-speech) | 2026-12-11 | Focus and licence risk; hold-to-talk stays (D-035) |
| PDF reader window | 2026-12-11 | Separate rendering path; PDFs still open through Open a file (D-035) |
| Growth (lesson journal, learned moves, pace) | 2026-12-11 | Prompt cost, little value (D-035) |
| Browser extension and page scrolling | 2026-11 | Replaced by desktop Circle ([D-008](../../history.md#d-008--desktop-circle-replaces-the-browser-extension)) |
| Automatic camera following, ragdolls, mouse fights, flying home, sounds/music | 2026-11 | Owner disliked them ([D-007](../../history.md#d-007--companion-motion-and-feature-removals)) |
| Learning profile (per-field levels, About you, first-run questions, "Memory updated" chips, Too simple / Too hard) | 2026-12-13 | Owner: no need for it ([D-043](../../history.md#d-043--no-learning-profile)) |
| Separate ask box, notes panel, floating lesson bar | 2026-12-11 | Replaced by the answer card (D-036) |

## Planned, not built

See [issues.md → Planned work](../../issues.md#planned-work) for the full list. The main ones:

- General control of other apps (I-55, D-011): scope and permissions must be designed first.
- Automatic diagram layout for kit drawings (I-163).
- 2D drawing functions in a sandbox (I-48).
- A real code execution tracer (I-52).
- Release work: signing, notarization, privacy and terms review (I-54).
- Platform checks still owed (I-56): settings, global Esc, capture permissions, multi-monitor and most of Windows.
