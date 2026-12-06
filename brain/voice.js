// The stickman's voice (setting `voice`, off by default): Kokoro-82M (Apache-2.0) runs on
// this computer in the speech worker it shares with hearing (brain/speech.js). 0 tokens, no network after the
// one-time model download into <userData>/voice.
const fs = require('fs');
const path = require('path');
const { speechHost } = require('./speech');

class Voice {
  constructor(dataDir, onStatus = () => {}) {
    this.host = speechHost(dataDir);
    this.onStatus = onStatus;
    this.status = { state: 'off' };
  }

  // Loads the model (downloads it the first time) in the shared speech worker.
  start() {
    if (this.host.has('voice')) return;
    this.host.use('voice', (st) => {
      if (st.state === 'error') console.warn('[voice]', st.message);
      this.status = st;
      this.onStatus(st);
    });
  }

  // Audio for one sentence: { sr, pcm: Float32Array } or null (off, cancelled, failed).
  // speed: Kokoro's speaking rate (renderer/voice.js picks it from the stickman's mood).
  async say(text, voice, speed = 1) {
    text = cleanForSpeech(text);
    if (!this.host.has('voice') || !text) return null;
    const m = await this.host.job({ type: 'say', text, voice: /^[a-z]{2}_[a-z]+$/.test(voice) ? voice : 'af_heart', speed: Math.min(1.3, Math.max(0.75, Number(speed) || 1)) });
    return m?.type === 'audio' ? { sr: m.sr, pcm: m.pcm } : null;
  }

  cancel() { this.host.post({ type: 'cancel' }); }

  stop() { this.host.drop('voice'); }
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
