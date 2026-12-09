// Lesson benchmark (I-72): measure whiteboard lesson quality and cost on a fixed set of
// varied questions (tools/lesson-bench.json), so a prompt or engine change is judged on
// many topics, not one. Scores come from brain/lessoncheck.js (no AI call).
//
//   node tools/lesson-bench.js cache [dir]           score lessons already in a cache folder
//                                                    (default: the app's user-data cache). Free.
//   node tools/lesson-bench.js script <file>         score one script file (one line per action)
//   node tools/lesson-bench.js live [--tier fast|smart|best] [--provider claude|codex]
//                                   [--depth simple|deep] [--only name,name] [--limit n] [--voice]
//                                   run the questions through the real brain. COSTS USAGE:
//                                   one lesson call per question plus any generated pictures.
//
// Live runs use a fresh temporary data folder (empty cache, no memory, no threads, no growth),
// so they never touch the user's data and every question is a real model call. Output:
// shots/bench/<time>/ with report.md, results.json and <name>.txt scripts (replay one with
// SHOT_SCRIPT=$PWD/shots/bench/<time>/<name>.txt npm run shot).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkLesson } = require('../brain/lessoncheck');

const ROOT = path.join(__dirname, '..');
const QUESTIONS = JSON.parse(fs.readFileSync(path.join(__dirname, 'lesson-bench.json'), 'utf8'));

function userCacheDir() {
  const base = process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support')
    : process.platform === 'win32' ? process.env.APPDATA || '' : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'stickman-tutor', 'cache');
}

function arg(name, dflt) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

const pad = (s, n) => String(s).slice(0, n).padEnd(n);
const med = (a) => { const b = a.filter((x) => x != null).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : '-'; };
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function table(rows) {
  const out = ['| name | score | scenes | talk | change | reveals | rebuilt | moods | me acts | long says | remade | unused | echoes | flags |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) out.push(`| ${r.name} | ${r.check.score} | ${r.check.scenes} | ${r.check.talk} | ${r.check.change} | ${r.check.reveals} | ${r.check.rebuilt} | ${r.check.moods} | ${r.check.meActs} | ${r.check.longSays} | ${r.check.remade} | ${r.check.unused} | ${r.check.echoes} | ${r.check.flags.join('; ').replace(/\|/g, '/')} |`);
  return out.join('\n');
}

function summary(rows) {
  const c = rows.map((r) => r.check);
  return `lessons ${rows.length} · mean score ${avg(c.map((x) => x.score)).toFixed(0)} · mean talk ${avg(c.map((x) => x.talk)).toFixed(1)} · mean change ${avg(c.map((x) => x.change)).toFixed(1)} · mean reveals ${avg(c.map((x) => x.reveals)).toFixed(1)} · lessons with rebuilt objects ${c.filter((x) => x.rebuilt).length} · mean moods ${avg(c.map((x) => x.moods)).toFixed(1)} · lessons where me acts ${c.filter((x) => x.meActs).length}\nmeasured, not scored: mean long says ${avg(c.map((x) => x.longSays)).toFixed(1)} · mean remade ${avg(c.map((x) => x.remade)).toFixed(1)} · mean unused ${avg(c.map((x) => x.unused)).toFixed(1)} · mean echoed speak= ${avg(c.map((x) => x.echoes)).toFixed(1)}`;
}

// ---- cache: score what is already there (board lessons only: 3+ script lines and a title) ----
function scoreCache(dir) {
  const rows = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    const lines = Array.isArray(j.lines) ? j.lines : [];
    if (!lines.some((l) => /^\+?\s*title\b/.test(String(l).trim()))) continue; // quick answers have no scenes
    rows.push({ name: (j.q || f).replace(/\s+/g, ' ').slice(0, 60), tier: j.tier || '', check: checkLesson(lines) });
  }
  rows.sort((a, b) => a.check.score - b.check.score);
  console.log(`${dir}\n${summary(rows)}\n`);
  for (const r of rows) console.log(`${pad(r.check.score, 4)}${pad(r.tier, 6)} ${pad(r.name, 60)} ${r.check.flags.length ? '· ' + r.check.flags.join(' · ') : ''}`);
}

// ---- live: run each question through the real brain in a throwaway data folder ----
async function live() {
  const tier = arg('tier', 'fast');
  const provider = arg('provider', 'claude');
  const depth = arg('depth', 'simple');
  const only = arg('only', '') ? arg('only').split(',') : null;
  const limit = Number(arg('limit', 0)) || Infinity;
  const qs = QUESTIONS.filter((q) => !only || only.includes(q.name)).slice(0, limit);
  if (!qs.length) { console.error('no questions match'); process.exit(1); }

  require('../brain/ai').setProvider(provider);
  const { Brain } = require('../brain/index');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const out = path.join(ROOT, 'shots', 'bench', `${stamp}-${provider}-${tier}`);
  fs.mkdirSync(out, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-bench-'));
  console.log(`live bench: ${qs.length} questions, ${provider} ${tier}, depth ${depth}\nout: ${out}\n`);

  const rows = [];
  for (const q of qs) {
    const lines = [], pics = [];
    let done;
    const finished = new Promise((r) => { done = r; });
    let error = null;
    const brain = new Brain(dataDir, (ev) => {
      if (ev.type === 'line') lines.push(ev.line);
      if (ev.type === 'pic') pics.push(ev);
      if (ev.type === 'error') error = ev.message;
      if (ev.type === 'end') done();
    });
    const t0 = Date.now();
    // Real pictures as in the app (on unless --no-photos). Plain Node has no nativeImage, so the
    // vision call sees see-through diagrams on black (the app puts them on white first).
    brain.explain({ question: q.q, answer: 'board', photos: !process.argv.includes('--no-photos'), ...(process.argv.includes('--voice') ? { voice: true } : {}) }, { tier, depth });
    // 'end' comes after the script and its pictures are done (and logged); 4-minute cap.
    await Promise.race([finished, new Promise((r) => setTimeout(r, 240000))]);
    brain.dispose();
    const ms = Date.now() - t0;
    fs.writeFileSync(path.join(out, `${q.name}.txt`), lines.join('\n') + '\n');
    // Its pictures and photos, for a replay without calls: SHOT_PICS=<this> SHOT_SCRIPT=<the .txt>.
    if (pics.length) fs.writeFileSync(path.join(out, `${q.name}.pics.json`), JSON.stringify(pics));
    const check = checkLesson(lines);
    rows.push({ name: q.name, shape: q.shape, q: q.q, ms, error, check });
    console.log(`${pad(q.name, 20)} score ${pad(check.score, 4)} talk ${pad(check.talk, 3)} change ${pad(check.change, 3)} moods ${pad(check.moods, 2)} me ${pad(check.meActs, 2)} spoken ${pad(check.spoken, 4)} ${error ? 'ERROR ' + error : ''}`);
  }

  // Usage and cost from the throwaway usage log (lesson calls and picture calls).
  let usage = [];
  try { usage = fs.readFileSync(path.join(dataDir, 'usage.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { /* no usage log: costs unknown */ }
  const lessons = usage.filter((u) => u.kind !== 'picture' && u.kind !== 'move' && u.kind !== 'photo');
  const photos = usage.filter((u) => u.kind === 'photo');
  const pics = usage.filter((u) => u.kind === 'picture');
  const sum = (a, f) => a.reduce((s, u) => s + (f(u) || 0), 0);
  const cost = `lesson calls ${lessons.length}: output ${sum(lessons, (u) => u.usage?.output)} tokens, $${sum(lessons, (u) => u.costUsd).toFixed(3)} · picture calls ${pics.length}: output ${sum(pics, (u) => u.usage?.output)} tokens, $${sum(pics, (u) => u.costUsd).toFixed(3)} · photos ${photos.filter((u) => u.ok).length}/${photos.length} found, $${sum(photos, (u) => u.costUsd).toFixed(4)} · median first line ${med(lessons.map((u) => u.firstLineMs))} ms (API first event ${med(lessons.map((u) => u.apiStartMs))} ms)`;

  const md = `# Lesson bench ${stamp}\n\nProvider ${provider}, tier ${tier}, depth ${depth}. Scores from brain/lessoncheck.js (heuristic: shows vs talks; not correctness).\n\n${summary(rows)}\n\n${cost}\n\n${table(rows)}\n`;
  fs.writeFileSync(path.join(out, 'report.md'), md);
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ provider, tier, depth, rows, usage }, null, 1));
  console.log(`\n${summary(rows)}\n${cost}\nreport: ${path.join(out, 'report.md')}`);
  // Only the folder this run made (checked) is removed.
  if (path.dirname(dataDir) === os.tmpdir() && /^sticky-bench-[A-Za-z0-9]+$/.test(path.basename(dataDir))) fs.rmSync(dataDir, { recursive: true, force: true });
}

const mode = process.argv[2];
if (mode === 'cache') scoreCache(process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : userCacheDir());
else if (mode === 'script') {
  const lines = fs.readFileSync(process.argv[3], 'utf8').split('\n');
  console.log(JSON.stringify(checkLesson(lines), null, 1));
} else if (mode === 'live') live().catch((e) => { console.error(e); process.exit(1); });
else console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 17).join('\n'));
