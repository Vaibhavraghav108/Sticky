#!/usr/bin/env node
// `npm start` / `npm run shot` on every OS. The old scripts set ELECTRON_OZONE_PLATFORM_HINT
// inline (`VAR=x electron ...`), which cmd.exe on Windows cannot run. Linux still gets exactly
// that: X11 through XWayland, which the overlay needs (see README). Other OSes need neither.
// Extra arguments pass through: `node tools/start.js --shot`.
const { spawn } = require('child_process');
const path = require('path');

const electron = require('electron'); // the path to the downloaded Electron binary
const linux = process.platform === 'linux';
// STICKY_OZONE=wayland (tests only) runs on a Wayland display instead, such as a hidden one that
// keeps test windows off the user's screen (docs/how-to/testing.md). The default stays X11.
const ozone = process.env.STICKY_OZONE === 'wayland' ? 'wayland' : 'x11';
const args = [path.join(__dirname, '..'), ...(linux ? [`--ozone-platform=${ozone}`] : []), ...process.argv.slice(2)];
const env = linux ? { ...process.env, ELECTRON_OZONE_PLATFORM_HINT: ozone } : process.env;

const child = spawn(electron, args, { stdio: 'inherit', env, windowsHide: false });
child.on('error', (e) => { console.error(`Could not start Electron: ${e.message}`); process.exit(1); });
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
