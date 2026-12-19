<p align="center">
  <img src="assets/logo.svg" alt="Sticky's logo: the stickman waving on a saffron tile" width="112">
</p>

<h1 align="center">Sticky: the Stickman Tutor</h1>

<p align="center">
  <b>A little stickman who lives on your desktop and explains things to you.</b><br>
  Ask about text, a PDF, code, a web page, or a circled part of your screen. Sticky writes the answer in a notebook card beside him and, when it helps, acts it out in a live drawing.
</p>

<p align="center">
  <a href="#watch-sticky-in-2-minutes">Watch</a> ·
  <a href="#install">Install</a> ·
  <a href="#what-sticky-does">What it does</a> ·
  <a href="#run-from-source-developers">Run from source</a> ·
  <a href="#keyboard-and-mouse">Shortcuts</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#for-contributors">Contributing</a>
</p>

<p align="center">
  <img src="docs/images/readme-hero.png" alt="A sample web page about DNS on the left; on the right Sticky's answer card explains how DNS works in three numbered steps, with Show me, Simpler, Example and Quiz me chips. The stickman stands beside the card, and the answer's first line is pinned as a yellow sticky note in the corner." width="900">
</p>

## Watch Sticky in 2 minutes

<p align="center">
  <a href="docs/videos/sticky-walkthrough-2min.mp4"><img src="docs/images/readme-video.jpg" alt="Play the 2-minute Sticky walkthrough: the Sticky logo and the line 'A stickman tutor that lives on your desktop' on a desktop wallpaper, with the stickman standing in the corner." width="900"></a>
</p>

<p align="center"><a href="docs/videos/sticky-walkthrough-2min.mp4">▶ Play the walkthrough</a> (2:00, 1080p, sound on, English captions burned in). It shows asking a question, a live lesson with a question asked halfway through, Picture it, Simpler, a quiz and a pinned answer, Circle it, a 3D model, glide to ask, and Guide.</p>

## Why Sticky

Most AI helpers answer in a wall of text in a separate window. Sticky sits on top of whatever you are reading, takes just the part you are stuck on, and explains it in short, plain steps. If words are not enough, he draws it: labelled diagrams, real pictures, maths, even a 3D model you can turn around.

- **No copy-pasting.** Select text, drop a file, or circle a part of the screen.
- **Short answers first.** The answer card is shaped by your question: a definition, a how, a comparison, a worked solution.
- **Drawings when they help.** Press **Show me** (or ask "draw it") and he explains step by step, with a speech bubble for each step.
- **Uses your own AI.** Your installed Claude Code or Codex CLI, or your own Anthropic, OpenAI or Gemini API key.

## What Sticky does

### Ask about anything you are reading

<img src="docs/images/readme-selection.png" alt="A sample page with the sentence 'DNS translates a domain name into an IP address' highlighted. Sticky's card shows 'With selected text' and an Explain button." width="900">

Select or copy some text and press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>E</kbd> (<kbd>Cmd</kbd>+<kbd>Option</kbd>+<kbd>E</kbd> on macOS). The text is attached to your next question. You can also type a question, attach a file or PDF, or drop text, a link or a file on the stickman.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/readme-starters.png" alt="The empty answer card asking 'How can I help?' with three starter questions to try." width="100%">
      <p><b>Starter questions.</b> An empty card suggests a few questions to try. Follow-ups keep the context of the conversation.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/readme-answer.png" alt="The answer card for 'How does DNS work?' with a one-line summary, three numbered steps and the chips Show me, Simpler, Example, Quiz me, Pin it and Copy." width="100%">
      <p><b>The answer card.</b> Short, numbered answers on dotted notebook paper. Chips ask for a drawing, a simpler version or an example, or pin the answer to your desktop.</p>
    </td>
  </tr>
</table>

### Circle part of the screen

<img src="docs/images/readme-circle.gif" alt="Animation: an orange loop is drawn around the DNS definition on the sample page, the page dims, and the stickman points at it saying 'Think of DNS as a directory for website addresses.'" width="900">

Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> (or **Circle** in the card) and draw around a diagram, chart, equation or paragraph. Only that region is sent to the AI. Sticky then marks it up right on the page and talks you through it.

### Watch it drawn, even in 3D

<img src="docs/images/readme-3d.gif" alt="Animation: a 3D jet airliner on a paper board with labelled parts (wings, tail fins, engine casing, fan, passenger seats) while the stickman says 'Look inside the jet.'" width="900">

Choose **Show me** on any answer, or set Settings → Answers to **Always draw**. Sticky draws in a small patch beside the card, one step at a time, with real pictures from free libraries, formulas and 3D models. The step bar has previous and next, pause, speed, **I don't get it** and stop. Ask "show me … in 3D" to get a model you can drag to turn, zoom and cut open.

### Check what you learned, and get guided

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/readme-quiz.png" alt="The answer card in quiz mode: 'Question 1 of 3: What does DNS look up?' with 'An IP address' marked correct." width="100%">
      <p><b>Quiz me.</b> Three multiple-choice questions about the answer, one at a time, with a score at the end.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/readme-guide.png" alt="Guidance mode: a sample app window with its Theme setting highlighted, a bar at the top reading 'Step 2: Choose a theme' with a Next button, and the stickman standing beside the highlight." width="100%">
      <p><b>Guide.</b> Step-by-step help inside one app window you share: Sticky highlights where to click next. Guidance is Linux-only for now.</p>
    </td>
  </tr>
</table>

### And more

- **History.** Search, reopen, rename or delete past chats, or start a temporary chat that is not saved. Alt+← / Alt+→ moves through this conversation's answers.
- **Pin it and Copy.** Keep an answer on your desktop as a sticky note, or copy it as text or as a picture.
- **Hold to talk.** Turn on Settings → Talk, hold <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd> and ask out loud, or glide over part of the screen while you speak. Speech is turned into text on your computer with Whisper.
- **Screenshots.** A screenshot you take shows as a thumbnail in the card and is sent only if you ask about it.
- **My lessons.** Replay saved drawings without a new AI call.
- **A real companion.** He idles, waves, can be dragged and thrown, and runs to the card when he has something to show. Change his size, colour and the light or dark theme in Settings → Stickman.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/readme-dark.png" alt="The answer card in the dark theme, answering 'What is recursion?'" width="100%">
      <p><b>Light and dark.</b> The notebook look works in both themes.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/readme-setup.png" alt="Settings, AI and cost tab: setup steps, Claude Code and Codex CLI with Install and Log in buttons, and an 'Your own API key' section for Anthropic and OpenAI." width="100%">
      <p><b>Pick your AI.</b> Install and log in to a CLI from Settings, or paste your own API key.</p>
    </td>
  </tr>
</table>

## Install

Download the installer for your system from the [Releases page](https://github.com/Vaibhavraghav108/Sticky/releases) (or from a **release** workflow run; see [build the installers](docs/how-to/release.md)):

| System | Download | Then |
| --- | --- | --- |
| Windows 10/11 | `Sticky-<version>-win-x64.exe` | Run it. If "Windows protected your PC" appears, choose **More info → Run anyway** (the app is not signed yet). Sticky is then in the Start menu and on the desktop, and his face sits in the tray. |
| macOS (Apple silicon) | `Sticky-<version>-mac-arm64.dmg` | Drag Sticky to Applications. The first time, right-click it → **Open**. He lives in the menu bar. |
| Linux | `.AppImage` or `.deb` | AppImage: make it executable and run it. Debian/Ubuntu: `sudo apt install ./Sticky-<version>-linux-amd64.deb`. |

### Connect an AI

Sticky needs one of these, chosen in **Settings → AI and cost**:

- **A CLI on this computer**, using your existing plan: [Claude Code](https://claude.com/claude-code) (recommended) or the Codex CLI. Settings can install it; then press **Log in**.
- **Your own API key** for Anthropic, OpenAI or Google Gemini. No install; you pay per answer. The key is saved encrypted on this computer.

If nothing is set up, Sticky opens these settings the first time it starts. On macOS, reading the selection may need Accessibility permission, and Circle needs Screen Recording permission.

## Run from source (developers)

Install Node.js and npm, then from this repository:

```bash
npm install
npm start
```

If `npm start` says Electron failed to install, your npm skipped package install steps (npm 11 does this by default). Run `node node_modules/electron/install.js` once, then `npm start` again.

Other useful commands:

```bash
npm test          # unit tests for the brain, renderer and tools
npm run dist      # build an installer for this system (see docs/how-to/release.md)
```

`npm start` and the installed app share settings and history. On Linux the app runs through XWayland. Platform checks are not complete; see [features](docs/reference/features.md) and [testing evidence](docs/how-to/testing.md#evidence-and-known-gaps).

### How it is built

Sticky is an [Electron](https://www.electronjs.org/) app with a transparent, always-on-top overlay. The stickman and drawings run on a dependency-free canvas engine written as plain ES modules; three.js is loaded only for 3D models, which run in a sandbox. The "brain" in Node builds the prompt, calls the chosen AI and streams a small animation script back to the overlay, which plays it live. Nothing is pre-rendered video.

```
main.js, preload.js   Electron main process, windows, shortcuts, tray
brain/                prompts, AI providers, threads, pictures, quiz, speech
renderer/             overlay UI: answer card, stickman, Circle, guidance, settings
renderer/engine/      canvas animation engine and the stickman
renderer/kit/         drawing kit used by "Show me"
site/                 landing page (Vite + React)
docs/                 architecture, design, reference and how-to guides
```

More in [architecture](docs/explanation/architecture.md).

## Keyboard and mouse

Shortcuts use <kbd>Ctrl</kbd>+<kbd>Alt</kbd> on Linux and Windows and <kbd>Cmd</kbd>+<kbd>Option</kbd> on macOS.

| Shortcut or action | What it does |
| --- | --- |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> | Ask a question |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>E</kbd> | Explain the selected or copied text |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> | Circle part of the screen |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd> (hold) | Ask out loud (when Talk to me is on) |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Q</kbd> | Quit |
| <kbd>Esc</kbd> | Close one layer per press: stop the drawing, then close the card |
| <kbd>Alt</kbd>+<kbd>←</kbd> / <kbd>Alt</kbd>+<kbd>→</kbd> | Earlier and later answers in this conversation |
| Tap the stickman | Open the card; during a lesson, pause for a follow-up |
| Drag / release quickly | Place him / throw him |
| Drop text, a link or a file | Explain it |
| Right-click | Ask, Circle, Open a file, My lessons, Try a demo, Settings, Quit |

## Privacy

- **Circle and glide to ask** send only the region you chose, never the full screen.
- **Screenshots** you take are shown locally and sent only when you ask about them.
- **Guidance** sends only the one window you picked, at each step.
- **Real pictures** send only search words to free libraries (Wikimedia Commons, Wikipedia, Openverse, NASA). Turn them off in Settings.
- **Hold to talk** turns speech into text on your computer. It is off by default and downloads a speech model of about 490 MB when turned on.
- AI requests go only to the provider you chose: your CLI or your API key.

Sticky answers in English only. General control of other apps is a planned future capability, not part of the app today.

## For contributors

Sticky is built by a small team on Linux, macOS and Windows. Start with [AGENTS.md](AGENTS.md) for working rules and a map of the docs, and check [features](docs/reference/features.md) before building anything new.

| Read | For |
| --- | --- |
| [Architecture](docs/explanation/architecture.md) | Modules and data flow |
| [Product design](docs/explanation/product-design.md) | How interactions should feel |
| [Script reference](docs/reference/scripts.md) | Prompts, animation scripts and the drawing kit |
| [Settings and data](docs/reference/settings-and-data.md) | What is stored and where |
| [Testing](docs/how-to/testing.md) | Checks, canned lessons and screenshots |
| [Team workflow](docs/how-to/collaboration.md) | Branches, IDs and handoffs |

[Bugs and planned work](issues.md) · [Changelog](changelog.md) · [Major decisions](history.md) · [Documentation rules](docs/how-to/documentation.md)

---

<sub>Screenshots are real captures of the app's renderer, made on Linux on 2026-12-16 with canned answers and a sample page (no AI call, no private desktop content). They show the interface, not guaranteed AI output. See [image provenance](docs/images/README.md). Sticky's character is original; Alan Becker's animations inspired the genre, not the design.</sub>
