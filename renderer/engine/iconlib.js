// Icon lookup: Claude writes any noun (`icon kind=eagle`) and we find the
// closest line icon locally (no tokens spent listing icon names in the prompt).
//
// Order: our own hand-made icons → synonyms → exact Tabler name → common
// prefixes (device-, building-…) → search tags → name parts → near-misses.
// Colour pictures (Fluent Emoji, session 6) are an opt-in setting ("Colour pictures
// (beta)", settings.json `pictures`); the owner preferred the line icons, so they
// are the default (setPictures(false)).
// Paths are SVG path data on a 24x24 grid; they are sampled into polylines
// (via a hidden SVG element) so they can "draw themselves" like everything else.

import { ICON_PATHS, ICON_TAGS } from '../assets/icons.js';
import { PICTURES } from '../assets/pictures.js';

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
  // The tag search picked the computer mouse for "scroll" (its scroll wheel; kit check 2026-12-17).
  scroll: 'script', parchment: 'script',
  // Words from a spread of school subjects whose tag search found the wrong thing (vote → thumb-down,
  // pan → zoom-pan, ball → yarn, question → building-question) or nothing (2026-12-17).
  vote: 'checkbox', ballot: 'checkbox', election: 'checkbox', pan: 'tools-kitchen-2', ball: 'ball-football',
  football: 'ball-football', soccer: 'ball-football', question: 'question-mark', exam: 'clipboard-check',
  treaty: 'file-certificate', lung: 'lungs', singer: 'microphone-2', acid: 'test-pipe', loan: 'cash-banknote',
  // No line icon of their own (live kit lessons 2026-12-17: a bee drawn as a person, I-274); the
  // kit keeps the word as the icon's label.
  bee: 'bug', wasp: 'bug', beetle: 'bug', caterpillar: 'bug', larva: 'bug', cocoon: 'capsule', chrysalis: 'capsule', pupa: 'capsule',
  peasant: 'wheat', serf: 'wheat', farmer: 'tractor', lord: 'chess-knight', noble: 'chess-knight', knight: 'chess-knight',
  // Live kit lessons, 2026-12-17: honey drew its hive as a house; the Black Death had no rat or
  // flea; the tag search sent "europe" to the CE mark and place names to nothing.
  hive: 'hexagons', beehive: 'hexagons', rat: 'paw', rodent: 'paw', flea: 'bug', louse: 'bug',
  europe: 'world', asia: 'world', africa: 'world', america: 'world', continent: 'world', plague: 'virus', disease: 'virus',
  ammo: 'bullet', ammunition: 'bullet', shot: 'bullet', projectile: 'bullet',
  house: 'home', hut: 'building-cottage', cottage: 'building-cottage', village: 'building-cottage',
  shop: 'building-store', store: 'building-store', bank: 'building-bank', school: 'school', hospital: 'building-hospital',
  laptop: 'device-laptop', computer: 'device-desktop', pc: 'device-desktop', phone: 'device-mobile', mobile: 'device-mobile', smartphone: 'device-mobile', tablet: 'device-tablet', tv: 'device-tv',
  money: 'cash', dollar: 'currency-dollar', coin: 'coin', wallet: 'wallet',
  person: 'user', human: 'user', people: 'users', crowd: 'users', man: 'man', woman: 'woman', child: 'mood-kid',
  police: 'badge', judge: 'gavel', court: 'building-bank', law: 'scale', justice: 'scale', evidence: 'file-search',
  doctor: 'stethoscope', medicine: 'pill', virus: 'virus', germ: 'virus', cell: 'circle-dot',
  sun: 'sun', moon: 'moon', star: 'star', planet: 'planet', earth: 'world', globe: 'world', internet: 'world',
  water: 'droplet', fire: 'flame', electricity: 'bolt', energy: 'bolt', light: 'bulb', idea: 'bulb',
  car: 'car', bus: 'bus', train: 'train', plane: 'plane', airplane: 'plane', ship: 'ship', boat: 'sailboat', bike: 'bike', bicycle: 'bike', rocket: 'rocket',
  tree: 'tree', forest: 'trees', flower: 'flower', plant: 'plant', leaf: 'leaf', mountain: 'mountain',
  dog: 'dog', cat: 'cat', fish: 'fish', horse: 'horse', bug: 'bug', insect: 'bug',
  key: 'key', lock: 'lock', password: 'password', email: 'mail', message: 'message', letter: 'mail',
  clock: 'clock', time: 'clock', calendar: 'calendar', chart: 'chart-line', graph: 'chart-line', stock: 'chart-line',
  brain: 'brain', heart: 'heart', eye: 'eye', hand: 'hand-stop', food: 'tools-kitchen-2', apple: 'apple',
  door: 'door', window: 'window', road: 'road', bridge: 'building-bridge', factory: 'building-factory', city: 'building-skyscraper',
  bomb: 'bomb', knife: 'blade', sword: 'sword', bow: 'bow', target: 'target', shield: 'shield',
  database: 'database', server: 'server', cloud: 'cloud', file: 'file', folder: 'folder', document: 'file-text', book: 'book',
  router: 'router', wifi: 'wifi', signal: 'antenna-bars-5', satellite: 'satellite', robot: 'robot', ai: 'robot',
  // Nature words: the tag search drew sea → fish, river → canoe, rain → a house with waves.
  sea: 'ripple', ocean: 'ripple', lake: 'ripple', river: 'ripple', wave: 'ripple', waves: 'ripple', pond: 'ripple', tide: 'ripple',
  rain: 'cloud-rain', raindrop: 'droplet', drop: 'droplet', storm: 'cloud-storm', thunder: 'cloud-bolt', lightning: 'bolt',
  thunderstorm: 'cloud-storm', hurricane: 'tornado', cyclone: 'tornado', snow: 'snowflake', ice: 'snowflake', fog: 'mist', mist: 'mist',
  steam: 'cloud', vapor: 'cloud', vapour: 'cloud', evaporation: 'cloud', wind: 'wind', weather: 'cloud', sky: 'cloud',
  island: 'beach', beach: 'beach', sand: 'beach', desert: 'cactus', hill: 'mountain', glacier: 'mountain', volcano: 'volcano',
  soil: 'shovel', ground: 'shovel', seed: 'seedling', sprout: 'seedling', crop: 'plant-2', wheat: 'wheat', grain: 'wheat', farm: 'plant-2',
  sunlight: 'sun', heat: 'flame', fire: 'flame', temperature: 'temperature', thermometer: 'temperature', camera: 'camera', microphone: 'microphone',
  speaker: 'speakerphone', battery: 'battery-2', sensor: 'radar', lidar: 'radar', radar: 'radar', encoder: 'rotate-clockwise', motor: 'engine',
  sound: 'volume', noise: 'volume', ear: 'ear', speakers: 'speakerphone',
  wall: 'wall', cup: 'cup', mug: 'mug', bacteria: 'virus', microbe: 'virus',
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

// --- Colour pictures (Fluent Emoji Flat, MIT) --------------------------------------
// Tried before the line icons, so lessons look like a cartoon. The line icons stay
// for things with no good picture (server, router, DNS…) and for things held and
// aimed along the arm (weapons, tools): emoji draw those diagonally or as toys
// (the "pistol" emoji is a water gun).
export const LINE_ONLY = new Set(('pistol rifle bullet arrow_projectile gun handgun revolver weapon firearm shotgun ' +
  'sniper ammo ammunition shot projectile sword knife bow wand hammer axe flashlight torch pencil pen brush ' +
  'server database router file cell flag').split(' ')); // flag: a line flag takes the army's colour

// Words Claude uses → picture names (only where the automatic search goes wrong
// or misses). Data: add a line here when a lesson shows a bad match.
const PIC_SYNONYMS = {
  car: 'automobile', truck: 'delivery-truck', lorry: 'articulated-lorry', plane: 'airplane', aeroplane: 'airplane', jet: 'airplane',
  boat: 'sailboat', ship: 'passenger-ship', submarine: 'ship', bike: 'bicycle', motorbike: 'motorcycle', taxi: 'taxi',
  train: 'locomotive', subway: 'metro', tram: 'tram', helicopter: 'helicopter', spaceship: 'rocket',
  house: 'house', home: 'house', hut: 'hut', cottage: 'house-with-garden', village: 'houses', town: 'houses', houses: 'houses',
  city: 'cityscape', skyscraper: 'office-building', office: 'office-building', building: 'office-building', shop: 'convenience-store',
  store: 'department-store', market: 'convenience-store', bank: 'bank', school: 'school', hospital: 'hospital', factory: 'factory',
  castle: 'castle', fort: 'castle', palace: 'castle', church: 'church', temple: 'hindu-temple', mosque: 'mosque', stadium: 'stadium',
  bridge: 'bridge-at-night', tent: 'tent', camp: 'camping', farm: 'sheaf-of-rice', field: 'sheaf-of-rice', prison: 'locked',
  jail: 'locked', court: 'classical-building', courthouse: 'classical-building', government: 'classical-building', parliament: 'classical-building',
  museum: 'classical-building', library: 'books', station: 'station', port: 'anchor', harbor: 'anchor', harbour: 'anchor',
  island: 'desert-island', desert: 'desert', beach: 'beach-with-umbrella', volcano: 'volcano', mountain: 'snow-capped-mountain',
  hill: 'mountain', river: 'water-wave', sea: 'water-wave', ocean: 'water-wave', lake: 'water-wave', wave: 'water-wave',
  rain: 'cloud-with-rain', storm: 'cloud-with-lightning-and-rain', snow: 'snowflake', lightning: 'high-voltage', thunder: 'cloud-with-lightning',
  wind: 'wind-face', weather: 'sun-behind-cloud', sun: 'sun', moon: 'crescent-moon', star: 'star', planet: 'ringed-planet',
  earth: 'globe-showing-europe-africa', world: 'globe-showing-europe-africa', globe: 'globe-with-meridians', internet: 'globe-with-meridians',
  web: 'globe-with-meridians', website: 'globe-with-meridians', map: 'world-map', country: 'world-map', land: 'national-park', territory: 'world-map',
  water: 'droplet', drop: 'droplet', fire: 'fire', flame: 'fire', heat: 'fire', ice: 'ice', cold: 'snowflake',
  electricity: 'high-voltage', energy: 'high-voltage', power: 'high-voltage', battery: 'battery', light: 'light-bulb', lamp: 'light-bulb',
  bulb: 'light-bulb', idea: 'light-bulb', magnet: 'magnet', atom: 'atom-symbol', molecule: 'atom-symbol', dna: 'dna', gene: 'dna',
  germ: 'microbe', virus: 'microbe', bacteria: 'microbe', bacterium: 'microbe', microbe: 'microbe', vaccine: 'syringe', injection: 'syringe',
  medicine: 'pill', pill: 'pill', drug: 'pill', blood: 'drop-of-blood', bone: 'bone', heart: 'anatomical-heart', lung: 'lungs', lungs: 'lungs',
  brain: 'brain', tooth: 'tooth', eye: 'eye', ear: 'ear', nose: 'nose', hand: 'raised-hand', muscle: 'flexed-biceps', stomach: 'pot-of-food',
  computer: 'desktop-computer', pc: 'desktop-computer', desktop: 'desktop-computer', laptop: 'laptop', phone: 'mobile-phone', mobile: 'mobile-phone',
  smartphone: 'mobile-phone', cellphone: 'mobile-phone', telephone: 'telephone', tv: 'television', screen: 'desktop-computer', monitor: 'desktop-computer',
  keyboard: 'keyboard', mouse: 'mouse', camera: 'camera', video: 'video-camera', movie: 'film-frames', film: 'film-frames', music: 'musical-notes',
  song: 'musical-note', radio: 'radio', satellite: 'satellite', antenna: 'satellite-antenna', signal: 'antenna-bars', wifi: 'antenna-bars',
  robot: 'robot', ai: 'robot', game: 'video-game', disk: 'floppy-disk', memory: 'floppy-disk', storage: 'file-cabinet',
  money: 'dollar-banknote', cash: 'dollar-banknote', dollar: 'dollar-banknote', price: 'money-bag', cost: 'money-bag', wealth: 'money-bag',
  coin: 'coin', gold: 'coin', treasure: 'gem-stone', diamond: 'gem-stone', jewel: 'gem-stone', wallet: 'purse', bag: 'shopping-bags',
  gift: 'wrapped-gift', present: 'wrapped-gift', ticket: 'ticket', receipt: 'receipt', card: 'credit-card', invoice: 'receipt',
  book: 'closed-book', books: 'books', notebook: 'notebook', paper: 'page-facing-up', page: 'page-facing-up', document: 'page-facing-up',
  letter: 'envelope', mail: 'envelope', email: 'e-mail', message: 'speech-balloon', chat: 'speech-balloon', news: 'newspaper', newspaper: 'newspaper',
  folder: 'file-folder', box: 'package', parcel: 'package', package: 'package', crate: 'package', packet: 'package',
  chart: 'chart-increasing', graph: 'chart-increasing', growth: 'chart-increasing', stock: 'chart-increasing', profit: 'chart-increasing', loss: 'chart-decreasing',
  calendar: 'calendar', date: 'calendar', clock: 'alarm-clock', time: 'hourglass-not-done', timer: 'stopwatch', watch: 'watch',
  key: 'old-key', lock: 'locked', password: 'locked-with-key', secret: 'locked-with-key', security: 'shield', shield: 'shield',
  law: 'balance-scale', justice: 'balance-scale', scale: 'balance-scale', judge: 'balance-scale', rule: 'scroll', contract: 'scroll',
  evidence: 'magnifying-glass-tilted-left', search: 'magnifying-glass-tilted-left', magnifier: 'magnifying-glass-tilted-left',
  question: 'red-question-mark', answer: 'check-mark-button', yes: 'check-mark-button', correct: 'check-mark-button', no: 'cross-mark',
  wrong: 'cross-mark', error: 'cross-mark', warning: 'warning', danger: 'warning', stop: 'stop-sign',
  target: 'bullseye', goal: 'bullseye', trophy: 'trophy', prize: 'trophy', winner: 'trophy', medal: 'sports-medal', flag: 'triangular-flag',
  bomb: 'bomb', explosion: 'collision', boom: 'collision', crash: 'collision', cannon: 'bomb', army: 'crossed-swords', war: 'crossed-swords',
  tree: 'deciduous-tree', forest: 'evergreen-tree', flower: 'tulip', plant: 'potted-plant', seed: 'seedling', sprout: 'seedling', leaf: 'leaf-fluttering-in-wind',
  grass: 'herb', crop: 'sheaf-of-rice', wheat: 'sheaf-of-rice', rice: 'sheaf-of-rice', corn: 'ear-of-corn', cactus: 'cactus', rock: 'rock', stone: 'rock',
  wood: 'wood', log: 'wood', soil: 'rock', dirt: 'rock', food: 'pot-of-food', meal: 'pot-of-food', bread: 'bread', apple: 'red-apple', fruit: 'red-apple',
  meat: 'cut-of-meat', milk: 'glass-of-milk', egg: 'egg', cake: 'birthday-cake', pizza: 'pizza', coffee: 'hot-beverage', cup: 'hot-beverage', mug: 'hot-beverage', glass: 'glass-of-milk', tea: 'teacup-without-handle',
  sugar: 'candy', salt: 'salt', cheese: 'cheese-wedge', vegetable: 'carrot', juice: 'beverage-box', drink: 'cup-with-straw',
  dog: 'dog', puppy: 'dog-face', cat: 'cat', kitten: 'cat-face', bull: 'ox', horse: 'horse', pig: 'pig', sheep: 'ewe', goat: 'goat',
  chicken: 'chicken', hen: 'chicken', rooster: 'rooster', bird: 'bird', eagle: 'eagle', hawk: 'eagle', crow: 'blackbird', raven: 'blackbird',
  pigeon: 'dove', dove: 'dove', sparrow: 'bird', duck: 'duck', parrot: 'parrot', owl: 'owl', penguin: 'penguin', swan: 'swan',
  fish: 'fish', shark: 'shark', whale: 'spouting-whale', dolphin: 'dolphin', octopus: 'octopus', crab: 'crab', frog: 'frog', snake: 'snake',
  lion: 'lion', tiger: 'tiger', bear: 'bear', wolf: 'wolf', fox: 'fox', monkey: 'monkey', elephant: 'elephant', rabbit: 'rabbit',
  rat: 'rat', bug: 'bug', insect: 'bug', ant: 'ant', bee: 'honeybee', butterfly: 'butterfly', spider: 'spider', mosquito: 'mosquito', fly: 'fly',
  worm: 'worm', snail: 'snail', dinosaur: 'sauropod', dragon: 'dragon', unicorn: 'unicorn', animal: 'paw-prints',
  tool: 'wrench', tools: 'hammer-and-wrench', wrench: 'wrench', gear: 'gear', machine: 'gear', engine: 'gear', screw: 'nut-and-bolt',
  chain: 'chains', link: 'link', rope: 'knot', ladder: 'ladder', brick: 'brick', wall: 'brick', door: 'door', window: 'window', bed: 'bed',
  chair: 'chair', toilet: 'toilet', bath: 'bathtub', soap: 'soap', broom: 'broom', basket: 'basket', bucket: 'bucket',
  crown: 'crown', king: 'crown', queen: 'crown', ring: 'ring', hat: 'top-hat', shirt: 't-shirt', clothes: 't-shirt', shoe: 'running-shoe',
  glasses: 'glasses', umbrella: 'umbrella', ball: 'soccer-ball', football: 'soccer-ball', paint: 'artist-palette', art: 'artist-palette',
  microscope: 'microscope', telescope: 'telescope', test: 'test-tube', experiment: 'test-tube', lab: 'alembic', chemical: 'test-tube',
  thermometer: 'thermometer', temperature: 'thermometer', compass: 'compass', ruler: 'straight-ruler', abacus: 'abacus', calculator: 'abacus', math: 'abacus',
  note: 'memo', list: 'clipboard', clipboard: 'clipboard', pin: 'round-pushpin', location: 'round-pushpin', place: 'round-pushpin',
  bell: 'bell', alarm: 'bell', police: 'police-car', ambulance: 'ambulance', firetruck: 'fire-engine', 'fire-truck': 'fire-engine',
  fuel: 'fuel-pump', gas: 'fuel-pump', oil: 'oil-drum', road: 'motorway', street: 'motorway', traffic: 'automobile',
  happy: 'grinning-face-with-big-eyes', sad: 'crying-face', angry: 'angry-face', love: 'red-heart', like: 'thumbs-up', thumbsup: 'thumbs-up',
  rainbow: 'rainbow', cloud: 'cloud', smoke: 'dashing-away', speed: 'dashing-away', fast: 'high-speed-train', sound: 'speaker-high-volume',
  noise: 'speaker-high-volume', voice: 'speaking-head', speech: 'speaking-head', ghost: 'ghost', skull: 'skull', death: 'skull',
  poison: 'skull-and-crossbones', recycle: 'recycling-symbol', trash: 'wastebasket', garbage: 'wastebasket', waste: 'wastebasket',
  spend: 'money-with-wings', loan: 'money-with-wings', tax: 'money-bag', bill: 'receipt', vote: 'ballot-box-with-ballot',
  election: 'ballot-box-with-ballot', peace: 'dove', science: 'microscope', space: 'milky-way', galaxy: 'milky-way',
};

const PIC_NAMES = Object.keys(PICTURES);
let picWordIndex = null; // word → [names]
function buildPicWordIndex() {
  picWordIndex = { part: new Map(), kw: new Map() };
  const add = (m, w, n) => { if (!m.has(w)) m.set(w, []); m.get(w).push(n); };
  for (const n of PIC_NAMES) {
    for (const p of n.split('-')) add(picWordIndex.part, p, n);
    for (const w of PICTURES[n][1].split(' ')) if (w) add(picWordIndex.kw, w, n);
  }
}
// Best of several candidates: objects before smileys/symbols, then the shortest name.
const bestPic = (names) => names.reduce((a, b) => {
  const ra = PICTURES[a][0], rb = PICTURES[b][0];
  return rb < ra || (rb === ra && b.length < a.length) ? b : a;
});
const isPic = (n) => n && Object.prototype.hasOwnProperty.call(PICTURES, n);

// Colour pictures are opt-in (settings: "Colour pictures (beta)"). Off = exactly the
// line-icon lookup from before session 6.
let picturesOn = false;
export function setPictures(on) {
  if (picturesOn === !!on) return;
  picturesOn = !!on;
  resolved.clear(); // cached lookups depend on the mode
}

// Haiku sometimes writes a filler kind for every part (`icon kind=cell label="camera: the
// eyes"`; seen in a real robot-sensors lesson where 13 of 15 icons were "cell"). When the
// kind is vague and the label (or id) names a real thing, draw that thing instead. Not when
// the label contains the kind itself ("white blood cell" stays a cell).
const VAGUE = new Set('cell thing object item icon shape dot node part element unit stuff entity symbol'.split(' '));
const STOP = new Set('the and for with from into its this that are was has have not but you your our their a an of to in on at by'.split(' '));
// Only words that name a THING. Pictures: words with a real picture. Line icons: our
// synonym table (nouns by construction) or an exact Tabler/custom name that isn't a verb
// or adjective: Tabler names include verbs ("sends" → send, a paper plane).
const NOT_THINGS = new Set(('send receive check search help share sort filter view zoom move copy cut paste edit add plus minus ' +
  'equal play pause stop record repeat refresh reload download upload login logout scan focus measure turn count sees see ' +
  'tells tell detect detects changes change shift left right up down top bottom inside outside internal external ' +
  'first last next new old big small far near hot cold fast slow high low here there time number numbers ' +
  'help info alert error ban checks shape point points line lines grid layout direction position distance').split(' '));
const lineThing = (w) => !NOT_THINGS.has(w) && !!(SYNONYMS[w] || CUSTOM_ICONS[w] || ICON_PATHS[w]);
const strong = (w) => (picturesOn ? isPic(PIC_SYNONYMS[w]) || isPic(w) : lineThing(w));
export function specificKind(kind, label, id) {
  const k = singular(norm(kind));
  if (!VAGUE.has(k)) return kind;
  const text = `${label || ''}`.toLowerCase();
  if (new RegExp(`\\b${k}`).test(text)) return kind;
  const words = [...text.split(/[^a-z]+/), ...String(id || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/)]
    .filter((w) => w.length > 2 && !STOP.has(w));
  for (const w of words) {
    const s = singular(w);
    if (strong(w)) return w;
    if (strong(s)) return s;
  }
  return kind;
}

/** Returns { name, ds } (line icon), { name, picture: true } (colour picture), or null. */
export function findIcon(kind, { lineOnly = false } = {}) {
  const raw = norm(kind);
  if (!raw) return null;
  const key = lineOnly ? '|' + raw : raw;
  if (resolved.has(key)) return resolved.get(key);
  const k = singular(raw);
  const pickPic = (name) => (isPic(name) ? { name, picture: true } : null);
  const wantPic = picturesOn && !lineOnly && !LINE_ONLY.has(raw) && !LINE_ONLY.has(k) && !LINE_ONLY.has(SYNONYMS[k]);
  let hit = null;
  // 1. Pictures by exact word: synonym table, exact name, "<word>-face".
  if (wantPic) hit = pickPic(PIC_SYNONYMS[raw]) || pickPic(PIC_SYNONYMS[k]) || pickPic(raw) || pickPic(k) || pickPic(k + 's');
  const pick = (name) => {
    const ds = CUSTOM_ICONS[name] || ICON_PATHS[name];
    return ds ? { name, ds } : null;
  };
  // 2. Line icons by exact word (server, router…) and their synonym table.
  if (!hit) hit = pick(raw) || pick(k) || pick(SYNONYMS[raw]) || pick(SYNONYMS[k]) || null;
  // 3. Pictures by search: a word of the picture's name ("apple" → red-apple), then
  //    its keywords ("puppy" → dog). Multi-word kinds try the last word ("fire truck").
  if (!hit && wantPic) {
    if (!picWordIndex) buildPicWordIndex();
    const words = k.split('-');
    const last = singular(words[words.length - 1]);
    // whole words only: "word" must not find crossed-swords, "wire" not wireless
    const re = new RegExp(`(^|-)${k}(-|$)`);
    // Never a smiley for a thing; a keyword match must be a real object, not a symbol
    // (keyword "word" → the Japanese "here" button).
    const byName = (names) => names?.filter((n) => PICTURES[n][0] < 4);
    const byKw = (names) => names?.filter((n) => PICTURES[n][0] < 3);
    const byPart = words.length > 1 ? PIC_NAMES.filter((n) => re.test(n)) : null;
    const cand = [byName(byPart), byName(picWordIndex.part.get(k)), byKw(picWordIndex.kw.get(k))].find((c) => c?.length) ||
      (words.length > 1 && (pickPic(PIC_SYNONYMS[last]) ? [PIC_SYNONYMS[last]]
        : [byName(picWordIndex.part.get(last)), byKw(picWordIndex.kw.get(last))].find((c) => c?.length)));
    if (cand?.length) hit = pickPic(bestPic(cand));
  }
  if (!hit) hit = PREFIXES.map((p) => pick(p + k)).find(Boolean) || null;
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
  resolved.set(key, hit);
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

export const FLAPPERS = new Set(['bird', 'butterfly', 'feather', 'bat', 'spider', 'eagle', 'dove', 'blackbird', 'parrot',
  'owl', 'duck', 'swan', 'honeybee', 'fly', 'mosquito', 'dragon', 'flamingo', 'peacock', 'baby-chick', 'bat', 'phoenix-bird']);

// Pictures whose animal/vehicle faces left (most emoji do). Flying and moving use
// "faces right" as the default, so these get mirrored. Checked by eye (frame captures).
export const FACES_LEFT = new Set(('bird eagle parrot duck swan mosquito bat dragon flamingo dog cat cow pig ewe rooster ' +
  'chicken shark spouting-whale dolphin tiger rabbit mouse rat elephant snail').split(' '));

// --- Picture sprites -----------------------------------------------------------------
// Each picture is rendered once into a canvas with a thin ink outline and a white halo
// (so it sits with the hand-drawn lines and reads on any background), plus an
// outline-only version for the "draws itself" start. Loaded on first use.
const SPRITE = 256; // px for an 80px picture → sharp up to ~3x (big size + close-up)
export const SPRITE_PAD = 18;
const sprites = new Map();
export function getPicture(name) { return sprites.get(name)?.ready || null; }
export function loadPicture(name) {
  if (sprites.has(name)) return sprites.get(name).promise;
  const entry = { ready: null, promise: null };
  entry.promise = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try { entry.ready = makeSprite(img); } catch (e) { console.warn('picture', name, e); }
      resolve(entry.ready);
    };
    img.onerror = () => resolve(null);
    img.src = new URL(`../assets/pictures/${name}.svg`, import.meta.url).href;
  });
  sprites.set(name, entry);
  return entry.promise;
}
function stampRing(ctx, src, r, steps = 16) {
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ctx.drawImage(src, Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.drawImage(src, 0, 0);
}
function makeSprite(img) {
  const full = SPRITE + SPRITE_PAD * 2;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = full; return c; };
  const art = mk(), ax = art.getContext('2d');
  ax.drawImage(img, SPRITE_PAD, SPRITE_PAD, SPRITE, SPRITE);
  const tint = (color) => { const c = mk(), x = c.getContext('2d'); x.drawImage(art, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, full, full); return c; };
  const inkSil = tint('#1f2328'), whiteSil = tint('#ffffff');
  // outline-only: ink ring minus the art's own shape
  const ring = mk(), rx = ring.getContext('2d');
  stampRing(rx, inkSil, 5);
  rx.globalCompositeOperation = 'destination-out';
  rx.drawImage(art, 0, 0);
  const halo = mk(), hx = halo.getContext('2d');
  hx.globalAlpha = 0.9;
  stampRing(hx, whiteSil, 12, 20);
  const done = mk(), dx = done.getContext('2d');
  dx.drawImage(halo, 0, 0);
  dx.drawImage(ring, 0, 0);
  dx.drawImage(art, 0, 0);
  return { full: done, outline: ring, halo, size: full };
}
