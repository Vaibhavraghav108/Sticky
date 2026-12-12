// "What's new" (release 0.2.0 tracker): on the first start of a newer version the stickman says
// a few lines about it, from data/whats-new.json. A new user (still to be onboarded) hears
// nothing: everything is new to them. A user from before this existed has no saved version,
// so they are an upgrade too.
const fs = require('fs');
const path = require('path');

const parts = (v) => String(v || '').split(/[.-]/).slice(0, 3).map((n) => Number(n) || 0);
function newer(a, b) { // a > b
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// lines: what to say now (may be empty); the caller saves `current` as the last version seen.
function whatsNew({ current, last, newUser, notes }) {
  if (newUser || !current || (last && !newer(current, last))) return [];
  const lines = notes?.[current];
  return Array.isArray(lines) ? lines.filter((l) => typeof l === 'string' && l.trim()).slice(0, 3) : [];
}

function readNotes(dir = path.join(__dirname, '..', 'data')) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'whats-new.json'), 'utf8')); } catch { return {}; }
}

module.exports = { whatsNew, readNotes, newer };
