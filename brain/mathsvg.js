// Maths formulas for kit lessons (K.math): TeX in, a self-contained SVG out (2026-12-09).
// MathJax runs here in the main process, not in the kit card: the card has no network or file
// access (kitcard.html) and gets the finished picture as data, like a photo. MathJax's SVG output
// draws every glyph as a path, so the picture needs no fonts and draws straight onto the canvas.
// Loaded on first use (about 120 ms), then a formula takes a few milliseconds; results are cached.
'use strict';

let doc = null, adaptor = null;
const cache = new Map();
const MAX_TEX = 400;

function load() {
  if (doc) return;
  const { mathjax } = require('mathjax-full/js/mathjax.js');
  const { TeX } = require('mathjax-full/js/input/tex.js');
  const { SVG } = require('mathjax-full/js/output/svg.js');
  const { liteAdaptor } = require('mathjax-full/js/adaptors/liteAdaptor.js');
  const { RegisterHTMLHandler } = require('mathjax-full/js/handlers/html.js');
  // Base maths plus colour (\color to highlight a part) and AMS (aligned, cases); no packages that
  // load files or define macros that run for long.
  require('mathjax-full/js/input/tex/base/BaseConfiguration.js');
  require('mathjax-full/js/input/tex/ams/AmsConfiguration.js');
  require('mathjax-full/js/input/tex/color/ColorConfiguration.js');
  require('mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js');
  adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  doc = mathjax.document('', {
    InputJax: new TeX({ packages: ['base', 'ams', 'color'], formatError: (jax, err) => { throw err; } }),
    OutputJax: new SVG({ fontCache: 'none' })
  });
}

// tex → { svg, w, h } (w and h in em; the card scales them to its font size) or { error }.
function render(tex) {
  const t = String(tex || '').trim().slice(0, MAX_TEX);
  if (!t) return { error: 'empty formula' };
  if (cache.has(t)) return cache.get(t);
  let out;
  try {
    load();
    const node = doc.convert(t, { display: true });
    let svg = adaptor.innerHTML(node);
    const vb = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg);
    if (!vb || /data-mjx-error|<merror/.test(svg)) throw new Error('could not read the formula');
    const w = Number(vb[3]) / 1000, h = Number(vb[4]) / 1000;
    // Fixed size attributes (the card sets the real size when it draws) and no CSS.
    svg = svg.replace(/ style="[^"]*"/, '').replace(/ width="[^"]*"/, ` width="${(w * 100).toFixed(1)}"`).replace(/ height="[^"]*"/, ` height="${(h * 100).toFixed(1)}"`);
    out = { svg, w, h };
  } catch (e) {
    out = { error: String(e?.message || e).slice(0, 160) };
  }
  if (cache.size > 300) cache.clear();
  cache.set(t, out);
  return out;
}

module.exports = { render };
