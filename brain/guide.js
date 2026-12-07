// Guidance (glide to ask, D-030): "how do I order biryani?" answered one step at a time. Each
// step sends a picture of the ONE window the user shared and gets back ONE line: where to tap
// and what to say. The user taps; when the window changes, the next step is asked. Kept apart
// from lessons on purpose: a short prompt on the fast model, no scenes, no board, no cache.

// g2: typing is its own 'type' step (tap a field + type = ONE type step); move on when the
// picture shows the last step done (owner's run, 2026-12-07: "tap the search bar and type pizza"
// came back three times as a tap step while pizza was being typed).
const GUIDE_VERSION = 'g2';

const GUIDE_PROMPT = `You guide a person through an app, one step at a time, like a friend pointing at the screen. You see a picture of the ONE app window they shared, and their goal. They do every click and every bit of typing themselves; you only say where.

Reply with exactly ONE line, nothing else, in one of these forms (x0,y0 = top-left, x1,y1 = bottom-right of the thing, in pixels of the picture):

step n=<step number> of=<your best guess of total steps> box="x0,y0,x1,y1" say="<what to tap, at most 8 words>"
type n=<n> of=<total> box="x0,y0,x1,y1" say="<the field and what to type in it, at most 10 words>"
private n=<n> of=<total> say="<what they enter themselves, then say done>"
done say="<one short happy line>"
lost say="<what is missing, e.g. open Swiggy first>"

On the FIRST step only, add plan="<2 to 6 short step names separated by |>" to the step line.

Rules:
- Look at the picture first: the person may already have done the last step (text typed in a field, a menu open, a new page). Then give the NEXT step. Never repeat a step the picture shows done.
- Typing is a "type" step with box on the field. Tapping a field and typing in it is ONE type step: "Tap the search bar and type pizza" is type, never step. Use step only for a tap that needs no typing after it.
- If a field already shows the text they were to type, move on (the search button, a suggestion, or Enter). If it shows only part of it, give the same type step again.
- box must tightly cover ONE real, visible, tappable thing in this picture (a button, link, field, tab, menu item). Never guess at something you cannot see; if it needs scrolling, say so with a step whose box is the scrollable area and say="Scroll down to …".
- Passwords, OTPs, PINs, card or UPI numbers, CVV, bank details: always "private", never read them out, never put them in say.
- Do not press "pay", "place order", "delete" or "send" for them: point at it and say what it will do, the person decides.
- If the screen shows the goal is reached, answer "done".
- If the screen is the same as the step before, the person may not have done it yet or tapped the wrong thing: point again at the same thing (same n), and say it more clearly.
- Write say in the person's language (Hinglish in Latin letters if they asked in Hindi).`;

// Which words start a guide is decided in the overlay (renderer/guide.js wantsGuide).
function buildGuideMessage({ goal, w, h, history = [], same = false, language = 'en' } = {}) {
  const done = history.map((s, i) => `${i + 1}. ${s}`).join('\n');
  return [
    `Goal: ${String(goal || '').slice(0, 300)}`,
    `The picture is ${w}×${h} pixels.`,
    done ? `Steps so far:\n${done}` : 'This is the first step.',
    same ? 'The person says they did the last step, but the window looks the same.' : '',
    language === 'hi' ? 'The person asked in Hindi: write say in Hinglish (Latin letters).' : '',
  ].filter(Boolean).join('\n');
}

// Words that mean a secret is being entered, and words that mean typing. Checked on the model's
// say as a safety net for the kind it chose: a secret is always 'private' (no box, never
// automatic, so no picture goes out while it is typed); "tap the search bar and type pizza"
// given as a tap step is a 'type' step (it waits for the typing to pause).
const SECRET = /\b(password|passcode|otp|one[- ]time (code|password)|pin|m?pin|cvv|cvc|card number|upi pin)\b/i;
const TYPING = /\b(type|write|likh\w*|टाइप|लिख\S*)/i;

// "x0,y0,x1,y1" → a box inside the w×h picture, or null. A box with no height or width
// ("55,163,320,163": the model gave a line under the thing) is grown round its centre to MIN_BOX
// instead of losing the whole step (eval 2026-12-07); all zeros, a point in the corner or
// nothing left inside the picture means no box at all.
const MIN_BOX = 16;
function readBox(v, { w = Infinity, h = Infinity } = {}) {
  const b = String(v || '').split(',').map(Number);
  if (b.length !== 4 || !b.every(Number.isFinite) || b.every((n) => n === 0)) return null;
  // A point in the top-left corner ("1,1,1,1", Haiku, eval 2026-12-07) is a placeholder, not a place.
  if (b[0] === b[2] && b[1] === b[3] && b[0] <= 2 && b[1] <= 2) return null;
  let [x0, y0, x1, y1] = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
  if (x1 - x0 < MIN_BOX) { const c = (x0 + x1) / 2; x0 = c - MIN_BOX / 2; x1 = c + MIN_BOX / 2; }
  if (y1 - y0 < MIN_BOX) { const c = (y0 + y1) / 2; y0 = c - MIN_BOX / 2; y1 = c + MIN_BOX / 2; }
  const box = [Math.max(0, x0), Math.max(0, y0), Math.min(w, x1), Math.min(h, y1)];
  if (box[2] - box[0] < MIN_BOX / 2 || box[3] - box[1] < MIN_BOX / 2) return null; // (almost) all outside
  return box.map(Math.round);
}

// "key=value key="a value"" pairs after the first word.
function fields(line) {
  const out = {};
  for (const m of line.matchAll(/(\w+)=(?:"([^"]*)"|(\S+))/g)) out[m[1].toLowerCase()] = m[2] ?? m[3];
  return out;
}

/**
 * The model's reply → one checked step, or null when nothing usable came back.
 * { kind: 'step'|'type'|'private'|'done'|'lost', say, n?, of?, box?: [x0,y0,x1,y1], plan?: string[] }
 */
function parseGuideReply(text, { w = Infinity, h = Infinity } = {}) {
  const lines = String(text || '').replace(/```\w*/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    let kind = line.split(/\s/, 1)[0].toLowerCase();
    if (!['step', 'type', 'private', 'done', 'lost'].includes(kind)) continue;
    const f = fields(line);
    const say = String(f.say || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if ((kind === 'step' || kind === 'type') && SECRET.test(say)) { kind = 'private'; delete f.box; }
    else if (kind === 'step' && TYPING.test(say)) kind = 'type';
    const out = { kind, say };
    const n = parseInt(f.n, 10), of = parseInt(f.of, 10);
    if (n > 0) out.n = Math.min(n, 99);
    if (of > 0) out.of = Math.min(Math.max(of, out.n || 1), 99);
    if (f.plan) out.plan = f.plan.split('|').map((s) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 8);
    if (f.box) { const box = readBox(f.box, { w, h }); if (box) out.box = box; }
    // A step or a typing step needs somewhere to point; without it, it is unusable.
    if ((kind === 'step' || kind === 'type') && !out.box) continue;
    if (!out.say) out.say = kind === 'done' ? 'Done!' : kind === 'lost' ? "I can't see how from here." : '';
    if (!out.say) continue;
    return out;
  }
  return null;
}

// A zoomed second look: a full-resolution crop round the first box and a tiny prompt asking for
// the exact box of the same thing in it. Measured only (tools/guide-eval --zoom); guidance does
// NOT use it: on Sonnet the first box was already within ~1 px (median) and the zoom added
// ~2.4 s a step; on Haiku the misses were the wrong thing, which a crop round it cannot fix
// (docs/working/glide-ask.md, 2026-12-07). Kept for measuring real apps later.
const ZOOM_VERSION = 'z1';
const ZOOM_PROMPT = `You see a close-up of part of an app window. Find the ONE thing a person is told to tap or type in, and reply with exactly one line, nothing else:
box="x0,y0,x1,y1"
(top-left and bottom-right corners, tight round that one button, field, tab, icon or link, in pixels of this picture). If it is not in this picture, reply: none`;

// The crop (window px) round a box (window px): at least 480×300 and 3× the box, inside the
// W×H window, and never bigger than 1280×800 (one picture the model takes without shrinking).
function zoomRect(box, W, H) {
  const bw = box[2] - box[0], bh = box[3] - box[1];
  const cw = Math.round(Math.min(W, 1280, Math.max(480, 3 * bw)));
  const ch = Math.round(Math.min(H, 800, Math.max(300, 3 * bh)));
  const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
  const x = Math.round(Math.min(Math.max(0, cx - cw / 2), W - cw)), y = Math.round(Math.min(Math.max(0, cy - ch / 2), H - ch));
  return { x, y, w: cw, h: ch };
}

function buildZoomMessage({ say, w, h, at }) {
  return [
    `The picture is ${w}×${h} pixels.`,
    `The instruction: "${String(say || '').slice(0, 120)}"`,
    at ? `A first guess put it near x=${Math.round(at[0])}, y=${Math.round(at[1])} in this picture.` : '',
  ].filter(Boolean).join('\n');
}

// → [x0,y0,x1,y1] in the crop's px, or null ("none", or nothing usable).
function parseZoomReply(text, { w, h }) {
  const m = String(text || '').match(/box\s*=\s*"?\s*(-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+)/i);
  return m ? readBox(m[1].replace(/\s+/g, ''), { w, h }) : null;
}

module.exports = { GUIDE_PROMPT, GUIDE_VERSION, buildGuideMessage, parseGuideReply, readBox, ZOOM_PROMPT, ZOOM_VERSION, zoomRect, buildZoomMessage, parseZoomReply };
