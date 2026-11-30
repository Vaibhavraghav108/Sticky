// The things some ready-made moves hold or throw (renderer/engine/moves.js): a sword, a ball that
// gets kicked, a bow and its arrow, a skipping rope, an energy beam… Ported from Mascotte
// Stickman's Dessin.Objet (MIT, see assets/moves/LICENSE), redrawn in our ink style (ink line
// + white halo) instead of their light grey. Minecraft items are not included.
//
// Their numbers are pixels of a stickman facing right with the ground at y = 0 (up is negative).
// Here they are placed on OUR skeleton's joints: at(p, dx, dy) moves from a joint by their
// pixels (mirrored when facing left), abs(x, y) is a spot relative to the stickman's ground spot.

import { INK, HALO } from './sketch.js';

const K = ((30 + 5) * 1.3) / 38; // their pixels → ours (same as MOVE_K in stickman.js)

// Things that fly off (a kicked ball, an arrow…): how far past the body they can go, for bounds().
export const FAR_PROPS = new Set(['ballonpied', 'ballontir', 'ballonroule', 'javelot', 'shuriken', 'boule', 'rayon', 'arc']);
export const PROP_REACH = 720 * K;

export function drawMoveProp(ctx, a, sk, obj, phase) {
  const f = a.facing;
  const M1 = sk.armA.hand, C1 = sk.armA.elbow, M2 = sk.armB.hand;
  const P1 = sk.legA.foot, P2 = sk.legB.foot, G1 = sk.legA.knee;
  const hip = sk.hip, neck = sk.neckTop, head = sk.head;
  const gx = a.x, gy = a.y + (a.yOff || 0) + (a.bob || 0);
  const tint = a.color && a.color !== INK ? a.color : '#e8590c';
  const F = 2 * Math.PI * phase;
  const at = (p, dx = 0, dy = 0) => [p[0] + dx * K * f, p[1] + dy * K];
  const abs = (x, y) => [gx + x * K * f, gy + y * K];
  const lx = (p) => (p[0] - gx) / (K * f); // a world x back into their units (for their "o.M1.X + …")
  let ab = [M1[0] - C1[0], M1[1] - C1[1]];
  const L = Math.hypot(ab[0], ab[1]) || 1;
  ab = [ab[0] / L, ab[1] / L]; // forearm direction (already mirrored)
  const along = (p, n) => [p[0] + ab[0] * n * K, p[1] + ab[1] * n * K];
  const across = [-ab[1], ab[0]];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Every shape twice: a white halo, then ink (or a colour).
  const stroke = (draw, w = 2.2, color = INK) => {
    ctx.beginPath(); draw(); ctx.strokeStyle = HALO; ctx.lineWidth = w + 3.5; ctx.stroke();
    ctx.beginPath(); draw(); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
  };
  const line = (p, q, w, color) => stroke(() => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }, w, color);
  const ball = (c, r, fill = '#fffdf6', color = INK) => {
    ctx.beginPath(); ctx.ellipse(c[0], c[1], r * K, r * K, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
    stroke(() => ctx.ellipse(c[0], c[1], r * K, r * K, 0, 0, Math.PI * 2), 1.6, color);
  };
  const ring = (c, rx, ry, w = 1.6, color = INK, alpha = 1) => {
    ctx.save(); ctx.globalAlpha *= alpha;
    stroke(() => ctx.ellipse(c[0], c[1], Math.max(0.1, rx * K), Math.max(0.1, ry * K), 0, 0, Math.PI * 2), w, color);
    ctx.restore();
  };
  const quad = (p, c, q, w, color) => stroke(() => { ctx.moveTo(p[0], p[1]); ctx.quadraticCurveTo(c[0], c[1], q[0], q[1]); }, w, color);

  switch (obj) {
    case 'epee': case 'club': case 'raquette': {
      const len = obj === 'epee' ? 48 : obj === 'club' ? 52 : 30;
      const tip = along(M1, len);
      line(M1, tip, 2.4);
      if (obj === 'epee') { const g = along(M1, 6); line([g[0] + across[0] * 6 * K, g[1] + across[1] * 6 * K], [g[0] - across[0] * 6 * K, g[1] - across[1] * 6 * K], 2.4); }
      else if (obj === 'club') line(tip, [tip[0] + across[0] * 8 * K, tip[1] + across[1] * 8 * K], 2.4);
      else { const c = along(tip, 10); ring(c, 9, 12); }
      break;
    }
    case 'baton': { // a staff twirled
      const ax = [Math.cos(2 * F) * 44 * K * f, Math.sin(2 * F) * 44 * K];
      line([M1[0] + ax[0], M1[1] + ax[1]], [M1[0] - ax[0], M1[1] - ax[1]], 2.4);
      break;
    }
    case 'baton2': case 'haltere': { // held in both hands
      let ax = [M1[0] - M2[0], M1[1] - M2[1]]; let n = Math.hypot(ax[0], ax[1]);
      if (n < 4 * K) { ax = [f, 0]; n = 1; }
      ax = [ax[0] / n, ax[1] / n];
      const out = (obj === 'haltere' ? 12 : 34) * K;
      const p = [M1[0] + ax[0] * out, M1[1] + ax[1] * out], q = [M2[0] - ax[0] * out, M2[1] - ax[1] * out];
      line(p, q, 2.6);
      if (obj === 'haltere') { ball(p, 7, '#57606a'); ball(q, 7, '#57606a'); }
      break;
    }
    case 'corde': { // skipping rope
      const mid = [(M1[0] + M2[0]) / 2, (M1[1] + M2[1]) / 2 + 95 * K * Math.cos(F)];
      quad(M1, mid, M2, 1.6);
      break;
    }
    case 'ballonpied': case 'ballontir': case 'ballonroule': case 'ballonmain': {
      let b;
      if (obj === 'ballonmain') b = [M1[0] + 4 * K * f, M1[1] + 8 * K + (gy - M1[1] - 16 * K) * Math.abs(Math.sin(F))];
      else if (obj === 'ballonpied') { const k = Math.max(0, phase - 0.42); b = phase < 0.42 ? abs(26, -7) : abs(lx(P1) + 8 + 520 * k, -7 - 300 * k + 420 * k * k); }
      else if (obj === 'ballonroule') { const k = Math.max(0, phase - 0.6); b = phase < 0.6 ? at(M1, 0, 8) : abs(lx(M1) + 430 * k, -7); }
      else { const k = Math.max(0, phase - 0.5); b = phase < 0.5 ? at(M1, 2, -8) : [M1[0] + 330 * k * K * f, M1[1] + (-8 - 420 * k + 900 * k * k) * K]; }
      ball(b, 7);
      break;
    }
    case 'planche': { // a plank under the feet
      const x0 = Math.min(P1[0], P2[0]) - 12 * K, x1 = Math.max(P1[0], P2[0]) + 12 * K;
      line([x0, gy], [x1, gy], 3);
      break;
    }
    case 'laptop': { // on the knees
      const p = at(G1, -16, -5), q = at(G1, 8, -5);
      line(p, q, 2.2); line(q, [q[0] + 8 * K * f, q[1] - 18 * K], 2.2);
      break;
    }
    case 'livre': case 'telephone': {
      const w = (obj === 'livre' ? 16 : 6) * K, h = 11 * K;
      ctx.beginPath(); ctx.rect(M1[0] - w / 2, M1[1] - h, w, h); ctx.fillStyle = '#fffdf6'; ctx.fill();
      stroke(() => ctx.rect(M1[0] - w / 2, M1[1] - h, w, h), 1.6);
      break;
    }
    case 'crayon': line(M1, along(M1, 14), 2.6, '#d4a72c'); break;
    case 'assise': { // the block it sits on: a small stool
      const p = abs(-44, -24), w = 30 * K;
      ctx.beginPath(); ctx.rect(p[0] - w / 2, p[1], w, 24 * K); ctx.fillStyle = '#fffdf6'; ctx.fill();
      stroke(() => ctx.rect(p[0] - w / 2, p[1], w, 24 * K), 1.8);
      break;
    }
    case 'marteau': {
      const tip = along(M1, 40);
      line(M1, tip, 2.4);
      line([tip[0] - across[0] * 11 * K, tip[1] - across[1] * 11 * K], [tip[0] + across[0] * 11 * K, tip[1] + across[1] * 11 * K], 5, '#57606a');
      if (phase > 0.36 && phase < 0.8) { const k = (phase - 0.36) / 0.44; ring(abs(lx(M1) + 20, -2), 16 + 120 * k, 3 + 12 * k, 1.4, INK, 1 - k); }
      break;
    }
    case 'javelot': {
      const k = Math.max(0, phase - 0.39);
      const c = phase < 0.39 ? M1 : [M1[0] + 760 * k * K * f, M1[1] + (-20 - 120 * k + 500 * k * k) * K];
      let ax = phase < 0.39 ? [0.95, -0.3] : [1, -0.25 + 1.2 * k];
      const n = Math.hypot(ax[0], ax[1]); ax = [ax[0] / n * f, ax[1] / n];
      line([c[0] - ax[0] * 34 * K, c[1] - ax[1] * 34 * K], [c[0] + ax[0] * 34 * K, c[1] + ax[1] * 34 * K], 2.2);
      break;
    }
    case 'barre': { // a bar held overhead (pull-ups)
      const y = Math.min(M1[1], M2[1]) - 2 * K;
      line([M1[0] - 34 * K, y], [M1[0] + 34 * K, y], 3, '#57606a');
      break;
    }
    case 'cerceau': ring(at(hip, 9 * Math.cos(F), -6), 27, 7, 2.2, '#d6336c'); break;
    case 'balai': {
      let ax = [M1[0] - M2[0], M1[1] - M2[1]]; let n = Math.hypot(ax[0], ax[1]);
      if (n < 3 * K) { ax = [0.5 * f, 1]; n = Math.hypot(0.5, 1); }
      ax = [ax[0] / n, ax[1] / n];
      const reach = Math.max(10 * K, Math.min(70 * K, (gy - M1[1]) / Math.max(0.2, ax[1])));
      const low = [M1[0] + ax[0] * reach, M1[1] + ax[1] * reach];
      line([M2[0] - ax[0] * 10 * K, M2[1] - ax[1] * 10 * K], low, 2.2);
      line(at(low, -8, -3), at(low, 8, -3), 4, '#d4a72c');
      break;
    }
    case 'canne': { // a fishing rod
      const tip = at(M1, 46, -34), float = [tip[0] + 4 * K * Math.sin(F), tip[1] + 96 * K];
      line(M1, tip, 1.8);
      ctx.save(); ctx.globalAlpha *= 0.6; line(tip, float, 1); ctx.restore();
      ball(float, 3, '#e8590c', '#e8590c');
      break;
    }
    case 'parapluie': {
      const top = at(M1, 0, -46);
      line(M1, top, 1.8);
      const l = at(top, -30, 8), r = at(top, 30, 8), c = at(top, 0, -26);
      ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.quadraticCurveTo(c[0], c[1], r[0], r[1]); ctx.closePath();
      ctx.fillStyle = tint; ctx.globalAlpha *= 0.9; ctx.fill(); ctx.globalAlpha /= 0.9;
      stroke(() => { ctx.moveTo(l[0], l[1]); ctx.quadraticCurveTo(c[0], c[1], r[0], r[1]); ctx.closePath(); }, 1.8);
      break;
    }
    case 'guitare': {
      const body = [hip[0] + (neck[0] - hip[0]) * 0.42 + 9 * K * f, hip[1] + (neck[1] - hip[1]) * 0.42];
      let nk = [M2[0] - body[0], M2[1] - body[1]]; const n = Math.hypot(nk[0], nk[1]) || 1; nk = [nk[0] / n, nk[1] / n];
      line(body, [M2[0] + nk[0] * 7 * K, M2[1] + nk[1] * 7 * K], 2.4);
      ctx.beginPath(); ctx.ellipse(body[0], body[1], 10 * K, 8 * K, 0, 0, Math.PI * 2); ctx.fillStyle = tint; ctx.fill();
      stroke(() => ctx.ellipse(body[0], body[1], 10 * K, 8 * K, 0, 0, Math.PI * 2), 1.6);
      break;
    }
    case 'micro': line(M1, at(M1, 3, -9), 2.2); ball(at(M1, 4, -12), 4, '#57606a'); break;
    case 'ballonjongle': ball(at(P1, 6, -9 - 55 * Math.abs(Math.cos(F / 2))), 7); break;
    case 'rayon': if (phase > 0.45 && phase < 0.86) { // an energy beam
      const hands = [(M1[0] + M2[0]) / 2 + 6 * K * f, (M1[1] + M2[1]) / 2];
      const vib = 1 + 0.25 * Math.sin(phase * 90), end = [hands[0] + 150 * K * f, hands[1]];
      ctx.save(); ctx.globalAlpha *= 0.55;
      ctx.beginPath(); ctx.moveTo(hands[0], hands[1]); ctx.lineTo(end[0], end[1]); ctx.strokeStyle = tint; ctx.lineWidth = 14 * vib; ctx.stroke();
      ctx.restore();
      ctx.beginPath(); ctx.moveTo(hands[0], hands[1]); ctx.lineTo(end[0], end[1]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4 * vib; ctx.stroke();
    } break;
    case 'arc': { // a bow; the arrow flies off at mid-move
      const fist = M2, top = at(fist, -4, -26), bot = at(fist, -4, 26);
      quad(top, at(fist, 14, 0), bot, 2.2);
      const fly = Math.max(0, phase - 0.52);
      const arrow = phase < 0.52 ? [f > 0 ? Math.min(fist[0] - 8 * K, M1[0]) : Math.max(fist[0] + 8 * K, M1[0]), fist[1]] : [fist[0] + 700 * fly * K * f, fist[1]];
      if (phase > 0.15) line(arrow, at(arrow, 30, 0), 1.6);
      if (phase < 0.52) { line(top, M1, 1); line(bot, M1, 1); }
      break;
    }
    case 'shuriken': if (phase > 0.32) {
      const k = phase - 0.32, c = [M1[0] + 520 * k * K * f, M1[1] - 10 * K];
      const b = [Math.cos(40 * k) * 7 * K, Math.sin(40 * k) * 7 * K], o = [-b[1], b[0]];
      line([c[0] - b[0], c[1] - b[1]], [c[0] + b[0], c[1] + b[1]], 2.2);
      line([c[0] - o[0], c[1] - o[1]], [c[0] + o[0], c[1] + o[1]], 2.2);
    } break;
    case 'bouclier': { const m = at(M1, 6, 0); quad(at(m, -6, -24), at(m, 14, 0), at(m, -6, 24), 3.2); break; }
    case 'jongle':
      for (let i = 0; i < 3; i++) {
        const k = (phase + i / 3) % 1;
        ball([M2[0] + (M1[0] - M2[0]) * k + 4 * K * f, Math.min(M1[1], M2[1]) - (6 + 150 * k * (1 - k)) * K], 4.5, ['#cf222e', '#0969da', '#1a7f37'][i], ['#cf222e', '#0969da', '#1a7f37'][i]);
      }
      break;
    case 'yoyo': { const low = [M1[0], M1[1] + (8 + 34 * (0.5 - 0.5 * Math.cos(F))) * K]; line(M1, low, 1); ball(low, 5, tint); break; }
    case 'boule': { // an energy ball charged in the hands, then thrown
      const hands = [(M1[0] + M2[0]) / 2, (M1[1] + M2[1]) / 2];
      const charge = Math.min(1, phase / 0.55), shot = Math.max(0, phase - 0.57);
      const c = [hands[0] + (8 + 700 * shot) * K * f, hands[1]];
      const r = (4 + 12 * charge) * K;
      const g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], r * 2.2);
      g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.beginPath(); ctx.arc(c[0], c[1], r * 2.2, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); ctx.arc(c[0], c[1], r * 0.7, 0, Math.PI * 2); ctx.fillStyle = tint; ctx.fill();
      break;
    }
    case 'onde': if (phase > 0.43) { const k = (phase - 0.43) / 0.57; ring(abs(lx(hip), -2), 20 + 150 * k, 4 + 16 * k, 1.8, tint, 1 - k); } break;
    case 'aura':
      for (let i = 0; i < 7; i++) {
        const k = (phase * 3 + i * 0.37) % 1, x = lx(hip) - 30 + i * 10 + 4 * Math.sin(i * 2.1);
        ctx.save(); ctx.globalAlpha *= 0.8 * (1 - k); line(abs(x, -10 - 90 * k), abs(x, -24 - 90 * k), 1.6, tint); ctx.restore();
      }
      break;
    default: break;
  }
  ctx.restore();
}
