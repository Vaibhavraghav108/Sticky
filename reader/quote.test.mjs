// Pure-Node self-check for the quote matcher: node reader/quote.test.mjs
import assert from 'node:assert/strict';
import { buildIndex, matchQuote, searchPages, pageOrder, normQuote, unionRect } from './quote.js';

// A fake page: each line is a few items with boxes (10 px per char, 14 px lines).
function fakePage(lines) {
  const items = [];
  lines.forEach((line, li) => {
    let x = 50;
    const parts = line.split(/(?<= )/); // keep trailing spaces on each piece
    parts.forEach((p, pi) => {
      items.push({ str: p, hasEOL: pi === parts.length - 1, rect: { x, y: 100 + li * 20, w: p.length * 10, h: 14 } });
      x += p.length * 10;
    });
  });
  return buildIndex(items);
}

const p1 = fakePage([
  'The Domain Name System turns names into numbers.',
  'When you type google.com, your laptop asks a “resolver” for the',
  'address. The resolver is like a post office clerk, and the inter-',
  'net is a big city of addresses.',
]);
const p2 = fakePage([
  'Recursion means a function calls itself.',
  'Each call waits for the smaller call to finish.',
]);

// exact, with different case and spacing
let m = matchQuote('the DOMAIN name   system turns names', p1);
assert.equal(m.kind, 'exact');
assert.equal(m.rects.length, 1);
assert.equal(m.rects[0].x, 50);
assert.ok(m.rects[0].w > 0 && m.rects[0].w < 48 * 10);

// partial item: rect is a fraction of the item, not the whole item
m = matchQuote('turns names into numbers', p1);
assert.equal(m.kind, 'exact');
assert.ok(m.rects[0].x > 50);

// curly quotes in the page, straight quotes in the quote
m = matchQuote('asks a "resolver" for the address', p1);
assert.equal(m.kind, 'exact');
assert.equal(m.rects.length, 2, 'spans two lines'); // line 2 and the start of line 3
assert.ok(m.rects[1].y > m.rects[0].y);

// hyphenated line break: "inter-" + "net" is one word
m = matchQuote('the internet is a big city', p1);
assert.ok(m && m.kind === 'exact', `got ${m && m.kind}`);

// compact match survives a stray space the model added
m = matchQuote('Domain Name Sys tem', p1);
assert.equal(m.kind, 'compact');

// fuzzy: one word changed
m = matchQuote('the resolver is like a post office worker and the', p1);
assert.equal(m.kind, 'fuzzy');
assert.ok(m.score >= 0.7 && m.score < 1);

// not on the page at all
assert.equal(matchQuote('photosynthesis happens in leaves', p1), null);
assert.equal(matchQuote('hi', p1), null);
assert.equal(matchQuote('Domain Name Sys tem', p1, { fuzzy: false }).kind, 'compact');

// search order: given page first, then neighbours, then all
const pages = { 1: p1, 2: p2 };
let r = searchPages('a function calls itself', (n) => pages[n], 2, 1);
assert.equal(r.page, 2);
r = searchPages('turns names into numbers', (n) => pages[n], 2, 2);
assert.equal(r.page, 1);
r = searchPages('each call waits for the smaller call to end', (n) => pages[n], 2, 1); // fuzzy, other page
assert.equal(r.page, 2);
assert.equal(searchPages('nothing like this here', (n) => pages[n], 2, 1), null);
assert.deepEqual(pageOrder(3, 5), [3, 4, 2, 5, 1]);
assert.deepEqual(pageOrder(1, 3), [1, 2, 3]);

// helpers
assert.equal(normQuote('  “Hello,”   World… '), 'hello," world');
const u = unionRect([{ x: 0, y: 0, w: 10, h: 5 }, { x: 5, y: 10, w: 20, h: 5 }]);
assert.deepEqual(u, { x: 0, y: 0, w: 25, h: 15 });

console.log('quote.test.mjs: all checks passed');
