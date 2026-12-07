# Glide to ask: working tracker

Live record of the glide-to-ask work: decisions, build status, tests, open questions. Update it in the same task as the work. Nothing here is shipped behavior yet; Circle it is unchanged.

Last updated: 2026-12-07. Branch: `glide-ask`. **Phase 0 and Phase 1 (glide to explain, in the app) done and owner-verified on Linux. Guidance not started.**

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
| Explain vs guide | Decide from the words ("how do I", "guide me", "where do I click" → guide); "guide me" or Esc to correct |
| Whole screen | Opt-in Settings switch, off by default; would need a history entry (changes the "never the full screen" rule) |
| Circle it | Keep alongside glide for now |
| Trail in the screenshot | The screenshot finishes ~0.7 s after the key goes down, so the start of the live glow can be in it; the trail is drawn on the sent image anyway. Check whether it matters |
| Window capture on Wayland | Untested (guidance only): pick the window once via the screen-share portal |

## Phase 0 results (Linux, Ubuntu GNOME Wayland, Sticky on XWayland, 2026-12-07)

Tool: [tools/spike-glide.js](../../tools/spike-glide.js) with [tools/spike-glide.html](../../tools/spike-glide.html), a standalone overlay (not the app). Real input by the owner; nothing sent anywhere.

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

## Next

Guidance ("how do I…": window capture, step detection, a short next-step prompt), then settings and the trail flowing into the stickman.
