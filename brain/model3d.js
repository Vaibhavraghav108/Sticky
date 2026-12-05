// 3D models the AI builds itself (D-019; owner 2026-12-05: "let claude or other ai make the 3d
// model … it will eat some token but it's okay"). A lesson asks with
//   model3d id=jet make="a jet airliner, cut away to show the engines and cabin" parts="fuselage,wing,engine,fan,cabin" [label="..."]
// and a second, parallel call (the "modeller") writes three.js code: one section per part, in
// that order. Each section is sent to the page the moment it is complete, so the first parts can
// be built while the rest is still being written (like brain/picture.js). The page runs the code
// only inside its sandbox (renderer/sandbox3d.html), never in the app, and reveals a part when
// the lesson says `show jet fan`.
//
// Cost: one Sonnet call per model (Opus on the High model slider); the lesson itself stays on
// the slider's model. The script and its model are cached together, so a replay is free.

const { runModel } = require('./ai');
const { partName } = require('./picture');

const MODEL3D_VERSION = 'm3d-v4'; // v4: sweep, shell, roundBox, bladeRing
const MAX_PARTS = 12;
const MAX_CODE = 60000; // characters in all; a runaway answer stops here

const MODEL3D_SYSTEM = `You are a 3D modeller for a teaching app. You build ONE model of a real thing in three.js (r187) code, part by part. A learner turns it round, zooms in, cuts it open and watches it work while a teacher explains each part.
OUTPUT: only sections, nothing else (no prose, no markdown, no code fences):
@common
(optional) shared sizes, materials and small helper functions, plain JavaScript; it runs before every part
@part <name> | <label, 2 to 4 words> | <flags>
a JavaScript function body that RETURNS one THREE.Object3D (a Mesh or a Group) for that part
@path <name>
(optional) a function body that RETURNS an array of [x,y,z] points, 5 to 16, in order: the route something takes through the model (air through an engine, blood through a heart, fuel to the burner)
Order: @common first, then one @part per requested part IN THE GIVEN ORDER, using the given names (the first part is shown first and streams first), then any @path. You may add up to 3 extra parts at the end that complete the look (a stand, a tail fin); they appear with the others.
SPACE: y is up, the learner looks from +z. A vehicle, engine or anything long points along +x (nose at +x). The whole model is about 4 units long and centred near 0,0,0. Every part is built IN PLACE in this shared space, where it really is in the whole thing, at true proportions, so all parts together make the real thing. Inside parts really sit inside the outer ones (that is what the learner opens it to see).
FLAGS (comma-separated, may be empty): skin = an outer cover the cutaway removes to show the inside (fuselage, cowling, casing, body wall, shell); skins are made double-sided for you. spin=x|y|z = the part turns round that axis through its own middle (fan, propeller, wheel, rotor, turbine, gear).
SHAPES: make real, recognisable shapes, never just boxes and balls. Helpers (c = colour: 0xRRGGBB or a CSS colour name; o = options):
 H.lathe([[r,y],...], c, {axis:'x'|'y'|'z', segments, at}) a profile of radius r at height y, spun round y (or the axis): fuselage, nose cone, nacelle, nozzle, bottle, bone, tree trunk
 H.extrude([[x,y],...], depth, c, {holes:[[[x,y],...]], bevel, at, rot}) a flat outline with thickness along z: wing, fin, blade, gear, leaf, a heart's outline
 H.tube([[x,y,z],...], radius, c, {closed}) a tube along a smooth curve: pipe, vessel, wire, intestine
 H.blob([rx,ry,rz], c, {bumps:0.05..0.2, seed}) an organic lump: organ, rock, cell, cloud
 H.shell([[r,y],...], thickness, c, {axis}) like lathe but a hollow wall with real thickness: casing, cowling, cup, chamber (use it for skins: cut open it shows a solid rim)
 H.sweep([[x,y],...], [[x,y,z],...], c, {closed}) a flat cross-section carried along a smooth curve: hose, rim, rail, curved rib
 H.roundBox(w,h,d,radius,c,o) a box with rounded edges: case, battery, phone, building block
 H.bladeRing(n, r0, r1, c, {axis:'x', width, twist, at}) n blades round an axis from radius r0 to r1: fan, turbine stage, propeller, rotor
 H.box(w,h,d,c,o)  H.cyl(rTop,rBottom,h,c,{axis,open})  H.ball(r,c,o)  H.torus(r,tube,c,{axis})
 o for all: {at:[x,y,z], rot:[rx,ry,rz], scale, roughness, metalness, opacity, double}
 H.at(obj,x,y,z,rx,ry,rz) place  H.group(...objs)  H.mirror(obj,'z') obj and its mirror image (two wings, two legs)  H.around(obj,n,'x') n copies round an axis (blades, spokes)  H.row(obj,n,[dx,dy,dz]) n copies in a line (seats, windows, ribs)
 H.mat(c,{roughness,metalness,opacity,double}) for your own meshes from core THREE geometries (LatheGeometry, ExtrudeGeometry with THREE.Shape, TubeGeometry with CatmullRomCurve3, SphereGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, CapsuleGeometry, BoxGeometry; you may move geometry.attributes.position vertices for organic forms). THREE.InstancedMesh for many copies.
LOOK: like a clear textbook cutaway: each part its own soft, clearly different colour; metal parts metalness 0.4 to 0.7; glass or water opacity 0.3 to 0.5. Enough detail to recognise it at a glance (a jet engine has fan blades and stages; a heart has chambers, valves and its big vessels).
NOT AVAILABLE: textures, images, text, lights, cameras, scenes, renderers, DOM, network, timers, loaders, addons. Each part must run in well under a second and stay under 40000 vertices: many small balls or long tubes get low detail ({segments: 10} on a ball, {segments: 60, radial: 8} on a tube). Plain valid JavaScript only: colours are 0xRRGGBB with no spaces or "#rrggbb" strings.
Keep the code compact: no comments, about 3 to 25 lines a part. Keep @common SHORT (shared sizes and at most 3 small helpers, under 12 lines): the learner waits for the first part until it is written.
EXAMPLE (a desk fan; parts base, housing, coil, blades):
@common
const metal = H.mat(0xadb5bd, { metalness: 0.6, roughness: 0.3 });
const hub = [0, 0.3, 0];
@part base | heavy base |
return H.group(H.cyl(0.9, 1.0, 0.15, 0x495057, { at: [0, -1.4, 0] }), H.cyl(0.08, 0.08, 1.6, metal, { at: [0, -0.6, -0.35] }));
@part housing | motor case | skin
return H.lathe([[0, -0.5], [0.35, -0.45], [0.42, 0], [0.35, 0.45], [0, 0.55]], 0xdee2e6, { axis: 'z', at: [0, hub[1], -0.35] });
@part coil | copper coil |
return H.group(H.cyl(0.26, 0.26, 0.6, 0xd9480f, { axis: 'z', at: [0, hub[1], -0.35], metalness: 0.5 }), H.cyl(0.05, 0.05, 1.0, metal, { axis: 'z', at: [0, hub[1], -0.1] }));
@part blades | spinning blades | spin=z
const blade = H.extrude([[0, 0], [0.25, 0.15], [0.9, 0.2], [1.0, 0], [0.9, -0.2], [0.25, -0.15]], 0.03, 0x4dabf7, { rot: [0.35, 0, 0] });
return H.at(H.group(H.around(blade, 4, 'z'), H.cyl(0.14, 0.14, 0.18, 0x343a40, { axis: 'z' })), 0, hub[1], 0.3);
@path air
return [[0, 0.3, -1.0], [0, 0.3, 0.3], [0, 0.32, 1.2], [0, 0.35, 2.2]];`;

// 'model3d id=jet make="a jet airliner" parts="fuselage,wing,engine"' → { id, make, parts, labels, title } or null.
// Only a line that says what to make (make=, of= or about=) is built by the AI; other model3d
// lines (cut=on, view=side, the kit's layout=) are not.
function parseModelLine(line) {
  const m = String(line).trim().match(/^\+?\s*model3d\b(.*)$/i);
  if (!m) return null;
  const kv = {};
  const re = /(\w+)=("([^"]*)"|'([^']*)'|(\S+))/g;
  let x;
  while ((x = re.exec(m[1]))) kv[x[1].toLowerCase()] = x[3] ?? x[4] ?? x[5];
  const make = String(kv.make ?? kv.of ?? kv.about ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (make.length < 3) return null;
  const bare = m[1].replace(re, ' ').trim().split(/\s+/)[0];
  const id = String(kv.id || bare || '').replace(/[^\w-]/g, '').slice(0, 24);
  if (!id) return null;
  const parts = [], labels = {};
  for (const r of String(kv.parts || '').split(/[,;|]/).map((s) => s.trim()).filter(Boolean)) {
    const p = partName(r);
    if (p && !parts.includes(p)) { parts.push(p); labels[p] = r.replace(/_/g, ' ').slice(0, 28); }
  }
  return { id, make, parts: parts.slice(0, MAX_PARTS), labels, title: String(kv.label || kv.title || '').slice(0, 80) };
}

// Splits the streaming answer into its sections: '@common', '@part name | label | flags',
// '@path name'. A section is complete when the next one starts (or the answer ends).
class SectionSplitter {
  constructor(onSection) { this.buf = ''; this.cur = null; this.onSection = onSection; this.size = 0; this.over = false; }
  push(text) {
    if (this.over) return;
    this.size += text.length;
    if (this.size > MAX_CODE) { this.over = true; return; }
    this.buf += text;
    let nl;
    while ((nl = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, nl);
      this.buf = this.buf.slice(nl + 1);
      this.line(line);
    }
  }
  line(raw) {
    const line = raw.replace(/\r$/, '');
    if (/^\s*```/.test(line)) return;
    const h = line.match(/^\s*@(common|part|path)\b\s*(.*)$/i);
    if (h) { this.close(); this.cur = { kind: h[1].toLowerCase(), head: h[2].trim(), code: [] }; return; }
    if (this.cur) this.cur.code.push(line);
  }
  finish() { if (!this.over && this.buf) this.line(this.buf); this.buf = ''; this.close(); }
  close() {
    const c = this.cur;
    this.cur = null;
    if (!c) return;
    const code = c.code.join('\n').trim();
    if (c.kind === 'common') { this.onSection({ common: code }); return; }
    const [name, label = '', flags = ''] = c.head.split('|').map((s) => s.trim());
    const id = partName(name);
    if (!id || !code) return;
    if (c.kind === 'path') { this.onSection({ path: id, code }); return; }
    const f = flags.toLowerCase();
    const spin = f.match(/spin\s*=\s*([xyz])/)?.[1] || null;
    this.onSection({ part: id, label: label.slice(0, 40), skin: /\bskin\b/.test(f), spin, code });
  }
}

// Builds one model. emit({ type:'pic', pic, m3d:true, head:'m3d', parts, title } |
// { …, common } | { …, part, label, skin, spin, code } | { …, path, code } | { pic, done, ok }).
// Returns { cancel, done: Promise<{ ok, head, parts, pieces, … }> } like drawPicture.
// base: pieces of a stored model of the same thing (brain/modellib.js) that has most of the
// requested parts: they are sent at once, and the modeller writes only the missing parts, to
// fit them (its output scales with what is new, not the whole model).
function buildModel(spec, { tier = 'smart', cwd, emit, isCancelled, modelImpl = runModel, base = null } = {}) {
  const t0 = Date.now();
  const send = (ev) => { if (!isCancelled?.()) emit({ type: 'pic', pic: spec.id, m3d: true, ...ev }); };
  const pieces = [];
  let firstPartMs = null, nParts = 0;
  send({ head: 'm3d', parts: spec.parts, title: spec.title });
  const have = new Set();
  for (const p of base || []) { pieces.push(p); send(p); if (p.part) have.add(p.part); }
  const missing = spec.parts.filter((p) => !have.has(p));
  const split = new SectionSplitter((sec) => {
    if (base && (typeof sec.common === 'string' || have.has(sec.part) || (sec.path && pieces.some((p) => p.path === sec.path)))) return; // already there
    if (sec.part) {
      if (nParts >= MAX_PARTS + 3) return;
      nParts++;
      if (firstPartMs === null) firstPartMs = Date.now() - t0;
      if (!sec.label) sec.label = spec.labels[sec.part] || sec.part.replace(/_/g, ' ');
    }
    pieces.push(sec);
    send(sec);
  });
  const want = spec.parts.length ? spec.parts.map((p) => `${p} (${spec.labels[p] || p})`).join(', ') : 'choose 4 to 8 parts that show how it is built and how it works';
  const built = base && base.map((p) => (typeof p.common === 'string' ? `@common\n${p.common}` : p.part ? `@part ${p.part} | ${p.label || p.part} | ${[p.skin ? 'skin' : '', p.spin ? `spin=${p.spin}` : ''].filter(Boolean).join(',')}\n${p.code}` : `@path ${p.path}\n${p.code}`)).join('\n');
  const user = base ? `Build: ${spec.make}
This model is ALREADY BUILT, in this code (it stays; do not write any of it again):
${built.slice(0, 24000)}
Write ONLY the missing parts, as @part sections in this order (exact names): ${missing.map((p) => `${p} (${spec.labels[p] || p})`).join(', ')}
They must fit the parts above exactly (same space, same scale). @common above already runs before each part: use its names, and write no @common.` : `Build: ${spec.make}
${spec.title ? `Title: ${spec.title}\n` : ''}PARTS, in this order (exact names): ${want}
The learner will see each part appear while it is explained, then turn the model round, cut its skin open and look inside.`;
  const run = modelImpl({ system: MODEL3D_SYSTEM, user, tier, cwd, onText: (t) => split.push(t) });
  const done = run.done.then((res) => {
    split.finish();
    const ok = !!((res.ok && nParts) || (base && have.size));
    emit({ type: 'pic', pic: spec.id, m3d: true, done: true, ok });
    return {
      ok, error: res.ok ? (nParts ? undefined : 'no parts in the answer') : res.error, head: 'm3d', m3d: true, parts: spec.parts, pieces, ...(base ? { adapted: { kept: have.size, added: nParts } } : {}),
      ms: Date.now() - t0, firstPartMs, model: res.model, costUsd: res.costUsd,
      usage: res.usage && { input: res.usage.input_tokens, cacheWrite: res.usage.cache_creation_input_tokens, cacheRead: res.usage.cache_read_input_tokens, output: res.usage.output_tokens },
    };
  });
  return { cancel: () => run.cancel(), done, pieces };
}

// One part's code did not build in the sandbox (a syntax slip such as "0x adb5bd", a helper
// misused): ONE small follow-up call asks the modeller for that part again, with the error
// (I-88). The system prompt is the same, so the provider's prompt cache makes it cheap. The
// code is never run here: the fixed section goes to the page's sandbox like any other part.
// piece = { part, label, skin, spin, code }. Returns { cancel, done: Promise<{ ok, piece, ... }> }.
function repairPart(spec, { common = '', piece, error = '' }, { tier = 'smart', cwd, emit, isCancelled, modelImpl = runModel } = {}) {
  const t0 = Date.now();
  const flags = [piece.skin ? 'skin' : '', piece.spin ? `spin=${piece.spin}` : ''].filter(Boolean).join(',');
  let fixed = null;
  const split = new SectionSplitter((sec) => { if (sec.part && !fixed) fixed = { ...sec, part: piece.part, label: piece.label || sec.label }; });
  const user = `Build: ${spec.make}
Your code for the part "${piece.part}" did not build: ${String(error).slice(0, 200)}
@common (already written; it runs before the part):
${String(common).slice(0, 4000)}
The part's code was:
${String(piece.code).slice(0, 6000)}
Write ONLY that part again, valid JavaScript under 40000 vertices, as one section starting with this header line:
@part ${piece.part} | ${piece.label || piece.part} | ${flags}`;
  let raw = '';
  const run = modelImpl({ system: MODEL3D_SYSTEM, user, tier, cwd, onText: (t) => { raw += t; split.push(t); } });
  const done = run.done.then((res) => {
    split.finish();
    // Only the code, without the header: take it as the part's body.
    const body = raw.replace(/^\s*```\w*\s*$/gm, '').trim();
    if (!fixed && body && !/^\s*@/m.test(body)) fixed = { part: piece.part, label: piece.label, skin: !!piece.skin, spin: piece.spin || null, code: body };
    const ok = !!(res.ok && fixed);
    if (ok && !isCancelled?.()) emit({ type: 'pic', pic: spec.id, m3d: true, ...fixed, repair: true });
    return {
      ok, error: res.ok ? (fixed ? undefined : 'no part in the answer') : res.error, piece: fixed, ms: Date.now() - t0, model: res.model, costUsd: res.costUsd,
      usage: res.usage && { input: res.usage.input_tokens, cacheWrite: res.usage.cache_creation_input_tokens, cacheRead: res.usage.cache_read_input_tokens, output: res.usage.output_tokens },
    };
  });
  return { cancel: () => run.cancel(), done };
}

// The modeller's model: Sonnet, or Opus on the High slider (Haiku's 3D code was not tried: the
// owner chose quality over tokens for models).
const modelTier = (lessonTier) => (lessonTier === 'best' ? 'best' : 'smart');

module.exports = { parseModelLine, buildModel, repairPart, SectionSplitter, MODEL3D_SYSTEM, MODEL3D_VERSION, modelTier };
