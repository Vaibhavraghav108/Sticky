// AI providers the app can think with: Claude Code, Codex (ChatGPT), or the user's own API key for
// Anthropic, OpenAI or Gemini (D-044, no CLI). For the CLIs: finds the installed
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
// No CLI at all: the user's own API key for Anthropic, OpenAI or Gemini (brain/apikeys.js, D-044),
// or any OpenAI-compatible endpoint (brain/custom-api.js).
// Nothing to install; "logged in" means a key is saved.
const { KEY_PROVIDERS } = require('./apikeys');
for (const [id, k] of Object.entries(KEY_PROVIDERS)) PROVIDERS[id] = { id, name: k.name, maker: k.maker, apiKey: true, custom: !!k.custom, tierLabels: k.tierLabels, streams: true, placeholder: k.placeholder, where: k.where, cheap: k.cheap };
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
    try { if (fs.statSync(f).isFile()) return IS_WIN && /\.cmd$/i.test(f) ? (cmdTarget(f, name) || f) : f; } catch { /* not in this folder */ }
  }
  return null;
}

// Windows: npm installs CLIs as a `.cmd` wrapper, and Node refuses to spawn a `.cmd` without a
// shell (spawn EINVAL since the 2024 batch-file fix). A shell is no answer here: cmd.exe would
// re-parse the long system prompt we pass as an argument. So find the real .exe behind the
// wrapper: Claude's wrapper names it; Codex's runs a .js that starts a vendored codex.exe.
function cmdTarget(cmdFile, name) {
  let text;
  try { text = fs.readFileSync(cmdFile, 'utf8'); } catch { return null; }
  // The last quoted path is the program; an earlier "%dp0%\node.exe" is only Node itself.
  const m = [...text.matchAll(/"%dp0%\\([^"]+\.(exe|js))"/gi)].filter((x) => !/^node\.exe$/i.test(x[1])).pop();
  if (!m) return null;
  const target = path.join(path.dirname(cmdFile), m[1]);
  if (m[2].toLowerCase() === 'exe') return fs.existsSync(target) ? target : null;
  // A .js launcher: look for <name>.exe in its package (Codex keeps it in a platform package).
  return findFile(path.dirname(path.dirname(target)), `${name}.exe`, 8);
}
function findFile(dir, file, depth) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of entries) if (e.isFile() && e.name.toLowerCase() === file) return path.join(dir, e.name);
  if (depth <= 0) return null;
  for (const e of entries) if (e.isDirectory()) { const f = findFile(path.join(dir, e.name), file, depth - 1); if (f) return f; }
  return null;
}

function run(bin, args, timeout = 8000) {
  return new Promise((resolve) => {
    // execFile throws at once (not through the callback) for a file it cannot start, such as a
    // Windows .cmd: report that as "not ok" instead of crashing the status check.
    try {
      execFile(bin, args, { timeout, env: process.env, windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, code: err?.code, stdout: String(stdout || ''), stderr: String(stderr || '') }));
    } catch (e) { resolve({ ok: false, code: e.code, stdout: '', stderr: e.message }); }
  });
}

/** @returns {Promise<{ id, name, installed, path?, version?, loggedIn }>} */
async function status(id) {
  const p = PROVIDERS[id];
  if (!p) return { id, installed: false, loggedIn: false };
  if (p.apiKey) {
    // The custom endpoint shows its base URL and model (never its key); its one model is every tier.
    const endpoint = KEY_PROVIDERS[id].mod.info?.() || undefined;
    const tierLabels = endpoint ? { fast: endpoint.model, smart: endpoint.model, best: endpoint.model } : p.tierLabels;
    return { id, name: p.name, maker: p.maker, apiKey: true, custom: p.custom, endpoint, installed: true, loggedIn: KEY_PROVIDERS[id].mod.hasKey(), streams: p.streams, tierLabels, placeholder: p.placeholder, where: p.where, cheap: p.cheap };
  }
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
    // Windows: npm is npm.cmd, which Node will not start without a shell (I-246, as I-245).
    // Run npm's own script with the node.exe beside it instead. No --prefix: npm's default
    // global folder there (%APPDATA%\npm) is the user's own and is where findBin looks.
    if (IS_WIN) {
      const dir = path.dirname(npm);
      const node = path.join(dir, 'node.exe'), cli = path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js');
      if (!fs.existsSync(node) || !fs.existsSync(cli)) return { missing: 'Needs Node.js (npm). Install Node from nodejs.org, then try again.' };
      return { file: node, args: [cli, 'install', '-g', '@openai/codex'], text: 'npm install -g @openai/codex' };
    }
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

/** Which provider can answer now (installed and logged in): `preferred` if it can, else the
 * first that can, else null. With every provider's status, for the first-run check. */
async function pickReady(preferred) {
  const all = await Promise.all(ids().map(status));
  const ready = all.filter((s) => s.installed && s.loggedIn);
  return { id: (ready.find((s) => s.id === preferred) || ready[0])?.id || null, all };
}

module.exports = { PROVIDERS, ids, findBin, status, pickReady, describeInstall, install, login, stopAll };
