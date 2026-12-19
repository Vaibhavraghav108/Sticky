# Agent guide

Sticky (Stickman Tutor) is an Electron desktop companion that explains selected content through live animation. This guide is written for coding agents and the three people building Sticky (see [team rules](#team-rules)). `CLAUDE.md` imports this file.

## Read before working

Read this file, then the documents relevant to the task. Consult relevant entries in [history.md](history.md) when changing established product behavior or architecture, revisiting a rejected approach, or when a constraint's reason is unclear. Routine fixes following existing decisions do not require a history review. Search by topic; do not read the entire history on every task.

| Task | Read |
| --- | --- |
| Start a session, branch, claim an ID, merge, hand off | [Team workflow](docs/how-to/collaboration.md) |
| Check what features exist, were removed, or are planned (before building anything new) | [Features](docs/reference/features.md) |
| Install, run, understand the app | [README](README.md) |
| Find modules and data flow | [Architecture](docs/explanation/architecture.md) |
| Change user interactions | [Product design](docs/explanation/product-design.md) |
| Change prompts, scripts, or animation | [Script reference](docs/reference/scripts.md) |
| Work on conversation (short-term) memory, threads, or follow-ups | [Short-term memory tracker](docs/working/short-term-memory.md) |
| Work on glide to ask (hold the key, glide, ask) | [Glide-to-ask tracker](docs/working/glide-ask.md) |
| Work on the answer card, its controls, or drawing on demand | [Answer-card tracker](docs/working/answer-card.md) |
| Change settings or stored data | [Settings and data](docs/reference/settings-and-data.md) |
| Verify or debug behavior | [Testing](docs/how-to/testing.md) |
| Write or update documentation | [Documentation rules](docs/how-to/documentation.md) |
| Find bugs or unfinished work | [Issues](issues.md) |
| Understand a major past decision | [Decision history](history.md) |
| Find recent changes and their verification | [Changelog](changelog.md) |
| Change the landing page or its preview video | [site/README.md](site/README.md) |
| Capture or edit the 2:55 product walkthrough | [Walkthrough plan](docs/working/sticky-walkthrough.md) |
| Build installers, release a version, change the logo | [Build the installers](docs/how-to/release.md) |
| What goes into the next release (0.2.0) and its checks | [Release 0.2.0 tracker](docs/working/release-0.2.0.md) |
| The one chat surface (composer, History drawer) | [Chat unification plan](docs/working/chat-unification-plan.md) |

Legacy section references in code comments (such as §3.8ad) refer to the old guide: retrieve it with `git show 37bb0fa:AGENTS.md`. Use the map above for current guidance.

## Product constraints

- Animate live on the desktop; do not generate video. Motion is procedural or played from motion data, not manually animated scenes.
- Explain visually with short speech bubbles. The full answer text goes in the answer card beside the stickman ([D-036](history.md#d-036--one-answer-card-drawings-only-when-they-help-decided-from-the-questions-words)), at the length and style the user's prompt asks for ([D-034](history.md#d-034--the-answer-text-first-a-notes-panel-and-the-prompt-decides)); code cards are supported. Never paragraphs in bubbles or on the board.
- Keep the character original. Alan Becker inspires the genre, not copied characters, colors, designs, or scenes.
- Build general animation verbs and reusable data/recipes, not topic-specific engine code. The sandboxed drawing-function escape hatch remains planned.
- The app uses the user's installed Claude Code or Codex CLI, or the user's own API key for Anthropic, OpenAI, Gemini or an OpenAI-compatible endpoint they name, such as OmniRoute ([D-044](history.md#d-044--the-users-own-api-key-anthropic-openai-or-gemini-instead-of-a-cli)), for AI requests. This does not restrict development agents or tools.
- Circle it and glide to ask send only the selected region to the chosen provider. A screenshot the user takes, pastes or drops is shown locally and sent only when they ask about it. Guidance sends only the one window the user picked, at each step ([D-030](history.md#d-030--guidance-sends-only-the-one-window-the-user-picked)). Full-screen capture may occur locally before cropping or to locate that window. Never send the full screen.
- Real pictures send only search words to free picture libraries (Wikimedia Commons, Wikipedia, Openverse, and NASA for space topics; [D-037](history.md#d-037--real-pictures-from-several-free-libraries-not-only-commons)), never screen content or user details, and can be turned off in Settings.
- The app currently does not provide general control of other apps. App control is a future capability whose scope and permissions must be designed before implementation. Existing selection-reading and guidance's one-window capture are described in the architecture.
- Keep running to/from lessons and explicit camera close-ups. Do not restore automatic camera following, mouse fighting, ragdolls, or other rejected features without an explicit request; consult history first.

## Working rules

1. Work on a feature branch named `<first-name>/<topic>`, made from the latest `origin/main`, never directly on `main`. Inspect Git status first and preserve unrelated edits.
2. After the user verifies that a task is complete, update affected documentation and the changelog, then commit that task's changes locally. Agent checks alone do not count as user confirmation. Prepare documentation with the implementation so the user can review both; finalize verification status after confirmation. Stage explicit task files only.
3. Push and merge only when explicitly requested. This confirmation rule also applies in PM mode unless the user explicitly gives a different workflow for that task.
4. Never credit an AI agent as author in commits or PRs: no AI `Co-Authored-By`, generated-by text, or agent/model authorship trailers. A conversation `Thread:` identifier is allowed.
5. Track bugs and unfinished work in [issues.md](issues.md). Add findings promptly, assign the next unused `I-<n>` ID across `origin/main` and teammates' branches ([how](docs/how-to/collaboration.md#claim-ids-without-clashing)), and never reuse or delete IDs. Mark implemented fixes awaiting user verification; move to Fixed after user verification and add the commit reference when available. Preserve historical fixed entries and their evidence without inventing approval.
6. Keep Python tooling in `myenv/` and Node dependencies in local `node_modules/`. Both are ignored by Git. System-wide tooling installs are permitted when needed.
7. Keep browser code as plain ES modules, with no framework or bundler unless a change is agreed. Keep the engine dependency-free; the one exception is three.js, used only inside 3D cards and loaded on first use ([D-017](history.md#d-017--threejs-for-3d-cards-inside-the-2d-lesson-one-general-card-and-a-building-kit)). AI-written model code runs only in the 3D sandbox, never in the overlay or Node ([D-019](history.md#d-019--the-ai-writes-3d-models-as-threejs-code-run-in-a-sandbox)). Explain non-obvious reasons in comments.
8. Preserve forgiving script handling: unknown actions and missing objects should warn/skip rather than crash playback. Bump relevant prompt versions when changing prompt contracts; recipe content is hashed automatically.
9. Run checks appropriate to the changed behavior. Keep test state isolated. Real Claude calls consume the user's allowance; prefer canned scripts for rendering regressions. Follow the screen-awake and real-input cautions in the testing guide.
10. Check paths before recursive deletion. Never run unchecked `rm -rf` with interpolated directories.

## Team rules

Vaibhav (Linux), Chinmay (macOS) and Aditya (Windows) build Sticky together, each with their own agent. Details: [team workflow](docs/how-to/collaboration.md).

- **The owner** in docs, issues and these rules is the person who asked for the current task. Only that person's confirmation counts as user verification. Name them when recording it.
- **Accuracy over recall.** Code beats docs, and docs beat memory or chat summaries. Open a file before naming its functions or behavior. If a document disagrees with the code, fix the document in the same task. Say "not checked" instead of guessing.
- **Shared knowledge lives in the repository.** Agent memory and chat history are private to one person. Record decisions, findings and unfinished work in the repository docs that own them.
- **Hand off before stopping.** When a session leaves work unfinished, replace the **Handoff** note at the end of the task's tracker in `docs/working/` (state, next step, what is unverified).
- **IDs are team-wide.** Check teammates' branches before taking an `I-` or `D-` number. If two branches clash, the one merged second renumbers.
- **Shared-file merges keep both sides.** In `changelog.md`, `issues.md` and the trackers, keep both entries in order. Never drop a teammate's entry to resolve a conflict.
- **Record the platform.** Every check names the OS it ran on. Windows is the least-tested platform.
- **Check the features list first.** Before building something, look it up in [features](docs/reference/features.md); when a task adds, removes or verifies a feature, update that page in the same task.

## Documentation contract

- Use concise plain English, descriptive headings, exact commands, and repository-relative links. Use [Diátaxis](https://diataxis.fr/) to distinguish how-to, reference, explanation, and tutorials when needed.
- `docs/working/` holds trackers for work in progress: decisions, build status, tests run, and ideas. Read the relevant tracker before that work and update it in the same task. For conversation memory these are the tracker [short-term-memory.md](docs/working/short-term-memory.md) and the [build plan](docs/working/memory-build-plan.md).
- One authoritative home per fact. Current designs live in `docs/`; major decision reasoning lives in `history.md`; every task producing a lasting result belongs in `changelog.md`. Major decisions also get a changelog summary linked to history.
- Changelog entries include an ISO 8601 timestamp with timezone, result, verification, and commit/PR reference when available. Skip routine Q&A and status checks. Clearly label incomplete work.
- History entries include date, context, decision, consequences, alternatives, and supersession when relevant. Routine fixes do not need history entries.
- Verify claims against code. Distinguish implemented, tested, user-verified, and planned. Test evidence needs date and platform; unknowns remain explicit.
- Update relevant docs in the same task. Check links, paths, commands, and screenshot accuracy before handoff. Do not claim tests ran merely because commands exist.
- README screenshots use real renderer captures with sample content, captions, and alt text. Store them in `docs/images/`; refresh when pictured UI changes materially. Never include private desktop content.
- Extract useful facts from old diaries; retain original versions through Git history, not duplicate archive files. Do not discard uncommitted information under the assumption Git already holds it.
