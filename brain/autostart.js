// Start Sticky when the computer starts (Settings → Stickman). Only an installed copy can be
// started at login: `npm start` runs Electron from the repository, and a login item pointing at
// that would start a bare Electron with no app.
//
// The system is the record, not settings.json: the user can turn the entry off in Windows'
// Startup apps or macOS Login Items, and the switch must show that.
//   Windows, macOS: Electron's login item (app.setLoginItemSettings). On an unsigned Mac it may
//     not take effect or wait for approval in System Settings; `status` reports that.
//   Linux: a desktop entry in ~/.config/autostart (the freedesktop autostart standard).
const fs = require('fs');
const os = require('os');
const path = require('path');

function linuxFile(env = process.env, home = os.homedir()) {
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'autostart', 'sticky.desktop');
}

// The command that starts this installed copy on Linux: the AppImage itself when run from one
// (process.execPath is then a temporary mount), otherwise the installed binary. The x11 flag is
// the one the launcher passes (package.json build.linux.executableArgs).
function linuxEntry({ appImage, execPath }) {
  const bin = appImage || execPath;
  const q = /[\s"'\\$`]/.test(bin) ? `"${bin.replace(/(["\\$`])/g, '\\$1')}"` : bin;
  return ['[Desktop Entry]', 'Type=Application', 'Name=Sticky', 'Comment=A stickman that explains things on your desktop',
    `Exec=${q} --ozone-platform=x11`, 'X-GNOME-Autostart-enabled=true', 'Terminal=false', ''].join('\n');
}

// { supported, on, note } for the Settings switch.
function getAutostart(app, { platform = process.platform, env = process.env } = {}) {
  if (!app.isPackaged) return { supported: false, on: false, note: 'only in the installed Sticky' };
  if (platform === 'linux') {
    let on = false;
    try { on = !/^X-GNOME-Autostart-enabled=false/m.test(fs.readFileSync(linuxFile(env), 'utf8')); } catch {}
    return { supported: true, on };
  }
  const s = app.getLoginItemSettings();
  const note = s.status === 'requires-approval' ? 'allow Sticky in System Settings → General → Login Items' : '';
  return { supported: true, on: !!s.openAtLogin, note };
}

function setAutostart(app, on, { platform = process.platform, env = process.env } = {}) {
  if (!app.isPackaged) return getAutostart(app, { platform, env });
  if (platform === 'linux') {
    const file = linuxFile(env);
    if (on) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, linuxEntry({ appImage: env.APPIMAGE, execPath: process.execPath })); }
    else fs.rmSync(file, { force: true });
  } else app.setLoginItemSettings({ openAtLogin: !!on });
  return getAutostart(app, { platform, env });
}

module.exports = { getAutostart, setAutostart, linuxEntry, linuxFile };
