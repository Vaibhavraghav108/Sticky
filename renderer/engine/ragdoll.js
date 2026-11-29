// A real ragdoll (owner: "true ragdoll physics where every limb flops on its own"): the joints
// become points with Verlet physics, held together by bone-length links. Dragged by the head, the
// body swings and every limb flops; thrown, it flies, bounces off the screen edges and crumples
// on the floor. Stickman.skeleton() draws these points while a ragdoll is active; when it comes
// to rest, Stickman.fromRagdoll() turns the pose back into joint angles (so a get-up move can
// start from exactly how it landed). Stage units, y down.

const NAMES = ['head', 'neck', 'hip', 'eA', 'hA', 'eB', 'hB', 'kA', 'fA', 'kB', 'fB'];

export class Ragdoll {
  constructor(sk, headR) {
    const P = ([x, y]) => ({ x, y, px: x, py: y });
    this.p = {
      head: P(sk.head), neck: P(sk.chest), hip: P(sk.hip),
      eA: P(sk.armA.elbow), hA: P(sk.armA.hand), eB: P(sk.armB.elbow), hB: P(sk.armB.hand),
      kA: P(sk.legA.knee), fA: P(sk.legA.foot), kB: P(sk.legB.knee), fB: P(sk.legB.foot),
    };
    this.headR = headR;
    const d = (a, b) => Math.hypot(this.p[a].x - this.p[b].x, this.p[a].y - this.p[b].y);
    // Bones: fixed lengths.
    this.links = [['head', 'neck'], ['neck', 'hip'], ['neck', 'eA'], ['eA', 'hA'], ['neck', 'eB'], ['eB', 'hB'],
      ['hip', 'kA'], ['kA', 'fA'], ['hip', 'kB'], ['kB', 'fB']].map(([a, b]) => [a, b, d(a, b)]);
    // Soft limits (only push apart): the neck can't fold the head into the chest, and an arm or a
    // leg can't fold completely flat on itself. Without these it looks like a pile of sticks.
    const L = Object.fromEntries(this.links.map(([a, b, l]) => [`${a}-${b}`, l]));
    this.mins = [
      ['head', 'hip', (L['head-neck'] + L['neck-hip']) * 0.82],
      ['neck', 'hA', (L['neck-eA'] + L['eA-hA']) * 0.35], ['neck', 'hB', (L['neck-eB'] + L['eB-hB']) * 0.35],
      ['hip', 'fA', (L['hip-kA'] + L['kA-fA']) * 0.45], ['hip', 'fB', (L['hip-kB'] + L['kB-fB']) * 0.45],
      ['kA', 'kB', 4], ['head', 'kA', L['neck-hip'] * 0.9], ['head', 'kB', L['neck-hip'] * 0.9],
    ];
    this.pin = null;        // [x, y]: the head follows this (dragging)
    this.box = null;        // { x0, x1, y0, floor }: walls and floor (flying)
    this.restT = 0;
    this.bounced = 0;       // collisions this step (for a sound / dust)
  }

  // Everyone moves at (vx, vy) units/s (a throw); the head a bit faster so it turns over.
  launch(vx, vy, dt = 1 / 60) {
    for (const n of NAMES) {
      const p = this.p[n], k = n === 'head' ? 1.15 : n === 'fA' || n === 'fB' ? 0.85 : 1;
      p.px = p.x - vx * k * dt; p.py = p.y - vy * k * dt;
    }
  }

  step(dt, gravity = 2600) {
    dt = Math.min(dt, 1 / 30);
    if (dt <= 0) return;
    this.bounced = 0;
    const subs = 2, h = dt / subs;
    for (let s = 0; s < subs; s++) {
      for (const n of NAMES) {
        const p = this.p[n];
        const vx = (p.x - p.px) * 0.995, vy = (p.y - p.py) * 0.995;
        p.px = p.x; p.py = p.y;
        p.x += vx; p.y += vy + gravity * h * h;
      }
      for (let it = 0; it < 8; it++) {
        if (this.pin) { const hd = this.p.head; hd.x = this.pin[0]; hd.y = this.pin[1]; }
        for (const [a, b, len] of this.links) this.solve(this.p[a], this.p[b], len, false);
        for (const [a, b, len] of this.mins) this.solve(this.p[a], this.p[b], len, true);
        if (this.box) this.collide();
      }
      if (this.pin) { const hd = this.p.head; hd.x = this.pin[0]; hd.y = this.pin[1]; }
    }
    // At rest: nothing moves for a moment (only when flying, not while held).
    let fast = 0;
    for (const n of NAMES) { const p = this.p[n]; fast = Math.max(fast, Math.hypot(p.x - p.px, p.y - p.py) / h); }
    this.speed = fast;
    this.restT = !this.pin && fast < 40 ? this.restT + dt : 0;
  }

  solve(a, b, len, onlyApart) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1e-6;
    if (onlyApart && d >= len) return;
    const k = ((d - len) / d) * 0.5;
    // The pinned head doesn't move: the other end takes it all.
    const wa = this.pin && a === this.p.head ? 0 : 1, wb = this.pin && b === this.p.head ? 0 : 1;
    const t = wa + wb || 1;
    a.x += dx * k * (2 * wa / t); a.y += dy * k * (2 * wa / t);
    b.x -= dx * k * (2 * wb / t); b.y -= dy * k * (2 * wb / t);
  }

  collide() {
    const { x0, x1, y0, floor } = this.box;
    for (const n of NAMES) {
      const p = this.p[n], r = n === 'head' ? this.headR : 2;
      if (p.y > floor - r) {
        const vy = p.y - p.py;
        p.y = floor - r;
        if (vy > 4) this.bounced++;
        p.py = p.y + vy * 0.3;                 // a small bounce
        p.px = p.x - (p.x - p.px) * 0.55;      // friction on the floor
      }
      if (p.x < x0 + r) { const vx = p.x - p.px; p.x = x0 + r; p.px = p.x + vx * 0.5; if (vx < -4) this.bounced++; }
      if (p.x > x1 - r) { const vx = p.x - p.px; p.x = x1 - r; p.px = p.x + vx * 0.5; if (vx > 4) this.bounced++; }
      if (p.y < y0 + r) { const vy = p.y - p.py; p.y = y0 + r; p.py = p.y + vy * 0.5; }
    }
  }

  // The points in the shape Stickman.skeleton() returns.
  skeleton() {
    const q = (n) => [this.p[n].x, this.p[n].y];
    const neck = q('neck'), head = q('head');
    const neckTop = [neck[0] + (head[0] - neck[0]) * 0.32, neck[1] + (head[1] - neck[1]) * 0.32];
    return {
      hip: q('hip'), chest: neck, neckTop, head, shoulder: neck,
      armA: { elbow: q('eA'), hand: q('hA') }, armB: { elbow: q('eB'), hand: q('hB') },
      legA: { knee: q('kA'), foot: q('fA') }, legB: { knee: q('kB'), foot: q('fB') },
    };
  }
}
