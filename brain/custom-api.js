// Runs one request through any OpenAI-compatible endpoint the user names (a router or gateway
// such as OmniRoute, LiteLLM or OpenRouter, or a local server). Same contract as brain/anthropic.js:
// { cancel, done }, text streamed to onText, usage reported in Anthropic's field names.
//
// It uses the Chat Completions API, not OpenAI's newer Responses API: Chat Completions is the one
// shape nearly every gateway copies. The saved "key" is a small JSON object { baseURL, model, key }
// so main.js can keep storing one encrypted string per provider, like the other key providers.
// The key may be empty (a local gateway often needs none).

const OpenAI = require('openai');
const { stripBoundary } = require('./prompt');

const OpenAIClient = OpenAI.default || OpenAI.OpenAI || OpenAI;

// Known services: pick one and paste its key; the URL is filled in. `model` is the default when the
// user leaves the model empty: OmniRoute's "auto" builds a virtual combo from the connected
// providers, OpenRouter's "openrouter/auto" picks a model per request. A named OmniRoute combo
// (several models with fallback) is used by typing the combo's name as the model.
// Checked 2026-12-16 against the services' docs: OmniRoute README, opencode.ai/docs/zen.
const SERVICES = {
  omniroute: { name: 'OmniRoute', baseURL: 'http://localhost:20128/v1', model: 'auto' },
  openrouter: { name: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', model: 'openrouter/auto' },
  opencode: { name: 'OpenCode Zen', baseURL: 'https://opencode.ai/zen/v1' },
  other: { name: 'Other' },
};

let cfg = { service: '', baseURL: '', model: '', key: '' };
let client = null;

/** Reads the saved JSON. Anything else (or a bad URL) is an empty config. */
function parse(raw) {
  let o;
  try { o = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {}; } catch { o = {}; }
  const key = String(o.key || '').trim();
  let service = SERVICES[o.service] ? o.service : '';
  if (!service && /^sk-or-/.test(key)) service = 'openrouter'; // an OpenRouter key names its service
  // Many services' docs show the full request URL, so a pasted ".../v1/chat/completions" (or
  // ".../v1/models") is trimmed back to the base the SDK adds those paths to.
  let baseURL = String(o.baseURL || '').trim().replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/i, '').replace(/\/+$/, '');
  if (service && service !== 'other' && !baseURL) baseURL = SERVICES[service].baseURL;
  if (!service) service = 'other';
  return { service, baseURL: /^https?:\/\/\S+$/i.test(baseURL) ? baseURL : '', model: String(o.model || '').trim(), key };
}
// The OpenAI SDK refuses an empty apiKey; a keyless local gateway ignores whatever is sent.
const makeClient = (c, extra = {}) => new OpenAIClient({ baseURL: c.baseURL, apiKey: c.key || 'none', maxRetries: 2, ...extra });

function setKey(raw) {
  const c = parse(raw);
  if (c.service === cfg.service && c.baseURL === cfg.baseURL && c.model === cfg.model && c.key === cfg.key) return;
  cfg = c;
  client = c.baseURL && c.model ? makeClient(c) : null;
}
const hasKey = () => !!client;
/** Non-secret parts for Settings (never the key). */
const info = () => (client ? { service: SERVICES[cfg.service]?.name || 'Other', baseURL: cfg.baseURL, model: cfg.model } : null);
const looksLikeKey = (raw) => { const c = parse(raw); return !!(c.baseURL && c.model); };
// A server's own error message often has no closing full stop; add one before another sentence follows.
const sentence = (t) => (t && !/[.!?…]$/.test(t) ? `${t}.` : t);

function friendly(e) {
  const status = e?.status;
  const msg = String(e?.error?.message || e?.message || e || '');
  if (status === 401 || status === 403) return `The endpoint rejected the key (${status}). Check it in Settings → AI.`;
  if (status === 429) return 'Rate limit (429): the endpoint is out of usage or busy right now.';
  if (status === 404) return `The endpoint has no such model or path (404). Check the base URL (it usually ends in /v1) and the model name. ${msg.slice(0, 120)}`;
  if (status >= 500) return `The endpoint had an error (${status}). ${msg.slice(0, 120)}`;
  if (/ECONNREFUSED/i.test(msg)) return 'Nothing answered at that base URL. Is the gateway (for example OmniRoute) running?';
  if (/ENOTFOUND|ETIMEDOUT|network|fetch failed|Connection error/i.test(msg)) return 'Could not reach the endpoint. Check the base URL and your connection.';
  return msg.slice(0, 200) || 'The request failed.';
}

/**
 * Checks the endpoint before saving: lists its models (no tokens). An empty model becomes the
 * service's default (OmniRoute "auto", OpenRouter "openrouter/auto"), or the only model offered;
 * otherwise the answer carries the model list for Settings to offer. When the model is not in the
 * list (gateways often leave combos out), one tiny chat request decides.
 * { ok, save?: the config JSON to store, error?, models? }
 */
async function checkKey(raw) {
  const c = parse(raw);
  if (!c.baseURL) return { ok: false, error: c.service === 'other' ? 'Enter the base URL, starting with http:// or https:// (it usually ends in /v1).' : 'Pick a service.' };
  const test = makeClient(c, { maxRetries: 0, timeout: 20000 });
  let ids = [];
  try {
    for await (const m of test.models.list()) { ids.push(m.id); if (ids.length >= 1000) break; }
  } catch (e) {
    if (e?.status !== 404) return { ok: false, error: friendly(e) };
    ids = []; // no model list at this endpoint: the chat test below decides
  }
  const offered = (n = 12) => (ids.length ? ` It offers: ${ids.slice(0, n).join(', ')}${ids.length > n ? ', …' : ''}` : '');
  if (!c.model) c.model = SERVICES[c.service]?.model || (ids.length === 1 ? ids[0] : '');
  if (!c.model) return { ok: false, error: `Pick a model (or your combo's name) from the list.${ids.length ? '' : ' This endpoint did not list its models: type one.'}`, models: ids.slice(0, 1000) };
  const save = JSON.stringify(c);
  if (ids.includes(c.model)) return { ok: true, save };
  try {
    await test.chat.completions.create({ model: c.model, messages: [{ role: 'user', content: 'Say OK.' }], max_tokens: 1 });
    return { ok: true, save };
  } catch (e) {
    return { ok: false, error: `Model "${c.model}": ${sentence(friendly(e).trim())}${offered()}`, models: ids.slice(0, 1000) };
  }
}

// Chat Completions usage, in the field names the rest of the app reads (Anthropic's).
function usageOf(u) {
  if (!u) return undefined;
  const cached = u.prompt_tokens_details?.cached_tokens || 0;
  return { input_tokens: Math.max(0, (u.prompt_tokens || 0) - cached), cache_read_input_tokens: cached, cache_creation_input_tokens: 0, output_tokens: u.completion_tokens || 0 };
}

const startCustom = () => null; // nothing to start ahead: no process

// One model for every tier: a gateway's own routing (an OmniRoute combo, say) picks the real one.
function runCustom({ system, user, onText = () => {}, images }) {
  if (!client) return { cancel() {}, done: Promise.resolve({ ok: false, error: 'No endpoint set yet. Add one in Settings → AI.' }) };
  const { model } = cfg;
  const content = [
    ...(images || []).map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mediaType || 'image/jpeg'};base64,${i.data}` } })),
    { type: 'text', text: user },
  ];
  const ac = new AbortController();
  const askedAt = Date.now();
  let apiStartMs = null;
  let cancelled = false;
  const done = (async () => {
    let modelUsed = model;
    try {
      const stream = await client.chat.completions.create({
        model,
        messages: [{ role: 'system', content: stripBoundary(system) }, { role: 'user', content: images?.length ? content : user }],
        // No max_tokens: models behind a gateway have different output limits, and asking for more
        // than a model allows is an error. The endpoint's own default applies.
        stream: true,
        stream_options: { include_usage: true },
      }, { signal: ac.signal });
      let usage;
      for await (const ev of stream) {
        if (apiStartMs === null) apiStartMs = Date.now() - askedAt;
        if (ev.model) modelUsed = ev.model;
        const d = ev.choices?.[0]?.delta?.content;
        if (d) onText(d);
        if (ev.usage) usage = usageOf(ev.usage);
      }
      // A gateway's price is unknown here (OmniRoute's free routes cost nothing): no cost.
      return { ok: true, usage, model: modelUsed, costUsd: undefined, apiStartMs };
    } catch (e) {
      if (cancelled) return { ok: false, error: 'cancelled', cancelled: true };
      return { ok: false, error: friendly(e), model: modelUsed, apiStartMs };
    }
  })();
  return { cancel: () => { cancelled = true; ac.abort(); }, done };
}

module.exports = { SERVICES, runCustom, startCustom, setKey, hasKey, info, checkKey, looksLikeKey, usageOf, parse };
