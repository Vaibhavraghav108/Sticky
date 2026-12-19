<p align="center">
  <img src="assets/logo.svg" alt="Sticky's logo: the stickman waving on a saffron tile" width="96">
</p>

<h1 align="center">Sticky: the Stickman Tutor</h1>

<p align="center">
  <b>A little stickman who lives on your desktop and explains things to you.</b><br>
  Ask about anything on your screen. Sticky writes a short answer in a card beside him and, when it helps, draws it out live.
</p>

<p align="center">
  <a href="#what-sticky-does">What it does</a> ·
  <a href="#install">Install</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#run-from-source">Run from source</a> ·
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <a href="https://www.producthunt.com/posts/sticky-the-stickman-tutor?utm_source=badge-featured&utm_medium=badge">
    <img src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1371234&theme=light" alt="Sticky: the Stickman Tutor on Product Hunt" width="250" height="54">
  </a>
</p>

<p align="center">
  <img src="docs/images/readme-hero.png" alt="Sticky's answer card explaining how DNS works in three numbered steps beside a sample web page, with the stickman standing next to the card and the answer pinned as a sticky note." width="900">
</p>

## Watch the 2-minute walkthrough

https://github.com/user-attachments/assets/7d54ab25-c5cd-400a-a069-4d1057afba29

## What Sticky does

Most AI helpers answer with a wall of text in a separate window. Sticky sits on top of whatever you are reading, takes just the part you are stuck on, and explains it in short, plain steps.

| Feature | How to use it |
| --- | --- |
| **Ask anything** | Tap the stickman or press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> and type a question. |
| **Explain selected text** | Select or copy text, then press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>E</kbd>. You can also drop text, a link, a file or a PDF on the stickman. |
| **Circle it** | Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> and draw around a diagram, chart or equation. Only that region is sent to the AI. |
| **Show me** | Press **Show me** on an answer and Sticky teaches it step by step, drawing each idea with diagrams, real pictures, maths or a 3D model you can turn and open up. Ask a question mid-lesson and he answers, then carries on. |
| **Picture it** | After a drawing, ask for a labelled illustration of the same idea. |
| **Simpler, Example, Quiz me** | Get an easier version, an example, or a three-question quiz on the answer. |
| **Pin it and Copy** | Keep an answer on your desktop as a sticky note, or copy it as text or a picture. |
| **Glide to ask** | Hold <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd>, glide over part of the screen and say your question (turn on Settings → Talk). Speech is turned into text on your computer. |
| **Guide** | Pick one app window and ask how to do something. Sticky highlights each click, one step at a time. Linux only for now. |
| **History** | Search, reopen, rename or delete past chats, or start a temporary chat that is not saved. |
| **Make him yours** | Drag him, throw him, change his size and colour, and switch between light and dark themes. |

### See it in action

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/readme-circle.gif" alt="An orange loop is drawn around a definition on a sample page; the page dims and the stickman points at it and explains." width="100%">
      <p align="center"><b>Circle it</b>: Sticky explains just the part you circled.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/readme-3d.gif" alt="A 3D jet airliner with labelled parts on a paper board while the stickman explains it." width="100%">
      <p align="center"><b>Show me in 3D</b>: a model you can turn, zoom and cut open.</p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/readme-guide.png" alt="Guide: a sample app window with its Theme setting highlighted and a bar reading 'Step 2: Choose a theme' with a Next button, the stickman beside the highlight." width="700"><br>
  <b>Guide</b>: Sticky highlights where to click next in the window you picked.
</p>

## Install

Download the installer for your system from the [Releases page](https://github.com/Vaibhavraghav108/Sticky/releases).

| System | File | Then |
| --- | --- | --- |
| Windows 10/11 | `Sticky-<version>-win-x64.exe` | Run it. If "Windows protected your PC" appears, choose **More info → Run anyway** (the app is not signed yet). |
| macOS (Apple silicon) | `Sticky-<version>-mac-arm64.dmg` | Drag Sticky to Applications. The first time, right-click it and choose **Open**. |
| Linux | `.AppImage` or `.deb` | AppImage: make it executable and run it. Debian or Ubuntu: `sudo apt install ./Sticky-<version>-linux-amd64.deb` |

### Connect an AI

The first time Sticky starts, it opens **Settings → AI and cost**. Choose one:

- **A CLI you already use:** [Claude Code](https://claude.com/claude-code) (recommended) or the Codex CLI. Settings can install it; then press **Log in**.
- **Your own API key:** Anthropic, OpenAI, Google Gemini, or an OpenAI-compatible endpoint. You pay per answer. The key is stored encrypted on your computer.

On macOS, reading the selection may need Accessibility permission, and Circle needs Screen Recording permission.

## Shortcuts

Use <kbd>Ctrl</kbd>+<kbd>Alt</kbd> on Linux and Windows, <kbd>Cmd</kbd>+<kbd>Option</kbd> on macOS.

| Shortcut | What it does |
| --- | --- |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> | Ask a question |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>E</kbd> | Explain the selected or copied text |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> | Circle part of the screen |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd> (hold) | Ask out loud, or glide to ask |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Q</kbd> | Quit |
| <kbd>Esc</kbd> | Stop the drawing, then close the card |
| <kbd>Alt</kbd>+<kbd>←</kbd> / <kbd>Alt</kbd>+<kbd>→</kbd> | Earlier or later answers in this conversation |
| Right-click the stickman | Ask, Circle, Open a file, My lessons, Settings, Quit |

## Privacy

- **Circle and glide to ask** send only the region you chose, never the full screen.
- **Screenshots** you take stay on your computer until you ask about them.
- **Guide** sends only the one window you picked, at each step.
- **Real pictures** send only search words to free picture libraries (Wikimedia Commons, Wikipedia, Openverse, NASA). You can turn them off in Settings.
- **Talk** turns speech into text on your computer. It is off by default and downloads a speech model of about 490 MB when turned on.
- **AI requests** go only to the provider you chose.

## Run from source

Install Node.js and npm, then:

```bash
npm install
npm start      # run the app
npm test       # run the unit tests
npm run dist   # build an installer for this system
```

If `npm start` says Electron failed to install, run `node node_modules/electron/install.js` once and try again.

Sticky is an [Electron](https://www.electronjs.org/) app with a transparent, always-on-top overlay. The stickman and drawings are animated live on a canvas; nothing is pre-rendered video.

```
main.js, preload.js   Electron main process: windows, shortcuts, tray
brain/                prompts, AI providers, conversations, pictures, speech
renderer/             overlay: answer card, stickman, Circle, Guide, settings
renderer/engine/      canvas animation engine and the stickman
renderer/kit/         drawing kit used by "Show me"
site/                 landing page
docs/                 design, reference and how-to guides
```

## Contributing

Sticky is built by a small team on Linux, macOS and Windows. Start with [AGENTS.md](AGENTS.md) for the working rules and a map of the docs, and check [features](docs/reference/features.md) before building anything new.

- [Architecture](docs/explanation/architecture.md): modules and data flow
- [Testing](docs/how-to/testing.md): checks and canned lessons
- [Build the installers](docs/how-to/release.md): releases and the logo
- [Issues](issues.md) · [Changelog](changelog.md) · [Decisions](history.md)

## License

[MIT](LICENSE). Bundled third-party assets keep their own licenses, listed beside them in `renderer/assets/`.

---

<sub>Sticky's character is original. Alan Becker's animations inspired the genre, not the design.</sub>
