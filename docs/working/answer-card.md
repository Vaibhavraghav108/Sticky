# Answer card and drawing on demand: working tracker

Live record of the answer-card work: decisions, build status, tests, open questions. Update it in the same task as the work.

Last updated: 2026-12-11. Branch: `answer-card` (made from `remove-extras`, whose work is not committed yet). **Built; awaiting owner verification. Nothing here is owner-verified.** Decision: [D-036](../../history.md#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words).

## Why

Owner, 2026-12-11 (screenshot of a "what is a turtle?" answer): the notes panel sat top-left, the ask box bottom-right, nothing tied them to each other or to the stickman, the two used different styles, and the answer was chatbot text with nothing shown. The owner wants one proper UI for asking, the answer, and the lesson controls (pause, next, previous, didn't understand, stop, the screenshot), and a board that comes only when something needs drawing, in the spirit of HeyClicky (pointing and drawing over the screen only when it helps). Mockup agreed in the conversation: one card held by the stickman.

## Decisions

| Topic | Decision |
|---|---|
| One surface | The **answer card** replaces three separate things: the notes panel (`renderer/notes.js` panel), the ask box (`#chat`), and the floating lesson bar (`renderer/lesson-controls.js`). One card, one style. |
| Where | Anchored beside the stickman, bottom-aligned (above the taskbar), on the side with more room. The stickman stands at the card's edge. Dragging the card's header moves the card; the stickman runs to its new edge (running to/from is kept; no camera follow). |
| Card, top to bottom | **Header**: the question (hand font), other-meaning chips when the answer offers them, ⚙, ×. **Source strip** (only when there is one): screenshot thumbnail, selected text chip, file chip, each removable. **Answer**: the answer lines (head, item, row table, tip), scrolling, current step highlighted. **Step bar** (only while a drawn answer plays): step dots, ◀ Previous, ❚❚ Pause/▶ Resume, Next ▶, Didn't get it, ■ Stop, speed, ⤢ Bigger. **Action chips** (after an answer): Show me (draws it), Simpler, Example, Copy. **Composer**: one field, Ask, File, a hint line. |
| States | idle (composer only, compact), thinking (shimmer + "Thinking…" + Stop), answering, paused, done (action chips), stopped, error (message + Retry). |
| Drawing on demand | A drawn answer (kit steps) appears as a **drawing patch**: a frameless paper rectangle (16:9, about 560 px wide) next to the card, with no whiteboard frame, no dim, no board handles. Steps wipe and redraw inside it. ⤢ Bigger grows it to the old board size; ⤡ shrinks it back. The stickman stands between card and patch and points. |
| When to draw | A typed 3D ask ("show me … in 3D", `WANTS_3D`) is never a drawing: it is a written answer with the 3D model on the desktop beside the stickman (I-237). Otherwise decided **locally from the question's words** (not by Claude): explicit asks ("draw", "show me", "animate", "diagram") and Show me. How/why and compare questions are written first, with a yellow Show me (D-039, owner 2026-12-11). Everything else is a written answer in the card with the stickman pointing. Settings → Answers: "Draw when I ask" (default) or "Always draw". The 2026-12-02 rule "no Claude guessing" still holds. |
| Model for drawings | Kit drawings always use at least Medium (Sonnet): Haiku with the kit scored 3.4/10 (D-032). Written answers use the chosen tier. |
| Question type | The brain tags each question locally (`define`, `how`, `compare`, `page`, `solve`, `other`) and the prompt gives one answer shape per type (see below). The user's words still decide length and style (D-034). |
| Screenshot | Shown as a thumbnail in the card's source strip. The full picture opens beside the card only when the thumbnail is clicked; the answer's marks on it are kept and drawn only while it is open (I-243). |
| Engine lessons | Still used for Circle page marks, guidance and the stickman. A kit drawing that fails is given up in its patch, not redone on the whiteboard (I-238, owner 2026-12-11: "smaller one is ok"); their whiteboard backdrop is unchanged for now. Replacing the fallback is a later step. |

### Answer shapes per question type

| Type | Shape |
|---|---|
| define ("what is X") | One plain sentence answer first. Then 2-4 key facts, "Term: meaning. Example: …". Then "often confused with" as a 2-row comparison when there is a common confusion. Other meanings of an ambiguous word: one `answer kind=alt` line each (shown as chips), not as main points. |
| how ("how does X work") | 3-5 numbered steps, one idea each; each step matches one drawn kit step. |
| compare ("X vs Y") | A table: aspect / X / Y, then one "Use X when…, Y when…" tip. |
| page (screenshot, selection, file) | Follows the page's order; one head per section. |
| solve | Worked steps with the real numbers, then the result line. |

## Build status

| Part | Status |
|---|---|
| Answer card UI ([chat.js](../../renderer/chat.js), [chat.css](../../renderer/chat.css), [index.html](../../renderer/index.html), [notes.js](../../renderer/notes.js) `AnswerNotes`, [lesson-controls.js](../../renderer/lesson-controls.js), [card-layout.js](../../renderer/card-layout.js)) | Built, awaiting owner verification |
| Drawing patch for kit lessons ([screen.js](../../renderer/screen.js) patch mode, [kitcard.js](../../renderer/engine/kitcard.js)); ⤢/⤡ Bigger | Built, awaiting owner verification |
| Screenshot thumbnail in the card; full picture beside it ([picture-card.js](../../renderer/picture-card.js)) | Built, awaiting owner verification |
| Question type ([qtype.js](../../brain/qtype.js)) and draw-when-it-helps (`answerMode`, [index.js](../../brain/index.js)); kit lessons on at least Medium (`kitTier`) | Built, awaiting owner verification |
| Prompt shapes per type, `QUESTION TYPE:` line, `kind=alt` ([prompt.js](../../brain/prompt.js), `PROMPT_VERSION` v48) | Built, awaiting owner verification |
| Settings → Answers: "Draw when I ask" / "Always draw" (renamed 2026-12-11, D-039) | Built, awaiting owner verification |
| Linux: the screenshot and the patch were invisible (outside the X11 shape); fixed in `picture-card.js` `rects()` and [stage.js](../../renderer/engine/stage.js) `reportHitRects` (I-180) | Fixed, awaiting owner verification |
| Tests ([card-layout.test.mjs](../../renderer/card-layout.test.mjs), [qtype.test.mjs](../../brain/qtype.test.mjs), [answermode.test.mjs](../../brain/answermode.test.mjs), `tools/test-desktop-design.js`) | Done |

What the build differs from the decisions above in:

- After UI review 1 ([D-038](../../history.md#d-038--ui-review-1-fewer-controls-unpaced-written-answers-drawings-that-stay)): the header has History, ⚙ and × only (text size moved to Settings → Answers). The step bar is one row: ◀, ❚❚/▶, ▶ (next), the step dots and "Step x of n", I don't get it, ⤢ (only when it grows the patch by 20 % or more) and ■. No speed menu (Settings → Answers → Drawing speed). The chips fit the answer: Show me, Explain (one-line answers), Simpler, Example, Copy, "Replay drawing" (only after a drawing). ("Right level?" was removed with the learning profile, D-043.)
- The step highlight matches a kit step to the n-th numbered answer line ("1. …", "Step 2: …"), or the n-th point when no line is numbered (`stepLine` in card-layout.js). Kit lessons only.
- While guidance runs the card's title is the guide's goal, the button says "Tell Sticky" and the field "Answer Sticky, or type stop" ([guide.js](../../renderer/guide.js) `goal()`).
- The stickman steps to the card's edge when it opens and nothing plays (`stepToCard` in [app.js](../../renderer/app.js)); while an answer plays he keeps the lane at the screen edge for his bubbles.
- Go deeper is gone from the UI (`overlay.goDeeper` in preload.js is unused now, I-183).
- Engine (non-kit) lessons keep the whiteboard, placed beside the card. 3D cards are remapped into the patch.

| Follow-ups, 2026-12-11 (owner feedback) | Built, awaiting owner verification. The screenshot's plain border is cropped ([trim.js](../../brain/trim.js)). Highlights are a crisp fluorescent marker. The card sits directly beside Sticky's resting spot (no edge lane). Bubbles keep off the card (I-188). Written answers may show one real photo in the card. |

| UI review 1 fixes, 2026-12-11 (`shots/ui-review/review-1.md`, I-196 to I-214) | Built, awaiting owner verification. Drawings stay with Replay drawing; no bubble repeats a highlighted line; stray `title=` lines kept in kit blocks and failed lessons not kept; one status row and Stop while thinking, "Drawing it…"; written answers shown as they arrive with no step bar; fewer controls; four Settings tabs; welcome line after onboarding. |

| Show me narration, 2026-12-11 ([D-040](../../history.md#d-040--show-me-the-stickman-narrates-each-step-in-his-own-words), I-233) | Built, awaiting owner verification. Kit captions are his own easy, speakable narration of the drawing; the bubble shows on every step; a caption repeating the highlighted card line is hidden. |

| Drawing pacing, 2026-12-11 (I-234) | Built, awaiting owner verification. Steps hold at least 7 s (10 s with a photo, picture or model); Settings → Answers → Wait for me stops after each step until Next (glows); the kit prompt keeps photos up and explains on them. |

| Esc one layer per press; earlier answers ‹ ›, 2026-12-12 (I-241, I-242) | Built, awaiting owner verification. Esc stops what plays (or removes a kept drawing) and leaves the card; the next Esc closes it. ‹ 2 of 3 › in the header and Alt+← / Alt+→ show this conversation's earlier answers, read-only with Copy, kept in memory while the card closes and reopens. |

| Notebook look, 2026-12-12 (I-239) | Built, awaiting owner verification. Owner picked design 3 of 6, "Sticky's notebook" (dotted paper, ink edge, hand-font headings, highlighter, drawn step circles, sticky-note tip); a "Heading: 1. step" point is split. |

| Picture it, 2026-12-17 (owner Vaibhav) | Built, awaiting owner verification. A chip after a drawing with no picture of its own: the same answer drawn again around the AI's own coloured picture ([product design](../explanation/product-design.md)). Mid-lesson questions never ask for a picture (I-287). Live on Linux only (hidden display): the fridge picture came in 16.6 s and was explained part by part. |

## Tests run

2026-12-11, Linux (Ubuntu GNOME, XWayland), agent only, test mode with canned lessons, no AI calls:

- `npm test`: 220 passed, 0 failed (new: card-layout, qtype; answermode updated).
- `env -u ELECTRON_RUN_AS_NODE npx electron tools/test-desktop-design.js`: PASS. Before this work it failed on "history reachable without a current conversation".
- Memory and history: `brain/threads.test.mjs`, `brain/history-wiring.test.mjs`, `tools/test-audience-prompt.js`: OK (2026-12-13; until D-043 also `test-memory-wiring.js`).
- Test-mode runs (`npm run shot`) with canned lessons in the real renderer.
- Linux shape: with `SHOT_SHAPE=1` the logged drawing region held the picture rect `[16,456,1104,696]` and the patch rect, after the fix (I-180). Before it, the owner saw only the marks on the real desktop.

Not checked: dragging the card and the stickman following it, Retry, a 3D model inside the patch, a real answer from live AI with the v48 prompt, dark theme with the patch, macOS and Windows (I-186). The owner has not checked any of it.

2026-12-11, isolated Linux Electron display, live Claude. Sticky answered “What does DNS stand for? Answer in one sentence.” accurately, checked a real Commons diagram and showed its credit. Its labels were hard to read on the dark card (I-194). Both that question and “How does DNS work? Text only, please.” were recorded as answered in the same test thread across two launches. The second question incorrectly started a drawing and ran on Smart with Fast selected (I-190). A third question asked for the acronym from the first question without naming it. Sticky recalled DNS, then added a definition and tip despite the request for just the acronym (I-195).

2026-12-11, Linux, private Xvfb (`shots/ui-review/shot.py`), temporary config, canned scripts, no AI calls, UI review 1 fixes:

- `npm test`: 234 passed, 0 failed (new: codeblock stray-title tests, `kitKeepable`, `codeSpans`, patch width and `patchGain`).
- `tools/test-desktop-design.js` (ctl.py): PASS, with the tab check changed to four tabs.
- Shots: straw replay draws the cup and straw with `kitWarned:0`; a kit lesson keeps its drawing at 36 s with Replay drawing; no bubble on highlighted steps; "Paused · Step 2 of 5"; ⤢ hidden at 1280x800 and a 900 px patch at 1920x1080; a written answer complete at 2 s with no step bar; "Drawing it… (about 15 s)" with one Stop; the welcome line; four Settings tabs with one scrollbar.

Not checked: the real onboarding-to-welcome hand-over, the right-click menu, the focus ring, live AI answers, macOS and Windows.

2026-12-11, same setup, UI review 2 fixes (I-215 to I-223):
- `npm test`: 235 passed.
- Desktop design test: PASS.
- Shots `r2-*`:
  - 05.txt (old saved shape) draws all 5 steps with `kitFails:0`.
  - Replay drawing appears after Stop and plays.
  - A screenshot answer is complete at 2 s with "Writing the answer…" and one Stop, no ❚❚ and no bubble.
  - The step label shows "Step 1 of 4" from the start.
  - The "shadow" label sits under its box.
  - Pausing shows Slower, which toggles to Normal speed.
  - "Tap me to ask!" appears at start.
  - Settings shows a yellow ring.

2026-12-11, same setup, UI review 3 fixes (I-226 to I-231). `npm test` 235 passed and the desktop design test passed. In the `r3-*` shots:
- The step bar is one row at both sizes, playing and paused.
- ⤢ is in the patch corner and toggles.
- "Slower ✓" shows when on.
- `broken-kit.txt` gives the card line and no Show me, and ends about 7 s in.
- After a screenshot answer, Ask is disabled on an empty field, and a click on it does not start a lesson.

Round 2's note: not seen: the give-up path ("I couldn't draw this one."), a screenshot answer with page marks turning paced, and the hover hint.

2026-12-12, Linux, private Xvfb, no AI calls, Esc layers and earlier answers (I-241, I-242):
- `npm test`: 242 passed, 0 failed.
- `tools/test-answer-pager.js` (new, stubbed IPC): PASS. Three written answers; 2 of 2, older shows the first question and answer with Copy only, Copy copies it, plain → does not page, Alt+→ / Alt+← do; a new answer hides the pager; Esc reported twice counts once and stops the answer with the card kept; the next Esc closes the card; reopened, "3 earlier" and Alt+← shows the last one.
- `tools/test-desktop-design.js`: PASS.
- `SHOT_ESC=13000,18000` with the heart kit demo: the first Esc removed the drawing and kept the card, the second closed it. `SHOT_ESC=80000,84000` after the drawing finished: the same with the kept drawing.

Not checked: the real global Esc on GNOME Wayland (portal) for the second press, Alt+arrows while another app has the keyboard (they need the card focused), macOS and Windows.

## Known gaps

- I-180: the screenshot and the patch were invisible on Linux (fixed, awaiting owner verification).
- I-181: test and capture tools still assume the old layout.
- I-182: the quick prompt is at 12,579 characters against its size test's 12,600 cap.
- I-183: `overlay.goDeeper` is unused; decide whether Go deeper comes back as a chip.
- I-184: the patch stays light paper in the dark theme.
- I-185: with the card closed, mark labels still keep off where it would be.
- I-186: not yet checked (see above).
- I-187: README screenshots show the old ask box and whiteboard.
- In canned replays the card's title shows the first heading of the answer; real questions show the question. Not a bug, but a replay does not show the real title.

## Open

- Quiz me chip: planned after this (a check-yourself question at the end).
- Linking a note to its kit step for engine lessons: kit only for now.

## Handoff

2026-12-17, Vaibhav's session (Linux), branch `vaibhav/kit-lesson-quality`, not committed: kit fixes and kit prompt k3 (I-282 to I-284), mid-lesson questions without own pictures (I-287) and the Picture it chip. Everything was checked on Linux only (`npm test`, live runs on the hidden display); nothing on Windows or macOS. Next: Vaibhav tries it in the real app, then commit. Then Aditya (Windows) and Chinmay (macOS) each run, with Sticky on Medium:
1. "How does a fridge keep food cold? Draw it", then **Picture it** when the drawing ends: a coloured fridge picture appears from step 2 and its parts are explained on it.
2. "How does Wi-Fi work? Draw it", and while it plays type "can you show me with better svgs?": a short drawn answer with no empty white box, then the lesson goes on.
3. "Why are there two high tides a day?": the Earth, its two bulges and the labels "weak pull" and "strong pull" stay whole, never cut off at the card's edge.
Record the date, OS and result in `changelog.md`.
