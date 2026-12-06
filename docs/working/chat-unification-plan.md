# One chat surface for Sticky

**Tap Sticky to open a compact composer at the bottom of the desktop. The first question, the question asked halfway through a lesson, and the follow-up after it ends all use the same field.** Sending returns keyboard focus to the previous app. Sticky keeps explaining on the desktop. History and options open upward only when requested.

## Three states

**Collapsed.** The stickman is the launcher. Tap it or invoke the existing Ask command to reopen the conversation. A hidden composer occupies zero click-through area.

```text
Desktop content                         o
                                       /|\
                                       / \
```

**Compact.** The first tap shows “New conversation” and “Ask a question…”. After a turn, the header shows the thread title and the prompt offers a follow-up. During playback the header shows “Explaining” and the shortened question. History always opens from the same place. File and Circle stay visible during lessons. Previous circle appears only when this conversation has a reusable crop.

```text
+--------------------------------------------------+
| DNS lookup                   History  Options  x |
| Ask a follow-up...                         [Ask] |
| File   Circle   Previous circle                  |
+--------------------------------------------------+
```

**Expanded.** History opens a bounded drawer above the same textarea. “This chat” shows a question and one answer line per turn. Select a row for its spoken lines, cards and Copy. “All chats” reveals search, reopen, rename and two-click delete. If there is no current thread, open All chats directly. After 30 minutes idle, offer “Continue [last title]”. “New” starts a thread. Options uses the same drawer space. Opening either preserves draft, caret and attached context.

```text
+--------------------------------------------------+
| DNS lookup                   History  Options  x |
| This chat   All chats                     [+ New]|
| > Why does DNS cache?                            |
|   A resolver reuses the answer until expiry.     |
|--------------------------------------------------|
| Ask a follow-up...                         [Ask] |
| File   Circle   Previous circle                  |
+--------------------------------------------------+
```

**Placement.** Start bottom-center with a proposed 520 px maximum width and 12 px viewport gutters. Prefer a clear side of the whiteboard when it has at least 344 px, as the current dock does. Measure the actual composer, board, controls, grips, circled region and character bounds. When the preferred spot overlaps, try below the board, then the opposite side or top edge. If every candidate intersects content, choose the smallest overlap and cap the drawer height to the available space. Keep the input reachable. Hold placement steady while typing or pointing at a control. Re-evaluate after resize or board drag ends. A brief nod connects the stickman tap to the composer.

## Controls and behavior

| Situation | What the user sees and what happens |
|---|---|
| First question | Capture fresh selected/copied text before focusing Sticky. Show a removable source chip with expandable preview, delayed-read feedback and the existing Accessibility permission link when needed. Empty text with a selection, file or new circle enables **Explain**. Empty text alone disables Send. |
| Typing during playback | First text input holds the lesson. The primary action reads **Ask, then resume**. A secondary **New answer** action explicitly replaces playback in the same thread. A file requires **New answer**. A detour uses the current presentation and resumes at the saved step. Allow one detour at a time. |
| File and Circle | File opens the existing picker and shows its removable filename. Cancelling preserves the draft. Label Circle’s consequence during playback, “Circle (stops lesson)”. Hide the composer for capture. On cancel, invalid loop or capture failure, restore the draft and explain the outcome. On success show the new crop chip. Send only that region. Previous circle is an explicit, one-send switch, initially off. |
| Playback and errors | Announce Thinking, Explaining, Paused, Answering, Done, Stopped or Couldn't answer in one polite status region. Show Pause/Resume and Stop here when the lesson toolbar does not expose them. Stop remains available while preparing. Retry reuses the failed request within its thread. If its crop is unavailable, offer Circle again. Close hides chat and releases a typing hold. Stop cancels the lesson. |
| Options | Show Whiteboard as a switch, Model as three labeled choices and Temporary chat as a switch. Show the actual Claude model or Codex effort alongside its level. Whiteboard applies to the next full answer. Settings opens the existing panel with keyboard focus. When temporary mode is on, keep **Temporary chat** visible in compact view, even before the first turn. |
| Thread boundaries | New or selecting another thread during playback settles the old lesson and its detour first. Clear thread-bound draft sources, previous-crop choice and Retry target on switching. Temporary mode stays on through New until switched off. Switching stores clears private UI state and the private draft. Keep temporary turns in memory, with the profile, journal and saved lessons excluded. Keep retention and its count in Settings → Memory (30, 100 or 300, oldest removed first). |

**Keyboard and focus.** Explicit summon focuses after selection reading. An unsolicited start, streamed line, thread refresh or finished state never takes the keyboard. Clicking the textarea reactivates the accessory window. Clicking History search, Rename or a model choice preserves focus on that control. Enter submits, Shift+Enter inserts a newline, and IME composition completes before submission. Tab follows the visual order. Escape cancels the deepest edit, search or drawer first, then releases the typing hold, then stops playback or hides idle chat. A second stickman tap releases its own hold. A manual pause survives dismissing the composer.

**Timeouts.** Preserve the 30-second untouched empty first prompt and 60-second untouched finished composer. Suspend dismissal during hover, editing, an open drawer or picker, and whenever there is a draft or attachment. Closing and reopening the same thread preserves unsent words in memory.

## Astryx + Hallmark audit of the current two surfaces

| Finding in the current renderer | Design decision |
|---|---|
| The ask shell and dock hard-code light surfaces, type and borders. The ask label uses a separate handwriting face. [renderer/index.html:17](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/index.html:17), [renderer/desktop.css:6](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/desktop.css:6), [renderer/chat.css:2](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/chat.css:2) | Use the Settings token port for both themes. Labels use the body face, sentence case and normal tracking. Keep the handwriting in the character’s speech. |
| Emoji stand in for controls. The hint and thread metadata use middle-dot separators. [renderer/index.html:93](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/index.html:93), [renderer/chat.js:61](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/chat.js:61), [renderer/app.js:909](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/app.js:909) | Use local Tabler outline icons with accessible button names. Keep text labels for File and Circle. Put counts and dates in separate columns. Remove the repeated keyboard hint. |
| A bordered composer sits inside the ask panel. Each history turn adds another bordered white card. [renderer/desktop.css:102](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/desktop.css:102), [renderer/chat.css:35](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/chat.css:35) | Use one surface, flat disclosure rows and hairline separators. Send is the single accent button. Aim for at most 80 visible words of interface and preview copy per state. Scroll user-opened full answers. |
| Focus rules omit several input types, the dock repeats its state with a pulsing dot, and the ask fly-away has no local reduced-motion override. [renderer/desktop.css:23](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/desktop.css:23), [renderer/chat.css:9](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/chat.css:9), [renderer/index.html:37](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/index.html:37) | Give every interactive element an instant tokenized `:focus-visible` ring. Use a text status. Limit optional transitions to opacity or transform, with an instant reduced-motion path. |

Use Astryx 0.7.19’s **ChatComposer** anatomy to arrange one draft, input, context drawer, actions and status. Use **ChatComposerDrawer** for source preview and **Popover** semantics for Options, with a named trigger, Escape dismissal and focus return. Implement with native controls in plain ES modules. Use `--color-background-surface`, `--color-background-popover`, `--color-text-primary`, `--color-text-secondary`, `--color-text-error`, `--color-border`, `--color-accent` and `--color-on-accent`. Use the port’s spacing, radius, shadow, body font and focus tokens. Verify both system appearances over light and dark desktop content. [Astryx](https://github.com/meta/astryx), [Hallmark](https://github.com/Nutlope/hallmark)

## Product precedents

| Product | Documented pattern and implication for Sticky |
|---|---|
| ChatGPT Classic for Mac | Option+Space opens or refocuses a companion window that stays above other apps. The chat bar accepts files and exposed a model picker. Work with Apps identifies app context in the prompt. Make attached context inspectable before sending. [Companion and picker](https://help.openai.com/en/articles/9703738-chatgpt-macos-app-release-notes), [attachments](https://help.openai.com/en/articles/9295234-using-the-chat-bar-files-and-screenshots-in-chatgpt-classic-for-mac), [Work with Apps](https://help.openai.com/en/articles/10119604-work-with-apps-on-macos) |
| Claude Desktop | Double-Option summons a text field over the active Mac app. A chosen region or window becomes a message attachment. Its guide did not establish quick-entry model/history placement or where every follow-up appears. [Quick entry](https://support.claude.com/en/articles/12626668-use-quick-entry-with-claude-desktop-on-mac) |
| Raycast | Quick AI accepts follow-ups in its launcher window. Explicitly moving into AI Chat carries history, model and attachments. This supports leaving expansion to the user. [Quick AI](https://manual.raycast.com/ai/quick-ai) |
| Cursor | Cursor IDE 3.28 retired its inline-edit prompt. The former shortcut sends the selection into the current agent chat. Sticky’s Circle and selection entry points can target one composer the same way. [Release notes](https://prod.cursor.com/docs/release-notes) |
| Windsurf | Command scoped edits to the editor. Legacy Cascade put model selection below the conversation input and accepted follow-up messages there. The vendor now documents Cascade as legacy. [Command](https://www.youtube.com/watch?v=PnktjL43fTc), [Cascade](https://docs.devin.ai/desktop/cascade) |
| GitHub Copilot in VS Code | Inline Chat acts on visible code. Quick Chat opens at the top of the editor, accepts context mentions and can continue in Chat view. Sticky can similarly expand the existing conversation on demand. [Inline and Quick Chat](https://code.visualstudio.com/docs/chat/inline-chat) |
| Apple Spotlight and Siri | Command+Space summons the Spotlight field. Apple also documents follow-ups in Siri and an Add control and left-hand history in the Siri AI beta app. A small entry point can leave browsing history to an explicit action. [Spotlight](https://support.apple.com/en-gb/guide/mac-help/mchl4953dfeb/27/mac/27), [Siri](https://support.apple.com/en-mide/guide/mac-help/q7ny3g54v9lk/mac) |
| Microsoft Copilot | Windows Quick View is movable and resizable, with a control to open the full window. Microsoft documented Alt+Space at launch and now documents configurable shortcut behavior. Placement is a way to protect the underlying task. [Quick View](https://blogs.windows.com/windows-insider/2024/12/10/update-for-copilot-for-windows-begins-rolling-out-to-windows-insiders/), [current shortcuts](https://support.microsoft.com/en-us/microsoft-365-copilot/access-microsoft-365-copilot-on-windows) |
| Notion AI | The corner face opens chat. A control at the top switches the same conversation between floating and right sidebar. Searchable past chats live behind a history action. This is the closest precedent for the stickman launcher. [Notion Agent](https://www.notion.com/help/notion-agent) |
| Arc and Dia | Arc offered Ask on Page through Find and later removed it on Mac. Dia places chat beside the page and lets people mention tabs and previous context. Keep Sticky’s reading target visible while asking. [Arc’s original interaction](https://resources.arc.net/hc/en-us/articles/22513842649623-Arc-for-Windows-2023-2026-Release-Notes), [removal](https://resources.arc.net/hc/en-us/articles/20498293324823-Arc-for-macOS-2024-2026-Release-Notes), [Dia design](https://browsercompany.substack.com/p/the-strategy-behind-dias-design) |

These are documented behaviors. Native focus transfer, pixel clearances and timeout behavior across the comparison products were not independently tested.

## Migration and verification

1. **Give one module ownership of the composer.** Bind `createChat` to one static root and textarea in [renderer/index.html:83](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/index.html:83). Merge the two submit paths, draft, source chip, attachment picker, thread identity and history log. Retain `turnCard`, `fillHistory`, hold/release, detour ordering and lifecycle events in [renderer/chat.js:48](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/chat.js:48). Remove dynamic creation of a second root and the `wanted && !isAskOpen()` gate. Ensure an old picker, slow search or late selection cannot write into a reopened or different thread.
2. **Route existing entry points.** In [renderer/app.js:607](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/app.js:607), split explicit summon from passive reveal. Keep prewarm, selection-before-focus, permission handling, cancellation tokens and Settings focus handoff. Replace `closeAsk` with dismiss or suspend-for-capture according to intent. Remove head-follow positioning, fly-away, and the close-on-stream-start handoff. Route tap, menu, shortcut, drop, Circle return, demo/replay, debug and shot paths through the same controller. Keep `sendExplain`, `askDetour`, runner/queue events and existing memory IPC. Separate “user composing” from “dock visible” in idle, friend, part-menu and stage guards. Use one measured hit-region provider for Linux shaping and macOS click-through.
3. **Consolidate appearance and test behavior.** Move remaining chat styles into [renderer/chat.css](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/chat.css). Remove ask-only inline CSS and both generations of ask rules in [renderer/desktop.css](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/renderer/desktop.css). Split shared lesson-control selectors and preserve keyframes still used by memory chips. Adapt `tools/test-desktop-design.js` to exercise real controls with fake IPC. Assert the textarea is the same node across first ask, stream start, detour and finish. In the canned chat playground exercise file-only Explain, crop-only Explain, cancel/retry, a pending detour during New, 31-minute Continue, search/rename/delete and switching temporary mode while a request is active. Run `node brain/threads.test.mjs` and `node brain/history-wiring.test.mjs`.
4. **Verify the overlay and prepare owner review.** Capture compact first ask, playing, typing pause, expanded history, model options for both providers, temporary mode, failed Retry, narrow display and a moved board in both themes. Check with reduced motion and keyboard-only navigation. In the real macOS overlay verify selection, reactivation and global Escape using the documented real-input precautions. On Linux verify shaped hit regions, cropped-circle edges and clicks through adjacent desktop space. Update stale harness expectations for the 30-second timer and second-tap resume. Prepare product/testing docs, memory tracker, changelog and refreshed sample captures with the implementation. Record platform and owner verification separately. [Testing guide](/Users/chinmay/.t3/worktrees/Sticky/t3-7e0d1d65-dcbefe660e878577/docs/how-to/testing.md)

## Owner decisions

- **How prominent should answer settings be?** The proposal puts Whiteboard and Model in Options. If either changes on most questions, expose its current value on the compact Options button.
- **What should win on a crowded desktop?** The proposal keeps the input visible, caps History and chooses the least-overlapping edge. A nearly full-screen board is the acceptance case to judge in person.

Design only. The dimensions and control placements are proposed defaults. Runtime checks and owner verification belong to implementation. [Scratchpad plan](/private/tmp/claude-501/-Users-chinmay--t3-worktrees-Sticky-t3-7e0d1d65-dcbefe660e878577/bbd00de5-c80f-4252-92a0-5c27363e15f3/scratchpad/astra-chat-plan.md)

## Owner decisions (2026-12-06)

- **Options visibility: design B.** Whiteboard switch and Model (Low/Medium/High) stay visible in the dock, on a row under File/Circle. Temporary chat stays a visible chip when on. No Options popover in phase 1.
- **Phasing: split.** Phase 1 = one chat DOM and one owner (`createChat`), restyled with Astryx tokens and Hallmark rules (real icons, no emoji, one surface, focus rings, reduced motion). Phase 2 = delete the old ask paths in `renderer/app.js`, `desktop.css`, `index.html`.
- **Crowded desktop:** accept the dock overlapping a nearly full-screen whiteboard; reuse the existing `place()` logic in `renderer/chat.js` (side of the board when 344 px or more is free). The fancy candidate search is deferred.
- **Keep a visual link** between the stickman and the composer (a small nod), since the tail goes away.

## Phase 2 status

Built 2026-12-06: the old `#ask` markup, styles and handlers are deleted, the desktop harness runs against `#chat`, docs say "chat". On `main` as `e81aebb`. The owner skipped the macOS check on 2026-12-06 and pushed anyway, so it is not user-verified. Open: macOS tools unrun and README screenshots stale (I-117).

## Phase 1 status

Built 2026-12-06 on branch `t3/chat-phase1-one-surface`; verified by the owner on macOS ("looks ok proceed", 2026-12-06; items tried not recorded). Agent checks were syntax only. Recorded in [D-027](../../history.md#d-027--one-chat-surface-phased) and the changelog.

| Item | State |
|---|---|
| One root `#chat`, one owner `createChat`, one textarea `#chat-input` for first ask, detour and follow-up | Built. Syntax-checked only. |
| Selection chip, File, Circle (composer steps aside, draft kept), Previous circle, Temporary chat, History, All chats, Continue, New | Moved into `chat.js`. Not run. |
| Whiteboard switch and Model Low/Medium/High always visible (design B) | Built. Not run. |
| Astryx tokens, local Tabler icons, Hallmark rules, reduced motion | Built. Not seen in either theme. |
| Placement | Existing `place()` kept; overlap on a crowded desktop accepted. |
| Stickman link | A nod on open and on close. The tail is gone. |
| Old ask box, `desktop.css` ask rules, `#ask` markup | Still present, unreachable. Phase 2. |
| Harness and capture tools | Still target `#ask` and `#chat-dock` (I-117). Phase 2. |
| Idle, friend and part-menu guards | Use `chat.composing()` (typing or a first prompt), not "chat visible". The full separation of "composing" from "dock visible" is not done. |

Not done from the migration list: the shaped hit region for Linux and macOS reuses `chat.rects()` as before; the candidate-search placement; replacing the harness; refreshed README screenshots.

### Checks for the owner

Manual, in the real app (the owner runs them): tap the stickman with text selected and confirm the chip and that the field takes focus; send, and confirm the same field is used for a follow-up; type mid-lesson and confirm the lesson pauses, Ask then resume detours, and it resumes; Whiteboard switch and Model change the next answer; File, Circle (cancel keeps the draft), Previous circle; Temporary chat on and off; History, All chats search, rename, delete (two clicks), Continue after the 30-minute break; Esc order; the finished chat goes away after a minute; Auto, Light and Dark over light and dark desktop content; Tab order and focus rings. Compare with `tools/chat-playground.js` (which uses the real renderer) after its page hooks are checked.
