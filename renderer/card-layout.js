// Where the answer card, the drawing patch and the full screenshot go (docs/working/answer-card.md).
// Pure functions of screen sizes and rects (screen px), so they are unit-tested
// (card-layout.test.mjs); app.js and chat.js feed them the live numbers.
//
// The card stands beside the stickman, bottom-aligned above the bottom gap, on the side with more
// room. A drawing (kit lesson) goes beside the card on the side with room, with a gap for the
// stickman to stand in between; the screenshot view goes beside the card the same way.

export const CARD_W = 420;      // the card's width (clamped on small screens)
export const TOP = 56;          // free strip at the top (the card never grows into it)
export const BOTTOM = 16;       // the card's bottom edge sits this far above the screen's bottom
export const GAP = 24;          // between the stickman and the card
export const STICK_GAP = 120;   // between the card and the patch: the stickman stands there
// A drawing patch's widest default size (16:9): it fills the free room beside the card up to this
// (UI review R-9, 2026-12-11: a fixed 560 px left 700 px empty on a 1920 screen and made the kit's
// labels about 9 px). ⤢ Bigger takes all the room.
export const PATCH_W = 900;
const PATCH_SMALL = 560;
const M = 16;                   // screen margin

const clamp = (v, lo, hi) => (lo > hi ? lo : Math.max(lo, Math.min(hi, v)));
export const overlaps = (a, b, pad = 0) => !!a && !!b && a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;

// The card's width on this screen.
export const cardWidth = (W) => Math.round(clamp(CARD_W, Math.min(300, W - 24), W - 24));

// The card's place: { x, bottom } (CSS left and bottom). meX: the stickman's middle (screen px),
// meW: its width. saved: { fx, fb } where the learner dragged it (fractions of the screen), or null.
export function cardSpot({ W, H, meX, meW = 60, w = cardWidth(W), saved = null }) {
  if (saved && Number.isFinite(saved.fx) && Number.isFinite(saved.fb)) {
    return { x: Math.round(clamp(saved.fx * W, 8, W - w - 8)), bottom: Math.round(clamp(saved.fb * H, 8, H - TOP - 120)), side: 0 };
  }
  const left = meX - meW / 2, right = W - (meX + meW / 2);
  const side = left >= right ? -1 : 1; // -1: the card is on the stickman's left
  // Right beside him (owner 2026-12-11: "the chat window should stay beside Sticky"). An earlier
  // lane for his speech bubbles near the screen's edge left the card ~230 px away from him; his
  // bubbles now find room round the card instead (runner.showBubble).
  const x = side < 0 ? left - GAP - w : meX + meW / 2 + GAP;
  return { x: Math.round(clamp(x, 12, W - w - 12)), bottom: BOTTOM, side };
}

// The most the card may be tall: it leaves TOP free above it.
export const cardMaxH = (H, bottom) => Math.max(160, H - TOP - bottom);

// The drawing patch: { rect, spot: [x, feetY], side }. card: the card's rect; avoid: rects it must
// keep off (the screenshot view, a circled part); big: ⤢ Bigger (as big as the side allows).
export function patchLayout({ W, H, card, big = false, avoid = [], gap = STICK_GAP }) {
  const floor = Math.min(H - BOTTOM, card.y + card.h);
  const roomL = card.x - gap - M, roomR = W - (card.x + card.w) - gap - M;
  const sides = roomL >= roomR ? [-1, 1] : [1, -1];
  const fit = (maxW, maxH) => { const w = Math.max(0, Math.min(maxW, maxH * 16 / 9)); return { w: Math.round(w), h: Math.round(w * 9 / 16) }; };
  const cands = [];
  // The widest first; then the old 560 px size, which may still fit beside a screenshot view.
  for (const most of [big ? Infinity : PATCH_W, PATCH_SMALL]) for (const s of sides) {
    const room = s < 0 ? roomL : roomR;
    const { w, h } = fit(Math.min(most, room), floor - TOP);
    if (w < 280) continue;
    const x = s < 0 ? card.x - gap - w : card.x + card.w + gap;
    const spot = [s < 0 ? card.x - gap / 2 : card.x + card.w + gap / 2, floor];
    cands.push({ rect: { x, y: floor - h, w, h }, spot, side: s }); // bottom-aligned with the card
    cands.push({ rect: { x, y: TOP, w, h }, spot, side: s });       // top of the screen
  }
  // No room beside it (a small screen): above the card.
  const above = fit(Math.min(big ? W - 2 * M : PATCH_SMALL, W - 2 * M), card.y - 12 - TOP);
  if (above.w >= 240) cands.push({ rect: { x: Math.round(clamp(card.x + card.w / 2 - above.w / 2, M, W - M - above.w)), y: card.y - 12 - above.h, ...above }, spot: [card.x + card.w + gap / 2 > W - M ? card.x - gap / 2 : card.x + card.w + gap / 2, floor], side: 0 });
  const clear = (c) => !avoid.some((r) => overlaps(c.rect, r, 8)) && !overlaps(c.rect, card, 4);
  const pick = cands.find(clear) || cands.find((c) => !overlaps(c.rect, card, 4));
  if (pick) return pick;
  // Nothing fits: the left part of the screen, over whatever is there (the card is on top).
  const { w, h } = fit(Math.min(PATCH_SMALL, W - 2 * M), H - TOP - BOTTOM);
  return { rect: { x: M, y: Math.max(TOP, floor - h), w, h }, spot: [card.x - gap / 2, floor], side: -1 };
}

// How much ⤢ Bigger would grow the patch here (big width / usual width). The step bar hides ⤢ when
// it would gain less than 20 % (R-9: on a laptop it grew 560 → 600 and looked broken).
export function patchGain(args) {
  const a = patchLayout({ ...args, big: false }), b = patchLayout({ ...args, big: true });
  return a.rect.w ? b.rect.w / a.rect.w : 1;
}

// The full screenshot beside the card: as big as fits on the side with more room (never bigger than
// the picture itself). bar: the height of its title bar. → { x, y, w, h } of the picture.
export function pictureLayout({ W, H, card, img, bar = 32 }) {
  const roomL = card ? card.x - 2 * M : W - 2 * M, roomR = card ? W - (card.x + card.w) - 2 * M : 0;
  const left = !card || roomL >= roomR;
  let room = left ? roomL : roomR;
  if (room < 240) room = W - 2 * M; // no side has room: over the screen (the card stays on top)
  const maxH = H - TOP - BOTTOM - bar;
  const k = Math.min(room / img.w, maxH / img.h, 1);
  const w = Math.round(img.w * k), h = Math.round(img.h * k);
  const x = room === W - 2 * M ? M : left ? Math.round(Math.max(M, (card ? card.x - M : W) - w)) : card.x + card.w + M;
  const y = Math.round(Math.max(TOP + bar, H - BOTTOM - h));
  return { x, y, w, h };
}

// Where the stickman stands to explain a thing on the real screen: [x, feetY] in screen px, or null
// when there is no room round it (it is about as big as the screen): he then stays where he is.
// me: his feet now; s: his scale (he is about 90 * s px tall).
// I-250: with no room on either side it used to pick "right of it" anyway, which for a full-screen
// window is the top right edge of the screen.
export function standSpot({ W, H, rect, me, s = 1 }) {
  const SIDE = 90, floor = H - 14, top = 150; // top: his head and a bubble beside it still fit
  const roomR = W - (rect.x + rect.w), roomL = rect.x;
  if (roomR >= SIDE || roomL >= SIDE) {
    const x = clamp(roomR >= SIDE ? rect.x + rect.w + 46 : rect.x - 46, 40, W - 40);
    // Level with the thing. Beside a tall one, at the height he is already at (not always its top).
    const high = rect.y + Math.min(rect.h, 160) * 0.5 + 90 * s;
    return [x, clamp(clamp(me[1], high, Math.max(high, rect.y + rect.h)), top, floor)];
  }
  const x = clamp(clamp(me[0], rect.x + 40, rect.x + rect.w - 40), 40, W - 40);
  const under = rect.y + rect.h + 12 + 90 * s;
  if (under <= floor) return [x, Math.max(top, under)];
  if (rect.y - 12 >= top) return [x, rect.y - 12];
  return null;
}

// The answer item a kit step goes with: the n-th numbered line ("1. …", "Step 2: …"), or, when no
// line is numbered, the n-th plain point. lines: [{ kind, text }]. → index into lines, or -1.
export function stepLine(lines, step) {
  if (!Number.isInteger(step) || step < 0) return -1;
  const numbered = [];
  const points = [];
  lines.forEach((l, i) => {
    if (/^\s*(step\s*)?\d+\s*[.):]/i.test(l.text || '')) numbered.push(i);
    if (l.kind === 'item') points.push(i);
  });
  const list = numbered.length ? numbered : points;
  return step < list.length ? list[step] : -1;
}

// Does a kit caption just repeat its highlighted card line? Older lessons used the card's words as
// captions (R-2); newer ones narrate in his own words (D-040). Most of the caption's words
// (3+ letters) appearing in the line counts as a repeat.
export function repeatsLine(caption, line) {
  const words = (t) => String(t || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  const cap = words(caption);
  if (!cap.length || !line) return false;
  const inLine = new Set(words(line));
  return cap.filter((w) => inLine.has(w)).length / cap.length >= 0.75;
}

// How long a kit step stays on screen at least, from its start (I-234): 7 s, 10 s when it shows a
// photo, an illustrated picture or a 3D model (there is more to look at). At the drawing speed
// setting this is in lesson time, so Slow holds longer.
export const KIT_HOLD_MS = 7000, KIT_HOLD_PICTURE_MS = 10000;
export function kitHoldMs(code) {
  return /\bK\.(photo|picture|model3d)\s*\(|\.ring\s*\(/.test(String(code || '')) ? KIT_HOLD_PICTURE_MS : KIT_HOLD_MS;
}
