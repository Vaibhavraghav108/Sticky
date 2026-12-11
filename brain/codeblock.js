// Code in a script (owner, 2026-12-01: "help me write the code" must show real code). Claude
// writes a block, since a script line can't hold several lines:
//   code id=c1 lang=python title="Your solution"
//   | class Solution:
//   |     def to_roman(self, n: int) -> str:
//   end
// The collector turns it into ONE JSON line ({"do":"code",...}, which parseLine accepts) the
// moment the block is complete. The renderer does the same for replays (mergeCodeBlocks).
// A kit step (D-032) is the same kind of block: its lines are JavaScript for the animation kit,
// run only in the sandboxed kit card (renderer/kitcard.html):
//   kit caption="Blood comes in at the top" title="How the heart pumps"
//   | S.h = K.heart({ x: 640, y: 380 });
//   end

// A kit line may be one long K.custom(...) drawing: 400 characters cut a real one (bench 2026-12-09).
const KIT_LINES = 120, KIT_LINE_CHARS = 2000;
// The next step's head glued onto a code line ("| await K.wait(1500);kit caption=…", Sonnet,
// bench 2026-12-09): the step ends there and the head starts the next one.
const GLUED_KIT_HEAD = /^(.*?[;}])\s*(kit\s+caption=".*)$/;
const BLOCK_HEAD = /^\+?\s*(code|kit)\b/i;
const isBlockHead = (t) => BLOCK_HEAD.test(t) && !/\b(text|code|line|row)=/.test(t);
// A stray attribute line inside a kit block, before or between its code lines: the model wrote the
// head's title on a line of its own (`kit caption="…"` then `title="How a Straw Works"`, live
// 2026-12-11, UI review R-3). It used to end the block, so every `|` line after it was skipped and
// the drawing lost its objects. Now it joins the head.
const ATTR_LINE = /^\s*(caption|title)=("[^"]*"|\S+)(\s+(caption|title)=("[^"]*"|\S+))*\s*$/i;

function kitHead(head) {
  const kv = {};
  head.replace(/^\+?\s*kit\s*/i, '').replace(/(\w+)=("([^"]*)"|(\S+))/g, (_, k, __, q, b) => { kv[k.toLowerCase()] = q ?? b; return ''; });
  return kv;
}

// A kit step saved in the old broken shape (before the R-3 fix, UI review N-1): the brain sent
// the head as JSON with empty code, then the stray title line and the `| …` lines raw. Such a line
// opens a block again, so its code lines join it as they would have.
function emptyKitJson(line) {
  const t = String(line).trim();
  if (!/^\+?\{\s*"do"\s*:\s*"kit"/.test(t)) return null;
  try {
    const o = JSON.parse(t.replace(/^\+/, ''));
    return o && o.do === 'kit' && !String(o.code || '').trim() ? o : null;
  } catch { return null; }
}

function kitJson(block) {
  const kv = kitHead(block.head);
  const base = block.json || {};
  const step = { do: 'kit', caption: String(kv.caption || base.caption || '').slice(0, 200), code: block.lines.slice(0, KIT_LINES).join('\n') };
  const title = kv.title || base.title;
  if (title) step.title = String(title).slice(0, 80);
  return `${block.head.startsWith('+') ? '+' : ''}${JSON.stringify(step)}`;
}

function codeJson(block) {
  if (/^\+?\s*kit\b/i.test(block.head)) return kitJson(block);
  const kv = {};
  block.head.replace(/^\+?\s*code\s*/i, '').replace(/(\w+)=("([^"]*)"|(\S+))/g, (_, k, __, q, b) => { kv[k.toLowerCase()] = q ?? b; return ''; });
  const step = { do: 'code', id: String(kv.id || 'code1').replace(/[^\w-]/g, '').slice(0, 24) || 'code1', lang: String(kv.lang || kv.language || '').slice(0, 20), title: String(kv.title || '').slice(0, 60), code: block.lines.slice(0, 40).join('\n') };
  return `${block.head.startsWith('+') ? '+' : ''}${JSON.stringify(step)}`;
}

// onKitHead({ caption, title }): called when a kit step's head arrives, before its code: the
// overlay opens the kit card with its title while the first step is still being written (the
// code took 0.9-1.3 s more on Sonnet, 2026-12-09).
function makeCodeCollector({ onKitHead } = {}) {
  let block = null;
  const push = (line) => {
    if (block) {
      if (block.kit && ATTR_LINE.test(line)) { block.head += ` ${line.trim()}`; return []; }
      if (/^\s*\|/.test(line)) {
        const text = line.replace(/^\s*\| ?/, '');
        const glued = block.kit && text.match(GLUED_KIT_HEAD);
        if (glued) {
          block.lines.push(glued[1]);
          const out = [codeJson(block)];
          block = null;
          return [...out, ...push(glued[2])];
        }
        block.lines.push(text.slice(0, block.kit ? KIT_LINE_CHARS : 160));
        return [];
      }
      const out = [codeJson(block)];
      block = null;
      if (/^\s*end\s*$/i.test(line)) return out;
      return [...out, ...push(line)];
    }
    const json = emptyKitJson(line);
    if (json) { block = { head: `${line.trim().startsWith('+') ? '+' : ''}kit`, lines: [], kit: true, json }; return []; }
    // `code id=c1 line=3` (light up a line) is an ordinary line, not a block.
    if (isBlockHead(line.trim())) {
      block = { head: line.trim(), lines: [], kit: /^\+?\s*kit\b/i.test(line.trim()) };
      if (block.kit && onKitHead) {
        const kv = kitHead(block.head);
        try { onKitHead({ caption: String(kv.caption || '').slice(0, 200), title: String(kv.title || '').slice(0, 80) }); } catch { /* only a head start */ }
      }
      return [];
    }
    return [line];
  };
  const finish = () => { if (!block) return []; const out = [codeJson(block)]; block = null; return out; };
  return { push, finish };
}

module.exports = { makeCodeCollector, codeJson, ATTR_LINE, emptyKitJson };
