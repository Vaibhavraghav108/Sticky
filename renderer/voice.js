// The stickman speaks its bubbles (setting `voice`, off by default). Audio is made by Kokoro in
// the main process (brain/voice.js), phrase by phrase (see phrases()); we ask for each phrase as
// soon as its line arrives (prefetch), so it is usually ready when the stickman gets there. The runner calls speak()
// from do_say and keeps the bubble up until the audio ends.
// Every English voice in kokoro-js, for Settings → Voice. Kokoro names: a = American, b = British;
// f = woman, m = man. Stars come from Kokoro's own grades (A/B ★★★, C ★★, D/F ★), best first.
export const VOICES = [
  { id: 'af_heart', name: 'Heart', stars: '★★★' },
  { id: 'af_bella', name: 'Bella', stars: '★★★' },
  { id: 'af_nicole', name: 'Nicole', stars: '★★★' },
  { id: 'af_aoede', name: 'Aoede', stars: '★★' },
  { id: 'af_kore', name: 'Kore', stars: '★★' },
  { id: 'af_sarah', name: 'Sarah', stars: '★★' },
  { id: 'af_alloy', name: 'Alloy', stars: '★★' },
  { id: 'af_nova', name: 'Nova', stars: '★★' },
  { id: 'af_sky', name: 'Sky', stars: '★★' },
  { id: 'af_jessica', name: 'Jessica', stars: '★' },
  { id: 'af_river', name: 'River', stars: '★' },
  { id: 'am_fenrir', name: 'Fenrir', stars: '★★' },
  { id: 'am_michael', name: 'Michael', stars: '★★' },
  { id: 'am_puck', name: 'Puck', stars: '★★' },
  { id: 'am_echo', name: 'Echo', stars: '★' },
  { id: 'am_eric', name: 'Eric', stars: '★' },
  { id: 'am_liam', name: 'Liam', stars: '★' },
  { id: 'am_onyx', name: 'Onyx', stars: '★' },
  { id: 'am_santa', name: 'Santa', stars: '★' },
  { id: 'am_adam', name: 'Adam', stars: '★' },
  { id: 'bf_emma', name: 'Emma', stars: '★★★' },
  { id: 'bf_isabella', name: 'Isabella', stars: '★★' },
  { id: 'bf_alice', name: 'Alice', stars: '★' },
  { id: 'bf_lily', name: 'Lily', stars: '★' },
  { id: 'bm_fable', name: 'Fable', stars: '★★' },
  { id: 'bm_george', name: 'George', stars: '★★' },
  { id: 'bm_lewis', name: 'Lewis', stars: '★' },
  { id: 'bm_daniel', name: 'Daniel', stars: '★' },
];
export const VOICE_GROUPS = [
  { prefix: 'af_', name: 'American women' },
  { prefix: 'am_', name: 'American men' },
  { prefix: 'bf_', name: 'British women' },
  { prefix: 'bm_', name: 'British men' },
];
const SAMPLE = "Hi! I'm your stickman. Tap me and I'll show you how it works!";
// Helpers get other voices, the same one every time for the same name.
const OTHERS = ['am_michael', 'bf_emma', 'am_puck', 'af_bella', 'bm_george', 'af_nicole', 'am_fenrir', 'bf_isabella', 'af_heart'];
const MAX_WAIT = 2500; // a sentence not ready by then stays silent (the lesson never waits longer)

// Teacher delivery (owner 2026-12-04: "not just reading the text, a teacher teaching"). Kokoro has
// no emotion control, so the feeling comes from pace and timing: a little faster when excited, slower
// when thinking or on a doubt, a beat of silence before an "aha", a real pause at "...".
const SPEED = { happy: 1.06, surprised: 1.06, aha: 0.97, curious: 0.98, think: 0.92, confused: 0.92, sad: 0.9, ouch: 0.95 };
const LEAD = { aha: 0.35, surprised: 0.3 }; // seconds of silence before the sentence
export const speedFor = (mood) => SPEED[mood] || 1;
// The mood a bubble shows (the same rule as Runner.do_say: given, or guessed from its last mark).
export function moodOf(step) {
  if (step?.mood) return String(step.mood);
  const t = String(step?.text || '').trim();
  return /!$/.test(t) ? 'happy' : /\?$/.test(t) ? 'curious' : null;
}
// What is said aloud: the spoken line (speak=) when Claude wrote one, else the bubble.

// Speech is made per phrase, not per bubble. Kokoro needs about half the audio's length to make
// it on a laptop CPU (Ryzen 5 5600H, 2026-12-04: 3.5 s for a 6 s sentence), and the bubble
// appears at once, so a whole sentence started 1-3.5 s late. The first phrase is kept short so
// the voice starts in under a second; later phrases are made while earlier ones play, trimmed of
// silence and joined with a natural pause (comma, full stop) or none (a split inside a clause).
const FIRST_WORDS = 6, MAX_WORDS = 14;
const SMALL = new Set(['a', 'an', 'the', 'to', 'of', 'and', 'or', 'but', 'so', 'that', 'which', 'who', 'in', 'on', 'at', 'for', 'with', 'by', 'from', 'into', 'is', 'are', 'was', 'because', 'when', 'then', 'like']);
// Cut `words` before a small word near `want` (3 words either side), else at `want`.
function cutAt(words, want) {
  for (let d = 0; d <= 3; d++) for (const i of [want - d, want + d]) {
    if (i >= 2 && i < words.length - 1 && SMALL.has(words[i].toLowerCase())) return i;
  }
  return want;
}
// A *stressed* word (speak="…it keeps only the *biggest* number."): a short pause before it, and
// its phrase is said a little slower (slow: true), the way a teacher leans on the key word.
export const STRESS_GAP = 0.18, STRESS_SPEED = 0.92;
export function phrases(text) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const groups = []; // { w: words, emph: starts at a stressed word }
  let cur = [], emph = false;
  for (const raw of words) {
    const w = raw.replace(/\*/g, '');
    if (!w) continue;
    if (/^["'(]?\*/.test(raw) && /[\p{L}\p{N}]/u.test(w)) { if (cur.length) groups.push({ w: cur, emph }); cur = []; emph = true; }
    cur.push(w);
    if (/([.!?;:,—।]|…)["')\]]*$/.test(w)) { groups.push({ w: cur, emph }); cur = []; emph = false; }
  }
  if (cur.length) groups.push({ w: cur, emph });
  const out = []; // { text, gap (seconds of pause before it), slow }
  let gap = 0;
  for (const { w, emph: stressed } of groups) {
    let g = w;
    if (stressed) gap = Math.max(gap, STRESS_GAP);
    const end = g[g.length - 1];
    // "..." is a teacher's pause (let it sink in, then the reveal); a dash a short one.
    const after = /(\.\.\.|…)["')\]]*$/.test(end) ? 0.5 : /[.!?।]["')\]]*$/.test(end) ? 0.22 : /—["')\]]*$/.test(end) ? 0.2 : /[,;:]["')\]]*$/.test(end) ? 0.12 : 0;
    // A short last bit joins the phrase before it (one-word phrases sound clipped); never the
    // stressed word, which is said on its own after its pause.
    if (out.length && g.length < 2 && gap < 0.2 && !stressed) { out[out.length - 1].text += ' ' + g.join(' '); gap = after; continue; }
    for (;;) {
      const max = out.length ? MAX_WORDS : FIRST_WORDS;
      if (g.length <= max + 1) break;
      const i = cutAt(g, out.length ? Math.ceil(g.length / 2) : max - 1);
      out.push({ text: g.slice(0, i).join(' '), gap, ...(stressed ? { slow: true } : {}) });
      g = g.slice(i);
      gap = 0;
    }
    out.push({ text: g.join(' '), gap, ...(stressed ? { slow: true } : {}) });
    gap = after;
  }
  return out;
}
// Kokoro pads each clip with silence; cut it to ~20 ms so joined phrases flow.
function trim(pcm, sr) {
  const keep = Math.round(sr * 0.02);
  let a = 0, b = pcm.length - 1;
  while (a < b && Math.abs(pcm[a]) < 0.008) a++;
  while (b > a && Math.abs(pcm[b]) < 0.008) b--;
  return pcm.subarray(Math.max(0, a - keep), Math.min(pcm.length, b + keep + 1));
}
const later = (ms) => new Promise((r) => setTimeout(() => r(null), ms));

// How loud the voice is, 60 times a second, 0 to 1: the stickman's mouth opens with it
// (Stickman.drawFace, voiceLevel) instead of flapping at a fixed rate, so it closes at pauses
// and between phrases (the volume method Live2D uses for lip sync on the web).
export const ENV_RATE = 60;
export function envelope(pcm, sr) {
  const step = Math.max(1, Math.round(sr / ENV_RATE));
  const n = Math.ceil(pcm.length / step);
  const rms = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const a = i * step, b = Math.min(pcm.length, a + step);
    for (let j = a; j < b; j++) s += pcm[j] * pcm[j];
    rms[i] = Math.sqrt(s / Math.max(1, b - a));
  }
  // Scaled to the phrase's loud parts (90th percentile), so a quiet voice still opens the mouth.
  const top = [...rms].sort((x, y) => x - y)[Math.floor(n * 0.9)] || 1e-6;
  const out = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.min(1, Math.max(0, (rms[i] / top - 0.08) / 0.92));
    v += (x - v) * (x > v ? 0.7 : 0.35); // opens fast, closes a little slower
    out[i] = v;
  }
  return out;
}

export class Voice {
  constructor(overlay, clock) {
    this.overlay = overlay;
    this.clock = clock;
    this.on = false;
    this.me = 'af_heart'; // the stickman's own voice (setting `voiceName`)
    this.cache = new Map(); // `${voice}|${phrase}` -> Promise<{ sr, pcm } | null>
    this.gen = 0; // bumped by stop(): speech still in progress belongs to an old lesson
    this.playing = new Set(); // AudioBufferSourceNodes
    this.previewing = new Set(); // a sample playing in Settings
    this.previewN = 0;
    this.ctx = null;
    // The lesson's Pause also pauses the voice.
    setInterval(() => {
      if (!this.ctx) return;
      if (this.clock.paused && this.ctx.state === 'running') this.ctx.suspend();
      else if (!this.clock.paused && this.ctx.state === 'suspended' && this.playing.size) this.ctx.resume();
    }, 100);
  }

  setOn(on) {
    this.on = !!on;
    if (!this.on) this.stop();
  }

  // A new voice for the stickman: sentences already made in the old voice are dropped.
  setMe(name) {
    if (!/^[ab][fm]_[a-z]+$/.test(name) || name === this.me) return;
    this.me = name;
    this.cache.clear();
  }

  voiceFor(who) {
    const id = String(who || 'me').replace(/\d+$/, ''); // army1, army2 → one voice for the group
    if (id === 'me' || !id) return this.me;
    const others = OTHERS.filter((v) => v !== this.me); // helpers never sound like the stickman
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return others[h % others.length];
  }

  // Settings: let the user hear a voice (only while the voice is on: the model is loaded then).
  async preview(name) {
    if (!this.on) return;
    const n = ++this.previewN;
    for (const s of [...this.previewing]) { try { s.stop(); } catch { /* already stopped */ } }
    const a = await this.overlay.voiceSay?.(SAMPLE, name).catch(() => null);
    if (!a || n !== this.previewN || !this.on) return;
    const src = this.start(a, this.previewing);
    src.onended = () => this.previewing.delete(src);
  }

  // Play { sr, pcm } now; the source is kept in `set` until it ends.
  start(a, set) {
    this.ctx ||= new AudioContext();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const pcm = a.pcm instanceof Float32Array ? a.pcm : new Float32Array(a.pcm);
    const buf = this.ctx.createBuffer(1, pcm.length, a.sr);
    buf.copyToChannel(pcm, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.ctx.destination);
    set.add(src);
    src.start();
    return src;
  }

  // The phrases of one bubble, each { gap, p: Promise<{ sr, pcm } | null> }, asked for in order.
  get(text, who, mood = null) {
    const voice = this.voiceFor(who), base = speedFor(mood);
    return phrases(text).map(({ text: t, gap, slow }) => {
      const speed = slow ? Math.max(0.75, Math.round(base * STRESS_SPEED * 100) / 100) : base;
      const key = `${voice}|${speed}|${t}`;
      if (!this.cache.has(key)) {
        this.cache.set(key, this.overlay.voiceSay?.(t, voice, speed).catch(() => null) ?? Promise.resolve(null));
        if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value);
      }
      return { gap, p: this.cache.get(key) };
    });
  }

  // A script line arrived: start making its audio now.
  prefetch(step) {
    if (!this.on || !step) return;
    if ((step.do === 'say' || step.do === 'think') && step.text) this.get(step.speak || step.text, step.who, moodOf(step));
    if (Array.isArray(step.steps)) for (const s of step.steps) this.prefetch(s);
  }

  // Play one bubble. Resolves (soon) to { end: Promise } once the first phrase starts, or null if
  // it is not ready in time; `end` resolves when the last phrase finishes or speech is stopped.
  async speak(text, who, mood = null) {
    if (!this.on || this.clock.aborted) return null;
    const gen = this.gen;
    const t0 = performance.now();
    this.track = []; // the last bubble's loudness is over (level: null until this one plays)
    const parts = this.get(text, who, mood);
    const first = await Promise.race([parts[0].p, later(MAX_WAIT)]);
    console.log(`[voice] ${first ? 'speaks' : 'silent (not ready)'} after ${Math.round(performance.now() - t0)} ms (${parts.length} phrase${parts.length > 1 ? 's' : ''}): ${String(text).slice(0, 40)}`);
    if (!first?.pcm?.length || !this.on || this.clock.aborted || gen !== this.gen || this.clock.paused) return null;
    this.ctx ||= new AudioContext();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    let at = this.ctx.currentTime;
    const play = (a, gap) => {
      const raw = a.pcm instanceof Float32Array ? a.pcm : new Float32Array(a.pcm);
      const pcm = trim(raw, a.sr);
      const buf = this.ctx.createBuffer(1, pcm.length, a.sr);
      buf.copyToChannel(pcm, 0);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.onended = () => this.playing.delete(src);
      this.playing.add(src);
      const when = Math.max(this.ctx.currentTime, at + gap);
      src.start(when);
      at = when + buf.duration;
      this.track.push({ start: when, end: at, env: envelope(pcm, a.sr) });
    };
    play(first, LEAD[mood] || 0);
    const end = (async () => {
      for (let i = 1; i < parts.length; i++) {
        const a = await Promise.race([parts[i].p, later(MAX_WAIT)]);
        if (gen !== this.gen || !this.on) return;
        if (a?.pcm?.length) play(a, parts[i].gap);
      }
      // The audio clock stands still while the lesson is paused, so this waits for it too.
      while (gen === this.gen && this.on && this.ctx.currentTime < at - 0.02) await later(40);
    })();
    return { end, ms: (at - this.ctx.currentTime) * 1000 };
  }

  // How loud the bubble being spoken is right now (0 to 1), or null when no audio has played for
  // it (not ready, voice off): the face then falls back to its plain talking flap.
  level() {
    if (!this.track?.length || !this.ctx) return null;
    const t = this.ctx.currentTime;
    for (const s of this.track) {
      if (t >= s.start && t < s.end) return s.env[Math.min(s.env.length - 1, Math.floor((t - s.start) * ENV_RATE))] || 0;
    }
    return 0; // between phrases, or before the first starts: the mouth is shut
  }

  // Stop talking now and drop sentences still being made (lesson stopped / new lesson).
  stop() {
    this.track = [];
    // A new generation: speak() calls still running drop their remaining phrases and their
    // `end` resolves (even in a suspended context, which never fires onended).
    this.gen++;
    for (const s of [...this.playing]) { try { s.stop(); } catch { /* already stopped */ } }
    this.playing.clear();
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
    this.cache.clear();
    this.overlay.voiceCancel?.();
  }
}
