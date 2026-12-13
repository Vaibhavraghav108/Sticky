// Auto-update from the GitHub releases (D-042). The installed app checks the repository's
// releases a little after start and every 6 hours; it sends nothing about the user, only the
// request for the release list (as any download does).
//
// How far it can go depends on the install:
//   auto   - Windows (NSIS installer) and Linux AppImage: download in the background, install when
//            Sticky quits, or at once with "Restart to update".
//   notify - macOS (our builds are not Apple-signed, and macOS refuses to auto-update an unsigned
//            app) and Linux .deb (installing needs admin rights): say a new version is out, with a
//            button to its release page.
//   off    - `npm start` (not packaged) or Settings → "Check for updates" off.
//
// Every release is a GitHub pre-release until the team marks one stable, so pre-releases count.

const RELEASES = 'https://github.com/Vaibhavraghav108/Sticky/releases';
const FIRST_CHECK_MS = 20 * 1000;
const EVERY_MS = 6 * 60 * 60 * 1000;

/** Which kind of updating this install can do. Pure, for tests. */
function updateMode({ isPackaged, platform, appImage, enabled = true }) {
  if (!isPackaged || !enabled) return 'off';
  if (platform === 'win32') return 'auto';
  if (platform === 'linux') return appImage ? 'auto' : 'notify';
  return 'notify'; // darwin and anything else
}

/**
 * Starts checking. onState(state) gets every change:
 *   { status: 'idle'|'checking'|'none'|'available'|'downloading'|'ready'|'error', mode, version?, current, percent?, url?, error? }
 * Returns { check(), restart(), state(), stop() }.
 */
function startUpdater({ app, mode, onState = () => {}, log = console }) {
  const current = app.getVersion();
  let state = { status: 'idle', mode, current };
  const set = (s) => { state = { mode, current, ...s }; onState(state); };
  if (mode === 'off') return { check: async () => state, restart() {}, state: () => state, stop() {} };

  // Loaded only in an installed app: `npm start` never touches it.
  const { autoUpdater } = require('electron-updater');
  autoUpdater.logger = { info: () => {}, warn: (m) => log.warn('[update]', m), error: (m) => log.warn('[update]', m), debug: () => {} };
  autoUpdater.allowPrerelease = true;
  autoUpdater.disableWebInstaller = true; // NSIS full installer only, no web installer
  // Test hook: STICKY_UPDATE_FEED=<url> reads updates from a plain web folder (latest.yml beside
  // the installer) instead of GitHub, to try a whole update without publishing a release.
  if (process.env.STICKY_UPDATE_FEED) autoUpdater.setFeedURL({ provider: 'generic', url: process.env.STICKY_UPDATE_FEED });
  autoUpdater.autoDownload = mode === 'auto';
  autoUpdater.autoInstallOnAppQuit = mode === 'auto';

  autoUpdater.on('checking-for-update', () => set({ status: 'checking' }));
  autoUpdater.on('update-not-available', () => set({ status: 'none' }));
  autoUpdater.on('update-available', (info) => set({ status: mode === 'auto' ? 'downloading' : 'available', version: info?.version, percent: 0, url: `${RELEASES}/tag/v${info?.version}` }));
  autoUpdater.on('download-progress', (p) => { if (state.status === 'downloading') set({ ...state, percent: Math.round(p?.percent || 0) }); });
  autoUpdater.on('update-downloaded', (info) => set({ status: 'ready', version: info?.version, url: `${RELEASES}/tag/v${info?.version}` }));
  // A failed check (offline, GitHub down, a release without update files) is quiet: try later.
  autoUpdater.on('error', (e) => set({ status: 'error', error: String(e?.message || e).split('\n')[0].slice(0, 160) }));

  const check = async () => {
    if (state.status === 'downloading' || state.status === 'ready') return state;
    try { await autoUpdater.checkForUpdates(); } catch (e) { set({ status: 'error', error: String(e?.message || e).split('\n')[0].slice(0, 160) }); }
    return state;
  };
  const first = setTimeout(check, FIRST_CHECK_MS);
  const timer = setInterval(check, EVERY_MS);
  return {
    check,
    // isSilent: the installer runs without its window; isForceRunAfter: Sticky opens again after.
    restart: () => { if (state.status === 'ready') autoUpdater.quitAndInstall(true, true); },
    state: () => state,
    stop: () => { clearTimeout(first); clearInterval(timer); },
  };
}

module.exports = { updateMode, startUpdater, RELEASES };
