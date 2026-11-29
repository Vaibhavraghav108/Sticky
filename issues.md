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
| I-11 | memory / onboarding | high | Re-opening onboarding ("About me…") starts with an empty form (`renderOnboarding`: `ob = { picks: [], about: '' }`), and `Memory.onboard()` always overwrites `profile.about`, so pressing Done without retyping wipes the saved about-me. Seen in the owner's real memory: "3 rd year law student" lost at 07:47 on 2026-11-29 (Undo log still has it). | 2026-11-29, session 9 | Fix: prefill the form from `snapshot()` (about + current domains/levels/focus), and/or keep the old about when the new one is empty. |
| I-14 | esc key | medium | Esc to stop a lesson is an X11 global key (XWayland). With a native Wayland app focused (snap Brave runs on Wayland) GNOME may not deliver it. Verified only with a synthetic X11 key press. | 2026-11-29, session 9 | Clicking the stickman or menu → Stop always works. Fallback idea: GNOME custom shortcut running a command, or the GlobalShortcuts portal. |
| I-15 | growth / latency | medium | When a learned move is offered (YOUR RECIPES), Haiku sometimes plans first: first line 7–8 s instead of ~2 s (2 of 3 runs of the kitchen lesson). | 2026-11-29, session 9 | Ideas: offer moves only when the match is strong (2+ words), or list them without descriptions. |
| I-16 | growth / quality | low | The move call sometimes yields nothing usable (prose before the block, bare-word lines, speech inside); those are rejected, so some watched lessons teach nothing. Once it deliberated (~900 output tokens, ~$0.001). | 2026-11-29, session 9 | Gates in `parseBlock`; acceptable for now. |
| I-17 | dev / test harness | low | From the agent's shell, Electron and Playwright's Chromium abort with "No usable sandbox" (Ubuntu AppArmor restricts unprivileged user namespaces). `tools/test-page-mode.js` has no --no-sandbox fallback. | 2026-11-29, session 9 | Test runs work with `--no-sandbox` (see §7). Add the flag to the page harness behind an env var. |

## Fixed

| ID | Area | Issue | Fixed in |
|---|---|---|---|
| I-12 | settings | Depth incorrectly said “for a 10-year-old” despite per-domain learning levels. | Commit `feat(ui): simplify desktop learning controls`: Brief / Detailed plus Learning profile link. |
| I-13 | ask box | Resizing with the ask box open could place it below the visible area. | Commit `feat(ui): simplify desktop learning controls`: clamp both placement paths to the viewport; renderer regression check. |
