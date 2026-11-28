// Recipes: named combinations of existing actions, kept as DATA (data/recipes.txt).
// Claude writes one line (`battle a=north b=south`); this file turns it into the
// recipe's script lines with the params filled in. It knows nothing about any topic:
// battles, trades and journeys live only in the data file. See its header for the format.

import { parseLine } from './lineformat.js';

const TOKEN = /("(?:[^"\\]|\\.)*"|\S)+/g;

// "recipe battle a|who b|at alabel={a} n=5" → { name, params: [{ names, def }] }
function parseHeader(line) {
  const toks = line.match(TOKEN) || [];
  const name = toks[1]?.toLowerCase();
  const params = toks.slice(2).map((t) => {
    const eq = t.indexOf('=');
    const names = (eq < 0 ? t : t.slice(0, eq)).toLowerCase().split('|').filter(Boolean);
    let def = eq < 0 ? null : t.slice(eq + 1);
    if (def && def.startsWith('"') && def.endsWith('"')) def = def.slice(1, -1);
    return { names, def };
  });
  return { name, params };
}

export function parseRecipes(text) {
  const out = new Map();
  let cur = null;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (/^recipe\s/i.test(line)) {
      cur = { ...parseHeader(line), desc: '', lines: [] };
      if (cur.name && /^[a-z_]+$/.test(cur.name)) out.set(cur.name, cur);
      else cur = null;
    } else if (cur && line.startsWith('|')) {
      cur.desc = line.slice(1).trim();
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  return out;
}

// "a,b,c" | "a=1; b=2" → items (split on ; when there is one, else on commas).
const listOf = (v) => String(v ?? '').split(String(v ?? '').includes(';') ? ';' : ',').map((s) => s.trim()).filter(Boolean);
const asText = (v) => (v == null ? '' : Array.isArray(v) ? v.join(',') : String(v));

// Spots for list items, in stage units (1000 x 600).
function across(i, n) {
  const x = n <= 1 ? 560 : 260 + ((i - 1) * 620) / (n - 1); // left of 220 is the narrator's spot
  return `${Math.round(x)},${i % 2 ? 420 : 320}`;
}
function ring(i, n) {
  const a = -Math.PI / 2 + ((i - 1) * 2 * Math.PI) / Math.max(1, n);
  return `${Math.round(500 + 300 * Math.cos(a))},${Math.round(325 + 175 * Math.sin(a))}`;
}

// Bind the step's values to the recipe's params: key=value under any alias, else the
// bare words (step._args) in header order, else the default (which may use earlier params).
function bind(recipe, step, uid) {
  const vals = { uid: String(uid) };
  const bare = [...(step._args || [])];
  const unbound = [];
  for (const p of recipe.params) {
    const k = p.names.find((n) => step[n] != null && step[n] !== '');
    if (k) vals[p.names[0]] = asText(step[k]);
    else unbound.push(p);
  }
  for (const p of unbound) {
    if (bare.length && p.def == null) vals[p.names[0]] = bare.shift();
  }
  for (const p of unbound) {
    if (vals[p.names[0]] != null) continue;
    if (bare.length) { vals[p.names[0]] = bare.shift(); continue; }
    vals[p.names[0]] = p.def == null ? '' : p.def.replace(PH, (_m, fn, name, idx) => resolve(fn, name, idx, vals));
  }
  return vals;
}

function resolve(fn, name, idx, vals) {
  if (!fn && !idx) return vals[name] ?? '';
  const items = listOf(vals[name]);
  if (fn === 'count') return String(items.length);
  const i = Number(idx);
  if (!i || i > items.length) return '';
  if (fn === 'across') return across(i, items.length);
  if (fn === 'ring') return ring(i, items.length);
  return items[i - 1];
}

const PH = /\{(?:([a-z]+):)?(\w+)(?:\.(\d+))?\}/g;

// Fill the placeholders of one line. Inside quotes, values are escaped; outside, a value
// with spaces gets quoted. A key whose whole value is an empty placeholder is dropped.
function fill(line, vals) {
  {
    line = line.replace(/(^|\s)\w+=("?)(\{[^}\s]+\})\2(?=\s|$)/g, (m, pre, _q, ph) => {
      PH.lastIndex = 0;
      const p = PH.exec(ph);
      return p && p[0] === ph && resolve(p[1], p[2], p[3], vals) === '' ? pre : m;
    });
  }
  let out = '', last = 0, quotes = 0;
  PH.lastIndex = 0;
  let m;
  while ((m = PH.exec(line))) {
    const before = line.slice(last, m.index);
    quotes += (before.match(/(^|[^\\])"/g) || []).length;
    out += before;
    const v = resolve(m[1], m[2], m[3], vals);
    if (quotes % 2) out += v.replace(/(["\\])/g, '\\$1');
    else out += /[\s"]/.test(v) ? `"${v.replace(/(["\\])/g, '\\$1')}"` : v;
    last = m.index + m[0].length;
  }
  return out + line.slice(last);
}

// → [{ step, parallel, onlyNew }] ready for Runner.exec.
export function expandRecipe(recipe, step, uid = 0) {
  const vals = bind(recipe, step, uid);
  const out = [];
  for (let line of recipe.lines) {
    let parallel = false, onlyNew = false, skip = false;
    if (line.startsWith('+')) { parallel = true; line = line.slice(1).trim(); }
    let g;
    while ((g = line.match(/^\[(new|if\s+(\w+)(?:\.(\d+))?)\]\s*/i))) {
      if (g[1].toLowerCase() === 'new') onlyNew = true;
      else if (listOf(vals[g[2]]).length < Number(g[3] || 1)) skip = true;
      line = line.slice(g[0].length);
    }
    if (skip) continue;
    const item = parseLine(fill(line, vals));
    if (item) out.push({ step: item.step, parallel, onlyNew });
  }
  return out;
}

// The lines the prompt shows Claude: "battle a b [alabel] [n=5] ...   description".
export function recipeSignature(r) {
  const ps = r.params.map((p) => (p.def == null ? p.names[0] : p.def && !p.def.includes('{') ? `[${p.names[0]}=${p.def}]` : `[${p.names[0]}]`));
  return `${r.name} ${ps.join(' ')}   ${r.desc}`.trim();
}
