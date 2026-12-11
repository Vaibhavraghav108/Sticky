// Real pictures from Wikimedia Commons (owner 2026-12-05: "can we render images by googling
// instead of making images by Claude, will it save tokens?"). A lesson asks with
//   photo id=ph1 of="human heart diagram" parts="right atrium,left ventricle,aorta" [title="..."]
// This file searches free picture libraries (no key or account; every file has a clear free
// licence, unlike web image search): Wikimedia Commons, Wikipedia's lead pictures, Openverse and,
// for space topics, NASA (searchAll below). It downloads a ~900 px copy, and asks the model once, with the image, whether
// it really shows the thing and where each part is. Each part becomes a ring and a label drawn
// over the picture, sent to the page as the same 'pic' events a drawn picture uses
// (brain/picture.js), so `show`, glow and pointing work unchanged. The image itself travels as
// one { photo: data URL, credit } event: the renderer puts it in the card (it never passes
// through the SVG sanitizer, which drops <image>).
//
// Cost: one small vision call (Low model) instead of a drawing call that writes a whole SVG.
// Privacy: only the search words (the topic, chosen by the model) go to those libraries; nothing
// from the screen. Settings → Lessons → "Real pictures" turns it off.

const { runModel } = require('./ai');
const { partName } = require('./picture');

// Wikimedia asks automated clients for a descriptive User-Agent. A generic app name only: no
// user or machine details.
const UA = 'StickyTutor/0.1 (desktop teaching app)';
const API = 'https://commons.wikimedia.org/w/api.php';
const THUMB_W = 900;
// Which model finds the parts: Low lessons Haiku (~$0.0004 a photo, usually right, sometimes
// boxes a part's label word too); Medium and High lessons Sonnet (~$0.008, tighter boxes).
// A drawn picture costs ~$0.03 to $0.07. Measured 2026-12-05 on a heart diagram.
const visionTier = (lessonTier) => (lessonTier === 'fast' ? 'fast' : 'smart');
const MAX_TRIES = 3; // vision checks per photo (wrong hits get two more chances, often from another source)
const DIAGRAM_TITLE = /diagram|schematic|cutaway|cross[- ]section|structure|labell?ed/i;
const DIAGRAM_TRIES = 2; // more checks for the diagram search, when the photo search found nothing (I-240)
// "cyclone separator industrial" → "cyclone separator diagram"; null when the words already ask for
// a diagram. Words that ask for a photo's setting are dropped. Pure: photo.test.mjs.
function diagramQuery(query) {
  const q = String(query || '').trim();
  if (!q || /\b(diagram|schematic|cutaway|cross[- ]section|labell?ed)\b/i.test(q)) return null;
  const words = q.split(/\s+/).filter((w) => !/^(industrial|photo|photograph|picture|image|real|close-?up|view)$/i.test(w));
  return words.length ? `${words.join(' ')} diagram` : null;
}

// 'photo id=ph1 of="human heart" parts="aorta,left ventricle"' → { id, query, parts, labels, title } or null
function parsePhotoLine(line) {
  const m = String(line).trim().match(/^\+?\s*(photo|real_picture|realphoto)\b(.*)$/i);
  if (!m) return null;
  const kv = {};
  const re = /(\w+)=("([^"]*)"|'([^']*)'|(\S+))/g;
  let x;
  while ((x = re.exec(m[2]))) kv[x[1].toLowerCase()] = x[3] ?? x[4] ?? x[5];
  const id = String(kv.id || '').replace(/[^\w-]/g, '').slice(0, 24);
  const query = String(kv.of || kv.search || kv.about || kv.query || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!id || query.length < 3) return null;
  const raw = String(kv.parts || '').split(/[,;|]/).map((s) => s.trim()).filter(Boolean);
  const parts = [], labels = {};
  for (const r of raw) {
    const p = partName(r);
    if (p && !parts.includes(p)) { parts.push(p); labels[p] = r.replace(/_/g, ' ').slice(0, 28); }
  }
  return { id, query, parts: parts.slice(0, 8), labels, title: String(kv.title || kv.label || '').slice(0, 80) };
}

// Does a `photo` line fit this lesson? (I-86) Haiku once copied the prompt's heart-diagram example
// into a binary-search lesson: a real heart was searched for, ringed and "pumped" while the
// stickman talked about dictionaries. No AI call: the search words must share a word with what
// the lesson is about (the question, page title and text, the script so far), and some fields
// never get one (their lessons are about ideas, not looks). Words like "diagram" don't count.
const NO_PHOTO_DOMAINS = new Set(['tech', 'maths', 'business', 'law']);
const GENERIC = new Set('diagram diagrams photo photograph picture image illustration drawing schematic chart labeled labelled label simple basic real human anatomy anatomical structure cross section cutaway view inside outside model of the a an and with in on for to how what is are its'.split(' '));
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '').slice(0, 6);
const wordsOf = (t) => (String(t || '').toLowerCase().match(/[a-z]{3,}/g) || []);
function photoFits(spec, { domain = '', context = '' } = {}) {
  if (NO_PHOTO_DOMAINS.has(String(domain))) return { ok: false, why: `no photos for ${domain}` };
  const want = wordsOf(spec?.query).filter((w) => !GENERIC.has(w)).map(stem);
  if (!want.length) return { ok: true };
  const have = new Set(wordsOf(context).map(stem));
  return want.some((w) => have.has(w)) ? { ok: true } : { ok: false, why: `"${spec.query}" is not what the lesson is about` };
}

// A file in another language's version of a diagram (Heart_diagram-fa.svg, …_el.svg) is skipped
// in favour of the English or language-free one.
const LANG_TAIL = /[-_ ]([a-z]{2,3}(?:-[a-z]{2,4})?)\.[a-z]+$/i;
function rankCandidates(list) {
  const scored = [];
  for (const c of list) {
    const ratio = c.h / c.w;
    if (!c.url || c.w < 300 || c.h < 200 || ratio > 1.6 || ratio < 0.4) continue;
    if (!/^image\/(jpeg|png|svg\+xml|webp|tiff)$/.test(c.mime)) continue;
    const name = c.title.replace(/^File:/, '');
    if (/\b(logo|icon|flag|coat of arms|stamp|banknote|coin|seal)\b/i.test(name)) continue;
    let score = -c.index; // Commons search order first
    const lang = name.match(LANG_TAIL)?.[1]?.toLowerCase();
    if (lang && lang !== 'en' && !/^(svg|png|jpg)$/.test(lang)) score -= 40;
    if (lang === 'en' || /\benglish\b/i.test(name)) score += 3;
    if (/diagram|anatomy|labell?ed|schema|cross.?section|cutaway/i.test(name)) score += 2;
    scored.push({ ...c, score });
  }
  return scored.sort((a, b) => b.score - a.score);
}

const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();

async function getJson(url, fetchImpl, ms, what = 'Commons') {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetchImpl(url, { redirect: 'error', headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal: ctl.signal });
    if (!r.ok) throw new Error(`${what} ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

// Commons file pages → candidates (shared by the Commons search and the Wikipedia lead images).
async function commonsFiles(params, { fetchImpl, ms }) {
  const q = new URLSearchParams({
    action: 'query', format: 'json', ...params,
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(THUMB_W),
    iiextmetadatafilter: 'LicenseShortName|Artist|AttributionRequired',
  });
  const d = await getJson(`${API}?${q}`, fetchImpl, ms);
  return Object.values(d?.query?.pages || {}).map((p) => {
    const ii = p.imageinfo?.[0] || {}, m = ii.extmetadata || {};
    return {
      index: p.index ?? 99, title: String(p.title || ''), mime: String(ii.mime || ''),
      url: ii.thumburl || '', w: ii.thumbwidth || ii.width || 0, h: ii.thumbheight || ii.height || 0,
      page: ii.descriptionurl || '', license: strip(m.LicenseShortName?.value), artist: strip(m.Artist?.value).slice(0, 60),
      from: 'Wikimedia Commons',
    };
  });
}

async function searchCommons(query, { fetchImpl = fetch, ms = 7000 } = {}) {
  return commonsFiles({ generator: 'search', gsrnamespace: '6', gsrlimit: '10', gsrsearch: `${query} filetype:bitmap|drawing` }, { fetchImpl, ms });
}

// More free sources, no key or account (owner 2026-12-11: "if we can use any images or drawings
// from the internet that will be great, for free"). Only the search words are sent, as to Commons.
// Google and Bing image search need a paid key and their results carry no licence, so not here.

// Wikipedia: the lead picture of the articles that match, chosen by Wikipedia's editors as the
// one that shows the subject best. pilicense=free keeps to free files, which live on Commons, so
// their author and licence come from Commons like any other Commons file.
async function searchWikipedia(query, { fetchImpl = fetch, ms = 7000 } = {}) {
  const q = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrsearch: query.replace(/\b(diagram|labell?ed|photo)\b/gi, '').trim() || query,
    gsrlimit: '3', prop: 'pageimages', piprop: 'name', pilicense: 'free',
  });
  const d = await getJson(`https://en.wikipedia.org/w/api.php?${q}`, fetchImpl, ms, 'Wikipedia');
  const pages = Object.values(d?.query?.pages || {}).filter((p) => p.pageimage).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  if (!pages.length) return [];
  const order = pages.map((p) => `File:${p.pageimage.replace(/_/g, ' ')}`);
  const files = await commonsFiles({ titles: order.join('|') }, { fetchImpl, ms });
  return files.map((f) => ({ ...f, index: order.indexOf(f.title.replace(/_/g, ' ')) + 1 || 99, from: 'Wikipedia' }));
}

// Openverse (by WordPress, openverse.org): about 800 million free pictures from Flickr, museums
// and others, every one with a Creative Commons licence or public domain. Anonymous use is
// allowed. Its own thumbnail server sends the picture, so no other host is ever contacted.
const ccName = (lic, ver) => (lic === 'cc0' ? 'CC0' : lic === 'pdm' ? 'Public domain' : lic ? `CC ${String(lic).toUpperCase()}${ver ? ` ${ver}` : ''}` : '');
async function searchOpenverse(query, { fetchImpl = fetch, ms = 7000 } = {}) {
  const q = new URLSearchParams({ q: query, page_size: '8', mature: 'false' });
  const d = await getJson(`https://api.openverse.org/v1/images/?${q}`, fetchImpl, ms, 'Openverse');
  return (d?.results || []).map((r, i) => ({
    index: i + 1, title: String(r.title || ''), mime: 'image/jpeg', url: String(r.thumbnail || ''),
    w: r.width || 0, h: r.height || 0, page: r.foreign_landing_url || '',
    license: ccName(r.license, r.license_version), artist: strip(r.creator).slice(0, 60),
    from: `Openverse${r.source ? ` (${String(r.source).replace(/_/g, ' ')})` : ''}`,
    // Its thumbnail proxy sometimes fails (424 on a cyclone diagram, I-240): a picture that comes
    // from Wikimedia is fetched from Wikimedia's own thumbnail server instead. Other hosts: never.
    alt: wikiThumb(r.url, r.width) || undefined,
  }));
}
// "https://upload.wikimedia.org/wikipedia/commons/a/ab/X.png" → its thumbnail at a standard width; null for any
// other address. Pure: photo.test.mjs.
// Wikimedia serves thumbnails only at standard widths and never wider than the file (else 400):
// the largest standard width that fits, 960 at most.
const THUMB_WIDTHS = [960, 500, 330, 250];
function wikiThumb(url, fileWidth = 0) {
  const width = THUMB_WIDTHS.find((w) => !fileWidth || w <= fileWidth) || 250;
  const m = String(url || '').match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/(commons|en)\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)$/);
  if (!m) return null;
  const [, wiki, a, ab, file] = m;
  return `https://upload.wikimedia.org/wikipedia/${wiki}/thumb/${a}/${ab}/${file}/${width}px-${file}${/\.svg$/i.test(file) ? '.png' : ''}`;
}

// NASA's image library: public-domain space pictures, asked only for space topics.
const SPACE = /\b(planets?|mars|jupiter|saturn|venus|mercury|neptune|uranus|pluto|moons?|lunar|sun|solar|stars?|galax(y|ies)|nebula|comets?|asteroids?|rockets?|space|orbit|astronauts?|satellites?|eclipse|black hole|telescope|milky way|iss)\b/i;
async function searchNasa(query, { fetchImpl = fetch, ms = 7000 } = {}) {
  if (!SPACE.test(query)) return [];
  const q = new URLSearchParams({ q: query.replace(/\b(diagram|labell?ed|photo)\b/gi, '').trim() || query, media_type: 'image', page_size: '6' });
  const d = await getJson(`https://images-api.nasa.gov/search?${q}`, fetchImpl, ms, 'NASA');
  return (d?.collection?.items || []).flatMap((it, i) => {
    const data = it.data?.[0] || {};
    // NASA's own pictures are not copyrighted, but the library also hosts third-party ones
    // (https://www.nasa.gov/nasa-brand-center/images-and-media/): those say so in their
    // description or credit, and are skipped. Requiring the words "public domain" instead left
    // almost nothing (measured 2026-12-11).
    const rights = `${data.description || ''} ${data.photographer || ''} ${data.secondary_creator || ''}`;
    if (/copyright|©|all rights reserved|courtesy of|used with permission|getty|reuters|associated press|\bAP photo/i.test(rights)) return [];
    const imgs = (it.links || []).filter((l) => l.render === 'image' && l.width && l.height);
    // The picture closest to 900 px wide that is not the (often huge) original.
    const l = imgs.filter((x) => x.rel !== 'canonical').sort((a, b) => Math.abs(a.width - THUMB_W) - Math.abs(b.width - THUMB_W))[0] || {};
    return {
      index: i + 1, title: String(data.title || ''), mime: 'image/jpeg', url: String(l.href || ''), w: l.width || 0, h: l.height || 0,
      page: data.nasa_id ? `https://images.nasa.gov/details/${data.nasa_id}` : '', license: 'Public domain (NASA)',
      artist: strip(data.secondary_creator || data.center || 'NASA').slice(0, 60), from: 'NASA',
    };
  });
}

// One file name per picture, so the Wikipedia lead image already found on Commons is tried once.
const fileKey = (c) => (c.from === 'Wikimedia Commons' || c.from === 'Wikipedia' ? c.title.replace(/^File:/, '').toLowerCase().replace(/_/g, ' ') : c.url);

// All sources at once, then the order the pictures are tried in: Commons first (best for
// labelled diagrams), then Wikipedia's lead picture, Openverse, NASA for space topics, then the
// second hit of each. A failed source costs nothing. Openverse's free API can be slow (16 s and a
// 504 measured 2026-12-11), so once the others have answered it gets `grace` ms (1 s) more, or its own
// full time only when they found nothing. Returns { cands, why }.
async function searchAll(query, { fetchImpl = fetch, grace = 1000 } = {}) {
  const settle = (p) => p.then((hits) => ({ status: 'fulfilled', value: rankCandidates(hits) }), (reason) => ({ status: 'rejected', reason }));
  const core = Promise.all([searchCommons, searchWikipedia, searchNasa].map((f) => settle(f(query, { fetchImpl }))));
  const ov = settle(searchOpenverse(query, { fetchImpl, ms: 8000 }));
  const [commons, wiki, nasa] = await core;
  const coreFound = [commons, wiki, nasa].some((g) => g.status === 'fulfilled' && g.value.length);
  const late = { status: 'rejected', reason: new Error('Openverse too slow') };
  const openverse = coreFound ? await Promise.race([ov, new Promise((r) => setTimeout(() => r(late), grace))]) : await ov;
  const got = SPACE.test(query) ? [commons, nasa, wiki, openverse] : [commons, wiki, openverse, nasa];
  const lists = got.map((g) => (g.status === 'fulfilled' ? g.value : []));
  const cands = [], seen = new Set();
  for (let round = 0; round < 3; round++) {
    for (const l of lists) {
      const c = l[round];
      if (!c || seen.has(fileKey(c))) continue;
      seen.add(fileKey(c));
      cands.push(c);
    }
  }
  const errs = got.filter((g) => g.status === 'rejected').map((g) => g.reason?.message);
  return { cands, why: cands.length ? null : errs.length ? `search: ${errs.join('; ')}` : 'search: nothing found' };
}

// Only these image servers are downloaded from: Wikimedia's, Openverse's thumbnail proxy and NASA's.
const IMAGE_HOSTS = /^https:\/\/((upload|thumb)\.wikimedia\.org\/|api\.openverse\.org\/v1\/images\/[\w-]+\/thumb\/|images-assets\.nasa\.gov\/)/;

async function download(url, { fetchImpl = fetch, ms = 9000, maxBytes = 3e6 } = {}) {
  if (!IMAGE_HOSTS.test(url)) throw new Error('not a known image server');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetchImpl(url, { redirect: 'error', headers: { 'User-Agent': UA }, signal: ctl.signal });
    if (!r.ok) throw new Error(`image ${r.status}`);
    if (r.url && !IMAGE_HOSTS.test(r.url)) throw new Error('redirected off a known image server');
    const type = String(r.headers.get('content-type') || '').split(';')[0];
    const mediaType = /^image\/(jpeg|png|webp)$/.test(type) ? type : null;
    if (!mediaType) throw new Error(`image type ${type}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('image too big');
    // The real size from the file: Commons rounds thumbnail widths up (asked 900, sent 960), and
    // the part boxes must be in the picture's own pixels.
    const size = imageSize(buf);
    if (!size) throw new Error('unreadable image');
    return { mediaType, data: buf.toString('base64'), ...size };
  } finally { clearTimeout(t); }
}

// A diagram with a see-through background (most Commons SVGs, sent as PNG) reaches the model on
// black, which hides its black label words and leader lines: the very things that say where
// each part is. The model gets a copy on white (the page shows the original on its paper).
// Needs Electron's nativeImage (the main process); plain Node (tests) sends it as it is.
function onWhite(img) {
  if (img.mediaType !== 'image/png') return img;
  let ni;
  try { ni = require('electron').nativeImage; } catch { /* plain Node (tests): no nativeImage, the PNG is sent as it is */ }
  if (!ni?.createFromBuffer) return img;
  const im = ni.createFromBuffer(Buffer.from(img.data, 'base64'));
  const { width: w, height: h } = im.getSize();
  if (!w || !h) return img;
  const px = im.toBitmap(); // BGRA, alpha premultiplied (Chromium's bitmap)
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a === 255) continue;
    px[i] = Math.min(255, px[i] + 255 - a); px[i + 1] = Math.min(255, px[i + 1] + 255 - a); px[i + 2] = Math.min(255, px[i + 2] + 255 - a); px[i + 3] = 255;
  }
  const out = ni.createFromBitmap(px, { width: w, height: h }).toJPEG(88);
  return { ...img, mediaType: 'image/jpeg', data: out.toString('base64') };
}

// Width and height from a PNG, JPEG or WebP header (null if it can't tell).
function imageSize(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const k = b.toString('ascii', 12, 16);
    if (k === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (k === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (k === 'VP8L') { const n = b.readUInt32LE(21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
  }
  return null;
}

const VISION_SYSTEM = `You check pictures for a teaching app and find parts in them.
You get ONE picture, its size in pixels, a topic and a list of part names.
First line: YES if the picture clearly shows the topic (the real thing, or a clear diagram or cutaway of it) and any words printed on it are English; otherwise NO and a few words why. The topic must be the MAIN SUBJECT, big and clearly recognisable: a building, a factory, a site, a street or a landscape where the thing might be somewhere is NO (I-240). A map, a chart, a page of text, a different thing (a furnace or a chimney is not a separator), a picture where the topic is tiny, or a crowded poster with many small words (it is shown small, about 470 px wide): NO.
After YES, one line per part you can see: name x0,y0,x1,y1
= a tight box around that part ITSELF in pixels of the picture, not around its printed label word. In a labelled diagram, read the label, follow its leader line to its end, and box the shape the line ends on. A box never includes printed words. Use the part names exactly as given. Leave out parts that are not visible. Nothing else.`;

// "YES\naorta 410,40,520,180\n…" → { ok, why, boxes: { part: [x0,y0,x1,y1] } } (clamped to the picture)
function parseVision(text, parts, w, h) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const first = lines.findIndex((l) => /^(yes|no)\b/i.test(l.replace(/^[*#\s]+/, '')));
  if (first < 0 || /^no\b/i.test(lines[first].replace(/^[*#\s]+/, ''))) return { ok: false, why: (lines[first] || lines[0] || '').slice(0, 80), boxes: {} };
  const boxes = {};
  for (const l of lines.slice(first + 1)) {
    const m = l.replace(/^[-*\s]+/, '').match(/^(.+?)\s*[:=]?\s*\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?\s*$/);
    if (!m) continue;
    const name = partName(m[1]);
    const part = parts.find((p) => p === name) || parts.find((p) => p.startsWith(name) || name.startsWith(p));
    if (!part || boxes[part]) continue;
    let [x0, y0, x1, y1] = m.slice(2).map(Number);
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    x0 = Math.max(0, Math.min(w, x0)); x1 = Math.max(0, Math.min(w, x1));
    y0 = Math.max(0, Math.min(h, y0)); y1 = Math.max(0, Math.min(h, y1));
    if (x1 - x0 < 4 || y1 - y0 < 4) continue;
    boxes[part] = [x0, y0, x1, y1].map(Math.round);
  }
  return { ok: true, boxes };
}

const escXml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// One part: a hand-drawn ring around its box and its name beside it (white halo, so it reads on
// any picture). The ring is a path, so `show` draws it on like a pen stroke.
function partSvg(part, label, [x0, y0, x1, y1], w, h) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const rx = Math.max(14, (x1 - x0) / 2 * 1.1 + 6), ry = Math.max(14, (y1 - y0) / 2 * 1.1 + 6);
  // A slightly wobbly loop that overshoots its start, like a circle drawn by hand.
  const pts = [];
  for (let i = 0; i <= 26; i++) {
    const a = -Math.PI / 2 + (i / 24) * Math.PI * 2;
    const wob = 1 + 0.04 * Math.sin(i * 1.7 + part.length);
    pts.push(`${(cx + Math.cos(a) * rx * wob).toFixed(1)},${(cy + Math.sin(a) * ry * wob).toFixed(1)}`);
  }
  const fs = Math.round(Math.max(16, Math.min(30, w / 30)));
  const sw = Math.max(3, w / 220).toFixed(1);
  // Label above the ring, or below it when there is no room above.
  const above = cy - ry - fs * 0.5 > fs;
  const ty = above ? cy - ry - fs * 0.35 : Math.min(h - 4, cy + ry + fs * 1.05);
  const tw = label.length * fs * 0.5;
  const tx = Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, cx));
  return `<g id="${part}"><path d="M${pts.join(' L')}" fill="none" stroke="#e8590c" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<text x="${tx.toFixed(0)}" y="${ty.toFixed(0)}" text-anchor="middle" font-family="Patrick Hand, Comic Sans MS, cursive" font-size="${fs}" fill="#1f2328" stroke="#ffffff" stroke-width="${(fs / 4).toFixed(1)}" paint-order="stroke" stroke-linejoin="round">${escXml(label)}</text></g>`;
}

// Session memory: the same photo again (a replayed or repeated lesson) costs nothing.
const memo = new Map();

// Finds, checks and sends one photo. emit({ type:'pic', pic, head, parts, title } |
// { photo, credit } | { part, svg } | { done, ok }). Returns { cancel, done: Promise<result> }.
function findPhoto(spec, { cwd, emit, isCancelled, fetchImpl = fetch, tier = 'fast', modelImpl = runModel } = {}) {
  const t0 = Date.now();
  let cancelled = false, run = null;
  const dead = () => cancelled || isCancelled?.();
  const send = (ev) => { if (!dead()) emit({ type: 'pic', pic: spec.id, ...ev }); };
  const key = `${spec.query.toLowerCase()}|${spec.parts.join(',')}`;
  const result = { ok: false, pieces: [], tries: 0, costUsd: 0, ms: 0, source: null, why: null };

  const done = (async () => {
    let found = memo.get(key);
    // The search words, then (I-240) the same thing as a diagram: free libraries hold few clear
    // photos of a machine or device (a "cyclone separator" search gave a chimney and a 1930s
    // machine shop), but many labelled diagrams, which teach it better. The diagram search gets
    // DIAGRAM_TRIES more checks, only when nothing fitted, and never re-checks a picture.
    const queries = [[spec.query, MAX_TRIES]];
    const dq = diagramQuery(spec.query);
    if (dq) queries.push([dq, DIAGRAM_TRIES]);
    const tried = new Set();
    for (const [query, limit] of queries) {
      if (found || dead()) break;
      const { cands, why } = await searchAll(query, { fetchImpl });
      if (why && !result.why) result.why = why;
      // In the diagram pass a picture titled as a diagram goes first (the search also returns the
      // same Wikipedia lead photos again).
      const fresh = cands.filter((x) => !tried.has(x.url));
      if (query !== spec.query) fresh.sort((a, b) => DIAGRAM_TITLE.test(b.title || '') - DIAGRAM_TITLE.test(a.title || ''));
      for (const c of fresh.slice(0, limit)) {
        tried.add(c.url);
        if (dead()) break;
        let img;
        try { img = await download(c.url, { fetchImpl }); } catch (e) {
          try { if (!c.alt) throw e; img = await download(c.alt, { fetchImpl }); } catch (e2) { result.why = `download: ${e2.message}`; continue; }
        }
        result.tries++;
        const user = `Picture: ${img.w} x ${img.h} pixels.\nTopic: ${spec.query}\nParts: ${spec.parts.map((p) => spec.labels[p] || p).join(', ')}`;
        let text = '';
        run = modelImpl({ system: VISION_SYSTEM, user, tier: visionTier(tier), cwd, images: [onWhite(img)], cacheTtl: '5m', onText: (t) => { text += t; } });
        const res = await run.done;
        run = null;
        result.costUsd += res.costUsd || 0;
        result.model = res.model;
        if (!res.ok) { result.why = `vision: ${res.error}`; continue; }
        const v = parseVision(text, spec.parts, img.w, img.h);
        if (!v.ok) { result.why = `not it: ${v.why}`; continue; }
        found = { c, img, boxes: v.boxes };
        memo.set(key, found);
        break;
      }
    }
    if (!found || dead()) { result.ms = Date.now() - t0; return result; }
    const { c, img, boxes } = found;
    const parts = spec.parts.filter((p) => boxes[p]);
    const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${img.w} ${img.h}">`;
    const credit = [c.artist, c.license, c.from || 'Wikimedia Commons'].filter(Boolean).join(' · ');
    const pieces = [{ photo: `data:${img.mediaType};base64,${img.data}`, credit }];
    for (const p of parts) pieces.push({ part: p, svg: partSvg(p, spec.labels[p] || p.replace(/_/g, ' '), boxes[p], img.w, img.h) });
    // Part boxes and size in picture px too: a kit lesson's K.photo rings parts on its own canvas.
    const partBoxes = Object.fromEntries(parts.map((p) => [p, boxes[p]]));
    send({ head, parts, title: spec.title, boxes: partBoxes, w: img.w, h: img.h });
    for (const piece of pieces) send(piece);
    Object.assign(result, { ok: true, head, parts, pieces, boxes: partBoxes, w: img.w, h: img.h, source: c.page || c.title, ms: Date.now() - t0 });
    return result;
  })().catch((e) => { result.why = e.message; result.ms = Date.now() - t0; return result; });

  return { cancel: () => { cancelled = true; run?.cancel(); }, done };
}

module.exports = { wikiThumb, diagramQuery, searchAll, download, imageSize, parsePhotoLine, photoFits, findPhoto, rankCandidates, parseVision, partSvg };
