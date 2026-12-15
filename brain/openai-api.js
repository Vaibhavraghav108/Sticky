// Runs one request through the OpenAI API (ChatGPT's models) with the user's own API key (D-044).
// Same contract as brain/anthropic.js: { cancel, done }, text streamed to onText, usage reported in
// Anthropic's field names so brain/index.js and brain/usage.js read every provider the same way.
//
// The Responses API with store: false (OpenAI keeps no copy for later turns; each request stands
// alone, as with the other providers). The prompt's cache line is removed: OpenAI caches a
// repeated prompt start by itself.

const OpenAI = require('openai');
const { stripBoundary } = require('./prompt');

const OpenAIClient = OpenAI.default || OpenAI.OpenAI || OpenAI;

// Models checked on OpenAI's models page on 2026-12-15 (GPT-6 family; none deprecated then).
const TIERS = {
  fast: { model: 'gpt-6-luna', effort: 'low' },
  smart: { model: 'gpt-6.2-sol', effort: 'low' },
  best: { model: 'gpt-6.3-astra', effort: 'low' },
};
// Dollars per 1M tokens: input, cached input, output (Standard tier, short context, 2026-12-15).
const PRICES = {
  'gpt-6-luna': [0.1, 0.01, 0.5],
  'gpt-6.2-sol': [2, 0.1, 10],
  'gpt-6.3-astra': [8, 0.4, 40],
};

let apiKey = '';
let client = null;
function setKey(key) {
  const k = String(key || '').trim();
  if (k === apiKey) return;
  apiKey = k;
  client = k ? new OpenAIClient({ apiKey: k, maxRetries: 2 }) : null;
}
const hasKey = () => !!apiKey;
const looksLikeKey = (k) => /^sk-[A-Za-z0-9_-]{20,}$/.test(String(k || '').trim());

function friendly(e) {
  const status = e?.status;
  const msg = String(e?.message || e || '');
  if (status === 401 || status === 403) return 'The API key was rejected (401). Check it in Settings → AI.';
  if (status === 429 && /quota|billing|credit/i.test(msg)) return 'Your OpenAI account is out of credit. Add credit at platform.openai.com.';
  if (status === 429) return 'Rate limit (429): the API key is out of usage or busy right now.';
  if (status === 404) return `That OpenAI model is not available to this key (404). ${msg.slice(0, 120)}`;
  if (status >= 500) return 'OpenAI is overloaded right now. Try again soon.';
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network|fetch failed|Connection error/i.test(msg)) return 'No internet connection to the OpenAI API.';
  return msg.slice(0, 200) || 'The API request failed.';
}

/** Lists models with the key (no tokens used). { ok, error? } */
async function checkKey(key) {
  const k = String(key || '').trim();
  if (!looksLikeKey(k)) return { ok: false, error: 'That does not look like an OpenAI API key (it starts with sk-).' };
  try {
    const c = new OpenAIClient({ apiKey: k, maxRetries: 1, timeout: 15000 });
    await c.models.list();
    return { ok: true };
  } catch (e) { return { ok: false, error: friendly(e) }; }
}

// OpenAI's usage, in the field names the rest of the app reads (Anthropic's).
function usageOf(u) {
  if (!u) return undefined;
  const cached = u.input_tokens_details?.cached_tokens || 0;
  return { input_tokens: Math.max(0, (u.input_tokens || 0) - cached), cache_read_input_tokens: cached, cache_creation_input_tokens: 0, output_tokens: u.output_tokens || 0 };
}
function costOf(model, usage) {
  const p = PRICES[model] || PRICES[Object.keys(PRICES).find((m) => String(model || '').startsWith(`${m}-`))];
  if (!p || !usage) return undefined;
  const [inP, cacheP, outP] = p.map((x) => x / 1e6);
  return (usage.input_tokens || 0) * inP + (usage.cache_read_input_tokens || 0) * cacheP + (usage.output_tokens || 0) * outP;
}

const startOpenAI = () => null; // nothing to start ahead: no process

function runOpenAI({ system, user, tier = 'fast', onText = () => {}, images }) {
  if (!client) return { cancel() {}, done: Promise.resolve({ ok: false, error: 'No OpenAI API key yet. Add one in Settings → AI.' }) };
  const { model, effort } = TIERS[tier] || TIERS.fast;
  const content = [
    ...(images || []).map((i) => ({ type: 'input_image', image_url: `data:${i.mediaType || 'image/jpeg'};base64,${i.data}`, detail: 'auto' })),
    { type: 'input_text', text: user },
  ];
  const ac = new AbortController();
  const askedAt = Date.now();
  let apiStartMs = null;
  let cancelled = false;
  const done = (async () => {
    let modelUsed = model;
    try {
      const stream = await client.responses.create({
        model,
        instructions: stripBoundary(system),
        input: [{ role: 'user', content }],
        reasoning: { effort },
        max_output_tokens: 32000,
        store: false,
        stream: true,
      }, { signal: ac.signal });
      let final = null;
      for await (const ev of stream) {
        if (ev.type === 'response.created') { modelUsed = ev.response?.model || modelUsed; if (apiStartMs === null) apiStartMs = Date.now() - askedAt; }
        else if (ev.type === 'response.output_text.delta') { if (apiStartMs === null) apiStartMs = Date.now() - askedAt; onText(ev.delta); }
        else if (ev.type === 'response.completed' || ev.type === 'response.incomplete') final = ev.response;
        else if (ev.type === 'response.failed') return { ok: false, error: friendly(ev.response?.error || 'The answer failed.'), model: modelUsed, apiStartMs };
        else if (ev.type === 'error') return { ok: false, error: friendly(ev), model: modelUsed, apiStartMs };
      }
      const usage = usageOf(final?.usage);
      return { ok: true, usage, model: final?.model || modelUsed, costUsd: costOf(final?.model || modelUsed, usage), apiStartMs };
    } catch (e) {
      if (cancelled) return { ok: false, error: 'cancelled', cancelled: true };
      return { ok: false, error: friendly(e), model: modelUsed, apiStartMs };
    }
  })();
  return { cancel: () => { cancelled = true; ac.abort(); }, done };
}

module.exports = { runOpenAI, startOpenAI, setKey, hasKey, checkKey, looksLikeKey, usageOf, costOf, TIERS };
