// Runs one request through the Gemini API (Google) with the user's own API key (D-044). Same
// contract as brain/anthropic.js: { cancel, done }, text streamed to onText, usage reported in
// Anthropic's field names. The prompt's cache line is removed: Gemini caches a repeated prompt
// start by itself (implicit caching).

const { GoogleGenAI, ThinkingLevel } = require('@google/genai');
const { stripBoundary } = require('./prompt');

// Models checked on Google's models page on 2026-12-15: the cheapest stable model for Low, then
// Gemini 4 Hydrogen and Carbon. thinkingLevel is documented for the Gemini 4 models only.
const TIERS = {
  fast: { model: 'gemini-3.5-flash-lite' },
  // MINIMAL on Medium (I-263): less thinking before the first word; Medium is the default tier.
  smart: { model: 'gemini-4-hydrogen', thinking: ThinkingLevel.MINIMAL },
  best: { model: 'gemini-4-carbon', thinking: ThinkingLevel.LOW },
};
// How long a Medium or High answer may stay silent before the question goes to the fast model.
const FIRST_WORD_MS = 8000;
// Dollars per 1M tokens: input, cached input, output (paid tier, text, 2026-12-15).
const PRICES = {
  'gemini-3.5-flash-lite': [0.3, 0.03, 2.5],
  'gemini-4-hydrogen': [1.5, 0.075, 7.5],
  'gemini-4-carbon': [4, 0.2, 20],
};

let apiKey = '';
let client = null;
function setKey(key) {
  const k = String(key || '').trim();
  if (k === apiKey) return;
  apiKey = k;
  client = k ? new GoogleGenAI({ apiKey: k }) : null;
}
const hasKey = () => !!apiKey;
// Only a loose shape check: Google has issued keys in more than one format (the classic "AIza…",
// and newer ones that can hold other characters such as "."), so a strict pattern rejected real
// keys. Any run of 20+ visible characters with no spaces passes; checkKey's models.list call is
// the real test.
const looksLikeKey = (k) => /^[\x21-\x7E]{20,}$/.test(String(k || '').trim());

function friendly(e) {
  const status = e?.status || e?.code;
  const msg = String(e?.message || e || '');
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(msg)) return 'The API key was rejected (401). Check it in Settings → AI.';
  if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) return 'The API key was rejected (401). Check it in Settings → AI.';
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) return 'Rate limit (429): the API key is out of usage or busy right now.';
  if (status === 404) return `That Gemini model is not available to this key (404). ${msg.slice(0, 120)}`;
  if (status >= 500 || /UNAVAILABLE|overloaded/i.test(msg)) return 'Gemini is overloaded right now. Try again soon.';
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network|fetch failed/i.test(msg)) return 'No internet connection to the Gemini API.';
  return msg.slice(0, 200) || 'The API request failed.';
}

/** Lists models with the key (no tokens used). { ok, error? } */
async function checkKey(key) {
  const k = String(key || '').trim();
  if (!looksLikeKey(k)) return { ok: false, error: 'That does not look like a Gemini API key (from aistudio.google.com).' };
  try {
    const c = new GoogleGenAI({ apiKey: k });
    const pager = await c.models.list({ config: { pageSize: 1 } });
    void pager;
    return { ok: true };
  } catch (e) { return { ok: false, error: friendly(e) }; }
}

// Gemini's usageMetadata, in Anthropic's field names. Thinking tokens are billed as output.
function usageOf(m) {
  if (!m) return undefined;
  const cached = m.cachedContentTokenCount || 0;
  return { input_tokens: Math.max(0, (m.promptTokenCount || 0) - cached), cache_read_input_tokens: cached, cache_creation_input_tokens: 0, output_tokens: (m.candidatesTokenCount || 0) + (m.thoughtsTokenCount || 0) };
}
function costOf(model, usage) {
  const p = PRICES[model];
  if (!p || !usage) return undefined;
  const [inP, cacheP, outP] = p.map((x) => x / 1e6);
  return (usage.input_tokens || 0) * inP + (usage.cache_read_input_tokens || 0) * cacheP + (usage.output_tokens || 0) * outP;
}

const startGemini = () => null; // nothing to start ahead: no process

function runGemini({ system, user, tier = 'fast', onText = () => {}, images }) {
  if (!client) return { cancel() {}, done: Promise.resolve({ ok: false, error: 'No Gemini API key yet. Add one in Settings → AI.' }) };
  const { model, thinking } = TIERS[tier] || TIERS.fast;
  const parts = [...(images || []).map((i) => ({ inlineData: { mimeType: i.mediaType || 'image/jpeg', data: i.data } })), { text: user }];
  const ac = new AbortController();
  const askedAt = Date.now();
  let apiStartMs = null;
  let cancelled = false;
  // Gemini 4 is often queued or overloaded (I-263: 22 s before the first word, and 503s, on
  // 2026-12-16). So when the chosen model fails busy, or says nothing for FIRST_WORD_MS, the
  // question goes to the fast model instead. Only before any text has been shown.
  let current = null; // the attempt's own AbortController
  const attempt = async (m, think, firstWordMs) => {
    const own = new AbortController();
    current = own;
    let timer = null;
    let slow = false;
    if (firstWordMs) timer = setTimeout(() => { slow = true; own.abort(); }, firstWordMs);
    let shown = false;
    try {
      const stream = await client.models.generateContentStream({
        model: m,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: stripBoundary(system),
          maxOutputTokens: 32000,
          abortSignal: own.signal,
          ...(think ? { thinkingConfig: { thinkingLevel: think } } : {}),
        },
      });
      let meta = null;
      let blocked = '';
      for await (const chunk of stream) {
        if (apiStartMs === null) apiStartMs = Date.now() - askedAt;
        clearTimeout(timer);
        const t = chunk.text;
        if (t) { shown = true; onText(t); }
        if (chunk.usageMetadata) meta = chunk.usageMetadata;
        if (chunk.promptFeedback?.blockReason) blocked = chunk.promptFeedback.blockReason;
      }
      const usage = usageOf(meta);
      if (blocked) return { ok: false, error: `Gemini declined to answer that one (${blocked}).`, usage, model: m, costUsd: costOf(m, usage), apiStartMs };
      return { ok: true, usage, model: m, costUsd: costOf(m, usage), apiStartMs };
    } catch (e) {
      if (cancelled) return { ok: false, error: 'cancelled', cancelled: true };
      const status = e?.status || e?.code;
      const busy = slow || status === 429 || status >= 500 || /UNAVAILABLE|overloaded|RESOURCE_EXHAUSTED/i.test(String(e?.message || ''));
      return { ok: false, error: slow ? 'Gemini was slow to start.' : friendly(e), model: m, apiStartMs, retry: busy && !shown };
    } finally { clearTimeout(timer); }
  };
  const done = (async () => {
    const fast = TIERS.fast.model;
    const r = await attempt(model, thinking, model === fast ? 0 : FIRST_WORD_MS);
    if (r.ok || !r.retry || cancelled || model === fast) { delete r.retry; return r; }
    apiStartMs = null;
    const r2 = await attempt(fast, TIERS.fast.thinking, 0);
    delete r2.retry;
    if (r2.ok) r2.fellBack = model; // answered by Flash-Lite instead
    return r2;
  })();
  return { cancel: () => { cancelled = true; ac.abort(); current?.abort(); }, done };
}

module.exports = { runGemini, startGemini, setKey, hasKey, checkKey, looksLikeKey, usageOf, costOf, TIERS };
