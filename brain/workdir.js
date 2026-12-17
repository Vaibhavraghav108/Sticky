// The folder the AI CLIs run in (I-1). Claude Code and Codex tell the model their working
// directory, so its path must not hold the user's name. Checked 2026-12-17 (Linux, Claude Code
// with Sticky's flags): the CLI's context lists "Primary working directory: <cwd>", the platform
// and the OS version. On Windows os.tmpdir() is C:\Users\<name>\AppData\Local\Temp, and the old
// fallback (the app's data folder) holds the name on every system.
//
// Codex writes the screenshots it is asked about into this folder, so it must also stay private:
// mkdtemp makes it 0700 on macOS and Linux; on Windows the shared C:\ProgramData folder is locked
// to this user with icacls (built into Windows) or not used.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

function userName() {
  try { return os.userInfo().username || ''; } catch { return process.env.USERNAME || process.env.USER || ''; }
}

/** True when the path names the user: their login name or their home folder. */
function namesUser(p, { user = userName(), home = os.homedir() } = {}) {
  const s = String(p).toLowerCase();
  if (home && s.startsWith(String(home).toLowerCase())) return true;
  // Split on separators so a short name ("al") is matched as a folder, not inside "/tmp/sticky-alpha".
  const name = String(user || '').toLowerCase();
  return !!name && s.split(/[\\/]/).includes(name);
}

function lockToUser(dir) {
  // Remove inherited access (ProgramData lets every user read) and give this user full control.
  execFileSync('icacls', [dir, '/inheritance:r', '/grant:r', `${userName()}:(OI)(CI)F`], { windowsHide: true, stdio: 'ignore', timeout: 10000 });
}

/**
 * Makes a fresh private working folder whose path does not name the user, when the system
 * allows one; otherwise the first folder that works, with a warning.
 * @param {string} dataDir the app's data folder, the last resort
 * @param {object} [o] for tests: platform, user, home, tmp, programData, mkdtemp, lock
 */
function makeWorkDir(dataDir, o = {}) {
  const platform = o.platform || process.platform;
  const who = { user: o.user ?? userName(), home: o.home ?? os.homedir() };
  const mkdtemp = o.mkdtemp || ((prefix) => fs.mkdtempSync(prefix));
  const lock = o.lock || lockToUser;
  const tmp = o.tmp || os.tmpdir();
  const bases = platform === 'win32'
    ? [{ dir: path.win32.join(o.programData || process.env.ProgramData || 'C:\\ProgramData', 'Sticky'), shared: true }, { dir: tmp }]
    : [{ dir: tmp }, { dir: '/tmp' }];
  bases.push({ dir: dataDir });
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  let fallback = null;
  for (const b of bases) {
    if (namesUser(b.dir, who) && fallback) continue; // a named folder is only worth making once, as the fallback
    let dir;
    try {
      if (b.shared) fs.mkdirSync(b.dir, { recursive: true });
      dir = mkdtemp(join(b.dir, b.shared ? 'w-' : 'sticky-'));
      if (b.shared) lock(dir);
    } catch {
      if (dir && b.shared) { try { fs.rmdirSync(dir); } catch { /* left empty */ } }
      continue;
    }
    if (!namesUser(dir, who)) return dir;
    fallback = fallback || dir;
  }
  if (fallback) console.warn('[workdir] no folder without the user name; the AI CLI will see', fallback);
  else { fallback = join(dataDir, 'claude-workdir'); fs.mkdirSync(fallback, { recursive: true }); }
  return fallback;
}

/**
 * True only for a folder makeWorkDir made (sticky-xxxxxx in a temp folder, w-xxxxxx in
 * ProgramData\Sticky), so removing it on quit can never delete anything else (working rule 10).
 */
function isWorkDir(dir) {
  const base = path.basename(String(dir || ''));
  const parent = path.dirname(String(dir || ''));
  if (/^sticky-[A-Za-z0-9]{6}$/.test(base)) return parent === os.tmpdir() || parent === '/tmp';
  if (/^w-[A-Za-z0-9]{6}$/.test(base)) return path.basename(parent) === 'Sticky' && /programdata$/i.test(path.dirname(parent));
  return false;
}

module.exports = { makeWorkDir, namesUser, isWorkDir };
