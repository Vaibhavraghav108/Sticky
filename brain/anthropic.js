// Runs one request straight through the Anthropic API with the user's own API key (D-044), for
// people who have neither Claude Code nor Codex. Same contract as brain/claude.js runClaude:
// { cancel, done } with the answer text streamed to onText as it is generated, so brain/ai.js can
// swap it in without the callers knowing.
//
// The key lives only in the main process: main.js reads it from its encrypted file and hands it
// over with setKey(). It is never written to settings.json, logs or the renderer.
//
// Choices that keep it the same as the CLI path:
//   - the same models per tier (Haiku, Sonnet, Opus 5.5) at effort low, as brain/claude.js asks for
//   - the system prompt's CACHE_BOUNDARY (brain/prompt.js) becomes two cached system blocks, so the
//     static core is read from the prompt cache whatever the settings add after it
//   - only text is forwarded: thinking blocks (empty by default on these models) are skipped

const Anthropic = require('@anthropic-ai/sdk');
const { CACHE_BOUNDARY } = require('./prompt');

const AnthropicClient = Anthropic.default || Anthropic;

const TIERS = {
  fast: { model: 'claude-haiku-5-5', effort: 'low' },
  smart: { model: 'claude-sonnet-5-5', effort: 'low' },
  best: { model: 'claude-opus-5-5', effort: 'low' },
};
// Dollars per 1M tokens (input, output), Anthropic's list prices on 2026-12-15. Cache writes cost
// 1.25x input for 5 minutes and 2x for 1 hour; cache reads 0.1x.
const PRICES = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
};

let apiKey = '';
let client = null;
function setKey(key) {
  const k = String(key || '').trim();
  if (k === apiKey) return;
  apiKey = k;
  client = k ? new AnthropicClient({ apiKey: k, maxRetries: 2 }) : null;
}
const hasKey = () => !!apiKey;

// A key looks like sk-ant-... Checked before saving so a typo is caught at once.
const looksLikeKey = (k) => /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(String(k || '').trim());

/** Asks the API whether a key works (lists models: no tokens used). { ok, error? } */
async function checkKey(key) {
  const k = String(key || '').trim();
  if (!looksLikeKey(k)) return { ok: false, error: 'That does not look like an Anthropic API key (it starts with sk-ant-).' };
  try {
    const c = new AnthropicClient({ apiKey: k, maxRetries: 1, timeout: 15000 });
    await c.models.list({ limit: 1 });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

function friendly(e) {
  const status = e?.status;
  if (status === 401 || status === 403) return 'The API key was rejected (401). Check it in Settings → AI.';
  if (status === 429) return 'Rate limit (429): the API key is out of usage or busy right now.';
  if (status === 529 || status === 503) return 'Claude is overloaded right now (529). Try again soon.';
  if (status === 400 && /credit|billing|balance/i.test(e?.message || '')) return 'Your Anthropic account is out of credit. Add credit at console.anthropic.com.';
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network|fetch failed/i.test(e?.message || '')) return 'No internet connection to the Anthropic API.';
  return String(e?.message || e || 'The API request failed.').slice(0, 200);
}

function costOf(model, usage, ttl) {
  const p = PRICES[model] || PRICES[String(model || '').replace(/-\d{8}$/, '')];
  if (!p || !usage) return undefined;
  const [inP, outP] = p.map((x) => x / 1e6);
  return (usage.input_tokens || 0) * inP
    + (usage.cache_creation_input_tokens || 0) * inP * (ttl === '1h' ? 2 : 1.25)
    + (usage.cache_read_input_tokens || 0) * inP * 0.1
    + (usage.output_tokens || 0) * outP;
}

// The system prompt as blocks: the static core, then what the settings add (brain/prompt.js
// withExtras). Each is cached; the core's cache is shared by every variant.
function systemBlocks(system, ttl) {
  const cache = { type: 'ephemeral', ...(ttl === '1h' ? { ttl: '1h' } : {}) };
  const parts = String(system || '').split(`\n${CACHE_BOUNDARY}\n`).filter((t) => t.trim());
  return parts.map((text) => ({ type: 'text', text, cache_control: cache }));
}

// Nothing to start ahead of time: an HTTP request has no start-up to hide (brain/index.js
// prewarm and guidance accept null).
const startApi = () => null;

/**
 * @returns {{ cancel: () => void, done: Promise<{ ok, error?, usage?, costUsd?, model?, apiStartMs?, cancelled? }> }}
 */
function runApi({ system, user, tier = 'fast', onText = () => {}, images, cacheTtl }) {
  if (!client) {
    return { cancel() {}, done: Promise.resolve({ ok: false, error: 'No Anthropic API key yet. Add one in Settings → AI.' }) };
  }
  const { model, effort } = TIERS[tier] || TIERS.fast;
  const ttl = cacheTtl === '1h' ? '1h' : '5m';
  const content = images?.length
    ? [...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType || 'image/jpeg', data: i.data } })), { type: 'text', text: user }]
    : user;
  const askedAt = Date.now();
  let apiStartMs = null;
  let cancelled = false;
  let stream;
  try {
    stream = client.messages.stream({
      model,
      max_tokens: 32000,
      output_config: { effort },
      system: systemBlocks(system, ttl),
      messages: [{ role: 'user', content }],
    });
  } catch (e) {
    return { cancel() {}, done: Promise.resolve({ ok: false, error: friendly(e) }) };
  }
  const done = (async () => {
    let modelUsed = model;
    try {
      for await (const ev of stream) {
        if (ev.type === 'message_start') {
          modelUsed = ev.message?.model || modelUsed;
          if (apiStartMs === null) apiStartMs = Date.now() - askedAt;
        } else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
          onText(ev.delta.text);
        }
      }
      const msg = await stream.finalMessage();
      const usage = msg.usage;
      if (msg.stop_reason === 'refusal') return { ok: false, error: 'Claude declined to answer that one.', usage, model: modelUsed, costUsd: costOf(modelUsed, usage, ttl), apiStartMs };
      return { ok: true, usage, model: modelUsed, costUsd: costOf(modelUsed, usage, ttl), apiStartMs };
    } catch (e) {
      if (cancelled) return { ok: false, error: 'cancelled', cancelled: true };
      return { ok: false, error: friendly(e), model: modelUsed, apiStartMs };
    }
  })();
  return { cancel: () => { cancelled = true; try { stream.abort(); } catch { /* already ended */ } }, done };
}

module.exports = { runApi, startApi, setKey, hasKey, checkKey, looksLikeKey, systemBlocks, costOf, TIERS };
