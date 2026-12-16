# Glide to ask: working tracker

Live record of the glide-to-ask work: decisions, build status, tests, open questions. Update it in the same task as the work. Nothing here is shipped behavior yet; Circle it is unchanged.

Last updated: 2026-12-07. Branch: `glide-ask`. **Phase 0 and Phase 1 (glide to explain, in the app) done and owner-verified on Linux. Guidance (steps 2 to 4 below) built and owner-verified on Linux.**

## The idea

Hold the talk key (Ctrl+Alt+V), glide the cursor over what you mean, say the question, let go. A glowing trail follows the cursor while the key is held. Sticky crops the box round the trail (plus padding) from a local screenshot and sends only that, like a Circle crop. It replaces drawing a circle: no loop to draw, and nothing stays on screen afterwards (I-141). A "how do I…" question is meant to send the window being used instead (guidance), never the whole screen by default.

## Owner decisions (2026-12-07)

| Topic | Decision |
|---|---|
| Gesture | Hold key + glide replaces drawing a circle |
| What is sent (explain) | Only the glided part: the trail's bounding box plus padding, like a Circle crop |
| Crop box | Never shown to the user; it only decides the crop |
| Trail look | Glowing trail whose tail fades out behind the cursor (owner's reference picture) |
| Guidance ("how do I…") | Send the window in use, not the whole screen |
| Snapping to blocks, local OCR | Not now (fragile, little token saving); revisit only if real misses demand it. A browser extension is the stronger fix for web pages if needed |

## Open

| Question | Proposal |
|---|---|
| Explain vs guide | Decide from the words ("how do I", "guide me", "where do I click" → guide); "guide me" or Esc to correct. Since 2026-12-12 (I-244): only the card's Guide button or "guide me", "walk me through", "take me to", "navigate to" |
| Whole screen | Opt-in Settings switch, off by default; would need a history entry (changes the "never the full screen" rule) |
| Circle it | Keep alongside glide for now |
| Trail in the screenshot | The screenshot finishes ~0.7 s after the key goes down, so the start of the live glow can be in it; the trail is drawn on the sent image anyway. Check whether it matters |
| Window capture on Wayland | Untested (guidance only): pick the window once via the screen-share portal |

## Phase 0 results (Linux, Ubuntu GNOME Wayland, Sticky on XWayland, 2026-12-07)

Tool: `tools/spike-glide.js` with `tools/spike-glide.html`, a standalone overlay (not the app; removed 2026-12-16, recoverable from Git history). Real input by the owner; nothing sent anywhere.

Run: `ELECTRON_OZONE_PLATFORM_HINT=x11 env -u ELECTRON_RUN_AS_NODE npx electron tools/spike-glide.js --ozone-platform=x11 --no-sandbox` (quit Sticky first; `--no-sandbox` only where the agent shell needs it). Output: `glide-N.png` and `glide-N.json` in `SPIKE_OUT`.

- The hold key works through the GlobalShortcuts portal, as in hold-to-talk.
- Run 1 (4 glides): with the overlay's input shape made full-screen while the key is held, its own `pointermove` events started 644–687 ms after the key went down, so the first part of a glide was lost (glide 1: overlay span 451×580 px against 874×933 px polled). `screen.getCursorScreenPoint()` polled every 16 ms had its first point at 26–29 ms and covered the whole glide.
- Run 2 (3 glides, polling as the source, main streams points to the overlay): first point at 27 ms every time; crops covered the full glide.
- Local screenshot through the GNOME portal: 708–762 ms, taken as the key goes down.
- Crops with 48 px padding, capped at 1280 px: about 490–1,700 image tokens (width × height / 750) depending on glide size.
- Owner checked the glowing, fading trail live and said it works (2026-12-07).

## Phase 1: glide in the app (owner-verified on Linux, 2026-12-07)

- [main.js](../../main.js) `startGlideWatch` / `stopGlideWatch`: while the talk key is held, the cursor is polled every 16 ms and sent to the overlay (`glide`, [preload.js](../../preload.js) `onGlide`).
- [renderer/glide.js](../../renderer/glide.js): draws the glowing trail with the fading tail; on release `glideArea` decides whether the hold was a glide (at least 80 px travelled and 40 px on one side) and returns the trail's box padded by 48 px. While it draws, the overlay covers the screen (`glide.busy()` in `stage.extraScreenRects`), so clicks during a glide do not reach the app below.
- [renderer/app.js](../../renderer/app.js): the glide listener runs before hold-to-talk's and only starts when `talk.canListen()`. On release the screen is taken (`grabScreen`, the overlay hidden for it, so neither the trail nor the stickman is in it) and Claude is prewarmed. When the words arrive (`heardQuestion`) the glided part is asked like a Circle crop (`sendExplain({ question, screen: { area } })`, main's `explainScreen` and `prepareShot` unchanged). Nothing said or not understood: the glided part is explained without words (`onMiss` in [renderer/talk.js](../../renderer/talk.js)). A glide left waiting over 45 s is dropped.
- The lesson's `circ` mark has the new style `glide` ([renderer/screen.js](../../renderer/screen.js)): never drawn, no click strips; the dim lights it fully with a soft ~36 px fade at the rim ([stage.js](../../renderer/engine/stage.js)) instead of an outline. Replays keep the style.
- Test hook: `SHOT_GLIDE="x,y,w,h"` with `SHOT_SCRIPT` (or `tools/visual-run.py … --glide`) zigzags a fake glide for 1.5 s, then replays the lesson on the glided part with no AI call.

Checks (Linux, 2026-12-07, agent): `node --test renderer/glide.test.mjs` (3 pass) plus pass-through, talkkey, snap, voice and lineformat tests (25 pass); `python3 tools/visual-run.py blog-1 "530,100,860,540" tools/lessons/visual-light.txt glide-light --glide`: the trail draws, test area matches the request exactly, dim alpha 0 inside the glided part and 115 outside, marks, labels and pointing on it, no outline; the same replay as a Circle still runs, no errors in either log. Not checked: a live glide with the real key, microphone and Claude.

Owner's first live try (Linux Wayland, 2026-12-07): the glide was sent (usage log: a 833×645 crop, Haiku) and the lesson played, but Esc did not stop it and the chat bar took no typing (I-142: the glided app kept the keyboard). Fixed: `askGlide` focuses the overlay, as Circle does; a click in the chat's text field asks for window focus. `tools/test-desktop-design.js` fails at "circle from the chat" with and without these changes (checked by stashing them), so that failure predates this work. Owner re-tested after the fix (2026-12-07): glide, Esc and chat typing work.

Known gaps: the chat bar labels a wordless glide "Explain the circled part"; the trail does not yet "flow into the stickman"; a whole-screen or window option and guidance are not built.

Change 2026-12-07 (owner, I-143): a glide happens only while the mouse or trackpad button is held down as well as the talk key; just moving the mouse while asking never glides and takes no screenshot. While the key is held the overlay takes the mouse (full-screen hit rect), so the press and drag do not select text or drag things in the app below; the press is read in the overlay's capture phase (main cannot see buttons on Wayland), points still come from main's 16 ms polling. A new press in the same hold starts the glide again. A first try (count only loops, hide the glow until the cursor turned) was dropped for this: the owner still saw glow on small moves.

## Guidance, step 1: one window on GNOME Wayland (spike, 2026-12-07)

Tool: `tools/spike-window.py` (removed 2026-12-16, recoverable from Git history; system `/usr/bin/python3`, not myenv): ScreenCast portal (v5) with `types=WINDOW`, `cursor_mode=hidden`, `persist_mode=2`; frames from the PipeWire stream through GStreamer `pipewiresrc` → `appsink`. Nothing sent anywhere. Owner picked a maximized browser window.

- Run 1: GNOME's picker; only that window in the frames (1920×1200, no top bar, no other app). First frame 40 ms after start, then 6–11 ms each. A restore token came back.
- Run 2 (`--restore`): **no picker** (Start answered in 0.03 s), same window. Frames changed when the owner used the window (whole-window differences between frames 0→1 and 2→3).
- PipeWire only sends a frame when the window changes: the 5th pull got none within 5 s. The app must keep the last frame instead of waiting for a new one.
- Position on screen is not reported (only size), so pointing at a spot in that window needs the window's place on the overlay: open question (match the window frame against a local full screenshot, or ask the user to glide over it once).

## Decision (approved by the owner 2026-12-07): guidance sends one window

Guidance ("how do I…", "guide me", "where do I click") sends a picture of the one window the user picked, at each step; never the whole screen and never other windows. The window is picked once in GNOME's (or the OS's) share dialog and remembered until the user revokes it. It is visible while guiding ("Guiding · step n · Esc to stop"). It changes the product rule "send only the selected region": the selected region becomes a selected window. Recorded as [D-030](../../history.md#d-030--guidance-sends-only-the-one-window-the-user-picked); AGENTS.md, the architecture doc and the landing page were updated.

## Guidance, step 2: built (owner-verified on Linux, 2026-12-07)

How it runs: the card's **Guide** button (then type the goal), or typing or saying "guide me…", "walk me through…", "take me to…" or "navigate to…" with nothing attached, starts guidance instead of a lesson ([renderer/guide.js](../../renderer/guide.js) `wantsGuide`). Until 2026-12-12 "how do I…", "how can I…", "how to…" and "where do I click" started it too; "how can i solve it" about a screenshot then opened the share dialog, so these are answered now (I-244).

- Window: [brain/windowcast.js](../../brain/windowcast.js) runs [brain/windowcast.py](../../brain/windowcast.py) with the system Python; the first time GNOME's picker opens, later the choice is restored from `guide-window` (0600) in the app's data folder. It keeps a reference to the last frame and reports real changes from a grid of block averages ([brain/changegrid.py](../../brain/changegrid.py), see step 3 below).
- Place: [brain/winlocate.js](../../brain/winlocate.js) finds the window frame on the local screenshot taken when the key went down (coarse block search, then ±8 px). No match: guidance ends with a message. The window is assumed not to move afterwards.
- Step: [brain/guidance.js](../../brain/guidance.js) sends the window picture (at most 1280 px, JPEG 80) with [brain/guide.js](../../brain/guide.js)'s one-line prompt (`g2`), always on Sonnet (`smart`, see step 3). Replies: `step` (box to tap), `type`, `private` (no box; passwords, OTPs, card, UPI, bank), `done`, `lost`; `plan="a|b|c"` on the first step. Never presses pay, place order, delete or send.
- Next step: [brain/guidewait.js](../../brain/guidewait.js) (step 3 below). `private` waits for "done"/"next" or the Next button. Next with no change asks again marked "same screen". Ends after 25 steps or 5 minutes idle.
- Overlay: a badge at the top ("Step n: …", the plan, Next, ✕), a soft glowing highlight on the target (ScreenMark style `spot`: warm fill, breathing edge, two ripples when it appears; never takes a click), the stickman runs beside it and points. The highlight goes on a scroll or a page change, on a change at or near it, and while the next step is being worked out (`moved`, `thinking`); it comes back if the change goes back (`restore`, a hover). "stop", ✕ or Esc ends it. Usage is logged as kind `guide`.

Checks (Linux, 2026-12-07, agent only, zero AI calls): unit tests [brain/guide.test.mjs](../../brain/guide.test.mjs), [brain/winlocate.test.mjs](../../brain/winlocate.test.mjs), [renderer/guide.test.mjs](../../renderer/guide.test.mjs) and the earlier ones (49 pass); canned run with `SHOT_GUIDE` over `blog-1` ([tools/lessons/guide-demo.txt](../../tools/lessons/guide-demo.txt)): badge, plan, ring and the stickman pointing beside each target, no errors; glide and circle replays unchanged. Not tested: a live guided task, the real portal inside the app, macOS, Windows, multi-monitor.

Known gaps: the badge text changes before the stickman finishes the previous step; a wordless glide is labelled "circled part" in the chat; the trail does not flow into the stickman; Esc may not reach Sticky after a click in another app (I-14; ✕ or saying "stop" work); Linux only.

Owner's first live tries (2026-12-07, I-145): "I couldn't see the window", no share dialog. Agent runs of the helper (terminal and inside Electron) shared the remembered window fine; it was 1920×1200 (the whole screen size, so probably not the browser) and was not visible on screen. The owner's tries were typed in the chat, which went as ordinary questions: typed requests were not checked for guidance (fixed: `askNew` in [renderer/app.js](../../renderer/app.js)). Next try (typed): the picker showed and a 1920×1200 window was shared, but the match against the screenshot taken before the picker scored 54 (limit 25). Now: a screen-sized window is placed at the top-left without matching; otherwise a second match runs on a fresh screenshot; a nearly empty picture (spread < 4, for example Sticky's own overlay picked by mistake) ends with a message to pick the app. Then the first live guide worked (Swiggy, 6 steps, about 3–7 s a step on Haiku) but the owner found the hand-drawn ring wrong for this: it stayed when the page scrolled. Replaced by the `spot` highlight above (owner: "just highlight the area like Clicky"). The model's "of N" changed every step (4, 3, 5, 7), so the badge shows only "Step n". Also: a failure to share or to find the window forgets the remembered choice; each guide writes `<userData>/guide.log` (local, replaced at each start) with the sharing steps and the failure.

## Guidance, step 3: responsiveness and pointing (owner-verified on Linux, 2026-12-07)

Owner's run on a food site (2026-12-07): "when I typed pizza it was still showing the previous one". The log had the same box three times ("Tap the search bar and type pizza", then "…at the top, then type pizza", two minutes later "…in the middle…"). Causes: the old detector sampled single pixels about 30 px apart (64×40) and missed a typed word; a blinking caret reset the settle timer for ever; the model merged tap and type into one tap step.

Change detector ([brain/changegrid.py](../../brain/changegrid.py), run inside [brain/windowcast.py](../../brain/windowcast.py)):

- A second GStreamer branch shrinks each frame to a 240×150 grey grid of block averages (`videoscale method=bilinear2`, a multi-tap filter: every pixel counts; plain `bilinear` dropped a 2 px caret and most of a letter). About 8×8 px a cell on a 1920×1200 window. A cell counts when its average moves by more than 10 grey levels.
- Each look (at most 10 a second, only when a frame came) compares the grid with the previous one (activity) and with the grid at the last shot (progress). Changed cells are grouped into boxes (window px). A small box (≤ 24×72 px) seen again at exactly the same place is a blinking caret or a spinner and is ignored; a keystroke moves the caret, so it counts.
- The full frame is no longer copied on every repaint (only on a shot).
- Test: `/usr/bin/python3 -I brain/changegrid_test.py` draws real anti-aliased text with cairo and runs it through the same GStreamer chain. Seen: "pizza" in 14 px text, each keystroke, one letter, a 13 px cell value ("42", "7"), a focus ring, a dropdown, a scroll (≥ 2 % of cells); a caret blinking for 6 s (empty field and after text) is not. The old sampler saw 0 for the typed word and the cell. Cost: 0.1 ms a look for a typed word, 3.6 ms for a scroll, about 6 ms of GStreamer shrinking per frame. CPU on a live window: not measured yet.

Timing ([brain/guidewait.js](../../brain/guidewait.js) `StepWatch`, tests in [brain/guidewait.test.mjs](../../brain/guidewait.test.mjs)):

| Rule | Value |
| --- | --- |
| tap step: quiet after the last change, then ask | 500 ms (was 800) |
| type step, or 3+ keystroke-sized changes in 2.5 s during a tap step: typing pause, then ask | 1000 ms (was 1500) |
| never ask sooner after a step was shown | 700 ms (was 1200) |
| hide the highlight: a change within 24 px of it, or 2 % of the grid at once | |

Only a change still there when it goes quiet counts (a hover that goes back is not progress, and the highlight comes back). What moves while the model is thinking, away from the new target, is taken as the page animating (a carousel) and ignored for that step. If the user types into the target, taps it or scrolls while the model is thinking, the step is asked once more on the screen as it is now (never for `private`). `type` steps move on by themselves; `private` stays manual. A reply that repeats the last step (same kind, box overlap ≥ 0.5) keeps its number and is not added to the steps so far.

Prompt `g2` ([brain/guide.js](../../brain/guide.js)): typing is a `type` step with the box on the field ("tap the search bar and type pizza" is one `type` step); look at the picture first and never repeat a step it shows done. The parser also turns a tap step whose words say type/write/likho into `type`, and any step about a password, OTP, PIN, CVV, card number or UPI PIN into `private` (no box, never automatic). A box with no height or width is grown to 16 px round its centre instead of losing the step; `0,0,0,0` and a point in the corner (`1,1,1,1`) are no box.

Pointing accuracy ([tools/guide-eval](../../tools/guide-eval/run.js), 20 cases in 7 local scenes at 1920×1200: food, menu, spreadsheet, word editor, settings, checkout, dark IDE; hit = box centre inside the target grown by 6 px; Linux, 2026-12-07):

| Run | Hits | Median centre error | Median time a step | Cost a step |
| --- | --- | --- | --- | --- |
| g1, Haiku (baseline) | 7/20 | 93 px | 3.1 s | $0.0006 |
| g1, Sonnet (baseline) | 14/20 | 28 px (stretched scenes, see below) | 2.7 s | $0.0096 |
| g2, Sonnet | 18/20 (first box 16/18 boxed) | 0.75 px first box | 2.7 s | $0.0095 |
| g2, Sonnet + zoom (Sonnet) | 18/20 (16/18 boxed) | 0.25 px | 5.1 s | +$0.0055 |
| g2, Haiku + zoom (Haiku, first 10) | 6/20 (zoom 4/10 vs 2/10) | 230 px | 3.0 s (+2.8 s zoom) | $0.0006 |

- The "scale error" (Sonnet x ≈ 1.040·true, y ≈ 1.029·true) was the eval, not the model: the hidden eval window was clamped to the work area (1849×1164 under the top bar and the dock), the page was laid out at that size and the capture was stretched to 1920×1200 while targets stayed in CSS px (1920/1849 = 1.038, 1200/1164 = 1.031). Fixed in run.js (`enableLargerThanScreen`, `setContentSize`, and a warning if the page is not 1920×1200). Sending 1024 or 1568 px instead of 1280 gave the same errors in window px (8 cases each), so the size we state and the size the model sees agree.
- The zoomed second look (a full-resolution crop of at least 480×300 round the first box, prompt `z1`) is not used: on Sonnet it moved the median from 0.75 to 0.25 px for 2.4 s more a step and made one case worse (54 px); on Haiku the misses are the wrong element (Bold vs Delete), which a crop round the wrong place cannot fix.
- So guidance always asks Sonnet (`GUIDE_TIER` in [brain/guidance.js](../../brain/guidance.js)), whatever the lesson tier. Sonnet's two misses: "View Cart" boxed as the whole cart bar, and "center the heading" pointing at the heading again although the history said it was clicked.

Checks (Linux, 2026-12-07, agent): all `brain/*.test.mjs` and `renderer/*.test.mjs` pass; `changegrid_test.py` passes; canned `SHOT_GUIDE` run clean. Not tested: the live loop on the owner's window (CPU, real change events), Excel/Office windows, the real typing pause.

Snappier (owner, 2026-12-07, after a Rapido run): each step was about 3 s of model time, and 6 s when the user acted while it thought (an immediate re-ask). Now the next step's model process is started ahead (`warm` in [brain/guidance.js](../../brain/guidance.js): measured 2.1 s instead of 2.9 s for one Sonnet guide call on the food scene), the waits are shorter (table above), and an answer written for a screen the user already changed is never shown: guidance waits until the window has been quiet for 400 ms (at most 3 s) and asks again, up to 3 times. That run's log: after the user typed "Yelahanka", the second answer ("Tap Yelahanka, if that's your pickup") came from a picture taken before they picked it from the list, and was shown on the drop field that had moved into its place.

## Guidance, step 4: a conversation (owner-verified, 2026-12-07)

Owner asked for guidance to listen while it guides, keep the stickman where it is, and trust the user ("okay I typed it, now what?").

- Starting: `wantsGuide` now also catches "how i can…", "show me where…", "take me to…", "where do I…", "navigate to…" and a bare "guide me", typed or spoken, also during or right after a lesson (the chat's detour path). A bare "guide me" (`vagueGuide`) guides toward the last question asked; with none, the guide's first reply asks what they want.
- While guiding, typed text (chat `intercept`) and held-key speech go to the guide (`guide:tell` → `Guidance.tell`): an answer in flight is cancelled and re-asked with what they said. "stop" ends the guide; a bare "done"/"next" moves on; anything else is answered in context.
- Prompt `g3` ([brain/guide.js](../../brain/guide.js)): the person is capable, so give only the next action they need and merge obvious ones. Replies: `step`, `type`, `private`, `say` (an answer, optional box), `ask` (goal unclear), `done`, `lost`. The history is a conversation (`You:` / `Them:`). Only `done` ends a guide; `lost` asks them to bring the window back.
- When a guide stops or is interrupted, the stickman stays where it is (`stage.restSpot`).
- The Esc portal binds under its own app id `stickman-tutor-esc` (I-151).

Checks (Linux, 2026-12-07, agent, zero AI calls): node tests pass (143; `brain/memory.test.mjs` once failed only when run in parallel, passes alone); canned `SHOT_GUIDE` with `step`, `say`, `type`, `done` shows each correctly. Owner verified live on Linux (GNOME Wayland), 2026-12-07: conversational guidance and the GNOME prompt fix.

## Status

Owner-verified on Linux (GNOME Wayland), 2026-12-07: guidance (Swiggy, YouTube, Rapido), glide with the mouse button held, Esc during lessons and guides. Guidance is Linux only; macOS/Windows answer "how do I…" as an ordinary question.

## Next

Guidance on macOS (window capture with ScreenCaptureKit or `desktopCapturer`, Screen Recording permission) and Windows; Excel/Office checks; CPU of the change grid on a live stream.

Also: the known gaps above, a Settings switch for guidance, and the trail flowing into the stickman.
