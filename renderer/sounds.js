// Little sound effects, computed on the fly with Web Audio: no audio files (like Mascotte
// Stickman, whose idea this is). OFF by default (setting `sounds`): an app that explains things
// shouldn't make noise unless asked. Each sound is a few oscillators/noise for <0.3 s.

let ac = null;
let on = false;
let noise = null;
const VOL = 0.22;

export function setSounds(v) { on = !!v; }
export const soundsOn = () => on;

function ctx() {
  if (!ac) {
    try { ac = new AudioContext(); } catch { return null; }
    noise = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  return ac;
}

function tone(c, { f0, f1 = f0, dur, type = 'sine', vol = 1, at = 0 }) {
  const t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(VOL * vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function hiss(c, { dur, f0 = 800, f1 = f0, q = 1, vol = 1, type = 'bandpass', at = 0 }) {
  const t = c.currentTime + at;
  const s = c.createBufferSource(), bq = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noise;
  bq.type = type; bq.Q.value = q;
  bq.frequency.setValueAtTime(f0, t);
  bq.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(VOL * vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(bq).connect(g).connect(c.destination);
  s.start(t); s.stop(t + dur + 0.02);
}

const SOUNDS = {
  pop: (c) => tone(c, { f0: 520, f1: 900, dur: 0.08, vol: 0.8 }),           // a high five, a clap
  coup: (c) => { hiss(c, { dur: 0.12, f0: 300, f1: 120, type: 'lowpass', vol: 1.2 }); tone(c, { f0: 140, f1: 60, dur: 0.12, vol: 0.7 }); },
  swish: (c) => hiss(c, { dur: 0.2, f0: 600, f1: 2400, q: 2, vol: 0.6 }),
  saut: (c) => tone(c, { f0: 300, f1: 700, dur: 0.15, type: 'triangle', vol: 0.6 }),
  atterrit: (c) => { tone(c, { f0: 110, f1: 50, dur: 0.14, vol: 0.9 }); hiss(c, { dur: 0.1, f0: 400, f1: 150, type: 'lowpass', vol: 0.6 }); },
  note: (c) => { tone(c, { f0: 784, dur: 0.12, type: 'triangle', vol: 0.5 }); tone(c, { f0: 1047, dur: 0.16, type: 'triangle', vol: 0.5, at: 0.1 }); },
  whoosh: (c) => hiss(c, { dur: 0.32, f0: 300, f1: 1600, q: 1.5, vol: 0.7 }),
  boing: (c) => tone(c, { f0: 180, f1: 420, dur: 0.18, type: 'triangle', vol: 0.6 }),
  poof: (c) => hiss(c, { dur: 0.22, f0: 1200, f1: 300, q: 0.7, vol: 0.5 }),
  tada: (c) => { for (const [f, at] of [[523, 0], [659, 0.08], [784, 0.16]]) tone(c, { f0: f, dur: 0.18, type: 'triangle', vol: 0.45, at }); },
  zap: (c) => tone(c, { f0: 1400, f1: 200, dur: 0.25, type: 'sawtooth', vol: 0.25 }),
  grow: (c) => tone(c, { f0: 120, f1: 520, dur: 0.6, type: 'triangle', vol: 0.4 }),
  shrink: (c) => tone(c, { f0: 520, f1: 120, dur: 0.45, type: 'triangle', vol: 0.4 }),
};

/** Play a sound by name (no-op when sounds are off or unknown). */
export function sound(name) {
  if (!on || !SOUNDS[name]) return;
  const c = ctx();
  if (c) try { SOUNDS[name](c); } catch {}
}
