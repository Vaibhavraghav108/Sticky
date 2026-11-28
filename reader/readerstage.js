// The engine Stage, but the whiteboard fills the right-hand pane of the reader
// window instead of being docked bottom-right over the desktop. Everything else
// (actors, props, camera, drawing) is the unchanged engine.
//
// The canvas covers the whole window (pointer-events: none) so the stickman can
// also walk over the PDF pane; stage coordinates there are simply outside 0..1000.

import { Stage, STAGE_W, STAGE_H } from '../renderer/engine/stage.js';

export const PDF_FRAC = 0.55;   // share of the window width the PDF pane takes (keep in sync with reader.css)
export const TOOLBAR_H = 52;    // px, keep in sync with reader.css
// The engine's board backdrop spans -30..1030 x -30..630 around the 1000x600 stage.
const BOARD_PAD = 30;
const HOME = [90, 540];         // where "me" waits on the board (the old lesson start)

export class ReaderStage extends Stage {
  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.canvas.width = this.W * dpr;
    this.canvas.height = this.H * dpr;
    this.dpr = dpr;
    const paneX = this.W * PDF_FRAC, paneY = TOOLBAR_H;
    const paneW = this.W - paneX, paneH = this.H - paneY;
    const m = 12; // air around the board (24px in total): the board fills the pane's width
    this.bs = Math.min(1.5, (paneW - m * 2) / (STAGE_W + BOARD_PAD * 2), (paneH - m * 2) / (STAGE_H + BOARD_PAD * 2));
    this.bx = paneX + (paneW - STAGE_W * this.bs) / 2;
    this.by = paneY + (paneH - STAGE_H * this.bs) / 2;
    this.applyCam();
  }

  // Idle spot: on the board, bottom-left (never the screen corner: that is the PDF).
  homePoint() { return [...HOME]; }

  // Window pixel → stage units. Only valid while the camera is at its home view
  // (the reader verbs ask for a wide shot first).
  fromWindow(px, py) { return this.toStage(px, py); }
}
