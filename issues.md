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
| I-2 | reader marks | low | `circle quote=` starts about one character early. | 2026-11-28, #6 | §3.8m. |
| I-3 | reader board | low | A `closeup` can cut an icon's label at the board edge. | 2026-11-28, #6 | §3.8m. |
| I-4 | reader chat | medium | During a detour, "me" may talk from the PDF margin (where the main lesson left it) until a title brings it back to the board. | 2026-11-29, #8 | §3.8n. |
| I-5 | reader chat | low | A main-lesson pointer arrow is cleared after a detour and doesn't come back. | 2026-11-29, #8 | §3.8n. |
| I-6 | reader chat | low | `noteBottom` isn't rewound after a detour, so later margin notes may sit lower than needed. | 2026-11-29, #8 | §3.8n. |
| I-7 | memory / onboarding | medium | Closing the onboarding window with its close button doesn't count as Skip, so onboarding opens again on the next launch. | 2026-11-29, #9 | Decide: treat close as Skip, or keep asking until answered. |
| I-8 | memory / prompt | low | The model sometimes names a topic after its domain (`learn topic="cooking"` under `cooking`), which adds a useless topic. | 2026-11-29, #9 | Fix in `memory.applyLine` (ignore a topic equal to the domain id or label) or in the prompt. |
| I-9 | memory / prompt | low | Haiku writes `learn term=… status=struggled` less often than Sonnet when a doubt asks what a term means. | 2026-11-29, #9 | Only matters on the Fast tier; a local signal (the doubt's words that match page terms) could back it up. |
| I-10 | content sources | medium | YouTube transcripts can't be fetched server-side any more (empty captions without a browser token). The app asks the user to open "Show transcript" and select it. | 2026-11, session 1 | Proper fix: the browser extension (roadmap). §3.9. |

## Fixed

| ID | Area | Issue | Fixed in |
|---|---|---|---|
| (none yet) | | | |
