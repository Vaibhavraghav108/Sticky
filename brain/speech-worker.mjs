// The voice (Kokoro text-to-speech) and the ears (Whisper speech-to-text) share ONE worker
// thread: onnxruntime-node crashes the process (SIGSEGV) when two worker threads each load it
// (seen 2026-12-06, Linux, Electron 45 and plain Node 24). Each model loads when it is turned on
// and is dropped when it is turned off; the worker ends when neither is needed (brain/speech.js).
// Messages in:  { type:'load'|'unload', what:'voice'|'hear' }
//               { type:'say', id, text, voice, speed? } | { type:'cancel' } (drops waiting says)
//               { type:'hear', id, pcm (Float32Array, 16 kHz mono), language? ('auto' = English or Hindi) }
// Messages out: { type:'status', what, state:'loading'|'ready'|'error'|'off', progress?, loaded?, total? (bytes), message? }
//               { type:'audio', id, sr, pcm } | { type:'text', id, text, language, ms } | { type:'fail', id, message }
// One job at a time. A question being heard goes before sentences waiting to be spoken: the
// learner is waiting for it, and the lesson is paused meanwhile.
import os from 'node:os';
import { parentPort, workerData } from 'node:worker_threads';
import { KokoroTTS } from 'kokoro-js';
import { pipeline, env, LogitsProcessor } from '@huggingface/transformers';
import { makeLanguagePicker } from './hear-language.mjs';
import { DEVANAGARI, hindiPhonemes, hindiVoiceFor } from './hindi-speech.mjs';
// The Hindi voices at speed 1 say about 3.5 syllables a second (measured 2026-12-06, hf_alpha and
// hm_omega), slower than everyday Hindi; the owner found them too slow. 1.2 gives about 4.2.
const HINDI_SPEED = 1.2;

// Kokoro: fp32 (326 MB) was the fastest on a Ryzen 5 5600H: ~0.35x real time vs ~1x for q8 (92 MB).
const VOICE_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const VOICE_DTYPE = workerData.voiceDtype || 'fp32';
// Whisper small, measured on the same CPU (2026-12-06) for a 3.5-4.3 s question: encoder fp32 +
// decoder q8 1.9-2.5 s; all q8 2.4-2.8 s; all fp32 about the same as the mix but a 587 MB
// decoder instead of 150 MB. Download: 337 + 150 MB, once.
const HEAR_MODEL = 'onnx-community/whisper-small';
const HEAR_DTYPE = { encoder_model: 'fp32', decoder_model_merged: 'q8' };
// One thread per physical core (half the logical ones): 2.1-2.5 s in the shared worker with
// Kokoro loaded, against 2.9 s with all 12 logical cores (onnxruntime's default) on the 5600H.
const THREADS = Math.max(1, Math.floor(os.cpus().length / 2));

const models = { voice: null, hear: null };   // loaded models
const loading = { voice: null, hear: null };  // promises while loading
const wanted = { voice: false, hear: false };
const says = [], hears = [];
let busy = false;
let loadChain = Promise.resolve();

const status = (what, m) => parentPort.postMessage({ type: 'status', what, ...m });

parentPort.on('message', (m) => {
  if (m.type === 'load') load(m.what);
  else if (m.type === 'unload') unload(m.what);
  else if (m.type === 'cancel') { for (const w of says.splice(0)) parentPort.postMessage({ type: 'fail', id: w.id, message: 'cancelled' }); }
  else if (m.type === 'say') { says.push(m); pump(); }
  else if (m.type === 'hear') { hears.push(m); pump(); }
});

function unload(what) {
  wanted[what] = false;
  const list = what === 'voice' ? says : hears;
  for (const w of list.splice(0)) parentPort.postMessage({ type: 'fail', id: w.id, message: 'off' });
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
  wanted[what] = true;
  if (models[what]) { status(what, { state: 'ready' }); return; }
  if (loading[what]) return;
  status(what, { state: 'loading', progress: 0 });
  // One load at a time: env.cacheDir is global, and each model has its own folder.
  loading[what] = loadChain = loadChain.catch(() => {}).then(async () => {
    if (what === 'voice') {
      env.cacheDir = workerData.voiceDir;
      return KokoroTTS.from_pretrained(VOICE_MODEL, { dtype: VOICE_DTYPE, device: 'cpu', progress_callback: progress(what) });
    }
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
    const job = (models.hear && hears.shift()) || (models.voice && says.shift());
    if (!job) break;
    try {
      if (job.type === 'hear') {
        const t0 = Date.now();
        // 'auto': Whisper's first step picks English or Hindi (brain/hear-language.mjs); a fixed
        // language is passed as is. A new picker per job: the pipeline adds to the list it is given.
        let opts = { language: job.language || 'en', task: 'transcribe' }, picker = null;
        if (job.language === 'auto') {
          const cfg = models.hear.model.generation_config;
          picker = makeLanguagePicker(LogitsProcessor, cfg);
          opts = { decoder_input_ids: [cfg.decoder_start_token_id], logits_processor: [picker] };
        }
        const out = await models.hear(job.pcm, opts);
        const language = picker ? picker.picked || 'en' : opts.language;
        parentPort.postMessage({ type: 'text', id: job.id, text: String(out?.text || '').trim(), language, ms: Date.now() - t0 });
      } else {
        const tts = models.voice;
        const voice = job.voice in tts.voices ? job.voice : 'af_heart';
        let a;
        if (DEVANAGARI.test(job.text)) {
          // Hindi: our phonemes and a Hindi voice (brain/hindi-speech.mjs); kokoro-js's own
          // phonemizer is English-only and its voice list has no Hindi voices, but the model
          // and the voice files do (generate_from_ids takes any voice file).
          const { input_ids } = tts.tokenizer(hindiPhonemes(job.text), { truncation: true });
          a = await tts.generate_from_ids(input_ids, { voice: hindiVoiceFor(voice), speed: (job.speed || 1) * HINDI_SPEED });
        } else a = await tts.generate(job.text, { voice, speed: job.speed || 1 });
        const pcm = a.audio instanceof Float32Array ? a.audio : Float32Array.from(a.audio);
        parentPort.postMessage({ type: 'audio', id: job.id, sr: a.sampling_rate, pcm }, [pcm.buffer]);
      }
    } catch (e) {
      parentPort.postMessage({ type: 'fail', id: job.id, message: String(e?.message || e) });
    }
  }
  busy = false;
}
