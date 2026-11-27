// Icon lookup: Claude writes any noun (`icon kind=eagle`) and we find the
// closest line icon locally (no tokens spent listing icon names in the prompt).
//
// Order: our own hand-made icons → synonyms → exact Tabler name → common
// prefixes (device-, building-…) → search tags → name parts → near-misses.
// Paths are SVG path data on a 24x24 grid; they are sampled into polylines
// (via a hidden SVG element) so they can "draw themselves" like everything else.

import { ICON_PATHS, ICON_TAGS } from '../assets/icons.js';

// Things Tabler doesn't have. Same 24x24 grid, facing right.
export const CUSTOM_ICONS = {
  pistol: [
    'M3 8h18v3h-18z', // slide/barrel
    'M5 11l-1.5 8h3.5l1.5 -5', // grip
    'M7.5 14h4v-3', // trigger guard
    'M9.5 11v1.6', // trigger
  ],
  rifle: [
    'M1 10.5l6 -1h10v2h-6l-1 2.5h-2l0.5 -2.5h-3l-4 2.5z', // stock + body
    'M17 9.8h6.5', // barrel
    'M9.5 8h4.5v1.5h-4.5z', // scope
  ],
  bird: [
    'M4 13c3 -1.2 6 -1.2 9 0c2 .7 4 .4 5.5 -1.2l2.5 -.4l-2 2.2c-2 2 -5 3 -8 3c-3 0 -5 -1 -7 -3.6z', // body + head + beak
    'M9.5 12.4c0 -4 2 -7 5.5 -8.4c-1 3 -1.2 5.6 -0.4 8.4', // wing
    'M4.5 13l-2.5 -2.2m2.5 2.2l-2.6 1.2', // tail
    'M17.2 12h.1', // eye
  ],
  bullet: ['M4 10h10c3 0 5.5 1 7 2c-1.5 1 -4 2 -7 2h-10z', 'M8 10v4'],
  arrow_projectile: ['M2 12h18', 'M16 9l4 3l-4 3', 'M2 12l-1.5 -2m1.5 2l-1.5 2'],
};

const SYNONYMS = {
  gun: 'pistol', handgun: 'pistol', revolver: 'pistol', weapon: 'pistol', firearm: 'pistol',
  shotgun: 'rifle', 'hunting-rifle': 'rifle', sniper: 'rifle',
  eagle: 'bird', crow: 'bird', sparrow: 'bird', pigeon: 'bird', duck: 'bird', parrot: 'bird', hawk: 'bird', dove: 'bird',
  // The tag search picked "file-type-bmp" for "picture" (seen in a real lesson).
  picture: 'photo', image: 'photo', pic: 'photo', photograph: 'photo', video: 'movie', film: 'movie',
  ammo: 'bullet', ammunition: 'bullet', shot: 'bullet', projectile: 'bullet',
  house: 'home', hut: 'building-cottage', cottage: 'building-cottage', village: 'building-cottage',
  shop: 'building-store', store: 'building-store', bank: 'building-bank', school: 'school', hospital: 'building-hospital',
  laptop: 'device-laptop', computer: 'device-desktop', pc: 'device-desktop', phone: 'device-mobile', mobile: 'device-mobile', smartphone: 'device-mobile', tablet: 'device-tablet', tv: 'device-tv',
  money: 'cash', dollar: 'currency-dollar', coin: 'coin', wallet: 'wallet',
  person: 'user', human: 'user', people: 'users', crowd: 'users', man: 'man', woman: 'woman', child: 'mood-kid',
  police: 'police', judge: 'gavel', court: 'building-bank', law: 'scale', justice: 'scale', evidence: 'file-search',
  doctor: 'stethoscope', medicine: 'pill', virus: 'virus', germ: 'virus', cell: 'circle-dot',
  sun: 'sun', moon: 'moon', star: 'star', planet: 'planet', earth: 'world', globe: 'world', internet: 'world',
  water: 'droplet', fire: 'flame', electricity: 'bolt', energy: 'bolt', light: 'bulb', idea: 'bulb',
  car: 'car', bus: 'bus', train: 'train', plane: 'plane', airplane: 'plane', ship: 'ship', boat: 'sailboat', bike: 'bike', bicycle: 'bike', rocket: 'rocket',
  tree: 'tree', forest: 'trees', flower: 'flower', plant: 'plant', leaf: 'leaf', mountain: 'mountain',
  dog: 'dog', cat: 'cat', fish: 'fish', horse: 'horse', cow: 'cow', bug: 'bug', insect: 'bug',
  key: 'key', lock: 'lock', password: 'password', email: 'mail', message: 'message', letter: 'mail',
  clock: 'clock', time: 'clock', calendar: 'calendar', chart: 'chart-line', graph: 'chart-line', stock: 'chart-line',
  brain: 'brain', heart: 'heart', eye: 'eye', hand: 'hand-stop', food: 'tools-kitchen-2', apple: 'apple',
  door: 'door', window: 'window', road: 'road', bridge: 'building-bridge', factory: 'building-factory', city: 'building-skyscraper',
  bomb: 'bomb', knife: 'knife', sword: 'sword', bow: 'bow', target: 'target', shield: 'shield',
  database: 'database', server: 'server', cloud: 'cloud', file: 'file', folder: 'folder', document: 'file-text', book: 'book',
  router: 'router', wifi: 'wifi', signal: 'antenna-bars-5', satellite: 'satellite', robot: 'robot', ai: 'robot',
};
const PREFIXES = ['device-', 'building-', 'currency-', 'mood-', 'file-', 'chart-'];

const norm = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const singular = (s) => (s.length > 3 && s.endsWith('ies') ? s.slice(0, -3) + 'y' : s.length > 3 && s.endsWith('s') && !s.endsWith('ss') ? s.slice(0, -1) : s);

let tagIndex = null;
function buildTagIndex() {
  tagIndex = new Map();
  for (const [name, t] of Object.entries(ICON_TAGS)) {
    for (const w of t.split(' ')) {
      if (!tagIndex.has(w)) tagIndex.set(w, []);
      tagIndex.get(w).push(name);
    }
  }
}
const shortest = (names) => names.reduce((a, b) => (b.length < a.length ? b : a));

function lev1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

const resolved = new Map();

/** Returns { name, ds } or null. */
export function findIcon(kind) {
  const raw = norm(kind);
  if (!raw) return null;
  if (resolved.has(raw)) return resolved.get(raw);
  const k = singular(raw);
  const pick = (name) => {
    const ds = CUSTOM_ICONS[name] || ICON_PATHS[name];
    return ds ? { name, ds } : null;
  };
  let hit =
    pick(raw) || pick(k) ||
    pick(SYNONYMS[raw]) || pick(SYNONYMS[k]) ||
    PREFIXES.map((p) => pick(p + k)).find(Boolean) || null;
  if (!hit) {
    if (!tagIndex) buildTagIndex();
    const words = k.split('-');
    const byTag = tagIndex.get(k) || tagIndex.get(words[words.length - 1]);
    if (byTag?.length) hit = pick(shortest(byTag));
  }
  if (!hit) {
    const names = Object.keys(ICON_PATHS);
    const parts = names.filter((n) => n.split('-').includes(k));
    if (parts.length) hit = pick(shortest(parts));
    else if (k.length > 4) {
      const near = names.filter((n) => lev1(n, k));
      if (near.length) hit = pick(shortest(near));
    }
  }
  resolved.set(raw, hit);
  return hit;
}

// --- SVG path data → polylines (sampled once per icon, then cached) -------------
let svgPath = null;
const polyCache = new Map();
export function iconPolylines(name, ds, step = 0.35) {
  if (polyCache.has(name)) return polyCache.get(name);
  if (!svgPath) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    svgPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.appendChild(svgPath);
    document.body.appendChild(svg);
  }
  const polys = [];
  for (const d of ds) {
    svgPath.setAttribute('d', d);
    const len = svgPath.getTotalLength();
    if (!len) continue;
    const n = Math.max(2, Math.ceil(len / step));
    let cur = [];
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const p = svgPath.getPointAtLength((len * i) / n);
      const pt = [p.x - 12, p.y - 12];
      // A jump means a new sub-path ("M" inside the data): start a new line.
      if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > step * 2.5) {
        if (cur.length > 1) polys.push(cur);
        cur = [];
      }
      cur.push(pt);
      prev = pt;
    }
    if (cur.length > 1) polys.push(cur);
    else if (cur.length === 1) polys.push([cur[0], [cur[0][0] + 0.1, cur[0][1]]]); // dots
  }
  polyCache.set(name, polys);
  return polys;
}

export const FLAPPERS = new Set(['bird', 'butterfly', 'feather', 'bat', 'spider']);
