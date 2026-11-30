# Issues

Known bugs and rough edges across the whole project. AGENTS.md dev rule 5 says how to keep it:
add an issue as soon as you find it, keep its ID forever, and move it to **Fixed** with the
commit or PR that fixed it (never delete a row).

Severity: **high** (wrong result, data or privacy risk), **medium** (visible glitch the user will
notice), **low** (cosmetic or rare).

## Open

| ID | Area | Severity | Issue | Found | Notes |
|---|---|---|---|---|---|
| I-1 | brain / privacy | high | In one Haiku script an actor was named `asta`, the username, probably from the working-directory path Claude Code puts in its context. | session 2 | Brain now runs the CLI in an empty `<userData>/claude-workdir`; not yet re-checked what the CLI sends with `--system-prompt`. Must be checked before selling (AGENTS.md §0). |
| I-2 | reader marks | low | `circle quote=` starts about one character early. | 2026-11-28, #6 | §3.8p. |
| I-3 | reader board | low | A `closeup` can cut an icon's label at the board edge. | 2026-11-28, #6 | §3.8p. |
| I-4 | reader chat | medium | During a detour, "me" may talk from the PDF margin (where the main lesson left it) until a title brings it back to the board. | 2026-11-29, #8 | §3.8q. |
| I-5 | reader chat | low | A main-lesson pointer arrow is cleared after a detour and doesn't come back. | 2026-11-29, #8 | §3.8q. |
| I-6 | reader chat | low | `noteBottom` isn't rewound after a detour, so later margin notes may sit lower than needed. | 2026-11-29, #8 | §3.8q. |
| I-7 | memory / onboarding | medium | Closing the onboarding window with its close button doesn't count as Skip, so onboarding opens again on the next launch. | 2026-11-29, #9 | Decide: treat close as Skip, or keep asking until answered. |
| I-8 | memory / prompt | low | The model sometimes names a topic after its domain (`learn topic="cooking"` under `cooking`), which adds a useless topic. | 2026-11-29, #9 | Fix in `memory.applyLine` (ignore a topic equal to the domain id or label) or in the prompt. |
| I-9 | memory / prompt | low | Haiku writes `learn term=… status=struggled` less often than Sonnet when a doubt asks what a term means. | 2026-11-29, #9 | Only matters on the Fast tier; a local signal (the doubt's words that match page terms) could back it up. |
| I-10 | content sources | medium | YouTube transcripts can't be fetched server-side any more (empty captions without a browser token). The app asks the user to open "Show transcript" and select it. | 2026-11, session 1 | Proper fix: the browser extension (roadmap). §3.9. |
| I-14 | esc key | medium | Esc to stop a lesson is an X11 global key (XWayland). With a native Wayland app focused (snap Brave runs on Wayland) GNOME may not deliver it. Verified only with a synthetic X11 key press. | 2026-11-29, session 9 | Clicking the stickman or menu → Stop always works. Fallback idea: GNOME custom shortcut running a command, or the GlobalShortcuts portal. |
| I-16 | growth / quality | low | The move call sometimes yields nothing usable (prose before the block, bare-word lines, speech inside); those are rejected, so some watched lessons teach nothing. Once it deliberated (~900 output tokens, ~$0.001). | 2026-11-29, session 9 | Gates in `parseBlock`; acceptable for now. Since `growth-cost`: also rejected without a {param}; seen live: Haiku kept `say` lines and literal ids (rejected). |
| I-17 | dev / test harness | low | From the agent's shell, Electron and Playwright's Chromium abort with "No usable sandbox" (Ubuntu AppArmor restricts unprivileged user namespaces). `tools/test-page-mode.js` has no --no-sandbox fallback. | 2026-11-29, session 9 | Test runs work with `--no-sandbox` (see §7). Add the flag to the page harness behind an env var. |
| I-18 | moves / lessons | low | Haiku doesn't write `anim` lines on its own (0 in two live lessons); only the engine's automatic joy move on `pose cheer` / `mood happy` plays one in lessons. | 2026-11-30, session 10 | Fine for now (idle life is where moves matter); a stronger prompt example would cost tokens on every lesson. |
| I-21 | dev / test harness | low | Frame captures open a real, clickable overlay: a person's mouse over it changes what's captured (seen 2026-11-30: rows highlighted, list scrolled, Stop pressed mid-replay). | 2026-11-30, session 10 | Run captures when nobody uses the mouse, or make `--shot` windows ignore real input (setIgnoreMouseEvents) except synthetic events. |
| I-22 | throw | low | A slow drop still leaves the stickman standing in mid-air where it was dropped (old behaviour); only a fast throw falls to the floor. | 2026-11-30, session 10 | Owner to decide: fall to the floor on every drop, or keep placing it anywhere. |
| I-23 | climb / macOS | medium | Window climbing (macOS) is written but never run on a Mac: the JXA window list (CGWindowListCopyWindowInfo via ObjC bridge), coordinates and the osascript CPU cost are unverified. | 2026-11-30, session 10 | Tested on Linux with pretend windows only (SHOT_WINDOWS). Mac friend to try; if the JXA bridge fails, nothing happens (no windows → no climbing). |
| I-25 | friends / CPU | low | The friend keeps the stage animating (CPU 7.2% → ~8.8% of one core measured with 2; the maximum is now 1). Linux: its box joins the click region, so clicks right on it don't reach the app underneath. | 2026-11-30, session 10 | Default is off. |

## Fixed

| ID | Area | Issue | Fixed in |
|---|---|---|---|
| I-27 | friend games | Games with the friend stopped right after the opening lines in the real app (Lively idle mode): ours's speech bubble made the idle timer cancel the act. | `canAct` allows ours's bubble during a friend act and only checks whether ours is flying (session 10). |
| I-24 | music | Dancing to music worked on Linux only (macOS needs Screen Recording). | Removed with the feature at the owner's request (session 10, branch `throw-and-lessons`). |
| I-26 | mouse play | Hovering slowly near/on the stickman never started a fight on Linux/Wayland (position only known over the stickman, but the fight needed the cursor 70-230 px away; 15-40 s waits; skipped during idle acts). | Branch `throw-and-lessons`: fixed (lingering on or near it counted), then the whole mouse fight was removed at the owner's request (§3.8w). |
| I-11 | memory / onboarding | Re-opening onboarding ("About me…") started empty and Done wiped the saved about-me. | Branch `idle-and-growth`: the form starts from the saved profile and sends only new or changed picks (learned scores kept); `Memory.onboard()` keeps the about-me when none is sent; test in `brain/memory.test.mjs`. |
| I-15 | growth / latency | When a learned move was offered, Haiku sometimes planned first (first line 7–8 s). | Branch `growth-cost`: moves offered only on a clear match (2+ shared words or a word of the move name), max 2; live: 1.7–2.0 s with and without an offer. |
| I-12 | settings | Depth incorrectly said “for a 10-year-old” despite per-domain learning levels. | Commit `feat(ui): simplify desktop learning controls`: Brief / Detailed plus Learning profile link. |
| I-13 | ask box | Resizing with the ask box open could place it below the visible area. | Commit `feat(ui): simplify desktop learning controls`: clamp both placement paths to the viewport; renderer regression check. |
| I-19 | lesson bar | The finished-lesson bar stayed alone in mid-screen after the board faded. | Branch `mascotte-animations`: fades after 25 s unless hovered. |
| I-20 | dev / settings | A test capture saved speed=Quick to the owner's settings (stray wheel on the bar's speed dropdown). | Branch `mascotte-animations`: `--shot` never saves settings; the dropdown ignores the wheel. |
