// The engine Stage, but the whiteboard sits at the top of the right-hand column of the
// reader window (the chat is below it) instead of being docked bottom-right over the
// desktop. Everything else (actors, props, camera, drawing) is the unchanged engine.
//
// The canvas covers the whole window (pointer-events: none) so the stickman can
// also walk over the PDF pane and the chat; stage coordinates there are simply outside 0..1000.
//
// Layout has ONE source of truth: `view.split` (share of the window width the PDF pane
// takes). setSplit() writes it to the CSS variable --split (reader.css positions the
// panes from it) and resize() reads it to place the board, and writes --board-h
// (the board pane's height) back to CSS. So CSS and JS cannot drift apart.

import { Stage, STAGE_W, STAGE_H } from '../renderer/engine/stage.js';

export const TOOLBAR_H = 52;    // px, keep in sync with reader.css
export const SPLIT_MIN = 0.3;
export const SPLIT_MAX = 0.75;
const SPLIT_KEY = 'reader.split';
const CHAT_MIN_H = 200;         // px: the chat always keeps at least this much room
const BOARD_MAX_FRAC = 0.58;    // the board pane takes at most this share of the column height
// The engine's board backdrop spans -30..1030 x -30..630 around the 1000x600 stage.
const BOARD_PAD = 30;
const HOME = [90, 540];         // where "me" waits on the board (the old lesson start)

const clampSplit = (f) => Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, Number.isFinite(f) ? f : 0.5));

export const view = { split: 0.5 };
try {
  const v = parseFloat(localStorage.getItem(SPLIT_KEY));
  if (Number.isFinite(v)) view.split = clampSplit(v);
} catch { /* storage can be blocked: default split */ }

// Move the splitter. `save` only on drop (not on every mouse move).
export function setSplit(f, { save = false } = {}) {
  view.split = clampSplit(f);
  document.documentElement.style.setProperty('--split', String(view.split));
  if (save) {
    try { localStorage.setItem(SPLIT_KEY, String(view.split)); } catch { /* ignore */ }
  }
}
setSplit(view.split);

export class ReaderStage extends Stage {
  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.canvas.width = this.W * dpr;
    this.canvas.height = this.H * dpr;
    this.dpr = dpr;
    const paneX = this.W * view.split;
    const paneW = this.W - paneX, colH = Math.max(100, this.H - TOOLBAR_H);
    const m = 12; // air around the board (24px in total): the board fills the pane's width
    // Board pane height: just what the board needs at full width, but at most ~58% of the
    // column and never so tall that the chat drops below CHAT_MIN_H.
    const maxH = Math.max(140, Math.min(colH * BOARD_MAX_FRAC, colH - CHAT_MIN_H));
    const bsW = Math.min(1.5, (paneW - m * 2) / (STAGE_W + BOARD_PAD * 2));
    const boardH = Math.min(maxH, Math.ceil((STAGE_H + BOARD_PAD * 2) * bsW + m * 2));
    this.bs = Math.min(bsW, (boardH - m * 2) / (STAGE_H + BOARD_PAD * 2));
    this.bx = paneX + (paneW - STAGE_W * this.bs) / 2;
    this.by = TOOLBAR_H + (boardH - STAGE_H * this.bs) / 2;
    document.documentElement.style.setProperty('--board-h', `${boardH}px`);
    this.applyCam();
  }

  // Idle spot: on the board, bottom-left (never the screen corner: that is the PDF).
  homePoint() { return [...HOME]; }

  // Window pixel → stage units. Only valid while the camera is at its home view
  // (the reader verbs ask for a wide shot first).
  fromWindow(px, py) { return this.toStage(px, py); }
}
