// Spike 2: a hand-written lesson that calls every kit part once, to see the kit work before any
// model-written lesson depends on it. Builds <out>/kit-check.html from a kit.js.
//   node tools/kit-check-lesson.js <kit.js> <out dir>
const fs = require('fs');
const path = require('path');

const LESSON = `
const S = {};
K.lesson({ title: 'Kit check' });
K.step('Boxes, icons, arrows and a packet', async () => {
  S.a = K.box('Browser', { x: 200, y: 200, icon: 'laptop', sub: 'your computer' });
  S.b = K.icon('server', { x: 640, y: 200, label: 'DNS resolver', color: 'orange' });
  S.c = K.icon('database', { x: 1050, y: 200, label: 'ns1.google.com', color: 'purple' });
  K.arrow(S.a, S.b, { label: 'asks', color: 'blue' });
  K.arrow(S.b, S.c, { label: 'asks', color: 'orange', curve: 0.3 });
  await K.packet(S.a, S.b, { text: 'google.com?' });
  await K.packet(S.c, S.a, { text: '142.250.190.78', color: 'green', curve: -0.3 });
  S.b.say('Found it!');
  await K.wait(800);
});
K.step('Cards: compare, swap, pointers', async () => {
  S.cards = K.cards([5, 1, 4, 2, 8], { x: 640, y: 420, label: 'the list' });
  S.cards.pointer('i', 0, 'blue');
  await S.cards.compare(0, 1);
  await S.cards.swap(0, 1);
  S.cards.pointer('i', 1, 'blue');
  S.cards.mark(4, 'green');
  await K.wait(800);
});
K.step('Bars, meter, list, grid', async () => {
  S.bars = K.bars([3, 7, 5], { x: 80, y: 620, w: 320, h: 180, labels: ['a', 'b', 'c'] });
  S.m = K.meter('Blood in LV', { x: 520, y: 560, max: 150, unit: ' mL' });
  S.l = K.list('Steps', ['Fill', 'Squeeze', 'Relax'], { x: 900, y: 480 });
  S.l.active(1);
  await S.m.set(120, 1000);
  await S.bars.set(0, 9, 800);
  S.g = K.grid([[1, 2, 3], [4, 5, 6], [7, 8, 9]], { x: 640, y: 330, label: 'grid' });
  S.g.window(0, 0, 2, 2, 'orange');
  await K.wait(600);
  S.g.window(1, 1, 2, 2, 'orange');
  await K.wait(800);
});
K.step('Heart phases and a flow', async () => {
  for (const k of Object.keys(S)) S[k].remove?.();
  S.h = K.heart({ x: 420, y: 380, size: 0.9 });
  S.h.label('LV', 'left ventricle');
  await S.h.phase('fill', 1500);
  await S.h.phase('ventricles', 1500);
  S.h.highlight('aorta', 'red');
  K.flow([[800, 200], [1000, 300], [1100, 500]], { color: 'blue', label: 'to the lungs' });
  await K.wait(1000);
});
K.step('Engine strokes, layers and custom drawing', async () => {
  S.h.remove();
  S.e = K.engine({ x: 300, y: 380, size: 0.8 });
  await S.e.stroke('intake', 1200);
  await S.e.stroke('compression', 1200);
  await S.e.stroke('power', 1200);
  S.n = K.layers([3, 5, 2], { x: 820, y: 330, w: 400, h: 260, labels: ['in', 'hidden', 'out'] });
  await S.n.fire(2, 1200);
  K.custom((ctx, t) => { ctx.fillStyle = '#f2b705'; ctx.beginPath(); ctx.arc(0, 0, 30 + 6 * Math.sin(t * 4), 0, Math.PI * 2); ctx.fill(); }, { x: 1150, y: 130 });
  await K.wait(1200);
});
K.step('A diagram laid out by itself, revealed rank by rank', async () => {
  await K.clear();
  S.d = K.diagram(['Sea', 'Evaporation', 'Clouds', 'Rain', { id: 'Rivers', label: 'Rivers', icon: 'wave' }],
    [['Sea', 'Evaporation', 'sun heats it'], ['Evaporation', 'Clouds'], ['Clouds', 'Rain'], ['Rain', 'Rivers'], ['Rivers', 'Sea', 'flows back']], { hidden: true });
  while (await S.d.next()) await K.wait(100);
  S.d.light('Clouds');
  await S.d.flow('Clouds', 'Rain', { text: 'drops' });
  await K.clear({ keep: [S.d] });
  await K.wait(400);
});
K.end();
`;

const [kitFile, outDir] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(outDir, { recursive: true });
// The layout library K.diagram uses, wrapped as main.js sends it (sandbox-sources); none: its fallback layout.
let dagre = '';
try { dagre = `(function () {\n${fs.readFileSync(path.join(__dirname, '..', 'node_modules', '@dagrejs', 'dagre', 'dist', 'dagre.min.js'), 'utf8')}\n;window.dagre = dagre;\n})();\n`; } catch { /* fallback layout */ }
fs.writeFileSync(path.join(outDir, 'kit-check.html'), `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#f7f5f0;overflow:hidden}</style></head><body><script>\n${dagre}${fs.readFileSync(kitFile, 'utf8')}\n</script><script>\nwindow.onerror = (m) => console.error('lesson error: ' + m);\n${LESSON}\n</script></body></html>`);
console.log(path.join(outDir, 'kit-check.html'));
