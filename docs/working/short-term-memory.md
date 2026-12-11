# Memory (short-term and long-term): working tracker

Live record of the work on conversation memory: what is decided, what is built, what is tested, what could come next. Update it in the same task as the work. Current shipped behavior stays in [product design](../explanation/product-design.md) and [settings and data](../reference/settings-and-data.md).

Last updated: 2026-12-06. Branch: `t3/redesign-continuous-chat`. **M1 is built and owner-verified. M2 is built and owner-verified. M3 is built and accepted by the owner on the agent's test evidence.** Step details: [build plan](memory-build-plan.md).

## How it works today (this branch)

- [brain/threads.js](../../brain/threads.js) stores threads in SQLite, `<userData>/history/history.sqlite`.
- A question is saved when asked, then marked answered, stopped or failed. The whole answer script and its summaries are kept; turns are no longer capped at 40. Still at most 30 threads.
- Text the user selected or attached is saved before trimming, split into passages. A follow-up that brings no text of its own gets what [brain/retrieval.js](../../brain/retrieval.js) picks, capped near 1,100 tokens (rules below).
- The next question carries a "THREAD SO FAR" note of about 5,000 characters, clipped as before (question 200, memo 260, speech and cards 420 each). Stopped or failed turns are labelled.
- A thread ends after 30 minutes without a question, or on **+ New**. Earlier threads can be picked again.
- `threads.json` from earlier versions is imported once and left in place. Turns an older build adds to it afterwards are not imported.

## Owner decisions

| Date | Topic | Decision |
|---|---|---|
| 2026-12-06 | What to save | Save the entire thread |
| 2026-12-06 | What to send | Recent turns in full, older turns as key facts. To implement |
| 2026-12-06 | Source text | Save it on disk and send matching parts to the provider again; delete a conversation from the ask box ("yes, build M2") |
| 2026-12-06 | Thread boundary | A question in the current chat continues that thread; after a chat ends, a new one starts |

Assumed until the owner says otherwise: a chat "ends" on **+ New** or 30 minutes idle (today's rule); picking an earlier thread reopens it.

### Open

| Question | Proposal |
|---|---|
| One-tap "Continue …" after a chat ended | Optional; the thread list already reopens it |
| Circle follow-ups resend the crop (I-36) | Send only on "Use previous crop" |
| Longer `memo` line | Superseded in part by saving source text; decide after M2 |

## Target design (2026-12-06; M1 to M3 are built)

From a GPT 6.2 Astra research pass; replaces the earlier one-file-per-thread JSONL proposal.

```text
Ask -> bind thread and turn -> save source text -> local history (SQLite)
question + scope -> find passages, turns, profile -> build request within budget
  -> cache or Claude/Codex CLI -> append answer and status to that turn
```

- **Store:** `<userData>/history/history.sqlite` through `node:sqlite` (M1 uses it directly in the main process; a worker only if M2 shows delay); folder 0700, files 0600. `memory.json` stays the learner profile.
- **Records:** thread; turn (saved at Ask, with status, full script, shown text); source (once per thread, by content hash, with coverage) and passages (about 120 to 220 tokens, page or heading); checkpoint (older-turn facts with evidence ids); preference (value, origin, evidence, what it replaced). Screenshots are never stored.
- **Retrieval:** current thread first. Whole source if it fits, else FTS5 `bm25` ranking with tokenizer `unicode61 categories 'L* N* Co M*'` and number variants (`3,200`, `3200`, `३२००`). Other threads only when the user asks about history. No hit: say the saved excerpts do not show it.
- **Starting budget (tokens, estimates):** profile 100, past episodes 200, older thread facts 350, recent turns 900, source passages 1,100, question and controls 250. Unused space is pooled.
- **Older turns:** facts, exact values and open questions taken from saved text without a model call. A background summariser only if recap tests justify it; it must cite evidence ids and its incomplete output is rejected.
- **Long-term:** learner profile (existing), episodes (what was studied, when; not a claim of mastery), preferences (only from settings or the learner's own confirmed words). Page text never writes to the profile. History is searchable, editable and deletable.
- **Local model:** none at first. Candidate later: `multilingual-e5-small` (MIT upstream, 118 MB quantized). Add only if it raises cross-language recall@3 by at least 10 points, keeps exact numbers, leaks nothing across threads and adds under 100 ms (p95) on macOS and Linux with voice on.

### Open-source systems considered

| System (license) | Verdict |
|---|---|
| Pi (MIT) | Port: saved originals, summary checkpoint, whole-turn cut |
| Letta (Apache-2.0) | Port idea: pinned profile apart from searchable archive |
| Mem0 (Apache-2.0) | Port idea: deduplicate facts; let word matches count on their own |
| Zep Graphiti (Apache-2.0) | Port idea: evidence dates and supersession; skip the graph |
| LangMem (MIT), Gemini CLI (Apache-2.0) | Port idea: scoped, typed records |
| Mastra observational memory (Apache-2.0 outside excluded folders) | Port idea: dated incremental notes; no extra agents |
| Cognee (Apache-2.0) | Skip: Python runtime and graph stores |

## Build status

| Step | Work | Status |
|---|---|---|
| M0 | Baseline recall test and script | Done (T1) |
| M1 | Durable turns in SQLite, save at Ask, import, I-108 | **Done: owner-verified 2026-12-06** |
| M2 | Source text and retrieval, delete a conversation (I-106) | **Done, owner-verified 2026-12-06** |
| M3 | Context budget, older facts, recap (I-107, I-36, I-111) | **Done 2026-12-06, accepted by owner on agent tests** |
| M4 | Long-term memory and controls | **Built 2026-12-06, owner-verified** except preferences with evidence and undo for delete (not built): I-109, I-110, visible history limit, search and rename, temporary chat, history questions (D-026) |
| M5 | Evaluation, then maybe a local model | Planned |

### What a follow-up sends (M2)

| The follow-up | Sent |
|---|---|
| Brings its own selection, file or link | That content, as before |
| Rewording only ("shorter", "in Hindi", "like I am ten") | No saved text |
| Saved text fits about 1,100 tokens | All of it |
| "Summarise everything" | Short pieces spread over every source |
| Words, numbers or "page N" match | Best passages and their neighbours, in reading order |
| No match, short or pointing back ("why is that?") | Start of the latest source |
| No match otherwise | No text; the model is told not to claim the page lacks it |

### Built in M3

| What | Where |
|---|---|
| Note held near 1,250 estimated tokens: newest turns in full (up to about 900), older ones a line each, exact figures, stopped and failed marks | `brain/note.js` |
| A recap question gives older turns more room | `brain/note.js` |
| Repeated memos written once (I-107) | `brain/note.js` |
| Circled picture sent again only with "Previous circle"; the model is told when it is not attached (I-36) | `brain/index.js`, `brain/prompt.js`, `renderer/`, `main.js` |
| Trimmed content labelled as an excerpt | `brain/context.js`, `brain/prompt.js` |
| "Shorter" asks for 1 say and a 2-item card (I-111) | `brain/retrieval.js`, `brain/prompt.js` |

Differences from the target design: no checkpoint table, because older facts are derived from the saved turns each time (nothing to keep in step or to delete); unused note space is shared between recent and older turns only, passages stay at about 1,100 tokens so a request costs no more than after M2; no past-episode budget until M4. Known limits: older lines are cut by length, not by meaning; a very long newest turn in Hindi can exceed the budget; with several small pages saved, "it" is sometimes taken to mean all of them (I-113).

### Built in M2

| What | Where |
|---|---|
| Full extracted text kept (PDF page numbers, code indentation, partial flag) | `brain/context.js` |
| Tables for sources and passages, word search (FTS5, Hindi marks, number spellings), schema 2 | `brain/threads.js` |
| Choosing and quoting passages, no AI call | `brain/retrieval.js`, `brain/prompt.js`, `brain/index.js` |
| Delete a conversation (two clicks); history reachable with no current chat | `renderer/app.js`, `renderer/desktop.css`, `main.js`, `preload.js` |

Limits: 200,000 characters per source, 20 sources per thread. Known limits: word matching misses synonyms and cross-language wording; the rewording and "everything" rules are word lists (English and some Hinglish); deleting a conversation does **not** remove its cached lessons, memory or growth entries (I-110).

### Built in M1

| What | Where |
|---|---|
| SQLite store, private file (0600, folder 0700), damaged file set aside | `brain/threads.js` |
| Save at Ask; `settle` records the ending once, also on stop and quit; a crash leftover becomes "stopped" at next start | `brain/index.js` |
| Answer marked complete when its script is, without waiting for pictures | `brain/index.js` |
| New database path and one-time import | `main.js` |
| 35 store checks and 7 wiring tests with a fake provider | `brain/threads.test.mjs`, `brain/history-wiring.test.mjs` |
| Stop-then-continue live test mode | `tools/test-memory-recall.js --interrupt` |

Known limit: a stopped turn keeps the lines written by then, which may be more than the user saw. Playback position is not recorded.

### Open decisions

| Question | Recommendation |
|---|---|
| Save source text on disk | Yes, with visible delete from M2 |
| 30-thread silent eviction | Replace with a visible storage limit |
| Search other conversations | Only when the user asks |
| PDF reader chat | Removed with the reader window ([D-035](../../history.md#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth)) |
| Local embedding model | Later, behind the gate |

## Tests

### How to run

```bash
node brain/threads.test.mjs                 # free, no AI calls
node brain/history-wiring.test.mjs          # free, fake provider
node tools/test-memory-recall.js --live     # T1: 11 real calls, Low tier, temporary data
node tools/test-memory-recall.js --live --interrupt   # T2: 2 real calls
node tools/test-memory-recall.js --live --long        # T8: 4 real calls
node tools/test-memory-recall.js --live --recap       # T3: 12 real calls
node tools/test-memory-recall.js --live --circle      # T4: 4 real calls
node tools/test-memory-recall.js --live --shorter     # T9: 6 real calls
node --test brain/note.test.mjs                       # free
```

### Log

| ID | Date, platform | Test | Result |
|---|---|---|---|
| U1 | 2026-12-06, macOS 26.6 | `node brain/threads.test.mjs` | 17/17 pass |
| T1 | 2026-12-06 00:04 +05:30, macOS 26.6, Claude Code 2.1.337, Haiku | One made-up page, 8 follow-ups, 2 questions on exact numbers. Cost about $0.011 | 1 pass, 1 fail. One run only |
| U2 | 2026-12-06, macOS arm64, Electron 45.5.0, Node 24.22.3, SQLite 3.54.1 | FTS5 probe, in memory | Works; default `unicode61` matched कितनी and कितने to each other, mark categories fixed it. Packaged and Linux builds not checked |
| U3 | 2026-12-06, Apple M5 | Local `multilingual-e5-small` trial, run by the research model, not repeated | Reported 3/3 Hindi/Hinglish questions ranked right among 4 passages, about 2 ms per query, +323 MB memory. Shows feasibility only |
| U4 | 2026-12-06, macOS 26.6 | M1: `threads.test.mjs`, `history-wiring.test.mjs` (system Node 26.8.1 and Electron's Node 24.22.3) | 35/35 and 7/7 pass |
| U5 | 2026-12-06, macOS | `node --test` on all `brain/`, `renderer/engine/`, `reader/` tests; memory, growth, quote, prompt, wiring, moves scripts; desktop harness | 80/80 and all pass, after `npm ci` in the worktree |
| U6 | 2026-12-06, macOS | Import of a temporary copy of the real `threads.json`, comparing counts and fields without printing content | 4 threads, 12 turns, identical; copy deleted |
| U7 | 2026-12-06, macOS | Real app in `--shot` mode, one live Low question, temporary history file | Turn saved as answered with its script |
| T2 | 2026-12-06, macOS, Haiku, 2 calls | Stop after the first spoken line, then "continue" | Pass: turn kept as stopped; the follow-up stayed on the page |
| T1b | 2026-12-06, macOS, Haiku, 11 calls, about $0.010 | T1 again after M1 | 2/2 pass, **but not because of M1**: this time the first memo happened to keep 3,200. M2 is still needed |
| U8 | 2026-12-06, macOS 26.6 | M2: `threads.test.mjs` 45/45, `history-wiring.test.mjs` 12/12 (system and Electron Node); all `node --test` files 85/85; memory, growth, quote, prompt, wiring, moves; desktop harness with delete steps | All pass |
| U9 | 2026-12-06, macOS | Gate (fake provider): after 8 follow-ups, 4.7 and 3,200 are in the request, on a short page and on a long one with distractor numbers | Pass |
| U10 | 2026-12-06, macOS | A copy of the real history database upgraded from schema 1 to 2, counts only; app boot in `--shot` mode | 5 threads, 15 turns unchanged; no errors |
| T1c | 2026-12-06, macOS, Haiku, 11 calls, about $0.011 | T1 after M2 | 2/2 pass with the page in the request; rewording turns sent no page |
| T8 | 2026-12-06, macOS, Haiku, 4 calls, about $0.005 | Page buried in a 12,700-character document; the trimmed first content held neither number | 2/2 pass; follow-ups sent about 300 to 1,170 tokens of passages |
| U11 | 2026-12-06, macOS, Haiku, 10 calls, about $0.011 | The owner's five checks, run by the agent in the real app with temporary data: long selected page, exact numbers after 4 follow-ups, "shorter", attached PDF and "page 3", delete a chat. Selected text and the file dialog were faked; clicks were scripted in the page | 8/8 checks pass; deleted page text absent from the database. "shorter" sent no saved text, but its answer was hardly shorter (I-111) |
| U12 | 2026-12-06, macOS | M3: all `node --test` files 100/100 one at a time (`note.test.mjs` new), `threads.test.mjs` 45/45, memory, growth, quote, prompt, wiring, moves; desktop harness with "Previous circle" steps | All pass |
| T3 | 2026-12-06, macOS, Haiku, 12 calls, about $0.011 | Five made-up pages with a follow-up each, then "summarise everything we studied", then a figure from page 1 | Recap names 5 of 5; "14 seconds" right; older turns shortened. "Comparison for it" often covered all pages (I-113) |
| T4 | 2026-12-06, macOS, Haiku, 4 calls, about $0.003 | Made-up screen fixture: circle, "write it in Python" without the picture, a question with "Previous circle", "shorter" | Code correct from the note alone; picture question answered. "Shorter" was shorter but restated the code method, not the last answer |
| T9 | 2026-12-06, macOS, Haiku, 6 calls, about $0.004 | "Shorter" after two how questions | 84 to 21 and 80 to 20 words shown |
| T1d | 2026-12-06, macOS, Haiku, 11 calls, about $0.011 | T1 after M3 | 2/2 pass; the note fell from 4,850 to about 4,200 characters once older turns shortened, keeping all four figures |
| U13 | 2026-12-06, macOS, Haiku, 16 calls, about $0.014 | The owner's four checks in the real app, temporary data; selected text and screen faked (made-up picture), clicks scripted | Circle, "Previous circle" off and on, four-page recap 4/4 and "shorter" 98 to 21 words pass. An earlier run found a recap asked as "a short note" being cut as "shorter"; fixed. Eight short answers still fit the budget, so shortening of older turns was not exercised here (see T3) |

**T1 detail.** Page text went only with the first question (quick answers, no whiteboard).

| Question | Fact in the note? | Answer |
|---|---|---|
| Seconds the resolver waits (4.7) | Yes, via memo | Correct |
| Entries the table holds (3,200) | No, never saved | Wrong: said "The page does not say how many entries the local table holds" |

- The first memo kept "4.7s" and "6 attempts" and left out "3,200". No later answer mentioned it, so it was gone from the second question on. **Cause: never saved**, not cut for space.
- The model stated something false about the page instead of saying it no longer had it.
- Haiku wrote a memo on every follow-up, nearly the same each time, using roughly 1,000 of the note's 4,682 characters by question 10.
- By question 11 the first three answers had shrunk to question + memo.

### Still to test

| ID | Test | Checks |
|---|---|---|
| T5 | By hand: **+ New** while a paused lesson is still generating, then ask | I-108 (unit-tested; not clicked in the app) |
| T6 | T1 with Medium tier, and with Codex | Whether the result depends on the model |
| T7 | Live Hinglish and synonym recall questions | Limits of word matching |

## What else we could do

- Tell the model what it no longer has, so it asks for the page again instead of guessing. Small prompt change, useful before M2.
- Debug switch that prints the note sent with each request.
- Show source chips and "delete this conversation" in the ask box (with the chat redesign).
  - 2026-12-06: built in phase 1 of the [chat unification](chat-unification-plan.md) (unverified): source chip, delete and History now live in the one chat. Memory behaviour is unchanged.
- Summarise old turns with a cheap model call, only if M3 tests show local notes are not enough.

## Open-source reference: Pi

Source read on 2026-12-06, shallow clone at commit `0c09d43`, MIT license: [compaction.ts](https://github.com/badlogic/pi-mono/blob/0c09d43/packages/coding-agent/src/core/compaction/compaction.ts), [session-manager.ts](https://github.com/badlogic/pi-mono/blob/0c09d43/packages/coding-agent/src/core/session-manager.ts). Proposed, not approved.

| Pi does | Sticky version | Step |
|---|---|---|
| Appends one JSON line per entry; entries have an id and parent id | Superseded: turns are rows in SQLite (see recommended design); originals still kept | M1 |
| A summary is its own entry with `firstKeptEntryId`; originals stay on disk | Same | M3 |
| Walks back from the newest turn until a token budget is full, cutting only at valid points | Same walk, whole turns only, budget near 700 tokens (Pi keeps 20,000) | M3 |
| Summarises with a model call into fixed headings, then updates the earlier summary | Headings for learning: topic, covered, exact facts, confusions, open questions. Only when over budget | M3 |
| Refuses to save a summary cut off by the token cap or an error | Same | M3 |

Not covered by Pi's compaction: finding passages in saved source text. A coding agent can read files again; Sticky's provider has tools disabled, so M2 retrieval is our own.

Reimplement the design in plain JavaScript. If code or prompt text is copied, keep the MIT copyright and license notice with it.

Also looked at: Gemini CLI (Apache-2.0; compresses at 0.5 of the window, preserves the latest 0.3) and Aider (Apache-2.0; `history.py` summarises the older head only when over budget).

## Research summary

Compared on 2026-12-05 (sources cited by the planning model; links not re-opened afterwards): [Claude Code](https://code.claude.com/docs/en/how-claude-code-works) and [Codex CLI](https://openai.com/index/unrolling-the-codex-agent-loop/) keep the session and compact near the limit; [Cursor](https://cursor.com/blog/dynamic-context-discovery) can look back into the earlier transcript; [Gemini CLI](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/context/chatCompressionService.ts) keeps a recent part and turns older material into a structured snapshot; [Aider](https://github.com/Aider-AI/aider/blob/main/aider/history.py) summarises only over budget.

Proposed for Sticky: keep resending context ourselves instead of using CLI session resume, so Claude, Codex and cached answers behave the same.
