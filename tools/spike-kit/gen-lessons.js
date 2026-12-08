// Spike 2 (2026-12-08): per question, the model writes only a SHORT lesson script that uses the
// kit (kit-spec.md), streamed step by step. Measures how soon the first step could play.
//
//   node tools/spike-kit/gen-lessons.js <run dir> --kit <kit.js> --tiers smart,fast [--only a,b]
//
// Reply format (one section per step, so each step can play as soon as it has arrived):
//   @lesson <title>
//   @step <caption>
//   <JavaScript: the body of an async function; may await; keeps things for later steps on S>
//   @step <caption>
//   ...
// For each question and tier it writes <name>.<tier>.html: the kit, then the steps fed in at the
// times they arrived (measured from the first step, as in a streamed app), and gen.json with:
// time to the first text, time to the first complete step (= time to first movement), total time,
// cost, and the arrival time of every step. COSTS USAGE: one call per question per tier.

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const QUESTIONS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'lesson-bench.json'), 'utf8'));
const SPEC = fs.readFileSync(path.join(__dirname, '..', '..', 'renderer', 'kit', 'kit-spec.md'), 'utf8');
const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

const SYSTEM = `You write animated lessons as short scripts for the animation kit K below (a great teacher at a whiteboard, the polish of 3Blue1Brown). The kit draws; you direct.

${SPEC}

FORMAT. Reply with ONLY this, no prose, no code fence:
@lesson <a short title>
@step <caption: what a teacher would say, at most 14 words>
<JavaScript for this step: the body of an async function. await the animations that should finish before the next step. Keep anything later steps need on the shared object S (S.heart = K.heart({...})). Never redeclare S.>
@step <caption>
<JavaScript>
... 5 to 8 steps in all.

TEACHING.
- Step 1 is short and starts moving at once: a picture the learner already knows or the main parts appearing. It must be FAST to write: at most 6 lines of code.
- Show the MECHANISM moving: flows, packets, compares and swaps, strokes, phases, meters changing. Every step changes something visible; captions only name it.
- Real names and real values; correct science; a recap step at the end that runs the whole thing once more.
- Use the whole 1280 x 720 canvas (the caption bar takes the bottom 90 px, the title the top 70 px); place things with real coordinates; nothing overlapping; labels on everything.
- Prefer kit parts; use K.custom(draw) only for something the kit has no part for, and keep it short.
- Each step should take 6 to 12 seconds to play (await animations, add K.wait where the eye needs time).
- When the lesson moves to a new idea, start the step with await K.clear({ keep: [...] }) keeping only what the new idea builds on; never leave arrows or labels from an earlier idea on screen.
- Before you write each step, check that the caption says exactly what the picture shows at that moment, and that every number agrees with the numbers shown before.`;

// Sections from the streamed text: { title, steps: [{ caption, code, at }] }; a step is complete
// when the next @step (or the end) arrives.
function parse(text) {
  const out = { title: '', steps: [] };
  const parts = String(text).replace(/```[a-z]*\n?/g, '').split(/^@/m);
  for (const p of parts) {
    const nl = p.indexOf('\n');
    const head = (nl < 0 ? p : p.slice(0, nl)).trim();
    const body = nl < 0 ? '' : p.slice(nl + 1);
    if (/^lesson\b/.test(head)) out.title = head.replace(/^lesson\s*/, '');
    else if (/^step\b/.test(head)) out.steps.push({ caption: head.replace(/^step\s*/, ''), code: body.trim() });
  }
  return out;
}

function page(kit, lesson) {
  // The first step's arrival is time 0 (the app would start playing then); later steps join the
  // queue at their own arrival time, so a slow writer shows up as the lesson waiting.
  const t0 = lesson.steps[0]?.at ?? 0;
  // Each step is compiled on its own (as the app would, step by step as it streams in): a step
  // with a syntax error is skipped with a logged error, the rest of the lesson still plays.
  const steps = lesson.steps.map((s) => `  setTimeout(() => addStep(${JSON.stringify(s.caption)}, ${JSON.stringify(s.code)}), ${Math.max(0, Math.round(s.at - t0))});`).join('\n');
  const last = Math.max(0, Math.round((lesson.steps.at(-1)?.at ?? t0) - t0)) + 50;
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#f7f5f0;overflow:hidden}</style></head>
<body><script>
${kit}
</script><script>
window.onerror = (m) => console.error('lesson error: ' + m);
const S = {};
function addStep(caption, code) {
  let fn = null;
  try { fn = new Function('S', 'K', 'return (async () => {\\n' + code + '\\n})();'); } catch (e) { console.error('step skipped: ' + e.message); }
  K.step(caption, fn ? () => fn(S, K) : () => K.wait(1500));
}
K.lesson({ title: ${JSON.stringify(lesson.title)} });
${steps}
  setTimeout(() => K.end(), ${last});
</script></body></html>`;
}

async function main() {
  const out = path.resolve(argv[0] || '');
  const kitFile = arg('kit');
  if (!argv[0] || argv[0].startsWith('--') || !kitFile) { console.error('usage: node tools/spike-kit/gen-lessons.js <run dir> --kit <kit.js> --tiers smart,fast [--only a,b]'); process.exit(2); }
  const kit = fs.readFileSync(path.resolve(kitFile), 'utf8');
  const tiers = arg('tiers', 'smart').split(',');
  const only = arg('only', '') ? arg('only').split(',') : null;
  const qs = QUESTIONS.filter((q) => !only || only.includes(q.name));
  fs.mkdirSync(out, { recursive: true });
  const claude = require('../../brain/claude'); // app tiers; --effort overrides (this process only)
  const effort = arg('effort', '');
  if (effort) for (const t of tiers) if (claude.TIERS[t]) claude.TIERS[t] = { ...claude.TIERS[t], effort };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-kitgen-'));

  const rows = await Promise.all(tiers.flatMap((tier) => qs.map(async (q) => {
    const t0 = Date.now();
    let text = '', firstText = null;
    const arrivals = []; // time each @step marker appeared: the step before it is complete then
    const res = await claude.runClaude({ system: SYSTEM, user: `Question: ${q.q}\nAudience: a curious learner, not an expert.`, tier, cwd: work,
      onText: (c) => {
        if (firstText == null) firstText = Date.now() - t0;
        const before = (text.match(/^@step/gm) || []).length;
        text += c;
        const after = (text.match(/^@step/gm) || []).length;
        for (let k = before; k < after; k++) arrivals.push(Date.now() - t0);
      } }).done;
    const total = Date.now() - t0;
    const lesson = parse(text);
    // Step k is complete when marker k+1 arrives; the last one at the end.
    lesson.steps.forEach((s, k) => { s.at = arrivals[k + 1] ?? total; });
    const name = `${q.name}.${tier}`;
    const ok = res.ok && lesson.steps.length >= 2;
    if (ok) fs.writeFileSync(path.join(out, `${name}.html`), page(kit, lesson));
    fs.writeFileSync(path.join(out, `${name}.lesson.txt`), text);
    const row = { name, question: q.name, q: q.q, tier, effort: claude.TIERS[tier]?.effort, ok, error: ok ? undefined : (res.error || 'too few steps'),
      firstTextMs: firstText, firstStepMs: lesson.steps[0]?.at ?? null, ms: total, steps: lesson.steps.length, stepAt: lesson.steps.map((s) => s.at),
      chars: text.length, costUsd: res.costUsd, model: res.model };
    console.log(`${name.padEnd(22)} ${ok ? 'ok ' : 'FAIL'} first text ${(firstText / 1000).toFixed(1)} s  first step ${row.firstStepMs != null ? (row.firstStepMs / 1000).toFixed(1) : '-'} s  all ${(total / 1000).toFixed(0)} s  ${row.steps} steps  ${text.length} chars  $${(res.costUsd || 0).toFixed(3)}`);
    return row;
  })));
  fs.writeFileSync(path.join(out, 'gen.json'), JSON.stringify(rows, null, 1));
  if (path.dirname(work) === os.tmpdir() && /^sticky-kitgen-[A-Za-z0-9]+$/.test(path.basename(work))) fs.rmSync(work, { recursive: true, force: true });
}

main().catch((e) => { console.error(e); process.exit(1); });
