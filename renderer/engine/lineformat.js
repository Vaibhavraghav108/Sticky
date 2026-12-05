// Parser for the compact script format Claude writes:
//
//   say who=me text="Hello there"
//   +arrow from=laptop to=srv label="connect"     (+ = run with the previous line)
//   token id=ip text=142.250.1.1 holder=dns
//
// Values: "quoted strings", x,y points, numbers, otherwise plain strings.
// JSON lines ({"do":...}) are accepted too. Anything unparseable returns null.

// If Claude writes bare words (`walk hunter to=home`, `fall bird`), fill these
// keys in order. Bare numbers go to `ms` when the action takes a duration.
const POSITIONAL = {
  spawn: ['id'], despawn: ['id'], remove: ['id'], icon: ['id', 'kind'], box: ['id'], token: ['id', 'text'],
  write: ['id', 'text'], text: ['id', 'text'], set: ['id', 'text'], move: ['id', 'to'], fly: ['id', 'path'],
  anim: ['who', 'what'], dance: ['who'], celebrate: ['who'], flip: ['who'], backflip: ['who'], cartwheel: ['who'], bow: ['who'], clap: ['who'],
  walk: ['who', 'to'], run: ['who', 'to'], jump: ['who', 'to'], pose: ['who', 'pose'], point: ['who', 'at'],
  face: ['who', 'at'], say: ['who', 'text'], think: ['who', 'text'], pickup: ['who', 'item'], hold: ['who', 'item'],
  drop: ['who', 'into'], throw: ['who', 'to'], shoot: ['who', 'at'], fall: ['who'], rise: ['who'], shock: ['who'],
  highlight: ['target'], circle: ['target'], cross: ['target'], measure: ['from', 'to'], arrow: ['from', 'to'],
  wait: ['ms'], shake: ['ms'], draw: ['id'], title: ['text'], send: ['item', 'to'], zoom: ['target'],
  table: ['id', 'rows'], lookup: ['who', 'in', 'key'], closeup: ['target'], mood: ['who', 'mood'],
  row: ['id', 'items'], links: ['from', 'to'], bars: ['id', 'items'], grid: ['id', 'values'], vector: ['id', 'values'], scan: ['id', 'grid', 'with'], reduce: ['id', 'grid'], swap: ['a', 'b'], compare: ['a', 'b'],
  group: ['id', 'n'], molecule: ['id'], model3d: ['id'], show: ['id', 'part'], part3d: ['in', 'name'], glow: ['target'], angle: ['id'], cut: ['id'], explode: ['id'], spin: ['id'], view: ['id', 'view'], attack: ['who', 'at'], act: ['who', 'how', 'on'],
  // reader verbs (reader/readerrunner.js)
  page: ['n'], scroll: ['quote'], underline: ['quote'], note: ['quote', 'text'], pluck: ['quote', 'id'],
};
const SAYS = new Set(['say', 'think']);
const TAKES_MS = new Set(['fly', 'move', 'wait', 'shake', 'pose', 'say', 'think']);
// Values that are words, not ids or points. Models sometimes forget the quotes
// (`pick=Left ventricle`): the bare words that follow belong to the value, instead of
// filling a positional slot (`note` maps bare words to the reader's quote=) or being lost.
const WORDS_KEYS = new Set(['text', 'label', 'title', 'pick', 'of', 'make', 'about', 'name', 'speak', 'caption', 'kind']);

const PAIR = /([A-Za-z_]\w*)=("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\S+)|(\S+)/g;
const POINT = /^\s*\[?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]?\s*$/;

function value(raw, key) {
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1).replace(/\\(["'\\])/g, '$1').replace(/\\n/g, ' ');
  }
  if (key === 'ids') return raw.split(',').filter(Boolean);
  const p = raw.match(POINT);
  if (p) return [Number(p[1]), Number(p[2])];
  if (/^-?\d+(\.\d+)?$/.test(raw) && !['text', 'value', 'label', 'id'].includes(key)) return Number(raw);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return raw;
}

export function parseLine(raw) {
  let line = String(raw || '').trim();
  if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith('```')) return null;
  let parallel = false;
  if (line.startsWith('+')) {
    parallel = true;
    line = line.slice(1).trim();
  }
  line = line.replace(/^[-*]\s+/, ''); // tolerate list bullets
  if (line.startsWith('{')) {
    try {
      const step = JSON.parse(line);
      return step && step.do ? { step, parallel } : null;
    } catch {
      return null;
    }
  }
  const step = {};
  const bare = [];
  let m;
  // The last unquoted words value (pick=Left), while bare words may still belong to it.
  let open = null;
  PAIR.lastIndex = 0;
  while ((m = PAIR.exec(line))) {
    if (m[1]) {
      step[m[1]] = value(m[2], m[1]);
      open = WORDS_KEYS.has(m[1]) && !/^["']/.test(m[2]) && typeof step[m[1]] === 'string' ? m[1] : null;
    } else if (!step.do) step.do = m[3].toLowerCase();
    else if (open && !/^["']/.test(m[3])) step[open] += ` ${m[3]}`; // pick=Left ventricle → "Left ventricle" (I-90)
    else { open = null; bare.push(m[3]); }
  }
  if (!step.do || !/^[a-z_][a-z0-9_]*$/.test(step.do)) return null; // letters first; digits allowed after (model3d)
  const slots = (POSITIONAL[step.do] || []).filter((k) => !(k in step));
  for (const raw of bare) {
    // `say ... [happy]`: a model copied the reference's optional-argument brackets literally.
    const br = raw.match(/^\[([a-z]+)\]$/i);
    if (br && SAYS.has(step.do) && !('mood' in step)) { step.mood = br[1].toLowerCase(); continue; }
    if (/^\d+$/.test(raw) && TAKES_MS.has(step.do) && !('ms' in step) && slots[0] !== 'ms') { step.ms = Number(raw); continue; }
    const k = slots.shift();
    if (k) step[k] = value(raw, k);
    else (step._args ||= []).push(raw.replace(/^(["'])(.*)\1$/, '$2')); // e.g. recipe args: battle north south
  }
  return { step, parallel };
}

// Async queue the runner reads steps from while they are still streaming in.
export class StepQueue {
  constructor() {
    this.items = [];
    this.waiters = [];
    this.closed = false;
    this.error = null;
    this.total = 0; // lines received (growth: how much of the lesson was played)
  }
  push(item) {
    if (this.closed) return;
    this.total++;
    const w = this.waiters.shift();
    if (w) w(item);
    else this.items.push(item);
  }
  end(error = null) {
    if (error) this.error = error;
    this.closed = true;
    for (const w of this.waiters.splice(0)) w(null);
  }
  next() {
    if (this.items.length) return Promise.resolve(this.items.shift());
    if (this.closed) return Promise.resolve(null);
    return new Promise((r) => this.waiters.push(r));
  }
}
