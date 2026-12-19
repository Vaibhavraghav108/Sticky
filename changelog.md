# Task changelog

Every task producing a lasting result belongs here: code, docs, or useful investigation findings. Skip routine Q&A/status checks. Major decisions get a summary here and full reasoning in [history.md](history.md). New entries use timestamps with timezone; historical imports retain only known dates.

## 2026-12-20T00:04:45+05:30 — Product Hunt badge in the README

Result (done at the owner's request, Chinmay; awaiting their check). The [README](README.md) links to Sticky's Product Hunt page. The page is not public until the launch goes live.

Verification on macOS: the badge image URL returned 200. The page link and the rendering on GitHub were not checked.

## 2026-12-20T00:02:10+05:30 — MIT license

Result (done at the owner's request, Chinmay; pushed directly to main at their request). Added [LICENSE](LICENSE) (MIT), the `license` field in `package.json` and `package-lock.json`, and a License section in the [README](README.md). Third-party assets keep their own licenses.

Verification on macOS, 2026-12-20: `package.json` and `package-lock.json` parse. No app code changed, so no app checks ran.

## 2026-12-19T18:27:50+05:30 — README plays the walkthrough from a GitHub upload

Result (done at the owner's request, 2026-12-19). GitHub does not play video files stored in a repository, at any size. The owner uploaded the 720p walkthrough through the GitHub editor (`5cb4e83`), so the [README](README.md#watch-the-2-minute-walkthrough) now shows a player. The repository copy `docs/videos/sticky-walkthrough-2min.mp4` and its poster `docs/images/readme-video.jpg` are removed, so links to them in the three entries below no longer resolve. The files remain in Git history. [Image notes](docs/images/README.md) are updated.

Verification on Linux, 2026-12-19. No README or doc outside this changelog links to the removed files. The owner confirmed the upload on GitHub; playback was not checked from here.

## 2026-12-19T18:22:43+05:30 — README video plays on GitHub; four key images back

Result (done at the owner's request, 2026-12-19; awaiting their check on GitHub). GitHub would not play the 17.6 MB 1080p video ("too big"), so [the video](docs/videos/sticky-walkthrough-2min.mp4) is replaced by a 720p copy of 9.0 MB (H.264 at 520 kb/s, AAC at 64 kb/s, two-pass) under GitHub's 10 MB viewer limit. The full 1080p master stays local in `shots/sticky-2min/`. The [README](README.md) shows four images again: the hero, the Circle and 3D GIFs and Guide ([notes](docs/images/README.md)).

Verification on Linux, 2026-12-19. ffprobe reports 1280 × 720, 120.0 s, H.264 and AAC (sha256 `41e4009e…`). Checked a frame at 20 s by eye: the text is sharp. All README image paths exist. Not yet checked that GitHub plays it.

## 2026-12-19T18:21:17+05:30 — Shorter README with the video and no screenshots

Result (done at the owner's request, 2026-12-19; awaiting their review on GitHub). The [README](README.md) no longer shows the ten screenshots and GIFs. It now has the 2-minute video, a feature table, install steps, shortcuts, privacy, run-from-source steps and contributor links. The image files stay in `docs/images/`, and [their notes](docs/images/README.md) say they are no longer shown in the README. Claims were carried over from the old README and checked against [features](docs/reference/features.md); "Picture it" and OpenAI-compatible endpoints were added from that page.

Verification on Linux, 2026-12-19. Every local link and image path in the README points at an existing file. Not yet seen rendered on GitHub.

## 2026-12-19T18:13:17+05:30 — 2-minute walkthrough video in the README

Result (awaiting owner verification). The [README](README.md#watch-sticky-in-2-minutes) has a new **Watch Sticky in 2 minutes** section under the hero image. A poster frame with a play button opens the [2-minute walkthrough](docs/videos/sticky-walkthrough-2min.mp4), which is now committed to the repo (17.6 MB) because `shots/` is not tracked. The [poster](docs/images/readme-video.jpg) is the video's title frame at 2 s. GitHub plays a committed mp4 in its file viewer, but only plays video inline in a README when it was uploaded through the GitHub website.

Verification on Linux, 2026-12-19. The committed file matches `shots/sticky-2min/Sticky-Walkthrough-2min.mp4` byte for byte (sha256 `98ab6096…`). ffprobe reports H.264 at 1920 × 1080 and 30 fps with AAC audio, 120.0 s long. Checked the poster frame by eye. The README has not yet been checked on GitHub.

## 2026-12-19T00:01:21+05:30 — Sticky 2:55 walkthrough export

Result (exported locally, awaiting owner verification). The [walkthrough master](shots/sticky-walkthrough-175/Sticky-Walkthrough-2m55.mp4) follows the fridge question through Sticky’s written answer, live drawing and follow-up. It combines new Linux X11 renderer footage with the supplied narration and music. The capture uses sample data, with labeled Glide and Guide demonstrations. The [export notes](docs/working/sticky-walkthrough.md#local-export) record the missing mic take and the scope of the Guide demonstration.

Verification on Linux, 2026-12-19. The export decoded end to end at 1920 × 1080 and 30 fps with 5,250 frames over 175 seconds, eight chapter markers, and 38 caption cues. Frame scans found no black or blank frames. Audio measured −16.0 LUFS integrated and −1.4 dBTP. Reviewed frames across the edit and checked the revised pickup shots in the final export.

## 2026-12-18T23:39:28+05:30 — Sticky 2:55 walkthrough edit and sound guide

Result (edit package ready for review; export pending current-build footage and CTA approval). The [walkthrough plan](docs/working/sticky-walkthrough.md) times the fridge opening, Circle-to-arrow match cut and jet-engine reveal. It includes the final narration, capture list, English SRT and viewer chapter notes. A 2:55 reference narration and original instrumental bed are mixed under `shots/sticky-walkthrough-175/`, with separate WAV stems and a clear slot for the Glide question.

Verification on Linux, 2026-12-18. Checked 29 contiguous edit rows across eight chapters, 39 captions against the narration and mic cue, and coverage for all 19 capture IDs. Both audio stems run 175 seconds. The stereo AAC guide decoded in full and measured −16.2 LUFS. Current-build takes, CTA and the muted and sound-on video reviews are pending.

## 2026-12-17T23:48:00+05:30 — Tests no longer leave `\tmp\sticky-wd-test-…` folders in the repo (I-288)

Result (fixed; owner Vaibhav asked to commit, 2026-12-17): [workdir.test.mjs](brain/workdir.test.mjs) runs its two Windows cases inside a throwaway temp folder, so the Windows-style path that `path.win32` makes off Windows is created and removed there, not in the folder the tests ran from. The 32 empty folders left in the repo root were removed (`rmdir`, empty folders only).

Verification: 2026-12-17, Linux. `node --test brain/workdir.test.mjs` 5 passed; `npm test` 294 passed, 1 skipped; no `\tmp*` folder in the repo afterwards. Not checked: Windows and macOS (macOS had the same leftover; Windows never did, its path is absolute there).

## 2026-12-17T23:25:00+05:30 — Picture it: draw the answer again around the AI's own picture

Result (implemented, awaiting owner verification; owner Vaibhav: if the learner did not understand the kit lesson, a button so Claude draws its own picture and explains again). A new **Picture it** chip shows after a drawing has played. It asks the same question again as a new drawing that must use the AI's own coloured picture and teach the answer again on it, part by part.
- [index.html](renderer/index.html), [chat.js](renderer/chat.js): the `pictureit` chip, shown only after a drawing (`controls.drawn()`) that had no picture of its own (`runner.kitSvgAll` has no picture head), not for a one-line answer. The owner's first try (butterfly, 2026-12-17) showed why: Show me already drew the life-cycle picture, and Picture it drew the same picture and stages again for $0.055.
- [app.js](renderer/app.js) `pictureIt`, [notes.js](renderer/notes.js) `pictureItQuestion`: "Show me this as a picture: …", the answer lines kept (`nextKeepNotes`), sent with `animate` and `ownPicture`.
- [index.js](brain/index.js): `ownPicture` on a kit lesson allows one picture whatever the model slider (Low too; two on High), not for mid-lesson questions; [prompt.js](brain/prompt.js) `buildKitMessage` adds `PICTURE ASKED` (one picture line, of the real thing or an everyday scene for an idea; step 1 sets the scene while it is drawn; the answer taught again on it), ahead of the rules on when to use a picture. The kit prompt itself is unchanged (no new version).
- Test runs: `SHOT_SEQ` has a `{"chip":"<data-act>"}` step, `"look":true` to only log whether it is shown ([testing guide](docs/how-to/testing.md)).

Verification: 2026-12-17, Linux. `npm test` 294 passed, 1 skipped (new: `pictureItQuestion`, `PICTURE ASKED` only with a picture allowed). Live on the hidden display (`SHOT_SEQ`: "How does a fridge keep food cold? Draw it", wait, the chip): the chip was shown and clicked, the picture came in 16.6 s ($0.028), and a 7-step lesson showed a coloured fridge (cabinet, shelves, compressor, back coils, valve) part by part with the refrigerant loop, heat in and out, and a gas temperature meter. Seen: the picture is small in its frame and the lesson had no title. Replays without an AI call (`SHOT_SCRIPT`, `SHOT_SEQ` with `look`): after the saved honey lesson with its own picture the chip is hidden; after the saved jet lesson with none it is shown. The owner's own butterfly run in the real app (2026-12-17, Linux): Show me and Picture it both worked, each with its picture (19.7 s and 18.8 s), before the chip was hidden after a drawing with a picture. The owner (Vaibhav) asked to commit on 2026-12-17 after trying it; the Windows and macOS checks are listed in the [answer-card handoff](docs/working/answer-card.md#handoff). Not checked: the owner's own click in the real app; a topic with no real look.

## 2026-12-17T22:55:00+05:30 — Ten hard questions as kit lessons: kit fixes, kit prompt k3, memory measured (I-282 to I-287)

Result (awaiting owner verification; owner Vaibhav asked to test ten hard questions and improve Sticky). Ten questions ran live as kit lessons (sky colour, rainbow, two tides, Black Death, honey, chrysalis, HTTPS, jet engine, black-hole time, Fourier transform): all played to the end with no step failures. Strong: tides (real bulges, the viewer passing both), Fourier (wave, test wave, products, totals, spectrum peaks at 2 and 5), honey (a drawn picture part by part). Found and fixed:
- [kit.js](renderer/kit/kit.js): a `K.math` or `K.picture` made after other parts in a step never appeared (I-282); the camera now frames `K.custom` drawings by what they draw (only the part on the canvas; a near-full-canvas backdrop is not framed) and counts an arrow's label (I-283).
- Kit prompt k3 ([prompt.js](brain/prompt.js), [kit-spec.md](renderer/kit/kit-spec.md); versions `k3-`, `ks3-`): a machine is drawn as the machine from step 1 with its parts in their real places (its own rule; the first wording still gave the owner's fridge four boxes), spread and travel on a map in time order, far-off bodies outside what their light crosses, never call `K.lesson` (I-284).
- [iconlib.js](renderer/engine/iconlib.js): hive, rat, flea, continents, plague and disease find real icons; "europe" no longer finds the CE mark (I-284). This also changes engine lessons.
- Mid-lesson questions get no own picture (I-287): a detour is over before the picture arrives, so its frame stood empty (the owner's "better svgs" follow-up to a Wi-Fi drawing).
- Open: a real map part (I-286); Whisper keeps about 1.5 GB loaded while voice input is on (I-285).

Memory (2026-12-17, Linux, proportional memory over all Sticky processes): voice on 2.07 GB (main process 1.84 GB); voice off 320 to 370 MB idle and 300 to 430 MB during a kit lesson.

Verification: 2026-12-17, Linux. `npm test` 293 passed, 1 skipped (macOS-only); `iconlib.test.mjs` has the new words. Live runs on the hidden display (`SHOT_ASK`, `SHOT_TIER=smart`, `SHOT_ANSWER=board`, a fresh settings folder each, Claude Code with Sonnet): ten questions on k2, then sky, rainbow, Black Death, honey and jet on k3, then the fridge twice and the car engine on the final wording, then the owner's Wi-Fi drawing with a typed follow-up twice (`SHOT_SEQ`, before and after I-287); 28 calls, about $0.62 in all. Replays of the saved lessons (`SHOT_SCRIPT`) after each kit fix: rainbow (formula, no warning), tides, sunset and jet (nothing cut off). Not checked: the owner's own run of these questions in the real app; macOS and Windows.

## 2026-12-17T21:00:00+05:30 — Guide mode for Windows and macOS (I-273), for 0.2.1

Result (implemented, awaiting owner verification; not in 0.2.0): guide mode can share one window on Windows and macOS. Sticky shows its own window picker (other apps' windows, never its own), streams the chosen window in a hidden sandboxed page, and detects typing, taps and scrolls with a JavaScript port of the Linux change detector. The choice is remembered while that window exists. macOS asks for Screen Recording and says where to turn it on. Linux is unchanged.

Verification: 2026-12-17, Linux. `npm test` 283 passed, 1 skipped (macOS-only). Real capture of a test window with Chromium's X11 capturer: frame size and colours right, typing detected at the field, no caret-blink events, share ended when the window closed. Detector output equal to `changegrid.py` on 60 random frames (apart from the order of equal-sized boxes). Picker and the existing fake guide seen in shot runs. Not checked: Windows, macOS, a whole guide with the AI.

## 2026-12-17T20:00:00+05:30 — K.diagram: the kit lays out parts and links itself (dagre)

Result (trial, awaiting owner verification and the team's agreement on the dependency, [AGENTS.md](AGENTS.md) working rule 7; owner Vaibhav asked to try it). Kit lessons place every part by hand, and crowding and crossing are the bench judge's most common complaint (I-169).
- New dependency `@dagrejs/dagre` 3.1.5 (MIT; one self-contained 51 KB browser file; with `@dagrejs/graphlib`, MIT). [main.js](main.js) `sandbox-sources` puts it in front of the kit text, wrapped to set `window.dagre`, so it runs only inside the kit card's sandbox.
- [kit.js](renderer/kit/kit.js) `K.diagram(parts, links, opts)`: the lesson names the parts and which leads to which; boxes are sized to their words, dagre places them in ranks, the direction (left to right or top to bottom) is the one that lets them be bigger, links back to an earlier part become dashed return arrows, and arrows bend only to go round a part. The parts are ordinary `K.box` and `K.arrow` nodes (draw-on, staggered entrance, glow, packets, auto-fit). `hidden` with `next()` reveals rank by rank; `part`, `link`, `at`, `light`, `flow`, `ranks`. Without dagre a simple layered layout is used. `K.clear({ keep: [diagram] })` keeps its parts.
- Not in the prompt: documented in [kit-explainers.md](renderer/kit/kit-explainers.md), like the other explainer parts that lowered judge scores when added (I-161, I-166). Claude cannot use it until a bench round says it helps.
- [kit-check-lesson.js](tools/kit-check-lesson.js) has a diagram step and loads dagre as the app does.

Verification: 2026-12-17, Linux, off-screen Electron only (no app window, no AI call). Five hand-written diagrams (court case with a branch and a merge, photosynthesis with labelled links, the water cycle with a loop, a company chart, a rank-by-rank reveal with a packet and a kept clear) rendered with no errors, no overlaps and no crossings, and with the fallback layout without dagre. The real [kitcard.html](renderer/kitcard.html) in a `sandbox="allow-scripts"` frame, given the same wrapped text as `main.js`, reported `window.dagre` present and played the step with no warning. The every-part kit lesson ran to the end with 0 warnings (29.2 s). `npm test` 286 passed. Not checked: the running app, a live AI lesson, macOS, Windows, the installer build.

## 2026-12-17T19:15:00+05:30 — Kit drawings use the app's 4,600 line icons

Result (awaiting owner verification; owner Vaibhav: "whatever question is asked the animation kit will show the animation"). Until now the kit drew only its own 26 icons, and any other kind (castle, bread, court, crown) became a circle with two letters, so drawings outside computers and science were mostly circles. The app already had a search over about 4,600 Tabler line icons (MIT) with synonyms and tags (`findIcon` in [iconlib.js](renderer/engine/iconlib.js)), but only engine lessons used it.
- [kit.js](renderer/kit/kit.js): a kind that is not one of the kit's own asks the app for its icon through the card's host channel (`lookIcon`, `{ do: 'icon', kind, label }`), as `K.math` does, and draws the SVG paths it gets back on a pale disc at the kit's line width. This covers `K.icon` and every part that takes an icon (`K.box`, `K.chain` items…). The search comes before the alias table, so `bank`, `coin`, `school` and `shop` get their own icons instead of a database or a house. Nothing is drawn while the answer is on its way (a few ms, hidden by the entrance). With no app (the standalone check page) or no icon found: the aliases, then the lettered circle, as before.
- [screen.js](renderer/screen.js): `kitHost` answers `icon` with `findIcon(specificKind(kind, label), { lineOnly: true })`: line icons only, never the colour pictures.
- [iconlib.js](renderer/engine/iconlib.js): synonyms for words whose search found the wrong thing (scroll was a computer mouse, vote a thumbs-down, pan a zoom tool, ball yarn, question a building) or nothing (treaty, lung, singer, acid, loan, exam, election). This also changes engine lessons.
- [kit-spec.md](renderer/kit/kit-spec.md) (the prompt) is unchanged: it still lists the 26 kinds, so Claude reaches for other words only as often as before. Any kit code change gives new cache and kit-library keys, so saved kit lessons are written again.

Verification: 2026-12-17, Linux, off-screen Electron only (no app window, no AI call). `npm test` 286 passed, 3 new in [iconlib.test.mjs](renderer/engine/iconlib.test.mjs). A hand-written medieval-kingdom step rendered with the old kit (8 of 10 icons lettered circles, bank as a database), the new kit with the app's search (all 10 real icons, 0 warnings) and the new kit with no app (the same as the old kit). A spread of 79 subject words found an icon for 75. Not checked: the running app, a live AI lesson, macOS, Windows.

## 2026-12-17T18:39:03+05:30 — Kit lessons draw the real thing: kit prompt k2, labels kept in frame (I-274 to I-281)

Result (owner Vaibhav saw the before-and-after frames and asked to commit; the issues stay open until checked in the running app). A live test of 10 drawn answers found stand-in icons (a document for a plane, the sun for the Moon), boxes for history and life cycles, a physically wrong rainbow, cut-off labels and pictures paid for but never shown.
- [kit-spec.md](renderer/kit/kit-spec.md) (the kit prompt): an icon `kind` is the plain word for the thing; the app's icon search finds it among about 4,600, so no near thing stands in for it (I-274).
- [prompt.js](brain/prompt.js) `KIT_CORE`, versions `k2-`/`ks2-`: a setup whose shape or position is the lesson is drawn with `K.custom` and real geometry (I-276); own pictures also for life stages, vehicles and history scenes, and photos are no longer banned for history (I-275); no `K.picture` or `K.photo` in step 1 (I-278); ask only for a picture or photo a step shows (I-279); a step's note is hidden when the next step replaces its heading (I-280). Medium still draws one own picture a lesson (unchanged).
- [index.js](brain/index.js): once a kit script is complete, a picture or photo no step names is stopped (I-279).
- [kit.js](renderer/kit/kit.js): the auto-fit camera frames ring labels beside a photo or picture, and slides a part that is past the card's edge back in when no zoom is needed (I-277).
- [iconlib.js](renderer/engine/iconlib.js): line-icon synonyms for words with no icon of their own (bee, caterpillar, cocoon, chrysalis, peasant, lord, knight, farmer).
- [main.js](main.js): `SHOT_PICS` keeps `svgPic` on a drawn picture's pieces (I-281).

Verification: 2026-12-17, Linux, hidden Wayland display (`npm run shot`, Claude Sonnet on Medium, a fresh config each). `npm test` 286 passed. Saved honey and butterfly lessons replayed with no AI call: "Water in nectar", "Sealed honey keeps for years" and the ring label "Body" are whole (cut before). Six live questions rerun ($0.22 in all): butterfly drew an illustrated life cycle, medieval a manor picture part by part, tides two ocean bulges facing the Moon, rainbow the correct path through a drop (out at about 42°), airplane a wing cross-section and the four forces. Photosynthesis still drew boxes and icons; its unused picture was stopped at $0.000 (was about $0.056). Still seen: butterfly's "Step 1" heading stayed on after its step (I-280 is prompt only). Not checked: the I-281 replay fix, the cocoon icon in a live lesson, a bench judge round (prompt additions lowered scores before, I-166), macOS, Windows. One run per question.


## 2026-12-17T18:30:00+05:30 — Version 0.2.0 and its What's new lines

Result (awaiting owner verification): `package.json` and `package-lock.json` set to 0.2.0. [data/whats-new.json](data/whats-new.json) has its third line, "New under answers: Quiz me, and Pin it." ([release tracker](docs/working/release-0.2.0.md) row 3).

Verification: 2026-12-17, Linux. `SHOT_IDLE=1 SHOT_WHATSNEW=0.2.0 npm run shot`: all three lines shown in turn, each a two-line bubble. `npm test` passed. Not checked: an installed upgrade from 0.1.1.

## 2026-12-17T17:00:00+05:30 — Launch-day fixes: username kept from the AI (I-1), dependency audit (I-63)

Result (awaiting owner verification):
- I-1: the AI CLIs now run in a folder whose path does not name the user ([workdir.js](brain/workdir.js)); the CLI shows that path to the model. Windows uses `C:\ProgramData\Sticky\w-…`, locked to the user.
- I-63: non-breaking dependency updates, a `semver` override for electron-updater, and `tar` left out of the installers. Moderate findings gone; `sharp` remains, not reachable from Sticky's use (speech only).
- Not changed today: `safeStorage.decryptString` is deprecated but still works in Electron 45; moving to the async form is a follow-up.

Verification: 2026-12-17, Linux. `npm test` 283 passed (5 new in [workdir.test.mjs](brain/workdir.test.mjs)); `npm run shot` launched and played a lesson. A Claude Code probe with Sticky's flags showed the working directory in the model's context. Not checked: Windows or macOS, a real question after the change, an installer build.

## 2026-12-17T12:00:00+05:30 — Production hardening (I-272) and Astryx name removed

Result (awaiting owner verification):
- I-272: an agent worktree staged as a submodule was unstaged and `.claude/worktrees/` is ignored. `guardOverlay` in [main.js](main.js) stops the overlay navigating or opening windows (web links open in the browser) and reloads a crashed renderer at most 3 times a minute. Main logs unhandled rejections and exceptions instead of quitting.
- Astryx removed: it was never a dependency, only a copied token file. `renderer/astryx-tokens.css` is now our own [renderer/theme.css](renderer/theme.css) with the same variables, so the look is unchanged. Comments and the current docs ([product design](docs/explanation/product-design.md), [chat plan](docs/working/chat-unification-plan.md)) no longer name Astryx; past history and changelog entries are left as they were.

Verification: 2026-12-17, Linux. `npm test` 278 passed. `npm run shot` launched and played a lesson with no errors. Not checked: a real renderer crash, a clicked link, macOS, Windows, a packaged build.

## 2026-12-16T23:45:00+05:30 — QA fixes: Other endpoint URL and error text, Settings nav, DNS demo, What's new bubble, hidden-display testing

Result (fixed, awaiting owner verification; owner Vaibhav, from a QA run on this branch):
- I-264: the Other endpoint's wrong-model error now reads `Model "zzz": bad model. It offers: a, b` ([custom-api.js](brain/custom-api.js) `sentence()`).
- I-265: a pasted full `…/v1/chat/completions` or `…/v1/models` URL is trimmed back to `…/v1` ([custom-api.js](brain/custom-api.js) `parse()`).
- I-266: the Settings nav column grows to its longest label, so "Memory and history" no longer touches the cards ([settings.css](renderer/settings.css)).
- I-267: [renderer/package.json](renderer/package.json) (`"type": "module"`) stops Node's `MODULE_TYPELESS_PACKAGE_JSON` warnings in `npm test`. Only Node reads it; main.js and brain/ stay CommonJS.
- I-17: the [testing guide](docs/how-to/testing.md#renderer-and-desktop-checks) and the issue now also name Chromium's other sandbox error, `The SUID sandbox helper binary was found, but is not configured correctly`, with the same test-only `--no-sandbox` workaround.
- I-268: [test-desktop-design.js](tools/test-desktop-design.js) waits two animation frames before capturing Settings, so `design-settings.png` shows the AI tab. It also checks all four tabs: one nav width and a clear gap before the cards (I-266).
- I-269: DNS demo ([demos.js](renderer/demos.js), scene 2, script only): the note and the keeper no longer cover the phonebook rows, and the "asks" arrowhead is off the router's label.
- I-270: What's new waits for a bubble already up ("Tap me to ask!"), and the hint stays away while What's new is said ([app.js](renderer/app.js)).
- I-271: the [testing guide](docs/how-to/testing.md#window-tests-off-your-screen-linux) shows how to run window tests on a hidden Wayland display with a private session bus and a temporary config folder. `STICKY_OZONE=wayland` (opt-in) lets [start.js](tools/start.js) and [bench-render.js](tools/bench-render.js) use it; the default stays X11.

Verification: 2026-12-16, Linux.
- `npm test`: 278 passed, 0 failed, no warnings. Two of the tests are new, in [anthropic.test.mjs](brain/anthropic.test.mjs): URL trimming, and the wrong-model error against a fake local server.
- `node tools/test-moves.mjs` PASS; `npm run test:py` OK.
- On a hidden Wayland display, with a private session bus and a temporary config folder: `tools/test-desktop-design.js` (with the new per-tab nav checks), `test-answer-pager.js` and `test-card-extras.js` all PASS.
- Frames checked by eye on the hidden display: all four Settings tabs (`SHOT_SETTINGS=tab:…`), the DNS demo (`SHOT_THEME=light SHOT_DEMO=dns`), and What's new with the hint (`SHOT_IDLE=1 SHOT_WHATSNEW=0.2.0`).
- `STICKY_OZONE=wayland npm run shot` wrote frames on the hidden display.
- Not checked: a real endpoint, a packaged build, `bench-render.js` with `STICKY_OZONE=wayland`, macOS, Windows.

## 2026-12-16T22:30:00+05:30 — Gemini key fix, faster Gemini, and an "Other endpoint" provider (OmniRoute, OpenRouter, OpenCode Zen)

Result (awaiting owner verification; owner Vaibhav: "i tried pasting a key of gemini it dinit work", "i add a 3rd party api key beacuse sometimes i use omniroute"):
- I-261: a real Gemini key was refused by the app's own shape check before reaching Google. [gemini-api.js](brain/gemini-api.js) `looksLikeKey` now accepts any 20+ visible characters without spaces; Google's check decides.
- I-263: Gemini was slow (22 s before the first word on Medium, from Google's queue). Medium now thinks MINIMAL, and a Medium or High question that is overloaded or silent for 8 s goes to Gemini 3.5 Flash-Lite instead ([gemini-api.js](brain/gemini-api.js) `FIRST_WORD_MS`). Checked with a fake Gemini client only.
- I-262: Settings → AI has a fourth key row, "Other endpoint" ([custom-api.js](brain/custom-api.js), extends [D-044](history.md#d-044--the-users-own-api-key-anthropic-openai-or-gemini-instead-of-a-cli)). Pick OmniRoute, OpenRouter, OpenCode Zen or Other (type the URL), paste the key; the model is optional: OmniRoute `auto`, OpenRouter `openrouter/auto`, or a model or OmniRoute combo name, with the endpoint's model list offered after Save. Saved encrypted as `custom-endpoint.bin`; Settings shows the service and model, never the key.

Verification: 2026-12-16, Linux. `node --test brain/anthropic.test.mjs` 6 passed (one new test). A fake local OpenAI-compatible server: empty model → the model list; an unlisted combo name accepted after a 1-token test; a wrong model → a clear error with the offered models; streamed answer with an image, usage and the real model behind the combo. Not checked: a real Gemini, OmniRoute, OpenRouter or OpenCode Zen key; the Settings row in the running app; macOS, Windows.

## 2026-12-16T21:30:00+05:30 — New README with fresh screenshots and animations

Result (awaiting owner verification; owner Vaibhav: "make a good readme and push onto the github include images also"):
- [README.md](README.md) rewritten: centred logo and hero shot, why Sticky, a feature tour (ask about what you read, Circle, Show me and 3D, Quiz me, Guide, history, pins, talk, themes, AI setup), install with the CLI or API-key choice, run from source, a short code map, shortcuts, privacy and contributor links.
- Eleven new images in [docs/images/](docs/images/README.md) (`readme-*.png`, `readme-circle.gif`, `readme-3d.gif`), cut from the walkthrough capture script run against the current code with canned answers and a sample page. The old `ask.png`, `whiteboard.png` and `circle.png` stay because [site/design/DESIGN.md](site/design/DESIGN.md) and `tools/capture-docs.js` still name them.

Verification: 2026-12-16, Linux (X11, offscreen Electron, `--ignore-gpu-blocklist`); every image inspected by eye; README links and shortcuts checked against [main.js](main.js) and [features](docs/reference/features.md). Not shown: a "Show me" kit drawing, because the drawing patch captured blank offscreen. Owner has not yet reviewed the README on GitHub.

## 2026-12-16T18:15:00+05:30 — Removed research notes, reports, mock-ups and finished spikes

Result (owner Vaibhav: "remove the unwanted things from the codebase … also remove research notes and reports"; the list was confirmed by the owner before deleting):
- Removed from the repository (recoverable from Git history): `research_notes/` (4 notes) and `reports/` (1 report) from the 2026-12 efficiency, teaching and 3D study; `work/ui-photo-examples/` (9 UI mock-up pictures, 13 MB); the finished spikes `tools/spike-kit/build-kit.js`, `gen-lessons.js`, `make-kit-v2.py` (they made the first kit; [kit.js](renderer/kit/kit.js) is edited directly since) and `tools/spike-glide.js`, `spike-glide.html`, `spike-window.py` (glide-to-ask experiments). Nothing in the app, tests or current docs used them.
- Kept and moved: the every-part kit check is now [tools/kit-check-lesson.js](tools/kit-check-lesson.js).
- Comments in [kit.js](renderer/kit/kit.js), [prompt.js](brain/prompt.js), [main.js](main.js) and the [glide-ask tracker](docs/working/glide-ask.md) now say where the removed scripts went. Older changelog and history entries keep their links as records.
- Local only (not in Git): `shots/` emptied except `shots/fixtures/`, which the tests read (about 387 MB of old bench runs, UI reviews and test frames).
- Checked and kept: every module in `brain/` and `renderer/` is used by the app, and every other tool is named in the testing guide or used by another tool.

Verification: 2026-12-16, Linux. `npm test` 275 passed after the removal; `node tools/kit-check-lesson.js` builds its page; no current doc links to a removed file.

## 2026-12-16T17:30:00+05:30 — Lessons fit the learner's age, read from their question (D-045)

Result (awaiting owner verification; owner: "if any user of any age limit is using our app it should give the animation accordingly on the basis of the prompt he asked in the chatwindow"; reasoning in [D-045](history.md#d-045--lessons-adapt-to-the-learners-age-read-from-the-question)):
- [audience.js](brain/audience.js) `ageOf` finds a child, a teen or an older adult from what the user typed ("I'm 8", "my 7 year old", "class 4", "high school", "my grandma", "I'm 72", "retired"). Follow-ups in the same conversation keep it ([threads.js](brain/threads.js) `prepare` gives the earlier questions). Nothing is stored. "Like I'm 5", "5 feet", "8 out of 10", "class 5 in python" are not ages.
- That request's message gets an `AGE:` line: for a child short words, comparisons from their world, at most 3 new things per step, a cheer at the end; for a teen examples from their world; for an older adult respectful plain words and a calm pace. A child is also level `new`. Adults' messages are unchanged.
- The drawing moves for the age (`K._style` in [kit.js](renderer/kit/kit.js), sent by [kitcard.js](renderer/engine/kitcard.js) at init): a child gets springy entrances, a slightly slower pace and confetti at the end; an older adult calm entrances, a slower pace and more time between parts. Steps stay up 1.25× (child) or 1.4× (older adult) as long ([screen.js](renderer/screen.js) `AGE_HOLD`). The brain sends an `age` event before the kit card opens ([index.js](brain/index.js), [app.js](renderer/app.js)).
- Lessons for an age group skip the kit library (neither replayed from it nor kept).

Verification: 2026-12-16, Linux, off-screen only (no app window, no AI call). `npm test` 275 passed, 3 new tests in [audience.test.mjs](brain/audience.test.mjs): 30 example questions, follow-ups, the AGE line, and an adult's kit message being byte-for-byte unchanged. Headless-Chromium contact sheets of one lesson in the default, child and older-adult styles showed the springier and calmer builds, the slower pace and the confetti. The every-part kit lesson ran with 0 warnings in both styles (24.6 s child, 29.3 s older adult, 22.0 s default). Not checked: a real AI lesson for each age (how well the model follows the AGE line), the running app, macOS and Windows.

## 2026-12-16T16:33:00+05:30 — Full Sticky video walkthrough

Produced an 8-minute, 13-second 1080p walkthrough covering the 48 implemented entries in the [feature inventory](docs/reference/features.md). The local output under `shots/project-walkthrough/` includes the MP4, English captions as an SRT file, and a chapter index. The MP4 has English narration, on-screen captions, and 25 embedded chapters.

Verification on Ubuntu 26.04.1 LTS, 2026-12-16. Captured the Electron renderer with sample content and prerecorded responses in an isolated session. Checked chapter and caption timing, reviewed a frame from each chapter, and decoded the full video and audio. Live providers, installers, macOS, and Windows were outside this recording check. Owner review pending.

## 2026-12-16T16:00:00+05:30 — Kit drawings build up like they are being drawn

Result (awaiting owner verification; owner: "make the animation more better and good upgrade the kit or animation part"). All in [kit.js](renderer/kit/kit.js), so every kit drawing gets it, saved lessons too:
- **Staggered entrances.** Parts a step makes together no longer pop in the same frame: each comes 90 ms after the one before (540 ms at most), in the order the lesson wrote them, so arrows arrive after the boxes they join (`K.node`, `STAGGER`). A part hidden or removed before its turn stays hidden. Packets and the 3D placeholder are not staggered. The auto-fit camera counts parts still coming, so it frames the whole scene once instead of zooming on the first part.
- **Draw-on.** A box traces its outline, then its fill and words come in. `K.text` writes on left to right. Both run on a new `_ink` value (0 → 1, about 0.5 s) that `show()` starts whenever a part appears from hidden.
- **Packets.** A short fading trail follows the moving chip, and a ring spreads where it lands on a part (`ripple`; decoration only, not in the auto-fit, not reported to the stickman).
- **`K.clear`** sweeps the old scene away newest first, 30 ms apart (240 ms at most), instead of everything blinking out together.
- Code only: [kit-spec.md](renderer/kit/kit-spec.md) (the prompt) is unchanged (as with the 2026-12-15 change, I-166), and no lesson needs rewriting.

Verification: 2026-12-16, Linux, off-screen only (no app window). `npm test` 272 passed. A headless-Chromium contact sheet of a DNS lesson, driving the kit's clock frame by frame, showed the staggered build, text writing on, the trail and landing ring, the swept clear and a steady camera. The repository's every-part kit lesson ([kit-check-lesson.js](tools/kit-check-lesson.js)) ran to the end with 0 warnings and took 22.0 s, the same as the old kit. Not yet seen in the running app or on macOS and Windows.

## 2026-12-15T16:15:00+05:30 — Drawings in the notebook look; step dots no longer hide under ⤢

Result (awaiting owner verification; owner: "update the kit ... so users can see more better visualization"):
- The drawing's title gets a yellow highlighter stroke that swipes in under it, like the "Settings" heading ([kit.js](renderer/kit/kit.js) `drawChrome`).
- The step dots now sit just after the title, ink for done steps and a yellow dot with an ink ring for the current one. Before, they were drawn in from the right edge, so from 5 steps up they ran under the patch's ⤢ Bigger button.
- The drawing has faint dotted notebook paper behind it, like the answer card. It is drawn once as a pattern, so a frame costs one extra fill (`drawPaper`).
- Code only: [kit-spec.md](renderer/kit/kit-spec.md) (the prompt) is unchanged, because prompt changes to the kit lowered judged lessons before (I-166). The spec still says "step dots top-right", which is harmless because the top band stays reserved. Changing kit.js changes `KIT_CODE_VERSION`, so cached lessons are made again once.

Verification: 2026-12-15, Linux. `npm test` 272 passed. `tools/bench-render.js` on saved compound-interest and electric-circuit lessons, before and after: 0 overlaps, 0 warnings both times. The new sheets show the highlighted title, the dots clear of ⤢ (6- and 7-step lessons) and the paper. Not checked: a live lesson in the app, macOS, Windows, a judge run. Still open (I-169): free text can sit on top of a drawn part (in electric-circuit, "Energy becomes light and heat" touches the bulb). Text avoidance covers only text against text.

## 2026-12-15T15:30:00+05:30 — Starter questions, a clearer AI tab, Settings in the notebook look

Result (awaiting owner verification; owner: "make it more interesting, good ui and setting ui"):
- The empty "How can I help?" card shows **Try:** and three starter questions as small hand-drawn notes, picked at random from 12 (written answers, drawings, 3D). A click asks it. Hidden once anything is typed, attached or answered ([chat.js](renderer/chat.js) `STARTERS`, [chat.css](renderer/chat.css)).
- Settings → AI: "I'm thinking with **Claude Code** · Medium · Sonnet" first, then two groups, **On this computer** (Claude Code, Codex) and **Your own API key** (Anthropic, OpenAI, Gemini). Key rows stay closed until **Add key**. OpenAI and Gemini are marked **beta** (the prompts were tuned on Claude).
- Settings now looks like the answer card: dotted paper, a 2 px ink edge, a hard offset shadow, hand-font title and card names, a yellow underline under "Settings"; the setup box is yellow, not blue ([settings.css](renderer/settings.css)).

Verification: 2026-12-15, Linux. `npm test` 272 passed. Captures with `npm run shot` (`SHOT_SETTINGS=tab:ai`, with and without `SHOT_SETUP_AI=none`, `tab:lessons`, `SHOT_ASK=__welcome__`) showed the starters, both AI tab states and the new look, also with `SHOT_THEME=dark` (new test switch). Not checked: a click on a starter in the real app, macOS, Windows.

## 2026-12-15T14:30:00+05:30 — Sticky works with your own API key: Anthropic, OpenAI or Gemini, no CLI (I-260, D-044)

Result (awaiting owner verification; reasoning in [D-044](history.md#d-044--the-users-own-api-key-anthropic-openai-or-gemini-instead-of-a-cli)):
- Settings → AI has three new choices, **Anthropic API key**, **OpenAI API key** (ChatGPT models) and **Gemini API key**: paste a key, press Save. Sticky checks it with that company, saves it encrypted (`anthropic-key.bin`, `openai-key.bin`, `gemini-key.bin`) and switches to it. Remove key deletes it.
- Answers, drawings, Circle, pictures, 3D, quiz and guidance all run through it, streamed, with each company's official SDK ([anthropic.js](brain/anthropic.js), [openai-api.js](brain/openai-api.js), [gemini-api.js](brain/gemini-api.js)). Low/Medium/High: Haiku/Sonnet/Opus 5.5; GPT-6 Luna/6.2 Sol/6.3 Astra; Gemini 3.5 Flash-Lite/4 Hydrogen/4 Carbon. Usage shows the cost at list prices.
- The first-run AI check counts a saved key as ready. The setup text offers both paths. The stickman's errors for a bad key, no credit, rate limits and no internet are in plain words. WHO YOU ARE also rules out "Gemini".

Verification: 2026-12-15, Linux. `npm test` 272 passed (new `brain/anthropic.test.mjs`); made-up keys are turned away by the real Anthropic, OpenAI and Gemini APIs with "rejected (401)"; `SHOT_SETUP_AI=none SHOT_SETTINGS=tab:ai npm run shot` showed the three rows. Not checked: a real answer with a real key on any of the three, how well GPT and Gemini models follow Sticky's prompts, an installed build (`npm run dist`), macOS, Windows, the keychain on macOS and Windows.

## 2026-12-15T12:00:00+05:30 — Sticky answers as Sticky, not Claude (I-259)

Result (awaiting owner verification):
- Every prompt the user hears from now starts with WHO YOU ARE: the stickman is Sticky, speaks in the first person, and never calls himself Claude, ChatGPT or an AI model.
- He introduces himself only when greeted or asked ("I'm Sticky, your stickman tutor"). Asked which AI runs him, he names the AI app chosen in Settings (Claude Code or Codex), so he does not deny it.
- "what's your name", "who made you", "are you claude/an AI" are small talk: a short reply, no lesson.
- Prompt versions: desktop v53, kit and Circle hashes change by themselves, exact replies `exact-v2`, guidance `g4`.

Verification: 2026-12-15, Linux. `npm test` 267 passed, including a new check that every user-facing prompt carries the rule. Not checked: live AI answers with the new prompt, macOS, Windows.

## 2026-12-13T15:45:00+05:30 — Learning profile removed (I-258, D-043)

Result (awaiting owner verification; reasoning in [D-043](history.md#d-043--no-learning-profile)):
- Gone: the profile window and first-run questions, its Settings card, "Memory updated" chips, "Right level? Too simple / Too hard", the quiz's level change, and the profile lines and rules in the prompts (now v52).
- Sticky stores nothing about the user's knowledge. "Like I'm 5" in a question still works, for that answer only ([audience.js](brain/audience.js)).
- First launch: he waves, then the AI check or How to ask. An old `memory.json` is left on disk, unread.
- Landing page text no longer promises a level per subject (not deployed).

Verification: 2026-12-13, Linux. `npm test` 266 passed; `test-desktop-design`, `test-card-extras`, `test-answer-pager`, `test-stickman-place` and `tools/test-audience-prompt.js` passed; a first launch in an empty settings folder (`SHOT_ONBOARD=1`) showed How to ask and no profile window. Not checked: live AI answers with the new prompt, the site build, macOS, Windows.

## 2026-12-13T15:28:38+05:30 — The stickman no longer freezes during a guide (I-257)

Result (awaiting owner verification):
- A tap on him or words typed in the card no longer stop him during a guide, and old highlights always go away.
- Clicks pass through him to the app while guiding. He cannot be dragged until the guide ends.

Verification: 2026-12-13, Linux, [tools/test-stickman-place.js](tools/test-stickman-place.js) reproduced it (frozen, 2 to 3 highlights at once) and passes now; `npm test` 264 passed, and the click-through, card, pager and desktop-design checks pass. Not checked: a live guide, macOS, Windows.

## 2026-12-13T15:19:00+05:30 — The stickman is fast while guiding and explaining (I-256)

Result (awaiting owner verification):
- He sprints to the thing he explains, to a drawing or board, and back: 0.6 s at most, however wide the screen. Walks inside a story keep their pace.
- In a guide he speaks while running, and a new step cuts the last sentence short. The first step starts while the screen dims.

Verification: 2026-12-13, Linux, [tools/test-stickman-place.js](tools/test-stickman-place.js) at 1600x900: a step across the screen, given while he was still talking, took 9.2 s to reach and 10.3 s to be said before; 0.7 s and 0.05 s now. `npm test` 263 passed. Not checked: a live guide, macOS, Windows. The AI's own answer time (about 2.5 s a step) is unchanged.

## 2026-12-13T15:09:00+05:30 — Release 0.2.0 branch merged with the position and shortcut fixes; app start repaired (I-255)

Result: `aditya/auto-update` merged into `vaibhav/stickman-stays-put`. On that branch the overlay did not load: a comment in the Recap command ([app.js](renderer/app.js)) swallowed the rest of its line. Fixed, and [tools/syntax.test.mjs](tools/syntax.test.mjs) now checks in `npm test` that every app file parses.

Verification: 2026-12-13, Linux. `npm test` 263 passed; `test-stickman-place`, `test-card-extras`, `test-answer-pager` and `test-desktop-design` passed (the last three failed before the repair); the app started with an empty settings folder. Not checked: a live Recap or Quiz me, and updating an installed copy.

## 2026-12-13T15:01:00+05:30 — Shortcuts work from any app on GNOME Wayland (I-253, I-254)

Result (awaiting owner verification):
- Ctrl+Alt+Space (ask), C (circle), E (explain) and Q (quit) are also bound through the desktop's shortcut portal, so they work while a Wayland app has the keyboard. GNOME asks once to allow them. The X11 grabs stay as a fallback; macOS and Windows are unchanged.
- Esc no longer goes dead when GNOME does not report the key's release.
- One helper for both: [brain/portalkeys.js](brain/portalkeys.js); [talkkey-portal.py](brain/talkkey-portal.py) takes a list of keys. In the installed Linux app it is now run from beside the packed archive, which Python cannot read (not tried in an installed build).

Verification: 2026-12-13, Linux (GNOME 50, Wayland). `npm test` 246 passed; the portal accepted the talk key and Esc through the changed helper. Not checked: real presses of any key, and GNOME's dialog for the four new ones.

## 2026-12-13T14:56:00+05:30 — The stickman no longer detours to the top right (I-250, I-251, I-252)

Result (awaiting owner verification):
- A guide sends him straight to the first thing to tap, not to the window's top right first.
- A question asked after a guide is answered where the user put him. He also stays there when the circled or glided part is as big as the screen.
- Beside a tall circled part he keeps his height instead of climbing to its top.
- Speech bubbles near the top of the screen go beside his head, whole and off his face, and are no longer dropped there.
- New regression check [tools/test-stickman-place.js](tools/test-stickman-place.js) (real renderer, hidden window, no AI).

Verification: 2026-12-13, Linux. The new check failed on the old code (he ran from 800,540 to 1560,164 in a guide and in the question after it) and passes now; `npm test` 243 passed; `tools/test-desktop-design.js` passed. Not checked: a live guide with a shared window, macOS, Windows.

## 2026-12-12T20:30:00+05:30 — Release 0.2.0 features: start with the computer, What's new, Copy menu, Quiz me, Pin it, Recap

Status: implemented, awaiting owner verification; part of release 0.2.0 ([tracker](docs/working/release-0.2.0.md)).

Result:
- **Start with my computer** (Settings → Stickman): the system's own login item on Windows and macOS, an autostart entry on Linux; installed app only ([autostart.js](brain/autostart.js)).
- **What's new**: the first start of a newer version has the stickman say its lines from [data/whats-new.json](data/whats-new.json), once; new users hear none ([whatsnew.js](brain/whatsnew.js)).
- **Copy** on an answer is a menu: Text, Answer as a picture (question and answer only), and when showing, Drawing, 3D model and Photo, as pictures from Sticky's own window ([chat.js](renderer/chat.js) `copyAs`, [main.js](main.js) `copy-image`).
- **Quiz me**: three multiple-choice questions about the answer on the user's model; all right moves the field's level up one step ([quiz.js](brain/quiz.js)). Logged as `kind: quiz`, counted in cost, not as an answer.
- **Pin it**: the answer's first line, or text selected in it, stays on the desktop as a sticky note (up to 5, draggable, kept across restarts; [pins.js](renderer/pins.js)).
- **Recap**: menu → What did I learn this week?; typed "what did I learn today", "recap my week" also work; the recap lists what the answers said, from saved chats ([threads.js](brain/threads.js)).
- Docs: [release 0.2.0 tracker](docs/working/release-0.2.0.md) (scope, installer checklist for each system), features list, settings and data, testing.

Verification: 2026-12-12, Windows 11. `npm test` 258 passed (new: autostart, whatsnew, quiz parser, recap questions). `tools/test-card-extras.js` passed: Copy → Text and Answer as a picture (picture size checked at 125 % display scaling), Quiz me with canned questions (marks, score reported once), Pin it (note shown, kept, unpinned). Shot frames: the start switch greyed out under `npm run shot`; the What's new lines with `SHOT_WHATSNEW=0.2.0`. Found and fixed while checking: the next quiz question kept the last pick; capturePage's own rect was scaled wrong at 125 %. Not checked: a live quiz or recap answer, copying a drawing, model or photo in the app, start at login and What's new in an installed build, macOS and Linux.

## 2026-12-12T18:45:00+05:30 — Auto-update for installed copies (I-249, D-042); Windows features checked

Status: implemented, awaiting owner verification; held for release 0.2.0 with more features.

Result:
- Installed Sticky checks GitHub releases ([D-042](history.md#d-042--auto-update-from-github-releases-with-electron-updater), [brain/updater.js](brain/updater.js), electron-updater). Windows and the AppImage download in the background and install on quit; the menu shows **Restart to update to X** and the stickman says once that it is ready. macOS and the deb say a version is out and open its page.
- Settings → AI and cost has an Updates card: version, status, Check now / Restart now / Download it, and a **Check for updates** switch (`autoUpdate`, default on).
- The release workflow uploads `latest*.yml` and blockmaps; `package.json` `build.publish` names the repository. Test hook `STICKY_UPDATE_FEED`. Guide: [release how-to → Updates](docs/how-to/release.md#updates).
- Features list: Circle, Esc one layer at a time, hold-to-talk, 3D models and screenshots marked working on Windows (owner Aditya checked them on Windows 11, 2026-12-12).

Verification: 2026-12-12, Windows 11. `npm test` passed, including 5 new updater tests. `npm run dist:win` wrote `dist/latest.yml` and `resources/app-update.yml`. The unpacked app, pointed at a local folder offering "0.1.2", downloaded the installer and matched its sha512. A shot frame of Settings → AI and cost under `npm run shot` shows the Updates card with "Updates come with installed versions of Sticky." (a first capture found it said "Will check shortly"; fixed). Not checked: an update from a real release, installing on quit, macOS and Linux.

## 2026-12-12T18:00:00+05:30 — First-run AI setup; Codex installs on Windows (I-248, I-246)

Result:
- When no AI can answer at start, Settings opens on its AI tab with a "Let's get Sticky thinking" box and Install / Log in buttons; Claude Code is marked Recommended; the stickman waves. If the chosen provider is not ready but the other is, Sticky switches to it quietly. After first-launch onboarding the check runs before the "how to ask" card ([main.js](main.js) `checkAiSetup`, `welcomeOrSetup`; [providers.js](brain/providers.js) `pickReady`; [settings.js](renderer/settings.js); [app.js](renderer/app.js) `setupAi`).
- The setup panel no longer closes when the window loses focus (Windows hands focus back to the previous app after start) until the user clicks in it or closes it.
- Codex installs from Settings on Windows: npm's script runs with the `node.exe` beside `npm.cmd` instead of `npm.cmd` itself (I-246).
- Test hook `SHOT_SETUP_AI=none`: pretend no AI is ready, in the check and in Settings.

Verification: 2026-12-12, Windows 11. `npm test` 242 passed. Shot frames with `SHOT_SETUP_AI=none`: Settings opened on AI with the setup box and both providers offering Install, and stayed open for 10 s (it closed after about 5 s before the keep fix). The Windows Codex install command ran with `--dry-run` (exit 0). A first capture found a quote that broke settings.js; fixed. Owner (Aditya) checked the setup screen on Windows 11, 2026-12-12 ("ya its good"); pressing Install there showed Installing… and started Anthropic's installer, which stopped when the test copy closed. Not checked: a full install and browser login on a machine without Claude Code or Codex; the Codex install on Windows beyond a dry run.

## 2026-12-12T17:30:00+05:30 — Installers for every system, a stickman logo, and a features list (I-247, D-041)

Result:
- Installers with electron-builder ([D-041](history.md#d-041--installers-for-windows-macos-and-linux-with-electron-builder)): `npm run dist` (or `dist:win`, `dist:mac`, `dist:linux`) makes a Windows one-click installer with Start-menu and desktop shortcuts, a macOS dmg (Apple silicon, ad-hoc signed) and a Linux AppImage and deb. A new [release workflow](.github/workflows/release.yml) builds all three on GitHub. Guide: [build the installers](docs/how-to/release.md).
- [main.js](main.js): the data folder stays `stickman-tutor` (the new productName would have moved it); a second launch brings the running stickman out (single-instance); a Windows tray icon with the Mac's menu; Windows app ID.
- Logo: the stickman himself, waving, on the site's saffron tile; the tray shows his face. Generated from the engine's bones and face by [tools/build-logo.mjs](tools/build-logo.mjs) (`npm run logo`): [assets/logo.svg](assets/logo.svg), `build/icon.png`, `assets/tray.png`.
- `@fontsource/patrick-hand` moved to `dependencies` (the renderer loads it; the installed app would have lost the hand font).
- New [features list](docs/reference/features.md): every feature with status and the platforms it was checked on, what was removed and why, what is planned. AGENTS.md asks agents to check it before building. README gains an Install section for users.

Verification: 2026-12-12, Windows 11. `npm run dist:win` built `dist/Sticky-0.1.0-win-x64.exe` (about 212 MB). `dist/win-unpacked/Sticky.exe` launched, loaded the renderer from the archive with no errors in its log, and used the existing `stickman-tutor` data folder (no new folder). The speech worker started from inside the archive. Owner (Aditya) installed it from the setup .exe on Windows 11, 2026-12-12: Sticky in Windows search and on the desktop, the face in the tray, its menu works ("it worked amazing"). Not checked by a person: the macOS and Linux installers, `npm start` on Linux and macOS.

## 2026-12-12T16:30:00+05:30 — Sticky runs on Windows: CLI lookup and npm start (I-245)

Result:
- The app finds the real `claude.exe` / `codex.exe` behind npm's `.cmd` wrappers, so AI requests can start on Windows ([providers.js](brain/providers.js)).
- `npm start` and `npm run shot` go through [tools/start.js](tools/start.js), which works on Windows, macOS and Linux (Linux keeps `ELECTRON_OZONE_PLATFORM_HINT=x11` and `--ozone-platform=x11`).
- Setup note: npm 11 skips packages' install steps, so after `npm install` on Windows Electron was missing; it was fetched with `node node_modules/electron/install.js` (see I-245).

Verification: 2026-12-12, Windows 11, Node 26.3, npm 11.16. `npm test` 242 passed (was 240 of 247 with 7 failing files). Both CLIs reported installed and logged in. `npm start` launched the app; log clean. Owner (Aditya) verified a live answer in the app, 2026-12-12. Not checked: `npm start` on Linux and macOS after the launcher change. Found while checking: I-246 (Settings install on Windows) and I-247 (no tray or Start-menu entry on Windows).

## 2026-12-12T12:00:00+05:30 — Team workflow docs for three people

Result:
- New [team workflow guide](docs/how-to/collaboration.md): who works on which platform, `<first-name>/<topic>` branches, claiming `I-`/`D-` IDs across teammates' branches, keep-both merges for shared files, pull request checklist, and a **Handoff** note format for trackers in `docs/working/`.
- [AGENTS.md](AGENTS.md): a **Team rules** section (who "the owner" is, code over docs over memory, shared knowledge lives in the repository, handoffs, team-wide IDs, recording the platform); map rows for the team guide and the chat unification plan; rules 1 and 5 updated.
- [CLAUDE.md](CLAUDE.md): Claude Code notes (private memory is not shared; check recalled facts against code). `.claude/settings.local.json` is now ignored by Git.
- [Documentation rules](docs/how-to/documentation.md) list the team guide and the handoff note.

Verification: 2026-12-12, Windows 11, inspection only. The ID commands in the team guide were run and returned I-244 and D-040, matching `issues.md` and `history.md`. Links checked with a script. No app code changed. Owner (Aditya) approved 2026-12-12.

## 2026-12-12T01:05:00+05:30 — Guidance only when asked: a Guide button (I-244) — awaiting owner verification

Result:
- A **Guide** button in the card's tools (Linux) turns on guidance for the next question: the send button says **Guide me** and the words are the goal, in one window the user shares ([chat.js](renderer/chat.js) `guideNext`, [index.html](renderer/index.html), new `route` icon in [chat-icons.js](renderer/chat-icons.js)).
- Ordinary "how do I / how can I / how to / where do I…" questions are answered instead of opening the window-share dialog; only "guide me", "walk me through", "take me to" and "navigate to" still start guidance from words, and never with a screenshot or other source attached ([guide.js](renderer/guide.js), [app.js](renderer/app.js)). Decision recorded as an addition to [D-030](history.md#d-030--guidance-sends-only-the-one-window-the-user-picked).

Verification: 2026-12-12, Linux. `npm test` 242 passed (guide words test updated, including the owner's question). Private Xvfb frame with a screenshot attached shows File · Circle · Guide. Not yet clicked through in a test run or checked by the owner.

## 2026-12-12T00:45:00+05:30 — The screenshot no longer opens by itself over the screen (I-243) — awaiting owner verification

Result:
- When an answer marks the user's screenshot, the full picture no longer opens beside the card by itself (over a busy screen it looked like a broken copy of the screen). It opens only when the card's thumbnail is clicked, with the answer's marks on it ([app.js](renderer/app.js), [screen.js](renderer/screen.js) `ScreenMark.veiled`).
- While it is closed, its marks are not drawn and the stickman does not walk over to point at them or draw arrows to them.
- A temporary chat's line under the header reads "Temporary chat · nothing is saved" (a long first question cut it to "· nothing…").
- Test hook `SHOT_PIC_OPEN=<ms>` clicks the thumbnail.

Verification: 2026-12-12, Linux, private Xvfb, no AI calls. `npm test` 242 passed. `SHOT_PICTURE=forex-page` with `tools/lessons/visual-light.txt`: card and thumbnail only, nothing drawn on the screen; with `SHOT_PIC_OPEN=14000` the click opened the picture with its marks. Not yet checked by the owner on a real screenshot.

## 2026-12-12T00:30:00+05:30 — Esc one layer per press (I-241); earlier answers in the card (I-242) — awaiting owner verification

Result:
- Esc closes one layer per press: a menu or the History drawer, then what plays (the answer being written, the drawing or board, the guidance, or a finished drawing kept beside the card), leaving the card with its answer; the next Esc closes the card. Replaces I-235's one press for all ([app.js](renderer/app.js) `escapeAll`).
- ‹ 2 of 3 › in the card's header and Alt+← / Alt+→ show this conversation's earlier answers as they were, read-only with Copy; a new question no longer loses the last answer ([chat.js](renderer/chat.js), [notes.js](renderer/notes.js) `onClear`). Settings → shortcuts and the README list both.
- New check `tools/test-answer-pager.js`.

Verification: 2026-12-12, Linux, private Xvfb, no AI calls. `npm test` 242 passed; `tools/test-answer-pager.js` PASS; `tools/test-desktop-design.js` PASS; `SHOT_ESC` with the heart kit demo, during the drawing and after it finished: first Esc removed the drawing and kept the card, second closed it. The real global Esc on Wayland and macOS/Windows are not checked. The owner has not checked it. Not committed.

## 2026-12-12T10:15:00+05:30 — Real pictures: a diagram when no photo fits, and a stricter check (I-240) — awaiting owner verification

Result:
- When no photo passes the check, the search tries "<thing> diagram" with up to 2 more checks, diagram-titled pictures first ([photo.js](brain/photo.js) `diagramQuery`).
- The picture check needs the thing to be the main subject: a building, factory, site or street where it might be is a no (it had passed a blast furnace and a business park).
- An Openverse picture hosted on Wikimedia falls back to Wikimedia's own thumbnail (standard widths only) when Openverse's thumbnail server fails (`wikiThumb`).

Verification: 2026-12-12, Linux. `npm test` 241 passed (new photo tests). Live search for "cyclone separator industrial": Medium rejected two factory photos and found a labelled cyclone ash separator ($0.018); Low found the same on its third try ($0.002); the Openverse diagram downloaded through the fallback. The diagram fallback has not run in a full live ask yet. The owner has not checked it. Not committed.

## 2026-12-12T09:30:00+05:30 — Answer card restyled as "Sticky's notebook" (I-239) — awaiting owner verification

Result:
- Six designs were mocked up with the owner's tornado answer; the owner picked 3, "Sticky's notebook". The card is now dotted notebook paper with an ink edge and hard shadow: the question under a highlighter, hand-font headings, highlighted key terms, numbered steps in drawn circles, an inked table, the tip as a crooked yellow sticky note, a taped-in photo, inked chips, step-bar buttons and composer; light and dark ([chat.css](renderer/chat.css)).
- A point that runs into its first step ("How a tornado forms: 1. …") becomes a heading and step 1; step numbers are drawn in circles ([notes.js](renderer/notes.js) `STEP_AFTER_TERM`, `stepNumber`).

Verification: 2026-12-12, Linux, private Xvfb, canned answers (no AI calls): 1920x1080 and 1280x800, light and dark, with a photo, and while a drawing plays. `npm test` 239 passed (new notes test). The owner has not checked it. Not committed.

## 2026-12-12T02:45:00+05:30 — 3D asks on the desktop, not in a drawing (I-237); no big-board fallback (I-238) — awaiting owner verification

Result:
- "Show me … in 3D" is a written answer with the 3D model beside the stickman, never a kit drawing ([index.js](brain/index.js) `answerMode`). Written answers now pass 3D part events to the model (they were dropped, so their models never appeared), and the model is placed clear of the answer card's column ([app.js](renderer/app.js), [screen.js](renderer/screen.js) `placeCard`). The 3D hint asks for the model, then the answer lines, then a short tour (`PROMPT_VERSION` v51).
- A kit drawing that breaks is no longer redone on the big whiteboard: failed steps are skipped, and if it cannot go on it is given up in its patch with the written answer kept ([app.js](renderer/app.js) `kitFallback`, [kitcard.js](renderer/engine/kitcard.js) `kitBroken`).

Verification: 2026-12-11, Linux, private Xvfb, `--ignore-gpu-blocklist` for WebGL. `npm test` 238 passed (one run had a timing flake in `brain/memory.test.mjs`, passed on rerun). Two live Low asks (about $0.015 each) and cached replays: the model appeared beside the card with labelled parts; `SHOT_KIT_BREAK=error` replay: no board, "Couldn't draw this one". The owner has not checked it. Not committed.

## 2026-12-12T02:00:00+05:30 — One Esc closes it all (I-235); slow 3D answer looked into (I-236) — awaiting owner verification

Result:
- One Esc stops the answer, drawing or guidance and closes the card ([app.js](renderer/app.js) `escapeAll`, [chat.js](renderer/chat.js) `closeLayer`). The global Esc stays armed for 60 s after an answer ends while the card is open, so a finished answer closes with one Esc too. New test hook `SHOT_ESC` ([main.js](main.js)).
- The slow "cyclone separator in 3D" answer: Haiku took 7.8 s to its first line (hidden thinking), the 3D model itself took 7.7 s in parallel, and the answer's text came after the 3D tour. Recorded as I-236; not changed yet.

Verification: 2026-12-11, Linux, private Xvfb, no AI calls. `npm test` 238 passed; `tools/test-desktop-design.js` PASS; `SHOT_ESC` runs: Esc during a kit lesson and after a written answer each closed everything in one press (`shots/ui-review/runs/esc-playing`, `esc-done`). The owner has not checked it. Not committed.

## 2026-12-12T01:30:00+05:30 — Drawings slow enough to follow; "Wait for me" (I-234) — awaiting owner verification

Result:
- Each drawing step stays up at least 7 s, or 10 s when it shows a photo, picture or 3D model; ▶ Next ends the wait early ([screen.js](renderer/screen.js) `playKit`, [card-layout.js](renderer/card-layout.js) `kitHoldMs`).
- Settings → Answers → **Wait for me** (`waitSteps`, off by default): a drawing stops after each step until ▶ Next, which glows yellow ([main.js](main.js), [settings.js](renderer/settings.js), [lesson-controls.js](renderer/lesson-controls.js), [chat.css](renderer/chat.css)).
- The kit prompt says a photo, picture or 3D model stays on screen for the steps about it, explained on it with rings and arrows, not replaced by boxes of words ([prompt.js](brain/prompt.js)).

Verification: 2026-12-11, Linux, private Xvfb, no AI calls. `npm test` 238 passed; `tools/test-desktop-design.js` PASS. The owner's turtle lesson replayed from the cache (`SHOT_SCRIPT` + `SHOT_PICS`): the photo stayed about 9 s (was about 4 s) and the lesson took about 45 s; with `waitSteps` on, step 1 waited with a glowing Next until `SHOT_CONTROL=next@30000`. Not run with a live AI drawing; the owner has not checked it. Not committed.

## 2026-12-12T01:00:00+05:30 — Show me: the stickman narrates in his own words (D-040) — awaiting owner verification

Result:
- Kit captions are now the stickman's spoken narration of each step, in easy words and written to be read aloud later by a voice, not a copy of the card line ([prompt.js](brain/prompt.js) `KIT_CORE`, CAPTIONS ARE SPOKEN).
- His bubble shows on every Show me step, beside the highlighted card line; a caption that repeats that line is still hidden ([card-layout.js](renderer/card-layout.js) `repeatsLine`, [screen.js](renderer/screen.js) `speakCaption`). Decision: [D-040](history.md#d-040--show-me-the-stickman-narrates-each-step-in-his-own-words); open check I-233.

Verification: 2026-12-11, Linux, agent only. `npm test` 237 passed (new `repeatsLine` test). Not run with a live AI drawing. The owner has not checked it. Not committed.

## 2026-12-12T00:30:00+05:30 — UI review 3 fixes (V-1 to V-4) — awaiting owner verification

Result:
- The step bar fits one row at 1280x800 and 1920x1080, playing and paused: ⤢ is now in the drawing patch's corner, "Paused ·" was dropped, and Slower replaces I don't get it while paused (I-231).
- After a screenshot answer, an empty Enter no longer explains the same picture again (I-226).
- Slower reads "Slower ✓" when on (I-227).
- A drawing that gives up says so in the card, offers no Show me, and ends as a written answer (I-228).
- Open: V-5 and V-6 (I-230, I-229).

Verification: 2026-12-11, Linux, private Xvfb, canned scripts, no AI calls. `npm test` 235 passed; `tools/test-desktop-design.js` PASS; shots `shots/ui-review/runs/r3-*`. The owner has not checked any of it. Not committed.

## 2026-12-11T20:25:00+05:30 — Written first; drawings only when asked (D-039) — awaiting owner verification

- Settings → Answers default renamed **Draw when I ask**: how/why questions and comparisons are written answers with a yellow **Show me** chip; only Show me or draw words ("draw it", "show me", "with a diagram") start a drawing ([index.js](brain/index.js) `answerMode`, [settings.js](renderer/settings.js)). Decision [D-039](history.md#d-039--written-first-drawings-only-when-asked).
- Verification, 2026-12-11 on Linux: `npm test` passes (answer-mode tests updated).

## 2026-12-11T20:10:00+05:30 — Small talk no longer draws a lesson — awaiting owner verification

- "How are you", "hey bro", "what are you doing" and similar are now small talk (question type `other`), so they get a written reply instead of a drawn lesson (I-232, [qtype.js](brain/qtype.js)). Real how/why and comparison questions still draw by default.
- Verification, 2026-12-11 on Linux: `npm test` 236/236; the owner's own recent questions checked with `answerMode`: the three greetings now answer in writing, "how a shadow works" still draws.

## 2026-12-11T23:30:00+05:30 — UI review 2 fixes (I-215 to I-223) — awaiting owner verification

Result: fixes for the tester's second review (`shots/ui-review/review-2.md`, N-1 to N-9).
- Lessons saved in the old broken kit shape draw again; a drawing that fails with no fallback closes its patch with "I couldn't draw this one." and no Replay drawing (I-215).
- Replay drawing after Stop (I-216).
- Screenshot and Circle answers are written answers unless they mark the page; the button says Ask while an answer plays (I-217).
- Placeholder, step count, "■ Stop", a Slower toggle while paused, narrow-box labels under the box, Settings font and swatch ring (I-218 to I-223).
- A "Tap me to ask!" bubble on the first launches (I-208).

N-10 and N-11 are not done (I-224, I-225). No prompt contract changed.

Verification: 2026-12-11, Linux, private Xvfb, canned scripts, no AI calls.
- `npm test`: 235 passed.
- `tools/test-desktop-design.js`: PASS.
- Shots: `shots/ui-review/runs/r2-*`.

The owner has not checked any of it. Not committed.

## 2026-12-11T21:30:00+05:30 — UI review 1 fixes: fewer controls, written answers at once, drawings that stay (I-196 to I-214) — awaiting owner verification

Result: fixes for the tester's review (`shots/ui-review/review-1.md`, R-1 to R-19), decided in [D-038](history.md#d-038--ui-review-1-fewer-controls-unpaced-written-answers-drawings-that-stay).
- A finished drawing stays in its patch with a "Replay drawing" chip (I-196).
- No bubble repeats a highlighted card line; kit bubbles are at least 14 px; words wrap whole (I-197, partly).
- A stray `title=` line no longer cuts a kit block; lessons with missing objects or skipped lines are never kept in the kit library (I-198).
- One status row and one Stop while thinking, with "Drawing it… (about 15 s)" (I-199).
- Written answers appear as they arrive, with no step bar or "Show the whole answer now" (I-200); far-off bubbles are left out (I-201).
- Fewer controls: the speed menu, A−/A+, the model choice, Full chat panel and Continue are gone from the card; Circle is always beside File (I-202, I-205).
- Chips fit the answer (I-203); the patch fills up to 900 px and ⤢ shows only when it helps (I-204).
- Settings has four tabs (AI and cost, Answers, Stickman, Memory and history), with a truthful cost note, one scrollbar and margins (I-206, I-207).
- A welcome line on the empty card after onboarding (I-208, partly).
- Small fixes: a one-line header, numbered lines, code spans, the paused step label, the focus ring and a shorter right-click menu (I-209 to I-214).

No prompt contract changed.

Verification: 2026-12-11, Linux, private Xvfb, temporary config, canned scripts, no AI calls.
- `npm test`: 234 passed.
- `tools/test-desktop-design.js`: PASS.
- Shot runs as listed in [the tracker](docs/working/answer-card.md#tests-run).

Not checked: the real onboarding hand-over, the right-click menu, live AI. The owner has not checked any of it. Not committed.

## 2026-12-11T17:52:00+05:30 — 20-question audience test, fixes for I-190 to I-195 — awaiting owner verification

Status: implemented on branch `answer-card`; awaiting owner verification; not committed.

- Fixes: "text only" and exact-format questions stay written answers, and exact ones get a one-line answer (I-190, I-195; quick prompt `v50`, Circle `s3`); no redirects are followed for pictures (I-191); Openverse is waited for when the other libraries found nothing usable (I-192); NASA third-party pictures are skipped (I-193); the answer-card picture sits on white and scrolls when enlarged (I-194).
- 20 live questions (children 6 to 10, lawyers and law students, coders, engineers) on the Fast setting, Linux, 2026-12-11: 19 of 20 answers judged 8 or more out of 10 for understandability; scripts in `shots/audience-20b/`. Total cost $0.106. The lawyer's ambiguity question was weak on Fast in 4 of 4 runs and right on Medium in 2 of 2 runs ($0.009 instead of $0.0005 an answer).
- Rendered in the app without AI calls (4 answers): no overlaps; the speech bubble beside a kit lesson's card renders about 8 px tall on a 1280x800 display.
- Checks: `npm test` 229/229; Electron desktop design suite passed (attachments, settings, pause/resume, replay, stop).

## 2026-12-11T17:22:57+05:30 — Linux user test and picture review

Status: tested on an isolated Linux Electron display. Findings recorded for owner review.

- Three live Claude questions exercised an initial answer, a real picture with vision checking and credit, a follow-up, and recall of the first question. Sticky recalled DNS across launches. Text-only routing, dark-theme diagram readability and exact answer format need work. See the [answer-card test record](docs/working/answer-card.md#tests-run) and [open issues I-190 through I-195](issues.md#open).
- Picture review found redirect validation after contact, a blanket NASA rights label, and a fallback that can discard the only usable Openverse image. The fallback was reproduced with mocked search timings. Live honey bee and Saturn searches each downloaded a valid Commons image.
- Linux checks passed: all 228 Node tests, all 10 Python tests, both offline memory scripts and the Electron desktop design suite with simulated input. The three live questions and picture check together logged about $0.0164. macOS, Windows, real input and desktop capture permissions were outside this run.

## 2026-12-11T17:18:14+05:30 — Real pictures from more free libraries — awaiting owner verification

Status: implemented on branch `answer-card`; awaiting owner verification; not committed.

- Real pictures now search Wikimedia Commons, Wikipedia's lead pictures, Openverse and, for space topics, NASA, all free with no key; each picture keeps its author, licence and source ([photo.js](brain/photo.js) `searchAll`). Up to three pictures are checked (was two). Downloads only from those libraries' image servers. Decision [D-037](history.md#d-037--real-pictures-from-several-free-libraries-not-only-commons); issue I-189.
- Settings → Real pictures and the privacy rule in [AGENTS.md](AGENTS.md) now name the libraries.
- Verification, 2026-12-11 on Linux: `node --test brain/photo.test.mjs` passes 12/12 (3 new: source order and de-duplication, NASA for space and a failing source skipped, Openverse credit). Live searches without AI calls for five topics returned Commons, Wikipedia, NASA and Openverse hits in 0.6 to 2.5 s; Openverse and NASA pictures downloaded through the allowlist. Not yet tried in a real lesson with the vision check.

## 2026-12-11T17:06:08+05:30 — Answer card follow-ups: cropped screenshot, marker highlight, card beside Sticky, photos in written answers — awaiting owner verification

Status: implemented on branch `answer-card`; awaiting owner verification; not committed.

- **Screenshot border cut**: the plain viewer border (such as a PDF viewer's grey round the page) is cropped before the picture is shown or sent, so the AI's marks are made on the same cropped picture ([brain/trim.js](brain/trim.js), `setPicture` in [main.js](main.js)).
- **Marker highlight**: `style=highlight` is now a crisp, flat fluorescent-yellow band (`#ffee00`) with no glow or under-stroke ([screen.js](renderer/screen.js) `drawHighlight`). The Circle and kit-screen prompts ask for highlights on words, headings and lines of text, and box or circle only for parts of a picture. `PROMPT_VERSION` v48 → v49.
- **Card beside Sticky**: the card sits directly beside the stickman's resting spot, without the 300 px lane at the screen's edge ([card-layout.js](renderer/card-layout.js)). He walks back to it when the card opens and when a lesson ends ([app.js](renderer/app.js) `stepToCard`).
- **Bubble behind the card (I-188)**: speech bubbles never avoided the answer card, because its size was read as `w/h` from a `width/height` rect (NaN). Fixed in [screen.js](renderer/screen.js) `notesWindow`. Bubbles also get higher spots and stay on screen ([layout.js](renderer/engine/layout.js) `bubbleOffset`), and a far bubble's tail reaches its speaker ([props.js](renderer/engine/props.js)).
- **Real photos in written answers**: with Settings → Real pictures on, a quick answer may start with one `photo` line, shown in the answer card above the answer with its credit; click it to enlarge ([prompt.js](brain/prompt.js) `QUICK_PHOTO_RULES`, [index.js](brain/index.js), [chat.js](renderer/chat.js) `photo()`). Not used for screenshot questions. Only search words go to Wikimedia Commons, as before.
- Verification, 2026-12-11 on Linux X11 (test mode, canned scripts, no AI calls): `npm test` passed 225/225 (new [trim.test.mjs](brain/trim.test.mjs) and a prompt test); `tools/test-desktop-design.js` passed. Shot runs checked frame by frame: a grey-bordered screenshot cropped to the page with marks lined up, the marker highlight, the bubble above the card with its tail reaching Sticky, and a canned photo in a written answer. Not yet checked: live AI photo choices and the real Wikimedia fetch for a quick answer.

## 2026-12-11T16:43:11+05:30 — One answer card; drawings only when they help (D-036) — awaiting owner verification

Status: implemented on branch `answer-card`; awaiting owner verification; not committed. Incomplete until the owner checks it.

- Changed, at the owner's request (a "what is a turtle?" screenshot: notes, ask box and stickman not tied together; a board only when something needs drawing) ([D-036](history.md#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words), tracker [answer-card.md](docs/working/answer-card.md)):
  - **Answer card** beside the stickman replaces the notes panel, the ask box and the floating lesson bar ([chat.js](renderer/chat.js), [chat.css](renderer/chat.css), [index.html](renderer/index.html), [notes.js](renderer/notes.js) `AnswerNotes`, [lesson-controls.js](renderer/lesson-controls.js), new [card-layout.js](renderer/card-layout.js)). Header: the question, A−/A+, History, ⚙, ×; drag to move (kept in `localStorage` `sticky.answerCard`). "Did you mean" chips from `answer kind=alt`. Source strip (screenshot thumbnail, selection, file). Answer lines, with the current kit step's numbered line highlighted (I-171). Step bar while a drawing plays: dots, "Step x of n", speed, ⤢ Bigger, ◀, ❚❚/▶, ▶▶, Didn't get it, ■ Stop. Chips after an answer: Show me (draws it), Simpler and Example (written follow-ups), Copy, ↻. During guidance the title is the goal and the button "Tell Sticky". The stickman steps to the card's edge when it opens (`stepToCard`, [app.js](renderer/app.js)). Go deeper left the UI.
  - **Drawing patch**: kit lessons draw in a frameless 16:9 patch (about 560 px) beside the card, with no whiteboard, dim or handles; ⤢/⤡ toggles the old board size ([screen.js](renderer/screen.js), [kitcard.js](renderer/engine/kitcard.js)). Kit captions use a bubble sized to the patch. Engine lessons keep the whiteboard, placed beside the card.
  - **Screenshot**: a thumbnail in the card; the full picture opens beside it when the answer marks it or the thumbnail is clicked ([picture-card.js](renderer/picture-card.js)).
  - **Settings → Lessons → Answers**: "Draw when it helps" (`quick`, default) / "Always draw" (`board`).
  - **Brain**: local question type ([qtype.js](brain/qtype.js): define, how, compare, page, solve, other). With "Draw when it helps", `answerMode` ([index.js](brain/index.js)) draws for Show me, a how or compare question, or explicit draw words; written otherwise (a screenshot, selection or file too, unless how or draw words). Words only; Claude never picks. Every drawing is a kit lesson; one asked on Low runs on Medium (`kitTier`, logged as `tier` with `chosenTier`); `STICKY_KIT_LOW=1` keeps Haiku for trials (I-159). Prompt: a `QUESTION TYPE:` line in every user message, one answer shape per type, `kind=alt`, kit how = one step per numbered line; `PROMPT_VERSION` v47 → v48 (kit and Circle hashes change too). The `start` event carries `qtype`; threads mark alt lines "(other meaning)".
- Fixed (owner report, Linux desktop): the screenshot picture was invisible, only the marks on it showed, because the overlay draws only inside its X11 shape and the picture card reported only its bar. `PictureCard.rects()` now includes the picture, and [stage.js](renderer/engine/stage.js) `reportHitRects` includes the kit card, which had the same problem in the patch (I-180). New test hook `SHOT_SHAPE=1` logs the drawing region.
- Docs: tracker, D-036 (with notes on D-034, D-032, D-016, D-015), product design, architecture, scripts, settings and data, testing, README. Issues: I-159, I-167, I-168, I-171, I-175 updated; new I-180 to I-187.
- Verification (2026-12-11, Linux, agent only, test mode with canned lessons, no AI calls): `npm test` 220 passed, 0 failed. `tools/test-desktop-design.js` PASS (it failed before on "history reachable without a current conversation"). `brain/threads.test.mjs`, `brain/history-wiring.test.mjs`, `tools/test-memory-prompt.js`, `tools/test-memory-wiring.js` OK. With `SHOT_SHAPE=1` the drawing region held the picture rect `[16,456,1104,696]` and the patch rect. Not checked: dragging the card, Retry, 3D in the patch, live AI answers with v48, dark theme, macOS and Windows (I-186); README screenshots not refreshed (I-187).
- Reference: pending (not committed).

## 2026-12-11T15:21:04+05:30 — Remove the friend, climbing, spoken voice, PDF reader window and growth (D-035) — awaiting owner verification

Status: implemented on branch `remove-extras`; awaiting owner verification; not committed. Incomplete until the owner checks it.

- Removed, at the owner's request ("remove whatever you think is useless, keep guidance and 3D"; "keep the throwing and bouncing"), to focus on ask / screenshot → notes → animate on request, plus guidance and 3D ([D-035](history.md#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth)):
  - The visiting friend and its two-player games (`renderer/friends.js`, `games.js`, setting `friends`), macOS window climbing (setting `climb`, the JXA window watcher, the `windows` IPC, the `perch` pose) and the tray demos "Bird hunter" and "Witness positions". Throwing and bouncing stay (I-22 stays open).
  - The stickman's spoken voice (Kokoro): `brain/voice.js`, `renderer/voice.js`, settings `voice` and `voiceName`, the prompt's voice rules and `speak=` (old lessons' `speak=` is parsed and ignored). Settings → Voice is now **Talk** (only "Talk to me", hold-to-talk with local Whisper). `kokoro-js` removed; `@huggingface/transformers` 3.8.1 is now a direct, exact dependency; the GPL `phonemizer` (espeak-ng) is gone from package-lock.json (I-43). `tools/capture-heart-video.js` records silently and `encode-heart-video.sh` makes no audio track.
  - The PDF reader window ("Read a PDF together…", `reader/`, ReaderRunner, the reader prompt r5 and chat prompt c6, `reader:*` IPC, `tools/make-sample-pdf.js`). PDFs still open through Open a file, drop or attach ([context.js](brain/context.js), pdfjs-dist).
  - Growth (`brain/growth.js`: the lesson journal, moves learned from watched lessons, pace, "YOUR RECIPES", the HISTORY WITH THIS USER prompt block, `growth.json`, Settings → Memory "Lesson habits"). Built-in recipes ([recipes.txt](data/recipes.txt)) and a lesson's own `recipe … end` block stay; `parseBlock` moved to [recipeblock.js](brain/recipeblock.js) with [recipeblock.test.mjs](brain/recipeblock.test.mjs).
  - Old settings keys `friends`, `climb`, `voice`, `voiceName` are deleted when settings load.
- Prompt: desktop `PROMPT_VERSION` v45 → v47 (v46 voice removed, v47 growth and reader removed); per-form, Circle (`s2-`) and kit hashes change on their own, so older cached lessons no longer match.
- Test hooks: removed `SHOT_WINDOWS`, `SHOT_GAMES`, `SHOT_VOICE`, `SHOT_VOICE_NAME`, `SHOT_MUTE`, `SHOT_GROWTH`, `SHOT_READER*`, `SHOT_SETTINGS=voice`. `SHOT_TALK` now takes a recording: `SHOT_TALK=/abs/file.wav@ms`. The Stickman tab opens with `SHOT_SETTINGS=tab:look`, Talk with `tab:talk`. `SHOT_DRAG=place` now logs the drop position.
- Fixed: the `SHOT_GUIDE` test hook passed `'en'` as the glide argument to `startGuide` ([app.js](renderer/app.js)) and failed with "couldn't see your screen".
- Docs: README, architecture, product design, settings and data, scripts, testing and the working trackers no longer describe the removed features; D-035 added to history, with notes on D-005, D-006, D-007, D-010 and D-028. Issues: I-2–I-6, I-16, I-23, I-25, I-43, I-45, I-51, I-53, I-70, I-114 marked removed with their feature (awaiting owner verification); I-44, I-56, I-73, I-110, I-122, I-124 updated; new I-176 (missing `blog-1` fixture), I-177 (`memory.signal('doubt')` has no caller), I-178 (stale "Just for fun" Settings code), I-179 (the landing page in `site/` still shows the voice and the PDF reader; not changed).
- Verification (2026-12-11, Linux, agent only, no AI calls): `npm test` 197 passed, 0 failed. Test-mode replays (`npm run shot` with canned scripts) of the removed and kept paths; guidance replay works with `SHOT_SCREENSHOT=forex-page` (the documented `blog-1` fixture is missing, I-176); a scratch 2-page PDF opened as a file. Not checked: the owner's use of the app, live AI answers with the new prompt, macOS and Windows.
- Reference: pending (not committed).

## 2026-12-10T00:30:00+05:30 — Ask about your own screenshot: it shows in Sticky by itself — awaiting owner check

- A screenshot you take (a new image in Pictures/Screenshots, or a "Screenshot…" file in Pictures or on the Desktop) now pops up in Sticky: shown on the left of the screen with a small "Your screenshot ×" bar, and the ask box opens with it attached ("Ask about your screenshot, or just press Enter"). Pasting a picture (Ctrl+V) or dropping one into the box, or picking one with File, does the same. Owner: "can't paste it; when I take the ss it should directly show in my app".
- It works like Circle on that picture: the picture goes to the AI only when you ask, and the stickman's boxes, highlights and arrows are drawn on the shown picture (its place on the overlay is the screen map). It stays up for more questions until × ([picture-card.js](renderer/picture-card.js), [main.js](main.js) `setPicture`, `explainPicture`, `startScreenshotWatch`; [screenshot.js](brain/screenshot.js) `preparePicture`; [chat.js](renderer/chat.js) paste and drop). Settings → Look → Show my new screenshots (`watchShots`, on by default) turns the folder watch off.
- Verification (2026-12-09, Linux, no AI calls): `npm test` 198 passed. Real renderer with a test fixture as the new screenshot (`SHOT_PICTURE=forex-page` / `photosynthesis-page`): the picture shows on the left and the box opens with "Your screenshot"; a canned forex answer replayed on it put the section box and row highlights on the right rows of the picture, notes on the right. Not yet tried: real paste, drag-drop, a real screenshot file, a live answer (I-175).

## 2026-12-09T23:30:00+05:30 — The simple ask box is back; the full chat panel is a setting — awaiting owner check

- Tapping the stickman opens the first ask box's look again: a paper speech bubble above his head with a tail, a handwritten "How can I help?", ⚙ and ×, one field, File, the Whiteboard switch, Ask, and "Enter to ask · Esc to close". History, Circle, Previous circle, Temporary chat and the model choice are hidden. Owner's request: "the first one was right, or make the panel a setting". Settings → Look → Full chat panel (`fullChat`, default off) brings back the full panel. Same element and logic ([chat.js](renderer/chat.js) `simple`, `placeBubble`; [chat.css](renderer/chat.css); [index.html](renderer/index.html)); with a whiteboard up the box returns to its old place beside the board.
- The Whiteboard switch left the box too (owner: "remove whiteboard thing if you think it should not be there"). The board stays: an explicit ask in the question brings it ("draw it", "animate how…", "on the whiteboard", "visualise this", "with an animation", "act it out"), shown as a hint in the box; Settings → Answers → Whiteboard still makes every answer a board. Ordinary words such as "explain this diagram" or "what is CSS animation" stay quick answers ([index.js](brain/index.js) `ASK_BOARD`, `answerMode`; test [answermode.test.mjs](brain/answermode.test.mjs)). This loosens the 2026-12-02 rule "the board comes only when the user turns it on": the question's words now count as turning it on; Claude still never picks.
- Verification (2026-12-09, Linux, no AI calls): `npm test` 198 passed. Opened in the real renderer (`SHOT_ASK=__open__`, temporary config): the bubble sits above the stickman with its tail on him; with `fullChat: true` the full panel shows as before. Not yet tried: asking from the bubble, a lesson starting from it, the stickman walking while it is open, dark theme.

## 2026-12-09T20:37:00+05:30 — The answer text first: a notes panel, and the user's prompt decides (D-034) — awaiting owner check

- Every desktop and Circle answer (quick, whiteboard, kit; not the PDF reader) now writes the plain answer a chatbot would give, as `answer text="..." [kind=head|item|row|tip]` lines, shown in a new notes panel beside the stickman ([notes.js](renderer/notes.js); headings, "Term: meaning" in bold, tables, a "Remember" tip; Copy, fold and ×; it stays after the answer until the next one). Speech bubbles stay short. See [D-034](history.md#d-034--the-answer-text-first-a-notes-panel-and-the-prompt-decides).
- Whiteboard off: no animation; in Circle the stickman marks and points at each part of the page while its notes appear; for an own question it points at each line. Whiteboard on: all answer lines first, then the kit steps (or the engine board on Low) animate that text, in one call.
- The prompt decides: the fixed caps (1 to 3 bubbles, note cards of 2 to 6 short items, at most 5 marks) are removed from the quick and Circle prompts; the learner's wishes now reach quick answers and Circle too, with "like a kid" and "the whole page" added ([prompt.js](brain/prompt.js) `ANSWER_TEXT`, `wishesLine`). The conversation history keeps the answer lines as what was said ([threads.js](brain/threads.js)).
- Verification (2026-12-09, Linux, no AI calls): `npm test` 193 passed (new tests for the answer rule in every form, the wishes in quick and Circle messages, and answer lines in the history). Replayed in the real renderer with hand-written scripts (`--no-sandbox`, temporary config): a quick backprop answer (the panel fills above the stickman, bubbles stay free; a first try put bubbles under the panel, fixed), a kit heart lesson with answer lines first (panel top left, board bottom right, no overlap), and a Circle on a forex textbook page fixture (marks on each table row, panel on the right off the page). Not done: live AI answers (does Claude follow the new form, time to first step, cost) and a bench comparison (I-170).
- Owner's first live try (2026-12-09, a forex textbook page, Circle, Whiteboard off, Claude and Codex): notes too vague (Codex put four terms in one line, no examples), highlighting weak (one big box per section), too slow (voice on: 20-30 spoken words per line, and each note line waited up to 1.6 s), and the panel could not be moved or resized. Changed: the prompt now asks for good notes (one term per line with an everyday meaning and a real example, tables with an example column for 3 or more terms, a numbered heading per section, nothing skipped, a worked example for a hard idea, a "Quick revision" table at the end); on the page, a box round each section and a tight highlight round each row as its note appears, earlier row highlights fade; one say per section and spoken lines of at most 15 words; note lines wait 350 ms (table rows 150 ms). The panel moves by its header, resizes from its corner, has A−/A+ text size, and remembers all three (`localStorage`). Replayed the forex page again (same fixture, no AI calls): row highlights on the exact rows, the whole script in about half the time. Moving and resizing by hand not yet tried. `npm test` 193 passed.
- Tester round (2026-12-09T22:10+05:30, Linux): a tester agent ran 8 live Sonnet lessons (Circle on a forex page and a photosynthesis page, own backprop questions; Whiteboard on and off; about $0.29) and found row highlights that did not match the note shown, tables run together, a panel that jumped across the screen and hid under the chat, a board that waited ~60 s and covered the asked-about diagram, and notes that copied the page. Fixed, awaiting owner check:
  - Row highlights ride on the answer line: `answer kind=row box="x0,y0,x1,y1" text=...` (Circle) lights that page row as the note appears and fades the earlier ones; snapped like marks ([screen.js](renderer/screen.js) `do_answer`, [snap.js](brain/snap.js)); the Circle and kit Circle prompts ask for it instead of separate highlight marks, with a short table example ([prompt.js](brain/prompt.js) `screenRules`, `KIT_SCREEN_RULES`). Standalone `mark` stays for section boxes and parts of pictures; old scripts play as before.
  - Notes panel ([notes.js](renderer/notes.js)): a row with another number of cells starts a new table; a numbered section box's label becomes the heading when the next line is not one (`sectionHead`); the side and column are chosen once per answer, then it only moves up or down and gets shorter to keep off the board, kit card, chat and circle (`freeRuns`), folding when there is no room; **Show all** puts every line written so far in at once (`showAllNotes`).
  - Page marks: underlines are thin and right under the words; a box mostly outside the circled image is not drawn (warning, kept as an anchor); a new numbered/labelled section box fades the earlier section boxes and row highlights. The board stays beside the circle down to 55% of its size (was 70%) instead of covering the page. Answer lines get no 350 ms step gap ([runner.js](renderer/engine/runner.js)).
  - Prompt: Example cells must be concrete (numbers or a named situation), a page list of 3+ items is a table, "the whole page" includes sub-headings, "for my exam" adds a "Likely exam questions" heading, Quick revision header "Term | Remember it as", a say never repeats a line or heading, "board rows and tables" (not answer rows) are what the quick form skips, a kit Circle's PART 1 has at most 3 says, a diagram question is answered on the diagram, and a worked example's numbers follow the network drawn.
  - Kit: a photo that will not come (failed, or `ready()` gave up) draws nothing, not its frame and title behind the fallback drawing ([kit.js](renderer/kit/kit.js) `K.photo`).
  - Verified: `npm test` 195 passed, 0 failed (new [notes.test.mjs](renderer/notes.test.mjs), answer-box snapping in [snap.test.mjs](brain/snap.test.mjs), contract checks in [prompt.test.mjs](brain/prompt.test.mjs)). Canned replays of the tester's own scripts over the fixtures (frames looked at): run 1 (tables split, headings "1."-"3.", earlier boxes faded, panel kept right; Show all via `SHOT_CONTROL=notes-all@15000`), run 7 (thin underlines; the off-crop box skipped with a warning), run 8 rewritten with `box=` rows (each row lit with its note), run 2 (panel stays right and shrinks above the board), run 4 (board beside the circle, not over Figure 6.1; failed photo leaves no frame), run 5 (panel stays above the stickman to the end). Live re-runs, Sonnet, Linux: run 1 first line 1.9 s, $0.056, every section with a heading and `box=` rows, examples with numbers, panel stayed right; run 2 first line 1.6 s, kit head 12.3 s, $0.077, 2 says in the page part, board at about 42 s (was about 64 s; a replay of the same script after the step-gap fix: about 28 s), panel above the board; run 4 first line 2.5 s, $0.034 + $0.033 picture, board at about 24 s (was about 60 s) beside the circle; run 8 first line 1.7 s, $0.026, rows lit with their notes, "Likely exam questions" added.
  - Not verified: the chat-avoid rule with a real chat open beside the panel (unit test only; the replays have no chat and the live chat sat under the circle), dragging or resizing the panel by hand, Show all during a live stream, backprop kit numbers (finding 10; prompt line only), the auto-fold. Still open: [I-171 to I-174](issues.md).
- Branch `text-first-answers`. Not committed.

## 2026-12-09T17:00:41+05:30 — Kit lessons: the learner's wishes, formulas back, a network that shows numbers, Back / Next / Didn't get it, kit-aware questions mid-lesson — awaiting owner check

- Wishes (owner: "dont let claude decide"): the learner's own words about how to be taught ("with ease", "with pictures", "a real photo", "in 3D", "with an example", "an analogy", "the formulas", "step by step", "quickly") become a `WISHES` line in the kit message that the prompt puts before its own rules; "step by step" makes the lesson deep, "quickly" short. A photo wish with photos off in Settings is dropped. `wishesFor` in [prompt.js](brain/prompt.js), new test in [prompt.test.mjs](brain/prompt.test.mjs).
- Formulas: `K.math` is back in [kit-spec.md](renderer/kit/kit-spec.md) (it was out since the I-166 revert, so formulas showed as plain text).
- Kit: `K.layers` (the network) can show numbers on nodes (`value`) and on links (`weight`: thickness and colour follow the value, and setting it again animates learning), run the error backward in red (`back`), and give points for arrows (`at`, `linkAt`); small networks get bigger nodes ([kit.js](renderer/kit/kit.js)).
- Kit layout (I-169): the drawing zooms to fill the card (auto-fit, up to 1.4x; a little out, down to 0.82x, when it runs off the card; off with a 3D model), small text is drawn 1.35x (was 1.25x), grey text is darker, a moving packet keeps its words on its pill and fades in and out at its ends so it does not sit on the parts it joins. Judged on 10 saved lessons of different kinds (animal cell, compound interest, earthquakes, fractions, French Revolution, microwave, Mona Lisa, recursion, seasons, who/whom; Sonnet, 2026-12-08 scripts, replayed, no lesson calls): overall 6.2 → 6.3 with the packet and size changes (understand 7.0 → 7.1); animal cell 8, fractions and compound interest 7. Two earlier runs were spoiled by the board being resized while they played.
- Tried, not kept: Sonnet at effort medium instead of low (`STICKY_EFFORT`, a test switch in [claude.js](brain/claude.js)). Same 5 questions (earthquakes, French Revolution, microwave, seasons, who/whom), judged in the same session: low 5.0 overall, medium 4.4; output 9,026 vs 8,048 tokens for the 5 lessons; median first line 2.9 vs 3.9 s (one 11.2 s). Lessons stay at low.
- Fixed: `K.math` showed raw TeX when Claude doubled the backslashes once too often (`\\text{...}`); it now repairs a doubled backslash before a letter.
- Kit lessons (2026-12-09, afternoon; awaiting the owner's check): the stickman says each step in his own speech bubble, placed in the card's bottom strip (the caption bar is off), and turns and points his arm at what each step makes, pulses, glows or rings (I-167; a dashed line from his hand was tried and dropped: the judge read it as a stray arrow). Speech bubbles stay on screen under the auto-fit zoom; the zoom also shrinks a drawing that runs into the bubble strip (lowest zoom 0.72). Drawn pictures get a 7% / 5% margin round their frame (labels at the edge were cut), are at least 600 x 390, and the illustrator is told to keep labels inside x 20 to 780 (compact picture prompt v2).
- Tried, not kept: one example lesson (fractions) in the kit prompt. Same 5 questions, judged in the same session (Linux, 2026-12-09): with the example 4.4 overall, without 4.8; output 7,726 vs 9,026 tokens. Then the 5 old-prompt lessons replayed on the fixed kit: 5.0 (understand 6.2).
- Lesson controls (I-168): **◀ Back**, **Next ▶**, **Didn't get it** in kit lessons ([lesson-controls.js](renderer/lesson-controls.js), [screen.js](renderer/screen.js) `playKit`, `kitNext`, `kitBack`, `kitNav`; the kit's clock rate `K._rate`, `op: 'rate'`).
- Questions mid-lesson: a small one gets a written note from Haiku; one that asks to be shown ("show me how", "how does", "draw") gets a 2-3 step lesson on the board ([app.js](renderer/app.js) `askDetour`, [main.js](main.js) `explain-ask`). In a kit lesson the card is set aside during the detour and comes back where it was (`KitCard.setAway`); a broken answer does not redo the lesson. "Didn't get it" asks for the step on screen again, simpler, the same way.
- Tried and removed: a rule asking every lesson to be easy with one worked example. Owner's 10 AI and OS questions, Sonnet, judged in the same session: committed prompt 4.9 overall (understand 5.8), with the rule 4.6 (5.6). Both share the same top complaints, tiny text and overlaps (I-169).
- Verification (2026-12-09, Linux): `npm test` 191 passed, 0 failed. Replays with no AI call: a demo of the new network moves; Back and Next on a 7-step lesson (`SHOT_CONTROL`), 0 failures. Not checked live: Didn't get it, and questions mid-lesson in a kit lesson (both make AI calls). Docs: [product design](docs/explanation/product-design.md), [architecture](docs/explanation/architecture.md).
- Commit: not committed yet.

## 2026-12-09T16:07:17+05:30 — Cleanup: unused files removed — awaiting owner check

- Removed from Git (owner asked, 2026-12-09; all still in Git history): `work/sticky-reader-concept.html`, `work/visual-polish.patch` and `work/visual-test-report.md` (an old mock-up, patch and report), and `tools/spike-codeanim/` (the finished code-animation spike, D-032; older entries below still link to it).
- Deleted locally (not in Git): `shots/` except 4 bench runs (`shots/bench/2026-12-08T20-58-43-claude-smart`, `2026-12-09T07-02-33`, `2026-12-09T07-17-17` and `2026-12-09T10-24-45`, the I-164 and I-166 evidence), the `tools/kit-demos/render-*` replay folders and `tools/__pycache__/`. `shots/` went from 738 MB to 141 MB. Older evidence paths under `shots/` in this changelog and in issues.md no longer exist locally.
- Commit: not committed yet.

## 2026-12-09T16:05:59+05:30 — Kit lessons back on the 2026-12-08 prompt (I-166) — awaiting owner check

- Finding: concrete picture-and-words rules in the kit prompt scored worse, not better: judge mean 4.4 against 6.2 for the 2026-12-08 lessons on the same 5 questions, judged in the same session (one lesson broke). Every round written with the 2026-12-09 prompt has scored lower than the 2026-12-08 lessons. The rules were removed (never committed).
- Changed (owner: "use the old prompt only then"): [kit-spec.md](renderer/kit/kit-spec.md), the bulk of the kit prompt, is back to its 2026-12-08 text. The `K.math`, `ring` and text-size docs moved to [kit-explainers.md](renderer/kit/kit-explainers.md), which is not in the prompt. The kit code is unchanged, so `K.math`, part-shaped rings and bigger small text still work. The prompt version changes, so saved kit lessons are written fresh.
- Verification (2026-12-09, Linux): `npm test` 190 passed, 0 failed (one earlier run had 1 failure that did not repeat). Not re-tested live with the old prompt and today's kit code.
- Commit: not committed yet.

## 2026-12-09T15:41:36+05:30 — Later first line in kit lessons is the API's wait (I-164)

- Finding: the later first line on 2026-12-09 (median 2.3 s → 3.0-4.8 s) is time before Claude writes anything, on the API side. Writing speed, the first step's length and hidden output were unchanged; a run with the older, shorter prompt was already slow; Claude Code 2.1.339 and 2.1.340 make the same single request, and a one-word Sonnet reply waited 0.9-4.9 s for its first event on both. Details in [issues.md](issues.md) (I-164).
- Added: `apiStartMs` in the usage log, the time from sending the question to the API's first event ([claude.js](brain/claude.js), [index.js](brain/index.js)); `tools/lesson-bench.js` prints its median next to the median first line. How to read it: [testing guide](docs/how-to/testing.md).
- Verification (2026-12-09, Linux): `npm test` 190 passed, 0 failed; one real one-word Sonnet call returned `apiStartMs: 3016`.
- Commit: `feat: log the API's first-event time per lesson (I-164)` on `english-only-and-test-baseline`.

## 2026-12-09T13:04:39+05:30 — Kit caption waits for the stickman (I-165)

- Fixed: at the start of a kit lesson the stickman ran across the kit card's caption bar and covered its words. The caption bar is now hidden while he runs to the board and fades in when he arrives, when he starts saying it ([kitcard.js](renderer/engine/kitcard.js) `holdCaption`, [kitcard.html](renderer/kitcard.html), [kit.js](renderer/kit/kit.js) `K._captionHold`, [screen.js](renderer/screen.js) `openKitCard`).
- Verification (2026-12-09, Linux): replay of `tools/kit-demos/heart.txt` at 1 s frames: no caption while he runs, caption after he arrives. `npm test` 190 passed, 0 failed. Owner checked in the app, 2026-12-09.
- Commit: `fix: kit caption waits for the stickman (I-165)` on `english-only-and-test-baseline`.

## 2026-12-09T12:56:41+05:30 — Maths formulas in kit lessons; explainer parts built but kept out of the prompt (I-161 to I-164)

- New: `K.math(tex)` draws typeset formulas. [mathsvg.js](brain/mathsvg.js) runs MathJax 3 (`mathjax-full`, a new dependency) in the main process and turns TeX into an SVG; the kit card asks for it through `K._host` ([screen.js](renderer/screen.js), [preload.js](preload.js), [main.js](main.js)) and draws the picture. Bad TeX warns and shows plain text. MathJax rather than KaTeX because KaTeX needs fonts the sealed card cannot load.
- New in [kit.js](renderer/kit/kit.js), not in the prompt: `K.chain`, `K.trace`, `K.graph`, `K.cycle`, `K.compare`, `K.timeline`. Their docs are in [kit-explainers.md](renderer/kit/kit-explainers.md). Also: icon aliases (bank, money, shop and others draw the nearest icon); graph line names kept apart.
- Verification (2026-12-09, Linux): `npm test` 190 passed, 0 failed; demo replays of every part in `tools/kit-demos/explain-*.txt`. Four live rounds of 5 Sonnet questions with the parts in the prompt: 20-45% fewer output tokens, but the judge scored them lower each time (6.2-6.6 → 4.8-5.2), so they were taken out of the prompt (I-161). The state that ships (only `K.math` added to the prompt) has not had a live round.
- Decision: MathJax rather than KaTeX, [D-033](history.md#d-033--mathjax-for-formulas-in-kit-lessons); the owner approved the commit 2026-12-09.
- Planned: automatic layout with dagre (I-163). Open: later first line in these rounds (I-164).

## 2026-12-09T11:13:37+05:30 — Steadier snap timing test (I-157)

- Fixed (I-157): "a large box on a large image is fast enough to run on every line" in [snap.test.mjs](brain/snap.test.mjs) timed one cold call, which took 204 ms now and then while the test files run in parallel. It now warms up once and takes the best of 3 timed calls; the 200 ms limit is unchanged.
- Verification (Linux, 2026-12-09): `npm test` passed 8 runs in a row (187 tests each).
- Commit: `test: steadier snap timing test (I-157)` on `english-only-and-test-baseline`.

## 2026-12-09T11:05:33+05:30 — Low kit lessons fall back to the engine when Haiku is silent (I-159)

- Added (behind the test switch `STICKY_KIT_LOW=1` only; Low without it is unchanged): when a Low kit lesson has written no text `STICKY_KIT_LOW_WAIT_MS` after the call starts (default 4000; Haiku writes at about 1.3 s when it does not think, and 7 to 32 s when it does), the brain sends `kitslow` ([index.js](brain/index.js)), and the overlay takes the broken-kit path ([app.js](renderer/app.js) → `kit:failed`): the kit call is dropped and the same question is asked again as an engine lesson, with no new conversation turn. The abandoned call is not in the usage log (as for any cancelled request).
- Verification (Linux X11, 2026-12-09): `npm test` passes (one earlier run had an intermittent failure, likely I-157; the rerun passed). Live, Haiku, temporary config, `STICKY_KIT_LOW_WAIT_MS=500` to force it: "What causes inflation?" logged `Low kit lesson silent after 500 ms`, then `[kit] lesson 1 broken (slow start)`, and the engine lesson's first line came 1.4 s after it; the frames show the engine lesson on the board and the chat at "1 question". The default 4 s wait was not tried live by the agent. Owner checked (2026-12-09). Documented in [architecture.md](docs/explanation/architecture.md) and [testing.md](docs/how-to/testing.md).
- Commit: `feat: Low kit lessons fall back to the engine when Haiku is silent (I-159)` on `english-only-and-test-baseline`.

## 2026-12-09T11:02:02+05:30 — Bigger kit text judged; the judge varies between days

- Result (investigation): the 5 Sonnet bench lessons (electric-circuit, inflation, protein-synthesis, python-loop, supply-demand) replayed with the bigger kit text and judged (`tools/bench-render.js --judge`, Sonnet judge), and the old sheets (`render-2026-12-08T21-07-36`, the text before the change) judged again in the same hour. Means, old → bigger text: readable 4.2 → 5.2, layout 5.0 → 5.2, understand 7.0 → 6.8, overall 6.0 → 6.2. The same old sheets had scored readable 6.6 and overall 6.8 the night before: the judge's scale moves between sessions, so compare only sheets judged in the same run. Remaining complaints are about content and the teacher overlapping the caption at the start, not text size.
- Evidence: `shots/bench/2026-12-08T20-58-43-claude-smart/render-2026-12-09T05-26-03/report.md`; the re-judge of the old sheets was printed only (10 judge calls in all, about $0.20).
- Commit: `docs: bigger kit text judged; the judge varies between days` on `english-only-and-test-baseline`.

## 2026-12-09T10:52:00+05:30 — Haiku kit thinking: not only the photo line (I-159)

- Result (investigation, no product change): raw stream captures of Haiku kit calls on 5 questions (pythagoras, inflation, python-loop, seasons, animal-cell; Linux, Claude Code 2.1.340, 2026-12-09). With the clearer photo line in the message, 3 of 5 still began with a thinking block (7 to 27 s before any text). With photos off, 4 of 5 wrote text from 1.2 to 1.5 s, but animal-cell thought for 32 s (it had started at 1.5 s with photos on, writing a photo line). So Haiku decides per question whether to think before writing kit code; the photo line makes it more likely, and no CLI setting tried turns it off. About 10 Haiku calls, under $0.03.
- Consequence: Low stays on engine lessons (default); `STICKY_KIT_LOW=1` remains a test switch.
- Commit: `docs: Haiku kit thinking is not only the photo line (I-159)` on `english-only-and-test-baseline`.

## 2026-12-09T10:44:56+05:30 — Bigger text in kit cards

- Changed: the kit card shows the 1280-wide canvas at about 0.7 on a 1920 x 1200 screen (the board in bench replays: the card about 880 px wide), so 18 px labels read as about 12 px and box subtitles as 10 (bench judge 2026-12-09: "text tiny"). `fit()` in [kit.js](renderer/kit/kit.js) now draws text under 24 px 1.25x bigger (`TEXT_K`), with its width limits unchanged, so long text still wraps or shrinks; captions and titles keep their sizes. Two follow-ups found in the replays: a meter's value grew and squeezed its label smaller, so meter values keep their old size; a box's title and subtitle overflowed short boxes, so box text now also shrinks until it fits the box's height. Label side checks in the heart and engine parts measure at the new size. Noted in [kit-spec.md](renderer/kit/kit-spec.md), so the kit prompt's version changes.
- Verification (Linux X11, 2026-12-09): `npm test` passes. Replays of saved Sonnet bench lessons with no AI call (python-loop, inflation, protein-synthesis, supply-demand, electric-circuit): 0 overlaps, 0 warnings; compared by eye with the same frames from before: labels, cards, chips, checklists, bar values and sub-captions visibly larger and not clipped; boxes with a subtitle stay at about their old size. Not judged by the vision judge. Owner checked (2026-12-09). Evidence: `shots/bench/2026-12-08T20-58-43-claude-smart/render-2026-12-09T05-05-03/` and `render-2026-12-09T05-13-47/`.
- Commit: `feat: bigger text in kit cards` on `english-only-and-test-baseline`.

## 2026-12-09T10:29:40+05:30 — Kit card opens before the first step is written; bench judge parse fix (I-160)

- Where the kit's first movement goes (Linux X11, 2026-12-09): in a replay the card is ready 50 ms after the first step reaches the overlay, so the wait is the model. Live raw streams on Sonnet: the first step's `kit caption=` line came at 2.9 to 3.3 s (cold process), its `end` 0.9 to 1.3 s later (350 to 400 characters of code). Nothing showed in that time.
- Changed: [codeblock.js](brain/codeblock.js) calls `onKitHead({ caption, title })` when a kit step's head arrives; the brain sends the first one as a `kithead` event and logs `kitHeadMs`; the overlay (`ScreenRunner.kitHead`, [screen.js](renderer/screen.js); [app.js](renderer/app.js)) opens the kit card with its title then, while the step's code is still coming. Not on the real page of a Circle (the board opens with the first kit step there, as before). Not a prompt change.
- Fixed (I-160): `parseJudge` in [tools/bench-render.js](tools/bench-render.js) reads the first complete JSON object; the 5 saved Haiku kit replies now all parse (5, 3, 3, 5, 3).
- Verification: `npm test` passes (186 tests, plus a new collector test and a new judge test). Live through the brain, Sonnet, 2 questions (python-loop, inflation; $0.029): `kithead` came 0.74 s before the first full step both times (2.23 against 2.98 s, 3.45 against 4.18 s). Owner checked (2026-12-09).
- Commit: `feat: open the kit card before its first step is written; bench judge reads the first JSON (I-160)` on `english-only-and-test-baseline`.

## 2026-12-09T10:18:53+05:30 — Haiku (Low) kit lessons: judged, and why the first line is slow

- Result (investigation, no product change): the 5 saved Haiku kit lessons and the 5 engine lessons for the same questions were rendered and judged (`tools/bench-render.js --judge`, Sonnet judge). Overall mean: kit 3.8 (animal-cell 5, python-loop 5, inflation 3, pythagoras 3, seasons 3), engine 2.0 (1 to 3); understand 4.6 against 2.8. Both are far below Sonnet kit lessons (6.7). Haiku kit lessons are short: 4 steps, 18 to 27 s; the judge's main complaints were tiny text, the board mostly empty around a small card, pythagoras with no proof, and contradictory labels in seasons.
- Slow first line: Haiku thinks silently before the first kit step, and only when the message says `REAL PHOTOS: on` (I-159). Raw stream captures of the pythagoras kit call (Linux, Claude Code 2.1.340, 2026-12-09): with photos off, 4 of 4 runs wrote text from 1.2 to 1.5 s with no thinking block; with photos on, 3 of 3 runs began with a thinking block of 15 to 30 s (4,000 to 7,600 output tokens) before any text. `--effort` is already `low`; `MAX_THINKING_TOKENS=0` and `--settings {"alwaysThinkingEnabled":false}` did not stop it (2 of 3 runs still thought). A clearer photo line in the message ("a photo only if the subject is a real thing whose look teaches; for maths, code, money or ideas: no photo, start the first step at once") cut it to 1 of 3 runs. About 14 Haiku calls, under $0.04.
- Evidence: `shots/bench/2026-12-08T21-36-13-claude-fast/render-2026-12-09T04-39-02/report.md` (kit), `shots/bench/2026-12-08T21-36-16-claude-fast/render-2026-12-09T04-41-45/report.md` (engine), `shots/bench/2026-12-09T04-39-10-claude-fast/report.md` (thinking test through the brain). Two kit judge replies did not parse (I-160); their scores were read from the raw replies.
- Commit: `fix: kit picture rings light the part in its own shape (I-158)` on `english-only-and-test-baseline`.

## 2026-12-09T10:04:39+05:30 — Kit picture rings light the part in its own shape (I-158); Low kit test switch

- Fixed (I-158): `ring()` on `K.picture` in [kit.js](renderer/kit/kit.js) no longer draws an ellipse round a measured box. The ringed part is drawn with a glow in its own shape and the other parts fade back; one part is lit at a time (ringing the next one puts out the last), and a part not shown yet is shown first. Part boxes (for `at()` and labels) are measured on the part without its `<text>`. A part that already shows its name in the picture gets no second label (`{ label: true }` forces one). Photo rings are unchanged. Documented in [kit-spec.md](renderer/kit/kit-spec.md).
- Added: `STICKY_KIT_LOW=1` lets Low (Haiku) use kit lessons, for testing only (`kitLessonFor` in [index.js](brain/index.js)); Low keeps the engine by default.
- Verification (Linux X11, 2026-12-09): replays of the saved Sonnet bench lessons with no AI call (`tools/bench-render.js --only animal-cell,earth-layers`): each cell part (membrane, nucleus, mitochondria, ER, lysosomes) and each Earth layer glowed in its own shape while the rest faded, 0 overlaps, 0 warnings; the Earth's "crust" part was drawn as the whole globe, so it glows round the globe (the picture's parts, not the ring). Evidence: `shots/bench/2026-12-08T20-58-43-claude-smart/render-2026-12-09T04-34-39/`. Owner checked (2026-12-09).
- Commit: `fix: kit picture rings light the part in its own shape (I-158)` on `english-only-and-test-baseline`.

## 2026-12-09T02:58:00+05:30 — Kit bench round with photos, pictures and 3D

- Result: the same 20 questions as the 01:44 round, Sonnet, kit lessons with the new media, rendered and judged by the vision judge (`tools/bench-render.js --judge`). Judge overall mean 6.7 (was 6.2); understand 7.6 (6.9), visual 7.3 (6.8), motion 6.8 (6.2), correct 7.2 (7.0); readable and layout unchanged (6.5, 6.3). Up: derivative 2→7 (the line-length fix), python-loop 6→8, seasons 5→7, inflation 5→6, mona-lisa 5→6, world-war-1, recursion, earthquakes, animal-cell. Down: who-whom 7→5, fractions 7→6, protein-synthesis 7→6. 0 overlaps, 0 failed steps. 6 lessons used media (5 own pictures, 1 photo; no 3D, as no question asked for it). Cost: lessons $0.461, pictures $0.149, photo $0.007; median first line 2.3 s.
- Weak spots found: rings on own pictures circle far too much (I-158); small text in cards; the Mona Lisa theft told in words, not shown; fractions drawn with unequal wholes.
- Evidence: `shots/bench/2026-12-08T20-58-43-claude-smart/render-2026-12-08T21-07-36/report.md` (Linux X11, 2026-12-09).
- Commit: `fix: kit picture rings light the part in its own shape (I-158)` on `english-only-and-test-baseline`.

## 2026-12-09T02:28:32+05:30 — 3D models in kit lessons (`K.model3d`)

- Added: `K.model3d(id, { x, y, w, h })` in [renderer/kit/kit.js](renderer/kit/kit.js) keeps a place on the kit canvas, and the app lays its usual 3D card (built by the modeller for a `model3d` line) over it. The kit drives it through a new host channel in the sealed card (`K._host` → `op: 'host'` → `ScreenRunner.kitHost`, answered with `hostreply`): `ready`, `show(part?)`, `cut`, `explode`, `run`, `spin`, `view`, `glow`, `labels`, `set`, `at(part)`, and the node's removal hides the model. Only models named by the lesson's own `model3d` lines can be asked for, only those verbs, and the model code still runs only in the 3D sandbox. The kit prompt adds the 3D MODEL rule when the question asks for 3D. Documented in [kit-spec.md](renderer/kit/kit-spec.md).
- Fixed while testing: the kit asked whether the model was ready before its card had been made and got "no", so no part showed during the lesson; every request now waits until the card has been made.
- Verification (Linux X11, 2026-12-09): `npm test` passes. Live, Sonnet, temporary configs: "Show me a jet engine in 3D and how it works" (before the fix: the model built in 13 s but showed only after the lesson); replayed from its cache after the fix, the turbofan appeared in step 2, opened, its parts glowed in turn with flows running and a side view, 7 kit steps, none failed. "Show me the human heart in 3D and how it pumps" after the fix: the heart model appeared in step 2 with parts ringed and the kit's checklist beside it, 6 kit steps, none failed; lesson $0.021, model $0.035. Owner checked (2026-12-09).
- Commit: `feat: 3D models in kit lessons (K.model3d)` on `english-only-and-test-baseline`.

## 2026-12-09T02:17:24+05:30 — Own SVG pictures in kit lessons (`K.picture`)

- Added: `K.picture(id, { x, y, w, h, title })` in [renderer/kit/kit.js](renderer/kit/kit.js) with `ready()`, `show(part)` (waits for the part, then draws it with a wipe), `showAll()`, `hide()`, `ring()`, `unring()`, `has()` and `at(part)` (canvas coordinates, to aim arrows or packets; `K.photo` got `at` too); the ring drawing is shared with `K.photo`. Documented in [kit-spec.md](renderer/kit/kit-spec.md). The kit prompt asks for a `picture id=… about="…" parts="…"` line before the first step when the main thing has a real look, when the message says OWN PICTURES (1 on Medium, up to 2 on High; `KIT_PICTURES=0` turns them off). The illustrator's events carry `svgPic: true` and reach the sealed card part by part (`kitPicture`, `KitCard.picture`); each part is drawn as an SVG image, never as live markup in the overlay. A photo that is not found is not redrawn in a kit lesson, and kit lessons with pictures or photos stay out of the kit library.
- Verification (Linux X11, 2026-12-09): `npm test` passes. Live, Sonnet, temporary configs: "How do our lungs work?" asked for a picture; its parts appeared over three steps (windpipe and lungs, then bronchi and the ringed diaphragm, then a ringed alveoli close-up) while the lesson played, 6 kit steps, none failed; lesson $0.047, picture $0.032 (first part 6.5 s, whole picture 20 s). "How does a car engine work?" drew with the kit alone (no picture line), 8 steps, none failed, $0.017. Owner checked (2026-12-09).
- Commit: `feat: own SVG pictures in kit lessons (K.picture)` on `english-only-and-test-baseline`.

## 2026-12-09T02:10:01+05:30 — Kit lessons for Circle with the Whiteboard on (I-156)

- Changed: a Circle on Medium or High with the Whiteboard on is now a kit lesson. `KIT_SCREEN_PROMPT` ([prompt.js](brain/prompt.js), version `ks1-…`) is the kit prompt plus part 1 on the real page (point, mark, flow, arrow, say: 2 to 5 marks) and part 2 as 3 to 6 kit steps on the board that opens beside the circle, teaching what the page does not show and never redrawing the page as icons. `kitLessonFor` allows Circle (`STICKY_KIT_CIRCLE=0` turns it off); `buildScreenMessage` asks for the kit form when `ctx.kit` is set. Circle with the Whiteboard off, and Low, keep the engine. Circle kit lessons are not added to the kit library.
- Verification (Linux X11, 2026-12-09): `npm test` passes, with a new prompt test. Live, Sonnet, temporary configs with the Whiteboard on: a circled text page (`blog-1` fixture, "explain this") marked the HTTP path, the TLS sentence and the three promises on the page, then 6 kit steps (eavesdropper, certificate, key agreement, scrambling, integrity check, recap), first line 1.7 s, $0.049 with a cold cache; a circled heart diagram (`heart-test`, "how does this work?") marked both sides and the wall, then 6 kit steps with an animated heart and the double loop, $0.017, no step failed. The board still covers part of a large circle (existing placement). Owner checked (2026-12-09).
- Commit: `feat: kit lessons for Circle with the Whiteboard on (I-156)` on `english-only-and-test-baseline`.

## 2026-12-09T02:02:51+05:30 — Real photos in kit lessons (`K.photo`)

- Added: `K.photo(id, { x, y, w, h, title })` in [renderer/kit/kit.js](renderer/kit/kit.js), with `ready()`, `ring(part, label)`, `unring()` and `has()`; documented in [kit-spec.md](renderer/kit/kit-spec.md). The kit prompt asks for a `photo id=… of="…" parts="…"` line before the first step when the learner must see a real thing and the message says REAL PHOTOS: on (Settings → Real pictures). The brain searches and checks the picture as for engine lessons and now sends the part boxes and size with it (also in the cache); the overlay posts it into the sealed card as data (`kitPicture`, `KitCard.photo`, `photosDone`). Ring labels go beside the picture with a leader line, on the side with room. Shot replays of kit scripts route `SHOT_PICS` to the card.
- Verification (Linux X11, 2026-12-09): `npm test` passes, apart from an intermittent failure of the timing test in `brain/snap.test.mjs` ("a large box on a large image is fast enough", 204 ms once under load; logged as I-157, unrelated to this change). Live, Sonnet, temporary configs: "Why is the Mona Lisa famous?" found the painting on Wikimedia Commons (vision check found all 3 parts), showed it with its credit through the lesson and ringed the smile and the eyes, 7 kit steps, none failed; "What does an animal cell look like inside?" had both candidate photos rejected by the vision check and went on with drawings, none failed. The label placement was then changed twice (labels on the picture crossed the next ring; a left label was clipped) and checked by replaying the cached Mona Lisa lesson with no AI call. Owner approved the commit ("ok go ahead", 2026-12-09); not yet tried by the owner in the app.
- Also: I-156 logged (owner: a captured PDF photo got an icon-only engine lesson).
- Commit: `feat: real photos in kit lessons (K.photo)` on `english-only-and-test-baseline`.

## 2026-12-09T01:44:00+05:30 — Kit lessons on 20 varied questions (D-032 step 5, bench round)

- Bench: 12 questions added to [tools/lesson-bench.json](tools/lesson-bench.json) (maths, history, grammar, code, economics, geography, a cell's looks, art, everyday). Kit lessons for 20 questions and engine lessons (`STICKY_KIT=0`) for 8 of them, Sonnet, generated with `tools/lesson-bench.js live`, replayed and judged with `tools/bench-render.js --judge` (Linux X11, 2026-12-09). Cost: about $0.44 kit lessons, $0.32 engine lessons with their pictures, $0.61 judging.
- Result: kit mean judge overall 6.2 (2 to 8): pythagoras 8; compound interest, electric circuit, fractions, matrix multiply, microwave, protein synthesis, supply and demand, who/whom 7; animal cell, earth layers, earthquakes, French Revolution, Python loop, recursion, World War I 6; inflation, Mona Lisa, seasons 5; derivative 2 (broken, see below). On the 8 shared questions kit 5.9 vs engine 4.8: kit better on 5 (pythagoras 8 vs 3), equal on 2, worse on derivative only. Engine lessons had 2 to 10 text overlaps each, kit lessons none.
- Judge's main kit problems: the mechanism not shown (inflation: no cause-to-effect chain; seasons: no sun rays or lit hemisphere); code drawn over other things (Python loop); a stale pointer after the loop ended; a painting drawn as an icon (Mona Lisa).
- Fixed (owner approved the commit, 2026-12-09; not yet seen in a live lesson): [brain/codeblock.js](brain/codeblock.js) cut kit lines at 400 characters, which broke a long `K.custom` line (derivative); now 2000. A kit step head that Claude glued onto a code line (`await K.wait(1500);kit caption=…`, animal cell) now ends that step and starts the next. Two tests added. The saved bench scripts were collected before the fix.
- Evidence: `shots/bench/2026-12-08T19-29-45-claude-smart/render-2026-12-08T19-37-59/` (kit) and `shots/bench/2026-12-08T19-29-43-claude-smart/render-2026-12-08T19-58-37/` (engine), git-ignored.
- Commit: `fix: kit steps keep long lines and split glued heads; 12 new bench questions` on `english-only-and-test-baseline`.

## 2026-12-09T00:59:01+05:30 — Kit lesson library (D-032 step 4)

- Added: [brain/kitlib.js](brain/kitlib.js). A kit lesson for a plain question (no selected text or file, not a follow-up) that the overlay reports watched to the end, with at least 3 kit steps and none failed, is kept in `<userData>/kit-library.json`. A later plain question at the same depth and audience level whose content words are all covered by a stored question and share at least 75% of its words replays it before any AI call (usage log `library`). Kept per kit code version (`KIT_CODE_VERSION`), at most 300, removed if it breaks on replay, emptied by Settings → Clear saved explanations (note added there).
- Verification (Linux X11, 2026-12-09): `npm test` passes, with new [brain/kitlib.test.mjs](brain/kitlib.test.mjs) (matching, a new word not matched, depth and level, kit version, removal, clearing). Live, Sonnet, one temporary config: "How does a fridge keep food cold?" played 7 kit steps with none failed and was kept; then "how do fridges keep food cold" was served from the library in 10 ms with no model call and played all 7 steps. Owner checked, 2026-12-09 ("continue i checked").
- Commit: `feat: kit lesson library (D-032 step 4)` on `english-only-and-test-baseline`.

## 2026-12-09T00:52:13+05:30 — Engine fallback for broken kit lessons (D-032 step 3)

- Changed: a kit lesson whose card cannot start or gets stuck, whose first step fails, or with two failed steps in a row (`kitBroken`, [renderer/engine/kitcard.js](renderer/engine/kitcard.js)), or that ends without any kit step, is replaced once by an engine lesson for the same question: `kit:failed` (overlay) → `Brain.dropKitLesson` (turn recorded as answered, lesson kept out of the cache or deleted from it) → the same question with `noKit` and `fallback` (no new turn). The broken lesson's end no longer sets the chat to Stopped. Dev: `SHOT_KIT_BREAK=error|stuck`.
- Verification (Linux X11, 2026-12-09): `npm test` passes, with new [renderer/engine/kitcard.test.mjs](renderer/engine/kitcard.test.mjs). Live, Sonnet, temporary config, "How does a fridge keep food cold?": with the first step made to throw, and again with it stuck in a loop, the lesson broke on that step, the engine lesson's first line came 2.2 s after the fallback request and it played to the end; only the engine lesson was cached (checked in the run that threw); the chat showed "Explaining" and "1 question". The no-kit-steps case was not exercised live. The broken kit request was cancelled, so its cost is not in the usage log (as for any stopped request). Owner checked, 2026-12-09 ("continue i checked").
- Fixed: I-153 moved to Fixed (owner checked in step 2).
- Commit: `feat: engine fallback for broken kit lessons (D-032 step 3)` on `english-only-and-test-baseline`.

## 2026-12-09T00:39:58+05:30 — Kit lessons from Claude (D-032 step 2)

- Changed: desktop whiteboard lessons on Medium and High are written by Claude with the animation kit: own prompt `KIT_PROMPT` and version `k1-…` (hashes the kit's code too) in [brain/prompt.js](brain/prompt.js), chosen by `kitLessonFor` in [brain/index.js](brain/index.js) (also for the prewarmed process); no own pictures, photos or 3D models in these lessons; `STICKY_KIT=0` turns kit lessons off. Low, Circle, reader and chat are unchanged. The kit spec moved to [renderer/kit/kit-spec.md](renderer/kit/kit-spec.md). Thread summaries take kit captions as what was said ([brain/threads.js](brain/threads.js)).
- Changed: the stickman stands in a strip left of the kit card (I-153); the caption shows in the kit's caption bar and he speaks it with the voice on (`speakCaption`); a speech bubble covered the drawing in the first live check, so it was dropped. Stop ends a playing kit step at once. Dev: `SHOT_CONTROL` clicks Pause and Stop in shot mode.
- Verification (Linux X11, 2026-12-09): `npm test` passes, with new prompt and thread-summary tests. Live, Sonnet, temporary config: "How does the heart pump blood?" first step after 1.6 s, script in 9 s, $0.034; "How does a fridge keep food cold?" 2.1 s, 12 s, $0.021, and again with the voice on: 2.2 s, 13 s, every caption spoken; all played to the end with no failed steps. Replays with no AI call: Pause froze the kit's animation and resume continued it; Stop ended the running step and the lesson (`stopped: true`); the card followed a moved, resized and reset board. Owner checked, 2026-12-09 ("continue i checked"). Not judged on the bench yet.
- Commit: `feat: kit lessons written by Claude on Medium and High (D-032 step 2)` on `english-only-and-test-baseline`.

## 2026-12-09T00:24:39+05:30 — Kit card in the app (D-032 step 1)

- Decision: [D-032](history.md#d-032--claude-draws-with-an-animation-kit-the-engine-directs), Claude draws with an animation kit and the engine directs (owner: "okay go ahead", 2026-12-09). Plan and status in [I-152](issues.md).
- Added: the kit ([renderer/kit/kit.js](renderer/kit/kit.js), kit v2 plus a pause patch), the sandboxed kit card ([renderer/kitcard.html](renderer/kitcard.html), [renderer/engine/kitcard.js](renderer/engine/kitcard.js)), the `kit caption title` / `| code` / `end` script block ([brain/codeblock.js](brain/codeblock.js), `mergeCodeBlocks`), `ScreenRunner.do_kit`, `Stage.kitWindow`, the kit source in `sandbox-sources`, and two sample scripts in [tools/kit-demos](tools/kit-demos). The prompts do not offer `kit` yet (step 2).
- Verification (Linux X11, 2026-12-09, no AI call): `npm test` passes, including the new [brain/codeblock.test.mjs](brain/codeblock.test.mjs). The rendered bench replayed `tools/kit-demos/heart.txt` and `binary-search.txt` in the app: both played to the end, with no warnings and no text overlaps; the card lay on the board under the stickman and lesson bar and faded with the board. A step stuck in `while (true) {}` froze only the card: the overlay played on, the heartbeat closed the card after 3 s and the lesson ended at 15 s. Owner checked, 2026-12-09 ("continue i checked").
- Commit: `feat: kit card, sandboxed kit animations on the board (D-032 step 1)` on `english-only-and-test-baseline`.

## 2026-12-09T00:24:29+05:30 — Spike 2, round 2: kit v2 (investigation, no product change)

- Changed (spike only): [tools/spike-kit/make-kit-v2.py](tools/spike-kit/make-kit-v2.py) patches the AI-written kit: `K.clear({ keep })` removes everything else between ideas; text that would land on other text (or in the title and caption bands) slides to the nearest free place each frame; glows end with their step. [gen-lessons.js](tools/spike-kit/gen-lessons.js) compiles each step on its own (a broken step is skipped, not the page), takes `--effort`, and asks for `K.clear` at new ideas and captions that match the picture. A newline-escaping bug of the agent's in the page builder first broke all 14 pages; fixed in the generator and the saved pages repaired without new calls.
- Result (Linux, 2026-12-09, same 7 questions, Sonnet judge): kit v2 with Sonnet at effort low: judge overall 7.1 (layout 6.7, correct 7.0; per question 6-8), first step ready in 2.2-3.9 s, whole script 10-18 s, $0.017-0.046; all 7 played to the end without errors. Effort medium: 7.0, first step 3.6-15.1 s, $0.036-0.066. Kit v1 was 6.4; the engine 4.4.
- Status: investigation only; target was 7.5 with first movement under 5 s. Evidence in `shots/spike-kit/2026-12-09/` (git-ignored).

## 2026-12-09T00:24:29+05:30 — Spike 2: a Claude-written animation kit and short per-question scripts (investigation, no product change)

- Question (owner): can AI-drawn lessons start fast? Spike 1 took 88-204 s to write one animation.
- Method: [kit-spec.md](renderer/kit/kit-spec.md) (then in tools/spike-kit) defines a kit `K` (runtime with queued steps, boxes, icons, arrows, packets, flows, cards with compare/swap, bars, grids, network layers, meters, lists, `K.custom` for anything else, a heart and an engine cylinder). [build-kit.js](tools/spike-kit/build-kit.js) had Sonnet (effort high) write it once: 135 KB, 349 + 302 s (core, then heart and engine in parallel), $1.71; [check-lesson.js](tools/spike-kit/check-lesson.js) exercised every part with no errors. [gen-lessons.js](tools/spike-kit/gen-lessons.js) asked for a streamed `@step` script per question (the app's tiers, effort low) and built pages that feed each step in at the time it arrived; rendered with `tools/spike-codeanim/render.js` and judged with `judge.js` (Sonnet, same rubric). Seven questions: the five of spike 1 plus binary-search and water-cycle, which the kit has no special parts for.
- Result (Linux, 2026-12-08/09): Sonnet + kit: first step ready in 1.9-3.8 s, whole script 10-22 s, $0.032-0.051, all 7 played to the end without errors, judge overall mean 6.4 (water-cycle 7, binary-search 5). Haiku + kit: first step 1.7-3.0 s (one 20.7 s), about $0.001-0.003, judge 3.4, one page broken by a syntax error. Engine on the same 7 questions (Sonnet, today's prompts): judge 4.4. Spike 1 for reference: 8.0 at 88-204 s.
- Judge problems for Sonnet + kit were mostly kit gaps: things from earlier steps stay on screen (no scene clearing), labels collide (no label placement), highlights stay on; plus some content slips (a caption contradicting the picture, a wrong value).
- Status: investigation only; no product decision. Evidence in `shots/spike-kit/2026-12-08/` (git-ignored).

## 2026-12-08T23:55:00+05:30 — Spike: AI-written canvas animations vs engine lessons (investigation, no product change)

- Question (owner): would lessons be clearer if Claude wrote its own animation code instead of Sticky's action lines?
- Method: five bench questions (alexnet, bubble-sort, car-engine, dns, heart). Engine: `lesson-bench.js live --tier smart` (Sonnet, today's prompts, real pictures on), replayed and judged with `tools/bench-render.js --judge`. Code: [tools/spike-codeanim/gen.js](tools/spike-codeanim/gen.js) asked Sonnet and Opus (effort high) for one self-contained 1280x720 canvas page per question (60-80 s, captions, no libraries, no network); [render.js](tools/spike-codeanim/render.js) played each in an off-screen Electron window with no Node, all requests but the page refused, frames every 2.5 s; [judge.js](tools/spike-codeanim/judge.js) judged the sheets with the same rubric and judge tier (Sonnet). The generated pages ran only in that window.
- Result (Linux, 2026-12-08): judge overall mean engine 4.2, code Sonnet 8.0, code Opus 7.6 (per question engine 3-5, code 7-8). Every code page ran to the end with no console errors. The agent's own look at the heart and DNS sheets agreed (code: a drawn heart with moving blood, valve states and a volume counter; DNS: browser, resolver and servers with the TCP and TLS exchanges; engine heart: a small textbook photo with unreadable labels and a fuel-pump icon for the heart). Time to write: Sonnet 88-204 s (mean 137 s), Opus 268-863 s, against about 1.7 s to the engine's first line; cost Sonnet $0.14-0.30 (mean $0.21), Opus $0.60-1.85, engine about $0.06 a lesson with its pictures and 3D model.
- Caveats: five questions; one judge from the same model family as the writer; still frames only (no voice, no motion quality); the code pages have no stickman, pause, part menu or follow-ups; Electron ran with `--no-sandbox` for the test (I-17). A sheet bug first cut one code sheet to half the lesson; fixed in `tools/bench-sheet.py` (trailing-frame trim only for see-through overlay frames) and all code pages re-judged; the earlier report is kept as `compare-truncated-sheets.md` in the run folder.
- Status: investigation only; no product decision yet. Evidence in `shots/spike-codeanim/2026-12-08/` and `shots/bench/2026-12-08T17-39-43-claude-smart/` (git-ignored).

## 2026-12-08T23:10:00+05:30 — Rendered lesson bench with a vision judge (awaiting user verification)

- Added (I-72, I-73): [tools/bench-render.js](tools/bench-render.js) replays lesson scripts in the app (`npm run shot`, temporary config, no AI call), collects `[lesson-end]`, `[overlap-summary]` and renderer warnings, and writes a contact sheet and a board-use measure per lesson with [tools/bench-sheet.py](tools/bench-sheet.py); `--judge` sends each sheet and its question to the selected tier with a fixed 1-10 rubric. Documented in the [testing guide](docs/how-to/testing.md#lesson-quality). [tools/bench-render.test.mjs](tools/bench-render.test.mjs) covers log and judge-reply parsing; `npm test` now includes `tools/*.test.mjs`.
- Verification (Linux, 2026-12-08, agent checks): `npm test` 170/170. Two lessons from the 2026-12-04 Haiku bench (dns, heart) replayed and judged by Sonnet: judge overall 5 and 3 out of 10 against `lessoncheck` 92 and 88; board use 33% and 63%; overlap pairs 3 and 5; judge cost $0.048. One judge problem (a wrong highlighted row in dns) did not match the sheet. Not yet run: the full 33-question bench with today's prompts.
- Commit: `feat: English only, npm test and CI, rendered lesson bench, animation spikes` on `english-only-and-test-baseline`.

## 2026-12-08T22:55:00+05:30 — English only; `npm test` and CI

- Changed ([D-031](history.md#d-031--english-only)): Sticky hears, writes and speaks English only. Removed the Hindi voice path and `brain/hindi-speech.mjs`, Whisper's English/Hindi choice (`brain/hear-language.mjs`) and the `spoken` language tag (overlay, preload, main, brain, guidance), Hinglish detection and the LANGUAGE line in [brain/prompt.js](brain/prompt.js) (now one "ENGLISH ONLY" rule; desktop `v45`, chat `c6`), Hinglish guidance and level words ([renderer/guide.js](renderer/guide.js), [brain/guide.js](brain/guide.js), [brain/memory.js](brain/memory.js)), the landing page's "Any language" card and its capture step. Docs updated: README, architecture, product design, testing, glide-ask tracker; issues I-45, I-97, I-123 annotated.
- Added (I-73): `npm test` (node --test over `brain/`, `reader/`, `renderer/`, `renderer/engine/`), `npm run test:py`, and [.github/workflows/test.yml](.github/workflows/test.yml) running `npm test` on push and pull request (Node 24, `npm ci --ignore-scripts`).
- Verification (Linux, 2026-12-08, agent checks, zero AI calls): `npm test` 166/166; `npm run test:py` 10/10; a clean copy installed with `npm ci --ignore-scripts` and `ELECTRON_SKIP_BINARY_DOWNLOAD=1` passed `npm test` 166/166. Not yet checked: the app itself (a spoken question, a voice lesson, guidance), the workflow on GitHub, the landing page with seven feature cards.
- Owner check (Linux, 2026-12-08): owner reported the change checked (cases not recorded). The GitHub workflow has still not run.
- Commit: `feat: English only, npm test and CI, rendered lesson bench, animation spikes` on `english-only-and-test-baseline`.

## 2026-12-07T21:00:00+05:30 — Conversational guidance; GNOME stops re-asking for the keys

- Changed (I-150): "guide me", "how i can…", "show me where…" and similar start guidance whether typed or spoken, also during or right after a lesson; a bare "guide me" uses the last question. While guiding, whatever is typed or said is answered in context instead of ending the guide; only "stop" ends it. Prompt `g3` gives only the next needed action and can answer (`say`) or ask (`ask`). The stickman stays where it is when a guide stops.
- Fixed (I-151): Esc binds under its own app id, so it no longer replaces the talk key in GNOME's shortcut list and GNOME stops asking again.
- Verification (Linux, 2026-12-07, agent, zero AI calls): node tests (143) pass; canned `SHOT_GUIDE` run with the new reply kinds clean. Owner verified on Linux (GNOME Wayland), 2026-12-07; I-150 and I-151 moved to Fixed.
- Commit: `fix: guidance as a conversation` on `guidance-conversation`, merged into `main`.

## 2026-12-07T19:30:00+05:30 — Guidance and glide fixes verified by the owner; guidance only where it is supported

- Verified: the owner reported guidance, glide to ask and Esc working on Linux (GNOME Wayland) after the I-143 to I-149 fixes (2026-12-07); those issues moved to Fixed.
- Changed: guidance needs one shared window, built only for Linux so far; on macOS and Windows a "how do I…" is answered as an ordinary question instead of failing (`guidesupport` query from [main.js](main.js), `canGuide` in [renderer/app.js](renderer/app.js)). The Esc portal ([brain/esckey.js](brain/esckey.js)) runs only on Linux Wayland.
- Verification (Linux, 2026-12-07, agent): node tests pass; canned `SHOT_GUIDE` and `glide-light` replays clean. Not run on macOS: glide to ask and the Esc changes use only cross-platform code there (cursor polling, uiohook talk key, `globalShortcut`), but are untested on a Mac.
- Commit: `feat: guidance` on `glide-ask`, merged into `main`.

## 2026-12-07T18:30:00+05:30 — Guidance reacts to typing and points accurately (owner-verified on Linux)

- Fixed (I-147): typing, a spreadsheet cell or a dropdown now counts as progress ([brain/changegrid.py](brain/changegrid.py), a 240×150 block-average grid via GStreamer; a blinking caret is ignored); the next step comes 0.8 s after a tap or 1.5 s after typing stops ([brain/guidewait.js](brain/guidewait.js)); typing steps move on by themselves; a repeated reply is not a new step; the highlight hides on a change near it and comes back if the change was only a hover.
- Changed (I-149): snappier guidance: the next model process is started ahead (one Sonnet guide call 2.1 s instead of 2.9 s), waits shortened to 500 ms after a tap and 1000 ms after typing, and an answer for a screen the user already changed is re-asked once the window settles instead of being shown.
- Fixed (I-148): highlights were off by the dock and top bar on a maximised window: GNOME sends the window inside a bigger transparent frame; that border is now trimmed before finding the window and before sending each picture (also fewer image tokens).
- Changed: prompt `g2` ([brain/guide.js](brain/guide.js)); guidance always uses Sonnet for steps (`GUIDE_TIER` in [brain/guidance.js](brain/guidance.js)), about $0.0095 a step; degenerate boxes are repaired or ignored.
- Added: pointing-accuracy eval [tools/guide-eval](tools/guide-eval/run.js) (7 original scenes, 20 cases). Built by a tester agent and fixed by a fixer agent; an apparent 4 % model scale error was the eval window being clamped to the work area.
- Verification (Linux, 2026-12-07, agents and main session): eval with prompt g2: Sonnet 18/20 hits, median centre error 0.75 px, 2.7 s a step; Haiku 6/20. Node tests (140) and the Python detector test pass; canned `SHOT_GUIDE` run clean. Real calls: 40 (tester baseline) + 84 (fixer). Not verified: live typing and timing on the owner's window, Excel/Office windows, CPU on a live stream.

## 2026-12-07T16:10:00+05:30 — Glide only while the mouse button is held; Esc while a lesson starts (owner-verified on Linux)

- Fixed (I-143): a glide now needs the mouse or trackpad button held down while the talk key is held (owner's idea); moving the mouse while asking never glides, shows no glow and takes no screenshot. While the key is held, Sticky takes the mouse so the press does not select text in the app below ([renderer/glide.js](renderer/glide.js)). Replaces a first try that counted only loops.
- Fixed (I-144): Esc stops the answer while it is still being written, not only once the lesson plays; Esc in the empty chat field stops it instead of only leaving the field; a spoken question gives Sticky the keyboard so Esc reaches it ([renderer/app.js](renderer/app.js) `syncEsc`, [renderer/chat.js](renderer/chat.js) `escape`). On Linux Wayland, Esc also goes through the desktop's shortcut portal while a lesson or guide plays, so it works while another app has the keyboard ([brain/esckey.js](brain/esckey.js); `talkkey-portal.py` takes a shortcut id). While something plays, Esc in other apps stops Sticky instead.
- Verification (Linux, 2026-12-07, agent only, zero AI calls): glide unit tests (4) and guide tests pass; canned `glide-light` replay finds the glide and plays with no errors. Not verified live.

## 2026-12-07T15:30:00+05:30 — Guidance: step-by-step help in another app (owner-verified on Linux)

- Decision: [D-030](history.md#d-030--guidance-sends-only-the-one-window-the-user-picked), approved by the owner: guidance sends only the one window the user picked, at each step; never the full screen. AGENTS.md, [architecture](docs/explanation/architecture.md) and the landing page ([site/src/content.ts](site/src/content.ts)) updated.
- Added: say (hold the talk key) or type in the chat "how do I…" / "guide me…": the stickman shows each step with a soft glowing highlight (gone as soon as the page scrolls or changes) and points at it, waits for the tap, then shows the next step; a top badge shows the step, the plan, Next and ✕. Private steps (passwords, OTPs, card details) take no picture. Modules: [brain/guidance.js](brain/guidance.js), [brain/guide.js](brain/guide.js), [brain/windowcast.js](brain/windowcast.js), [brain/windowcast.py](brain/windowcast.py), [brain/winlocate.js](brain/winlocate.js), [renderer/guide.js](renderer/guide.js); wiring in [main.js](main.js), [preload.js](preload.js), [renderer/app.js](renderer/app.js), [renderer/screen.js](renderer/screen.js). Spike: [tools/spike-window.py](tools/spike-window.py). Details: [glide-ask tracker](docs/working/glide-ask.md).
- Added: `SHOT_GUIDE` test hook ([testing](docs/how-to/testing.md)) and [tools/lessons/guide-demo.txt](tools/lessons/guide-demo.txt).
- Verification (Linux, 2026-12-07, agent only, zero AI calls): 49 unit tests pass; canned guide run over `blog-1` shows the badge, ring and pointing with no errors; glide and circle replays unchanged. Not verified: a live guided task, macOS, Windows. Incomplete until the owner tests it.

## 2026-12-07T13:20:00+05:30 — Glide to ask, Phase 1: hold the key, glide, ask (owner-verified on Linux)

- Added: glide to ask. While the talk key is held, moving the cursor draws a glowing trail with a fading tail ([renderer/glide.js](renderer/glide.js), cursor polled by [main.js](main.js) `startGlideWatch`). On release the trail's box plus 48 px is cropped from a local screenshot and sent with the spoken question through the Circle path; with no words, the glided part is explained. A hold without a glide is an ordinary spoken question, as before. Details: [glide-ask tracker](docs/working/glide-ask.md).
- Changed (I-141): a glided lesson leaves no outline: its mark (`circ`, style `glide`) is never drawn; the dim lights it with a soft fade at the edge. Circle it is unchanged.
- Added: `SHOT_GLIDE` test hook, `--glide` in [tools/visual-run.py](tools/visual-run.py), [renderer/glide.test.mjs](renderer/glide.test.mjs); `onMiss` and `canListen` in [renderer/talk.js](renderer/talk.js).
- Fixed (I-142): after a glide, Esc and typing in the chat went to the glided app; the overlay now takes the keyboard when a glide is asked, and a click in the chat's text field asks for window focus ([renderer/chat.js](renderer/chat.js)).
- Verification (Linux, 2026-12-07, agent only, zero AI calls): unit tests (glide 3, related 25) pass; canned replay over `blog-1` with `--glide`: trail drawn, area as requested, glided part fully lit (dim alpha 0 inside, 115 outside), marks and pointing on it, no outline; the same replay as a Circle runs without errors. Owner's first live glide sent the crop and played the lesson (Esc and chat typing failed: I-142, fixed after). `tools/test-desktop-design.js` fails at "circle from the chat" with and without this work. Owner re-tested on Linux Wayland after the I-142 fix (2026-12-07): the glide, Esc and chat typing work. Not checked: macOS, Windows, multi-monitor.

## 2026-12-07T12:37:00+05:30 — Glide to ask, Phase 0: reading a cursor glide on Linux Wayland (spike, branch `glide-ask`)

- Context: the owner wants Clicky-style asking: hold the talk key, glide the cursor over what you mean, ask; no circle to draw and nothing left on screen (I-141). Decisions and open questions: [glide-ask tracker](docs/working/glide-ask.md).
- Added: [tools/spike-glide.js](tools/spike-glide.js) and [tools/spike-glide.html](tools/spike-glide.html), a standalone test overlay (not part of the app). It reads the glide while Ctrl+Alt+V is held, draws a glowing trail whose tail fades, takes a local screenshot and saves the padded crop with the trail. Nothing is sent.
- Added: I-141 (the drawn circle stays over 3D models; circling for every question is tedious) and the tracker row in AGENTS.md.
- Findings: the overlay's own pointer events start 644–693 ms after the key goes down (the start of a glide was lost); polling `screen.getCursorScreenPoint()` every 16 ms starts at 26–29 ms and covers the whole glide, so polling is the source. Portal screenshot 708–762 ms. Crops with 48 px padding: about 490–1,700 image tokens.
- Verification (Linux, Ubuntu GNOME Wayland, Sticky on XWayland, 2026-12-07): two owner runs with real input (4 and 3 glides); the owner confirmed the glide and the glowing trail work. Window capture for guidance not tested. Incomplete: Phase 1 (glide in the app) not started.

## 2026-12-07T03:40:00+05:30 — 3D models: solid base boards, labels on what is seen, readable flows, ordered names (owner-approved, on main)

- Context: the owner's Raspberry Pi lesson from the model library (whiteboard off, over a dark terminal): the board looked see-through and its name pointed at a USB block, the flow looked like glitter, leaders nearly crossed and bottom names crowded. Engine only; no prompt changed.
- Changed (I-138, [renderer/engine/card3d.js](renderer/engine/card3d.js)): a part marked `skin` is a cutaway cover only when it is not a flat plate and holds another part; label and pointing points are chosen among the part's surface samples that the camera can see (raycast, refreshed when the view changes); a part hidden from this side shows no name unless explained.
- Changed (I-139): a made model's flow is a track with moving arrow heads drawn over the model.
- Added (I-140, [renderer/engine/label-sides.js](renderer/engine/label-sides.js)): names on the nearest side of the model, in order, spread out.
- Added: regression lesson `tools/lessons/pi-board-3d.txt` and `.pics.json` (the owner's lesson, with `model3d id=pi run=on` added to show the flow).
- Verification (Linux, 2026-12-07, agent only, zero AI calls): the Pi board lesson on the board, as a quick answer over a dark terminal fixture (`shots/fixtures/dark-terminal.png`), and with `SHOT_DRAG=spin3d`; the jet on the board (its body and engine casing still cut open with `cut=on`; the second engine, a skin with nothing inside, is now solid); `tools/lessons/pi-3d` as a quick answer. `node --test brain/*.test.mjs renderer/*.test.mjs renderer/engine/*.test.mjs reader/*.test.mjs` 145/145. Not checked: a live lesson, macOS, Windows.
- User verification: owner approved on 2026-12-07 and asked for it to be committed and pushed to `main`.

## 2026-12-07T02:40:00+05:30 — Clicks reach other apps during a lesson on Linux; 3D models can be moved (owner-approved, on main)

- Context: the owner: "when it starts explaining or making in the background I can't do my task, like clicking anything" and "I can't move my model anywhere on the screen". No prompt changed.
- Changed (I-136, [D-029](history.md#d-029--clicks-pass-through-the-dim-on-linux)): while the screen is dimmed on Linux the overlay still draws everywhere but lets clicks and scrolling through except over Sticky's own things ([brain/pass-through.js](brain/pass-through.js), [main.js](main.js), [stage.js](renderer/engine/stage.js), `holdPointer` in [preload.js](preload.js)). macOS and Windows unchanged.
- Added (I-137, [card3d.js](renderer/engine/card3d.js), [app.js](renderer/app.js), [runner.js](renderer/engine/runner.js)): a grip beside a 3D model's name; dragging the name or grip moves the whole model and it stays there for the lesson (and after it, when left up); move cursor; shorter hint mentions it; `SHOT_DRAG=move3d`.
- Verification (Linux GNOME XWayland, 2026-12-07, agent only, zero AI calls): `node --test renderer/engine/*.test.mjs brain/prompt.test.mjs brain/model3d.test.mjs brain/pass-through.test.mjs` 49/49; `tools/test-clickthrough.js` 5/5 (reads the overlay's X11 drawing and input shapes back as the cursor decision changes); `SHOT_DRAG=move3d` Pi lesson on the board (moved 680,278 → 277,188, still there 6 s later, yaw unchanged) and as a quick answer (moved 864 px left), frames in `shots/pi-move-board/`, `shots/pi-move-quick/`; jet on the board re-run with no console errors. Not checked: a real click reaching another app (XTest fake input does not move the pointer on GNOME XWayland and xdotool is not installed), a real mouse drag, macOS, Windows.
- User verification: owner approved on 2026-12-07 and asked for it to be committed and pushed to `main`.

## 2026-12-07T01:40:00+05:30 — 3D part names follow their parts while turning; base part shown; true colours on the explained part (owner-approved, on main)

- Context: the owner's Raspberry Pi 3D lesson: "while moving the 3D model the names of each part mix up", colours and text not good. Engine and test harness only; no prompt changed.
- Changed (I-132, I-133, I-134, [renderer/engine/card3d.js](renderer/engine/card3d.js), [renderer/engine/chip.js](renderer/engine/chip.js)): part chips sit beside their parts with short leaders, relaxed apart, untangled and smoothed each frame, faded while the learner turns or zooms (except the explained part); a made model's base part shows with the first shown part; the explained part keeps its true colour (gentle own-colour brighten plus a dashed ring); neutral parts' chips get a coloured dot and leader.
- Added (I-135): `SHOT_PICS` accepts the cache's one-entry 3D model; `SHOT_DRAG=spin3d`; regression lesson `tools/lessons/pi-3d.*`.
- Verification (Linux, 2026-12-07, agent only, zero AI calls): `SHOT_DRAG=spin3d` capture of the Pi lesson (frames every 1 s through an 8 s turn; `shots/pi-spin/`), the jet on the board and as a quick answer over light and dark fixtures; no console errors. `node --test renderer/engine/*.test.mjs brain/prompt.test.mjs brain/model3d.test.mjs` 45/45. Not checked: a real mouse drag, a live lesson, macOS, Windows.
- User verification: owner approved on 2026-12-07 and asked for it to be committed and pushed to `main`.

## 2026-12-07T00:50:00+05:30 — Visual polish, second round after the re-test (owner-approved, on main)

- Context: the tester's re-test (`work/visual-test-report.md`, "Re-test") found the pastel 3D jet toy-like, the highlight still subtle on white, a `color=black` highlight reading as strikethrough, chips over code and under a later flow, and long arrows crossing boxes. Engine only; no prompt changed.
- Changed (I-128, [renderer/engine/card3d.js](renderer/engine/card3d.js)): big structural grey parts stay silver with firmer edges and slate chips; smaller grey working parts get saturated colours.
- Changed (I-125, [renderer/screen.js](renderer/screen.js)): stronger gradient highlight band with a dark outer edge; dark highlight colours become a light tint; chips for marks inside an outlined block go outside it with a leader; a light rim inside the user's circle makes the spotlight visible on dark pages.
- Changed (I-129): later flows/arrows re-place earlier chips they cross; screen arrows choose their bend side from the marks, chips and flows on the page.
- Verification (Linux, 2026-12-07, agent only, zero AI calls): canned light and dark replays and the jet (board and quick over both fixtures) re-run, no console errors; `node --test renderer/engine/*.test.mjs brain/prompt.test.mjs brain/model3d.test.mjs` 45/45. Not checked: live lessons, macOS, Windows.
- User verification: owner approved on 2026-12-07 and asked for it to be committed and pushed to `main`.

## 2026-12-07T00:05:00+05:30 — Visual polish: marks, chips, arrows and 3D colours that read on any page (owner-approved, on main)

- Context: the visual test (`work/visual-test-report.md`, branch `visual-polish`) confirmed the owner's complaints against the HeyClicky demos: thin marks, a washed-out highlight, small white label tags, hairline arrows, a white-grey 3D jet. All changes are in the rendering engine; no prompt changed (no prompt-version bump), scripts stay the same length, and old cached scripts play as before.
- Added: [renderer/engine/chip.js](renderer/engine/chip.js): pill label chips in a colour (text white or dark by contrast, pop-in), leaders with a dot on the spot, and two-tone strokes (dark outer and light inner edge).
- Changed (I-125, [renderer/screen.js](renderer/screen.js)): screen marks 5.5 px with two-tone edges; `style=highlight` honours `color=` (marker yellow by default) as a see-through band with a bright glowing edge and a marker stroke; mark labels are 18 px chips in the mark's colour, placed by score (margin first with an elbow leader along the gap above the marked line, else beside the mark; other chips, marks, arrows, me, bubbles and cards avoided); `point` turns a dashed ring round the mark; saturated colour words.
- Changed (I-126, [renderer/engine/props.js](renderer/engine/props.js)): arrows (board and screen) are thick and coloured (default `#f76707`; on the screen the target mark's colour), with a solid head that pops in and a chip label; screen doodles drawn the same way.
- Changed (I-127): screen flows have a slim solid track with edges and fewer, bigger heads.
- Changed (I-128, [renderer/engine/card3d.js](renderer/engine/card3d.js)): grey/white parts of AI-built models get a palette colour chosen by part name (real colours, glass, glowing and metal parts kept); part names are chips in the part's colour, not cut short, with untangled coloured leaders.
- Finding 9's "stray diagonal line" is the harness circle's straight polygon edge crossing the page, not a rendering bug (overlay frames checked).
- Verification (Linux, 2026-12-07, agent checks only, zero AI calls): canned replays with `tools/visual-run.py` (light `blog-1`, dark `dark-diagram`), board `visual-board.txt` and `bubble-sort.txt`, the jet `jet-3d.txt` on the board and as a quick answer composited over light and dark fixtures; no console errors. `node --test renderer/engine/*.test.mjs brain/prompt.test.mjs brain/model3d.test.mjs`: 45/45. Before and after frames: `shots/_before/` and `shots/` (git-ignored). Not checked: a live lesson, macOS, Windows, HiDPI screens.
- Left open: I-129 (a chip crossed by a flow added later), I-130 (kit 3D card small, crowded row labels), I-131 (overlay vanishes at once at lesson end).
- User verification: owner approved on 2026-12-07 and asked for it to be committed and pushed to `main`.

## 2026-12-06T18:45:00+05:30 — Hindi for talk and voice: English or Hindi heard per question, Hinglish answers, Hindi spoken by a Hindi voice (owner-approved, on main)

- Context: I-123, spoken Hindi was always read as English. Owner's choices: recognise the language automatically (no setting) and answer a Hindi question in Hinglish so the voice can speak it.
- Added: `brain/hear-language.mjs`, a logits processor that lets Whisper's first decoder step choose only `<|en|>` or `<|hi|>`, then forces transcribe and no timestamps: no extra encoder pass. [brain/speech-worker.mjs](brain/speech-worker.mjs) uses it for `language: 'auto'` (now the default in [brain/hear.js](brain/hear.js)); `hear:text` returns `{ text, language }`.
- Changed: [renderer/app.js](renderer/app.js) tags requests from Hindi speech `spoken: 'hi'` (a direct question, a detour during a lesson, or the words sent later from the chat or with a circle); [main.js](main.js) passes it on; [brain/index.js](brain/index.js) sets `ctx.spokenHindi`, and [brain/prompt.js](brain/prompt.js) adds a Hinglish LANGUAGE line and reminder. Typed Devanagari questions are unchanged. No system prompt changed, so no version bump; the user message differs, so the cache key does too.
- Verification (Linux, Ryzen 5 5600H, 2026-12-06, agent checks): `node --test` on all `brain/`, `renderer/`, `renderer/engine/` and `reader/` tests 129/129 (new `brain/hear-language.test.mjs` 4 tests, and a spoken-Hindi prompt test). Real Whisper small on gTTS clips (outside the app, same model and options as the worker): English → `en`, exact; Hindi "प्रकाश संश्लेषण कैसे काम करता है?" → `hi`, "प्रकाश संश्लेशन कैसे काम करता है?"; Hindi bubble-sort question → `hi` with small misspellings; Hinglish "ye router data ko kaise bhejta hai, samjhao" → `hi`, in Devanagari. Hindi 2.7 to 3.4 s, English about 2 s. Muted `SHOT_TALK` run in the app: heard `(en)` exactly, the canned aside played. Not tried: a real Hindi speaker in the app, a live AI answer in Hinglish.
- Owner check (Linux, 2026-12-06): hearing Hindi works; the Hinglish answer read by the English voice sounded bad.
- Added (I-45): `brain/hindi-speech.mjs` turns Devanagari into Kokoro phonemes (vowel signs, half letters, nukta, schwa deletion, the anusvara's matching nasal, digits in Hindi); [brain/speech-worker.mjs](brain/speech-worker.mjs) speaks any line with Devanagari through `generate_from_ids` with `hf_alpha`/`hf_beta` or `hm_omega`/`hm_psi`, matching the chosen voice's gender. `VOICE_RULES` and the Hinglish reminder ask for `speak=` in Devanagari for Hindi and Hinglish answers (system prompt text changed, so its hashed version changed). [renderer/voice.js](renderer/voice.js) ends a phrase at the danda and finds a stressed `*word*` in Devanagari.
- Verification of the voice (Linux, 2026-12-06, agent checks): `node --test` all 135/135 (new `brain/hindi-speech.test.mjs` 5 tests, a voice-prompt test). Eight lesson lines spoken and heard back by Whisper small: the English voice reading Hinglish came back garbled every time ("Chalodecotane, Router Data Coquets", "Yahaito is litric high"); the Hindi voices came back as the Hindi sentences with small slips ("पवदे दूप से अपना खाना बनाते है" for "पौधे धूप से अपना खाना बनाते हैं"). A canned Hinglish lesson with Devanagari `speak=` in the app (muted): all three lines spoken, the stressed word split into its own phrase, no errors. Not tried: hearing it by a person, a live AI lesson writing Devanagari `speak=`.
- Owner check 2 (Linux, 2026-12-06): the Hindi sounded laboured ("like a baby trying too hard") and slow, and a question asked in English during a Hinglish lesson was answered in Hinglish.
- Fixed: every spoken question now carries its language (`spoken: 'en'|'hi'`); English gets "LANGUAGE: English … even if earlier answers or the lesson were in Hindi or Hinglish", and the mid-lesson (`ask-aside`) prompt says to answer in the language the student asked in. Cause: the aside prompt carries the lesson's last lines, which were Hinglish, and named no language. Measured first that detection was not at fault: 12 English clips (Indian and US accent, gTTS) scored 6 to 8.5 towards English, 8 Hindi and Hinglish clips 0.8 to 6.9 towards Hindi, except one Hinglish clip heard as English and translated.
- Changed: Hindi words get a stress mark (`stressAt` in `brain/hindi-speech.mjs`: heaviest syllable before the last, the last only when heavier, none on small function words), as in the espeak-style phonemes Kokoro learned from; the Hindi voices run at 1.2x the mood's speed (`HINDI_SPEED`): measured 3.4 to 3.6 syllables a second at 1.0, 4.1 to 4.3 at 1.2. Whisper hears the faster, stressed speech as well as before. Whether it sounds more natural needs the owner's ears.
- Verification: `node --test` all 136/136; muted app run: an English question during the Hinglish lesson → heard `(en)`, aside tagged `(en)`, English voice for the aside, the lesson went on in Hindi.
- User verification: owner approved on 2026-12-07 and asked for it to be committed and pushed to `main`.

## 2026-12-06T18:00:00+05:30 — One chat surface, phase 2: the old ask box is removed (on main, macOS check skipped)

- Changed: deleted the old `#ask` markup and styles from `renderer/index.html` and `renderer/desktop.css`, and about 580 lines of ask-box code from `renderer/app.js` (open and close, placement and follow, idle timer, chip, thread row and list, Whiteboard and Model controls, Circle and File handlers; `renderer/app.js` goes from 1,662 to about 1,130 lines). Kept in `app.js`: `openAsk` and `closeAsk` (route to the chat), Circle it, the click region, and a small `takeSettings` that applies the whiteboard's saved size. `__sticky.state()` now answers from the chat. `tools/test-desktop-design.js` was rewritten for `#chat`; the capture and macOS scripts were edited to match (I-117). Docs updated to say "chat" instead of "ask box".
- Behaviour note: New conversation keeps any words already typed in the field.
- Verification (Linux, 2026-12-06, agent checks only): `node --check` on `renderer/app.js` and the edited tools; `SHOT_ASK=__open__ npm run shot` shows the chat with no console errors; `npx electron tools/test-desktop-design.js` passes (chat open, selection preview, history list, two-click delete, search, rename, temporary chat, previous circle, file, Circle cancel keeping the draft, pause, replay, feedback, small-window fit). Not run: `tools/test-ui-scenarios.js` and `tools/test-mac-selection.js` (macOS and real input), `tools/capture-docs.js`, `tools/capture-feature-shots.js`, any real AI call, Windows.
- User verification: not done. The owner chose on 2026-12-06 to push phase 2 to `main` without the macOS check, so it stays unverified; the Mac check was skipped on purpose. README screenshots of the old ask box are stale (I-117).
- Reference: commit `e81aebb` (`feat(chat): remove the old ask box (phase 2 of the one chat surface)`), on `main`.

## 2026-12-06T17:10:00+05:30 — Hold-to-talk: ask the stickman out loud, and interrupt a lesson with a spoken question (Ctrl+Alt+V user-verified on Linux)

- Context: the owner asked for Clicky-style voice questions that can interrupt the stickman, with the answer given before the lesson goes on. Choices made by the owner: true hold-to-talk, detour then resume, Whisper small. Reasoning in [D-028](history.md#d-028--hold-to-talk-with-local-whisper-and-the-desktops-shortcut-portal).
- Added (I-122): Settings → Voice → Talk to me (`talk`, off by default). Hold Ctrl+Alt+V, ask, let go. A chip under the stickman shows "Listening…" with a level meter, then what was heard. During a lesson the lesson pauses while the learner speaks; the answer plays as a short detour and the lesson goes on; with the ask box open the words go into the box; otherwise they are asked as a question.
- Added: [brain/talkkey.js](brain/talkkey.js) (GNOME GlobalShortcuts portal through [brain/talkkey-portal.py](brain/talkkey-portal.py) on Wayland, `uiohook-napi` elsewhere, a toggle as last resort), [brain/hear.js](brain/hear.js) (Whisper small, local), [renderer/talk.js](renderer/talk.js) (microphone only while the key is held), the `ask-aside` detour in [main.js](main.js) and [renderer/app.js](renderer/app.js).
- Changed: Kokoro and Whisper share one worker ([brain/speech.js](brain/speech.js), [brain/speech-worker.mjs](brain/speech-worker.mjs), replacing `brain/voice-worker.mjs`): two onnxruntime-node workers crashed the app (SIGSEGV, reproduced in Electron and Node). A detour asked for during another detour now waits for it instead of being dropped ([renderer/screen.js](renderer/screen.js) `runPendingPart`).
- Added for tests: `SHOT_TALK`, `SHOT_ASIDE`, `SHOT_MUTE` ([testing](docs/how-to/testing.md)).
- Verification (Linux, GNOME 50 Wayland, Ryzen 5 5600H, 2026-12-06): the portal's press/release signals reached a test script with other apps focused (the owner pressed the key); `node --test` on every `*.test.mjs` passes, including the new `brain/talkkey.test.mjs` (5 tests). Muted canned run: a Kokoro-spoken "Wait, why do they swap?" in a bubble-sort lesson was transcribed exactly in 2.4 s, the lesson paused, the chip showed "Hmm…" then the question, the canned aside played as a detour, and the lesson finished. Whisper small timings 2.1 to 2.5 s per short question. Not yet checked: the real key and microphone inside the app, the portal dialog from the app, a live AI aside, the Settings switch by hand, macOS and Windows.
- Known gaps: spoken Hindi/Hinglish is read as English (I-123). `npm install` of `uiohook-napi` reset Electron's `chrome-sandbox` permissions on this machine; Electron will not start until `sudo chown root:root` and `chmod 4755` are applied to it again.
- Merged with `main` (2026-12-06T17:30+05:30): this branch's I-106 to I-111 became I-118 to I-123 and D-022 became D-028, because `main` had used those numbers. The old ask box is gone on `main`, so a question heard while the chat is open for writing now goes into the chat's field, and one heard outside a lesson goes through the chat (`sendExplain`). The spoken detour keeps its own `ask-aside` handler next to `main`'s typed `explain-ask`. Checks after the merge (Linux, agent): `node --test` on all `brain/`, `renderer/`, `renderer/engine/` and `reader/` tests 124/124; memory prompt, memory wiring and moves scripts pass; `tools/test-desktop-design.js` passes (run with `--no-sandbox`); the muted `SHOT_TALK` canned run heard "Wait, why do they swap?" exactly, spoke the canned aside, and the lesson finished. Not checked: the real key and microphone, and the chat receiving spoken words.
- User verification (Linux, GNOME Wayland, 2026-12-06): the owner tried Ctrl+Alt+V in the app and reported "its working". Which cases were tried (in a lesson, with the chat open, outside a lesson) was not recorded. Still untested: macOS and Windows.

## 2026-12-06T17:00:00+05:30 — `npm run mac`: start the app with `open`, not `launchctl asuser`

- Changed: `start()` in [tools/mac.sh](tools/mac.sh) writes `.run.command` on the Mac and opens it with `open -g`, so Electron runs in the logged-in GUI session. `launchctl asuser` failed with "Could not switch to audit session" without root, so the app never started and no `sticky.log` appeared. A Terminal window now opens on the Mac at each start.
- Verification (2026-12-06, Linux to macOS): the same commands run by hand started Electron and wrote `sticky.log`; the owner then ran the app. Not re-run through the edited script end to end.
- User verification: the owner used the Mac app started this way and replied "looks ok proceed".

## 2026-12-06T13:29:04+05:30 — One chat surface, phase 1 (user-verified)

- Changed: the big ask box and the slim chat bar are replaced by one composer, `#chat` in `renderer/index.html`, owned by `createChat` in `renderer/chat.js`. One text field stays the same element from the first ask through mid-lesson questions and follow-ups. The module now holds the selected-text chip, File, Circle, Previous circle, Temporary chat, the Whiteboard switch, Model Low/Medium/High, History, All chats (search, rename, two-click delete), Continue and the 30 s / 60 s dismissal timers. Restyled with the Astryx tokens and Hallmark rules (local Tabler icons from `renderer/chat-icons.js`, built by `tools/build-chat-icons.js`; no emoji icons or middle-dot strings; one primary button; focus ring on every control; opacity and transform animation only, with a reduced-motion path). `openAsk` and `closeAsk` in `renderer/app.js` route to the chat; the stickman nods when it opens and goes away. Reasoning in [D-027](history.md#d-027--one-chat-surface-phased).
- Not changed: the old ask box markup, its handlers and `desktop.css` rules are still in the code but unreachable (phase 2 deletes them). Placement reuses the existing rule; there is no candidate search.
- Verification: `node --check` on `renderer/chat.js`, `renderer/app.js` and `renderer/chat-icons.js` passes, and a script confirmed every selector `chat.js` uses exists in `index.html`. Nothing was run in the app: no tests, no `npm run shot`, no Electron (the owner asked for none). The desktop harness and capture tools still target `#ask` and `#chat-dock` (I-117).
- User verification: the owner ran the app on macOS (`npm run mac`) and replied "looks ok proceed" on 2026-12-06. Which items of the checklist in [chat-unification-plan.md](docs/working/chat-unification-plan.md#phase-1-status) were tried was not recorded. Linux and Windows not checked.
- Reference: commits on branch `t3/chat-phase1-one-surface`.

## 2026-12-06T07:00:00+05:30 — Settings: one Memory tab with sub-sections (user-verified)

- Changed: Settings gets a **Memory** tab after Lessons. Sub-sections: Learning profile (new "Use my learning profile" switch plus Edit learning profile), Desktop conversations (what is saved and sent, fixed limits), Saved explanations (moved from Usage; now a confirm step with success/failure feedback), Lesson habits (info). Lesson depth and Usage now point to Memory. New overlay-only IPC `set-profile-enabled`; `clear-cache` is now an acknowledged invoke; `get-settings` adds `profileEnabled`. No new stored settings; `memory.json.enabled` stays the source of truth. Plan by GPT 6.2 Astra, implemented by Claude.
- Verification (macOS, 2026-12-06, agent checks only): `tools/test-desktop-design.js` passes (memory section check replaces the old storage check); `node brain/memory.test.mjs` 26/26. Not done: mouse clicks in the real app, profile-switch round trip with a real store, Linux, Windows.
- User verification: the owner replied "confirmed" on 2026-12-06 after trying it in the real app.

## 2026-12-06T04:30:00+05:30 — M4 rest: temporary chat, visible history limit, search and rename, history questions (user-verified)

- Changed: **Temporary chat** in the ask box (nothing saved, profile not used, follow-ups still work; off puts the real stores back); Settings → Memory chooses 30, 100 or 300 conversations and shows how many are used; the ▾ list searches and renames (✎); a question like "what did we study last week?" carries a short local list of other conversations, other questions never do. Decision [D-026](history.md#d-026--temporary-chats-a-visible-history-limit-and-history-questions). Not built: preferences with evidence, undo for a deleted conversation.
- Verification (macOS 26.6, 2026-12-06, agent checks only): all `node --test` files 103/103 one at a time, `threads.test.mjs` 60/60, memory prompt and wiring scripts, moves; desktop harness with search, rename and temporary steps (screens viewed: `shots/design-history-search.png`, `design-temporary.png`); real app with temporary data and a canned provider, 5/5: a normal chat saved, a temporary chat and its follow-up left no row in history, no lesson file and no trace in the data folder, after switching off a history question listed the real chats and the history grew by one turn. Not done: real AI, real clicks, Linux, Windows, a 300-conversation database.
- User verification: the owner replied "verified" on 2026-12-06 to the four manual checks; which steps were run was not recorded.
- Reference: commit `feat(memory): M4 rest — temporary chat, history limit, search and rename, history questions`.

## 2026-12-06T03:25:00+05:30 — M4 start: memory off sends nothing about you; deleting a chat purges its lessons (awaiting user verification)

- Changed: I-109 and I-110, the two top issues the owner chose ("fix top issues for now, remaining later"). With memory off the "about me" line is no longer sent. Deleting a conversation also removes the saved lessons made only for it (each lesson now records which conversations used it; older ones are matched on their question or text start) and its questions from `growth.json`. Memory entries stay, as they belong to no single conversation. The rest of M4 is not started.
- Verification (macOS 26.6, 2026-12-06, agent checks only): all `node --test` files 101/101 one at a time, `threads.test.mjs` 47/47, memory prompt and wiring scripts, moves; real app with temporary data and a canned provider: a lesson was cached with its conversation, deleting the conversation in the ask box removed it (3/3; the journal check there was weak, the journal purge is covered by a unit test). Not done: real AI, mouse clicks, Linux, Windows.
- User verification: pending. The owner asked to commit M4 before verifying.
- Settings → Memory → Desktop conversations now says what deleting a conversation removes and what stays (follow-up commit).
- Reference: commit `feat(memory): M4 start — memory off sends nothing; deleting a chat removes its lessons`.

## 2026-12-06T02:56:41+05:30 — A more expressive stickman: voice-driven mouth, mood springs and postures, beats, stressed words, clearer faces (incomplete: awaiting user verification)

- Context: step 4 of the plan from the research report (expressive quality, not more moods), all six parts.
- Changed: a posture for each feeling on standing, explaining, nodding and pointing poses when no move plays (`POSTURE`): open and leaning back when happy or surprised, leaning in when curious, arms heavy when sad, head down when sleepy, forward when angry.
- Changed: the idle head drift and talking sway use smooth noise (`noise1`, seeded per stickman) instead of looping sines; breathing stays a wave with a wandering depth. The constant talking bob is replaced by beats (`talkBeats`): a nod and a forearm flick on loud onsets in the voice, or every 0.5 to 1.2 s without audio.
- Added: `*word*` in `speak=` stresses a word: a 0.18 s pause before it and its phrase at 0.92 of the mood's speed ([renderer/voice.js](renderer/voice.js) `phrases`); the bubble shows it without stars. `VOICE_RULES` asks for at most one per line, on reveals only; desktop prompt version `v44` (cached lessons from `v43` are asked again).
- Changed: with the voice on, the stickman's mouth opens with the loudness of the audio it is playing ([renderer/voice.js](renderer/voice.js) `envelope`/`level`, `Stickman.voiceLevel`), so it shuts at pauses and between phrases; without audio it flaps as before.
- Changed: standing joints move with the mood's springiness (`MOOD_SPRING` in [renderer/engine/stickman.js](renderer/engine/stickman.js)): happy bouncy, surprised and ouch fast, sad and sleepy slow with no bounce; walking, running and imported moves keep their springs. The spring step is now implicit, so stiff settings stay steady at the ~20 fps idle rate.
- Changed: every feeling has brows (happy, aha, think and ouch gained them; curious lifts one), `aha` has a pulsing yellow sparkle by the head so it no longer looks like `surprised`, and a blink closes through half-shut.
- Verification (Linux, 2026-12-06): `node --test brain/*.test.mjs renderer/engine/*.test.mjs renderer/*.test.mjs` passes 88 tests (new `renderer/voice.test.mjs`: the envelope opens on sound, shuts in a pause, and opens for a quiet voice; stressed words get their pause and slower phrase). Mood changes replayed without speech show each posture; a spoken line with a stressed word (`SHOT_VOICE=1`) plays as 6 phrases with the arm and head moving on beats. Canned mood script replayed and faces checked enlarged; a spoken line with Kokoro (`SHOT_VOICE=1`, frames every 150 ms) shows the mouth shut in the pauses between its four phrases; `SHOT_MOVES='backflip;wave'` plays without errors. Not yet seen by the user, and not checked on macOS or Windows.

## 2026-12-06T02:48:00+05:30 — Chat window: chat-ui merged, tools added to the chat bar (user-verified)

- Changed: merged the `chat-ui` branch (commit `bc54f2d`, one Previous circle switch, delete list and Continue in one row; its D-023, I-110 and I-111 renumbered D-025, I-115 and I-116). Then the chat bar gained File, Circle, Previous circle, an attached-file chip, the conversation title and + New; a mid-lesson question can now carry the previous circle ([D-025](history.md#d-025--a-chat-bar-that-stays-and-questions-as-detours)). No prompt change.
- Verification (macOS 26.6, 2026-12-06, agent checks only): all `node --test` files 100/100 one at a time, `threads.test.mjs` 46/46, desktop harness with new chat bar steps, chat playground states captured and viewed (canned answers); real app with temporary data, a canned AI provider and a made-up screen: bar offers Previous circle, a mid-lesson question sends the picture only when switched on, 3/3. Not done: real AI calls for this change, mouse clicks, native file dialog, real screen circle, Linux, Windows.
- User verification: the owner replied "verified" on 2026-12-06 to the five playground checks for the new row (second row, File, Previous circle, cancelled Circle, + New); which steps were run was not recorded. The older chat-ui items outside these checks keep their own status.
- Reference: merge `bc54f2d`; commit `feat(chat): add file, circle, previous circle and new chat to the chat bar`.

## 2026-12-06T02:27:21+05:30 — 3D models: a model library, free checks, no flicker, new shapes (incomplete: awaiting user verification)

- Context: step 3 of the plan from the research report (`reports/Sticky efficiency teaching and 3D models.md`, not committed). A model was rebuilt by the modeller (about $0.03 to $0.06 and 20 to 30 s) in every new lesson that asked for it.
- Added (I-121): the model library ([brain/modellib.js](brain/modellib.js)). When a model finishes, the overlay checks its parts' boxes for free ([renderer/engine/model3d-check.js](renderer/engine/model3d-check.js): a part floating apart from all the others, or under 1% of the model's size) and reports to the brain (`model3d:report`). A flagged part is sent back to the modeller with the reason, within the existing repair budget (two parts a model). A model with no problems is kept in `<userData>/models/`; a later lesson asking for the same subject with parts the stored model has replays it with no AI call (`library: true` in `usage.jsonl`). At most 200 models (about 15 to 60 KB each); "Forget saved explanations" empties it.
- Fixed (I-120): the made card's camera depth range follows the model instead of 0.05 to 500, skins draw with a polygon offset, and thin pieces are two-sided, against flicker and vanishing faces.
- Added: modeller helpers `H.shell` (a hollow wall with thickness), `H.sweep` (a cross-section along a curve), `H.roundBox` and `H.bladeRing`; prompt version `m3d-v4`, so earlier lesson caches with models are not affected but the library starts empty.
- Added after the live test: a subject that is alike, not identical, matches (word overlap at least 0.6: "turbofan jet engine" and "high-bypass turbofan jet engine" match, "jet engine" and "jet airliner" do not), and a stored model with at least half the requested parts is adapted: its parts come at once and the modeller writes only the missing ones (`adapted` in the usage log).
- Live test (Linux, 2026-12-06, Sonnet, about $0.45 of usage over four lessons): three jet engine lessons built models ($0.030 to $0.034, 18 to 21 s each), all passed the checks and were kept, and none was reused (an extra part, then a reworded subject), which led to the change above. Offline against those three stored models, both later requests now replay free, a plain "jet engine" request would adapt (only `intake` new) and "jet airliner" builds new. The fourth lesson drew a 2D picture instead of a model. A live replay or adapt has not been seen yet.
- Verification (Linux, 2026-12-06): `node --test brain/*.test.mjs renderer/engine/*.test.mjs` passes 85 tests (new: `brain/modellib.test.mjs`, `renderer/engine/model3d-check.test.mjs`, a helpers test in `model3d-build.test.mjs`). The canned jet lesson (`SHOT_ANSWER=board` and `SHOT_DRAG=zoom3d` with `tools/lessons/jet-3d.*`) renders as before and is not clipped when zoomed in 3.3x. Not run in a live lesson: no real modeller call has gone through the checks, the library save or a library replay yet.

## 2026-12-06T02:24:29+05:30 — Memory M3: fixed thread budget, previous circle on request, real "shorter" (accepted by owner)

- Changed: the thread note is held near 1,250 estimated tokens, with older turns shortened to lines and exact figures; repeated memos written once; a circled picture is resent only with the new "Previous circle" switch; trimmed content is labelled an excerpt; "shorter" asks for much less. Decision [D-024](history.md#d-024--a-fixed-thread-budget-and-the-circled-picture-only-on-request). I-36, I-107, I-111 implemented; I-113 and I-114 added.
- Verification (macOS 26.6, 2026-12-06, agent checks only): all `node --test` files 100/100 one at a time (I-112 affects parallel runs), `threads.test.mjs` 45/45, memory, growth, quote, prompt, wiring and moves scripts, desktop harness; live on Haiku, temporary data: recap 5/5 pages, first-page figure, circle follow-ups, "shorter" about 80 to 20 words, original recall 2/2; about $0.04 for all runs. Then the owner's four checks in the real app (temporary data; selected text and the screen faked with a made-up picture, clicks scripted; 16 calls): a first run found that a recap asked as "a short note" was cut as if it were "shorter", fixed; the rerun passed circle, "Previous circle" off and on, a four-page recap (4/4) and "shorter" (98 to 21 words). Not done: a real circle on a real screen, mouse clicks, Medium tier, Codex, Linux, Windows.
- User verification: on 2026-12-06 the owner said to proceed if the agent had done the four checks; no manual run by the owner is recorded. I-111 (partly), I-113 and I-114 stay open.
- Reference: commit `feat(memory): keep long threads within a budget; send a circled picture only on request`.

## 2026-12-06T00:59:10+05:30 — Memory M2: source text saved and recalled; delete a conversation (user-verified)

- Changed: selected, attached and linked text is saved before trimming; follow-ups get the parts they need, capped near 1,100 tokens, none for rewording; conversations can be deleted from the ask box, and the history list is reachable without a current chat. Database schema 2. Decision [D-023](history.md#d-023--source-text-is-saved-and-follow-ups-get-matching-parts); I-106 implemented, I-110 added.
- Verification (macOS 26.6, 2026-12-06, agent checks only): `threads.test.mjs` 45/45, `history-wiring.test.mjs` 12/12, all `node --test` files 85/85, memory, growth, quote, prompt, wiring and moves scripts, desktop harness with delete steps; schema upgrade of a copy of real history; app boot; live recall on Haiku 2/2 (short page) and 2/2 (long document). Later the same day, a scripted run in the real app (temporary data, Haiku, 10 calls): long selected page, deep numbers, "shorter", generated PDF "page 3" and chat deletion, 8/8; found I-111. Not done: mouse clicks, the native file dialog, reading a selection from another app, a user-supplied PDF, Linux, Windows.
- User verification: the owner confirmed M2 ("verified") on 2026-12-06 after the agent's run in the real app; which manual steps the owner ran was not recorded. I-111 and I-112 stay open.
- Reference: commit `feat(memory): save source text and recall matching parts; delete a conversation`.

## 2026-12-06T00:30:00+05:30 — Memory M1: conversations saved in SQLite from the moment of asking (user-verified)

- Changed: threads moved from `threads.json` to `history/history.sqlite`; each question is saved when asked and marked answered, stopped or failed; whole answer script kept; no 40-turn cap; stopped and failed turns are labelled in the next request; a late answer no longer switches threads (I-108); one-time import of old conversations. Decision [D-022](history.md#d-022--conversation-history-in-sqlite-saved-when-asked); [build plan](docs/working/memory-build-plan.md) for M1 to M5.
- Verification (macOS 26.6, 2026-12-06, agent checks only): `threads.test.mjs` 35/35 and `history-wiring.test.mjs` 7/7 on system and Electron Node; all `node --test` files 80/80; memory, growth, quote, prompt, wiring and moves scripts and the desktop harness pass; import of a copy of real history identical (4 threads, 12 turns); app in `--shot` mode saved one live Low answer; live stop-then-continue passed; live recall 2/2 (by chance of the memo, not due to this change). Not done: real clicks by the agent, Linux, Windows.
- User verification: the owner confirmed M1 ("verified") on 2026-12-06; which manual steps were run was not recorded.
- Reference: commit `feat(memory): save conversations in SQLite as soon as a question is asked`; the two entries below are in the same commit.

## 2026-12-06T00:20:00+05:30 — Memory plan for short and long term (research; awaiting owner approval)

- Result: recommended design, open-source verdicts, milestones M1 to M5 and open decisions recorded in the [memory tracker](docs/working/short-term-memory.md); finding I-109. No app behavior changed.
- Verification (macOS, 2026-12-06): FTS5 probe in Electron 45.5.0 passed; I-109 checked by reading code. Local embedding trial reported by the research model, not repeated. Web sources not re-opened.
- Reference: pending (not committed).

## 2026-12-06T00:15:00+05:30 — Short-term memory: baseline recall test and tracker (investigation; awaiting user verification)

- Result: no app behavior changed. New [tracker](docs/working/short-term-memory.md) (decisions, proposed storage design, plan, test log), linked from the agent guide; new `tools/test-memory-recall.js`; findings I-106 to I-108.
- Verification (macOS 26.6, 2026-12-06, agent run): `node brain/threads.test.mjs` 17/17; live recall test on Haiku, 11 calls, about $0.011, temporary data: one exact detail recalled, one lost and wrongly reported as absent from the page.
- Follow-up: read the Pi, Gemini CLI and Aider compaction source (not run); Pi mapping added to the tracker.
- Reference: pending (not committed).

## 2026-12-06T00:02:24+05:30 — Cheaper prompt caching, lesson measurements, tall Circle images (incomplete: awaiting user verification)

- Context: steps 1–2 of the plan from the research report (`reports/Sticky efficiency teaching and 3D models.md`, not committed). Each research claim used was checked against the installed CLI and the local usage log first; two were changed as a result (below).
- Changed: every desktop and Circle system prompt is a core that no setting changes, a `__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__` line, then what settings add (voice, own pictures, real photos, Circle) and a closing line ([brain/prompt.js](brain/prompt.js) `withExtras`). Claude Code caches the core on its own, so a settings change or a Circle after a desktop lesson re-reads it instead of writing ~9k tokens again. Measured with tiny Haiku calls (Claude Code 2.1.337, Linux): 8,460 of 9,038 tokens read, 586 written, against 9,038 written without the line; a prompt that ends at the line does not share with one that continues past it, hence the closing line. The spoken-teacher rules moved from the middle of the whiteboard prompt to below the line. [claude.js](brain/claude.js) removes the line until `claude --version` shows 2.1.275+ (a stripped and an unstripped prompt shared the same cache in the live check), [codex.js](brain/codex.js) always.
- Changed: Opus lessons, drawn pictures and photo checks use a 5-minute prompt cache (`CLAUDE_CODE_PROMPT_CACHE_TTL=5m`; writes 1.25x input instead of 2x). The usage log showed 9 of 12 Opus lessons cold and its 3 hits all more than 5 minutes apart (about 18% less cache-write cost), and no picture call ever read the cache. The research suggested the 3D modeller too; the log showed 13 of 15 modeller calls reading the cache, 5 after more than 5 minutes, so it keeps 1 hour.
- Added: `textChars` (visible characters written) in `usage.jsonl` lesson rows, to measure hidden thinking against output tokens; four unscored counts in [brain/lessoncheck.js](brain/lessoncheck.js) (`longSays` by learner level, `remade`, `unused`, `echoes`), shown by `tools/lesson-bench.js` and logged in `check`.
- Fixed (I-118): a tall Circle crop is capped at 1280 px on its long side, not only its width. Not made smaller than 1280 px: the research's 1000 px would save about $0.003 a circle but risk small text and code.
- Fixed after the live test: the `claude --version` check ran on the first request, so the first request of every app session went out without the cache line and could not share the core with other variants. It now runs when `claude.js` loads.
- Fixed (I-119): a `SHOT_SCREENSHOT` name with `.png`, or a missing fixture, made test runs capture the real screen. Found because it happened in this task's own live test: three agent Circle runs sent circled parts of the owner's real desktop (part of a chat window) to Haiku through the owner's Claude Code login; the full-screen captures were deleted from the agent's temp folder.
- Not done from the plan: per-question misconceptions and check questions in the bench (they need the planned `check` verb and a judge to be useful).
- Verification (Linux, 2026-12-06, agent checks): `node --test` on all `brain/`, `renderer/engine/` and `reader/` tests 75/75 (new: cache-line test, measured-counts test); memory 26, growth 15, threads 17, memory prompt and wiring PASS; Electron desktop harness PASS; jet 3D board replay with an isolated config, no errors; `prepareShot` in Electron with synthetic images (700x2000 → 448x1280, map matches). Live: 5 tiny Haiku cache calls and 2 Haiku quick answers through `runClaude` (correct scripts, marker never in the output, second call read all 4,471 prompt tokens from the cache); about $0.01 in all. Lesson scores of the sample lessons unchanged (jet 92, AlexNet 88, bubble sort 100). Live in the app (`npm run shot`, isolated config, Haiku, after the fix): quick answer read 3,296 / wrote 728; a quick Circle on the `blog-1` fixture read the same quick core (3,296) and wrote only its Circle part; whiteboard with photos off read 8,462 / wrote 633; whiteboard with **pictures on** (another variant) read 8,462 / wrote 634 ($0.0005 against $0.0022 for the same variant written cold); Circle highlight landed on the right sentence. About $0.02 in all. Not checked: a real Opus lesson's cache rows, the Voice toggle (a fresh test config would download the voice model), Codex with the new prompts, a real circle taller than 1280 px (this display is 1080 px tall).

## 2026-12-06T00:00:00+05:30 — One-command Mac testing from Linux (awaiting user verification)

Result: `npm run mac` ([tools/mac.sh](tools/mac.sh)) rsyncs the working tree to the Mac over SSH, runs `npm ci` only when the lockfile changes, restarts Sticky in the Mac GUI session and streams its log. Setup in [Testing](docs/how-to/testing.md#test-on-the-mac-from-the-linux-box).
Verification: `bash -n` syntax check only. Not yet run against a real Mac.

## 2026-12-05T23:50:29+05:30 — Continuous chat UI (awaiting user verification)

- Result: chat bar during answers with states, Retry and History; mid-lesson questions answered as a detour; ask box gains History, Continue and Previous circle; empty box now closes after 30 s ([D-025](history.md#d-025--a-chat-bar-that-stays-and-questions-as-detours)). Data layer: only a read of the current thread's turns; no `threads.json` format change. New hand-test window `tools/chat-playground.js`. Updated 2026-12-06 onto the SQLite history (M1): History now shows saved answers with stopped and failed marks.
- Verification (2026-12-05, macOS): `node brain/threads.test.mjs`, `node tools/test-memory-wiring.js`, `node tools/test-memory-prompt.js`, `tools/test-desktop-design.js` passed; a scripted run of the playground (quick and board: thinking, pause on typing, detour and resume, History, Esc, stop and Retry) passed twice. No real AI call, no real overlay or real input run.


## 2026-12-05T22:45:35+05:30 — Whole-branch check before pushing lesson-quality

- Result: no blocking problems found in the uncommitted lesson-quality work (3D cards and models, real pictures, usage, cleanup). Removed a trailing blank line in `renderer/demos.js`. The entries below stay marked as awaiting user verification.
- Verification (Linux, X11 via XWayland, 2026-12-05, agent checks only): `node --check` on every changed or new JS file; `node --test` on every `brain/`, `renderer/engine/` and `reader/` test, 73/73 passing; `memory.test.mjs` 26/26, `growth.test.mjs` 15/15, `threads.test.mjs` 17/17, `quote.test.mjs`, `test-memory-prompt.js`, `test-memory-wiring.js` and `test-moves.mjs` PASS; Electron desktop harness PASS; lesson bench scores for jet-3d 92, alexnet-scan 88 and bubble-sort 100; jet 3D board replay and default demo replay with isolated configs, no errors in the logs and the 3D model frames render correctly; no conflict markers, secrets or whitespace errors in the diff; relative Markdown links resolve.
- Not done: live AI calls, real mouse input, macOS/Windows.

## 2026-12-05T15:04:49+05:30 — Cleanup of unused code and swallowed errors; 3D label routing, 3D move, lesson bar and usage fixes (incomplete: awaiting user verification)

- Removed (unused, each checked by a whole-repo search of code, HTML, tools and docs): `explainSelection` (app.js), `Threads.forgetAll`, `DEMO_ORDER`, `Card3D.zoomBy`/`resetZoom`, `picturesEnabled` (iconlib), `pickKind`/`FUN_KINDS`/`baseMove`/`movesLoaded` in moves.js (left over from the removed "Show me something fun" menu), `recipeSignature`, `IDLE_MODES`, the `provider:status` IPC handler and its unused `providerStatus` preload call, the unused prompt constants `MOVE_PROMPT_VERSION`, `SCREEN_PROMPT_VERSION` and `QUICK_PROMPT` (every system prompt is byte-identical before and after), 15 module exports used only inside their own module, and the dead CSS rules `.ask-mode` and `#settings .vgroup`. Three copies of the brain's `partName` became one (`brain/picture.js`). No files deleted; `tools/shot-profile.js` works and is now listed in the [testing guide](docs/how-to/testing.md).
- Swallowed failures (I-73): all 60 empty `catch {}` blocks were reviewed; the ones that matter now log a warning with context, the intentionally silent ones say why in a comment.
- Fixed: 3D part names and leader lines go round the stickmen and speech bubbles (I-91); a `move` onto a 3D model lands on the nearest free spot instead (I-91); a made model shows "building the 3D model…" until its first part is shown, not an empty space (I-102); the lesson bar is placed clear of the board's drawing area and of the circled part, and measured unwrapped (I-96); Settings usage no longer counts 3D part repairs as lessons and averages a lesson's pictures, photos and models into that lesson's cost (I-61, new [brain/usage.js](brain/usage.js)); a learned topic named after its own domain is ignored (I-8). New finding I-104 (cached-lesson fallthrough). Prompts unchanged.
- Verification (Linux, X11, 2026-12-05, agent checks only): `node --test` on every `*.test.mjs` the same as the baseline taken before the cleanup (70 passing) plus `brain/usage.test.mjs` 3/3 (new) and one new memory test (26/26); memory prompt, memory wiring and moves PASS; Electron desktop harness PASS (also after the last edit); `node --check` on every changed file. 13 free replays with isolated configs, run on a snapshot before the change and on the changed tree: jet 3D quick, board, `SHOT_DRAG=zoom3d` (same zoom log) and `turn3d` (same yaw), bubble sort, AlexNet, `SHOT_SETTINGS=gear` and `=1`, `SHOT_DEMO=dns`, PDF reader demo, lively idle, a Circle board replay (flow-test fixture) and a 3D `move` test. Logs: no new warnings or errors; frames compared side by side and by pixel difference: unchanged except the intended fixes.
- Not done: real mouse use, live AI calls (none made), macOS/Windows, 3D label crowding on a small or pinned model, a zipper icon, I-100 (thin board content). Not committed.

## 2026-12-05T14:05:00+05:30 — Settings button opens the panel again (incomplete: awaiting user verification)

- Result: the ⚙ button in the ask box (and menu → Settings…) opens the Settings panel. Cause: closing the ask box blurred the window, and the panel's close-on-blur handler closed it while it was loading (I-105). Fix in `renderer/app.js` (`closeAsk({ keepFocus })`) and `renderer/settings.js` (blur ignored for 600 ms after opening). New replay hook `SHOT_SETTINGS=gear` clicks the real button.
- Verification (Linux, X11, 2026-12-05, agent checks only): `SHOT_SETTINGS=gear` replay with the fix disabled showed no panel; with the fix the panel is open at 3 s; re-run after the later cleanup, still open.

## 2026-12-05T13:49:03+05:30 — 3D models float on the screen; scroll zoom stays (incomplete: awaiting user verification)

- Changed (owner request, I-103, decision [D-021](history.md#d-021--3d-models-float-on-the-screen-and-the-learners-zoom-stays)): 3D models (AI-built, kit and molecule) no longer sit on a paper card. They float on the board or the desktop, with the Whiteboard off, on, and in Circle, with a soft outline shadow, a faint light rim, a floor shadow, haloed texts and light-edged leader lines; a model reaching its view's edge fades out instead of being cut. With the Whiteboard off the model still opens nothing else.
- Scroll over the model zooms toward the cursor (0.5x to 6x): the view grows round the cursor up to 2.4x, then the camera moves in. The zoom stays through `show`, `cut`, `run`, `view`, `explode`, titles, the model moving aside for a picture, and after the lesson, until the learner zooms back out (it snaps to 1 near 1). Fixed on the way: the per-frame framing (`fitK`) used to undo any zoom within about a second.
- Input: only what the model drew catches clicks and wheels (`drawnBounds`: Linux window shape, `card3dAt`, part menu, pinned rects, overlap checker), so a wheel beside it reaches the app underneath. Off the board, the model draws under the stickman and its bubbles. A sentence mentioning a 3D model no longer draws a highlighter bar across it.
- Test hook: `SHOT_DRAG=zoom3d` (wheel in after 9 s, zoom logged through and after the lesson, wheel out), in [testing](docs/how-to/testing.md). Prompts unchanged (no contract change).
- Verification (Linux, X11, 2026-12-05, agent checks only): `node --test` kit3d 7, model3d-build 7, molecule-shape 6, model3d 7, prompt 7, lineformat 5; Electron desktop harness PASS. Free replays with isolated configs, frames looked at on grey, white and near-black backgrounds: `tools/lessons/jet-3d` with the Whiteboard off, on, and in Circle (heart fixture), the tester's DNA (board, picture moves the model aside) and water (board, molecule plus model). No card or box behind any model; labels readable; overlap checker 0 pairs for Circle and water; DNA's 2 pairs are bubble vs icon/box, not the model. `SHOT_DRAG=zoom3d` on the jet (quick and board): `mag 3.32` from the wheel through `cut`, `run`, `view=side`, `explode` on/off, titles and the end of the lesson (pinned), then `mag 1.00`, `off 0,0`, `pan 0.00,0.00` after zooming out. Zoomed in, the model covered the stickman's bubble before the draw-order change; afterwards the bubble draws on top.
- Not tried: a real mouse wheel or touchpad on the real desktop, macOS/Windows. Not committed.

## 2026-12-05T12:56:05+05:30 — Fixes from the 2026-12-05 tester report: lesson bugs, 3D, photos, language and smaller prompts (incomplete: awaiting user verification)

- Fixed (I-85 to I-102, one per tester finding T1 to T18): a `+say` by the same speaker now waits for the earlier sentence; an unquoted `pick=Left ventricle` keeps both words and a bare `[happy]` after a say is its mood; made 3D models stay on the board across scene titles and come back for `show`; a 3D part over the vertex budget is rebuilt at lower detail, and a part whose code fails is sent back once to the modeller with its error (`model3d-fix` in usage); a drawn picture waits off the board until its first `show`; a 3D card moves aside and shrinks when a picture opens; short rows grow, but only into free space; earlier picture flows fade and lose their label, and a flow breaks where the picture lacks a part; Circle notes and mark labels avoid each other; the stickman's run to the board no longer holds back the title and first sentence.
- Prompts: one system prompt per answer form and setting ([D-020](history.md#d-020--one-system-prompt-per-answer-form)); desktop `v43`, Circle `s2`, modeller `m3d-v3`. The heart photo example became a neutral placeholder and photos must fit the question (`photoFits`; none for tech, maths, business, law, or with a 3D model); flows follow the real route; any molecule uses `molecule`; `cut`/`run` only for machines and organs; no drawn picture beside a 3D model; Hinglish questions get a `LANGUAGE` line; algorithm and "how do I solve this?" answers ask for real numbers, pointers and a code card; Circle with the board animates the page first.
- Prompt size (characters; tokens estimated from live cache writes): quick 28,563 → 9,121 (about 11,600 → 4,300 tokens), board fast 28,563 → 24,766, board smart 26,651, auto 29,957, Circle quick 34,753 → 14,625, Circle board 32,616.
- Verification (Linux, 2026-12-05): `node --test` codex 3, growth 1, lessoncheck 7, memory 1, model3d 7, photo 9, prompt 7 (new), snap 8, threads 1, kit3d 7, lineformat 5 (new), model3d-build 7, molecule-shape 6, reader quote 1; memory prompt, memory wiring and moves PASS; Electron desktop harness PASS. Free replays of the tester's scripts in isolated configs: Newton (definition shows, then the example), DNA (model stays through scene 2, backbone builds, no empty picture card, picture beside the shrunk model), binary search (bigger row; title types during the run at about 2.3 s, was 3.8 s), Circle heart (note ticks Left ventricle; mark labels uncovered), a shortened live jet (row beside the model) and a heart photo flow (no line across the wall). Live, Haiku fast unless noted: Newton quick answer first, cache write 4,289 tokens, $0.0011; two Hinglish questions answered in Hinglish, $0.0014; binary search with no heart photo, $0.0025; heart lesson with a Commons photo and a real-route flow, $0.0021 in all; Sonnet jet 3D lesson, every part built, no picture call, $0.101 with both prompts written cold.
- Still open: lesson-bar placement in Circle with the board (I-96), Circle mark accuracy (I-95, I-79), Haiku board lessons still thin (binary search score 76, heart 60; I-100), empty 3D card while the modeller works and 3D label crowding (I-102), an explicit `move` onto a 3D card, and the part repair seen live. Not committed.

## 2026-12-05T10:43:31+05:30 — AI-built 3D models you can turn and open; pictures that sketch in and flow (incomplete: awaiting user verification)

- Added: `model3d id make="…" parts="…"` has a second AI call (Sonnet, or Opus on the best model) build the real thing in three.js, part by part, while the lesson plays; `show id part` reveals and points at each part; `cut=on`, `run=on` (spinning parts, flow along the model's path), `view`, `explode`, `glow`. Drag to turn, scroll to zoom, double-click to open; the model stays after the lesson with a ×, whiteboard on or off (Circle too, when the user asks for 3D). Pictures and photos now sketch themselves in, and `flow id on=<picture> path="a,b,c"` animates beads along a smooth path through their parts; on-page flows are smoothed with glowing tails.
- Decision [D-019](history.md#d-019--the-ai-writes-3d-models-as-threejs-code-run-in-a-sandbox): the AI's code runs only in a sandboxed worker with no network, no app bridge and a 5 s limit a part; the overlay builds meshes from checked arrays. Desktop prompt `v42`, modeller prompt `m3d-v2` (in the lesson cache key). Issues I-83, I-84; I-81 and I-48 updated.
- Fixed during testing: a blob worker was refused in the sandboxed frame (now a data: worker); side view showed a plane nose-on; labels shrank the model; picture flows had no position for parts not yet shown; a stray `flow on=ph1` aimed at the model now drives the model's flow; made-model labels are split between both sides.
- Verification (Linux, 2026-12-05): `node --test` model3d-build 6/6, model3d 5/5, kit3d 7, molecule-shape 6, photo 8, snap 8, lessoncheck 7, codex 3, memory 1, growth 1, threads 1. Hostile parts in the real app: fetch, XHR and `file:` reads were blocked, the app bridge and Node were absent, an endless loop was stopped and the next part still built. Replays (no calls): `tools/lessons/jet-3d` with the whiteboard on and off; a heart photo with sketch-in and two flows. Live (Haiku lesson + Sonnet modeller, $0.062): "Show me a jet airplane in 3D and what is inside its engine" built an 11-piece airliner with windows, engines, fans, a cabin and an air path; live Haiku heart lesson used three photo flows on its own. Not tried: real mouse drag, scroll, double-click and ×; macOS and Windows; Codex as the modeller. Not committed.
- Usage (owner question: 3D model cost not visible): each picture and 3D model is now logged when its own call ends (before, only when the whole lesson finished, so a stopped lesson lost them), with the model's id and request; Settings › Usage shows 3D models apart (count, cost, output tokens) and no longer counts pictures, photos and models as lessons; the terminal prints a `[cost] 3D model` line. Checked in the Settings panel with a copy of the owner's usage log (7 models, $0.347, 31,646 output tokens).
- Studio lighting for AI-built models (owner request "make it look cooler"): reflections from a built-in studio environment, rim light, soft self-shadows, neutral tone mapping, lit backdrop and floor shadow; no new files or downloads. Checked by replaying the live Sonnet jet (whiteboard on: parts, glow, cut and run, side view) and a molecule and kit card (unchanged). Cost measured in the shot window: render 16 ms against 10 ms a frame (3,046 against 2,031 draw calls); the shot window's frames were about 200 ms apart with or without it. Not checked on a slow GPU, macOS or Windows.
- Fixture: `tools/lessons/jet-3d.pics.json` is generated from `jet-3d.model.txt` (sections split into `{pic:'jet', m3d:true, …}` events after a `head:'m3d'` event).

## 2026-12-05T02:10:03+05:30 — Real pictures from Wikimedia Commons in whiteboard lessons (incomplete: awaiting user verification)

- Added: a `photo id of="human heart diagram" parts="right_atrium,aorta"` line shows a real photo or textbook diagram from Wikimedia Commons, with its author and licence under it, and `show` rings one part at a time while the stickman points ([photo.js](brain/photo.js)). The brain searches Commons, prefers English or language-free files, downloads a ~900 px copy and asks the model once (Haiku at Low, Sonnet at Medium/High) whether it fits and where each part is. Not found: a drawn picture if the slider draws them, else the card goes away. Works at every slider position, in whiteboard lessons only; Settings → Lessons → Real pictures (on by default) turns it off. Lessons replayed from the cache bring their photos back; picture and photo lines that never got an image are no longer cached.
- Decision [D-018](history.md#d-018--real-pictures-from-wikimedia-commons-not-web-image-search): Wikimedia Commons, not Google (licences, no free search API). Desktop prompt `v41`: one photo only for real things whose look teaches (organs, living things, cells, places, artworks); machines and layered things stay 3D; never for ideas. The overlay's CSP now allows `data:` images.
- Fixed during testing: Commons sends 960 px thumbnails when asked for 900, so part boxes are now in the file's real pixels; see-through diagrams reached the model on black (labels unreadable) and are now put on white first; on a photo, `show` revealed every earlier part at once (now only the current ring shows); a canned replay dropped pre-made picture events. Haiku first used a photo in all six lessons, including DNS and the jet engine; after narrowing the rule (`v41`) it used one only for the heart, blood circulation, cell division and photosynthesis, while the jet engine and the Earth built 3D cards and DNS and the CPU used neither.
- Verification (Linux, 2026-12-05): `node --test brain/photo.test.mjs` 8/8 (stand-in fetch and model); snap 8, lessoncheck 7, codex 3, molecule-shape 6, kit3d 7; memory 25, growth 15, threads 17, reader quote, memory wiring, moves; Electron desktop harness PASS. Live photo search on a heart diagram: found on the first try in 3 to 5 s, Haiku $0.0004 (3 of 4 rings right, the right atrium ring took in its label word), Sonnet $0.008 (all 4 usable). Live Haiku benches: 10 of 10 photos found on the first try, $0.0043 for all photo calls. Canned replays with `SHOT_PICS`: a heart lesson ringed four parts in turn with the credit line; the live photosynthesis and cell-division lessons played with no errors (the cell-cycle poster was crowded, so the check now rejects crowded posters; not re-run live since); a drawn picture still builds up in order; AlexNet, whiteboard-off bubble sort, the Circle heart and the 3D Earth unchanged. Not yet tested: the Settings switch by hand, Codex, macOS, a slow or offline network (6 to 9 s timeouts, then the card goes away).

## 2026-12-05T01:23:45+05:30 — 3D cards with three.js: a general card, a building kit, and molecules (incomplete: awaiting user verification)

- Added: 3D cards on the whiteboard, built from data, not code per topic. `model3d jet layout=axis` then `part3d jet fan kind=fan …` lines build a model part by part while the stickman talks; `cut=on` opens casings (a wedge for nested layers), `spin=fan,turbine` runs moving parts, `flow=on colors=…` streams particles through, `explode=on` pulls parts apart, `glow=` lights the part being explained, and labels sit above and below (textbook cutaway style) or down the sides. Kit: [kit3d.js](renderer/engine/kit3d.js) (16 part kinds with everyday aliases; axis, nest, ring, row and free layouts). Card: [card3d.js](renderer/engine/card3d.js) (three.js loaded on first use, flat fallback without WebGL, drag to turn, auto-framing). Molecules (`molecule id name=water`) use the same card through [molecule-shape.js](renderer/engine/molecule-shape.js), with textbook bond angles (26 built-in molecules, or atoms and bonds). Card options also work as their own lines (`cut jet`, `glow target=water.O1`, `angle id=water`), and a bare part name resolves for `send`/`arrow`.
- Decision [D-017](history.md#d-017--threejs-for-3d-cards-inside-the-2d-lesson-one-general-card-and-a-building-kit): three.js (`three` 0.187) is the engine's one dependency; everything else stays 2D. Desktop prompt `v39`: build in 3D when the question is about a physical thing's insides or shape, with a jet engine and an Earth example; never for ideas with no physical object.
- Fixed during testing: action names with digits (`model3d`) were dropped by the script parser (now letters first, digits allowed after); a card brought back in a later scene threw (`alive` setter); the glow tinted a red oxygen orange (now a halo); labels crossed the model and crowded in exploded views; long models filled a third of the card.
- Verification (Linux, 2026-12-05): `node --test` kit3d 7/7, molecule-shape 6/6 (water 104.5°, ammonia 107°, methane 109.5°, CO2/HCN 180°, benzene flat), snap 8, lessoncheck 7, codex 3; memory 25, growth 15, threads 17, reader quote, memory wiring, moves; Electron desktop harness PASS. Canned replays in isolated configs: a jet engine built, cut open, running with flow, glowing and exploded; a nested Earth cut with a wedge; water, methane, benzene and glucose; `SHOT_DRAG=turn3d` turned a card (yaw 1.61 to -0.55); AlexNet, whiteboard-off bubble sort and the Circle heart unchanged. Live Haiku benches ($0.016 in all): after the prompt rule, the jet engine, Earth layers and water lessons built 3D cards and reused them across scenes; CPU, DNS and inflation stayed 2D; a photosynthesis lesson made a small leaf-cell model. The live Earth lesson replayed end to end with no errors. Not yet tested: a real mouse drag, a machine without WebGL, Sonnet/Opus lessons, and curved shapes (I-81).

## 2026-12-05T01:10:00+05:30 — Landing page for sticky.chinmaysingh.me with a heart preview video (incomplete: awaiting user verification)

- Added: [site/](site/README.md), a light-theme, mobile-first landing page (Vite, React, Tailwind v4, shadcn/ui, Motion), ending with both cofounders linked to their GitHub profiles. A "light on tokens" section itemises one lesson (cached instructions, trimmed input, short script output, zero for local animation/voice/replays), with medians from the owner's `usage.jsonl` (Dec 2026: Haiku ≈ 812 output tokens, ≈ $0.001; Sonnet ≈ $0.04). Design spec, mockup and storyboard by Codex in `site/design/`; copy follows the README (in development, no packaged release, Claude Code/Codex CLI, Circle sends only the crop, local voice).
- Added: [tools/capture-heart-video.js](tools/capture-heart-video.js) and [tools/encode-heart-video.sh](tools/encode-heart-video.sh). The real renderer plays a canned Circle lesson over a heart diagram (Wikimedia, ZooFari, CC BY-SA 3.0) opened from a generic search results page: a cursor circles it, Sticky pulses the chambers and runs flows through the vessels while the Kokoro voice speaks; frames and voice are recorded with real timing (60 s, 720p/1080p mp4, webm, captions).
- Changed after a real browser pass (390 px and 1440 px, live deploy): page reordered as promise and demo → how it works → features grid (new) → screenshots → pace → cost → privacy → team; the Claude Code/Codex CLI detail moved from the hero, privacy and cost sections into one FAQ answer. Fixed: hero arrow pointed away from the video; duplicate sound buttons; tab strip cut off on phones; 16 px menu close button; menu links fighting the menu's focus return; long feature cards on phones.
- Added: how-it-works steps now show real frames and short loops cut from the preview video (`site/public/steps/`, reusable `LoopClip` that plays only while visible and shows a still with reduced motion), each with tags for the other cases it covers; a "Who it's for" section (students, developers, professionals, researchers, parents and teachers, curious minds) with an example question each.
- Changed: each of the 8 feature cards now shows a real capture instead of a paragraph: the circle and voice cards loop short clips from the preview video (voice with a "Hear him" toggle), the others are stills of the real renderer with canned content (selected text in the ask box, an attached file, a code card, the follow-up box over a paused lesson, a Hindi lesson) and a PDF-reader frame; text is cut to a title and a few words, and stills open larger in a dialog. Made by [tools/capture-feature-shots.js](tools/capture-feature-shots.js) and [tools/encode-feature-shots.sh](tools/encode-feature-shots.sh).
- Removed (owner, 2026-12-05): the FAQ section and its nav link, kept in code for later. With it, the page no longer says which AI CLI Sticky needs or that there is no packaged release (the hero still says "In development").
- Removed (owner, 2026-12-05): every early-access button (header, hero, footer link, closing section) until there is a sign-up service; the hero's main button is now "See what he can do". The custom domain sticky.chinmaysingh.me is connected (owner) and serves this build. Vaibhav Raghav's name confirmed by the owner.
- Added: favicon set from the site's stickman mark (yellow disc): `favicon.svg`, `favicon.ico`, 32 px PNG, Apple touch icon, 192/512 px icons and `site.webmanifest`; it replaces the purple "S" placeholder.
- Verification (macOS, 2026-12-05): `npm run build` passes; page checked in a 390 px Electron window (no horizontal overflow apart from the scrollable tab strip) and in 1280 px headless Chrome; video frames and audio levels checked. Not verified: owner review, real phones, Safari autoplay.

## 2026-12-05T00:22:00+05:30 — Pre-merge check of the lesson-quality branch before its first push to main

- Result: all automated checks pass; the `lesson-quality` work (I-72 steps 1–5, I-74–I-79, teacher-style voice lines) was committed and merged to `main` at the owner's request ("before this first push onto the main check everything"). Items still marked awaiting user verification keep that status; the push is not a per-item sign-off.
- Verification (Linux, 2026-12-05): `node --test` codex (3), snap (8), lessoncheck (7); memory (25), growth (15), threads (17), reader quote, memory prompt and wiring, `tools/test-moves.mjs`: all pass. `node --check` on every changed script. Electron desktop harness (`tools/test-desktop-design.js`): PASS. Nine isolated `npm run shot` replays with canned scripts and no AI calls (default demo, AlexNet scan and bubble sort with the Whiteboard on, bubble sort with it off, the heart Circle fixture, settings, lessons panel, moves, drag): no renderer errors; frames checked by eye; with the Whiteboard off, board lines logged `whiteboard off: skipped` and the stickman only talked. No live AI call or voice playback was rerun for this check.
- Not included: `renderer/engine/molecule.js` (a 3D molecule card, unfinished and not wired; the owner is deciding between a 2D canvas and three.js).

## 2026-12-04T23:44:06+05:30 — The stickman talks like a teacher when the voice is on (incomplete: awaiting user verification)

- Added: with the voice on, Claude writes a spoken line per bubble (`say … speak="…"`, desktop prompt `v37`, `VOICE: on` in the message): 10 to 25 words of natural speech that lead the eyes ("watch this"), build up with "..." before the key idea, ask and wait, and react; the bubble keeps its short text. Kokoro delivery follows the mood (speed 0.9 to 1.06, a beat before "aha", pauses at "..." and after questions). `lessoncheck` reports `spoken` (share of the stickman's says with a spoken line); the bench has `--voice`.
- Dropped (owner, 2026-12-04): a Chatterbox trial for emotional speech. Its English model is about 3.2 GB (plus ~1.5 GB of PyTorch), against Kokoro's 326 MB; the owner stopped the download before any audio was made, and the test script, environment and downloaded files were deleted. Real emotion would need a much smaller local model or an optional cloud voice.
- Verification (Linux, 2026-12-04): live Haiku bench with `--voice` (heart, compound-interest; $0.003, 1,603 output tokens for both): every bubble got a spoken line, numbers spelled out, "Here's the trick..." build-ups and "See how…?" questions. Before/after audio of the compound-interest lesson rendered with the app's Kokoro model and timing rules (`shots/voice-demo/`). Lesson checker (7) passed. Not verified: the owner's listening judgement; in-app playback with the new lines; Medium/High models.

## 2026-12-04T23:31:10+05:30 — Circle marks and flows snap onto the real words, parts and vessels (incomplete: awaiting user verification)

- Added (I-79): [brain/snap.js](brain/snap.js). As each Circle line streams in, `mark` boxes are reframed to the objects they mostly cover (whole letters, a chamber with its outline), short text boxes grow along their line to finish a cut-off word, and `flow`/open `draw` paths slide onto the middle of the stroke they follow (steps confirmed by their neighbours). Runs on the user's computer on the crop's raw pixels (`prepareShot` returns `pixels`; only the JPEG goes to the provider); no AI call. Snapped lines are what play and what is cached.
- Verification (Linux, 2026-12-04): `node --test brain/snap.test.mjs` 8 passing (cut/loose/nested boxes, a busy area left alone, a curved vessel, soft-edged letters, line rewriting, speed: worst-case large box ~75 ms). Heart fixture, the earlier live Sonnet script pushed 8–14 px off on purpose: all 4 chamber boxes and the 4 vessel flows returned to the chamber edges and vessel centres (within ~2 px); flows through solid chamber fills and the over-large pulse box were left as written. Anti-aliased page text (12 cases: cut short, too wide, shifted): all 12 snapped to the word. Inside Electron, the crop's pixels matched the PNG and snapping the 25-line script took 62 ms. Before/after replay compared visually. Not verified: real websites and photos, macOS/Windows bitmap order (only colour distances are used, so channel order does not matter).

## 2026-12-04T23:01:50+05:30 — Whiteboard off opens nothing; Circle animates the page with flows and pulses (incomplete: awaiting user verification)

- Changed (I-78, [D-016](history.md)): with the Whiteboard switch off, board things (icons, titles, rows, tokens…) are skipped instead of opening the bare drawing area, `board` does nothing, and no generated pictures are requested. Desktop prompt `v36`: a whiteboard-off how-question is a short story with moods and a step note card. The tap menu (I-74) is limited to whiteboard lessons.
- Added: `flow` (arrowheads gliding along a path through the real vessel, wire or line, with a bright band in the dim) and `mark style=pulse` (throbbing rings), and `color=` on marks and flows. The Circle prompt teaches them with a heart example; labels are capped at 6. Flow labels sit by the path's middle; mark labels now avoid the stickman's speech bubble area.
- Verification (Linux, 2026-12-04): canned heart script on a generated heart-diagram fixture with the Whiteboard off (no AI call): no board appeared, the test `title` and `icon` lines were skipped with warnings, the four flows animated inside the vessels with labels, the heart pulsed, the dim kept bright bands along the flows. One live Circle ("how does the heart work?", Sonnet, isolated `XDG_CONFIG_HOME`, $0.054): no board and no picture; it used a pulsing heart, six coloured flows through the vessels and chambers, four numbered chamber marks, a voiced doubt and moods curious, confused, aha, surprised, happy; 9 labels crowded the margin (cap added afterwards, not re-run). Lesson checker (6), memory (25), motion and desktop renderer harness passed. Not verified: real websites with real photos/drawings (flow accuracy on thin vessels), macOS/Windows.

## 2026-12-04T21:08:12+05:30 — Circle explains on the page; pictures no longer hide notes and arrows; the stickman shows feelings and plays a part (incomplete: awaiting user verification)

- Fixed (I-76): pictures were HTML above the canvas and hid notes, mark labels, arrows and speech bubbles. They now render in a layer under the canvas (`#pics-under`); the stage cuts a window in the dim and board paper where a picture is (`Stage.cutPicWindows`). Code cards stay above (they have buttons). The sentence highlighter no longer paints over pictures.
- Fixed (I-76): a cached lesson's picture parts could be lost or applied to the previous lesson's picture of the same id when they arrived while that lesson was ending (`ScreenRunner.newPictureStream`).
- Changed (D-015): Circle explains on the page unless the Whiteboard switch is on. `picture`/`show` no longer open a board: the picture is a smaller card placed beside the stickman, clear of the circle and marks. Circle prompt: walk through the circled thing with numbered marks, arrows between marks and drawn paths/outlines; never a picture for a circled diagram, chart or photo. Circle prompt hash changed (`s1-c7a6bb32`).
- Improved (I-77): Circle mark labels go in the margin on the mark's own side and avoid the stickman.
- Added (I-72 step 5): desktop prompt `v35`: clear by default (plain words, a new term with its meaning, one idea per bubble) and "me is a character": moods as feelings change (at least 3), play a part in the story, say the user's likely doubt aloud. `lessoncheck` reports `moods` and `meActs` (not scored); the bench shows both.
- Verification (Linux, 2026-12-04, Electron 45.5.0): a scratch renderer harness streamed fake lessons with pictures (no AI call): quick mode showed note card, picture and bubble together; board mode showed the picture through the paper; the owner's cached n8n Circle lesson kept the stickman by the marks with the picture as a side card. Live Haiku bench (dns, heart, compound-interest, french-revolution, vaccine; $0.004): mean score 91, mean moods 1.8 (past cached lessons: about 0.1), stickman acting in 2 of 5 (carried the $100 to the bank; carried the vaccine piece to the body); dns had no moods; Haiku did not use the doubt rule; two lessons rebuilt an object. Live Circle on a generated test flowchart with "how does this work?" (Sonnet, isolated `XDG_CONFIG_HOME`): first run walked the diagram on the page with numbered marks, arrows, a traced reply path and a voiced doubt, but drew a duplicate picture ($0.052 + $0.034); after the picture rule, the second run drew none ($0.052) and labels sat beside their marks. Lesson checker (6), memory (25), motion and desktop renderer harness passed. Not verified: Circle on a real website with a real mouse circle; macOS/Windows.

## 2026-12-04T20:29:58+05:30 — Tap a board thing to see it again or have it explained; Circle it no longer asks to share the screen (incomplete: awaiting user verification)

- Added (I-74): during a lesson, a tap on a board thing pauses it and opens a menu ([partmenu.js](renderer/partmenu.js)). "Show me again, slowly" replays that thing's scene at 60% speed with a close-up, first rebuilding things it uses from earlier scenes (no AI call). "Explain this part" sends only that thing's script lines (clipped in `main.js`) to a separate brain, so the lesson's stream continues; the answer streams in as a detour. Both put the board aside, play on a clean board, restore it, and resume ([screen.js](renderer/screen.js) `requestPart`/`detourBoard`; step history and `thingAt`/`partSteps` in [runner.js](renderer/engine/runner.js)). Test hook: `SHOT_PART="again:<id>@<ms>"` or `explain:…`.
- Fixed (I-75): Circle it on GNOME ran the screenshot portal with PATH's `python3`; with the repo's `myenv` active that Python lacks `gi`, so the portal failed and Electron's screen cast asked to "Share screen" each time. It now runs `/usr/bin/python3`.
- Verification (Linux, 2026-12-04, Electron 45.5.0): replayed the canned AlexNet lesson with `SHOT_PART=again:fmap@30000`: the scan replayed slowly with the photo and filter rebuilt, the board came back, and the lesson finished. The first run exposed a bug (history cleared before the replay read it), fixed. `SHOT_PART=explain:fmap@30000` on Haiku: one call, $0.0004, first line 1.53 s, an 8-line scene re-running the scan with captions, then the board restored. The answer called the edges "bright-to-dark" where this filter marks dark-to-bright (model accuracy). A direct portal call with the system Python returned success without a dialog. Lesson checker, memory, motion and desktop renderer harness tests passed. Not verified: a real mouse tap (the test hook calls the same function), macOS/Windows click-through, Circle it in the app after the portal fix.

## 2026-12-04T19:27:42+05:30 — Lesson quality checker, 30-question bench, `scan`/`reduce` grid operations, one-world lesson rules, and compare/swap step tracing (incomplete: awaiting user verification)

- Context: a tester found an AlexNet lesson was "small text and normal images" (I-72). Cached AlexNet lessons had 8–13 bubbles, 5–12 static picture reveals, and at most one `send`; the mechanism was never shown.
- Added: [lessoncheck.js](brain/lessoncheck.js) scores a whiteboard script with no AI call (talk vs change lines per scene, still scenes, rebuilt objects such as `photo2`, picture-heavy lessons). Every real board lesson now logs a `check` summary in `usage.jsonl`. [lesson-bench.js](tools/lesson-bench.js) scores a cache folder or a script, or runs the 30 varied questions in [lesson-bench.json](tools/lesson-bench.json) through the real brain in a throwaway data folder.
- Added: `scan` (a window slides over a grid; with a filter it multiplies and adds, and each result flies into a new grid that fills cell by cell; the first two stops are slow, with the sum written out) and `reduce` (pooling: each block becomes one cell, the winner ringed). Grids, bar charts and tables now return by id after a title clears the board, like icons. Desktop prompt `v32` lists both actions and asks for them when the idea is a computation on numbers (about +180 prompt tokens). Circle inherits both (its version hash changes automatically); the reader (`r5`) and reader-chat (`c5`) prompts share the action list, so they gain the two actions but not the rule. Canned lesson: [alexnet-scan.txt](tools/lessons/alexnet-scan.txt).
- Live bench (Claude Low/Haiku, 5 questions, $0.004 total, median first line 1.55 s, mean score 80): Haiku used `scan`/`reduce` in both calculation questions (AlexNet, image blur) and in none of the others. Fixed from that run: Haiku copied the word `grid` from the syntax line (`v31`), so the blur scan was skipped; the syntax now names every key (`v32`), and the engine scans the `with=` grid as a blur when no source grid exists. Haiku also wrote each scan twice (alone, then as a caption's `+` line); a repeated identical scan now only pulses the existing result. Replaying the live blur script showed the new grid's wide label over the source grid and the sum line over its bottom row: grid bounds now include label width, and the sum line sits under both grids ("avg of these 9 = 0.54" for windows over 4 cells).
- Step 3 (desktop prompt `v33`, about +120 tokens): one world per lesson (an id keeps its thing all lesson and comes back when used; never copies like `photo2`), at most 3 say/think per scene, no set-up-only scenes, grids bigger than the filter, and "proper/technical" requests get the real mechanism and terms. The DNS example no longer recreates the laptop each scene; replaying it in the renderer showed the laptop revived in scenes 2 and 3.
- Same 10 questions on Claude Low/Haiku, before (`v32`) → after (`v33`): mean score 83 → 87; lessons with rebuilt objects 6 → 0; bubbles per lesson 7.1 → 6.3; output tokens 6,738 → 5,905; cost $0.005 → $0.006; median first line 1.60 → 1.45 s. Still scenes did not improve (8 of 38 → 9 of 42 scenes). Bubble sort scored 54: Haiku wrote an unsupported `swap` action and wrong card ids, so nothing moved (needs the planned step tracer). One run per prompt; scores vary between runs.
- Step 4 start (desktop prompt `v34`): `compare` and `swap` on row cards (slot names stay with positions), `set` on a row id updates every card, a revived row card brings its whole row back, and bare `id2`-style names map to the last row's cards. Canned [bubble-sort.txt](tools/lessons/bubble-sort.txt) replayed correctly (5,1,4,2 → 1,2,4,5). Live Haiku on 3 algorithm questions ($0.003): bubble sort now uses compare/swap (score 54 → 66; it skips some comparisons) and its `set` on the row, unsupported in that run, was added and replayed; binary search (64) and recursion (64) used neither and need pointer and call-stack actions.
- Baseline (free, user's cache, 63 board lessons): mean score 76; 19 lessons rebuild objects across scenes. The four AlexNet lessons scored 58–92.
- Verification (Linux, 2026-12-04, Electron 45.5.0, Node 24.22.2): `node --test brain/lessoncheck.test.mjs` (5 passed), `node brain/memory.test.mjs` (25 passed). Replayed the canned AlexNet lesson through the real renderer three times with `SHOT_SCRIPT` and inspected frames: the window, filter multipliers, flying results, sum line, pool ring and revived grids render; computed values match a hand calculation. Not verified: a live lesson using `scan`/`reduce`, a live bench run (costs usage), or user review.
- Branch: `lesson-quality` (made from the `codex-streaming` working tree, whose uncommitted changes it still carries); not committed.

## 2026-12-04T13:23:03+05:30 — Fix blank Quick lessons, expert jargon on simple questions, and late voice (incomplete: awaiting user verification)

- Changed: `draw` with icon arguments now draws the icon (I-68); a typed question picks its domain on one keyword, and "simple/plain/like I'm 5" in the question lowers the level for that request (I-69); speech is made and played phrase by phrase with silence trimmed (I-70).
- Verification (Linux, 2026-12-04, Electron 45.5.0, Node 24.22.2): replayed the user's two cached vaccine scripts through the real renderer full-screen in Quick mode (no AI calls): the first now shows its pathogen and vaccine icons at 2.5 s instead of nothing for 15 s. On a copy of the real profile, both vaccine questions select `domain=health level=learning` (was `general`/expert). Muted replay with the real Kokoro worker and voice `bm_fable`: first speech 858→482 ms and 1380→397 ms after the bubble on two cached replies. Memory (25, incl. 2 new), growth, threads, codex, quote, memory-prompt/wiring and moves tests passed; `tools/test-desktop-design.js` passed 8 consecutive runs after 2 timing failures under load (I-71). Not verified: a live lesson or the voice heard by the user.
- Branch: working tree of `codex-streaming` (files separate from the Codex work); not committed.

## 2026-12-04T12:14:11+05:30 — Audited Sticky for a 2027 pilot

- Result: recommended a one-platform pilot for adult programming learners centered on Circle, source-grounded explanations, and short practice checks. Compared the public Sticky repository with live tutoring, desktop companion, and code visualization products. Findings are tracked in [issues](issues.md) as I-62 through I-64.
- Verification (Linux, Xvfb, Node 24.22.2, Electron 45.5.0): audited the working tree on `codex-streaming` at `6200dc3`, including uncommitted streaming code. Node tests, memory prompt and wiring checks, motion checks, and the Electron desktop renderer harness passed. Normal app launch, onboarding Skip persistence, and both installed-provider status checks passed. A sample PDF replay showed the follow-up detour and return to the lesson. The DNS whiteboard moved, resized, and reset. Renderer diagnostics reported overlaps during the whiteboard and Circle runs.
- Two uncached Low-effort Codex App Server Circle runs used the synthetic coding fixture and separate test profiles. The first playable line arrived in 4.47 s and 5.44 s, and generation finished in 6.51 s and 7.62 s. The first answer accepted an unsupported premise about a running total. The second correctly explained `XC = 100 − 10 = 90` and rendered a mark. These are two samples, and the synthetic capture bypassed OS permissions and real input.
- Dependency install passed with `npm ci` on npm 11.19.1. The fresh Electron binary download did not complete during the check. Launch with the freshly installed dependencies and the existing Electron 45.5.0 binary passed. `npm audit` flagged four high-severity package entries. Live Claude generation, voice playback, real capture permissions, and Windows/macOS were outside this run. User verification and commit pending.

## 2026-12-02T17:08:56+05:30 — Measured a transformer lesson with built-in drawing

- Result: a Medium Codex whiteboard lesson for “How do transformers work in AI?” used built-in actions only. The test disabled generated pictures in memory without changing the app's picture policy.
- Verification (Linux, 2026-12-02, Codex CLI 0.169.0): one prewarmed App Server run with an empty Sticky cache produced 51 parsed lines in 18.73 s. The first speech line arrived at 7.22 s. Usage was 11,631 input tokens (9,984 provider-cached) and 948 output tokens. The earlier compact-SVG run on the same question logged 18,280 combined input and 3,595 combined output tokens over two requests, plus 56.51 s from submission to completion. Output was checked at the line parser. Desktop playback was outside this check.
- Finding: the usage summary counts picture requests as lessons. See I-61.
- Follow-up (Linux, 2026-12-02, Codex CLI 0.169.0): the same topic at Medium with an explicit original-sketch constraint produced 23 coordinate-based `draw` commands in 40 parsed lines without an illustrator request. It logged 11,722 input tokens (9,984 provider-cached) and 1,564 output tokens. The first stroke command arrived at 16.66 s, first speech at 18.12 s, and completion at 29.92 s. The existing renderer reveals strokes progressively. Hand tracing was not implemented or timed.

## 2026-12-02T17:04:16+05:30 — Faster Medium Codex diagrams

Status: implemented, awaiting user verification.

- Changed: Medium Codex uses a compact SVG prompt at the same effort and opens the lesson with built-in visual steps ahead of the first generated diagram reveal.
- Verification (Linux, 2026-12-02, Codex CLI 0.169.0): on one uncached transformer lesson per configuration, illustration time fell from 72.0 to 43.7 s and full request time fell from 77.0 to 56.5 s. First speech line delivery went from 6.3 to 14.3 s. Both runs emitted all four requested diagram parts. A compact-only trial completed in 50.7 s but put the first speech after a diagram reveal, which could stall playback until the first part arrived at 39.2 s. Kept the early lesson opening. Timing was measured at the Brain and line parser.
- Reference: I-60. Commit pending user verification.

## 2026-12-02T16:51:44+05:30 — Codex lesson streaming

Status: implemented, awaiting user verification.

- Changed: Codex prewarms App Server when the ask box opens and sends streaming answer text to the existing lesson player. Incompatible setups use the existing CLI transport.
- Verification (Linux, 2026-12-02, Codex CLI 0.169.0): live text and image input passed. Mock checks confirmed legacy fallback and active cancellation without resubmission. The Brain forwarded live lesson lines at 5.2 s and ended the request at 8.1 s. On one matched Low-tier text prompt, the first playable line arrived at 3.8 s with prewarmed App Server, 5.5 s with cold Codex exec, and 1.9 s with cold Claude Haiku. Node streaming and memory/growth/thread regression checks passed. Desktop playback and macOS still await verification.
- Decision: [D-014](history.md#d-014--stream-codex-lessons-through-app-server). Commit pending user verification.
- Follow-up benchmark (Linux, 2026-12-02, Codex CLI 0.169.0): three live Low-effort text questions used App Server with about 1.8 s of prewarm and separate empty Sticky caches. First parsed lesson line / request completion: DNS 2.40 / 3.37 s, rainbows 3.00 / 8.80 s, TCP handshake 2.76 / 6.74 s. First speech lines arrived in 2.40, 4.48, and 3.85 s respectively. Timed via the Brain and renderer line parser.

## 2026-12-02 — Model slider, whiteboard only on request, movable board; merged with the remote main (incomplete: awaiting user verification)

- Changed: ask box Whiteboard toggle and Low/Medium/High model slider (replaces Auto · Quick · Whiteboard) inside the redesigned composer card; the tier is used for everything (no forced Sonnet for circles); drawings come on the bare dimmed screen when the whiteboard is off (prompt v30); own pictures by tier; movable/resizable whiteboard (`renderer/boardhandles.js`, `board` setting). The slider shows effort names with Codex.
- Merge: branch `model-slider-board` (`76a74f9`) merged with remote `main` (settings tabs, ask-box redesign, docs rewrite, provider choice) on branch `merge-remote-main`. Conflicts resolved by keeping the remote layouts and putting the toggle and slider where the answer switch was; settings cards renamed Model / Answers.
- Verification (Ubuntu, 2026-12-02): before the merge, frame captures of board move/resize (`SHOT_DEMO=dns SHOT_BOARD_MOVE=1`), quick mode, live Haiku/Sonnet/Opus runs, unit tests and `tools/test-desktop-design.js`. After the merge: see the merge commit. Not tried by hand.

## 2026-12-02 — AI provider choice and one-click install (incomplete: awaiting user verification)

- Changed: Settings → AI tab lists Claude Code and Codex with installed / logged-in state, Install and Log in buttons, and a "Use this" choice; `provider` setting; Codex adapter; provider-aware error messages and cache keys.
- Verification (macOS, 2026-12-02): syntax checks pass; provider detection finds both installed CLIs; a live Claude request through the new router succeeded; the Codex request reached Codex and returned its error (spend cap), confirming spawn and error handling. Not verified: a successful Codex answer, the install and login buttons, the new tab on screen (I-58).
- Decision: [D-013](history.md#d-013--selectable-cli-provider-claude-code-or-codex-with-one-click-install). Branch `ai-providers`, not committed.

## 2026-12-02T15:38:34+05:30 — Documentation rewrite

Status: user accepted the result and requested merge to main at 2026-12-02T15:40:24+05:30.

- Changed: replaced the monolithic agent diary with a concise guide and task-specific documentation; rewrote README with real renderer images; extracted major decisions; corrected stale issue references and preserved unfinished work in the tracker.
- Rules: agent-first plain English, Diátaxis structure, evidence labels, selective history reading, timestamped task records, and documentation plus local commit after user verification. Push and merge remain explicit requests.
- Verification: source inspection against `37bb0fa` and the working tree on macOS, 2026-12-02; thread tests (17 passed), PDF quote checks passed. The isolated Electron capture completed successfully; all three PNGs were visually inspected. All 143 local file/heading links passed a repository check; `git diff --check` and `node --check tools/capture-docs.js` passed. No live Claude calls were made. npm config and Node module-format warnings are tracked as I-47 and I-57. Existing ask-box implementation edits remain unrelated and unstaged.
- Decisions: [documentation workflow](history.md#d-012--agent-first-documentation-and-user-verified-commits); [future app control](history.md#d-011--general-app-control-is-a-future-capability).
- Reference: branch `docs-update`; implementation commit `1c1a37b`. I-46 is fixed.

## 2026-12-02 — Settings and voice download status

Historical import; exact completion time and user verification not recorded in the old docs. Git confirms merge `37bb0fa`, implementation `902d3a5`.

- Changed: wider tabbed Settings, collapsed voice picker, download status, ask-box settings button.
- Verification: implementation/Git inspection during documentation rewrite; no new full interaction test claimed.

## 2026-12-02 — Local speech and voice picker

Historical import; exact time not recorded. Merged in `91d213d` and `89a339f`.

- Changed: local Kokoro speech, worker prefetch, English voice choices and samples.
- Verification: earlier Ubuntu capture/live-call notes; owner reported speech worked well. This does not verify every voice or platform.
- Decision: [D-010](history.md#d-010--local-opt-in-voice-with-a-voice-picker).

## 2026-12-01 — Circle, quick answers, threads, and code cards

Historical import; exact time not recorded. Merged 2026-12-02 in `2ef677c`.

- Changed: removed extension/page mode; crop-only Circle input; optional board; concise notes; follow-up threads; code cards; click lifts dim; tap pauses to ask.
- Verification: earlier Ubuntu fixture scenarios and cached replays; board overlap work and human/platform checks remain open.
- Decisions: [D-008](history.md#d-008--desktop-circle-replaces-the-browser-extension), [D-009](history.md#d-009--quick-answers-threads-and-follow-ups).

## 2026-11-30 — Companion moves, throwing, and visiting friend

Historical import; exact time not recorded. Merged in `d604f4c`.

- Changed: motion library and props, rigid throwing, resting spot, size control, My lessons, one visiting friend with eight games. Removed rejected mouse fights, ragdolls, sounds/music, scenery, tricks, and fun-menu behavior.
- Verification: historical motion-math checks and Ubuntu captures; macOS climbing remains unverified.
- Decision: [D-007](history.md#d-007--companion-motion-and-feature-removals).

## 2026-11-28–29 — Reader, learner memory, growth, recipes, and appearance

Historical import; exact times not recorded. Detailed implementation chronology remains in Git (`git show 37bb0fa:AGENTS.md`).

- Changed: PDF reader and detour chat, per-domain learner levels, visible memory updates, separate outcome-driven growth, batched reusable moves, data recipes, optional colour pictures, prewarming and Settings.
- Verification: old unit checks, live calls, and frame captures; human verification incomplete. See [evidence table](docs/how-to/testing.md#evidence-and-known-gaps).
- Decisions: [engine/data](history.md#d-003--keep-the-action-engine-grow-through-data), [line icons](history.md#d-004--line-icons-by-default-colour-pictures-optional), [reader](history.md#d-005--own-the-pdf-surface-and-resume-after-doubts), [knowledge/depth/growth](history.md#d-006--separate-knowledge-level-lesson-depth-and-growth).

## 2026-11-27 — Initial overlay and generation pipeline

Historical import; exact time not recorded.

- Changed: original procedural character, Electron overlay, demos, compact streaming scripts, Claude CLI adapter, caching, selection/file/URL inputs, and initial layout fixes.
- Verification: historical Ubuntu owner usage and captures; later behavior and verification supersede the initial snapshot.
- Decisions: [Electron/live character](history.md#d-001--electron-overlay-and-an-original-procedural-character), [runtime provider](history.md#d-002--claude-cli-only-at-runtime).
