# Build the installers

Sticky ships as a normal app on each system ([D-041](../../history.md#d-041--installers-for-windows-macos-and-linux-with-electron-builder)): users install it, open it from the Start menu, Applications or their app launcher, and never run npm. Developers still use `npm start` from the repository; both run the same code.

| System | File | Installs to | Built on |
| --- | --- | --- | --- |
| Windows 10/11 (x64) | `Sticky-<version>-win-x64.exe` | the user's own folder (no admin), with Start-menu and desktop shortcuts | Windows |
| macOS (Apple silicon) | `Sticky-<version>-mac-arm64.dmg` | Applications (drag in) | macOS |
| Linux (x64) | `Sticky-<version>-linux-x86_64.AppImage`, `Sticky-<version>-linux-amd64.deb` | AppImage: anywhere, run it; .deb: `sudo apt install ./<file>.deb` | Linux |

Users still need Claude Code or Codex installed and logged in. When none is, Sticky opens Settings → AI at start with Install and Log in buttons (I-248).

## Build on GitHub (all three at once)

1. Open the repository's **Actions** tab → **release** → **Run workflow** on the branch you want.
2. When the three jobs finish, download `sticky-Windows`, `sticky-macOS` and `sticky-Linux` from the run's **Artifacts**.

To publish a version: set `"version"` in [package.json](../../package.json), merge to `main`, then push a tag:

```bash
git tag v0.2.0
git push origin v0.2.0
```

The workflow ([release.yml](../../.github/workflows/release.yml)) attaches the installers, `latest*.yml` and the `.blockmap` files to a **draft** GitHub Release. A person checks the files and presses Publish. Keep the `latest*.yml` files: installed copies read them to find the update (see [Updates](#updates)).

## Updates

An installed Sticky checks the GitHub releases of this repository 20 s after start and every 6 hours ([brain/updater.js](../../brain/updater.js), [D-042](../../history.md#d-042--auto-update-from-github-releases-with-electron-updater)). Pre-releases count; drafts do not.

| System | What happens |
| --- | --- |
| Windows (setup .exe) | Downloads in the background, installs when the user quits; menu: **Restart to update to X** |
| Linux AppImage | The same |
| macOS dmg | Says a version is out; **Download Sticky X…** opens its release page (an ad-hoc-signed app cannot update itself) |
| Linux deb | The same as macOS (installing needs admin rights) |

The user can turn it off in Settings → AI and cost → **Check for updates**. `npm start` never checks.

To try a whole update without publishing: build, put the installer and a `latest.yml` whose `version` is higher into a folder, serve it (`python -m http.server 8765`), and start the unpacked app with `STICKY_UPDATE_FEED=http://127.0.0.1:8765/`. The download lands in `%LOCALAPPDATA%\stickman-tutor-updater\pending` on Windows.

## Version numbers

Versions are `MAJOR.MINOR.PATCH` and go up slowly (team decision, 2026-12-12):

| Change | Example | New version |
| --- | --- | --- |
| Fixes, polish, a small improvement | first-run AI setup, a Windows bug fix | patch: 0.1.0 → **0.1.1** |
| A noticeable new feature for users | a new way to ask, auto-update | minor: 0.1.x → **0.2.0** |
| Ready for everyone, stable | — | **1.0.0** |

Several small changes can share one release. When unsure, choose the smaller step. Release notes are written for users, like an app store's "What's new": what they can now do, no issue IDs or team details.

## Build on your own computer

```bash
npm install
npm run dist          # installers for this computer's system, into dist/
npm run dist:win      # or name one: dist:win, dist:mac, dist:linux (each only on its own OS)
npx electron-builder --dir   # just the unpacked app in dist/<os>-unpacked, quicker to test
```

On Windows, test the unpacked app with `dist\win-unpacked\Sticky.exe`; on Linux and macOS, run the app inside `dist/linux-unpacked/` or `dist/mac-arm64/`.

## What the package contains, and why

The config is the `build` section of [package.json](../../package.json).

- **Files:** only what the app loads at runtime (`main.js`, `preload.js`, `brain/`, `renderer/`, `profile/`, `assets/`, `data/` and the runtime `dependencies`). Tests, docs, `tools/`, `site/` and `shots/` are left out. A package the renderer loads (such as the hand font) must be in `dependencies`, not `devDependencies`, or the installed app loses it.
- **Unpacked files:** `brain/*.py` sit outside the app archive because the system Python runs them (Linux guidance and the GNOME shortcut portal). Native modules are unpacked automatically.
- **Speech model:** only this system's onnxruntime binaries are packed; the Whisper model is still downloaded when the user turns on Talk to me.
- **Data folder:** the installed app and `npm start` share the same data folder (`stickman-tutor` under the system's app-data folder; `main.js` pins it), so settings, history and memory carry over.
- **Linux:** the launcher passes `--ozone-platform=x11`, as `npm start` does, because the overlay needs X11 through XWayland.
- **macOS:** `LSUIElement` keeps Sticky out of the Dock (menu bar icon only); the microphone prompt explains hold-to-talk.
- **Single instance:** opening Sticky while it runs brings the stickman out instead of starting a second one.

## Not done yet

- **No code signing.** Windows SmartScreen shows "Windows protected your PC": click **More info → Run anyway**. macOS builds are ad-hoc signed only, so the first open needs right-click → **Open** (or `xattr -dr com.apple.quarantine /Applications/Sticky.app`). Signing needs paid certificates (I-54).
- **Versions before auto-update** (0.1.0, 0.1.1) cannot update themselves: install the next version over them once.
- **No Intel Mac build.** The macOS runner is Apple silicon; an Intel build needs an Intel runner or a check that the native modules cross-build.
- **Size:** about 210 MB for the Windows installer, mostly Electron, onnxruntime (hold-to-talk) and pdf.js/MathJax.

Checked 2026-12-12 on Windows 11: the installer built, and Aditya installed it (Start menu, desktop shortcut, tray all work). The macOS and Linux installers have not yet been tried on real machines.
