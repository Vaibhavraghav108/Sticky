// Scenery for when you're bored (setting `scenery`, idea from Mascotte Stickman's house,
// campfire and block landscapes, redrawn in our own ink style, no Minecraft blocks): a campfire,
// a little house, a garden that grows. Each is a stage effect (update/draw/bounds), drawn near
// the stickman's corner, gone after a minute or so. Effects marked `idle` are removed at once
// when anything needs the stickman (Idle.cleanProps). Linux: what's drawn is part of the click
// region, so they stay small and near the corner.

import { sketchPath, drawPaths, INK } from './engine/sketch.js';

const R = (pts, seed, opts) => sketchPath(pts, seed, { wobble: 0.7, step: 7, ...opts });
const circlePts = (cx, cy, r, n = 18) => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);

// A campfire: two logs, flickering flames, sparks and a curl of smoke. roastFrom = a stickman
// holding a marshmallow on a stick over it.
export class Campfire {
  constructor(x, y) {
    Object.assign(this, { x, y, t: 0, alpha: 0, done: false, idle: true, roast: null });
    this.logs = [R([[x - 26, y - 2], [x + 22, y - 12]], 3), R([[x - 22, y - 12], [x + 26, y - 2]], 4)];
    this.stones = [-34, -18, 18, 34].map((dx, i) => R(circlePts(x + dx, y - 3, 5, 8), 10 + i, { closed: true }));
  }
  update(dt) { this.t += dt; }
  bounds() { return { x: this.x - 50, y: this.y - 110, w: 100, h: 116 }; }
  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    drawPaths(ctx, this.stones, 1, { color: '#8c959f', width: 1.8 });
    drawPaths(ctx, this.logs, 1, { color: '#8a5a2b', width: 4 });
    // Flames: three layers of flickering teardrops.
    const layers = [['#e8590c', 1], ['#f59f00', 0.72], ['#ffe066', 0.45]];
    for (const [c, s] of layers) {
      const h = (38 + 8 * Math.sin(this.t * 9 + s * 5) + 5 * Math.sin(this.t * 14)) * s, w = 18 * s;
      const sway = 4 * Math.sin(this.t * 6 + s);
      ctx.beginPath();
      ctx.moveTo(this.x - w, this.y - 8);
      ctx.quadraticCurveTo(this.x - w * 0.9, this.y - 8 - h * 0.6, this.x + sway, this.y - 8 - h);
      ctx.quadraticCurveTo(this.x + w * 0.9, this.y - 8 - h * 0.6, this.x + w, this.y - 8);
      ctx.closePath();
      ctx.fillStyle = c;
      ctx.fill();
    }
    // Sparks rising.
    for (let i = 0; i < 5; i++) {
      const k = (this.t * 0.8 + i / 5) % 1;
      ctx.globalAlpha = this.alpha * (1 - k);
      ctx.fillStyle = '#f59f00';
      ctx.beginPath(); ctx.arc(this.x + Math.sin(i * 3 + k * 6) * 10, this.y - 30 - k * 70, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    // A curl of smoke.
    ctx.globalAlpha = this.alpha * 0.35;
    ctx.strokeStyle = '#8c959f'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let j = 0; j <= 10; j++) ctx.lineTo(this.x + Math.sin(j * 0.8 + this.t * 2) * 6, this.y - 60 - j * 4);
    ctx.stroke();
    ctx.globalAlpha = this.alpha;
    // A marshmallow on a stick, from the stickman's hand to over the fire.
    if (this.roast) {
      const [hx, hy] = this.roast.skeleton().armA.hand;
      const tip = [this.x + 4, this.y - 44];
      drawPaths(ctx, [R([[hx, hy], tip], 7, { wobble: 0.3 })], 1, { color: '#8a5a2b', width: 2 });
      const brown = Math.min(1, this.roastT / 8);
      ctx.fillStyle = `rgb(${255 - 90 * brown}, ${250 - 140 * brown}, ${240 - 180 * brown})`;
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(tip[0], tip[1], 6, 4.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}

// A little house that draws itself; its window lights up while someone is inside.
export class House {
  constructor(x, y) {
    Object.assign(this, { x, y, progress: 0, alpha: 1, done: false, idle: true, inside: false, glow: 0 });
    const w = 92, h = 64;
    this.w = w; this.h = h;
    this.paths = [
      R([[x - w / 2, y], [x - w / 2, y - h], [x + w / 2, y - h], [x + w / 2, y], [x - w / 2, y]], 21),
      R([[x - w / 2 - 10, y - h + 2], [x, y - h - 46], [x + w / 2 + 10, y - h + 2]], 22),
      R([[x + 26, y - h - 26], [x + 26, y - h - 46], [x + 36, y - h - 46], [x + 36, y - h - 18]], 23), // chimney
      R([[x - 30, y], [x - 30, y - 38], [x - 8, y - 38], [x - 8, y]], 24),                             // door
      R([[x + 8, y - 44], [x + 32, y - 44], [x + 32, y - 22], [x + 8, y - 22], [x + 8, y - 44]], 25),     // window
      R([[x + 20, y - 44], [x + 20, y - 22]], 26), R([[x + 8, y - 33], [x + 32, y - 33]], 27),
    ];
  }
  door() { return [this.x - 19, this.y]; }
  update(dt) { this.glow += ((this.inside ? 1 : 0) - this.glow) * Math.min(1, dt * 4); }
  bounds() { return { x: this.x - this.w / 2 - 14, y: this.y - this.h - 52, w: this.w + 28, h: this.h + 56 }; }
  draw(ctx) {
    if (this.alpha <= 0 || this.progress <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    if (this.progress >= 1) { // a paper fill so it reads on any background
      ctx.fillStyle = 'rgba(255,253,246,0.92)';
      ctx.fillRect(this.x - this.w / 2, this.y - this.h, this.w, this.h);
      ctx.beginPath(); ctx.moveTo(this.x - this.w / 2 - 10, this.y - this.h + 2); ctx.lineTo(this.x, this.y - this.h - 46); ctx.lineTo(this.x + this.w / 2 + 10, this.y - this.h + 2); ctx.closePath();
      ctx.fillStyle = 'rgba(232,89,12,0.75)'; ctx.fill();
      if (this.glow > 0.02) { ctx.fillStyle = `rgba(255,212,59,${0.85 * this.glow})`; ctx.fillRect(this.x + 8, this.y - 44, 24, 22); }
    }
    drawPaths(ctx, this.paths, this.progress, { color: INK, width: 2.2 });
    ctx.restore();
  }
}

// A garden: a hill draws itself, a tree grows, flowers pop up one after another.
export class Garden {
  constructor(x, y) {
    Object.assign(this, { x, y, t: 0, progress: 0, grow: 0, alpha: 1, done: false, idle: true });
    const hill = Array.from({ length: 25 }, (_, i) => { const k = i / 24; return [x - 120 + 240 * k, y - Math.sin(k * Math.PI) * 34]; });
    this.hill = [R(hill, 31)];
    this.trunk = R([[x + 40, y - 26], [x + 42, y - 78]], 32);
    this.flowers = [-90, -62, -30, 2, 74, 98].map((dx, i) => ({ x: x + dx, y: y - Math.sin(((dx + 120) / 240) * Math.PI) * 34, c: ['#d6336c', '#f59f00', '#7048e8', '#e8590c', '#1c7ed6', '#d6336c'][i], at: 0.25 + i * 0.1 }));
  }
  update(dt) { this.t += dt; }
  bounds() { return { x: this.x - 126, y: this.y - 150, w: 252, h: 154 }; }
  draw(ctx) {
    if (this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    drawPaths(ctx, this.hill, this.progress, { color: '#2b8a3e', width: 2.4 });
    if (this.grow > 0) {
      const g = Math.min(1, this.grow);
      const [x, y] = [this.x + 42, this.y - 26];
      ctx.save();
      ctx.translate(x, y); ctx.scale(g, g); ctx.translate(-x, -y);
      drawPaths(ctx, [this.trunk], 1, { color: '#8a5a2b', width: 4 });
      ctx.fillStyle = 'rgba(64,192,87,0.85)';
      for (const [dx, dy, r] of [[0, -84, 22], [-16, -72, 16], [16, -72, 16]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy + 26 - 26, r, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
      for (const [dx, dy, r] of [[0, -84, 22], [-16, -72, 16], [16, -72, 16]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
      for (const f of this.flowers) {
        const k = Math.max(0, Math.min(1, (this.grow - f.at) * 4));
        if (k <= 0) continue;
        const sway = Math.sin(this.t * 2 + f.x) * 2;
        ctx.strokeStyle = '#2b8a3e'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + sway, f.y - 16 * k); ctx.stroke();
        ctx.fillStyle = f.c;
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; ctx.beginPath(); ctx.arc(f.x + sway + Math.cos(a) * 4 * k, f.y - 16 * k + Math.sin(a) * 4 * k, 2.8 * k, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(f.x + sway, f.y - 16 * k, 2.2 * k, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
}
