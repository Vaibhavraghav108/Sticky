// Hearing the learner (setting `talk`, off by default): Whisper small runs on this computer in
// the speech worker it shares with the voice (brain/speech.js). Only the recorded question is
// turned into text; no audio leaves the computer, and nothing is heard unless the talk key is
// held (brain/talkkey.js).
const fs = require('fs');
const path = require('path');
const { speechHost } = require('./speech');

class Hear {
  constructor(dataDir, onStatus = () => {}) {
    this.host = speechHost(dataDir);
    this.onStatus = onStatus;
    this.status = { state: 'off' };
  }

  // Loads Whisper (downloads it the first time) in the shared speech worker.
  start() {
    if (this.host.has('hear')) return;
    this.host.use('hear', (st) => {
      if (st.state === 'error') console.warn('[hear]', st.message);
      this.status = st;
      this.onStatus(st);
    });
  }

  // One recorded question (pcm: Float32Array, 16 kHz mono) → { text, language } ('en' or 'hi'),
  // or null (off or failed). 'auto' lets Whisper choose English or Hindi for each question (I-123).
  // A clip sent before the model is ready waits for it.
  async hear(pcm, language = 'auto') {
    if (!this.host.has('hear') || !(pcm instanceof Float32Array) || !pcm.length) return null;
    const m = await this.host.job({ type: 'hear', pcm, language }, [pcm.buffer]);
    if (m?.type === 'text') { console.log(`[hear] ${m.ms} ms, ${m.language}: ${JSON.stringify(m.text)}`); return { text: m.text, language: m.language === 'hi' ? 'hi' : 'en' }; }
    if (m) console.warn('[hear] failed:', m.message);
    return null;
  }

  stop() { this.host.drop('hear'); }
}

// What is on this computer, for the Settings panel (downloaded once into <userData>/hear).
const DIR = ['onnx-community', 'whisper-small', 'onnx'];
const FILES = { 'encoder_model.onnx': 352825870, 'decoder_model_merged_quantized.onnx': 156750845 }; // as published
function hearFiles(dataDir) {
  let have = true, bytes = 0;
  for (const [f, size] of Object.entries(FILES)) {
    bytes += size;
    let got = 0;
    try { got = fs.statSync(path.join(dataDir, 'hear', ...DIR, f)).size; } catch { /* not downloaded yet */ }
    if (got < size) have = false; // a smaller file = an unfinished download
  }
  return { model: { have, bytes } };
}

// Whisper writes these for silence, noise or a cough; they are not questions.
const NOISE = /^[\s.,!?…-]*$|^\s*[[(].*[\])]\s*$|^(thank you|thanks for watching|you)[.!]*$/i;
function cleanHeard(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return NOISE.test(t) ? '' : t.slice(0, 1000);
}

module.exports = { Hear, hearFiles, cleanHeard };
