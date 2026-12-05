// Settings usage: a lesson's pictures, photos and 3D models are not extra lessons (I-61).
// Run: node --test brain/usage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { summarizeUsage } = createRequire(import.meta.url)('./usage.js');

const TIER_COST = { fast: 0.001, smart: 0.02, best: 0.04 };
const day = new Date('2026-12-05T10:00:00Z').toDateString();
const at = '2026-12-05T10:00:00Z';

test('parts of a lesson are not lessons, and their cost joins that lesson', () => {
  const lesson = (cost, extra = {}) => ({ at, kind: 'question', tier: 'smart', ok: true, costUsd: cost, ...extra });
  const rows = [];
  for (let i = 0; i < 3; i++) {
    rows.push({ at, kind: 'picture', tier: 'smart', ok: true, costUsd: 0.03 });
    rows.push({ at, kind: 'model3d', tier: 'smart', ok: true, costUsd: 0.03, usage: { output: 1000 } });
    rows.push({ at, kind: 'model3d-fix', tier: 'smart', ok: true, costUsd: 0.01, usage: { output: 100 } });
    rows.push({ at, kind: 'photo', tier: 'smart', ok: true, costUsd: 0.005 });
    rows.push(lesson(0.02));
  }
  rows.push({ at, kind: 'move', tier: 'fast', ok: true, costUsd: 0.0002 });
  rows.push(lesson(0, { cached: true, ok: undefined }));
  const u = summarizeUsage(rows, { tierCost: TIER_COST, day });
  assert.equal(u.today.lessons, 4); // 3 paid + 1 replay; no picture, photo, model, repair or move
  assert.equal(u.total.lessons, 4);
  assert.equal(u.total.models.n, 3); // a repair is not another model
  assert.ok(Math.abs(u.total.models.cost - 0.12) < 1e-9);
  assert.equal(u.total.models.output, 3300);
  assert.ok(Math.abs(u.perLesson.smart - 0.095) < 1e-9); // 0.02 + 0.03 + 0.03 + 0.01 + 0.005
  assert.equal(u.measured.smart, true);
  assert.equal(u.perLesson.fast, 0.001); // the move did not become a measured fast lesson
  assert.ok(Math.abs(u.total.cost - (3 * 0.095 + 0.0002)) < 1e-9);
});

test('failed lessons are not counted, and a failed lesson drops its parts from the average', () => {
  const rows = [
    { at, kind: 'picture', tier: 'fast', ok: true, costUsd: 0.04 },
    { at, kind: 'question', tier: 'fast', ok: false, costUsd: 0.001 },
    ...[1, 2, 3].map(() => ({ at, kind: 'question', tier: 'fast', ok: true, costUsd: 0.002 })),
  ];
  const u = summarizeUsage(rows, { tierCost: TIER_COST, day });
  assert.equal(u.total.lessons, 3);
  assert.ok(Math.abs(u.perLesson.fast - 0.002) < 1e-9);
});

test('another day counts in the total only', () => {
  const u = summarizeUsage([{ at: '2026-11-01T10:00:00Z', kind: 'question', tier: 'fast', ok: true, costUsd: 0.001 }], { tierCost: TIER_COST, day });
  assert.equal(u.today.lessons, 0);
  assert.equal(u.total.lessons, 1);
});
