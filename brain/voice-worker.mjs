// Kokoro text-to-speech, in a worker thread so making audio never blocks the main process.
// Messages in:  { type:'say', id, text, voice, speed? } | { type:'cancel' }
// Messages out: { type:'status', state:'loading'|'ready'|'error', progress?, loaded?, total? (bytes), message? }
//               { type:'audio', id, sr, pcm (Float32Array) } | { type:'fail', id, message }
// Sentences are made one at a time, oldest first; 'cancel' drops the ones still waiting.
import { parentPort, workerData } from 'node:worker_threads';
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
// fp32 (326 MB) was the fastest on a Ryzen 5 5600H: ~0.35x real time vs ~1x for q8 (92 MB).
const DTYPE = workerData.dtype || 'fp32';
env.cacheDir = workerData.cacheDir;

let tts = null;
const waiting = [];
let busy = false;

parentPort.on('message', (m) => {
  if (m.type === 'cancel') {
    for (const w of waiting.splice(0)) parentPort.postMessage({ type: 'fail', id: w.id, message: 'cancelled' });
    return;
  }
  if (m.type === 'say') { waiting.push(m); pump(); }
});

async function pump() {
  if (busy || !tts) return;
  busy = true;
  while (waiting.length) {
    const { id, text, voice, speed } = waiting.shift();
    try {
      const a = await tts.generate(text, { voice: voice in tts.voices ? voice : 'af_heart', speed: speed || 1 });
      const pcm = a.audio instanceof Float32Array ? a.audio : Float32Array.from(a.audio);
      parentPort.postMessage({ type: 'audio', id, sr: a.sampling_rate, pcm }, [pcm.buffer]);
    } catch (e) {
      parentPort.postMessage({ type: 'fail', id, message: String(e?.message || e) });
    }
  }
  busy = false;
}

(async () => {
  parentPort.postMessage({ type: 'status', state: 'loading', progress: 0 });
  let last = -1;
  try {
    tts = await KokoroTTS.from_pretrained(MODEL, {
      dtype: DTYPE,
      device: 'cpu',
      // First run downloads the model: report whole percents of the big file only.
      progress_callback: (p) => {
        if (p?.status !== 'progress' || !/\.onnx$/.test(p.file || '')) return;
        const pct = Math.floor(p.progress || 0);
        if (pct !== last) {
          last = pct;
          parentPort.postMessage({ type: 'status', state: 'loading', progress: pct, loaded: p.loaded || 0, total: p.total || 0 });
        }
      },
    });
    parentPort.postMessage({ type: 'status', state: 'ready' });
    pump();
  } catch (e) {
    parentPort.postMessage({ type: 'status', state: 'error', message: String(e?.message || e) });
  }
})();
