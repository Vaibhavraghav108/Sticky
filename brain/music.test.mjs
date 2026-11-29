// The beat detector (brain/music.js): music with a steady beat → playing at that tempo;
// talking (irregular loudness) and silence → not playing. Run: node brain/music.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { beatDetector } = createRequire(import.meta.url)('./music.js');

const run = (seconds, loud) => { const f = beatDetector(); let st; for (let t = 0; t < seconds * 1000; t += 50) st = f(loud(t), t); return st; };
// 120 bpm: a loud kick every 500 ms over quieter music.
const music = run(10, (t) => (t % 500 < 50 ? 0.5 : 0.08));
assert.equal(music.playing, true, 'steady beat = music');
assert.ok(Math.abs(music.beat - 0.5) < 0.06, `tempo 0.5 s, got ${music.beat}`);
// 90 bpm
assert.ok(Math.abs(run(10, (t) => (t % 667 < 50 ? 0.5 : 0.08)).beat - 0.667) < 0.07);
// Talking: loud bursts at random gaps.
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const bursts = []; for (let t = 0; t < 10000; t += 150 + rnd() * 900) bursts.push(t);
assert.equal(run(10, (t) => (bursts.some((b) => t >= b && t < b + 100) ? 0.4 : 0.03)).playing, false, 'talking is not music');
assert.equal(run(10, () => 0).playing, false, 'silence');
// Music that stops: not playing a few seconds later.
assert.equal(run(16, (t) => (t < 9000 ? (t % 500 < 50 ? 0.5 : 0.08) : 0)).playing, false, 'stopped');
console.log('music: 5 tests passed');
