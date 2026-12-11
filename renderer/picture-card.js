// The user's screenshot (owner 2026-12-09: "when I take the ss it should show in the app
// directly"). main.js keeps the full picture and sends it to the AI only when a question is asked;
// the AI's px:x,y are mapped onto where it is shown here (the same screen map as Circle).
//
// Since the answer card (docs/working/answer-card.md) it is held as a thumbnail in the card's source
// strip; the full picture opens beside the card only while the answer marks it (app.js reveals it
// when a mark is drawn) or when the thumbnail is clicked, and its × puts it away again.
//
// Two DOM parts: the picture itself sits BELOW the canvas (z-index -1, no pointer events), so the
// stickman's marks, highlights and arrows draw on top of it; a small bar above it (z-index 3,
// clickable) says what it is and has ×.
import { pictureLayout } from './card-layout.js';

export const PIC_CARD_CSS = `
  .piccard-img { position: fixed; z-index: -1; pointer-events: none; box-sizing: border-box; border: 1.5px solid #1f2328;
    border-radius: 0 0 12px 12px; background: #fff; box-shadow: 0 10px 30px #00000033; }
  .piccard-bar { position: fixed; z-index: 3; box-sizing: border-box; display: flex; align-items: center; gap: 6px; height: 32px;
    padding: 0 4px 0 12px; background: #fffdf6; border: 1.5px solid #1f2328; border-bottom: none; border-radius: 12px 12px 0 0;
    font: 17px/1 'Patrick Hand', 'Comic Sans MS', cursive; color: #1f2328; pointer-events: auto; user-select: none; }
  .piccard-bar span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .piccard-bar button { flex: none; width: 26px; height: 26px; border: none; border-radius: 50%; background: none; color: #57606a;
    font: 18px/1 system-ui, sans-serif; cursor: pointer; }
  .piccard-bar button:hover { background: #fff3bf; color: #1f2328; }
  .piccard-bar button:focus-visible { outline: 2px solid #0969da; outline-offset: 1px; }
  .piccard-img[hidden], .piccard-bar[hidden] { display: none; }
`;

const BAR = 32;

export class PictureCard {
  // cardRect: () => the answer card's rect (screen px): the picture goes beside it.
  constructor({ onHide = () => {}, cardRect = () => null } = {}) {
    this.cardRect = cardRect;
    this.onHide = onHide;
    this.img = document.createElement('img');
    this.img.className = 'piccard-img';
    this.img.alt = 'Your screenshot';
    this.img.hidden = true;
    this.bar = document.createElement('div');
    this.bar.className = 'piccard-bar';
    this.bar.hidden = true;
    this.bar.innerHTML = '<span>Your screenshot</span><button type="button" title="Put it away (it stays in the card)" aria-label="Close the screenshot view">×</button>';
    this.bar.querySelector('button').addEventListener('click', () => this.conceal());
    document.body.append(this.img, this.bar);
    this.info = null;
    this.r = null;
    this.shown = false;
    addEventListener('resize', () => { if (this.info) { this.r = null; this.layout(); } });
  }
  get open() { return !!this.info; }
  get name() { return /^screenshot/i.test(this.info?.name || '') || !this.info?.name ? 'Your screenshot' : this.info.name; }
  // info: { url, w, h, name, sent } from main.js setPicture. Held, not shown.
  show(info) {
    this.info = info;
    this.img.src = info.url;
    this.bar.querySelector('span').textContent = this.name;
    this.r = null;
    this.layout();
    this.conceal();
  }
  // The full view beside the card (the answer marks it, or the thumbnail was clicked).
  reveal() {
    if (!this.info) return;
    this.layout();
    this.shown = true;
    this.sync();
  }
  conceal() { const was = this.shown; this.shown = false; this.sync(); if (was) this.onHide(); }
  toggle() { if (this.shown) this.conceal(); else this.reveal(); }
  sync() {
    const on = !!this.info && this.shown && !this.away;
    this.img.hidden = this.bar.hidden = !on;
  }
  hide() {
    this.info = null;
    this.away = false;
    this.shown = false;
    this.r = null;
    this.sync();
    this.img.removeAttribute('src');
  }
  // Beside the card on the side with more room, as big as fits (card-layout.js pictureLayout).
  // Kept once made while a question about it is out: the AI's marks are mapped onto this place.
  layout() {
    if (!this.info) return;
    if (!this.r) {
      const c = this.cardRect();
      this.r = pictureLayout({ W: innerWidth, H: innerHeight, card: c, img: { w: this.info.w, h: this.info.h }, bar: BAR });
    }
    const { x, y, w, h } = this.r;
    Object.assign(this.img.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    Object.assign(this.bar.style, { left: `${x}px`, top: `${y - BAR}px`, width: `${Math.min(w, 420)}px` });
  }
  // Out of sight while the whiteboard is up (a board lesson): the kit card's frame is see-through.
  setAway(on) {
    if (!this.info || this.away === !!on) return;
    this.away = !!on;
    this.sync();
  }
  // Where the picture is (or would be) on the overlay (screen px): the "page" the AI's marks land on.
  rect() { this.layout(); return this.r ? { ...this.r } : null; }
  visibleRect() { return this.shown && !this.away ? this.rect() : null; }
  // The overlay's region: the bar AND the picture. On Linux the window draws only inside this
  // region (X11 shape, stage.reportHitRects), so leaving the picture out showed only the marks
  // drawn on it, never the picture itself (owner, 2026-12-11; test mode has no shape, so shots
  // looked right).
  rects() { return this.open && this.shown && !this.away ? [this.bar.getBoundingClientRect(), this.img.getBoundingClientRect()] : []; }
}
