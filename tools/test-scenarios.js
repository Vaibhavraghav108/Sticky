// Plays test scenarios like a user would, and writes a report a person (or a tester agent) can
// read: what Claude wrote, what it cost, which things covered each other, whether a lesson was
// stopped, and a contact sheet of frames laid over the screen it was looking at.
//
//   node tools/test-scenarios.js [name ...]            run all (or some) scenarios
//   node tools/test-scenarios.js --list
// Scenarios: tools/scenarios.json. Fixture screens: run tools/render-fixtures.js first.
// Output: shots/scenarios/<name>/ (frames, log.txt, sheet.png, report.json) and
//         shots/scenarios/report.md (all of them).
// Real Claude calls cost money (circle questions use Sonnet: ~$0.02-0.05 each); repeats hit the cache.

const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'shots', 'scenarios');
const ALL = JSON.parse(fs.readFileSync(path.join(__dirname, 'scenarios.json'), 'utf8'));

// Only plain names become folder names (never an unchecked path in a delete).
const SAFE = /^[a-z0-9-]{1,40}$/;

function clearPngs(dir) {
  if (path.dirname(dir) !== OUT || !SAFE.test(path.basename(dir))) throw new Error(`refusing to clean ${dir}`);
  for (const f of fs.readdirSync(dir)) if (/^(frame|screen)-\d+\.png$|^(sheet\.png|log\.txt|report\.json)$/.test(f)) fs.unlinkSync(path.join(dir, f));
}

function runOne(sc) {
  return new Promise((resolve) => {
    if (!SAFE.test(sc.name)) throw new Error(`bad scenario name ${sc.name}`);
    const dir = path.join(OUT, sc.name);
    fs.mkdirSync(dir, { recursive: true });
    clearPngs(dir);
    const env = { ...process.env, ELECTRON_OZONE_PLATFORM_HINT: 'x11', SHOT_DIR: dir, SHOT_EVERY: String(sc.every || 1500), SHOT_TOTAL: String(sc.maxMs || 400000), SHOT_ANSWER: sc.answer || 'auto' };
    delete env.ELECTRON_RUN_AS_NODE;
    if (sc.steps) env.SHOT_SEQ = JSON.stringify(sc.steps);
    if (sc.script) env.SHOT_SCRIPT = path.join(ROOT, sc.script);
    if (sc.circle) env.SHOT_CIRCLE = sc.circle;
    const args = ['.', '--ozone-platform=x11', '--shot', '--no-sandbox'];
    const t0 = Date.now();
    const child = spawn(path.join(ROOT, 'node_modules', '.bin', 'electron'), args, { cwd: ROOT, env });
    const log = [];
    let doneTimer = null;
    const onData = (buf) => {
      for (const line of String(buf).split('\n')) {
        if (!line.trim() || /gpu|vaapi|dbus|Fontconfig|libva/i.test(line)) continue;
        log.push(line);
        // The sequence is over (or a replay ended): give the last lesson a moment, then stop.
        if (/\[seq\] done/.test(line) || (sc.script && /\[lesson-end\]/.test(line))) { clearTimeout(doneTimer); doneTimer = setTimeout(() => child.kill('SIGTERM'), 4000); }
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', () => {
      clearTimeout(doneTimer);
      fs.writeFileSync(path.join(dir, 'log.txt'), log.join('\n'));
      resolve(report(sc, dir, log, Date.now() - t0));
    });
  });
}

const grab = (log, tag) => log.map((l) => { const i = l.indexOf(`[${tag}] `); if (i < 0) return null; try { return JSON.parse(l.slice(i + tag.length + 3).replace(/\s*\(\S+:\d+\)\s*$/, '')); } catch { return null; } }).filter(Boolean);

function report(sc, dir, log, ms) {
  const brain = grab(log, 'brain').filter((b) => b.kind !== 'move');
  const summaries = grab(log, 'overlap-summary');
  const overlaps = summaries.flatMap((s) => s.list || []);
  const ends = grab(log, 'lesson-end');
  const errors = log.filter((l) => /\b(error|Uncaught|TypeError|ReferenceError|lesson failed)\b/i.test(l) && !/Persistent cache|gpu_|ERROR:viz|ERROR:ui|cert_verify/.test(l)).slice(0, 20);
  const warnings = log.filter((l) => /\[renderer:warn|warn\]|skipped line|no such thing|unknown action/i.test(l)).slice(0, 30);
  // What Claude wrote, per request (the newest cache files of this run).
  const scripts = [];
  const cacheDir = path.join(process.env.HOME || '', '.config', 'stickman-tutor', 'cache');
  try {
    const since = Date.now() - ms - 2000;
    const files = fs.readdirSync(cacheDir).map((f) => ({ f, t: fs.statSync(path.join(cacheDir, f)).mtimeMs })).filter((x) => x.t >= since).sort((a, b) => a.t - b.t);
    for (const { f } of files) { try { scripts.push(JSON.parse(fs.readFileSync(path.join(cacheDir, f), 'utf8')).lines); } catch { /* unreadable cache entry: skipped */ } }
  } catch { /* no cache folder yet */ }
  const sheet = makeSheet(dir);
  const r = {
    name: sc.name, about: sc.about || '', seconds: Math.round(ms / 1000),
    requests: brain.map((b) => ({ kind: b.kind, model: b.model, cached: b.cached, ok: b.ok, lines: b.lines, firstLineMs: b.firstLineMs, cost: b.costUsd || 0, error: b.error })),
    cost: Math.round(brain.reduce((a, b) => a + (b.costUsd || 0), 0) * 10000) / 10000,
    lessons: ends.map((e) => ({ stopped: !!e.stopped, steps: e.steps, got: e.got })),
    overlaps: { total: overlaps.length, text: overlaps.filter((o) => o.type === 'text').length, circle: overlaps.filter((o) => o.type === 'circle').length, object: overlaps.filter((o) => o.type === 'object').length, actor: overlaps.filter((o) => o.type === 'actor').length, list: overlaps },
    errors, warnings, scripts, sheet,
    check: sc.check || '',
  };
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(r, null, 2));
  return r;
}

function makeSheet(dir) {
  try {
    execFileSync(path.join(ROOT, 'myenv', 'bin', 'python'), ['-I', path.join(__dirname, 'contact-sheet.py'), dir], { stdio: 'pipe', timeout: 120000 });
    return path.join(dir, 'sheet.png');
  } catch (e) { return `no sheet (${String(e.message).slice(0, 80)})`; }
}

function markdown(rs) {
  const out = ['# Scenario report', '', `Run: ${new Date().toISOString()}`, '', '| scenario | cost | lessons (stopped?) | overlaps text/circle/object/actor | errors |', '|---|---|---|---|---|'];
  for (const r of rs) out.push(`| ${r.name} | $${r.cost} | ${r.lessons.map((l) => (l.stopped ? 'STOPPED' : 'ok')).join(', ') || '-'} | ${r.overlaps.text}/${r.overlaps.circle}/${r.overlaps.object}/${r.overlaps.actor} | ${r.errors.length} |`);
  for (const r of rs) {
    out.push('', `## ${r.name}`, r.about, '', `Check: ${r.check}`, '', `Sheet: ${r.sheet}`);
    for (const o of r.overlaps.list.slice(0, 15)) out.push(`- overlap ${o.type}: ${o.a} × ${o.b} (${o.cover}%, at ${o.at}s, step: ${o.step})`);
    for (const e of r.errors) out.push(`- error: ${e.slice(0, 200)}`);
    r.scripts.forEach((s, i) => out.push('', `Script ${i + 1}:`, '```', ...s, '```'));
  }
  return out.join('\n');
}

// GNOME's blank screen throttles the overlay to ~1 fps: lessons run ~10x slow, wait steps time
// out and the overlap check barely samples, so the whole report is wrong (it happened on
// 2026-12-01: "0 overlaps", STOPPED lessons). Refuse to run then, and keep the screen awake
// while the run goes (an idle inhibitor for this process only; no setting is changed).
function screenBlank() {
  try {
    const out = execFileSync('gdbus', ['call', '--session', '--dest', 'org.gnome.ScreenSaver', '--object-path', '/org/gnome/ScreenSaver', '--method', 'org.gnome.ScreenSaver.GetActive'], { stdio: 'pipe', timeout: 3000 });
    return /true/.test(String(out));
  } catch { return false; } // not GNOME, or no screensaver service: nothing to check
}
function keepAwake() {
  try {
    const p = spawn('gnome-session-inhibit', ['--inhibit', 'idle', '--reason', 'stickman scenario tests', 'sleep', '86400'], { stdio: 'ignore' });
    p.on('error', () => {});
    process.on('exit', () => { try { p.kill(); } catch { /* already exited */ } });
  } catch { /* gnome-session-inhibit missing: the screen may blank (see the testing guide) */ }
}

(async () => {
  const want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (process.argv.includes('--list')) { for (const s of ALL) console.log(`${s.name}: ${s.about || ''}`); return; }
  if (screenBlank() && !process.argv.includes('--blank-ok')) {
    console.log('The screen is blank (screensaver on): the overlay would run at ~1 fps and the report would be wrong. Wake the screen and run again.');
    process.exitCode = 2;
    return;
  }
  keepAwake();
  const list = want.length ? ALL.filter((s) => want.includes(s.name)) : ALL.filter((s) => !s.manual);
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  for (const sc of list) {
    process.stdout.write(`${sc.name} … `);
    const r = await runOne(sc);
    results.push(r);
    console.log(`$${r.cost}, lessons ${r.lessons.map((l) => (l.stopped ? 'STOPPED' : 'ok')).join(',') || '-'}, overlaps ${r.overlaps.total} (text ${r.overlaps.text}, circle ${r.overlaps.circle}, object ${r.overlaps.object}, actor ${r.overlaps.actor}), errors ${r.errors.length}`);
  }
  fs.writeFileSync(path.join(OUT, 'report.md'), markdown(results));
  console.log(`report: ${path.join(OUT, 'report.md')}`);
})();
