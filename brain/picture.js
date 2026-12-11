// Pictures Claude draws itself (page mode). The lesson script asks for one with
//   picture id=p1 about="what to draw" parts="sun,leaf,roots" [title="..."]
// and a second, parallel Claude call (the "illustrator") draws it as an SVG whose top-level
// <g id="..."> groups are those parts, in that order. The SVG streams: each part is sent to
// the page the moment its group is complete, so the first parts can be drawn while the rest
// is still being written. The page reveals a part only when the script says `show`.

const { runModel } = require('./ai');

const PICTURE_SYSTEM = `You are an illustrator for a teaching app. You draw ONE clear, warm, hand-drawn textbook illustration as SVG.
OUTPUT: only the SVG, starting with <svg and ending with </svg>. No prose, no code fences, no comments.
SIZE: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">. No background rect (the app puts the picture on paper). Keep every label fully inside x 20 to 780 (a long label goes on the side with room, or on two lines).
ORDER (it is drawn while you write it, part by part):
1. <defs> first, if you need gradients (soft linear/radial gradients make it look painted).
2. Then exactly one top-level <g id="PART"> per part, using the part names you are given, in that order. Put everything of a part inside its group: its shapes, its own arrows (draw arrows yourself as paths with a small triangle head) and its own label.
3. Nothing outside the parts except <defs>.
STYLE: like a friendly science book. Soft colours with 2-3 shades per object, slightly irregular dark brown outlines (#4a3a2a, stroke-width 2 to 3, round caps and joins), real recognisable shapes (a leaf looks like a leaf, a heart like a heart), not boxes and icons. Arrows show what moves and where (colour them by what moves: blue water, yellow light, red/grey gases...). Labels: font-family="Patrick Hand, Comic Sans MS, cursive", font-size 20 to 26, dark (#2b2b2b), short (1 to 4 words), placed next to what they name, with a thin curved leader line if needed. Leave a 20 px margin. Keep the whole SVG compact: no more detail than helps understanding, under 9000 characters.`;

const COMPACT_PICTURE_VERSION = 'compact-svg-v2';
const COMPACT_PICTURE_SYSTEM = `Draw a clear teaching diagram that is revealed part by part. Output only SVG, starting immediately with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">.
Write exactly one top-level <g id="PART"> for each requested part, in order, then close the SVG. Put all shapes and labels inside those groups. Make each group readable when revealed in that order.
Use flat colours, dark outlines, short readable labels kept fully inside x 20 to 780, and simple arrows. Draw the recognizable outline of real objects when relevant. Use a few shapes per part and keep the whole drawing under 3000 characters. Avoid backgrounds, gradients, filters and repeated decoration. Start with the shapes needed for the first part.`;

// "picture id=p1 about="..." parts="a,b,c"" → { id, about, parts, title } (or null)
function parsePictureLine(line) {
  const m = String(line).trim().match(/^\+?\s*(picture|illustration|diagram_picture)\b(.*)$/i);
  if (!m) return null;
  const kv = {};
  const re = /(\w+)=("([^"]*)"|'([^']*)'|(\S+))/g;
  let x;
  while ((x = re.exec(m[2]))) kv[x[1].toLowerCase()] = x[3] ?? x[4] ?? x[5];
  const id = String(kv.id || '').replace(/[^\w-]/g, '').slice(0, 24);
  const about = String(kv.about || kv.text || kv.of || '').slice(0, 600);
  if (!id || about.length < 3) return null;
  let parts = String(kv.parts || '').split(/[,;|]/).map(partName).filter(Boolean);
  parts = [...new Set(parts)].slice(0, 10);
  return { id, about, parts, title: String(kv.title || kv.label || '').slice(0, 80) };
}
// A part's id as every picture, photo and 3D model names it (photo.js and model3d.js use this one).
const partName = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

// Splits the streaming SVG into its <svg ...> head, <defs> and top-level parts.
class SvgSplitter {
  constructor(onHead, onPiece) {
    this.buf = '';
    this.pos = 0;
    this.head = null;
    this.depth = 0;
    this.start = -1;
    this.onHead = onHead;
    this.onPiece = onPiece;
  }
  push(text) {
    this.buf += text;
    if (!this.head) {
      const i = this.buf.indexOf('<svg');
      if (i < 0) return;
      const j = this.buf.indexOf('>', i);
      if (j < 0) return;
      this.head = this.buf.slice(i, j + 1);
      this.pos = j + 1;
      this.onHead(this.head);
    }
    const tag = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
    tag.lastIndex = this.pos;
    let m;
    while ((m = tag.exec(this.buf))) {
      if (m[0].startsWith('<!--')) { this.pos = tag.lastIndex; continue; }
      const [, close, name, , self] = m;
      if (!close && name.toLowerCase() === 'svg') { this.pos = tag.lastIndex; continue; }
      if (close && name.toLowerCase() === 'svg' && this.depth === 0) { this.pos = this.buf.length; return; }
      if (!close) {
        if (this.depth === 0) this.start = m.index;
        if (!self) this.depth++;
        else if (this.depth === 0) this.emit(m.index, tag.lastIndex);
      } else {
        this.depth = Math.max(0, this.depth - 1);
        if (this.depth === 0 && this.start >= 0) this.emit(this.start, tag.lastIndex);
      }
      this.pos = tag.lastIndex;
    }
  }
  emit(a, b) {
    const svg = this.buf.slice(a, b);
    this.start = -1;
    const id = svg.match(/^<g\b[^>]*\bid\s*=\s*["']([^"']+)["']/i)?.[1];
    this.onPiece(id ? partName(id) : null, svg);
  }
}

// Draws one picture. emit({ type:'pic', pic, head } | { type:'pic', pic, part, svg } |
// { type:'pic', pic, base: svg } | { type:'pic', pic, done, ok }). Returns { pieces, usage... }.
function drawPicture(spec, { tier = 'smart', cwd, emit, isCancelled, compact = false }) {
  const t0 = Date.now();
  const parts = spec.parts.length ? spec.parts : ['picture'];
  const user = `Draw: ${spec.about}
${spec.title ? `Title (do not draw it, the app shows it): ${spec.title}\n` : ''}PARTS, in this order (one <g id="..."> each): ${parts.join(', ')}
The learner will see each part appear one at a time while it is explained, so each part must make sense on top of the parts before it.`;
  const pieces = [];
  let head = null, firstPartMs = null;
  const send = (ev) => { if (!isCancelled?.()) emit({ type: 'pic', pic: spec.id, ...ev }); };
  const split = new SvgSplitter(
    (h) => { head = h; send({ head: h, parts, title: spec.title }); },
    (part, svg) => {
      const isPart = part && parts.includes(part);
      if (isPart && firstPartMs === null) firstPartMs = Date.now() - t0;
      const piece = isPart ? { part, svg } : { base: svg };
      pieces.push(piece);
      send(piece);
    },
  );
  // cacheTtl 5m: no drawing call read the cache in the usage log, so the 1-hour write (2x) never paid off (claude.js).
  const run = runModel({ system: compact ? COMPACT_PICTURE_SYSTEM : PICTURE_SYSTEM, user, tier, cwd, cacheTtl: '5m', onText: (t) => split.push(t) });
  const done = run.done.then((res) => {
    send({ done: true, ok: !!(res.ok && head) });
    return {
      ok: res.ok, error: res.ok ? undefined : res.error, head, pieces, ms: Date.now() - t0, firstPartMs, model: res.model, costUsd: res.costUsd,
      usage: res.usage && { input: res.usage.input_tokens, cacheWrite: res.usage.cache_creation_input_tokens, cacheRead: res.usage.cache_read_input_tokens, output: res.usage.output_tokens },
    };
  });
  return { cancel: () => run.cancel(), done };
}

module.exports = { drawPicture, parsePictureLine, partName, COMPACT_PICTURE_VERSION };
