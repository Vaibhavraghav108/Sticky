// Page mode (§3.8o): the stickman acts on the web page the user is reading, through
// the browser extension. Same static system prompt as the app plus a short page-mode
// part at the end, so it stays one fixed text (prompt caching) with its own version.

const crypto = require('crypto');
const { SYSTEM_PROMPT, PROMPT_VERSION } = require('./prompt');
const { trimToBudget, approxTokens } = require('./context');

const PAGE_RULES = `

PAGE MODE (this request; it overrides the rules above where they differ)
There is no board: you act on the web page the user is reading, in their browser. Its text is given as PAGE BLOCKS [1], [2]...; VISIBLE NOW says which blocks are on screen. Your things float in the page's margins, so the user can keep reading.
PAGE ACTIONS
mark id text="words copied EXACTLY from one block" in=<block number> [style=highlight|underline|circle|box]   marks the real words on the page (1 to 6 words; the page scrolls there if needed). A mark is a thing: point at it, arrow to it, place things near it. The user's selected text is already mark sel.
point who=me at=<mark>   the stickman stands beside the words and points at them
pluck id from=<mark> text="the key word" [to=me|<box>|<thing>]   a copy of the key word (1 or 2 words) lifts off the page as a card (the page keeps it); then use it like any card: send, throw, drop into a box
scroll to=<mark>|down|up   move on through the page
RULES
- Explain THIS page: every scene starts from real words on it: mark them, point at them while saying what they mean, pluck the key word, then SHOW the idea with icons, boxes, arrows and send placed near the mark (near=m1, below=m1).
- Copy mark text letter for letter from one block, never paraphrase. Mark at most 3 phrases per scene.
- Never write x,y numbers: place things next to a mark or thing, or give no position (they go into the margin).
- No closeup, wide, zoom or title. Use clear between scenes.
- simple: 2 to 4 scenes, 22 to 36 lines. deep: 4 to 6 scenes, scroll on to explain later parts.
EXAMPLE (block [4] says "Leaves contain chlorophyll, which captures energy from sunlight.")
mark id=m1 text="chlorophyll" in=4
point who=me at=m1
+say who=me text="This word is the green stuff inside every leaf."
pluck id=w1 from=m1 text="chlorophyll" to=me
icon id=leaf kind=leaf below=m1 label="leaf: a food kitchen"
+icon id=sun kind=sun right=leaf label="sun: the power"
arrow from=sun to=leaf label="shines on"
say who=me text="Chlorophyll catches the light like a net."
+send item=w1 to=leaf
send item=food text="sugar = food" from=leaf to=me
mark id=m2 text="energy from sunlight" in=4 style=underline
say who=me text="That is how plants eat sunshine!"
+point who=me at=m2`;

const PAGE_SYSTEM_PROMPT = SYSTEM_PROMPT + PAGE_RULES;
const PAGE_PROMPT_VERSION = `p1-${crypto.createHash('sha1').update(PAGE_SYSTEM_PROMPT).digest('hex').slice(0, 8)}-${PROMPT_VERSION}`;
const PAGE_BUDGET_TOKENS = 1100;

// "[3] text\n\n[4] text" → [{ n, text }]
function parseBlocks(s) {
  const out = [];
  for (const part of String(s || '').split(/\n{2,}(?=\[\d+\])/)) {
    const m = part.match(/^\[(\d+)\]\s*([\s\S]*)$/);
    if (m && m[2].trim()) out.push({ n: Number(m[1]), text: m[2].replace(/\s+/g, ' ').trim() });
  }
  return out;
}

// Keep the blocks on screen (they are what the user is reading), then fill the rest of
// the budget with the most relevant nearby blocks (trimToBudget), in page order.
function pickBlocks(blocks, visible, focus, budget = PAGE_BUDGET_TOKENS) {
  const [v0, v1] = String(visible || '').split('-').map(Number);
  const isVis = (b) => Number.isFinite(v0) && b.n >= v0 && b.n <= (v1 || v0);
  const fmt = (b) => `[${b.n}] ${b.text}`;
  const keep = new Map();
  let used = 0;
  const visCap = budget * 4 * 0.7;
  for (const b of blocks.filter(isVis)) {
    const t = fmt(b);
    if (used + t.length > visCap) { if (!keep.size) { keep.set(b.n, t.slice(0, visCap)); used = visCap; } continue; }
    keep.set(b.n, t); used += t.length + 2;
  }
  const rest = blocks.filter((b) => !keep.has(b.n));
  const left = Math.max(0, Math.floor((budget * 4 - used) / 4));
  if (rest.length && left > 60) {
    const trimmed = trimToBudget(rest.map(fmt).join('\n\n'), focus, left);
    for (const b of parseBlocks(trimmed)) keep.set(b.n, fmt(b));
  }
  // The block holding the selection is always in.
  if (focus && focus.length > 3) {
    const sel = blocks.find((b) => b.text.toLowerCase().includes(focus.slice(0, 50).toLowerCase()));
    if (sel && !keep.has(sel.n)) keep.set(sel.n, fmt(sel));
  }
  const ns = [...keep.keys()].sort((a, b) => a - b);
  const out = [];
  let prev = null;
  for (const n of ns) {
    if (prev != null && n !== prev + 1) out.push('…');
    out.push(keep.get(n));
    prev = n;
  }
  return out.join('\n\n');
}

// msg: what the extension sent (question, selection, title, url, blocks, visible).
// Only the site's host name goes to Claude, not the full address (it can hold private bits).
function buildPageMessage(msg, depth = 'simple') {
  const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const selection = clip(msg.selection, 600);
  const question = clip(msg.question, 500);
  let host = '';
  try { host = new URL(msg.url).hostname; } catch {}
  const blocks = parseBlocks(msg.blocks);
  const text = pickBlocks(blocks, msg.visible, `${selection} ${question}`.trim() || clip(msg.title, 200));
  const head = ['TYPE: web page'];
  if (host) head.push(`SITE: ${host}`);
  if (msg.title) head.push(`TITLE: ${clip(msg.title, 160)}`);
  if (selection) head.push(`THE USER SELECTED (mark sel): "${selection}"`);
  if (question) head.push(`THE USER ASKS: ${question}`);
  else if (selection) head.push('THE USER ASKS: explain the selected text');
  else head.push('THE USER ASKS: explain what is on screen');
  head.push(`DEPTH: ${depth === 'deep' ? 'deep' : 'simple'}`);
  if (msg.visible) head.push(`VISIBLE NOW: blocks ${clip(msg.visible, 20)}`);
  return { user: `${head.join('\n')}\n\nPAGE BLOCKS:\n${text}\n\nWrite the script.`, contentTokens: approxTokens(text) };
}

module.exports = { PAGE_SYSTEM_PROMPT, PAGE_PROMPT_VERSION, PAGE_RULES, buildPageMessage, parseBlocks, pickBlocks };
