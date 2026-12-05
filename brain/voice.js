// The stickman's voice (setting `voice`, off by default): Kokoro-82M (Apache-2.0) runs on
// this computer in a worker thread (brain/voice-worker.mjs). 0 tokens, no network after the
// one-time model download into <userData>/voice.
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');

class Voice {
  constructor(dataDir, onStatus = () => {}) {
    this.cacheDir = path.join(dataDir, 'voice');
    this.onStatus = onStatus;
    this.worker = null;
    this.pending = new Map(); // id -> { resolve }
    this.nextId = 1;
    this.status = { state: 'off' };
  }

  start() {
    if (this.worker) return;
    this.worker = new Worker(path.join(__dirname, 'voice-worker.mjs'), { workerData: { cacheDir: this.cacheDir } });
    this.worker.on('message', (m) => {
      if (m.type === 'status') { this.status = m; this.onStatus(m); return; }
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      p.resolve(m.type === 'audio' ? { sr: m.sr, pcm: m.pcm } : null);
    });
    this.worker.on('error', (e) => {
      console.warn('[voice] worker error:', e?.message || e);
      this.status = { state: 'error', message: String(e?.message || e) };
      this.onStatus(this.status);
    });
    this.worker.on('exit', () => {
      for (const p of this.pending.values()) p.resolve(null);
      this.pending.clear();
      this.worker = null;
      if (this.status.state !== 'error') { this.status = { state: 'off' }; this.onStatus(this.status); }
    });
  }

  // Audio for one sentence: { sr, pcm: Float32Array } or null (off, cancelled, failed).
  // speed: Kokoro's speaking rate (renderer/voice.js picks it from the stickman's mood).
  say(text, voice, speed = 1) {
    text = cleanForSpeech(text);
    if (!this.worker || !text) return Promise.resolve(null);
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, { resolve });
      this.worker.postMessage({ type: 'say', id, text, voice: /^[a-z]{2}_[a-z]+$/.test(voice) ? voice : 'af_heart', speed: Math.min(1.3, Math.max(0.75, Number(speed) || 1)) });
    });
  }

  cancel() { this.worker?.postMessage({ type: 'cancel' }); }

  stop() {
    const w = this.worker;
    if (!w) return;
    this.worker = null;
    w.terminate();
  }
}

// What is on this computer, for the Settings panel: the model (downloaded once into
// <userData>/voice) and the voices (they come with kokoro-js, nothing to download).
const MODEL_FILE = ['onnx-community', 'Kokoro-82M-v1.0-ONNX', 'onnx', 'model.onnx'];
const MODEL_BYTES = 325532232; // fp32 model.onnx as published; a smaller file = an unfinished download
function voiceFiles(dataDir) {
  let modelBytes = 0;
  try { modelBytes = fs.statSync(path.join(dataDir, 'voice', ...MODEL_FILE)).size; } catch { /* not downloaded yet: size 0 */ }
  let count = 0, bytes = 0;
  try {
    const dir = path.join(path.dirname(require.resolve('kokoro-js')), '..', 'voices');
    for (const f of fs.readdirSync(dir)) {
      if (!/^[ab][fm]_[a-z]+\.bin$/.test(f)) continue; // English voices only (renderer/voice.js VOICES)
      count++;
      bytes += fs.statSync(path.join(dir, f)).size;
    }
  } catch { /* no voices folder: none counted */ }
  return {
    model: { have: modelBytes >= MODEL_BYTES, bytes: MODEL_BYTES },
    voices: { have: count > 0, count, bytes },
  };
}

// Bubbles may hold emoji, arrows and code-ish bits that a voice would read out oddly.
function cleanForSpeech(s) {
  return String(s || '')
    .replace(/\p{Extended_Pictographic}|️/gu, ' ')
    .replace(/→|->/g, ' to ')
    .replace(/[`*_#|<>{}[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}

module.exports = { Voice, voiceFiles };
