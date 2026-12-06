// The one worker thread that holds both speech models (brain/speech-worker.mjs): Kokoro for the
// voice (brain/voice.js) and Whisper for hearing (brain/hear.js). Two workers each loading
// onnxruntime-node crash the process, so both share this one. It starts when the first model is
// turned on and ends when the last is turned off.
const path = require('path');
const { Worker } = require('worker_threads');

class SpeechHost {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.worker = null;
    this.users = new Map(); // 'voice' | 'hear' -> { onStatus }
    this.pending = new Map(); // id -> resolve
    this.nextId = 1;
  }

  use(what, onStatus) {
    this.users.set(what, { onStatus });
    if (!this.worker) this.spawn();
    this.worker.postMessage({ type: 'load', what });
  }

  drop(what) {
    if (!this.users.has(what)) return;
    this.worker?.postMessage({ type: 'unload', what });
    const u = this.users.get(what);
    this.users.delete(what);
    u.onStatus({ state: 'off' });
    if (!this.users.size && this.worker) {
      const w = this.worker;
      this.worker = null;
      w.terminate();
    }
  }

  has(what) { return this.users.has(what) && !!this.worker; }

  // Sends a job and resolves with the worker's answer message (or null).
  job(msg, transfer = []) {
    if (!this.worker) return Promise.resolve(null);
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.worker.postMessage({ ...msg, id }, transfer);
    });
  }

  post(msg) { this.worker?.postMessage(msg); }

  spawn() {
    const w = this.worker = new Worker(path.join(__dirname, 'speech-worker.mjs'), {
      workerData: { voiceDir: path.join(this.dataDir, 'voice'), hearDir: path.join(this.dataDir, 'hear') },
    });
    w.on('message', (m) => {
      if (m.type === 'status') { this.users.get(m.what)?.onStatus(m); return; }
      const resolve = this.pending.get(m.id);
      if (!resolve) return;
      this.pending.delete(m.id);
      resolve(m);
    });
    w.on('error', (e) => {
      console.warn('[speech] worker error:', e?.message || e);
      for (const u of this.users.values()) u.onStatus({ state: 'error', message: String(e?.message || e) });
    });
    w.on('exit', () => {
      for (const r of this.pending.values()) r(null);
      this.pending.clear();
      if (this.worker === w) {
        this.worker = null;
        for (const u of this.users.values()) u.onStatus({ state: 'error', message: 'the speech worker stopped' });
      }
    });
  }
}

let host = null;
const speechHost = (dataDir) => (host ||= new SpeechHost(dataDir));

module.exports = { speechHost };
