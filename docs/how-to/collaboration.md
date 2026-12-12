# Work on Sticky as a team

Three people build Sticky, each with their own coding agent. This guide keeps their branches, IDs and agent sessions from colliding. The mandatory rules live in [AGENTS.md](../../AGENTS.md#team-rules); this page explains how to follow them.

## Who works where

| Person | GitHub | Main platform (from commit history) |
| --- | --- | --- |
| Vaibhav | `Vaibhavraghav108` (repository owner) | Linux |
| Chinmay | Chinmay Singh | macOS (`npm run mac` tests a Linux tree on a Mac; see [testing](testing.md)) |
| Aditya | `mindtosoul` | Windows 11 |

The shared repository is `https://github.com/Vaibhavraghav108/Sticky`. Correct this table when a platform or account changes.

**Owner** in docs and issues means the person who asked for that task and verifies it. Entries before 2026-12-12 are mostly Vaibhav's. When it matters, write the name: "owner (Aditya) verified on Windows 2026-12-14".

Windows is the least tested platform. A Windows check is new evidence: record it in the issue or changelog with the date.

## Start a session

1. `git fetch` and `git status`. Do not start on top of someone else's uncommitted work.
2. Branch from the latest `origin/main`: `git switch -c <name>/<topic> origin/main` (for example `aditya/windows-setup`). Use your first name as the prefix so others can see whose branch it is.
3. Tell your agent the task and which tracker in `docs/working/` belongs to it. The agent reads [AGENTS.md](../../AGENTS.md) first and the tracker before changing code.
4. If you continue someone else's work, read the tracker's **Handoff** note and that branch's last commits before editing.

## Claim IDs without clashing

Issues (`I-<n>`) and decisions (`D-<n>`) are numbered in one sequence for the whole team. Three branches can pick the same next number.

- Before adding an ID, run `git fetch` and take the highest ID found on `origin/main` **and** on other people's open branches, plus one:

  ```bash
  git fetch -q
  git grep -ohE 'I-[0-9]+' $(git branch -r --format='%(refname:short)' | grep /) -- issues.md | sort -t- -k2 -n | tail -1
  git grep -ohE '^## D-[0-9]+' $(git branch -r --format='%(refname:short)' | grep /) -- history.md | sort -t- -k2 -n | tail -1
  ```

- If a clash still happens, the branch merged **second** renumbers its new IDs everywhere it uses them (issues, changelog, docs, code comments) before merging. Never renumber an ID that is already on `main`.

## Merge shared files

`changelog.md`, `issues.md` and the trackers change in almost every task, so merges often conflict there. These conflicts are always "keep both":

- **changelog.md:** keep both entries, newest timestamp first.
- **issues.md:** keep both rows. The Open table is ordered by ID, highest first.
- **Trackers:** keep both notes; if they disagree about the current state, check the code and ask the other person.

Keep a pull request to one task so its doc changes are easy to merge.

## Pull requests

Push and open a pull request only when the person driving the task asks (AGENTS.md rule 3). A pull request:

- targets `main` and passes `npm test` (GitHub Actions runs it on every push);
- says what changed, how it was checked (command, platform, date) and what was **not** checked;
- names the `I-` and `D-` IDs it adds or closes;
- gets a look from one teammate before merging when it changes product behaviour, prompts or shared docs.

Delete merged branches. Stale remote branches are listed by `git branch -r --no-merged origin/main`; ask their author before deleting one.

## Keep agents accurate

An agent knows only what is in this repository and its own session. Personal agent memory (for example Claude's memory folder) is **not** shared with teammates, so anything others need belongs in the repository.

- **Code over docs, docs over memory.** If a document, a memory or a chat summary disagrees with the code, the code is right: fix the document in the same task.
- **One home per fact.** Link to the authoritative document instead of copying it ([documentation rules](documentation.md)).
- **Check before claiming.** Name files and functions only after opening them. Say "not checked" rather than guessing.
- **Write it down before stopping.** At the end of a session that leaves work unfinished, update the tracker's **Handoff** note (below). Uncommitted work on one laptop is invisible to the other two.

### Handoff note

Each tracker in `docs/working/` ends with a short handoff section, replaced (not appended) each time:

```markdown
## Handoff

Updated YYYY-MM-DDTHH:MM+05:30 by <name>, branch `<branch>`.

- State: what works, what is half done.
- Next: the next concrete step.
- Unverified: what was not checked, and on which platforms.
```

Start a new tracker in `docs/working/` for any effort that spans more than one session, and add it to the map in [AGENTS.md](../../AGENTS.md#read-before-working).
