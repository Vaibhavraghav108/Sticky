# Sticky — Stickman Tutor

A desktop companion that acts out explanations. Ask about text, a PDF, code, a web page, or a circled part of your screen. Sticky writes the answer in a card beside the character and, when it helps (a how or why question, a comparison, or when you ask), draws it in an animation beside the card.

Built with Electron and a live canvas engine. AI requests use your installed Claude Code or Codex CLI (choose in Settings → AI, which can also install them); optional hold-to-talk turns speech into text locally with Whisper.

## Install

<img src="assets/logo.svg" alt="Sticky's logo: the stickman waving on a yellow tile" width="96" align="right">

Download the installer for your system from the repository's Releases page (or a **release** workflow run; see [build the installers](docs/how-to/release.md)):

| System | Download | Then |
| --- | --- | --- |
| Windows 10/11 | `Sticky-<version>-win-x64.exe` | Run it. If "Windows protected your PC" appears, choose **More info → Run anyway** (the app is not signed yet). Sticky is then in the Start menu and on the desktop, and its face sits in the tray. |
| macOS (Apple silicon) | `Sticky-<version>-mac-arm64.dmg` | Drag Sticky to Applications. The first time, right-click it → **Open**. It lives in the menu bar. |
| Linux | `.AppImage` or `.deb` | AppImage: make it executable and run it. Debian/Ubuntu: `sudo apt install ./Sticky-<version>-linux-amd64.deb`. |

Sticky answers through your own [Claude Code](https://claude.com/claude-code) or Codex CLI. If neither is set up, Sticky opens Settings → AI the first time it starts: press Install, then Log in. macOS selection reading may require Accessibility permission; Circle requires Screen Recording permission.

## Run from source (developers)

Install Node.js/npm and Claude Code or Codex, then log in to the CLI. From this repository:

```bash
npm install
npm start
```

If `npm start` says Electron failed to install, your npm skipped package install steps (npm 11 does this by default): run `node node_modules/electron/install.js` once, then `npm start` again.

`npm start` and the installed app share settings and history. Linux launch uses XWayland. Platform verification is incomplete; see [features](docs/reference/features.md) and [testing evidence](docs/how-to/testing.md#evidence-and-known-gaps).

## Ask about what you are reading

![Sticky ask box with a sample DNS question and selected text](docs/images/ask.png)

Type a question, attach a file, or use selected/copied text. One answer card beside the stickman holds the question, the answer, the lesson controls and any screenshot or selection; drag its header to move it. Threads retain concise context for follow-up questions.

## Watch an explanation

![A whiteboard scene showing a browser asking DNS for a website address](docs/images/whiteboard.png)

Settings → Answers → Answers chooses **Draw when I ask** (default) or **Always draw**; **Show me** in the card draws any answer. A drawing plays in a small patch beside the card (⤢ makes it bigger). The card's step bar has previous and next step, pause, speed, Didn't get it and stop; replay and feedback come after. Brief/Detailed controls depth; the learning profile separately tracks knowledge by field.

## Circle part of the screen

![Sticky explaining a circled DNS definition over sample reading material](docs/images/circle.png)

Choose Circle and draw around what needs explaining. Only that region is sent to Claude. Clicking the dimmed background lifts the dim without stopping the explanation.

Screenshots show the real renderer with canned lessons and sample content, captured on macOS. They illustrate UI, not guaranteed AI output. They predate the answer card and show the old ask box and whiteboard (I-187); see [image provenance](docs/images/README.md).

## Common actions

| Action | Result |
| --- | --- |
| Tap the stickman | Open the answer card; during a lesson, pause for a follow-up |
| Close the follow-up box | Resume the paused lesson |
| Esc | One layer per press: stop the answer or drawing, then close the card; global-key behavior has a Wayland limitation |
| Alt+← / Alt+→ (or ‹ › in the card) | Earlier and later answers in this conversation |
| Drag / release quickly | Place / throw the stickman |
| Drop text, a URL, or a file | Explain the supplied content |
| Right-click → My lessons | Replay saved desktop lessons without a new generation call |
| Right-click → Settings | Quality, depth, speed, appearance, memory, and hold-to-talk |

Shortcuts use Ctrl+Alt on Linux/Windows and Cmd+Option on macOS: Space asks, E explains selected/copied text, C starts Circle, Q quits. With Settings → Talk → Talk to me on, hold V (Ctrl+Alt+V) to ask out loud; the speech is turned into text on this computer.

Talk to me is off by default and downloads a speech-recognition model of about 490 MB when enabled. Sticky answers in English only. Colour pictures are also off by default.

The browser extension has been removed; desktop Circle replaces it. General control of other apps is a planned future capability.

## Development documentation

Start with [AGENTS.md](AGENTS.md) for working rules and the task-specific document map, and [features](docs/reference/features.md) for what already exists. Read [architecture](docs/explanation/architecture.md), [product design](docs/explanation/product-design.md), [script reference](docs/reference/scripts.md), and [testing](docs/how-to/testing.md) as needed.

[Bugs and planned work](issues.md) · [Task changelog](changelog.md) · [Major decisions](history.md) · [Documentation rules](docs/how-to/documentation.md)
