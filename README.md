# Sticky — Stickman Tutor

A desktop companion that acts out explanations. Ask about text, a PDF, code, a web page, or a circled part of your screen. Sticky gives short answers beside the character or opens a whiteboard with animated objects and helpers.

Built with Electron and a live canvas engine. AI requests use your installed Claude Code or Codex CLI (choose in Settings → AI, which can also install them); optional speech runs locally with Kokoro.

## Run locally

Install Node.js/npm and [Claude Code](https://claude.com/claude-code), then log in to the CLI. From this repository:

```bash
npm install
npm start
```

This is a development app, not a packaged release. Linux launch uses XWayland. macOS selection reading may require Accessibility permission; Circle it requires Screen Recording permission. Platform verification is incomplete; see [testing evidence](docs/how-to/testing.md#evidence-and-known-gaps).

## Ask about what you are reading

![Sticky ask box with a sample DNS question and selected text](docs/images/ask.png)

Type a question, attach a file, or use selected/copied text. The chat sits at the bottom of the screen (beside the whiteboard when there is room). Threads retain concise context for follow-up questions.

## Watch an explanation

![A whiteboard scene showing a browser asking DNS for a website address](docs/images/whiteboard.png)

Turn the Whiteboard on or off and pick a model (Low/Medium/High) in the chat; the whiteboard can be moved and resized. Lessons offer pause, speed, stop, replay, and feedback. Brief/Detailed controls depth; the learning profile separately tracks knowledge by field.

## Circle part of the screen

![Sticky explaining a circled DNS definition over sample reading material](docs/images/circle.png)

Choose Circle and draw around what needs explaining. Only that region is sent to Claude. Clicking the dimmed background lifts the dim without stopping the explanation.

Screenshots show the real renderer with canned lessons and sample content, captured on macOS. They illustrate UI, not guaranteed AI output. The ask-box capture reflects the working-tree UI on the capture date; see [image provenance](docs/images/README.md).

## Common actions

| Action | Result |
| --- | --- |
| Tap the stickman | Open the chat; during a lesson, pause for a follow-up |
| Close the follow-up box | Resume the paused lesson |
| Esc outside the chat | Stop the lesson; global-key behavior has a Wayland limitation |
| Drag / release quickly | Place / throw the stickman |
| Drop text, a URL, or a file | Explain the supplied content |
| Right-click → Read a PDF together | Open the app's PDF reader and chat |
| Right-click → My lessons | Replay saved desktop lessons without a new generation call |
| Right-click → Settings | Quality, depth, speed, appearance, optional voice, and companion settings |

Shortcuts use Ctrl+Alt on Linux/Windows and Cmd+Option on macOS: Space asks, E explains selected/copied text, C starts Circle, Q quits. With Settings → Voice → Talk to me on, hold V (Ctrl+Alt+V) to ask out loud; the speech is turned into text on this computer.

Voice is off by default and downloads a model of about 326 MB when enabled. English voices have previews in Settings; lines in Hindi script are spoken by a Hindi voice of the same gender. Voice distribution/licensing work remains open before a commercial release. The optional friend and colour pictures are also off by default.

The browser extension has been removed; desktop Circle replaces it. General control of other apps is a planned future capability.

## Development documentation

Start with [AGENTS.md](AGENTS.md) for working rules and the task-specific document map. Read [architecture](docs/explanation/architecture.md), [product design](docs/explanation/product-design.md), [script reference](docs/reference/scripts.md), and [testing](docs/how-to/testing.md) as needed.

[Bugs and planned work](issues.md) · [Task changelog](changelog.md) · [Major decisions](history.md) · [Documentation rules](docs/how-to/documentation.md)
