# Maintain documentation

Use this guide when a task changes behavior, architecture, setup, testing, or project decisions. The mandatory policy lives in [AGENTS.md](../../AGENTS.md#documentation-contract).

## Choose the document

| Reader need | Location | Content |
| --- | --- | --- |
| Start using the app | [README](../../README.md) | Overview, setup, common actions, screenshots |
| Complete a development task | `docs/how-to/` | Steps, prerequisites, commands, expected result |
| Look up a contract | `docs/reference/` | Settings, formats, interfaces, limits |
| Understand the current design | `docs/explanation/` | Structure, interactions, design tradeoffs |
| Learn through a guided example | `docs/tutorials/`, when needed | A tested, complete learning exercise |
| Follow work in progress | `docs/working/` | Decisions, build status, test log, ideas and a closing Handoff note ([format](collaboration.md#handoff-note)) for one ongoing effort |
| Work alongside teammates | [collaboration.md](collaboration.md) | Branches, team-wide IDs, merges, handoffs |
| Understand a past decision | [history.md](../../history.md) | Why a major choice was made or reversed |
| Find what changed | [changelog.md](../../changelog.md) | Timestamped task results and verification |
| Find remaining work | [issues.md](../../issues.md) | Bugs, unresolved questions, planned work |

This uses the four reader needs in [Diátaxis](https://diataxis.fr/). Do not create empty categories just to satisfy the framework.

## Update with a task

1. Read the affected implementation and existing authoritative document. Resolve contradictions using code and explicit owner decisions; record uncertainty rather than guessing.
2. Edit current guidance in place. Distinguish future designs from implemented behavior. Link to source modules rather than copying large code listings or unstable line numbers.
3. For a major decision, add a stable history heading and link it from the current design and changelog. Keep superseded decisions, marking what replaced them.
4. Draft the changelog result and actual verification before handoff. After user confirmation, record that confirmation and commit only the task's files. Push/merge still require an explicit request.
5. Validate repository-relative paths and heading links, Markdown formatting, and commands. Run commands when safe and relevant; label inspection separately from execution. A command that spends tokens or touches user state needs the testing guide's context.
6. Refresh affected README images using [capture instructions](testing.md#readme-images). Inspect the resulting PNGs. A rendering fixture proves appearance, not OS permissions or live AI quality.

## Entry templates

Use newest entries first. New timestamps use ISO 8601 with an explicit offset (for example `2026-12-02T15:30:00+05:30`). For historical imports, retain the known date and say when the exact time or platform was not recorded.

```markdown
## YYYY-MM-DDTHH:MM:SS+05:30 — Task title

Status: implemented; awaiting user verification.

- Changed: concrete result and affected behavior.
- Verification: command or inspection, result, platform, date; remaining limits.
- Decision: link to history entry, if applicable.
- Reference: commit or PR when available; otherwise pending.
```

A commit cannot reliably contain its own hash. Add the reference after the commit exists in a later authorized update, or use a known PR link. Never invent a hash or repeatedly amend a commit to chase its own identifier.

```markdown
## D-NNN — Decision title

Date: YYYY-MM-DD. Status: accepted / planned / superseded by D-NNN.

Context: problem and constraints.
Decision: chosen approach.
Alternatives: considered options and why rejected.
Consequences: benefits, costs, limitations.
References: current design, issue, and commit/PR when known.
```

## Write for agents and humans

Lead with the current answer. Use short paragraphs, ordered steps for procedures, and tables for lookup. Explain jargon when needed. Keep commands copyable and mark placeholders. Avoid session diaries, unbounded logs, unsupported guarantees, or historical performance numbers presented as current promises.

Use **implemented** for code that exists, **tested** for a recorded check, **user-verified** only after explicit user confirmation, and **planned** for work not implemented. Record failed or partial checks as such. A source inspection is not an end-to-end test.
