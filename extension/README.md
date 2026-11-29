# Page mode: the stickman on the web page you are reading

A browser extension (Chrome first; written to also load in Firefox, not tested there).
Instead of the whiteboard, the stickman works **on the page itself**: it highlights and
circles the real words, points at them, lifts a copy of a word off the page and carries it,
draws pictures and arrows in the margins, and scrolls the page to the next part. The page
stays fully usable (the overlay never catches the mouse), and its content is never changed.

It needs the **Stickman Tutor app** running on the same computer: the extension sends your
question and the text near the screen to the app, the app asks Claude (your Claude Code
login), and the script streams back and plays on the page.

## 1. Build it (once, and again after pulling engine changes)

```bash
npm install                     # first time only
node tools/build-extension.js   # copies the engine, pictures and font into extension/shared/
```

## 2. Load it in Chrome (Ubuntu and Mac are the same)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `extension` folder of this repo.
4. Pin it: puzzle-piece icon in the toolbar → pin **Stickman Tutor: page mode**.

After changing files in `extension/` (or re-running the build), press the ↻ (reload)
button on its card in `chrome://extensions` and reload the web page.

## 3. Pair it with the app

1. Start the app: `npm start`.
2. Right-click the desktop stickman → **Page mode: pair a browser…** → **Copy code**.
3. The extension's options page opened by itself when you installed it (if not:
   `chrome://extensions` → the extension's **Details** → **Extension options**). Paste the
   code, press **Save**. It says "Connected to the Stickman app … Ready!" when it works.

The code is stored only in the extension (`chrome.storage.local`) and in the app's data folder
(`~/.config/stickman-tutor/page-token.txt` on Linux, `~/Library/Application Support/stickman-tutor/`
on Mac). The app listens on `127.0.0.1:47213` only and refuses web pages and wrong codes.

## 4. Use it

1. On any article: select a few words you don't understand (or nothing).
2. Press **Ctrl+Shift+Y** (Mac: **Cmd+Shift+Y**) or click the toolbar button.
3. The stickman pops in at the bottom corner and opens the ask box. Type a question (or
   just press Enter to explain the selection) and watch.

- Click the stickman (or press Esc) while it explains: stop.
- Click it when idle: the ask box again. "close page mode" in the box removes it from the page.
- Quality (Haiku/Sonnet/Opus) and Simple/Deep come from the app's right-click menu.
- Change the shortcut at `chrome://extensions/shortcuts`.

## Limits (known)

- It can't run on `chrome://` pages, the Chrome Web Store, or PDFs shown in Chrome's built-in
  viewer (Chrome forbids scripts there). Use the desktop stickman for PDFs.
- Pages whose text lives in an inner scrolling box (some web apps) scroll only partly.
- Pages with no free margins (side bars everywhere, narrow windows): pictures go where there
  is the least text, sometimes over a side bar.
- Branded Chrome 137+ ignores the `--load-extension` command-line flag, which only matters for
  the test harness (`tools/test-page-mode.js` uses Playwright's Chromium); "Load unpacked"
  works as usual.

## Files

```
manifest.json   MV3: activeTab + scripting + storage only (no access to any site until you press it)
background.js   toolbar button / shortcut → inject; relay to the app over WebSocket (pairing code)
content.js      loads page/main.js once per tab
page/main.js    overlay (shadow DOM, full-window canvas, pointer-events none), ask box, wiring
page/pagestage.js   the engine's Stage in page units: follows scrolling, no whiteboard
page/pagerunner.js  the engine's Runner + mark / pluck / scroll; 1000x600 points → visible window
page/pagemark.js    a mark on the page's real words (highlight, underline, circle, box)
page/pagetext.js    numbered text blocks for Claude; finding a phrase (exact, then fuzzy)
options.html/.js    pairing page
shared/         built copy of renderer/engine, pictures, icons, font, recipes (git-ignored)
```
