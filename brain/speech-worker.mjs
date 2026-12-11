// The ears (Whisper speech-to-text) run in ONE worker thread: onnxruntime-node crashes the
// process (SIGSEGV) when two worker threads each load it (seen 2026-12-06, Linux, Electron 45
// and plain Node 24), so any later local model must share this worker. A model loads when it is
// turned on and is dropped when it is turned off; the worker ends when none is needed
// (brain/speech.js).
// Messages in:  { type:'load'|'unload', what:'hear' }
//               { type:'hear', id, pcm (Float32Array, 16 kHz mono) } (always English: D-031)
// Messages out: { type:'status', what, state:'loading'|'ready'|'error'|'off', progress?, loaded?, total? (bytes), message? }
//               { type:'text', id, text, ms } | { type:'fail', id, message }
// One job at a time.
import os from 'node:os';
import { parentPort, workerData } from 'node:worker_threads';
import { pipeline, env } from '@huggingface/transformers';

// Whisper small, measured on the same CPU (2026-12-06) for a 3.5-4.3 s question: encoder fp32 +
// decoder q8 1.9-2.5 s; all q8 2.4-2.8 s; all fp32 about the same as the mix but a 587 MB
// decoder instead of 150 MB. Download: 337 + 150 MB, once.
const HEAR_MODEL = 'onnx-community/whisper-small';
const HEAR_DTYPE = { encoder_model: 'fp32', decoder_model_merged: 'q8' };
// One thread per physical core (half the logical ones): 2.1-2.5 s, against 2.9 s with all 12
// logical cores (onnxruntime's default) on the 5600H (measured with another model loaded too).
const THREADS = Math.max(1, Math.floor(os.cpus().length / 2));

const models = { hear: null };   // loaded models
const loading = { hear: null };  // promises while loading
const wanted = { hear: false };
const hears = [];
let busy = false;
let loadChain = Promise.resolve();

const status = (what, m) => parentPort.postMessage({ type: 'status', what, ...m });

parentPort.on('message', (m) => {
  if (m.type === 'load') load(m.what);
  else if (m.type === 'unload') unload(m.what);
  else if (m.type === 'hear') { hears.push(m); pump(); }
});

function unload(what) {
  if (!(what in models)) return;
  wanted[what] = false;
  for (const w of hears.splice(0)) parentPort.postMessage({ type: 'fail', id: w.id, message: 'off' });
  const m = models[what];
  models[what] = null;
  try { m?.dispose?.(); } catch { /* already gone */ }
  status(what, { state: 'off' });
}

// While a model downloads, report whole percents of its .onnx files together.
function progress(what) {
  const files = new Map();
  let last = -1;
  return (p) => {
    if (p?.status !== 'progress' || !/\.onnx$/.test(p.file || '')) return;
    files.set(p.file, { loaded: p.loaded || 0, total: p.total || 0 });
    let loaded = 0, total = 0;
    for (const f of files.values()) { loaded += f.loaded; total += f.total; }
    const pct = total ? Math.floor((loaded / total) * 100) : 0;
    if (pct !== last) { last = pct; status(what, { state: 'loading', progress: pct, loaded, total }); }
  };
}

async function load(what) {
  if (!(what in models)) { status(what, { state: 'error', message: `unknown model: ${what}` }); return; }
  wanted[what] = true;
  if (models[what]) { status(what, { state: 'ready' }); return; }
  if (loading[what]) return;
  status(what, { state: 'loading', progress: 0 });
  // One load at a time: env.cacheDir is global, and each model has its own folder.
  loading[what] = loadChain = loadChain.catch(() => {}).then(async () => {
    env.cacheDir = workerData.hearDir;
    const asr = await pipeline('automatic-speech-recognition', HEAR_MODEL, { dtype: HEAR_DTYPE, device: 'cpu', progress_callback: progress(what), session_options: { intraOpNumThreads: THREADS } });
    // The first clip pays for warming the model up (about 0.5 s more): pay it now, on silence.
    await asr(new Float32Array(16000), { language: 'en', task: 'transcribe' }).catch(() => {});
    return asr;
  });
  try {
    const m = await loading[what];
    if (!wanted[what]) { try { m?.dispose?.(); } catch { /* gone */ } return; } // turned off while loading
    models[what] = m;
    status(what, { state: 'ready' });
    pump();
  } catch (e) {
    status(what, { state: 'error', message: String(e?.message || e) });
  } finally {
    loading[what] = null;
  }
}

async function pump() {
  if (busy) return;
  busy = true;
  for (;;) {
    const job = models.hear && hears.shift();
    if (!job) break;
    try {
      const t0 = Date.now();
      const out = await models.hear(job.pcm, { language: 'en', task: 'transcribe' });
      parentPort.postMessage({ type: 'text', id: job.id, text: String(out?.text || '').trim(), ms: Date.now() - t0 });
    } catch (e) {
      parentPort.postMessage({ type: 'fail', id: job.id, message: String(e?.message || e) });
    }
  }
  busy = false;
}
