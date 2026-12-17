// Rendered lesson bench (I-72, I-73): replay lesson scripts in the real app, measure what the
// learner SEES, and optionally have a vision model judge it. tools/lesson-bench.js scores the
// script text only; this scores the screen.
//
//   node tools/bench-render.js <dir> [--only a,b] [--limit n] [--every ms] [--max ms] [--tiles n]
//                                    [--judge] [--judge-tier fast|smart|best]
//
// <dir> holds <name>.txt scripts (and <name>.pics.json pictures, if any): a `lesson-bench.js live`
// folder under shots/bench/, or tools/lessons. For each script it
//   1. replays it with `npm run shot` (SHOT_SCRIPT, SHOT_PICS, board on) in a fresh
//      temporary config folder: no AI call, the user's data untouched;
//   2. reads the app's own test logs: [lesson-end] (how long it played, stopped?),
//      [overlap-summary] (renderer/overlapcheck.js: text, object and actor overlaps), warnings
//      (unknown actions, failed actions, skipped lines);
//   3. makes a contact sheet and the board-use measure (tools/bench-sheet.py, myenv Python);
//   4. with --judge: sends the sheet and the question to the selected tier (default smart) with a
//      fixed rubric and records its scores and top problems. COSTS USAGE: one vision call per
//      lesson. Only the sheet image and the question text are sent.
// Output: <dir>/render-<time>/ with sheets, frames, report.md and results.json.
//
// Needs a display (Electron opens the real overlay: keep the mouse off it, I-21). Electron is
// started with --no-sandbox, which Ubuntu agent shells need (I-17); test runs only.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { checkLesson } = require('../brain/lessoncheck');

const ROOT = path.join(__dirname, '..');
const PY = path.join(ROOT, 'myenv', 'bin', 'python');
const QUESTIONS = JSON.parse(fs.readFileSync(path.join(__dirname, 'lesson-bench.json'), 'utf8'));

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };

// ---- the judge -------------------------------------------------------------------------------
// Fixed rubric, so runs are comparable. The model sees stills, so motion is judged from the
// sequence. Scores 1-10; overall is the judge's own, not an average.
const JUDGE_PROMPT = `You judge animated lessons made by a desktop tutor app: whiteboard scenes with a stick figure teacher, icons, labels, arrows, cards, charts, pictures and 3D models, or free-form animations with captions. Judge only what is shown, not the style. You get a contact sheet of frames from one lesson, in time order (numbered, with the time), and the question it answers.

Score each from 1 (bad) to 10 (excellent), strictly; a 10 should be rare:
- understand: could a learner understand the answer from what is SHOWN, without the speech bubbles or captions?
- visual: do the pictures carry the explanation (a mechanism, parts, a flow, before/after), or is it mostly text and talk?
- readable: are text, labels and objects big enough and legible at a glance?
- layout: is the board used well: no overlaps or covered text, nothing cut off, not crowded in a corner, not mostly empty?
- motion: does the sequence show change and progress from frame to frame (things move, build up, transform), not the same picture with new text?
- correct: is what is drawn correct for the question (wrong arrows, wrong labels, unrelated pictures count against it)?
- overall: would a learner prefer this to a good text answer?

Reply with ONLY one JSON object, no prose, no code fence:
{"understand":n,"visual":n,"readable":n,"layout":n,"motion":n,"correct":n,"overall":n,"problems":["the 3 most important problems, each under 20 words, naming the frame number"],"fixes":["the 3 changes that would help most, each under 20 words"]}`;

const JUDGE_KEYS = ['understand', 'visual', 'readable', 'layout', 'motion', 'correct', 'overall'];

// The first complete JSON object only: the judge sometimes adds a "Correction:" and a second
// object after it, and first-{-to-last-} did not parse (I-160, 2026-12-09).
function firstObject(s) {
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return s.slice(start, i + 1);
  }
  return null;
}

function parseJudge(text) {
  const m = firstObject(String(text || ''));
  if (!m) return null;
  try {
    const j = JSON.parse(m);
    const out = {};
    for (const k of JUDGE_KEYS) { const v = Number(j[k]); if (!(v >= 1 && v <= 10)) return null; out[k] = v; }
    out.problems = (Array.isArray(j.problems) ? j.problems : []).map(String).slice(0, 3);
    out.fixes = (Array.isArray(j.fixes) ? j.fixes : []).map(String).slice(0, 3);
    return out;
  } catch { return null; }
}

async function judge(sheetFile, question, tier, cwd) {
  const { runModel } = require('../brain/ai');
  const data = fs.readFileSync(sheetFile).toString('base64');
  let text = '';
  const t0 = Date.now();
  const res = await runModel({ system: JUDGE_PROMPT, user: `The question: ${question}\nJudge the lesson in the attached contact sheet.`, tier, cwd, images: [{ mediaType: 'image/jpeg', data }], onText: (t) => { text += t; } }).done;
  return { ok: res.ok, error: res.ok ? undefined : res.error, scores: res.ok ? parseJudge(text) : null, raw: text.slice(0, 2000), costUsd: res.costUsd, ms: Date.now() - t0 };
}

// ---- one replay ------------------------------------------------------------------------------
// The renderer's console reaches main's stdout as "[renderer:<level>] <message> (<file>:<line>)".
function tagged(line, tag) {
  const i = line.indexOf(`[${tag}] `);
  if (i < 0) return null;
  const body = line.slice(i + tag.length + 3).replace(/ \([^()]*:\d+\)\s*$/, '');
  try { return JSON.parse(body); } catch { return null; }
}

function replay({ script, pics, framesDir, every, max }) {
  return new Promise((resolve) => {
    const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-render-'));
    // STICKY_OZONE=wayland: a Wayland display instead of X11, such as a hidden one (testing guide).
    const ozone = process.env.STICKY_OZONE === 'wayland' ? 'wayland' : 'x11';
    const env = { ...process.env, XDG_CONFIG_HOME: cfg, SHOT_DIR: framesDir, SHOT_SCRIPT: script, SHOT_ANSWER: 'board', SHOT_EVERY: String(every), SHOT_TOTAL: String(max), ELECTRON_OZONE_PLATFORM_HINT: ozone };
    delete env.ELECTRON_RUN_AS_NODE;
    if (pics) env.SHOT_PICS = pics;
    else delete env.SHOT_PICS;
    const electron = path.join(ROOT, 'node_modules', '.bin', 'electron');
    const child = spawn(electron, ['.', `--ozone-platform=${ozone}`, '--shot', '--no-sandbox'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = { end: null, overlap: null, warnings: [], errors: [], ms: 0 };
    const t0 = Date.now();
    let buf = '', ending = null;
    const onLine = (line) => {
      const end = tagged(line, 'lesson-end');
      if (end) {
        out.end = end;
        out.ms = Date.now() - t0;
        // Let the last frame and the overlap summary land, then close the app.
        ending ||= setTimeout(() => child.kill('SIGTERM'), Math.max(1500, every + 500));
      }
      const ov = tagged(line, 'overlap-summary');
      if (ov) out.overlap = ov;
      if (/^\[renderer:(warning|2)\]/.test(line) && !/\[overlap|\[lesson-end|onnxruntime|Electron Security/.test(line)) out.warnings.push(line.replace(/^\[renderer:\w+\] /, '').slice(0, 200));
      if (/^\[renderer:(error|3)\]/.test(line)) out.errors.push(line.replace(/^\[renderer:\w+\] /, '').slice(0, 200));
    };
    const feed = (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); } };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    const hard = setTimeout(() => child.kill('SIGKILL'), max + 20000);
    child.on('exit', () => {
      clearTimeout(hard);
      clearTimeout(ending);
      if (!out.ms) out.ms = Date.now() - t0;
      // Only the folder made above (checked by name) is removed.
      if (path.dirname(cfg) === os.tmpdir() && /^sticky-render-[A-Za-z0-9]+$/.test(path.basename(cfg))) fs.rmSync(cfg, { recursive: true, force: true });
      resolve(out);
    });
  });
}

// ---- report ----------------------------------------------------------------------------------
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f1 = (n) => (Number.isFinite(n) ? n.toFixed(1) : '-');

function report(rows, meta) {
  const judged = rows.filter((r) => r.judge?.scores);
  const lines = [`# Rendered bench ${meta.stamp}`, '', `Scripts from \`${meta.dir}\`. Replayed in the app (Linux, frames every ${meta.every} ms, board on, no AI call for the replay).${meta.judgeTier ? ` Judge: ${meta.judgeTier} tier, one vision call per lesson on the contact sheet.` : ' Not judged.'}`, ''];
  lines.push(`lessons ${rows.length} · finished ${rows.filter((r) => r.end && !r.end.stopped).length} · mean board use ${f1(avg(rows.map((r) => r.sheet?.used).filter(Number.isFinite)) * 100)}% · mean text overlaps ${f1(avg(rows.map((r) => r.overlap?.text ?? NaN).filter(Number.isFinite)))} · mean warnings ${f1(avg(rows.map((r) => r.warnings.length)))} · mean lessoncheck ${f1(avg(rows.map((r) => r.check.score)))}`);
  if (judged.length) lines.push(`judge means: ${JUDGE_KEYS.map((k) => `${k} ${f1(avg(judged.map((r) => r.judge.scores[k])))}`).join(' · ')} · cost $${judged.reduce((s, r) => s + (r.judge.costUsd || 0), 0).toFixed(3)}`);
  lines.push('', '| name | played s | board use | blank frames | overlaps text/object/actor | warnings | lessoncheck | judge overall | understand | visual | readable | layout | motion | correct |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const s = r.judge?.scores || {};
    const ov = r.overlap ? `${r.overlap.text ?? 0}/${r.overlap.object ?? 0}/${r.overlap.actor ?? 0}` : '-';
    lines.push(`| [${r.name}](${r.name}.sheet.jpg) | ${(r.ms / 1000).toFixed(0)}${r.end?.stopped ? ' (stopped)' : r.end ? '' : ' (no end)'} | ${r.sheet?.used != null ? Math.round(r.sheet.used * 100) + '%' : '-'} | ${r.sheet?.blank ?? '-'} | ${ov} | ${r.warnings.length + r.errors.length} | ${r.check.score} | ${s.overall ?? '-'} | ${s.understand ?? '-'} | ${s.visual ?? '-'} | ${s.readable ?? '-'} | ${s.layout ?? '-'} | ${s.motion ?? '-'} | ${s.correct ?? '-'} |`);
  }
  for (const r of rows) {
    const bits = [];
    if (r.judge?.scores) bits.push(...r.judge.scores.problems.map((p) => `- problem: ${p}`), ...r.judge.scores.fixes.map((p) => `- fix: ${p}`));
    else if (r.judge) bits.push(`- judge failed: ${r.judge.error || 'unreadable reply'}`);
    const warn = [...new Set([...r.errors, ...r.warnings])].slice(0, 6);
    bits.push(...warn.map((w) => `- log: \`${w.replace(/`/g, "'")}\``));
    if (bits.length) lines.push('', `## ${r.name}`, '', `Question: ${r.question}`, '', ...bits);
  }
  return lines.join('\n') + '\n';
}

// ---- main ------------------------------------------------------------------------------------
async function main() {
  // The one value that is not a flag or a flag's value.
  const VALUED = new Set(['--only', '--limit', '--every', '--max', '--tiles', '--judge-tier']);
  const pos = argv.filter((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1]));
  const dir = pos[0] ? path.resolve(pos[0]) : '';
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    console.error('usage: node tools/bench-render.js <dir with .txt scripts> [--only a,b] [--limit n] [--every ms] [--max ms] [--tiles n] [--judge] [--judge-tier smart]');
    process.exit(2);
  }
  if (!fs.existsSync(PY)) { console.error('needs myenv/ with Pillow: python3 -m venv myenv && myenv/bin/pip install pillow'); process.exit(2); }
  const only = arg('only', '') ? arg('only').split(',') : null;
  const limit = Number(arg('limit', 0)) || Infinity;
  const every = Number(arg('every', 2500));
  const max = Number(arg('max', 180000));
  const tiles = Number(arg('tiles', 8));
  const judgeTier = flag('judge') ? arg('judge-tier', 'smart') : null;

  const names = fs.readdirSync(dir).filter((f) => f.endsWith('.txt') && !f.endsWith('.model.txt')).map((f) => f.slice(0, -4))
    .filter((n) => !only || only.includes(n)).sort().slice(0, limit);
  if (!names.length) { console.error('no scripts match'); process.exit(1); }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const out = path.join(dir, `render-${stamp}`);
  fs.mkdirSync(out, { recursive: true });
  const work = judgeTier ? fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-judge-')) : null;
  console.log(`rendered bench: ${names.length} lessons from ${dir}${judgeTier ? `, judged by the ${judgeTier} tier (costs usage)` : ''}\nout: ${out}\n`);

  const rows = [];
  for (const name of names) {
    const script = path.join(dir, `${name}.txt`);
    const pics = fs.existsSync(path.join(dir, `${name}.pics.json`)) ? path.join(dir, `${name}.pics.json`) : null;
    const lines = fs.readFileSync(script, 'utf8').split('\n').filter((l) => l.trim());
    const question = QUESTIONS.find((q) => q.name === name)?.q
      || (lines.find((l) => /^\+?\s*title\b/.test(l)) || '').replace(/^.*text="?([^"]*)"?.*$/, '$1') || name;
    const framesDir = path.join(out, 'frames', name);
    const r = await replay({ script, pics, framesDir, every, max });
    let sheet = null;
    try {
      sheet = JSON.parse(execFileSync(PY, ['-I', path.join(__dirname, 'bench-sheet.py'), framesDir, path.join(out, `${name}.sheet.jpg`), '--n', String(tiles), '--every', String(every)], { encoding: 'utf8' }).trim().split('\n').pop());
    } catch (e) { console.warn(`${name}: sheet failed: ${e.message.split('\n')[0]}`); }
    const row = { name, question, ...r, sheet, check: checkLesson(lines) };
    if (judgeTier && sheet?.tiles) row.judge = await judge(path.join(out, `${name}.sheet.jpg`), question, judgeTier, work);
    rows.push(row);
    const s = row.judge?.scores;
    console.log(`${name.padEnd(22)} ${String(Math.round(r.ms / 1000)).padStart(4)} s  board ${sheet?.used != null ? String(Math.round(sheet.used * 100)).padStart(3) + '%' : '   -'}  overlaps ${r.overlap ? r.overlap.pairs : '-'}  warnings ${r.warnings.length + r.errors.length}${r.end ? '' : '  (no lesson end)'}${s ? `  judge ${s.overall}/10` : row.judge ? `  judge failed: ${row.judge.error || 'unreadable'}` : ''}`);
  }
  const meta = { stamp, dir: path.relative(ROOT, dir) || dir, every, judgeTier };
  fs.writeFileSync(path.join(out, 'report.md'), report(rows, meta));
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ ...meta, rows }, null, 1));
  if (work && path.dirname(work) === os.tmpdir() && /^sticky-judge-[A-Za-z0-9]+$/.test(path.basename(work))) fs.rmSync(work, { recursive: true, force: true });
  console.log(`\nreport: ${path.join(out, 'report.md')}`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { parseJudge, tagged, judge, JUDGE_PROMPT, JUDGE_KEYS };
