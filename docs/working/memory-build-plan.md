# Memory build plan

Full plan for short-term and long-term memory, in build order. Status and test results live in the [tracker](short-term-memory.md); this file says what each step contains and when it is done. Sizes are developer-day estimates.

## Order and why

```text
M1 durable turns -> M2 source text -> M3 context budget -> M4 long-term -> M5 evaluation
```

M2 needs a reliable record to attach sources to (M1). M3 decides what to send once there is something worth choosing from (M2). M4 builds searchable history on the same database. M5 measures before any local model is added.

## Rules for every step

- Free checks first: unit tests and a fake provider. Live calls only for a few end-to-end cases, on the Low tier, with temporary data.
- No screenshot bytes on disk. Page text never writes to the learner profile.
- A step ends with: tests run and logged in the tracker, docs updated, owner verification, then a local commit.

## M1: durable turns (2–3 days) — done, owner-verified 2026-12-06

Goal: no question is lost, and a late answer cannot move the user to another thread.

| Task | Files |
|---|---|
| SQLite store with the same methods the app already calls | `brain/threads.js` |
| Save at Ask; record answered, stopped or failed; keep the whole script | `brain/index.js` |
| Database path, one-time import of `threads.json` | `main.js` |
| Tests | `brain/threads.test.mjs`, `brain/history-wiring.test.mjs` |

Done when: a stopped answer is still recorded and the follow-up is told it was stopped; + New during an answer stays new (I-108); old conversations import unchanged and only once; a repeat from the cache is recorded.

Deviation from the design: the database is used directly in the main process, not in a worker. Each call touches a few rows. Revisit in M2 if indexing or search is slow.

## M2: source text (2–3 days) — done, owner-verified 2026-12-06

Goal: an exact detail from a page is still answerable many turns later (I-106).

| Task | Files |
|---|---|
| Keep extracted text before trimming, with page or heading; mark partial or image-only extraction | `brain/context.js` |
| `sources`, `turn_sources`, `passages` tables and an FTS5 index (`categories 'L* N* Co M*'`), schema version 2 | `brain/threads.js` |
| Choose passages: whole source if it fits about 1,100 tokens, else ranked, in source order, with number variants | new `brain/retrieval.js` |
| Put passages in the request as quoted material; say when nothing saved answers the question; bump prompt versions | `brain/prompt.js`, `brain/index.js` |
| Delete a conversation from the ask box, removing its text and the old `threads.json` copy | `renderer/`, `main.js`, `preload.js` |

Done when (offline): after eight follow-ups both 4.7 and 3,200 are in the assembled request, also for a long source with distractor numbers; Hindi words are matched; deletion leaves no passage behind. Then one live T1 run.

Risks: word matching misses synonyms and cross-language questions (measured in M5); more of the user's reading is stored and sent.

## M3: context budget and recap (2–3 days) — done 2026-12-06, accepted by owner

Goal: recent turns in full, older turns as key facts, within a fixed budget.

| Task |
|---|
| Budget by estimated tokens: profile 100, episodes 200, older facts 350, recent turns 900, passages 1,100, question 250; unused space pooled |
| Checkpoint table: facts, exact values, open questions with the turn they came from, taken from saved text without a model call |
| Keep a memo once per source, so repeats stop filling the note (I-107) |
| "Summarise everything we studied" samples the whole timeline |
| Circle crop resent only on "Use previous crop" (I-36) |

Done when: a 20-turn, multi-page fixture recap still includes the first topic; identical input gives an identical request; oversized code is labelled as an excerpt.

Built differently: no checkpoint table (derived from saved turns on each question), and unused space is not given to passages. Details in the [tracker](short-term-memory.md).

## M4: long-term memory and control (3–5 days) — built 2026-12-06, awaiting verification

Built: past chats listed for history questions only; search, rename and delete in the ▾ list; a temporary chat that writes nothing; a visible, chosen history limit; memory off sends no "about me" line (I-109); deleting a conversation also removes its saved lessons and journal entries (I-110, memory entries excepted). Not built: preferences with origin and evidence; undo for a deleted conversation (the two-click delete stays). [D-026](../../history.md#d-026--temporary-chats-a-visible-history-limit-and-history-questions).

| Task |
|---|
| Episodes: what was studied and when, searchable across threads, only when the user asks about history |
| Preferences with origin and evidence; only from settings or the user's own confirmed words |
| History view: search, edit, delete, undo; temporary conversation that writes nothing |
| Replace the silent 30-thread limit with a visible storage limit |
| Decide I-109 (profile line sent while memory is off) |

Done when: another thread's content never appears without being asked for; a deleted item disappears from every derived place; undo after a later edit does not overwrite it.

## M5: evaluation, then maybe a local model (1–2 days, plus integration)

At least 36 labelled questions in English, Hindi and Hinglish, including paraphrases with no shared words and unanswerable ones. Measure recall in the top 3 passages, exact values, honest "not found", leaks across threads, added time and memory.

Add `multilingual-e5-small` only if it raises cross-language recall by at least 10 points, keeps exact numbers, leaks nothing and adds under 100 ms (95th percentile) on macOS and Linux with voice on.

## Not planned

A vector or graph database, an outside memory framework, CLI session resume, a paid background summariser (unless M3 tests show it is needed). The PDF reader's chat keeps its own history for now.
