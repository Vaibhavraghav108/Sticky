// Hold-to-talk (setting `talk`, off by default): while the key is held (main.js tells us
// 'down' / 'up', brain/talkkey.js) the microphone records; on release the question is turned
// into text on this computer (brain/hear.js, Whisper) and handed to onHeard(text, language) ('en' or 'hi'). A lesson that
// is playing pauses while the learner speaks and while the words are worked out, so the stickman
// never talks over them (its voice pauses with the lesson clock, renderer/voice.js).
// The microphone is open only while the key is held: nothing is heard otherwise.
const SR = 16000;
const TAIL_MS = 200;        // keep recording a moment after the key is let go: the last word
const MIN_S = 0.35;         // shorter than this is a slip of the key, not a question
const SILENT_RMS = 0.008;   // the loudest 4096-sample block below this: nobody spoke
const MAX_S = 30;           // main.js stops a held key after 30 s; hear:text takes up to 31 s

// onMiss(reason) is called when a hold gives no question ('short', 'silent', 'unclear', 'mic');
// returning true means the caller handled it (a glide is explained without words) and no note shows.
export function createTalk({ overlay, stage, me, onHeard, onMiss = () => false, shouldPause = () => false }) {
  const el = document.createElement('div');
  el.id = 'talkchip';
  el.hidden = true;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<span class="mic" aria-hidden="true"></span><span class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="txt"></span>';
  document.body.append(el);
  const txt = el.querySelector('.txt');
  const bars = [...el.querySelectorAll('.bars i')];

  let on = false;
  let status = { hear: { state: 'off' }, key: { state: 'off' } };
  let rec = null;          // the recording in progress
  let busy = false;        // working out the words
  let pausedByMe = false;  // we paused the lesson, so we resume it
  let hideTimer = 0, follow = 0;

  function show(mode, text, ms = 0) {
    clearTimeout(hideTimer);
    el.className = mode;
    txt.textContent = text;
    el.hidden = false;
    place();
    cancelAnimationFrame(follow);
    const tick = () => { if (el.hidden) return; place(); follow = requestAnimationFrame(tick); };
    follow = requestAnimationFrame(tick);
    if (ms) hideTimer = setTimeout(hide, ms);
  }
  function hide() {
    clearTimeout(hideTimer);
    cancelAnimationFrame(follow);
    el.hidden = true;
  }
  // Under the stickman's feet (its speech bubbles are above its head); above the head when
  // there is no room below (the stickman at the bottom of the screen, its resting corner).
  function place() {
    const [hx, hy] = me.headPoint();
    const sx = hx * stage.s + stage.ox, headY = hy * stage.s + stage.oy, feetY = me.y * stage.s + stage.oy;
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.round(Math.min(window.innerWidth - w - 12, Math.max(12, sx - w / 2)))}px`;
    const below = feetY + 10;
    el.style.top = `${Math.round(below + h + 12 <= window.innerHeight ? below : Math.max(12, headY - h - 70))}px`;
  }

  // The curious look lasts while listening; it ends with the recording (moodT runs it out).
  function endMood() { if (me.mood === 'curious') me.moodT = Math.min(me.moodT, 0.3); }

  function pause() {
    if (stage.clock.paused || !shouldPause()) return;
    stage.clock.paused = true;
    pausedByMe = true;
  }
  function resume() {
    if (pausedByMe) stage.clock.paused = false;
    pausedByMe = false;
  }

  function notReady() {
    if (!on) return 'Talking is off: turn it on in Settings → Voice.';
    const h = status.hear || {};
    if (h.state === 'loading') return `My ears are still downloading${h.progress ? ` (${h.progress}%)` : ''}…`;
    if (h.state === 'error') return "My ears didn't load: turn Talk off and on in Settings.";
    if (h.state !== 'ready') return 'Getting my ears ready…';
    return '';
  }

  async function down() {
    if (rec || busy) return;
    const why = notReady();
    if (why) { show('note', why, 3500); return; }
    pause();
    const r = rec = { chunks: [], loud: 0, up: false, stream: null, ctx: null };
    show('listening', 'Listening… let go when you’re done');
    me.setMood?.('curious', 60);
    try {
      r.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      // Chromium resamples the microphone to the context's rate: 16 kHz is what Whisper takes.
      r.ctx = new AudioContext({ sampleRate: SR });
      const src = r.ctx.createMediaStreamSource(r.stream);
      // ScriptProcessor, not an AudioWorklet: the page's CSP allows no blob: module for one.
      const proc = r.ctx.createScriptProcessor(4096, 1, 1);
      proc.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0);
        r.chunks.push(new Float32Array(d));
        let sum = 0;
        for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
        const rms = Math.sqrt(sum / d.length);
        r.loud = Math.max(r.loud, rms);
        meter(rms);
      };
      src.connect(proc);
      proc.connect(r.ctx.destination); // a ScriptProcessor only runs when connected; it outputs silence
    } catch (e) {
      console.warn('[talk] microphone:', e?.name || e);
      close(r);
      rec = null;
      endMood();
      resume();
      if (onMiss('mic')) { hide(); return; }
      show('note', e?.name === 'NotAllowedError' ? 'I can’t use the microphone: check the system’s privacy settings.' : 'I couldn’t find a microphone.', 4000);
      return;
    }
    if (r.up) finish(r); // the key was let go while the microphone was opening
  }

  function up() {
    const r = rec;
    if (!r) return;
    r.up = true;
    if (r.ctx) setTimeout(() => finish(r), TAIL_MS);
  }

  function close(r) {
    try { r.stream?.getTracks().forEach((t) => t.stop()); } catch { /* already stopped */ }
    try { r.ctx?.close(); } catch { /* already closed */ }
  }

  function meter(rms) {
    const k = Math.min(1, rms / 0.12);
    bars.forEach((b, i) => { b.style.transform = `scaleY(${Math.max(0.15, Math.min(1, k * (0.6 + 0.4 * Math.sin(i * 1.7 + performance.now() / 90))))})`; });
  }

  async function finish(r) {
    if (rec !== r) return;
    rec = null;
    close(r);
    endMood();
    const n = r.chunks.reduce((a, c) => a + c.length, 0);
    if (n < MIN_S * SR || r.loud < SILENT_RMS) {
      resume();
      if (onMiss(n < MIN_S * SR ? 'short' : 'silent')) { hide(); return; }
      show('note', n < MIN_S * SR ? 'Hold the key while you talk.' : 'I didn’t hear anything.', 2500);
      return;
    }
    const pcm = new Float32Array(Math.min(n, MAX_S * SR));
    let at = 0;
    for (const c of r.chunks) { if (at >= pcm.length) break; pcm.set(c.subarray(0, pcm.length - at), at); at += c.length; }
    await heard(pcm);
  }

  // Shared by the microphone and the test hook (feed).
  async function heard(pcm) {
    busy = true;
    show('hearing', 'Hmm…');
    let text = '', language = 'en';
    try {
      const r = await overlay.hearText(pcm);
      text = String(r?.text || '').trim();
      if (r?.language === 'hi') language = 'hi';
    } catch (e) { console.warn('[talk] hear failed:', e?.message || e); }
    busy = false;
    console.log(`[talk] heard (${language}) ${JSON.stringify(text)}`);
    resume();
    if (!text) { if (onMiss('unclear')) hide(); else show('note', 'Sorry, I didn’t catch that.', 2500); return; }
    show('heard', `“${text}”`, 3500);
    onHeard(text, language);
  }

  overlay.onTalk?.((what) => (what === 'down' ? down() : up()));
  overlay.onTalkStatus?.((st) => { status = st || status; });

  return {
    // Would a key press now start listening? (Glide to ask only follows the cursor when it does.)
    canListen: () => !rec && !busy && !notReady(),
    setOn(v) { on = !!v; if (!on && rec) { const r = rec; rec = null; close(r); resume(); hide(); } },
    setStatus(st) { if (st) status = st; },
    // Test runs (SHOT_TALK): a recording made elsewhere goes through the same steps.
    feed(pcm) { pause(); return heard(pcm); },
    rects() {
      if (el.hidden) return [];
      const r = el.getBoundingClientRect();
      return [{ x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 }];
    },
  };
}
