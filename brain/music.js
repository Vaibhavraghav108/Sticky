// "Dances to music" (setting `music`, off by default; Linux): is the computer playing music, and
// at what tempo? Reads ONLY the loudness of what the speakers play (PulseAudio/PipeWire monitor
// of the default output, through `parec`, 8 kHz mono, ~2 KB/s): nothing is recorded, kept or
// sent. A steady beat (regular loudness peaks 0.3–1 s apart) counts as music; talking doesn't.
// macOS would need Screen Recording permission for the system audio: not done.

const { spawn, execFile } = require('child_process');

// The beat detector, fed one loudness value (RMS 0..1) every 50 ms. Returns the state
// { playing, beat } (beat = seconds between beats). Kept apart so it can be tested.
function beatDetector() {
  let avg = 0, lastBeat = 0, intervals = [], musicSince = 0, quietSince = 0;
  let state = { playing: false, beat: 0.5 };
  return (e, now) => {
    // A beat: clearly louder than the last second's average, not too soon after the last one.
    if (e > 0.02 && e > avg * 1.45 && now - lastBeat > 280) {
      if (lastBeat) intervals = [...intervals, (now - lastBeat) / 1000].slice(-8);
      lastBeat = now;
    }
    avg = avg * 0.95 + e * 0.05;
    // Music = steady beats (regular intervals, maybe skipping one) for a few seconds.
    let steady = false, beat = state.beat;
    if (intervals.length >= 5 && now - lastBeat < 2000) {
      const s = [...intervals].sort((a, b) => a - b);
      const med = s[Math.floor(s.length / 2)];
      const close = intervals.filter((x) => Math.abs(x - med) < med * 0.2 || Math.abs(x - med * 2) < med * 0.25).length;
      steady = med >= 0.3 && med <= 1.0 && close >= intervals.length - 1;
      if (steady) beat = med;
    }
    if (steady) { quietSince = 0; if (!musicSince) musicSince = now; } else if (!quietSince) quietSince = now;
    const playing = state.playing ? !(quietSince && now - quietSince > 3000) : !!(musicSince && now - musicSince > 2500);
    if (!steady && !playing) musicSince = 0;
    if (playing !== state.playing || Math.abs(beat - state.beat) > 0.03) state = { playing, beat };
    return state;
  };
}

class MusicWatch {
  constructor(onChange) {
    this.onChange = onChange; // ({ playing, beat }) beat = seconds between beats
    this.proc = null;
    this.state = { playing: false, beat: 0.5 };
  }

  start() {
    if (this.proc || process.platform !== 'linux') return;
    execFile('pactl', ['get-default-sink'], { timeout: 2000 }, (err, out) => {
      if (err || this.proc || this.stopped) return;
      const sink = String(out).trim();
      if (!sink) return;
      this.listen(`${sink}.monitor`);
    });
    this.stopped = false;
  }

  listen(source) {
    const p = spawn('parec', ['-d', source, '--format=s16le', '--rate=8000', '--channels=1', '--latency-msec=60', '--raw'], { stdio: ['ignore', 'pipe', 'ignore'] });
    this.proc = p;
    const WIN = 400; // samples per loudness window = 50 ms
    const feed = beatDetector();
    let buf = Buffer.alloc(0);
    const t0 = Date.now();
    p.stdout.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= WIN * 2) {
        let e = 0;
        for (let i = 0; i < WIN; i++) { const v = buf.readInt16LE(i * 2) / 32768; e += v * v; }
        buf = buf.subarray(WIN * 2);
        const st = feed(Math.sqrt(e / WIN), Date.now() - t0);
        if (st !== this.state) { this.state = st; this.onChange(st); }
      }
    });
    p.on('exit', () => { if (this.proc === p) this.proc = null; });
    p.on('error', () => { if (this.proc === p) this.proc = null; });
  }

  stop() {
    this.stopped = true;
    if (this.proc) { try { this.proc.kill(); } catch {} this.proc = null; }
    if (this.state.playing) { this.state = { playing: false, beat: this.state.beat }; this.onChange(this.state); }
  }
}

module.exports = { MusicWatch, beatDetector };
