# Glide to ask: working tracker

Live record of the glide-to-ask work: decisions, build status, tests, open questions. Update it in the same task as the work. Nothing here is shipped behavior yet; Circle it is unchanged.

Last updated: 2026-12-07. Branch: `glide-ask`. **Phase 0 (glide reading) done on Linux; nothing built into the app yet.**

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

## Next

Phase 1: glide to ask inside the app: talk key down → screenshot + cursor polling → glowing trail on the overlay → key up → crop and send through the existing Circle path (`explainScreen`, `prepareShot`, marks and `point`) with the spoken question. Then guidance (window capture) and settings.
