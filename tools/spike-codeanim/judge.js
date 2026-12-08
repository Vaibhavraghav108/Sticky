// Spike: contact sheets and judge scores for the code animations, next to an engine run.
//
//   node tools/spike-codeanim/judge.js <code dir> <engine render dir> [--judge-tier smart]
//
// <code dir>: gen.js + render.js output. <engine render dir>: a tools/bench-render.js --judge
// output (render-<time>/ with results.json). Same rubric and judge tier for both. COSTS USAGE:
// one vision call per code animation. Writes <code dir>/compare.md and compare.json.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { judge, JUDGE_KEYS } = require('../bench-render');

const ROOT = path.join(__dirname, '..', '..');
const argv = process.argv.slice(2);
const tierArg = argv.indexOf('--judge-tier');
const TIER = tierArg >= 0 ? argv[tierArg + 1] : 'smart';
const [codeArg, engineArg] = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--judge-tier');
const codeDir = path.resolve(codeArg);

async function main() {
  const gen = JSON.parse(fs.readFileSync(path.join(codeDir, 'gen.json'), 'utf8'));
  const rendered = JSON.parse(fs.readFileSync(path.join(codeDir, 'render.json'), 'utf8'));
  // One or more engine render folders, comma-separated (their rows are pooled).
  const engine = { rows: String(engineArg).split(',').flatMap((d) => JSON.parse(fs.readFileSync(path.join(path.resolve(d), 'results.json'), 'utf8')).rows) };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-judge-'));
  const rows = await Promise.all(gen.filter((g) => g.ok).map(async (g) => {
    const r = rendered.find((x) => x.name === g.name) || {};
    const sheet = path.join(codeDir, `${g.name}.sheet.jpg`);
    execFileSync(path.join(ROOT, 'myenv', 'bin', 'python'), ['-I', path.join(ROOT, 'tools', 'bench-sheet.py'), path.join(codeDir, 'frames', g.name), sheet, '--n', '8']);
    const j = await judge(sheet, g.q, TIER, work);
    console.log(`${g.name.padEnd(24)} judge ${j.scores ? j.scores.overall : 'failed ' + (j.error || 'unreadable')}`);
    return { ...g, render: r, judge: j };
  }));
  if (path.dirname(work) === os.tmpdir() && /^sticky-judge-[A-Za-z0-9]+$/.test(path.basename(work))) fs.rmSync(work, { recursive: true, force: true });

  const avg = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-');
  const groups = { ['engine (today\'s prompts, Sonnet)']: engine.rows.filter((r) => r.judge?.scores).map((r) => ({ name: r.name, s: r.judge.scores })) };
  for (const tier of [...new Set(rows.map((r) => r.tier))]) groups[`code, ${tier} tier, effort ${rows.find((r) => r.tier === tier).effort}`] = rows.filter((r) => r.tier === tier && r.judge.scores).map((r) => ({ name: r.question, s: r.judge.scores, ms: r.ms, cost: r.costUsd }));
  const md = ['# Spike: engine lessons vs AI-written animations', '', `Judge: ${TIER} tier, same rubric (tools/bench-render.js), one contact sheet of 8 frames per lesson.`, '', '| group | lessons | ' + JUDGE_KEYS.join(' | ') + ' | mean time to write | mean cost |', '|---|---|' + JUDGE_KEYS.map(() => '---|').join('') + '---|---|'];
  for (const [g, list] of Object.entries(groups)) md.push(`| ${g} | ${list.length} | ${JUDGE_KEYS.map((k) => avg(list.map((x) => x.s[k]))).join(' | ')} | ${list[0]?.ms ? avg(list.map((x) => x.ms / 1000)) + ' s' : '-'} | ${list[0]?.cost != null ? '$' + avg(list.map((x) => x.cost || 0)).replace(/^(\d+\.\d)$/, '$1') : '-'} |`);
  md.push('', '| question | ' + Object.keys(groups).join(' | ') + ' |', '|---|' + Object.keys(groups).map(() => '---|').join(''));
  const names = [...new Set(Object.values(groups).flat().map((x) => x.name))].sort();
  for (const n of names) md.push(`| ${n} | ${Object.values(groups).map((list) => list.find((x) => x.name === n)?.s.overall ?? '-').join(' | ')} |`);
  for (const r of rows) {
    md.push('', `## ${r.name}`, '', `Written in ${Math.round(r.ms / 1000)} s, ${r.chars} characters, $${(r.costUsd || 0).toFixed(3)}; ${r.render.done ? `finished at ${Math.round(r.render.doneMs / 1000)} s` : 'never set __done'}; console errors ${r.render.errors?.length ?? '?'}.`);
    if (r.judge.scores) md.push('', ...r.judge.scores.problems.map((p) => `- problem: ${p}`), ...r.judge.scores.fixes.map((p) => `- fix: ${p}`));
  }
  fs.writeFileSync(path.join(codeDir, 'compare.md'), md.join('\n') + '\n');
  fs.writeFileSync(path.join(codeDir, 'compare.json'), JSON.stringify({ tier: TIER, rows }, null, 1));
  console.log(`\n${md.slice(0, 10).join('\n')}\n\nreport: ${path.join(codeDir, 'compare.md')}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
