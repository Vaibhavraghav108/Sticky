# Product design

Sticky helps users understand what they read through an original animated desktop companion. Explanations should feel responsive, use concise narration, and show concrete cause and effect. Implementation baseline: 2026-12-02; human verification is narrower than feature availability.

## Asking and following up

Tap the stickman to open the ask box. Type a question, attach content, use fresh selected/copied text, or choose Circle. Typed instructions control language, style, and requested depth. Empty submission can explain attached content. An unused empty box closes; typed drafts should remain.

While an answer comes, the ask box folds into a slim **chat bar** at the bottom of the screen (beside the whiteboard when there is room). It shows the state (thinking, explaining, paused, answering, done, stopped, couldn't answer) with Pause, Stop, Retry and ×, and takes the next question without another tap. It does not take keyboard focus until clicked; a finished, untouched bar goes away after a minute. A second row holds what goes with the next question: **File**, **Circle** (stops a playing lesson; cancelling the circle keeps the typed words), **Previous circle** when the conversation holds one, the attached file as a removable chip, the conversation's title and **+ New**. A question with a file always starts a new answer; text and Previous circle can go as a mid-lesson question. Designed in [D-025](../../history.md#d-025--a-chat-bar-that-stays-and-questions-as-detours).

Typing in the bar during a lesson pauses it. **Ask, then resume** answers as a short detour and brings the lesson back; **New answer** drops the lesson. A tap on the stickman during a lesson pauses and focuses the bar; tapping again resumes. Esc closes the innermost thing first (history, then the typing pause, then the lesson or bar). Pause, speed, stop, replay and feedback stay in the lesson controls; quick answers expose relevant actions through the menu. The controls bar sits above the board's drawing area; when that spot is off the screen, on the drawing area or on a circled part, it goes below the board or to the board's right edge instead (I-96).

Desktop conversations are saved locally: each question as soon as it is asked, and its answer, also when it is stopped or fails. Follow-ups receive concise summaries of earlier turns and, when they need it, the matching parts of the text selected or attached earlier. **History** (ask box and chat bar) lists the turns as short cards: question and one line, click for the rest and Copy, with stopped or failed answers marked. The ▾ list searches, reopens, renames (✎) or deletes a conversation (deleting takes two clicks). Settings → Memory chooses how many conversations are kept (30, 100 or 300) and shows how many are used; when full, saving a new one removes the oldest. **🕶 Temporary chat** in the ask box starts a conversation that is never saved: follow-ups work, but nothing is written to history, saved explanations or the lesson journal, and the learning profile is neither read nor changed; it stays on until switched off. A question about the user's own past ("what did we study last week?") also carries a short list of their other conversations, found locally; other questions never do ([D-026](../../history.md#d-026--temporary-chats-a-visible-history-limit-and-history-questions)). A new thread starts after 30 minutes of inactivity or explicit New; after the break the box offers **Continue** for the last one. Earlier threads can be selected. Long conversations keep the latest turns in full and older ones as a line each with their exact figures. A circled picture goes with a later question only when the user switches on "Previous circle" in the ask box; it covers that one question.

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
