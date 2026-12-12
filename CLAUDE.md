@AGENTS.md

## Claude Code notes

AGENTS.md is the shared guide for every agent (Claude Code and Codex). Put project rules there, not here; this section holds only what is specific to Claude Code.

- Your memory folder is private to the teammate running you. Do not rely on it for project facts the others need: record those in the repository document that owns them (see the map in AGENTS.md).
- Treat recalled memories and conversation summaries as hints. Check them against the current code and `git log` before acting on them.
- Shared Claude Code settings and skills live in `.claude/` (tracked). Personal settings go in `.claude/settings.local.json`, which must not be committed.
