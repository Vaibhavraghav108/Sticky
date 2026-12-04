# Product design

Sticky helps users understand what they read through an original animated desktop companion. Explanations should feel responsive, use concise narration, and show concrete cause and effect. Implementation baseline: 2026-12-02; human verification is narrower than feature availability.

## Asking and following up

Tap the stickman to open the ask box. Type a question, attach content, use fresh selected/copied text, or choose Circle. Typed instructions control language, style, and requested depth. Empty submission can explain attached content. An unused empty box closes; typed drafts should remain.

During a lesson, tapping pauses playback and opens a follow-up. Closing the ask box resumes; submitting a new question replaces the lesson. Esc outside that box stops the lesson. Pause, speed, stop, replay, and feedback are available through the lesson controls; quick answers expose relevant actions through the menu.

Desktop conversations keep concise summaries so follow-ups know earlier content. A new thread starts after 30 minutes of inactivity or explicit New. Earlier threads can be selected. A circled image can be reused for ten minutes, which may force the Smart tier even for a short follow-up (I-36).

## Choosing a presentation

The ask box has a **Whiteboard** toggle and a **model slider** (Low/Medium/High = Haiku/Sonnet/Opus; with Codex, reasoning effort). The slider's model is used for everything.

- **Whiteboard off (default):** nothing opens: bubbles, moods and note cards near the stickman, and in Circle the animation goes on the page itself. No generated pictures (D-016).
- **Whiteboard on:** numbered scenes on the paper board with labeled objects, motion, and a recap. Only the toggle turns it on (not Go deeper or words like "visualize").
- **Board placement:** while a board is up, a grip pill moves it and corner grips resize it (fixed 1000x600 shape); ↺ resets. Saved in the `board` setting.
- **Own SVG pictures** follow the slider: Low none, Medium one picture of the main idea, High one per scene.
- **Circle:** explanations on the page itself, next to and over the selected region: numbered marks, arrows between marks, drawn paths and outlines, flows (arrowheads gliding along the real vessel, wire or line) and pulsing parts. A board, and generated pictures, only when the Whiteboard switch is on (D-015, D-016). Clicking the dimmed screen lifts the dim while the lesson continues.

In whiteboard lessons the stickman is a character, not a narrator: its face changes with the feeling (curious, surprised, aha, happy), it plays a part (carries the thing through the system), and it says the learner's likely doubt aloud before answering it. Explanations use plain words by default; learners should not need to ask for "clearly".

Notes are short lists; code has a dedicated card with Copy and line emphasis. Code cards can remain after playback. Lessons should pair each sentence with a visible action; a highlight fallback does not guarantee pedagogical quality (I-40).

## Depth, knowledge, and personality

Brief/Detailed controls lesson length and detail. Learning level is independent and per domain: New, Learning, Comfortable, Expert. A person can be expert in law and new to programming. Learning profile editing and feedback should make adaptation visible and reversible.

The stickman runs to lessons and returns to its resting spot. A slow drag places it; a fast release throws it with a rigid tumble, bounce, and spring wobble. The resting spot is session-local. Automatic camera following and floppy ragdolls were rejected.

Idle acts, motion data, and optional friend games are local and use no AI tokens. The friend is off by default, visits after solitude, and leaves when the user returns. Colour pictures are also optional and off by default. Voice is opt-in, with model download status and English voice samples in Settings.

## Current boundaries and future direction

Current behavior is an explanatory overlay, not general control of other apps. General app control is planned, with scope and permissions to be designed before implementation. The existing macOS selection-copy fallback and window-position reading are limited integrations.

The browser extension and page scrolling were removed in favor of desktop Circle it. Do not restore them as an assumed roadmap requirement. Future work is tracked in [issues.md](../../issues.md); design history and reversals live in [history.md](../../history.md).
