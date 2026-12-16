# Major decision history

This file records why major choices were made. Current behavior lives in [docs](docs/explanation/architecture.md); task results live in [changelog.md](changelog.md). Read relevant entries when changing an established choice, revisiting a rejected approach, or resolving an unclear constraint. Routine fixes do not require reading the whole file.

Historical entries below were extracted from the former AGENTS.md. Their dates are known; exact times were not recorded. Full original notes are recoverable with `git show 37bb0fa:AGENTS.md`. Historical measurements are observations from those runs, not current price or performance guarantees.

## D-045 — Lessons adapt to the learner's age, read from the question

Date: 2026-12-16. Status: asked for by the owner (Vaibhav: "if any user of any age limit is using our app it should give the animation accordingly on the basis of the prompt he asked in the chatwindow"); implemented; awaiting owner verification.
Context: Sticky is used by children, teens and older adults, but every lesson was written and played the same way. The only age signal was "like I'm 5" style wording, which changed the words (level `new`) but not the drawing. D-043 had just removed the stored learning profile.
Decision: [audience.js](brain/audience.js) `ageOf` reads an age group from plain cues in what the user typed: a stated age ("I'm 8", "my 7 year old", "my son is 9"), a school year ("class 4", "3rd grade", "high school") or who it is for ("for kids", "my grandma", "I'm retired"). Groups: child (10 or under), teen (11 to 17), older adult (60 and over); adults get nothing new. A follow-up rereads the conversation's earlier questions; nothing is stored, so D-043 stands. "Like I'm 5" stays a wish for easy words, not an age. The age changes (1) an `AGE:` line in that request's message (how to talk and draw for the group; a child is also level `new`; an older adult keeps their level, since age is not knowledge), (2) how the kit drawing moves (`K._style` in [kit.js](renderer/kit/kit.js): a child gets springy entrances, a 0.9 pace and confetti at the end; an older adult calm entrances without overshoot, a 0.75 pace and more time between parts), and (3) how long each step stays up (1.25× child, 1.4× older adult, [screen.js](renderer/screen.js) `AGE_HOLD`).
Alternatives: ask the age once and store it (a profile again, which D-043 removed); guess the age from spelling or writing style (unreliable and intrusive); put age rules in the system prompts (changes every adult's lessons; kit prompt changes lowered lesson quality before, I-166).
Consequences: adults' prompts, lessons, caches and kit library are unchanged. Lessons for an age group are not taken from or kept in the kit library (it is keyed by level, not age). Detection is English only (D-031) and can miss phrasings; a missed age just gives the normal lesson. Teens get only the words. The stickman's own motion is not changed by age.
References: [features](docs/reference/features.md), [audience.test.mjs](brain/audience.test.mjs), [D-043](#d-043--no-learning-profile).

## D-044 — The user's own API key (Anthropic, OpenAI or Gemini) instead of a CLI

Date: 2026-12-15. Status: accepted by the owner (Vaibhav, for the launch: "we are going to launch today night make it"); implemented; awaiting owner verification.
Context: Sticky could only answer through an installed, logged-in Claude Code or Codex CLI, so a new user also needed a paid Claude or ChatGPT plan and an install. That blocks most people who download Sticky from the landing page.
Decision: three key providers beside the two CLIs ([apikeys.js](brain/apikeys.js)): `api` (Anthropic, [anthropic.js](brain/anthropic.js)), `openai` ([openai-api.js](brain/openai-api.js)) and `gemini` ([gemini-api.js](brain/gemini-api.js)); the owner asked for OpenAI and Gemini the same day. The user pastes a key in Settings → AI; the app checks it (a models list call, no tokens) and saves it in its own file in `<userData>` (`anthropic-key.bin`, `openai-key.bin`, `gemini-key.bin`), encrypted with Electron `safeStorage` (a 0600 plain file when the desktop has no keyring). Each uses the company's official SDK (`@anthropic-ai/sdk`, `openai`, `@google/genai`), streamed. Models per tier, checked on the official pages on 2026-12-15: Anthropic Haiku, Sonnet, Opus 5.5 at effort low (as Claude Code), with the prompt's cache line as two cached system blocks; OpenAI `gpt-6-luna`, `gpt-6.2-sol`, `gpt-6.3-astra` at reasoning effort low through the Responses API with `store: false`; Gemini `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-4-carbon` (thinking level low on the Gemini 4 models). OpenAI and Gemini cache repeated prompt starts by themselves, so the cache line is removed there.
Alternatives: Sticky's own server with its own key (zero setup for users, but needs accounts, limits, billing and a privacy policy: the likely next step); a local model (free and private but too weak for the script format and screenshots).
Consequences: no install needed with a key; the user pays that company per answer (usage cost at list prices; the per-tier price hints in Settings are measured on Claude and shown only for Claude Code and the Anthropic key). The prompts were tuned on Claude: answers from GPT and Gemini models were not checked. Model names change often: the tables in the three files need updating when a model is retired. The key never reaches the renderer, settings.json or the logs. The product rule "uses the user's installed CLI" in AGENTS.md now also allows the user's own API key. Privacy: the same content leaves the machine as with the CLIs, only to the chosen company's API directly.
Changed 2026-12-16 (I-263): Gemini Medium thinks MINIMAL, and a Medium or High Gemini question that is overloaded or silent for 8 s is answered by Flash-Lite. Extended 2026-12-16 (owner Vaibhav, I-262): a fourth key provider `custom` ([custom-api.js](brain/custom-api.js)) for any OpenAI-compatible endpoint, so a free router such as OmniRoute works. The user picks OmniRoute, OpenRouter, OpenCode Zen or Other (types a URL) and pastes a key; the model is optional (OmniRoute `auto`, OpenRouter `openrouter/auto`, otherwise picked from the endpoint's list). It uses Chat Completions, the shape nearly every gateway copies, with one model for all tiers: a combo's own fallback decides the real model. Privacy: questions and selected regions go to the endpoint the user named. No cost is shown (the price is unknown to Sticky).
Supersedes: the "Direct API providers remain undecided" note in [D-013](#d-013--selectable-cli-provider-claude-code-or-codex-with-one-click-install). References: [features](docs/reference/features.md), [settings and data](docs/reference/settings-and-data.md).

## D-043 — No learning profile

Date: 2026-12-13. Status: accepted by the owner (Vaibhav: "remove this profile feature no need for that"); implemented; awaiting owner verification.
Context: Sticky kept a level per field (New to Expert), topics, terms, notes and an "About you" line in `memory.json`, filled from first-run questions, the user's words, finished lessons, quizzes and Too simple / Too hard, and sent the matching parts with each question.
Decision: remove all of it: the profile window and first-run questions, the Settings card, the "Memory updated" chips, Right level?, the quiz's level change, and the prompt's TOPICS / KNOWS / STRUGGLED / NOTES and `learn` rules. The field of a question and the level its own words ask for are still worked out per request ([audience.js](brain/audience.js)), because answers and the photo check use them; nothing is stored.
Alternatives: hide only the window (the prompts would still carry data the user could not see or change); keep it off by default (still costs prompt text and tests).
Consequences: answers start at the `learning` level unless the question says otherwise. The first launch goes straight to the AI check and How to ask. Old `memory.json` files are left on disk, unread. Saved conversations and Recap are unaffected. Answers cached before this are made again, because the prompts changed.
Supersedes: the knowledge-level half of [D-006](#d-006--separate-knowledge-level-lesson-depth-and-growth). References: [features](docs/reference/features.md), [settings and data](docs/reference/settings-and-data.md).

## D-042 — Auto-update from GitHub releases with electron-updater

Date: 2026-12-12. Status: accepted by the owner (Aditya: "yes build", to ship with more features as 0.2.0); implemented; awaiting owner verification. A whole download was checked on Windows against a local feed; no update has yet come from a real release.
Context: with installers (D-041) users had to notice a new release and install it over the old one by hand, so most would stay on their first version.
Decision: an installed Sticky checks the repository's GitHub releases (pre-releases included) 20 s after start and every 6 hours, with electron-updater ([brain/updater.js](brain/updater.js)). Windows (NSIS) and the Linux AppImage download the new version in the background and install it when the user quits; the menu offers "Restart to update to X" and the stickman says once that it is ready. macOS (ad-hoc signed; Squirrel.Mac needs a real signature) and the Linux deb (needs admin rights) only say a version is out and open its release page. `npm start`, test runs and the setting **Check for updates** off (Settings → AI and cost) never check. The release workflow uploads `latest*.yml` and the blockmaps next to the installers; electron-updater reads those.
Alternatives: a "new version" notice only on every system (users still install by hand); Electron's built-in autoUpdater with update.electronjs.org (needs signed apps and has no Linux); a server of our own (hosting to run, for nothing GitHub does not already do).
Consequences: versions before the one that ships this (0.1.0, 0.1.1) cannot update themselves; their users install it once by hand. A release must carry the `latest*.yml` files or installed copies see no update. Drafts are ignored until published. The installer is not signed, so this trusts GitHub's HTTPS and the sha512 in `latest.yml`, not a code signature (I-54). Test hook `STICKY_UPDATE_FEED=<url>` reads a plain web folder instead of GitHub.
References: [release how-to](docs/how-to/release.md#updates), [settings](docs/reference/settings-and-data.md), I-249, D-041.

## D-041 — Installers for Windows, macOS and Linux with electron-builder

Date: 2026-12-12. Status: accepted by the owner (Aditya: "make the installing thing for all the systems… so normal users can also use"); implemented; the Windows installer owner-verified 2026-12-12, macOS and Linux awaiting.
Context: Sticky only ran from the repository with `npm start`, so it needed Node, a clone and a terminal; Windows search could not find it and it had no icon (I-247). The team wants ordinary users to install it like any app, while `npm start` keeps working for development.
Decision: package with electron-builder (a dev dependency; no change to the app's runtime dependencies or the no-bundler rule for browser code). Targets: Windows NSIS one-click per-user installer with Start-menu and desktop shortcuts; macOS dmg (Apple silicon), ad-hoc signed; Linux AppImage and deb. A GitHub Actions workflow builds all three on their own OS. The installed app and `npm start` share one data folder (`stickman-tutor`, pinned in main.js because productName "Sticky" would otherwise move it). Opening Sticky twice brings the running stickman out (single-instance lock). Windows gets a tray icon. The logo is the stickman himself, waving, generated from the engine's bones and face (`tools/build-logo.mjs`).
Alternatives: Electron Forge (more opinions, same result for our needs); only documenting `npm start` (not usable by ordinary users); one-click install of the CLI inside the installer (left to Settings → AI, which must first work on Windows, I-246); per-machine Windows install (needs admin).
Consequences: unsigned builds show SmartScreen / Gatekeeper warnings until certificates are bought (I-54); no auto-update yet; no Intel Mac build; the Windows installer is about 210 MB. A package the renderer loads must be in `dependencies` (the hand font moved there).
References: [release how-to](docs/how-to/release.md), [features](docs/reference/features.md), [package.json](package.json) `build`, I-247, I-54.

## D-040 — Show me: the stickman narrates each step in his own words

Date: 2026-12-11. Status: implemented, awaiting owner verification. Reverses part (2) of [D-038](#d-038--ui-review-1-fewer-controls-unpaced-written-answers-drawings-that-stay).
Context: testing a "how turtle works" answer, the owner wanted the drawing explained "in his language with ease in chat bubbles", so that a future text-to-speech voice can read it. Since D-038 a step's bubble was hidden while its card line was highlighted, because the caption repeated that line; during Show me the stickman stood silent.
Decision: a kit caption is the stickman talking the learner through what is drawn at that moment: everyday words, short, "see", "now", "watch", never the card line copied or reworded, and written to be heard (no code, brackets, symbols, markdown or emoji; code and maths in words). The bubble shows on every step; only a caption that repeats the highlighted line (older saved lessons) is still left out (`repeatsLine`, 75 % of its words in the line).
Alternatives: keep captions as card lines with no bubble (silent stickman, nothing for a voice to say); a second caption field next to `caption` (a format change for the same result); fold the card while the drawing plays (not asked; left open).
Consequences: the kit prompt changes (its version is hashed, so cached and stored kit lessons are not reused for new asks). The card and the bubble now say different things at once, which may split the learner's eyes; not yet checked with live answers (I-233). Text-to-speech was removed in D-035; captions are now ready for one.

## D-039 — Written first; drawings only when asked

Date: 2026-12-11. Status: implemented, awaiting owner verification. Supersedes the part of D-036 where a how or compare question drew by itself.
Context: the owner asked "why is it drawing for every question". Small talk ("how are you") was misread as a how question (I-232, fixed), and every real how/why question and comparison drew automatically.
Decision: with the default setting, now named **Draw when I ask**, every answer is written first. It is drawn only for **Show me** (shown yellow on how and compare answers) or explicit words ("draw it", "show me", "with a diagram", "animate"). **Always draw** is unchanged. Owner: "that setting was ok like the previous one, Show me button".
Consequences: answers arrive in 2 to 5 s instead of 10 to 15 s, and a drawing (about $0.02, Medium or better) is paid only when wanted. The question type still shapes the written answer and highlights Show me.
Alternatives: keep drawing how/compare questions (felt like a drawing for everything); a third setting choice (more to explain, little gain).

## D-038 — UI review 1: fewer controls, unpaced written answers, drawings that stay

Date: 2026-12-11. Status: implemented by the agent on branch `answer-card`; awaiting owner verification. Changes parts of [D-036](#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words).
Context: the owner asked for "a better UI that actually makes sense" and allowed removing clutter on the agent's judgment rather than earlier instructions. A tester reviewed the card on Linux with canned and two live answers ([shots/ui-review/review-1.md](shots/ui-review/review-1.md), R-1 to R-19): the drawing vanished 3 s after its last step, its bubble was about 8 px and repeated the highlighted card line, a broken kit lesson was saved for reuse, the wait showed two Stop buttons and a speed menu, written answers dripped in for 25 s, and Circle was hidden behind a setting.
Decision: (1) the finished drawing stays in its patch until the card closes or something new is asked, with a "Replay drawing" chip; (2) a kit step whose line is highlighted in the card has no bubble, other bubbles are at least 14 px; the patch fills the free room up to 900 px; (3) a stray `title=` line no longer ends a kit block, and a lesson with a failed step, a missing-object warning or a skipped line is never kept in the kit library; (4) one status row with one Stop while waiting ("Thinking…", "Drawing it… (about 15 s)", "Writing the answer…"), the step bar only once a drawing plays, on one row, without the speed menu; (5) written answers appear as fast as they stream, with no paced reveal, no "Show the whole answer now" and no lesson controls; the stickman's says that repeat the card are left out; drawings keep their pacing; (6) the "Full chat panel" setting is removed: Circle is always in the card, the model is in Settings only, Temporary chat is in the History drawer; (7) Settings has four tabs and the text size moved there from A−/A+; (8) chips fit the answer; (9) the first launch says how to ask.
Alternatives: keep the bubble but shorten it (needs the model to write a second, shorter caption: a prompt change, not done); a caption bar inside the patch (still the same sentence twice); keep the full panel as a setting (it existed only to hide Circle, one of the two main ways in); keep the speed menu in the card (Settings already had it).
Consequences: on 2026-12-09 the owner asked for the simple ask box with the full panel as a setting ("the first one was right, or make the panel a setting"); this reverses the setting part. The simple look is kept by hiding the model and Temporary chat instead, and File and Circle while a lesson plays. Written answers have no Pause (nothing to pause). A step whose highlighted line does not match its caption (the n-th point fallback) loses its words; not seen in the canned replays. Kit sub-labels are still under 12 px at 1280x800 (the patch is only about 600 px wide there).
References: [answer-card tracker](docs/working/answer-card.md), [product design](docs/explanation/product-design.md), I-196 to I-214.

## D-037 — Real pictures from several free libraries, not only Commons

Date: 2026-12-11. Status: implemented, awaiting owner verification (I-189). Extends D-018.
Context: the owner asked whether Sticky could use any image or drawing from the internet, for free. D-018 had kept to Wikimedia Commons for clear licences.
Decision: the `photo` search asks four free, keyless libraries at once: Wikimedia Commons, the lead pictures of matching Wikipedia articles (free files only), Openverse (about 800 million Creative Commons and public-domain pictures from Flickr, museums and others) and, for space topics, NASA's image library. Hits are tried in turns across sources, up to three vision checks a photo (was two). Every picture keeps its author, licence and source under it. Downloads come only from those libraries' own image servers.
Alternatives: Google Custom Search, Brave, Bing or SerpAPI image search (need a key, have paid tiers, and results carry no licence); scraping Google Images (against its terms and blocked); Openverse with full-size pictures from their original hosts (any host on the internet; its thumbnail proxy is enough at ~600 px).
Consequences: search takes about 0.6 to 2.5 s (measured on Linux 2026-12-11; Openverse's anonymous API sometimes took 16 s or gave a 504, so it only gets 1 s after the others answer). A third vision check can be paid when the first two pictures are wrong. Openverse licences include NonCommercial and NoDerivatives ones: fine for personal use, worth reviewing before Sticky is sold. The privacy rule is unchanged in kind: only the search words leave the computer, now to four services instead of one. The prompts still say "Wikimedia Commons" in their wording; their search words work for every library, so they were not changed.
References: [photo.js](brain/photo.js) `searchAll`, `IMAGE_HOSTS`.

## D-036 — One answer card; drawings only when they help, decided from the question's words

Date: 2026-12-11. Status: built at the owner's request on branch `answer-card`; awaiting owner verification.
Context: the owner sent a screenshot of a "what is a turtle?" answer: the notes panel sat top left, the ask box bottom right, nothing tied them to each other or to the stickman, they used different styles, and the answer was chatbot text with nothing shown. The owner asked for one proper UI for asking, the answer and the lesson controls (pause, next, previous, didn't understand, stop, the screenshot), and for a board that comes only when something needs drawing, in the spirit of HeyClicky. The mockup agreed in the conversation: one card held by the stickman.
Decision: one **answer card** beside the stickman replaces the notes panel, the ask box and the floating lesson bar ([chat.js](renderer/chat.js), [card-layout.js](renderer/card-layout.js)): header (question, A−/A+, History, ⚙, ×; drag to move), "Did you mean" chips, a source strip (screenshot thumbnail, selection, file), the answer lines with the current kit step's line highlighted, a step bar while a drawing plays, chips after an answer (Show me, Simpler, Example, Copy, replay) and the composer. A drawn answer is a kit lesson in a frameless 16:9 **drawing patch** beside the card, with no whiteboard, dim or handles; ⤢ gives the old board size. Whether to draw is decided locally from the question's words ([qtype.js](brain/qtype.js), `answerMode` in [index.js](brain/index.js)): with Settings → Answers → "Draw when it helps" (default), a how/why question, a comparison, explicit draw words or Show me draw; everything else, and a screenshot, selection or file without such words, gets a written answer. "Always draw" draws every answer. Each question gets a local type (define, how, compare, page, solve, other) and the prompt gives one answer shape per type (`PROMPT_VERSION` v48). Every drawing runs on at least Medium (Sonnet): a kit lesson asked on Low runs on Medium (`kitTier`).
Alternatives: keep the notes panel, ask box and lesson bar separate (the owner's complaint); let Claude decide when to draw (rejected on 2026-12-02, still rejected: words only); always draw on the whiteboard (slow and costly for a definition); draw on the bare screen without a patch (illegible over busy text).
Consequences: drawings cost more on Low (Sonnet for every drawing). The engine's whiteboard stays for engine lessons (the fallback when a kit lesson fails), Circle page marks and 3D board lessons. The separate notes panel, simple ask bubble and floating lesson bar code is gone; Go deeper left the UI (I-183). On Linux the overlay draws only inside its X11 shape, so the picture and the patch had to be added to the reported rects (I-180). README screenshots are stale (I-187).
Supersedes: the separate notes panel of [D-034](#d-034--the-answer-text-first-a-notes-panel-and-the-prompt-decides); for kit lessons, the board of [D-032](#d-032--claude-draws-with-an-animation-kit-the-engine-directs) and its Low = engine rule; the "board only from the Whiteboard switch" parts of [D-015](#d-015--circle-explains-on-the-page-the-board-only-on-request) and [D-016](#d-016--whiteboard-off-means-nothing-opens-circle-animates-the-page-itself) for the user's own questions; the 2026-12-02 rule that the board comes only when the user turns it on ([changelog](changelog.md), "Model slider, whiteboard only on request"; loosened 2026-12-09 to the question's explicit words), now extended to the question's type. Claude still never picks.
References: [answer-card tracker](docs/working/answer-card.md), [product design](docs/explanation/product-design.md), I-159, I-167, I-168, I-171, I-175, I-180 to I-187.

## D-035 — Remove the friend, climbing, spoken voice, PDF reader window and growth

Date: 2026-12-11. Status: made by the agent at the owner's request ("remove whatever you think is useless, keep guidance and 3D"; "keep the throwing and bouncing"); implemented on branch `remove-extras`, awaiting owner verification.
Context: the owner wants the product focused on its core loop: ask (or take a screenshot), get the notes, and see it animated on request, plus guidance and 3D. Several features had no learning value, carried licence risk or needed a separate rendering path, and each one added prompt text, settings, test hooks and open issues.
Decision: remove (1) the visiting friend and its two-player games, macOS window climbing (`climb`, the JXA window watcher, the `perch` pose) and the old tray demos "Bird hunter" and "Witness positions"; (2) the stickman's spoken voice (Kokoro text-to-speech, settings `voice` and `voiceName`, the prompt's spoken-teacher rules and `speak=`): Settings → Voice becomes **Talk**, with only hold-to-talk (Whisper) left; (3) the separate PDF reader window ("Read a PDF together…", `reader/`, ReaderRunner, the reader and reader-chat prompts); (4) growth (`brain/growth.js`: the lesson journal, moves learned from watched lessons, pace, the "HISTORY WITH THIS USER" prompt block, `growth.json`, Settings → Memory "Lesson habits"). Kept: guidance, 3D cards and models, Circle, glide to ask, hold-to-talk, throwing and bouncing, the learning profile, idle life, built-in recipes and a lesson's own `recipe … end` block ([recipeblock.js](brain/recipeblock.js)). PDFs still open through Open a file, drop or attach ([context.js](brain/context.js)). Old settings keys `friends`, `climb`, `voice` and `voiceName` are deleted on load. The desktop prompt version goes from v45 to v47.
Alternatives: keep the features off by default (they would still cost prompt text, tests and issue upkeep); remove throwing and bouncing too (the owner chose to keep them); remove the learning profile too (deferred: it is wired into threads and prompts).
Consequences: the GPL-licensed `phonemizer` (espeak-ng) leaves the dependency tree (I-43); `kokoro-js` goes, and `@huggingface/transformers` 3.8.1 becomes a direct dependency for Whisper. Lessons are silent; old saved lessons with `speak=` still play (the key is ignored). Cached lessons from older prompt versions no longer match. `memory.signal('doubt')` lost its only caller. Fifteen reader, growth, climbing, friend and voice issues close with the features.
Supersedes: [D-010](#d-010--local-opt-in-voice-with-a-voice-picker), [D-005](#d-005--own-the-pdf-surface-and-resume-after-doubts), the growth half of [D-006](#d-006--separate-knowledge-level-lesson-depth-and-growth) and the friend part of [D-007](#d-007--companion-motion-and-feature-removals).
References: [changelog](changelog.md), [issues](issues.md) (I-2–I-6, I-16, I-23, I-25, I-43, I-45, I-51, I-53, I-70, I-114).

## D-034 — The answer text first: a notes panel, and the prompt decides

Date: 2026-12-09. Status: approved by the owner (the plan and three choices, 2026-12-09); implemented on branch `text-first-answers`, awaiting owner check.
Context: the owner found explanations poor next to a plain chatbot answer (the same finding as I-72): asked "explain this page simply, like a kid" or "how does backprop work, in short", ChatGPT or Claude give clear, easy notes. Sticky's prompts capped every answer, whatever the user asked: 1 to 3 bubbles of at most 12-16 words, a note card of 2 to 6 items of 2 to 5 words, at most 5 marks in Circle. Kit lessons wrote the animation directly, with no plain answer behind it (the prompt even says not to plan), and the judge's remaining complaints were mostly in the scripts: a caption that disagrees with the drawing, a missing step (I-169).
Decision: every desktop and Circle answer (quick, whiteboard, kit; not the PDF reader) carries THE ANSWER TEXT: the answer a good chatbot would give to the same prompt, written as `answer text="..." [kind=head|item|row|tip]` lines and shown in a notes panel beside the stickman ([notes.js](renderer/notes.js)). The user's prompt decides its length, style and coverage ("like a kid", "short notes", "the whole page"); the fixed caps are gone, and the learner's wishes (`wishesFor`) now reach quick answers and Circle too, with two new ones ("like a kid", "the whole page"). Whiteboard off: no animation; the stickman points at the page (Circle) or at the line (own questions) while the panel fills. Whiteboard on: in the same call, all answer lines come first, then the kit steps (or the engine's board lesson on Low) animate that text. The panel stays after the answer (Copy, fold, ×) until the next answer. Owner's choices: a notes panel (not longer bubbles or chat history only); one call (not a text call, then an animation call); scope = own questions, Circle, selected text and files (not the PDF reader).
Alternatives: two calls (cleaner, but the animation starts several seconds later and costs more); turning the text into animation with rules and no model (the old engine, 4.4/10 on the bench); text converted into structured explainer parts (I-161 scored lower); longer bubbles only (nothing left to reread).
Consequences: the product constraint "avoid paragraph-heavy lessons" changes: the panel carries readable notes, the bubbles stay short. Kit and board lessons write the text before the first step, so the first animated step comes later (not measured yet); the text shows at once meanwhile. More output tokens per lesson (not measured). The note card (`note`) is no longer in the quick prompts; old replays still play it. Prompt versions change (hashed). Not yet checked with live AI answers or judged on the bench (I-170).
Update 2026-12-11 ([D-036](#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words)): the notes panel is now the answer area of the answer card ([notes.js](renderer/notes.js) `AnswerNotes` writes into it); "Whiteboard on/off" became "Always draw" / "Draw when it helps", where the question's type and words decide; a new `kind=alt` line gives other meanings as chips.
References: [brain/prompt.js](brain/prompt.js) (`ANSWER_TEXT`, `wishesLine`), [renderer/notes.js](renderer/notes.js), [renderer/screen.js](renderer/screen.js) (`do_answer`, `placeNotes`), I-170.

## D-033 — MathJax for formulas in kit lessons

Date: 2026-12-09. Status: approved by the owner ("okay keep mathjax, commit it", 2026-12-09); implemented.
Context: kit lessons showed formulas as plain text (`A = 1000 x 1.10^t`). Claude writes LaTeX well and in few tokens. The kit card is sealed (no files, no network) and draws everything on one canvas, so the zoom, fades and overlap checks apply to all of it.
Decision: `K.math(tex)` asks the app through `K._host`; the main process typesets the TeX with MathJax 3 (`mathjax-full`, loaded on first use, results cached) into an SVG whose glyphs are paths, and the card draws it on the canvas like a photo. Bad TeX warns and shows plain text. This is a second exception to the dependency-free rule (after three.js, D-017); it runs in the main process, never in the card.
Alternatives: KaTeX (smaller and faster, but its output is HTML that needs its font files: the card cannot load them, so it would need fonts packed into every formula or HTML floated over the canvas outside the kit's zoom, fades and overlap checks); formulas from K.text pieces (what lessons did; unreadable for fractions and roots); Mermaid-style libraries (not for formulas).
Consequences: a larger app download (MathJax is bigger than KaTeX; not measured). 2-13 ms a formula after a ~120 ms first load. Claude must double backslashes inside JS strings; the kit repairs the common single-backslash cases.
Update 2026-12-09 (I-166): the owner chose the 2026-12-08 kit prompt, so `K.math` is no longer described to Claude; the code and MathJax stay, and its docs moved to [kit-explainers.md](renderer/kit/kit-explainers.md) until it is tested back in.
References: [brain/mathsvg.js](brain/mathsvg.js), [renderer/kit/kit.js](renderer/kit/kit.js) (`K.math`), [renderer/kit/kit-explainers.md](renderer/kit/kit-explainers.md), I-162, I-166.

## D-032 — Claude draws with an animation kit; the engine directs

Date: 2026-12-09. Status: approved by the owner ("okay go ahead", 2026-12-09); being built, not yet in the app.
Context: tester feedback (I-72) and the rendered bench showed engine lessons scoring 4.4/10 with a vision judge on seven bench questions. Three spikes (changelog 2026-12-08 and 2026-12-09) compared alternatives on the same questions and judge: Claude writing a whole canvas animation per question scored 8.0 but took 88-204 s to write; a reusable animation kit written once by Claude, with a short streamed script per question, scored 7.1 with the first step ready in 2.2-3.9 s at $0.02-0.05 a lesson (Sonnet, effort low); Haiku with the kit scored 3.4.
Decision: whiteboard lessons are drawn by the kit `K` (one canvas, general parts plus domain parts, `K.custom` for anything else) running AI-written step scripts in a sandbox; Sonnet writes the steps, streamed so each plays as it arrives. The engine stays the director: the stickman, speech and voice, pause, replay, follow-ups and the part menu, and it remains the fallback when a kit lesson fails. The kit grows from bench findings and from what users ask; lessons that pass checks are kept and replayed.
Alternatives: keep growing engine verbs (4.4 on the bench); whole AI-written animations (8.0 but minutes to start); Manim or other video rendering (render minutes, large install, not live, against the "do not generate video" constraint); Haiku for speed (3.4).
Consequences: AI-written lesson code runs only in a sandboxed iframe with no app bridge or network (as D-019 for 3D). Prompt contract and versions change for kit lessons. The bench judge uses the same model family as the writer; scores are trends, checked by eye. Supersedes, for whiteboard drawing, the "grow through engine verbs" part of D-003; D-003's data-first idea carries on as the kit and its library.
Update 2026-12-11 ([D-036](#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words)): kit lessons draw in a frameless drawing patch beside the answer card, not on the whiteboard (⤢ gives the old board size); a kit lesson asked on Low runs on Medium (Sonnet), so Low no longer means the engine. `STICKY_KIT_LOW=1` keeps Haiku for trials (I-159).
References: [tools/spike-kit](tools/spike-kit), `tools/spike-codeanim` (removed 2026-12-09; in Git history), [tools/bench-render.js](tools/bench-render.js).

## D-031 — English only

Date: 2026-12-08. Status: requested by the owner ("remove hindi, keep it English language only"); implemented; owner reported it checked on Linux 2026-12-08 (cases not recorded). Supersedes the Hindi and Hinglish choices recorded under I-97, I-123 and I-45 (changelog 2026-12-06).
Context: Hindi support had grown into a second speech path (own Devanagari phonemes and Hindi Kokoro voices), language detection in Whisper, a LANGUAGE line and Hinglish detection in the prompts, Hinglish guidance words, and a landing-page card. The owner found the Hindi voice laboured, it added prompt rules every lesson paid for, and the owner chose to focus on lesson and animation quality in one language.
Decision: Sticky hears, writes and speaks English only. Every lesson, chat and guidance prompt says to answer in English whatever language the question or content is in. Whisper is always asked for English. The Hindi voice path, `brain/hindi-speech.mjs`, `brain/hear-language.mjs`, the `spoken` language tag, Hinglish word lists and the landing page's language card were removed.
Alternatives: keep Hindi behind a setting (keeps the code and prompt cost); keep following the question's language without Hindi-specific code (the owner asked for English only).
Consequences: prompt versions changed (desktop `v45`, chat `c6`; Circle's hash changes with its text), so earlier cached lessons are not reused. Saved-text search still accepts Devanagari and Hindi number spellings (`brain/retrieval.js`, `brain/threads.js`), because pages the user reads may contain them; that is search, not the app's language. The GPL phonemizer question (I-43) is unchanged: the English voice uses it too.
References: [brain/prompt.js](brain/prompt.js), [brain/speech-worker.mjs](brain/speech-worker.mjs), [brain/hear.js](brain/hear.js), [renderer/guide.js](renderer/guide.js).

## D-030 — Guidance sends only the one window the user picked

Date: 2026-12-07. Status: approved by the owner; implemented, owner-verified on Linux 2026-12-07. Linux only so far: on macOS and Windows a "how do I…" is answered as an ordinary question.
Context: the owner asked for step-by-step help with "how do I…" questions in other apps (for example ordering on Swiggy): the stickman runs to the thing to tap, waits for the tap, then shows the next step, like Clicky but better. Each step needs a fresh picture of the app, and a glided crop is too small to plan from. The product rule was "send only the selected region; never the full screen". Clicky sends every monitor on each key release.
Decision: guidance sends a picture of the one window the user picked in the desktop's share dialog (ScreenCast portal, window type, cursor hidden), at each step, never the whole screen or other windows. The choice is remembered with a restore token in the app's data folder until the user revokes it. Steps that would show passwords, OTPs, PINs, card, UPI or bank details are "private": the stickman says what to do and no picture is taken until the user says done or presses Next. Sticky never presses pay, place order, delete or send for the user; it does not click at all. The window is found on screen by matching it against a local screenshot that is never sent.
Alternatives: the whole screen each step (Clicky's way; sends unrelated windows); a glided crop each step (misses the rest of the app, needs a glide per step); the accessibility tree instead of pictures (not available for most web content on Linux Wayland); continuous video to the model (cost, and the whole time on camera).
Consequences: one model call per step on the user's allowance (a 1280 px picture). Linux only for now (portal and PipeWire through the system Python with GStreamer); macOS and Windows need their own window capture. The window is assumed not to move after it is located. AGENTS.md's privacy constraint and the landing page now name the window rule.
Addition 2026-12-12 (owner, I-244): guidance starts only when asked for: the card's **Guide** button, or the explicit words "guide me", "walk me through", "take me to", "navigate to". "How do I / how can I / how to / where do I" questions are answered instead. Reason: "how can i solve it" about an attached screenshot started guidance and the desktop asked to share a window; the owner asked for an option rather than a share request on ordinary questions. Rejected: keeping the word list and only excluding attached sources (other ordinary "how can I…" questions would still ask to share).
References: [brain/guidance.js](brain/guidance.js), [brain/windowcast.js](brain/windowcast.js), [brain/windowcast.py](brain/windowcast.py), [brain/winlocate.js](brain/winlocate.js), [brain/guide.js](brain/guide.js), [renderer/guide.js](renderer/guide.js), [glide-ask tracker](docs/working/glide-ask.md).

## D-029 — Clicks pass through the dim on Linux

Date: 2026-12-07. Status: implemented, awaiting user verification (I-136).
Context: on Linux the overlay's X11 shape is both where it draws and where it takes clicks. A dimmed screen is drawn everywhere, so every click went to Sticky; I-32 (2026-12-02) made the first click lift the dim instead of stopping the lesson, but that click was still eaten and the owner could not use other apps while a lesson played ("I can't do my task, like clicking anything").
Decision: keep the whole-screen shape for drawing and let the mouse through with `setIgnoreMouseEvents(true)` whenever the cursor is not over one of Sticky's interactive rects, decided in the main process by polling `screen.getCursorScreenPoint()` every 40 ms only while the screen is dimmed ([brain/pass-through.js](brain/pass-through.js)); a press on the overlay holds the mouse until the button is up. The dim stays up for the whole lesson on Linux (it gives drawings contrast on the bare desktop). macOS and Windows keep their forwarding-based behaviour, where a click on the dim still lifts it.
Alternatives: drop the dim in bare and quick lessons (loses the contrast the drawings rely on); shape only the interactive rects and draw the dim elsewhere (X clips drawing to the shape, so the dim would vanish); a renderer-driven toggle from `pointermove` (on Linux the window gets no moves once it ignores the mouse, so it could never turn itself back on); forwarding (`{ forward: true }`) is not supported on Linux.
Consequences: up to 40 ms after the cursor reaches a Sticky thing before it takes the click; a timer runs only while dimmed. Real-input checking was not possible on the owner's GNOME XWayland (XTest does not move the pointer); the X shapes were read back instead. Supersedes the Linux part of I-32.
References: [main.js](main.js) `setHitRects`, `hold-pointer`; [stage.js](renderer/engine/stage.js) `reportHitRects`; [tools/test-clickthrough.js](tools/test-clickthrough.js).

## D-028 — Hold-to-talk with local Whisper and the desktop's shortcut portal

Date: 2026-12-06. Status: implemented; the owner reported Ctrl+Alt+V working on Linux 2026-12-06 (I-122).
Context: the owner asked to talk to the stickman without typing, and to interrupt it mid-lesson with another question that it answers before going on (inspired by Clicky, whose original is push-to-talk with cloud speech services). The owner chose true hold-to-talk over tap-to-talk, a detour-then-resume over replacing the lesson, and Whisper small over base or Moonshine (Hinglish users). Electron's `globalShortcut` reports only a key going down, and the owner's desktop is GNOME 50 on Wayland, where an X11 key hook (uiohook) only sees keys while an X11 window is focused (the I-14 limit).
Decision: the key is read through the GlobalShortcuts portal on Linux Wayland (it reports press and release whichever app is focused; checked on GNOME 50), through uiohook-napi elsewhere, and through `globalShortcut` as a press-again toggle if neither works. Speech becomes text on this computer with Whisper small (transformers.js, encoder fp32 + decoder q8, 490 MB, 2.1 to 2.5 s for a short question on a Ryzen 5 5600H with one thread per core). Whisper and Kokoro share one worker thread, because two workers each loading onnxruntime-node crash the process (Kokoro was removed in [D-035](#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth); Whisper keeps the worker). The microphone is open only while the key is held; only the text goes to the provider. A question during a lesson pauses it while the learner speaks and is heard, then plays as a detour through the "Explain this part" machinery (a separate brain, so the lesson's stream is not cancelled), answered in 2 to 5 lines that lead back; the stickman finishes its sentence while the answer is being written.
Alternatives: tap-to-talk with silence detection (no native module, but the owner wanted hold); uiohook everywhere (deaf over native Wayland apps); cloud speech-to-text such as AssemblyAI or ElevenLabs (keys, cost, audio leaves the computer; the owner may move the voice to ElevenLabs later); Whisper base (1.2 to 1.5 s, weaker on accents and Hindi); Moonshine (fast, English only); whisper.cpp (faster, but a native build per platform); answering the spoken question before finishing the current sentence (the sentence would have to be cut and restarted; finishing it hides the answer's latency); always-on listening with barge-in (the stickman's own voice would trigger it without echo cancellation, and the microphone would be open all the time).
Consequences: turning Talk on downloads 490 MB once and writes a hidden `.desktop` file on Linux; GNOME asks once to allow the shortcut. While Whisper works, a queued spoken sentence waits (one job at a time; hearing goes first). transformers.js does not detect the spoken language, so speech was read as English (I-123). Addition 2026-12-06 (owner's choices): Whisper now picks English or Hindi at its first decoder step, with no setting, and a question asked in Hindi is answered in Hinglish, not Devanagari, because the voice cannot read Devanagari (I-45). Rejected: a language setting (switched by hand), Devanagari answers (silent stickman). The same day the owner found Hinglish read by the English voice hard to follow, so Devanagari is now spoken by Kokoro's Hindi voices through our own Devanagari-to-phoneme rules (`brain/hindi-speech.mjs`), and Hindi/Hinglish answers write `speak=` in Devanagari while Hinglish bubbles stay in English letters. Rejected for this: espeak-ng for Hindi phonemes (a GPL system dependency per platform, I-43), rules that read Hinglish in English letters (its spelling is too loose: "the" can be थे or English "the"), another TTS engine (hundreds of MB more and slower, see the research notes). uiohook-napi is a native dependency (prebuilt N-API binaries); macOS and Windows are untested and macOS needs Accessibility permission for it. Installing it with npm re-extracted Electron, which resets `chrome-sandbox`'s root ownership on Linux.
References: [talkkey.js](brain/talkkey.js), [talkkey-portal.py](brain/talkkey-portal.py), [hear.js](brain/hear.js), [speech.js](brain/speech.js), [speech-worker.mjs](brain/speech-worker.mjs), [talk.js](renderer/talk.js), [app.js](renderer/app.js) `heardQuestion`, `askAside`; [main.js](main.js) `updateTalk`, `ask-aside`.

## D-027 — One chat surface, built in two phases

Date: 2026-12-06. Status: phase 1 implemented and verified by the owner on macOS 2026-12-06; phase 2 (old ask code deleted) on `main` since 2026-12-06 (`e81aebb`); the owner skipped the macOS check, so it is not user-verified.
Context: the big ask box (first question) and the slim chat bar (D-025, follow-ups) repeated File, Circle, History, New and the conversation title, so a user met two surfaces for one conversation. An Astryx and Hallmark audit also found emoji used as icons, nested bordered cards, middle-dot strings, hard-coded colours and missing focus rings. The plan is [chat-unification-plan.md](docs/working/chat-unification-plan.md).
Decision: one composer, one owner (`createChat` in `renderer/chat.js`), one text field that stays the same element from the first ask to follow-ups. The owner chose: Whiteboard and Model always visible in the chat on a row under File and Circle, with Temporary chat as a chip (design B, no Options popover); a split into phase 1 (one DOM, one owner, restyle with the Astryx tokens) and phase 2 (delete the old ask code in `app.js`, `desktop.css` and `index.html`); accepting that the chat can overlap a nearly full-screen whiteboard, reusing the existing placement rule (beside the board when 344 px or more is free); and keeping a small visual link from the stickman, now a nod instead of the speech-bubble tail. All D-025 and D-026 behaviours stay.
Alternatives: Options popover for Whiteboard and Model (rejected: they change per question); a candidate-search placement (deferred); one large change (rejected: `app.js` ask code is entangled with idle, friend and part-menu guards).
Consequences: `openAsk` and `closeAsk` in `app.js` now route to the chat; the old ask box code is unreachable but still present until phase 2. The desktop test harness and capture tools still look for `#ask` and `#chat-dock` and need adapting before they pass.

## D-026 — Temporary chats, a visible history limit, and history questions

Date: 2026-12-06. Status: implemented, verified by the owner 2026-12-06.
Context: history held 30 conversations and silently dropped the oldest; there was no way to ask a question that leaves no trace; a question about the user's own past could not be answered; conversations could not be searched or renamed.
Decision: the limit is chosen in Settings → Memory (30, 100, 300) with a count and the rule that the oldest goes when full. A temporary chat swaps the brain's stores for an in-memory database and drops the profile, lesson journal and lesson cache, so nothing is written and nothing about the user is read; switching it off puts the real ones back. A question that names the user, the past and something they did gets a short local list of other conversations (newest first, within the time asked for), and no other question sees other chats. Search is plain word matching; rename is one field.
Alternatives: a flag on each question (a follow-up would not know the earlier private turn); sending all history to the model (cost, privacy); undo for a deleted conversation (the two-click delete already guards it; not built); preferences with evidence (not built).
Consequences: a history question inside the current conversation finds nothing new, as that chat is already in the note. Wording-based detection can miss a history question phrased unusually. Search misses synonyms.

## D-025 — A chat bar that stays, and questions as detours

Date: 2026-12-05. Status: implemented, awaiting user verification. Written as D-023 on the `chat-ui` branch; renumbered at the merge of 2026-12-06.
Context: the ask box closed as soon as an answer started, so every follow-up began with another tap; a follow-up during a lesson replaced it (I-74); the conversation could not be seen.
Decision: a slim bar stays during the answer; typing pauses the lesson and the answer plays as a detour; History shows the stored turn summaries as short cards. The previous circled image is sent only on request (I-34, I-36; the rules are in D-024).
Alternatives: keeping the big box open over the stickman (covers the explanation); a full transcript window (paragraph wall, needs full turn records).
Consequences: a follow-up that needs details from the circle needs the switch. Stored turns (D-022) hold the answer, so History shows it, but not the pictures or board.
Addition 2026-12-06 (verified by the owner the same day): the bar also carries File, Circle, Previous circle and + New. Without them the model asked for a switch that was not on screen, and attaching anything meant stopping the lesson to open the ask box. The mid-lesson brain is given the main brain's held circle (memory only) for each question.

## D-024 — A fixed thread budget, and the circled picture only on request

Date: 2026-12-06. Status: implemented, accepted by the owner 2026-12-06. Supersedes the automatic reuse of a circled image for ten minutes (owner, 2026-12-01).
Context: the note grew to a character limit and then dropped whole old turns; repeated memos filled it (I-107); every follow-up within ten minutes of a circle resent the picture (I-36).
Decision: hold the note near 1,250 estimated tokens. The newest turns go in full; older ones become one line each plus the exact figures they carried, derived from the saved turns without an AI call. The last circled image stays in memory and is sent only when the user switches on "Previous circle"; otherwise the model is told it is not attached.
Alternatives: summarising old turns with a model call (spends the user's allowance, and tests did not show a need); a stored checkpoint table (a second copy to keep in step); guessing from the wording when to resend the picture.
Consequences: a follow-up that needs a detail only the picture shows needs one extra tap. Older turns are shortened by length, so nuance in them is lost to the note, though saved source text can still be recalled.
References: [note.js](brain/note.js), [tracker](docs/working/short-term-memory.md).

## D-023 — Source text is saved, and follow-ups get matching parts

Date: 2026-12-06. Status: implemented, user-verified 2026-12-06.
Context: only a short memo of a page was kept, so an exact detail asked many turns later could be lost and the model then claimed the page did not contain it (I-106). The owner approved saving the text and sending matching parts again.
Decision: keep the extracted text before trimming, as passages with an FTS5 word index, in the thread's database. A follow-up without content of its own gets nothing for pure rewording, everything if it fits about 1,100 tokens, otherwise a recap sample, the best word matches, the start of the latest source, or a note that nothing matched. Choosing is local. A conversation can be deleted with its text.
Alternatives: resend the whole file every time (about 12,000 extra tokens for 20 pages, estimated); a local embedding model now (a 118 MB download without evidence it is needed; planned to be measured in M5); an AI call to choose passages (spends the user's allowance).
Consequences: more of what the user reads stays on disk, unencrypted, and parts go to the provider again. Word matching can miss synonyms and cross-language wording.
References: [retrieval.js](brain/retrieval.js), [tracker](docs/working/short-term-memory.md).


## D-022 — Conversation history in SQLite, saved when asked

Date: 2026-12-06. Status: accepted; user-verified 2026-12-06.
Context: a turn was written to `threads.json` only after its answer and pictures finished, so stopped or failed questions vanished; text was clipped when stored; saving a late answer made its thread current again (I-108). The owner asked to save the entire thread.
Decision: keep threads in `<userData>/history/history.sqlite` through Node's built-in `node:sqlite`, no new dependency. Save the question at Ask, record its ending once, store the whole answer script, and clip only when building the request. Only Ask, + New and picking a thread change the current one. Import `threads.json` once and leave it.
Alternatives: keep one JSON file (rewritten whole on every save, no search); one append-only JSON-lines file per thread, as in the Pi agent (simple, but searching across threads and deleting derived data would be our own code). SQLite also carries the full-text search planned for stored source text.
Consequences: more of each conversation stays on disk. The database is synchronous in the main process. Going back to an older build shows only what was in `threads.json` at import.
References: [threads.js](brain/threads.js), [build plan](docs/working/memory-build-plan.md), I-106, I-108.

## D-021 — 3D models float on the screen, and the learner's zoom stays

Date: 2026-12-05. Status: implemented, awaiting user verification (I-103). Supersedes the "3D card is a paper card" part of D-017 and the "lit backdrop" of D-019; the three.js renderer, the sandbox rule and the card's lesson verbs are unchanged.
Context: the owner asked that a 3D model not be made "inside a whiteboard" but overlaid on the screen, zoomable with the scroll wheel, and that it "remain zoomed until I zoom out". Every 3D card drew a cream paper card with a hand-drawn frame (a made model also a lit backdrop), which read as a small whiteboard even with the Whiteboard off. Scroll-to-zoom existed but did not stay: the card re-framed the model every frame (`fitK`) and measured it with the zoom applied, so it pulled the camera back within about a second.
Decision: a 3D model draws no paper, frame or backdrop, on the board and off it (Whiteboard off, on, and Circle; with the Whiteboard off it still opens nothing else). A soft shadow round the model's outline, a faint light rim, a floor shadow, haloed texts and light-edged leader lines keep it readable on light and dark desktops; a model touching the edge of its view fades out there instead of being cut. The layout box (`bounds()`) is unchanged, so placement and the room other things keep (top right on the board, beside the stickman off it, moved aside for a picture) work as before; what was drawn last frame (`drawnBounds()`) is the click region, the hit test for drag and wheel, and the overlap checker's box. The wheel zooms toward the cursor: the view grows round it up to 2.4 times (or the screen), then the camera moves in, from half size to six times. The zoom is the learner's: no lesson action changes it, the lesson's framing is measured as if unzoomed and the zoom multiplies on top, and only zooming back out (it snaps to 1 near 1) returns the model to the lesson's framing. Off the board the model draws under the stickman and its bubbles. The runner no longer draws its highlighter bar under a mentioned 3D model.
Alternatives: keep the card and only fix the zoom (the owner's request was the card itself); a fixed view with the camera moving in (a floating model would be cut in a hard line in mid-air at an invisible edge); the whole layout box as click region (a wheel or click in its empty corners would not reach the app underneath on Linux); resetting the zoom at a new scene or after the lesson (the owner asked that it stay).
Consequences: on a busy page the model has no backing; readability rests on its lighting and shadows (checked on grey, white and near-black backgrounds in replays). A strongly zoomed model can cover notes or the board's other things; that is the learner's choice, and zooming out restores it. On the board a grown view is still clipped to the board. Real mouse wheels and touchpads were not tested; synthetic wheel events were (SHOT_DRAG=zoom3d).
References: [card3d.js](renderer/engine/card3d.js) `zoomAt`, `stepZoom`, `fitStep`, `drawnBounds`, `fadeEdges`; [stage.js](renderer/engine/stage.js) `allBounds`, `freeScreenRects`, draw order; [runner.js](renderer/engine/runner.js) `card3dAt`, `showSentence`; [app.js](renderer/app.js) `wheelOn3d`, `SHOT_DRAG=zoom3d`.

## D-020 — One system prompt per answer form

Date: 2026-12-05. Status: implemented, awaiting user verification (I-101).
Context: every desktop request sent one 28.6k-character system prompt (Circle 34.8k): board grammar, recipes, own-picture and real-photo rules, for quick answers too, which can use none of them. A tester measured 11,603 cache-write tokens on the first call and found Haiku ignoring rules buried in it: it copied the heart-photo example into a binary-search lesson (I-86), answered Hinglish in English (I-97) and wrote 9 labels against a limit of 6.
Decision: `systemFor({answer, screen, pictures, photos, voice})` in [prompt.js](brain/prompt.js) builds the prompt from parts for the request's form: quick (answer rules, quick verbs, memory lines; no board, recipes, pictures or photos), board (board rules and whiteboard pieces; own-picture rules only at smart/best, photo rules only when photos are on) and auto (test runs: the full prompt). Circle adds its screen rules to the quick or board form. Each variant has its own version (`v43-…-q…`, `-b…`, `-a…`; Circle `s2-…`), so the CLI's prompt cache and the lesson cache keep them apart. Prewarm builds the same variant the next request will use. Examples are neutral placeholders instead of a real subject the model can copy.
Alternatives: one prompt with sections trimmed (every form still pays for the others); sending the rules for pictures and photos in the user message (not cached, paid on every request); a smaller model-specific prompt for Haiku only (two prompts per form to keep in step).
Consequences: measured on Linux 2026-12-05: quick 9,121 characters (live Haiku cache write 4,289 tokens, was 11,603), board fast 24,766 (live 10,144), board smart 26,651, Circle quick 14,625. Board prompts shrink less, because the board needs most of the grammar. Rules shared by several forms must be edited in their shared part; `prompt.test.mjs` checks that the quick prompt has no board rules and that versions differ. Switching the Whiteboard, Pictures or Photos setting starts a new cached prefix (one cache write).
References: [prompt.js](brain/prompt.js) `systemFor`, `quickPrompt`, `boardPrompt`, `screenRules`; [index.js](brain/index.js) `overlaySystem`, `prewarm`; [prompt.test.mjs](brain/prompt.test.mjs).

## D-019 — The AI writes 3D models as three.js code, run in a sandbox

Date: 2026-12-05. Status: implemented, awaiting user verification (I-83). Reopens the "Claude writes three.js" alternative D-017 rejected; first realisation of the I-48 escape hatch.
Context: the kit (D-017) builds machines from 16 part kinds, so planes, organs, animals and cars came out as balls and tubes (I-81). The owner asked for an interactive model of anything seen on a page ("a jet airplane … how it looks in 3D and inside of it … turn it around, check inside"), made by Claude or another AI, accepting the token cost, and without growing the app.
Decision: a `model3d … make=` line starts a second AI call that writes three.js code for each named part with a small helper set (lathe, extrude, tube, blob, mirror, around, row…). The code runs only in a worker inside a sandboxed iframe with an opaque origin and a no-network policy; it is stopped after 5 s a part; it returns plain arrays that the overlay checks and turns into meshes itself. The overlay never runs the code and never hands the sandbox a live three.js object. The model is streamed part by part, cached with the lesson, and stays on screen after the lesson. Molecules keep their exact shape module; the kit stays for old scripts but is no longer taught.
Alternatives: more kit kinds (always behind what the lesson needs); ready-made model libraries or downloads (app size, licences, and only what someone already modelled); text-to-3D services (keys, cost, network, mesh quality); running the code in the overlay or Node (the AI's code would reach the app bridge, files and the network).
Consequences: one model cost $0.059 with Sonnet (4,758 output tokens, 32 s, first part after 21 s) in a live Linux run; the modeller's shared block is now asked to stay short so the first part arrives sooner. Worker memory is not capped, and the sandbox is checked only on Linux (I-84). The model's accuracy is whatever the modeller draws; the lesson can only name, glow and point at its parts.
References: [model3d.js](brain/model3d.js), [model3d-build.js](renderer/engine/model3d-build.js), [sandbox3d.html](renderer/sandbox3d.html), [sandbox3d.js](renderer/engine/sandbox3d.js), [card3d.js](renderer/engine/card3d.js); screen.js `do_model3d`, `buildMadePart`, `showMade`; index.js `startModel3d`.

## D-018 — Real pictures from Wikimedia Commons, not web image search

Date: 2026-12-05. Status: implemented, awaiting user verification (I-82).
Context: the owner asked whether lessons could use images found online ("by googling") instead of pictures Claude draws, to save tokens. A drawn picture is a second model call writing a whole SVG: about $0.03 (Sonnet) to $0.07 (Opus), several seconds, and only at Medium and High.
Decision: a `photo` line fetches a real photo or diagram from Wikimedia Commons and a single small vision call checks it and finds its parts, which are ringed one at a time. It reuses the drawn picture's card and events, so `show`, glow, pointing, caching and replays work unchanged. It works at every slider position, in whiteboard lessons only, and is on by default with a switch in Settings → Lessons. The prompt (desktop `v41`) keeps it to real things whose look teaches (organs, living things, cells, places, artworks); machines and layered things stay 3D cards (D-017), ideas get neither.
Alternatives: Google or other web image search (most results are copyrighted, there is no free search API for apps, and results carry watermarks and clutter); stock-photo APIs (keys, terms and no diagrams); downloading only and leaving the parts unmarked (cheaper, but the stickman could not point at a part); asking for several candidates in one call (more image tokens for little gain); downloaded 3D models (planned under I-81).
Consequences: measured on Linux 2026-12-05, a photo cost about $0.0004 with Haiku and $0.008 with Sonnet and took 3 to 8 s; in two live benches all 10 photos requested were found on the first try. Haiku rings are usually right but sometimes include a part's label word; Sonnet's are tighter. Commons' diagrams often carry their own labels, sometimes many small ones; the check rejects crowded posters. The search words leave the computer (privacy: only the topic, chosen by the model); the image is cached in the lesson cache (about 100 to 400 KB). Each picture shows its author and licence, as CC BY-SA requires.
References: [photo.js](brain/photo.js), [screen.js](renderer/screen.js) `BoardPicture.setPhoto`, `do_photo`; [index.js](brain/index.js) `startPhoto`; [prompt.js](brain/prompt.js) `PHOTO_RULES`.

## D-017 — three.js for 3D cards inside the 2D lesson; one general card and a building kit

Date: 2026-12-05. Status: implemented, awaiting user verification (I-80). Organic and free-form shapes are planned (I-81).
Context: the owner asked why Sticky has no 3D rendering, then asked for a 3D molecule card. The first version projected balls and sticks with a little maths on the 2D canvas, because AGENTS.md kept the engine dependency-free. The owner asked why not three.js and agreed to it, asked that 3D be used only when needed, and then objected to a file per topic ("there can be infinite questions… each time will you add the files?").
Decision: lessons, the stickman, arrows and bubbles stay 2D. One general 3D card ([card3d.js](renderer/engine/card3d.js)) is an ordinary board prop. Only the model inside it is rendered by three.js, into one shared off-screen WebGL canvas copied onto the card each frame, so the dim, the camera, pointing, bubbles and layout treat it like any prop. three.js (npm `three`, imported from `node_modules`, no bundler) loads only when a lesson first makes a 3D card. Without WebGL the card draws a flat version. What is in a card is data, never code per topic: Claude writes a few `model3d` and `part3d` lines per lesson from a building kit ([kit3d.js](renderer/engine/kit3d.js): parts such as fan, casing, cone, ring, shell, gear, pipe, and layouts axis, nest, ring, row, free), and the card does cutaway, exploded view, spinning parts, flows, glow and labels. Molecules use the same card: a shape helper ([molecule-shape.js](renderer/engine/molecule-shape.js)) turns atoms and bonds into balls and sticks with textbook bond angles. New code is only for a new general part kind or a shape helper for a field with exact rules.
Alternatives: 2D-canvas projection only (no dependency, but no real lighting and no machines or organs); a full 3D engine for whole lessons (layout errors in depth, cost, GPU drain on an always-open overlay, and the stick-figure style would be lost); a module per topic (does not scale to "anything"); Claude writing three.js code per lesson (most flexible, but needs the sandbox of I-48 and is unreliable).
Consequences: AGENTS.md rule 7 names three.js as the engine's one dependency. About 2 MB loads from disk the first time a 3D card appears; the GPU is used only while one is on screen. Kit models look like textbook cutaways, not realistic objects; curved organic shapes (a real heart, an animal, a car body) come out as balls and tubes until lathe and extrude parts exist (I-81). Haiku used the card only after the prompt said when to build in 3D and gave a jet and an Earth example; how well Sonnet and Opus use it is untested.
References: [card3d.js](renderer/engine/card3d.js), [kit3d.js](renderer/engine/kit3d.js), [molecule-shape.js](renderer/engine/molecule-shape.js); runner `do_model3d`, `do_part3d`, `do_molecule`, `card3dVerb`, `card3dAt`; [app.js](renderer/app.js) drag to turn; [prompt.js](brain/prompt.js) desktop `v39`.

## D-016 — Whiteboard off means nothing opens; Circle animates the page itself

Date: 2026-12-04. Status: implemented, awaiting user verification (I-78). Supersedes the owner's 2026-12-02 "bare drawing area" choice (Whiteboard off still drew icons and diagrams in a dimmed area where the board would be) and the picture-card part of D-015.
Context: with the Whiteboard switch off, the owner still saw a small whiteboard-like area appear (board things such as icons opened the bare drawing area) and generated pictures ("drawing its own images"). The owner wants the stickman to teach on the website itself, for example animating blood moving through the arteries of a heart diagram, without opening anything or using images.
Decision: Whiteboard off = no board, no bare drawing area and no generated pictures. Board-only actions are skipped (warned), not drawn. Circle gets on-page animation: `flow` (arrowheads gliding along a path through the real vessel, wire or line, coloured by kind) and `mark style=pulse` (a beating part), plus `color=` on marks. Questions without a Circle answer with bubbles, moods, poses and a note card, because the app cannot see the page unless the user circles it (only the circled crop is ever sent).
Alternatives: keep the bare drawing area (the owner's complaint); a picture card beside the stickman (the owner does not want images when the board is off); capturing the active window for every question so the stickman can draw on it (rejected: AGENTS.md allows sending only the circled region).
Consequences: Whiteboard-off answers cost less (no picture calls, about $0.03 to $0.07 each). A how-question asked without Circle and with the board off gets no diagram; the user circles the thing or turns the board on. Flow accuracy depends on the model's pixel estimates; a point a few pixels outside a thin vessel shows. The tap menu (I-74) only works on whiteboard lessons.
Update 2026-12-11 ([D-036](#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words)): the Whiteboard switch is gone. With "Draw when it helps" a how/why question, a comparison or explicit draw words get a drawing (a kit lesson in a patch beside the answer card); other questions open nothing, as here.
References: [screen.js](renderer/screen.js) `ScreenFlow`, `do_flow`, `exec`; [prompt.js](brain/prompt.js) `SCREEN_RULES`, `ANSWER_RULES`; [index.js](brain/index.js) own pictures; I-78.

## D-015 — Circle explains on the page; the board only on request

Date: 2026-12-04. Status: implemented, awaiting user verification (I-76). Supersedes the "open a board only when drawing helps" part of D-008. Partly superseded by D-016 the same day: with the Whiteboard off there are no picture cards, and board-only actions are skipped instead of opening a board.

Context: the owner circled things on websites and got a whiteboard-like layout: a picture, `icon` or `arrow` opened a board (paper, or a paperless board layout in quick mode) and the stickman ran to its corner, away from the circled thing. The owner asked that a circled thing be explained in place, with highlights, labels, arrows, drawn shapes and images, without opening a window or whiteboard.
Decision: in Circle, the board opens only when the Whiteboard switch is on (`ANSWER: board`). Otherwise the model walks through the circled thing itself: numbered marks, arrows between marks, drawn paths and outlines (`draw … closed=1`), mood on its says. A generated picture is allowed as a smaller card beside the stickman, only when the circled part is plain text; never for a diagram, chart or photo. Only the circled crop is sent (unchanged).
Alternatives: keep letting the model open a board when it judged a drawing helpful (the owner's complaint); HeyClicky-style full-screen watching (rejected again: AGENTS.md forbids sending the full screen); drawing board-style icons straight onto the page (they still lay out as a board and cover the page).
Consequences: a how-question about plain text gets less animation in Circle than a whiteboard lesson; the Whiteboard switch is the way to get one. Board-only actions (`icon`, `token`, `row`, `bars`, `table`) still open a board if a model writes them. New on-page shapes (callouts, number badges, a magnifier) remain future work.
Update 2026-12-11 ([D-036](#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words)): "the Whiteboard switch" is now Settings → Answers ("Always draw" / "Draw when it helps"); a Circle question that is not a how/why question, a comparison or an explicit ask to draw is a page answer and stays on the page.
References: [prompt.js](brain/prompt.js) `SCREEN_RULES`, [screen.js](renderer/screen.js) `OFF_BOARD_OK`, I-76.

## D-012 — Agent-first documentation and user-verified commits

Date: 2026-12-02. Status: accepted; owner approved merging the implementation on 2026-12-02.

Context: a 2,229-line AGENTS.md mixed rules, current architecture, obsolete experiments, and contradictory status labels.
Decision: use a short mandatory agent guide, README with real screenshots, task-oriented current docs, timestamped changelog, decision history, and one issue tracker. Agents maintain docs for agents first and the owner second. Commit task changes after user confirmation; push and merge only when requested.
Alternatives: keep one growing file, or archive the whole diary as current repository documentation. Rejected because stale details would compete with current instructions.
Consequences: facts need one authoritative location; major decisions also receive changelog summaries linked here. Original diaries remain in Git. History is consulted selectively, not ignored or loaded on every task. This supersedes the old explicit-commit-request rule and PM exception unless the owner gives another task-specific workflow.
References: [AGENTS.md](AGENTS.md), [documentation procedure](docs/how-to/documentation.md).

## D-011 — General app control is a future capability

Date: 2026-12-02. Status: planned.

Context: the original product boundary prohibited driving other apps, apart from limited selection reading and screen annotation.
Decision: retain current explanatory behavior while allowing a future app-control feature. Define scope and permissions before implementing it.
Alternatives: preserve a permanent ban, or treat this decision as authorization to implement control immediately. Neither reflects the owner's request.
Consequences: documentation must distinguish current capability from future direction. Circle's crop-only sending rule remains in force.
References: [product design](docs/explanation/product-design.md#current-boundaries-and-future-direction).

## D-010 — Local opt-in voice with a voice picker

Date: 2026-12-02. Status: superseded by [D-035](#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth) (2026-12-11: the spoken voice was removed).

Context: the owner wanted spoken bubbles and a choice of voices without extra AI tokens.
Decision: run Kokoro in a worker thread, prefetch bubble audio, and keep speech off by default. Provide English voice samples and helper voices.
Alternatives: other speech models were considered; the recorded selection favored CPU performance and quality. Those comparisons were not revalidated by the documentation rewrite.
Consequences: a large one-time model download and runtime packaging cost; English/Hinglish and speech-speed limits; bundled phonemizer licensing requires review before sale. The owner reported speech worked well on Ubuntu. This does not verify other platforms.
References: commits `f0e3d87`, `89a339f`; I-43–I-45 in [issues](issues.md).

## D-009 — Quick answers, threads, and follow-ups

Date: 2026-12-01. Status: accepted; merged 2026-12-02.

Context: a generic TTS question unnecessarily opened a lesson; a coding follow-up forgot the circled problem; clicking the dimmed screen stopped playback.
Decision: start desktop questions without a board, open one when useful, keep concise thread context, use dedicated code cards, pause on a stickman tap for follow-ups, and lift dimming on background clicks without stopping.
Alternatives: always use a board or treat every question independently. Rejected because they interrupt simple answers and continuing work.
Consequences: notes may contain a few short lines; code cards need dedicated layout. Reusing a crop for ten minutes preserves details but may increase follow-up cost (I-36).
References: commit `2ef677c`; [product design](docs/explanation/product-design.md).

## D-008 — Desktop Circle replaces the browser extension

Date: 2026-12-01. Status: accepted; supersedes the 2026-11-29 page-mode design.

Context: page mode required an extension; the owner preferred the desktop companion and explicitly rejected sending the whole screen.
Decision: remove the extension and page scrolling. Capture locally, send only the circled crop, annotate on the desktop, and open a board only when drawing helps. Screenshot requests use at least Smart because the recorded Haiku runs did not use image-marking verbs effectively.
Alternatives: whole-screen uploads, an extension, and a whole-page tour. The owner rejected these; the tour had also been slow and costly in recorded runs.
Consequences: OS screenshot permissions, crop coordinate mapping, and overlay placement become central. The current brain can generate streamed SVG diagrams separately; this is not arbitrary generated animation JavaScript.
References: commit `2ef677c`; [architecture](docs/explanation/architecture.md#input-and-privacy-boundaries).

## D-007 — Companion motion and feature removals

Date: 2026-11-28–30. Status: accepted; earlier drag-to-fly and corner-return choices superseded. Update 2026-12-11: the friend, its games and macOS climbing were removed ([D-035](#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth)); throwing and bouncing stay.

Context: the owner wanted a cute, active companion but disliked floating travel, automatic camera motion, ragdolls, and cursor fighting.
Decision: run to/from lessons, permit explicit close-ups only, play imported motion data with an original character, use rigid throwing with spring wobble, and keep a session-local resting spot. One optional friend visits and plays coordinated games; it is absent at startup.
Alternatives: flying home, automatic camera following, floppy ragdoll throws, mouse fights, sounds/music, scenery, special tricks, and a "Show me something fun" menu were built or explored and removed. A GNOME cursor-tracking extension was also removed at the owner's request.
Consequences: do not restore removed behavior unasked. Motion-library licenses must remain with distributed assets. Test friend games with Lively idle mode, since Still mode concealed a speech-triggered cancellation bug. Slow-drop behavior and macOS climbing remain unresolved checks.
References: merge `d604f4c`; [product design](docs/explanation/product-design.md#depth-knowledge-and-personality); I-22–I-23.

## D-006 — Separate knowledge level, lesson depth, and growth

Date: 2026-11-29. Status: accepted. Update 2026-12-11: growth (outcome journal, learned moves, pace) was removed ([D-035](#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth)); the per-domain levels and Brief/Detailed stay. Update 2026-12-13: the knowledge level was removed too ([D-043](#d-043--no-learning-profile)); lesson depth stays.

Context: a person can be expert in one field and new in another. Asking for longer explanations is different from needing simpler vocabulary.
Decision: store per-domain learner levels and structured facts, keep Brief/Detailed independent, expose memory changes with Undo, and track lesson outcomes separately. Learn reusable moves in a separate call after three watched desktop lessons, offering only strong matches.
Alternatives: one global age/level, raw conversation history as the learner model, or learning a move within every lesson request. Recorded in-lesson move experiments delayed the first answer; per-lesson calls added avoidable cost.
Consequences: bounded local stores and explicit update gates; separate threads later provide short-term conversation context. Reader growth remains unfinished. No extra call is needed solely to update learner facts.
References: [memory architecture](docs/explanation/architecture.md#memory), [data reference](docs/reference/settings-and-data.md).

## D-005 — Own the PDF surface and resume after doubts

Date: 2026-11-28–29. Status: superseded by [D-035](#d-035--remove-the-friend-climbing-spoken-voice-pdf-reader-window-and-growth) (2026-12-11: the PDF reader window was removed; PDFs open as files). Prototype-level verification.

Context: explanations need to point at PDF text, while questions should not derail the main lesson.
Decision: render PDFs inside the app, anchor marks by quotes, and treat reader questions as detours that snapshot and restore the main board at step boundaries.
Alternatives: drive an external PDF viewer or rely only on a prompt to remember where a lesson stopped.
Consequences: a separate window and chat brain; quote matching and snapshot restoration need tests. Scanned PDFs/OCR and broader document workflows remain planned.
References: `reader/readerrunner.js` (removed; recoverable from Git history before D-035).

## D-004 — Line icons by default; colour pictures optional

Date: 2026-11-29. Status: accepted; supersedes colour pictures as the default.

Context: the owner found the colour picture treatment unsatisfactory.
Decision: use line icons by default, retaining Fluent Emoji as an optional beta setting. Lookup data stays local rather than inflating the prompt.
Alternatives: restore emoji by default or add topic-specific drawings to the engine. Neither is authorized by this decision.
Consequences: keep asset licenses and fallback behavior; improve general lookup and line-art polish when needed.
References: [iconlib.js](renderer/engine/iconlib.js), [picture license](renderer/assets/pictures/LICENSE).

## D-014 — Stream Codex lessons through App Server

Date: 2026-12-02. Status: implemented, awaiting user verification (I-59).

Context: the Codex adapter waited for a complete answer before Sticky could play the first action. Claude already played complete lines while generation was running.

Decision: use the installed Codex App Server with one ephemeral, read-only thread per lesson or picture request. Initialize the process while the ask box is open and feed answer deltas to the existing line buffer. Keep the installed login and isolate lesson requests from personal tool and hook settings.

Alternatives: the existing `codex exec --json` path is retained for installations where an isolated App Server thread cannot be established. A direct API integration would need separate provider setup.

Consequences: the first action can play before the rest of the answer finishes. The wait still depends on the model, reasoning effort, and how soon it produces a complete action. Fallback is limited to setup failures so Sticky does not resubmit a started turn.

References: [architecture](docs/explanation/architecture.md#request-and-playback-flow), I-59.

## D-013 — Selectable CLI provider (Claude Code or Codex), with one-click install

Date: 2026-12-02. Status: implemented, awaiting user verification (I-58). Supersedes the "Claude only" part of D-002.

Context: owner wants the app to run on either Claude Code or the ChatGPT Codex CLI, and to install a missing one from inside the app.
Decision: a small provider layer (`brain/ai.js`, `providers.js`, `codex.js`). Both use the user's own CLI login; no API keys stored. Install runs only after the user presses Install, shows its command first, and writes to the user's home (no sudo).
Consequences at the time: Codex used the non-streaming `exec` path in a read-only empty temp directory. D-014 added the streaming path. Privacy review (I-1) also applies to Codex. Direct API providers remain undecided.
Alternatives: API-key providers (more setup, key storage); bundling the CLIs (size, licensing).

## D-003 — Keep the action engine; grow through data

Date: 2026-11-28. Status: accepted; JavaScript drawing escape hatch planned.

Context: the owner questioned whether new topics would require endless engine additions.
Decision: use general actions, object libraries, and recipes; reserve a validated, time-limited sandboxed drawing function for rare gaps in a future design.
Alternatives: have the model generate all animation JavaScript. In one recorded comparison, engine output used 266/289 tokens and started in 1.4/2.2 seconds; raw JavaScript used 3,251/1,965 tokens and waited 13.8/18.5 seconds for complete output. One raw-JS result drew the scene incorrectly. These are historical samples, not benchmarks of current models.
Consequences: no per-topic engine code; data additions scale the vocabulary. The experiment's scratch `exp/` harness was not committed and must not be documented as an available tool.
References: [script reference](docs/reference/scripts.md), [recipe data](data/recipes.txt).

## D-002 — Claude CLI only at runtime

Date: 2026-11-27. Status: accepted; the "only" part superseded 2026-12-02 by D-013.

Context: the app needed a fast, compact, streamable generation path using the user's installed tools.
Decision: use Claude CLI only for runtime AI generation, with disabled tools and compact action lines. Development agents remain unrestricted.
Alternatives: a Codex runtime adapter was measured and deferred; historical tests had larger context and no partial action stream. A direct API provider remains a future product decision, not current implementation.
Consequences: installed CLI/login required; privacy context and commercial terms need review before selling. Old model cost measurements are not current prices.
References: [claude.js](brain/claude.js), I-1 and planned release work in [issues](issues.md).

## D-001 — Electron overlay and an original procedural character

Date: 2026-11-27. Status: accepted.

Context: the first target was Ubuntu GNOME/Wayland, with Node available and Tauri prerequisites absent.
Decision: build a live Electron overlay and plain canvas engine, with compact streamed action scripts, a docked stage, and an original thin-line character. Use XWayland on Linux.
Alternatives: generated video would not provide the desired live interaction; Tauri was deferred rather than ruled out.
Consequences: Electron packaging overhead, OS-specific click-through and permissions, and a browser-oriented engine. A future shell migration would require reassessing all native integrations, not merely renaming two files.
References: [architecture](docs/explanation/architecture.md).
