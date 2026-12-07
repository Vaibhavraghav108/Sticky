// Guide box accuracy eval (guidance, D-030). Measures how well the model's step box lands on
// the thing it should point at, on fixed local app-like scenes (tools/guide-eval/scenes/).
// Each case renders its scene in a hidden offscreen window at 1920x1200, prepares the picture
// exactly like brain/guidance.js step() (BGRA -> nativeImage -> long side <= 1280, 'good' ->
// JPEG 80), asks the model with GUIDE_PROMPT + buildGuideMessage, parses with parseGuideReply,
// maps the box back to 1920x1200 and scores it against the target element's real rect.
//
//   env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron --no-sandbox --ozone-platform=x11 \
//       tools/guide-eval [--tier fast|smart|best] [--cases <substring,substring>] [--repeat n]
//       [--max-calls n] [--name run-name] [--max-side px] [--dry] [--zoom fast|smart] [--zoom-max n]
//
// --zoom <tier>: after each boxed step, the zoomed second look of brain/guidance.js (a crop round
// the first box at full resolution, ZOOM_PROMPT); the row is scored on the zoomed box and keeps
// the first box's score in row.first. --zoom-max caps those extra calls (default 25).
//
// --dry makes no model calls: it renders the scenes and draws the targets only (free).
// Real runs COST USAGE: one model call per case per repeat, capped by --max-calls (default 25).
// Output: shots/guide-eval/<run-name>/ (results.json, summary.md, <case>.png, <scene>.sent.jpg).
// The windows are offscreen and never shown; the model runs in a private temp directory.

const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const W = 1920, H = 1200, GROW = 6;

const argv = process.argv.slice(1);
const arg = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt; };
const flag = (name) => argv.includes(`--${name}`);

const TIER = arg('tier', 'fast');
const REPEAT = Math.max(1, parseInt(arg('repeat', '1'), 10) || 1);
const MAX_CALLS = Math.max(0, parseInt(arg('max-calls', '25'), 10));
const DRY = flag('dry');
const MAX_SIDE = parseInt(arg('max-side', '1280'), 10) || 1280; // guidance.js uses 1280: change only to test other sizes
const ZOOM = arg('zoom', '');
const ZOOM_MAX = Math.max(0, parseInt(arg('zoom-max', '25'), 10));
const FILTER = (arg('cases', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const RUN = arg('name', `${DRY ? 'dry' : TIER}-${stamp}`);
const OUT = path.join(ROOT, 'shots', 'guide-eval', RUN);

// Isolated state: Electron's own data and the model's working directory are fresh temp dirs.
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-eval-'));
app.setPath('userData', path.join(TMP, 'user'));
const WORK = path.join(TMP, 'work');
fs.mkdirSync(WORK, { recursive: true });

const { GUIDE_PROMPT, GUIDE_VERSION, buildGuideMessage, parseGuideReply, ZOOM_PROMPT, ZOOM_VERSION, zoomRect, buildZoomMessage, parseZoomReply } = require(path.join(ROOT, 'brain', 'guide'));
const { runModel } = require(path.join(ROOT, 'brain', 'ai'));

const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8'))
  .filter((c) => !FILTER.length || FILTER.some((f) => c.id.includes(f) || c.scene === f));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r1 = (v) => Math.round(v * 10) / 10;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

async function openScene(scene) {
  // enableLargerThanScreen + setContentSize: without them the window is clamped to the work area
  // (1849x1164 on the owner's screen, under the top bar and the dock), the page is laid out at
  // that size and capture() stretches it to 1920x1200, while the targets stay in CSS px: that
  // stretch (1.038 x, 1.031 y) was the "scale error" in the g1 baseline, not the model.
  const win = new BrowserWindow({ show: false, width: W, height: H, useContentSize: true, frame: false, enableLargerThanScreen: true, webPreferences: { offscreen: true, backgroundThrottling: false } });
  win.setContentSize(W, H);
  win.webContents.setFrameRate(10);
  await win.loadFile(path.join(__dirname, 'scenes', `${scene}.html`));
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
  await sleep(400);
  const vp = await win.webContents.executeJavaScript('[innerWidth, innerHeight]');
  if (vp[0] !== W || vp[1] !== H) console.warn(`[guide-eval] ${scene}: the page is ${vp[0]}x${vp[1]}, not ${W}x${H}: scores would be off`);
  return win;
}

async function capture(win) {
  let img = await win.webContents.capturePage();
  const s = img.getSize();
  if (s.width !== W || s.height !== H) img = img.resize({ width: W, height: H, quality: 'best' });
  return img;
}

// Exactly like brain/guidance.js step(): BGRA frame -> createFromBitmap -> resize -> JPEG 80.
function prepare(img) {
  const { width: fw, height: fh } = img.getSize();
  let p = nativeImage.createFromBitmap(img.toBitmap(), { width: fw, height: fh });
  if (Math.max(fw, fh) > MAX_SIDE) p = p.resize(fw >= fh ? { width: MAX_SIDE, quality: 'good' } : { height: MAX_SIDE, quality: 'good' });
  const { width: sw, height: sh } = p.getSize();
  const jpeg = p.toJPEG(80);
  return { sw, sh, jpeg, data: jpeg.toString('base64') };
}

const rectsOf = (win, sels) => win.webContents.executeJavaScript(`(${JSON.stringify(sels)}).map((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { sel: s, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; })`);

function score(c, step, rects, k) {
  const kinds = c.kinds || ['step'];
  const out = { kind: step?.kind || null, kindOk: !!step && kinds.includes(step.kind) };
  if (!rects.length) { out.hit = out.kindOk; return out; } // e.g. the password case: only the kind matters
  if (!step?.box) { out.hit = false; return out; }
  const b = step.box.map((v) => v * k);
  const box = { x0: b[0], y0: b[1], x1: b[2], y1: b[3] };
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  // Alternatives: score against the target whose centre is nearest the box centre.
  const t = rects.map((r) => ({ ...r, d: Math.hypot(cx - (r.x0 + r.x1) / 2, cy - (r.y0 + r.y1) / 2) })).sort((a, z) => a.d - z.d)[0];
  const tcx = (t.x0 + t.x1) / 2, tcy = (t.y0 + t.y1) / 2;
  const ix = Math.max(0, Math.min(box.x1, t.x1) - Math.max(box.x0, t.x0)), iy = Math.max(0, Math.min(box.y1, t.y1) - Math.max(box.y0, t.y0));
  const inter = ix * iy, area = (r) => (r.x1 - r.x0) * (r.y1 - r.y0);
  Object.assign(out, {
    box: [box.x0, box.y0, box.x1, box.y1].map(Math.round),
    target: { sel: t.sel, rect: [t.x0, t.y0, t.x1, t.y1].map(Math.round), w: Math.round(t.x1 - t.x0), h: Math.round(t.y1 - t.y0) },
    hit: cx >= t.x0 - GROW && cx <= t.x1 + GROW && cy >= t.y0 - GROW && cy <= t.y1 + GROW,
    hitStrict: cx >= t.x0 && cx <= t.x1 && cy >= t.y0 && cy <= t.y1,
    dx: r1(cx - tcx), dy: r1(cy - tcy), err: r1(Math.hypot(cx - tcx, cy - tcy)),
    iou: Math.round(inter / (area(box) + area(t) - inter) * 1000) / 1000,
    wRatio: r1((box.x1 - box.x0) / (t.x1 - t.x0) * 10) / 10, hRatio: r1((box.y1 - box.y0) / (t.y1 - t.y0) * 10) / 10,
    // Signed edge errors (box edge minus target edge), in 1920x1200 px.
    edges: [box.x0 - t.x0, box.y0 - t.y0, box.x1 - t.x1, box.y1 - t.y1].map(Math.round),
    trueCentre: [r1(tcx), r1(tcy)], boxCentre: [r1(cx), r1(cy)],
  });
  return out;
}

// Draw the target (green) and the model box (orange) on the scene, capture, then clean up.
async function annotate(win, c, rects, res, file) {
  const spec = { rects, box: res.box || null, label: `${c.id} [${res.kind || 'no reply'}] ${res.hit ? 'HIT' : 'MISS'}${res.err != null ? ` err=${res.err}px iou=${res.iou}` : ''}  say: ${res.say || ''}` };
  await win.webContents.executeJavaScript(`(() => {
    const s = ${JSON.stringify(spec)};
    const root = document.createElement('div'); root.id = '__eval'; root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
    const add = (r, color, w) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;box-sizing:border-box;border:' + w + 'px solid ' + color + ';left:' + r[0] + 'px;top:' + r[1] + 'px;width:' + (r[2]-r[0]) + 'px;height:' + (r[3]-r[1]) + 'px'; root.appendChild(d); return d; };
    for (const r of s.rects) add([r.x0 - 1, r.y0 - 1, r.x1 + 1, r.y1 + 1], '#00c853', 2);
    if (s.box) { add(s.box, '#ff6d00', 3); const cx = (s.box[0]+s.box[2])/2, cy = (s.box[1]+s.box[3])/2; const dot = add([cx-4, cy-4, cx+4, cy+4], '#ff6d00', 4); dot.style.borderRadius = '50%'; }
    const lab = document.createElement('div'); lab.textContent = s.label;
    lab.style.cssText = 'position:absolute;left:8px;bottom:8px;max-width:1880px;background:rgba(0,0,0,.8);color:#fff;font:600 18px Arial;padding:6px 10px;border-radius:4px';
    root.appendChild(lab); document.body.appendChild(root); return true; })()`);
  await sleep(250);
  fs.writeFileSync(file, (await capture(win)).toPNG());
  await win.webContents.executeJavaScript('document.getElementById("__eval")?.remove(), true');
}

function summarise(results) {
  const scored = results.filter((r) => r.target);
  const sizeBand = (r) => { const m = Math.min(r.target.w, r.target.h); return m <= 32 ? 'small (<=32px)' : m <= 48 ? 'medium (33-48px)' : 'large (>48px)'; };
  const bands = {};
  for (const r of scored) (bands[sizeBand(r)] ||= []).push(r);
  // Least-squares fit of model centre vs true centre per axis (scale a, offset b): a != 1 is a scale error.
  const fit = (xs, ys) => { const n = xs.length; if (n < 3) return null; const mx = mean(xs), my = mean(ys); let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; } const a = sxy / sxx; return { a: Math.round(a * 1000) / 1000, b: r1(my - a * mx) }; };
  const costs = results.map((r) => r.costUsd).filter((v) => typeof v === 'number');
  const zoomed = results.filter((r) => r.first);
  const zoom = zoomed.length ? {
    calls: zoomed.length,
    firstHits: `${zoomed.filter((r) => r.first.hit).length}/${zoomed.length}`, zoomHits: `${zoomed.filter((r) => r.hit).length}/${zoomed.length}`,
    firstMedianErr: median(zoomed.filter((r) => r.first.err != null).map((r) => r.first.err)), zoomMedianErr: median(zoomed.filter((r) => r.err != null).map((r) => r.err)),
    none: zoomed.filter((r) => r.zoomNone).length,
    medianZoomMs: median(zoomed.map((r) => r.zoomMs)),
    zoomCostUsd: Math.round(zoomed.reduce((a, r) => a + (r.zoomCostUsd || 0), 0) * 10000) / 10000,
  } : undefined;
  return {
    zoom,
    calls: results.length,
    replies: results.filter((r) => r.kind).length,
    hitRate: `${results.filter((r) => r.hit).length}/${results.length}`,
    hitStrict: `${scored.filter((r) => r.hitStrict).length}/${scored.length} (boxed cases)`,
    kindOk: `${results.filter((r) => r.kindOk).length}/${results.length}`,
    medianErrPx: median(scored.map((r) => r.err)),
    meanDx: r1(mean(scored.map((r) => r.dx)) ?? 0), meanDy: r1(mean(scored.map((r) => r.dy)) ?? 0),
    medianDx: median(scored.map((r) => r.dx)), medianDy: median(scored.map((r) => r.dy)),
    medianIoU: median(scored.map((r) => r.iou)),
    medianWRatio: median(scored.map((r) => r.wRatio)), medianHRatio: median(scored.map((r) => r.hRatio)),
    meanEdges: [0, 1, 2, 3].map((i) => r1(mean(scored.map((r) => r.edges[i])) ?? 0)),
    fitX: fit(scored.map((r) => r.trueCentre[0]), scored.map((r) => r.boxCentre[0])),
    fitY: fit(scored.map((r) => r.trueCentre[1]), scored.map((r) => r.boxCentre[1])),
    bySize: Object.fromEntries(Object.entries(bands).map(([k, rs]) => [k, { n: rs.length, hits: rs.filter((r) => r.hit).length, medianErr: median(rs.map((r) => r.err)) }])),
    medianMs: median(results.map((r) => r.ms)),
    medianMsWithZoom: zoomed.length ? median(results.map((r) => r.ms + (r.zoomMs || 0))) : undefined,
    costUsd: costs.length ? Math.round(costs.reduce((a, b) => a + b, 0) * 10000) / 10000 : null,
  };
}

function table(results) {
  const head = '| case | kind | hit | err px | dx | dy | IoU | w× | h× | target wxh | ms | say |\n|---|---|---|---|---|---|---|---|---|---|---|---|';
  const rows = results.map((r) => `| ${r.id}${r.rep ? `#${r.rep}` : ''} | ${r.kind || '-'}${r.kindOk ? '' : ' (x)'} | ${r.hit ? 'Y' : 'N'} | ${r.err ?? '-'} | ${r.dx ?? '-'} | ${r.dy ?? '-'} | ${r.iou ?? '-'} | ${r.wRatio ?? '-'} | ${r.hRatio ?? '-'} | ${r.target ? `${r.target.w}x${r.target.h}` : '-'} | ${r.ms ?? '-'} | ${String(r.say || r.error || '').replace(/\|/g, '/')} |`);
  return [head, ...rows].join('\n');
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const promptHash = crypto.createHash('sha1').update(GUIDE_PROMPT).digest('hex').slice(0, 10);
  console.log(`[guide-eval] run ${RUN}: ${CASES.length} cases x ${REPEAT}, tier ${TIER}${DRY ? ' (dry)' : ''}, prompt ${GUIDE_VERSION}/${promptHash}, out ${path.relative(ROOT, OUT)}`);
  const wins = {}, shots = {};
  const results = [];
  let calls = 0, zoomCalls = 0;
  for (const c of CASES) {
    if (!wins[c.scene]) {
      wins[c.scene] = await openScene(c.scene);
      const full = await capture(wins[c.scene]);
      shots[c.scene] = { ...prepare(full), full };
      fs.writeFileSync(path.join(OUT, `${c.scene}.sent.jpg`), shots[c.scene].jpeg);
    }
    const win = wins[c.scene];
    const { sw, sh, data } = shots[c.scene];
    const k = W / sw;
    const rects = (await rectsOf(win, c.targets || [])).filter(Boolean);
    if ((c.targets || []).length !== rects.length) console.warn(`[guide-eval] ${c.id}: a target selector matched nothing`);
    for (let rep = 0; rep < REPEAT; rep++) {
      const tag = REPEAT > 1 ? `${c.id}-${rep + 1}` : c.id;
      if (DRY) { await annotate(win, c, rects, { kind: 'dry', hit: false }, path.join(OUT, `${tag}.png`)); results.push({ id: c.id, rects }); continue; }
      if (calls >= MAX_CALLS) { console.warn(`[guide-eval] call budget (${MAX_CALLS}) reached: stopping`); break; }
      calls += 1;
      const user = buildGuideMessage({ goal: c.goal, w: sw, h: sh, history: c.history || [], same: false, language: 'en' });
      let text = '';
      const t0 = Date.now();
      const res = await runModel({ system: GUIDE_PROMPT, user, tier: TIER, cwd: WORK, images: [{ mediaType: 'image/jpeg', data }], onText: (t) => { text += t; } }).done;
      const ms = Date.now() - t0;
      const step = res.ok ? parseGuideReply(text, { w: sw, h: sh }) : null;
      let s = score(c, step, rects, k);
      let zoomPart = {};
      if (ZOOM && step?.box && (step.kind === 'step' || step.kind === 'type') && zoomCalls < ZOOM_MAX) {
        // Like brain/guidance.js zoom(): the first box in window px, a crop round it, ask again.
        zoomCalls += 1;
        const wb = step.box.map((v) => v * k);
        const zr = zoomRect(wb, W, H);
        const crop = shots[c.scene].full.crop({ x: zr.x, y: zr.y, width: zr.w, height: zr.h });
        let ztext = '';
        const z0 = Date.now();
        const zres = await runModel({ system: ZOOM_PROMPT, user: buildZoomMessage({ say: step.say, w: zr.w, h: zr.h, at: [(wb[0] + wb[2]) / 2 - zr.x, (wb[1] + wb[3]) / 2 - zr.y] }), tier: ZOOM, cwd: WORK, images: [{ mediaType: 'image/jpeg', data: crop.toJPEG(90).toString('base64') }], onText: (t) => { ztext += t; } }).done;
        const zb = zres.ok ? parseZoomReply(ztext, { w: zr.w, h: zr.h }) : null;
        zoomPart = { first: { hit: s.hit, err: s.err, box: s.box }, zoomMs: Date.now() - z0, zoomCostUsd: zres.costUsd, zoomReply: ztext.trim().slice(0, 120), zoomNone: !zb, zoomRect: zr };
        // Scored in window px (k = 1): the crop's box moved back to where the crop sits.
        if (zb) s = score(c, { ...step, box: [zb[0] + zr.x, zb[1] + zr.y, zb[2] + zr.x, zb[3] + zr.y] }, rects, 1);
      }
      const row = { id: c.id, rep: REPEAT > 1 ? rep + 1 : undefined, scene: c.scene, goal: c.goal, expectKinds: c.kinds, ...s, say: step?.say, rawBox: step?.box, reply: text.trim().slice(0, 400), ok: res.ok, error: res.ok ? undefined : String(res.error || '').slice(0, 200), model: res.model, ms, costUsd: res.costUsd, sent: `${sw}x${sh}`, ...zoomPart };
      results.push(row);
      console.log(`[guide-eval] ${tag}: ${row.kind || 'no step'} ${row.first ? `first ${row.first.hit ? 'HIT' : 'MISS'} err=${row.first.err} -> zoom(${row.zoomMs}ms) ` : ''}${row.hit ? 'HIT' : 'MISS'} err=${row.err ?? '-'} iou=${row.iou ?? '-'} ${ms}ms | ${row.reply.replace(/\n/g, ' ').slice(0, 160)}`);
      await annotate(win, c, rects, row, path.join(OUT, `${tag}.png`));
    }
  }
  if (!DRY) {
    const sum = summarise(results);
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ run: RUN, tier: TIER, promptVersion: GUIDE_VERSION, promptHash, zoom: ZOOM ? { tier: ZOOM, version: ZOOM_VERSION } : undefined, at: new Date().toISOString(), summary: sum, results }, null, 2));
    const md = `# Guide eval ${RUN}\n\nTier ${TIER}, prompt ${GUIDE_VERSION}/${promptHash}${ZOOM ? `, zoom ${ZOOM_VERSION} on ${ZOOM}` : ''}, ${new Date().toISOString()}. Boxes mapped to ${W}x${H}; hit = box centre inside target grown by ${GROW}px.\n\n\`\`\`\n${JSON.stringify(sum, null, 2)}\n\`\`\`\n\n${table(results)}\n`;
    fs.writeFileSync(path.join(OUT, 'summary.md'), md);
    console.log(md);
  }
  for (const w of Object.values(wins)) w.destroy();
}

app.whenReady().then(main).catch((e) => { console.error('[guide-eval] failed:', e); process.exitCode = 1; }).finally(() => {
  try { if (TMP.includes('guide-eval-')) fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* ignore */ }
  app.quit();
});
app.on('window-all-closed', () => {});
