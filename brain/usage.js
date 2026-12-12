// Settings → General → Usage: lessons and money from the rows of <userData>/usage.jsonl
// (brain/index.js logUsage). main.js reads the file; this only counts, so it can be tested.
//
// A lesson's pictures, photos and 3D models (and a 3D part's repair) are logged as their own rows,
// each as soon as its call ends, and always before the lesson's own row (the lesson waits for
// them). They are parts of that lesson, not lessons (I-61): they are not counted as lessons, and
// their cost is added to the lesson that follows them when the cost of a lesson is averaged.
// Learned moves (`move`), Quiz me (`quiz`) and a recap (`recap`) are calls of their own: their
// money counts, but they are neither a lesson nor part of one.

const PART_KINDS = new Set(['picture', 'photo', 'model3d', 'model3d-fix']);
const OWN_KINDS = new Set(['move', 'quiz', 'recap']);

function summarizeUsage(rows, { tierCost, day = new Date().toDateString() } = {}) {
  // models: AI-built 3D models (D-019), counted apart because they cost most of a lesson that has one.
  const blank = () => ({ lessons: 0, cost: 0, models: { n: 0, cost: 0, output: 0 } });
  const out = { today: blank(), total: blank(), perLesson: { ...tierCost }, measured: {} };
  const byTier = {};
  let parts = 0; // cost of parts waiting for their lesson's row
  for (const r of rows) {
    const cost = Number(r.costUsd) || 0;
    const today = new Date(r.at).toDateString() === day;
    const buckets = today ? [out.total, out.today] : [out.total];
    for (const b of buckets) b.cost += cost;
    if (OWN_KINDS.has(r.kind)) continue;
    if (PART_KINDS.has(r.kind)) {
      parts += cost;
      // A repair is more of the same model: its cost and tokens count, not another model.
      if (r.kind.startsWith('model3d')) for (const b of buckets) { if (r.kind === 'model3d') b.models.n++; b.models.cost += cost; b.models.output += Number(r.usage?.output) || 0; }
      continue;
    }
    // Failed runs aren't lessons.
    if (r.ok || r.cached) for (const b of buckets) b.lessons++;
    if (!r.cached && r.ok && r.tier && cost + parts > 0) (byTier[r.tier] ||= []).push(cost + parts);
    parts = 0;
  }
  for (const [tier, costs] of Object.entries(byTier)) {
    if (costs.length < 3 || !(tier in out.perLesson)) continue;
    const last = costs.slice(-20);
    out.perLesson[tier] = last.reduce((a, b) => a + b, 0) / last.length;
    out.measured[tier] = true;
  }
  return out;
}

module.exports = { summarizeUsage, PART_KINDS };
