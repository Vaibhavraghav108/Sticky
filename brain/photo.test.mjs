// node --test brain/photo.test.mjs   (no network, no AI: fetch and the model are stand-ins)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
const { parsePhotoLine, photoFits, rankCandidates, parseVision, partSvg, imageSize, findPhoto, searchAll } = createRequire(import.meta.url)('./photo.js');

// A real (tiny) PNG of w x h, so imageSize reads a true header.
function png(w, h) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('a photo line gives id, search words, part names and their labels', () => {
  const s = parsePhotoLine('+photo id=ph1 of="human heart diagram" parts="Right atrium, aorta,aorta" title="The heart"');
  assert.equal(s.id, 'ph1');
  assert.equal(s.query, 'human heart diagram');
  assert.deepEqual(s.parts, ['right_atrium', 'aorta']);
  assert.equal(s.labels.right_atrium, 'Right atrium');
  assert.equal(parsePhotoLine('photo id=x'), null, 'no search words');
  assert.equal(parsePhotoLine('picture id=p about="x"'), null);
});

test('ranking skips other-language copies, logos and odd shapes', () => {
  const c = (index, title, w = 900, h = 700, mime = 'image/svg+xml') => ({ index, title, w, h, mime, url: 'https://upload.wikimedia.org/x.png' });
  const r = rankCandidates([c(1, 'File:Heart diagram-fa.svg'), c(2, 'File:Heart diagram-en.svg'), c(3, 'File:Heart logo.png'), c(4, 'File:Heart strip.png', 900, 100), c(5, 'File:Heart.jpg', 900, 700, 'image/jpeg')]);
  assert.deepEqual(r.map((x) => x.title), ['File:Heart diagram-en.svg', 'File:Heart.jpg', 'File:Heart diagram-fa.svg']);
});

test('the vision reply: NO is a miss; boxes are matched to parts and kept inside the picture', () => {
  assert.equal(parseVision('NO it is a map', ['a'], 100, 100).ok, false);
  const v = parseVision('YES\n- Aorta: 10,20,60,80\nleft ventricle 50, 50, 400, 90\nseptum 1,2,3,4\nnonsense', ['aorta', 'left_ventricle', 'septum'], 300, 200);
  assert.ok(v.ok);
  assert.deepEqual(v.boxes.aorta, [10, 20, 60, 80]);
  assert.deepEqual(v.boxes.left_ventricle, [50, 50, 300, 90], 'clamped to the width');
  assert.equal(v.boxes.septum, undefined, 'too small to ring');
});

test('a part is a ring path and an escaped label inside the picture', () => {
  const svg = partSvg('aorta', 'A<b>"x"', [0, 0, 40, 30], 400, 300);
  assert.match(svg, /^<g id="aorta"><path d="M/);
  assert.match(svg, /A&lt;b&gt;&quot;x&quot;/);
  const x = Number(svg.match(/<text x="(\d+)"/)[1]);
  assert.ok(x >= 0 && x <= 400);
});

test('image size comes from the file header (PNG and JPEG)', () => {
  assert.deepEqual(imageSize(png(37, 21)), { w: 37, h: 21 });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 50, 0, 80, 3, 0, 0, 0, 0]);
  assert.deepEqual(imageSize(jpeg), { w: 80, h: 50 });
  assert.equal(imageSize(Buffer.from('not an image at all, really')), null);
});

// A stand-in for Commons: one search answer and its images.
function fakeFetch(files) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    if (url.startsWith('https://commons.wikimedia.org/w/api.php')) {
      const pages = Object.fromEntries(files.map((f, i) => [i, { index: i + 1, title: f.title, imageinfo: [{ mime: 'image/png', thumburl: f.url, thumbwidth: 900, thumbheight: 600, descriptionurl: `https://commons.wikimedia.org/wiki/${f.title}`, extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<a href="x">Some One</a>' } } }] }]));
      return { ok: true, json: async () => ({ query: { pages } }) };
    }
    const b = png(960, 640);
    return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  };
  fn.calls = calls;
  return fn;
}
const fakeModel = (replies) => {
  const seen = [];
  const fn = ({ user, images, onText }) => { seen.push({ user, images }); const t = replies.shift(); return { cancel() {}, done: Promise.resolve().then(() => { onText(t); return { ok: true, costUsd: 0.001 }; }) }; };
  fn.seen = seen;
  return fn;
};

test('findPhoto: a wrong first picture gets one more try; the found one becomes picture events', async () => {
  const fetchImpl = fakeFetch([{ title: 'File:Cat.png', url: 'https://upload.wikimedia.org/a.png' }, { title: 'File:Heart diagram-en.png', url: 'https://upload.wikimedia.org/b.png' }]);
  const modelImpl = fakeModel(['YES\naorta 100,100,300,300', 'NO a cat']);
  const evs = [];
  const spec = parsePhotoLine('photo id=ph9 of="heart diagram zz" parts="aorta,valve"');
  const r = await findPhoto(spec, { emit: (e) => evs.push(e), fetchImpl, modelImpl }).done;
  assert.ok(r.ok);
  assert.equal(r.tries, 1, 'the -en diagram ranks first and is right');
  assert.match(modelImpl.seen[0].user, /960 x 640 pixels/, 'the real size from the file, not the API\'s');
  assert.deepEqual(r.parts, ['aorta'], 'a part not found is left out');
  const head = evs.find((e) => e.head);
  assert.match(head.head, /viewBox="0 0 960 640"/);
  const ph = evs.find((e) => e.photo);
  assert.match(ph.photo, /^data:image\/png;base64,/);
  assert.equal(ph.credit, 'Some One · CC BY-SA 4.0 · Wikimedia Commons');
  assert.ok(evs.some((e) => e.part === 'aorta' && /<g id="aorta">/.test(e.svg)));
  assert.ok(evs.every((e) => e.type === 'pic' && e.pic === 'ph9'));
});

test('findPhoto: nothing fitting means no events and a reason', async () => {
  const fetchImpl = fakeFetch([{ title: 'File:A.png', url: 'https://upload.wikimedia.org/a.png' }, { title: 'File:B.png', url: 'https://upload.wikimedia.org/b.png' }]);
  const evs = [];
  const r = await findPhoto(parsePhotoLine('photo id=p of="nothing like it qq" parts="x"'), { emit: (e) => evs.push(e), fetchImpl, modelImpl: fakeModel(['NO', 'NO a chart']) }).done;
  assert.equal(r.ok, false);
  assert.equal(r.tries, 2);
  assert.match(r.why, /not it/);
  assert.equal(evs.length, 0);
});

test('only known image servers are downloaded', async () => {
  const fetchImpl = fakeFetch([{ title: 'File:A.png', url: 'https://evil.example/a.png' }]);
  const r = await findPhoto(parsePhotoLine('photo id=p of="anything here ww"'), { emit() {}, fetchImpl, modelImpl: fakeModel(['YES']) }).done;
  assert.equal(r.ok, false);
  assert.match(r.why, /not a known image server/);
  assert.equal(fetchImpl.calls.filter((u) => u.includes('evil')).length, 0);
});

// I-86: Haiku copied the prompt's heart-photo example into a binary-search lesson.
test('a photo must be about the lesson: shared words, and never for ideas-only fields', () => {
  const heart = parsePhotoLine('photo id=ph1 of="human heart diagram" parts="right_atrium,aorta"');
  assert.equal(photoFits(heart, { domain: 'science', context: 'How does a binary search work? title text="4. A real example: a dictionary"' }).ok, false);
  assert.equal(photoFits(heart, { domain: 'health', context: 'Explain how the heart pumps blood' }).ok, true);
  assert.equal(photoFits(heart, { domain: 'tech', context: 'the heart of the algorithm' }).ok, false);
  assert.equal(photoFits(parsePhotoLine('photo id=ph1 of="plant cell diagram"'), { domain: 'science', context: 'how do cells divide?' }).ok, true);
  // Only generic words: nothing to judge by, so it is allowed.
  assert.equal(photoFits(parsePhotoLine('photo id=ph1 of="labelled diagram"'), { domain: 'science', context: 'volcanoes' }).ok, true);
});

// Owner 2026-12-11: free pictures from more of the web. Each source is a stand-in here.
function multiFetch({ commons = [], wikiImage = null, openverse = [], nasa = [], fail = [] } = {}) {
  const calls = [];
  const json = (d) => ({ ok: true, json: async () => d });
  const fn = async (url) => {
    calls.push(url);
    if (fail.some((f) => url.includes(f))) return { ok: false, status: 503 };
    if (url.startsWith('https://en.wikipedia.org/')) return json({ query: { pages: wikiImage ? { 1: { index: 1, title: 'Heart', pageimage: wikiImage } } : {} } });
    if (url.startsWith('https://commons.wikimedia.org/')) {
      const titles = new URL(url).searchParams.get('titles');
      const list = titles ? titles.split('|').map((t) => ({ title: t, url: `https://upload.wikimedia.org/${t}` })) : commons;
      return json({ query: { pages: Object.fromEntries(list.map((f, i) => [i, { index: i + 1, title: f.title, imageinfo: [{ mime: 'image/png', thumburl: f.url, thumbwidth: 900, thumbheight: 600, extmetadata: {} }] }])) } });
    }
    if (url.startsWith('https://api.openverse.org/v1/images/?')) return json({ results: openverse.map((o) => ({ title: o, thumbnail: `https://api.openverse.org/v1/images/${o}/thumb/`, width: 1000, height: 700, license: 'by', license_version: '2.0', creator: 'Flickr Person', source: 'flickr' })) });
    if (url.startsWith('https://images-api.nasa.gov/')) return json({ collection: { items: nasa.map((n) => ({ data: [{ title: n, nasa_id: n, description: n.includes('third-party') ? 'Copyright by photographer' : 'This image is in the public domain.' }], links: [{ href: `https://images-assets.nasa.gov/image/${n}/${n}~small.jpg`, render: 'image', rel: 'alternate', width: 640, height: 480 }] })) } });
    const b = png(960, 640);
    return { ok: true, url, headers: { get: () => 'image/png' }, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  };
  fn.calls = calls;
  return fn;
}

test('searchAll: Commons, Wikipedia, Openverse, then second hits; the same Commons file only once', async () => {
  const fetchImpl = multiFetch({ commons: [{ title: 'File:Heart a.png', url: 'https://upload.wikimedia.org/a.png' }, { title: 'File:Heart b.png', url: 'https://upload.wikimedia.org/b.png' }], wikiImage: 'Heart_a.png', openverse: ['ov1', 'ov2'] });
  const { cands } = await searchAll('human heart', { fetchImpl });
  assert.deepEqual(cands.map((c) => c.from), ['Wikimedia Commons', 'Openverse (flickr)', 'Wikimedia Commons', 'Openverse (flickr)'], 'the Wikipedia lead picture was Commons\' first hit');
  assert.equal(fetchImpl.calls.filter((u) => u.includes('nasa')).length, 0, 'NASA only for space topics');
});

test('searchAll: NASA comes second for space; a failing source is skipped', async () => {
  const fetchImpl = multiFetch({ commons: [{ title: 'File:Saturn.png', url: 'https://upload.wikimedia.org/s.png' }], nasa: ['third-party', 'PIA1'], fail: ['openverse'] });
  const { cands } = await searchAll('saturn rings', { fetchImpl });
  assert.deepEqual(cands.map((c) => c.from), ['Wikimedia Commons', 'NASA']);
  const none = await searchAll('zz qq', { fetchImpl: multiFetch({ fail: ['wikimedia', 'wikipedia', 'openverse'] }) });
  assert.match(none.why, /search: Commons 503/);
});

test('findPhoto: an Openverse picture is credited to its author, licence and source', async () => {
  const fetchImpl = multiFetch({ openverse: ['ov1'] });
  const evs = [];
  const r = await findPhoto(parsePhotoLine('photo id=ph2 of="volcano cross section xx" parts="crater"'), { emit: (e) => evs.push(e), fetchImpl, modelImpl: fakeModel(['YES\ncrater 100,100,300,300']) }).done;
  assert.ok(r.ok, r.why);
  assert.equal(evs.find((e) => e.photo).credit, 'Flickr Person · CC BY 2.0 · Openverse (flickr)');
});

test('diagramQuery: a second search for a diagram when no photo fits (I-240)', () => {
  const { diagramQuery } = createRequire(import.meta.url)('./photo.js');
  assert.equal(diagramQuery('cyclone separator industrial'), 'cyclone separator diagram');
  assert.equal(diagramQuery('human heart'), 'human heart diagram');
  assert.equal(diagramQuery('heart diagram zz'), null);
  assert.equal(diagramQuery('jet engine cutaway'), null);
  assert.equal(diagramQuery(''), null);
});

test('findPhoto: no photo fits, the diagram search finds one (I-240)', async () => {
  const urls = [];
  const fetchImpl = async (url, opts) => {
    if (/commons|wikipedia|openverse|nasa/.test(String(url)) && !/upload\.wikimedia/.test(String(url))) urls.push(String(url));
    return fakeFetch(/diagram/.test(decodeURIComponent(String(url)))
      ? [{ title: 'File:Cyclone diagram-en.png', url: 'https://upload.wikimedia.org/d.png' }]
      : [{ title: 'File:Chimney.jpg', url: 'https://upload.wikimedia.org/c.png' }])(url, opts);
  };
  const r = await findPhoto(parsePhotoLine('photo id=p of="cyclone separator industrial" parts="cone"'), { emit() {}, fetchImpl, modelImpl: fakeModel(['NO a chimney', 'YES\ncone 10,10,50,50']) }).done;
  assert.ok(r.ok, r.why);
  assert.equal(r.tries, 2, 'the chimney, then the diagram');
  assert.ok(urls.some((u) => /diagram/.test(decodeURIComponent(u))), 'a diagram search was made');
});

test('wikiThumb: an Openverse picture from Wikimedia has a Wikimedia thumbnail to fall back on (I-240)', () => {
  const { wikiThumb } = createRequire(import.meta.url)('./photo.js');
  assert.equal(wikiThumb('https://upload.wikimedia.org/wikipedia/commons/a/ab/Cyclone.png', 2000), 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Cyclone.png/960px-Cyclone.png');
  assert.match(wikiThumb('https://upload.wikimedia.org/wikipedia/commons/a/ab/Cyclone.png', 660), /\/500px-Cyclone\.png$/, 'never wider than the file');
  assert.equal(wikiThumb('https://upload.wikimedia.org/wikipedia/commons/a/ab/C.svg'), 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/C.svg/960px-C.svg.png');
  assert.equal(wikiThumb('https://live.staticflickr.com/1/2.jpg'), null);
});
