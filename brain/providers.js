// AI providers the app can think with: Claude Code or Codex (ChatGPT). Finds the installed
// CLI, reports whether it is logged in, installs it for the user, and starts the login.
//
// Install is "one click" but never silent: the Settings panel shows what will run first
// (describeInstall) and only runs it after the user presses the button. Installs go to the
// user's own folders (no sudo): Claude's official installer puts `claude` in ~/.local/bin;
// Codex is installed with `npm install -g --prefix ~/.local`.

const { spawn, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const IS_WIN = process.platform === 'win32';

const PROVIDERS = {
  claude: {
    id: 'claude', name: 'Claude Code', maker: 'Anthropic', bin: 'claude', envBin: 'CLAUDE_BIN',
    tierLabels: { fast: 'Haiku', smart: 'Sonnet', best: 'Opus' },
    loginArgs: ['auth', 'login'], loginHelp: 'run: claude',
    streams: true, // answers arrive token by token
  },
  codex: {
    id: 'codex', name: 'Codex', maker: 'OpenAI (ChatGPT)', bin: 'codex', envBin: 'CODEX_BIN',
    tierLabels: { fast: 'Low effort', smart: 'Medium effort', best: 'High effort' },
    loginArgs: ['login'], loginHelp: 'run: codex login',
    streams: true, // App Server, with codex exec as the compatibility fallback
  },
};
const ids = () => Object.keys(PROVIDERS);

// Apps started from a desktop icon often lack the shell's PATH: look in the usual places too.
function searchDirs() {
  const home = os.homedir();
  return [
    ...(process.env.PATH || '').split(path.delimiter),
    path.join(home, '.local', 'bin'),
    path.join(home, '.claude', 'local'),
    path.join(home, '.npm-global', 'bin'),
    '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin',
    ...(IS_WIN ? [path.join(process.env.APPDATA || '', 'npm'), path.join(home, '.local', 'bin')] : []),
  ].filter(Boolean);
}
function findBin(name) {
  const p = PROVIDERS[name];
  const env = p && process.env[p.envBin];
  if (env && fs.existsSync(env)) return env;
  const names = IS_WIN ? [`${name}.exe`, `${name}.cmd`] : [name];
  for (const d of searchDirs()) for (const n of names) {
    const f = path.join(d, n);
    try { if (fs.statSync(f).isFile()) return f; } catch { /* not in this folder */ }
  }
  return null;
}

function run(bin, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout, env: process.env, windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, code: err?.code, stdout: String(stdout || ''), stderr: String(stderr || '') }));
  });
}

/** @returns {Promise<{ id, name, installed, path?, version?, loggedIn }>} */
async function status(id) {
  const p = PROVIDERS[id];
  if (!p) return { id, installed: false, loggedIn: false };
  const bin = findBin(p.bin);
  const out = { id, name: p.name, maker: p.maker, installed: !!bin, path: bin || undefined, loggedIn: false, streams: p.streams, tierLabels: p.tierLabels, loginHelp: p.loginHelp };
  if (!bin) return out;
  const [v, a] = await Promise.all([run(bin, ['--version']), id === 'claude' ? run(bin, ['auth', 'status']) : run(bin, ['login', 'status'])]);
  out.version = v.stdout.trim().split('\n')[0].slice(0, 60) || undefined;
  if (id === 'claude') { try { out.loggedIn = !!JSON.parse(a.stdout).loggedIn; } catch { out.loggedIn = a.ok; } }
  else out.loggedIn = a.ok;
  return out;
}

// The command that installs a provider, as { file, args, text } (text is what the user is
// shown). null when this machine lacks what is needed (reason in `missing`).
function installPlan(id) {
  const home = os.homedir();
  if (id === 'claude') {
    if (IS_WIN) return { file: 'powershell', args: ['-NoProfile', '-Command', 'irm https://claude.ai/install.ps1 | iex'], text: "powershell: irm https://claude.ai/install.ps1 | iex  (Anthropic's installer)" };
    return { file: '/bin/sh', args: ['-c', 'curl -fsSL https://claude.ai/install.sh | bash'], text: "curl -fsSL https://claude.ai/install.sh | bash  (Anthropic's installer)" };
  }
  if (id === 'codex') {
    const npm = findBin('npm') || findNpm();
    if (!npm) return { missing: 'Needs Node.js (npm). Install Node from nodejs.org, then try again.' };
    const prefix = path.join(home, '.local');
    return { file: npm, args: ['install', '-g', '--prefix', prefix, '@openai/codex'], text: `npm install -g --prefix ~/.local @openai/codex`, env: { PATH: `${path.dirname(npm)}${path.delimiter}${process.env.PATH || ''}` } };
  }
  return null;
}
function findNpm() {
  const names = IS_WIN ? ['npm.cmd'] : ['npm'];
  for (const d of searchDirs()) for (const n of names) {
    const f = path.join(d, n);
    try { if (fs.statSync(f).isFile()) return f; } catch { /* not in this folder */ }
  }
  return null;
}
const describeInstall = (id) => { const p = installPlan(id); return p ? (p.missing ? { missing: p.missing } : { text: p.text }) : null; };

const running = new Map(); // id → child (one install/login at a time per provider)

/** Runs the install; onLog(line) gets output lines. Resolves { ok, error? } once it ends. */
function install(id, onLog = () => {}) {
  const plan = installPlan(id);
  if (!plan) return Promise.resolve({ ok: false, error: 'Unknown provider.' });
  if (plan.missing) return Promise.resolve({ ok: false, error: plan.missing });
  if (running.has(id)) return Promise.resolve({ ok: false, error: 'Already running.' });
  return new Promise((resolve) => {
    let tail = '';
    const child = spawn(plan.file, plan.args, { env: { ...process.env, ...(plan.env || {}) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    running.set(id, child);
    const feed = (c) => { for (const l of c.toString('utf8').split(/\r?\n/)) if (l.trim()) { tail = l.trim(); onLog(l.trim().slice(0, 200)); } };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => { running.delete(id); resolve({ ok: false, error: e.message }); });
    child.on('close', async (code) => {
      running.delete(id);
      // The exit code is not enough (some installers exit 0 and do nothing): look for the binary.
      const st = await status(id);
      resolve(code === 0 && st.installed ? { ok: true } : { ok: false, error: code === 0 ? 'Install finished but the command was not found.' : tail || `Install failed (exit ${code}).` });
    });
  });
}

/** Starts the CLI's browser login. Resolves when it exits: { ok } (re-check status after). */
function login(id, onLog = () => {}) {
  const p = PROVIDERS[id];
  const bin = p && findBin(p.bin);
  if (!bin) return Promise.resolve({ ok: false, error: `${p?.name || id} is not installed.` });
  if (running.has(`login:${id}`)) return Promise.resolve({ ok: false, error: 'Already running.' });
  return new Promise((resolve) => {
    const child = spawn(bin, p.loginArgs, { env: process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    running.set(`login:${id}`, child);
    const timer = setTimeout(() => child.kill('SIGTERM'), 5 * 60 * 1000); // browser login abandoned
    const feed = (c) => { for (const l of c.toString('utf8').split(/\r?\n/)) if (l.trim()) onLog(l.trim().slice(0, 200)); };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => { clearTimeout(timer); running.delete(`login:${id}`); resolve({ ok: false, error: e.message }); });
    child.on('close', (code) => { clearTimeout(timer); running.delete(`login:${id}`); resolve({ ok: code === 0 }); });
  });
}

// Quit: stop installs/logins still running.
function stopAll() { for (const c of running.values()) try { c.kill('SIGTERM'); } catch { /* already exited */ }; running.clear(); }

module.exports = { PROVIDERS, ids, findBin, status, describeInstall, install, login, stopAll };
