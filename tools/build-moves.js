// Builds renderer/assets/moves.js: a library of ready-made body animations (dances, gestures,
// emotions, daily life, acrobatics, sport, fighting) for the stickman, from the open-source
// project "Mascotte Stickman" by Minecraft_2048 (MIT licence, credit kept in
// renderer/assets/moves/LICENSE). We take only its MOTION DATA: our stickman keeps its own
// look, face and moods (product rule 4: an original character).
//
// Run:  node tools/build-moves.js <animations.json> [<StickmanAnimations.cs> <StickmanLangue.cs>]
//   from https://github.com/Minecraft-2048/mascotte-stickman (used: commit 9660f616, 2026-10-29):
//   docs/animations.json (the moves), src/StickmanAnimations.cs (the two-player moves, which are
//   not in animations.json: their keyframe text is read by a port of its Cles/Courbe functions)
//   and src/StickmanLangue.cs (English names and speech lines).
//
// Their pose = 13 numbers in degrees (StickmanAnimations.cs, class I):
//   0 x offset, 1 air (lift off the ground), 2 whole-body rotation, 3 torso lean, 4 head tilt,
//   5 front shoulder, 6 front elbow, 7 back shoulder, 8 back elbow,
//   9 front hip, 10 front knee, 11 back hip, 12 back knee.
// Shoulders and hips are measured from straight down (+ = forward), elbows and knees relative
// to the bone above: the same convention as our rig (renderer/engine/stickman.js), so the
// player only turns degrees into radians. x and air are in their pixels (torso 38 px).
//
// Output: MOVES = [{ n, f, d, t, h?, m?, v?, o?, s, c }] (name, family, seconds per cycle,
// cycles, upper body only, travels, speed, object, first frame, frame count) and DATA = base64
// of Int16 frames (13 per frame). Kept frames: ~15 per second (every 2nd of their ~30 fps);
// the player interpolates, so motion stays smooth.

const fs = require('fs');
const path = require('path');

const vm = require('vm');
const [src, animSrc, langSrc] = process.argv.slice(2);
if (!src) { console.error('usage: node tools/build-moves.js <animations.json> [<StickmanAnimations.cs> <StickmanLangue.cs>]'); process.exit(1); }
const J = JSON.parse(fs.readFileSync(src, 'utf8'));

const FAMILY = {
  'Danses': 'dance', 'Gestes': 'gesture', 'Émotions': 'emotion', 'Quotidien': 'daily',
  'Acrobaties': 'acrobatic', 'Sport': 'sport', 'Combat': 'fight', 'Déplacements': 'travel',
};
// Objects we can draw: little symbols, or one of our line icons held in the front hand.
// Animations with any other object (balls, bows, ropes, energy beams…) are left out: without
// their prop they would look like miming nothing.
// Every object is kept and drawn by renderer/engine/moveprops.js (a port of their Objet code,
// in our ink style). Names are kept as they are, except the symbols our player draws itself.
const OBJECT = { note: 'note', exclam: 'exclam', question: 'question', coeur: 'heart', zzz: 'zzz' };

const moves = [];
const frames = [];
let skipped = { family: 0, object: 0 };
const add = (a, family) => {
  let o;
  if (a.o) o = OBJECT[a.o] || a.o;
  const all = a.p;
  const keep = all.length >= 25 ? all.filter((_, i) => i % 2 === 0 || i === all.length - 1) : all;
  const m = { n: a.e || a.n, f: family, d: a.d, t: a.t || 1, s: frames.length / 13, c: keep.length };
  if (a.h) m.h = 1;
  if (a.m) { m.m = 1; m.v = a.v || 0; }
  if (o) m.o = o;
  for (const p of keep) for (let i = 0; i < 13; i++) frames.push(Math.max(-32768, Math.min(32767, Math.round(p[i] || 0))));
  moves.push(m);
};
// The base set: standing variants, landing, getting up (for idle and, later, grab & throw).
for (const a of J.repos || []) add(a, 'stand');
if (J.reception) add(J.reception, 'land');
if (J.releve) add(J.releve, 'getup');
for (const a of J.anims) {
  const family = FAMILY[a.f];
  if (!family) { skipped.family++; continue; }
  add(a, family);
}

// --- two-player moves (duos) -------------------------------------------------------------------
// Their ADeux() builds keyframe text with string constants and "+": that part is turned into
// JavaScript by a few mechanical replacements and run in an empty sandbox (vm), with a Deux()
// that records each duo. Cles/L/Courbe below are ports of the C# functions of the same names.
const duos = [];
if (animSrc) {
  const cs = fs.readFileSync(animSrc, 'utf8');
  const en = {};
  if (langSrc) {
    const lang = fs.readFileSync(langSrc, 'utf8');
    const block = lang.slice(lang.indexOf('paires'));
    const strs = [...block.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\"/g, '"'));
    for (let i = 0; i + 1 < strs.length; i += 2) if (!(strs[i] in en)) en[strs[i]] = strs[i + 1];
  }
  const tr = (t) => (t == null ? null : en[t] || t);
  const ORDRE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 0]; // I.Torse, Tete, Ep1… then Air, Rot, X
  const L = (texte) => {
    const p = new Array(13).fill(0); p[9] = 6; p[11] = -6;
    String(texte).split(/[ |]+/).filter(Boolean).forEach((v, i) => { p[ORDRE[i]] = parseFloat(v); });
    return p;
  };
  const courbe = (temps, cles, t) => {
    const n = cles.length; let i = 0;
    while (i < n - 2 && t > temps[i + 1]) i++;
    const u = Math.max(0, Math.min(1, (t - temps[i]) / (temps[i + 1] - temps[i])));
    const p0 = cles[Math.max(i - 1, 0)], p1 = cles[i], p2 = cles[i + 1], p3 = cles[Math.min(i + 2, n - 1)];
    const p = p1.map((_, k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u
      + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u));
    p[10] = Math.min(p[10], 0); p[12] = Math.min(p[12], 0);
    return p;
  };
  // Keyframe text "ms:pose;ms:pose…" → frames sampled like their web export, then every 2nd kept.
  const cles = (texte) => {
    const parts = texte.split(';');
    const temps = parts.map((m) => parseFloat(m.slice(0, m.indexOf(':'))) / 1000);
    const keys = parts.map((m) => L(m.slice(m.indexOf(':') + 1)));
    const total = temps[temps.length - 1];
    const n = Math.max(12, Math.min(90, Math.round(total * 30)));
    const all = Array.from({ length: n + 1 }, (_, i) => courbe(temps, keys, (i / n) * total));
    const keep = all.length >= 25 ? all.filter((_, i) => i % 2 === 0 || i === all.length - 1) : all;
    const s = frames.length / 13;
    for (const p of keep) for (let i = 0; i < 13; i++) frames.push(Math.max(-32768, Math.min(32767, Math.round(p[i]))));
    return { s, c: keep.length, d: total };
  };
  const consts = {};
  for (const m of cs.matchAll(/const string (\w+) = ("(?:[^"\\]|\\.)*");/g)) consts[m[1]] = JSON.parse(m[2]);
  const start = cs.indexOf('static void ADeux()');
  let i = cs.indexOf('{', start), depth = 0, end = i;
  for (; end < cs.length; end++) { if (cs[end] === '{') depth++; else if (cs[end] === '}' && --depth === 0) break; }
  const js = cs.slice(i + 1, end)
    .replace(/Duos\.Add\(new Duo \{ Nom = ("[^"]*"), Distance = ([\d.]+), DitA = ("[^"]*"), DitB = ("[^"]*") \}\);/g, 'DuoDance($1, $2, $3, $4);')
    .replace(/\bconst string /g, 'const ')
    .replace(/^(\s*)string /gm, '$1let ')
    .replace(/\bDuo (\w+) = /g, 'const $1 = ');
  const ctx = {
    S: consts.S, Cr: consts.Cr, G: consts.G, Boule: consts.Boule, Dos: consts.Dos, Ventre: consts.Ventre, Planche: consts.Planche,
    Deux(nom, distance, ditA, ditB, finA, finB, a, b, bruits) {
      const A = cles(a), B = cles(b);
      const d = { n: tr(nom), d: Math.max(A.d, B.d), dist: distance, a: { s: A.s, c: A.c, d: A.d }, b: { s: B.s, c: B.c, d: B.d },
        say: [tr(ditA), tr(ditB)], end: [tr(finA), tr(finB)],
        sounds: bruits ? bruits.split(' ').map((x) => { const [k, at] = x.split('@'); return [k, parseFloat(at)]; }) : [] };
      duos.push(d);
      return { set Hasard(v) { d.random = !!v; } };
    },
    DuoDance(nom, distance, ditA, ditB) { duos.push({ n: tr(nom), dance: true, dist: distance, say: [tr(ditA), tr(ditB)], end: [null, null], sounds: [] }); },
  };
  vm.runInNewContext(js, ctx, { timeout: 2000 });
}

const buf = Buffer.from(new Int16Array(frames).buffer);
const out = path.join(__dirname, '..', 'renderer', 'assets', 'moves.js');
fs.writeFileSync(out,
  '// Generated by tools/build-moves.js from Mascotte Stickman (MIT, see assets/moves/LICENSE). Do not edit.\n' +
  `export const MOVES = ${JSON.stringify(moves)};\n` +
  `export const DUOS = ${JSON.stringify(duos)};\n` +
  `export const DATA = '${buf.toString('base64')}';\n`);

const lic = path.join(__dirname, '..', 'renderer', 'assets', 'moves');
fs.mkdirSync(lic, { recursive: true });
fs.writeFileSync(path.join(lic, 'LICENSE'), `The body animations in moves.js come from Mascotte Stickman
https://github.com/Minecraft-2048/mascotte-stickman (commit 9660f616, docs/animations.json),
converted by tools/build-moves.js. Only the motion data is used.

MIT License

Copyright (c) 2026 Minecraft_2048

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`);
const byFam = {};
for (const m of moves) byFam[m.f] = (byFam[m.f] || 0) + 1;
console.log(`${duos.length} duos:`, duos.map((d) => d.n).join(', '));
console.log(`${moves.length} moves, ${frames.length / 13} frames, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`, byFam, 'skipped', skipped);
