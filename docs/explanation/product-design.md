# Product design

Sticky helps users understand what they read through an original animated desktop companion. Explanations should feel responsive, use concise narration, and show concrete cause and effect. Implementation baseline: 2026-12-02; human verification is narrower than feature availability.

## Asking and following up

Tap the stickman to open the ask box. Type a question, attach content, use fresh selected/copied text, or choose Circle. Typed instructions control language, style, and requested depth. Empty submission can explain attached content. An unused empty box closes; typed drafts should remain.

During a lesson, tapping pauses playback and opens a follow-up. Closing the ask box resumes; submitting a new question replaces the lesson. Esc outside that box stops the lesson. Pause, speed, stop, replay, and feedback are available through the lesson controls; quick answers expose relevant actions through the menu. The controls bar sits above the board's drawing area; when that spot is off the screen, on the drawing area or on a circled part, it goes below the board or to the board's right edge instead (I-96).

**Talking to the stickman** (Settings → Voice → Talk to me, off by default; I-122): hold Ctrl+Alt+V (Cmd+Option+V on macOS), ask out loud, let go. The microphone is open only while the key is held, and the words are worked out on this computer (Whisper small); only the text is sent, as a question. While the key is held a chip under the stickman says "Listening…" with a level meter; then it shows what was heard. During a lesson the lesson pauses while the learner speaks; on release the stickman finishes the sentence it was on while the answer is written, answers in a short detour (like "Explain this part"), says something like "back to where we were", and the lesson goes on from where it stopped. With the ask box open, the words go into the box to edit or send. Otherwise the question is asked like a typed one, as a follow-up in the current thread. Hindi and Hinglish speech are not handled yet (I-123).

Desktop conversations keep concise summaries so follow-ups know earlier content. A new thread starts after 30 minutes of inactivity or explicit New. Earlier threads can be selected. A circled image can be reused for ten minutes, which may force the Smart tier even for a short follow-up (I-36).

## Choosing a presentation

The ask box has a **Whiteboard** toggle and a **model slider** (Low/Medium/High = Haiku/Sonnet/Opus; with Codex, reasoning effort). The slider's model is used for everything.

- **Whiteboard off (default):** nothing opens: bubbles, moods and note cards near the stickman, and in Circle the animation goes on the page itself. No generated pictures (D-016).
- **Whiteboard on:** numbered scenes on the paper board with labeled objects, motion, and a recap. Only the toggle turns it on (not Go deeper or words like "visualize").
- **Board placement:** while a board is up, a grip pill moves it and corner grips resize it (fixed 1000x600 shape); ↺ resets. Saved in the `board` setting.
- **Own SVG pictures** follow the slider: Low none, Medium one picture of the main idea, High one per scene.
- **Real pictures** (whiteboard, any slider position, on by default): for a real thing whose look teaches (an organ, a living thing, a cell, a place, an artwork) the lesson shows a real photo or textbook diagram from Wikimedia Commons with its credit, and rings one part at a time. Machines and layered things are built in 3D instead; ideas get neither. See [D-018](../../history.md#d-018--real-pictures-from-wikimedia-commons-not-web-image-search).
- **Circle:** explanations on the page itself, next to and over the selected region: numbered marks, arrows between marks, drawn paths and outlines, flows (arrowheads gliding along the real vessel, wire or line) and pulsing parts. A board, and generated pictures, only when the Whiteboard switch is on (D-015, D-016). Clicking the dimmed screen lifts the dim while the lesson continues.

In whiteboard lessons the stickman is a character, not a narrator: its face changes with the feeling (curious, surprised, aha, happy), it plays a part (carries the thing through the system), and it says the learner's likely doubt aloud before answering it. Explanations use plain words by default; learners should not need to ask for "clearly".

A 3D model (when the lesson builds one, or the user asks to see something in 3D) floats on the screen without a card or whiteboard behind it, in every mode; with the Whiteboard off it still opens nothing else. The learner drags it to turn it, double-clicks to open it, and scrolls over it to zoom toward the cursor. The zoom stays through the rest of the lesson and after it, until the learner zooms back out (D-021). A scroll beside the model goes to the app underneath.

Notes are short lists; code has a dedicated card with Copy and line emphasis. Code cards can remain after playback. Lessons should pair each sentence with a visible action; a highlight fallback does not guarantee pedagogical quality (I-40).

## Depth, knowledge, and personality

Brief/Detailed controls lesson length and detail. Learning level is independent and per domain: New, Learning, Comfortable, Expert. A person can be expert in law and new to programming. Learning profile editing and feedback should make adaptation visible and reversible.

The stickman runs to lessons and returns to its resting spot. On a whiteboard lesson the board fades in first and the lesson starts while the stickman is still running to the board's corner: the title types and sentences start during the run, and only lines that move or pose the stickman wait for it to arrive (I-99). The first scene title has no pause before it. A slow drag places it; a fast release throws it with a rigid tumble, bounce, and spring wobble. The resting spot is session-local. Automatic camera following and floppy ragdolls were rejected.

Idle acts, motion data, and optional friend games are local and use no AI tokens. The friend is off by default, visits after solitude, and leaves when the user returns. Colour pictures are also optional and off by default. Voice is opt-in, with model download status and English voice samples in Settings.

## Current boundaries and future direction

Current behavior is an explanatory overlay, not general control of other apps. General app control is planned, with scope and permissions to be designed before implementation. The existing macOS selection-copy fallback and window-position reading are limited integrations.

The browser extension and page scrolling were removed in favor of desktop Circle it. Do not restore them as an assumed roadmap requirement. Future work is tracked in [issues.md](../../issues.md); design history and reversals live in [history.md](../../history.md).
