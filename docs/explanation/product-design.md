# Product design

Sticky helps users understand what they read through an original animated desktop companion. Explanations should feel responsive, use concise narration, and show concrete cause and effect. Implementation baseline: 2026-12-02; human verification is narrower than feature availability.

## Asking and following up

Tap the stickman to open the **chat**: one composer at the bottom of the desktop (beside the whiteboard when at least 344 px is free there; on a crowded desktop it may overlap the board). The first question, a question asked halfway through a lesson and a follow-up after it all use the same text field, which stays the same element from the first ask on. The stickman gives a small nod when the chat opens and again when it goes away, as its link to the composer. Implemented in phase 1 of the chat unification ([D-027](../../history.md#d-027--one-chat-surface-phased), plan in [chat-unification-plan.md](../working/chat-unification-plan.md)) and phase 2 removed the old ask box and its code. Verified by the owner on macOS on 2026-12-06.

What the chat shows, top to bottom:

- **Header:** the conversation's title and question count, **Continue** (only when there is no current conversation and an earlier one exists), **History**, Settings and Close.
- **Status line** (once something has been asked): thinking, explaining, paused, answering, done, stopped or couldn't answer, with the question, plus Pause, Stop and Retry where they apply. The lesson controls already hold Pause and Stop while they are on screen.
- **Source chip** (only when there is one): fresh selected or copied text, the attached file, or the circled part, each removable; the selected text expands to a preview. If macOS needs the Accessibility permission, a link asks for it.
- **Field and one primary button:** **Ask**, or **Explain** when the field is empty but a source is attached, or **Ask, then resume** while a lesson plays. **New answer** (secondary) drops a playing lesson instead.
- **Tools:** **File**, **Circle** (labelled "stops lesson" while one plays; cancelling keeps the typed words), **Previous circle** when the conversation holds one (off until switched on, covers one question), and **Temporary chat**.
- **Answer options, always visible:** the **Whiteboard** switch and **Model** Low, Medium, High with the model's name (Haiku, Sonnet, Opus; with Codex its reasoning effort).

An untouched, empty first prompt goes away after 30 seconds and a finished, untouched chat after a minute; neither goes away while there is a draft, an attachment, an open drawer or the pointer is over it. It never takes keyboard focus on its own: a tap, the menu's Ask or the shortcut focuses it after the selection is read, and clicking the field asks for focus. Tapping the stickman again closes a chat that is being written in; tapping a finished answer's chat focuses it for a follow-up.

Typing in the chat during a lesson pauses it. **Ask, then resume** answers as a short detour and brings the lesson back; **New answer** drops the lesson. A file or a new circle always starts a new answer. A tap on the stickman during a lesson pauses and focuses the chat; tapping again resumes. Esc closes the innermost thing first (an edit or search, the drawer, the typing pause, then the lesson or the chat). Pause, speed, stop, replay and feedback stay in the lesson controls; quick answers expose relevant actions through the menu. The controls bar sits above the board's drawing area; when that spot is off the screen, on the drawing area or on a circled part, it goes below the board or to the board's right edge instead (I-96). The mid-lesson behaviour comes from [D-025](../../history.md#d-025--a-chat-bar-that-stays-and-questions-as-detours).

Desktop conversations are saved locally: each question as soon as it is asked, and its answer, also when it is stopped or fails. Follow-ups receive concise summaries of earlier turns and, when they need it, the matching parts of the text selected or attached earlier. **History** opens a drawer above the field with two tabs. **This chat** lists the turns as flat rows: question and one line, click for the rest and Copy, with stopped or failed answers marked. **All chats** searches, reopens, renames (pencil) or deletes a conversation (deleting takes two clicks); **New** starts a conversation. Settings → Memory chooses how many conversations are kept (30, 100 or 300) and shows how many are used; when full, saving a new one removes the oldest. **Temporary chat** starts a conversation that is never saved: follow-ups work, but nothing is written to history, saved explanations or the lesson journal, and the learning profile is neither read nor changed; it stays on until switched off. A question about the user's own past ("what did we study last week?") also carries a short list of their other conversations, found locally; other questions never do ([D-026](../../history.md#d-026--temporary-chats-a-visible-history-limit-and-history-questions)). A new thread starts after 30 minutes of inactivity or explicit New; after the break the header offers **Continue** for the last one. Earlier threads can be selected. Long conversations keep the latest turns in full and older ones as a line each with their exact figures. A circled picture goes with a later question only when the user switches on "Previous circle"; it covers that one question.

Look: the chat uses the Astryx tokens (`renderer/astryx-tokens.css`), so it follows the system or chosen Auto, Light or Dark theme, with text labels in the body face, local Tabler icons, one surface with hairlines and a visible focus ring on every control.

**Talking to the stickman** (Settings → Voice → Talk to me, off by default; I-122): hold Ctrl+Alt+V (Cmd+Option+V on macOS), ask out loud, let go. The microphone is open only while the key is held, and the words are worked out on this computer (Whisper small); only the text is sent, as a question. While the key is held a chip under the stickman says "Listening…" with a level meter; then it shows what was heard. During a lesson the lesson pauses while the learner speaks; on release the stickman finishes the sentence it was on while the answer is written, answers in a short detour (like "Explain this part"), says something like "back to where we were", and the lesson goes on from where it stopped. With the chat open for writing, the words go into its field to edit or send. Otherwise the question is asked like a typed one, as a follow-up in the current thread. Questions can be asked in English or Hindi; the language is recognised for each question, with no setting. A question asked in Hindi or Hinglish is shown in Devanagari and answered in Hinglish (Hindi in English letters), while the stickman speaks it in Hindi with a Hindi voice (I-123, I-45).

## Choosing a presentation

The chat has a **Whiteboard** switch and a **Model** choice (Low/Medium/High = Haiku/Sonnet/Opus; with Codex, reasoning effort), both always visible under File and Circle. The chosen model is used for everything.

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
