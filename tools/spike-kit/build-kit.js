// Spike 2 (2026-12-08): have Claude write the reusable animation kit described in kit-spec.md,
// once. Three calls: the runtime and general parts first, then the heart and the engine in
// parallel, each given the runtime so they use its helpers. COSTS USAGE (Sonnet, effort high).
//
//   node tools/spike-kit/build-kit.js <out dir>
//
// Writes <out>/kit-core.js, kit-heart.js, kit-engine.js and kit.js (all three joined) and
// build.json (times, sizes, cost). Nothing here runs the code; tools/spike-kit/check.html does,
// in the spike's locked-down renderer.

const fs = require('fs');
const os = require('os');
const path = require('path');

const SPEC = fs.readFileSync(path.join(__dirname, 'kit-spec.md'), 'utf8');
const out = path.resolve(process.argv[2] || '');
if (!process.argv[2]) { console.error('usage: node tools/spike-kit/build-kit.js <out dir>'); process.exit(2); }

const SYSTEM = `You are a senior graphics engineer who writes beautiful, robust canvas animation code for explainer videos (the polish of 3Blue1Brown or Kurzgesagt). You write plain modern JavaScript for a browser, no libraries, no network, no modules: a classic script that defines or extends the global object K. Follow the specification exactly: names, arguments, defaults, return values. Code must never throw on odd arguments. Reply with ONLY the JavaScript, no explanation, no code fence.`;

function extractJs(text) {
  let s = String(text || '').trim();
  const fence = s.match(/```(?:js|javascript)?\n([\s\S]*?)```/);
  if (fence) s = fence[1];
  return s.trim();
}

async function call(claude, user, work) {
  const t0 = Date.now();
  let text = '';
  const res = await claude.runClaude({ system: SYSTEM, user, tier: 'smart', cwd: work, onText: (c) => { text += c; } }).done;
  return { ok: res.ok, error: res.error, js: res.ok ? extractJs(text) : '', ms: Date.now() - t0, costUsd: res.costUsd };
}

async function main() {
  fs.mkdirSync(out, { recursive: true });
  const claude = require('../../brain/claude');
  claude.TIERS.smart = { ...claude.TIERS.smart, effort: 'high' }; // this process only
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-kit-'));
  const log = {};

  const core = await call(claude, `${SPEC}\n\nWrite kit-core.js: \`window.K = {...}\` with the Look, the Runtime, Nodes and ALL General parts (everything except the Domain parts). Also expose for other files: K.register(kind, factory) is not needed; instead expose K.node(drawFn, opts) (the base node maker every part uses: it handles x, y, scale, alpha, show/hide/moveTo/pulse/glow/say/remove/at and drawing order), K.color(name) (palette lookup), K.ease, K.drawLabel(ctx, text, x, y, opts) and K.leader(ctx, from, to, text, opts) (a label with a leader line), so the domain parts can be written in separate files that run after this one. Document these helpers with a short comment each.`, work);
  console.log(`core   ${core.ok ? 'ok' : 'FAIL ' + core.error}  ${Math.round(core.ms / 1000)} s  ${core.js.length} chars  $${(core.costUsd || 0).toFixed(3)}`);
  log.core = { ...core, js: undefined, chars: core.js.length };
  if (!core.ok) process.exit(1);
  fs.writeFileSync(path.join(out, 'kit-core.js'), core.js);

  const domain = (name) => call(claude, `${SPEC}\n\nHere is kit-core.js, already written and loaded before your file:\n\n${core.js}\n\nWrite kit-${name}.js: add K.${name} exactly as the Domain parts section describes, using K.node and the other core helpers. Make it anatomically / mechanically correct and beautiful: smooth bezier shapes, gradients, clear part colours, moving dots for blood or gas, valves that visibly open and shut. Only this one part.`, work);
  const [heart, engine] = await Promise.all([domain('heart'), domain('engine')]);
  for (const [n, r] of [['heart', heart], ['engine', engine]]) {
    console.log(`${n.padEnd(6)} ${r.ok ? 'ok' : 'FAIL ' + r.error}  ${Math.round(r.ms / 1000)} s  ${r.js.length} chars  $${(r.costUsd || 0).toFixed(3)}`);
    log[n] = { ...r, js: undefined, chars: r.js.length };
    if (r.ok) fs.writeFileSync(path.join(out, `kit-${n}.js`), r.js);
  }
  fs.writeFileSync(path.join(out, 'kit.js'), [core.js, heart.js, engine.js].join('\n;\n'));
  fs.writeFileSync(path.join(out, 'build.json'), JSON.stringify(log, null, 1));
  if (path.dirname(work) === os.tmpdir() && /^sticky-kit-[A-Za-z0-9]+$/.test(path.basename(work))) fs.rmSync(work, { recursive: true, force: true });
}

main().catch((e) => { console.error(e); process.exit(1); });
