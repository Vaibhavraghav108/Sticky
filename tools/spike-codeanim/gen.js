// Spike (2026-12-08): can Claude explain better by writing its OWN animation code instead of
// Sticky's action lines? For each bench question, ask the model for one self-contained HTML page
// that animates the explanation on a canvas, then tools/spike-codeanim/render.js plays it in a
// locked-down window and tools/bench-render.js's judge scores it next to engine lessons.
//
//   node tools/spike-codeanim/gen.js <out dir> --models smart,best [--only a,b] [--effort high]
//
// COSTS USAGE: one call per question per model. Only the question text is sent. The page that
// comes back is never run here (Node); render.js runs it in a sandboxed Electron window with no
// network.

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const QUESTIONS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'lesson-bench.json'), 'utf8'));
const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

const SYSTEM = `You are an expert explainer-animator (think 3Blue1Brown, Kurzgesagt, a great teacher at a whiteboard). You write ONE self-contained HTML page that teaches the answer to a question through animation.

The page:
- Is 1280x720 CSS pixels: one <canvas> filling the page (scale it for devicePixelRatio), plain JavaScript, no libraries, no network, no images or fonts from outside, no user input needed.
- Plays by itself as a timed lesson of 60 to 80 seconds, in 5 to 8 steps, then stops on the final frame and sets window.__done = true.
- Drives everything from one clock: const t = (performance.now() - start) / 1000, inside requestAnimationFrame. Never setTimeout chains.
- Shows a short caption for each step (at most 14 words, at the bottom, 26 px or more): the words a teacher would say. The animation must carry the explanation; captions only name what is happening.

What makes it good:
- Show the MECHANISM moving: things flow, travel, transform, fill, split, compare. Every step changes something visible. Before and after side by side when useful.
- Start with a simple picture the learner already knows, then the real parts with labels (20 px or more), then the process step by step, then a recap that runs the whole thing once more.
- Use real names and real values (a real address, real numbers, real chamber names). Be correct.
- Use the whole canvas; nothing tiny in a corner; nothing overlapping text; clear colour coding that stays the same all lesson; ease motion (ease-in-out), with a little anticipation and overshoot where it helps.
- Keep the drawing clean: rounded shapes, consistent line widths, a light background.

Reply with ONLY the HTML document, from <!DOCTYPE html> to </html>, no explanation, no code fence.`;

function extractHtml(text) {
  const s = String(text || '');
  const i = s.search(/<!DOCTYPE html>/i);
  const j = s.toLowerCase().lastIndexOf('</html>');
  return i >= 0 && j > i ? s.slice(i, j + 7) : null;
}

async function main() {
  const out = path.resolve(argv[0] || '');
  if (!argv[0] || argv[0].startsWith('--')) { console.error('usage: node tools/spike-codeanim/gen.js <out dir> --models smart,best [--only a,b] [--effort high]'); process.exit(2); }
  const models = arg('models', 'smart').split(',');
  const only = arg('only', '') ? arg('only').split(',') : null;
  const effort = arg('effort', 'high');
  const qs = QUESTIONS.filter((q) => !only || only.includes(q.name));
  fs.mkdirSync(out, { recursive: true });

  const claude = require('../../brain/claude');
  // This process only: the app's tiers run at effort low; the spike asks for more thinking.
  for (const t of models) if (claude.TIERS[t]) claude.TIERS[t] = { ...claude.TIERS[t], effort };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-codeanim-'));

  const jobs = [];
  for (const tier of models) {
    for (const q of qs) {
      jobs.push((async () => {
        const t0 = Date.now();
        let text = '';
        const res = await claude.runClaude({ system: SYSTEM, user: `Question: ${q.q}\nAudience: a curious learner, not an expert. Write the page.`, tier, cwd: work, onText: (c) => { text += c; } }).done;
        const html = res.ok ? extractHtml(text) : null;
        const name = `${q.name}.${tier}`;
        if (html) fs.writeFileSync(path.join(out, `${name}.html`), html);
        const row = { name, q: q.q, question: q.name, tier, effort, ok: !!html, error: res.ok ? (html ? undefined : 'no HTML in the reply') : res.error, ms: Date.now() - t0, chars: html ? html.length : 0, costUsd: res.costUsd, model: res.model, output: res.usage?.output_tokens };
        console.log(`${name.padEnd(24)} ${row.ok ? 'ok ' : 'FAIL'} ${String(Math.round(row.ms / 1000)).padStart(4)} s  ${String(row.chars).padStart(6)} chars  $${(row.costUsd || 0).toFixed(3)}${row.error ? '  ' + String(row.error).slice(0, 80) : ''}`);
        return row;
      })());
    }
  }
  const rows = await Promise.all(jobs);
  fs.writeFileSync(path.join(out, 'gen.json'), JSON.stringify(rows, null, 1));
  // Only the folder made above (checked by name) is removed.
  if (path.dirname(work) === os.tmpdir() && /^sticky-codeanim-[A-Za-z0-9]+$/.test(path.basename(work))) fs.rmSync(work, { recursive: true, force: true });
}

main().catch((e) => { console.error(e); process.exit(1); });
