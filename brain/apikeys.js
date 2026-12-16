// The AI providers that take the user's own API key instead of a CLI (D-044): Anthropic, OpenAI
// (ChatGPT's models), Gemini, and any OpenAI-compatible endpoint. One table so brain/ai.js, brain/providers.js and main.js (key
// files) treat them alike. Each module has setKey, hasKey, checkKey and a run/start pair with the
// contract of brain/claude.js.

const anthropic = require('./anthropic');
const openai = require('./openai-api');
const gemini = require('./gemini-api');
const custom = require('./custom-api');

const KEY_PROVIDERS = {
  api: { mod: anthropic, run: anthropic.runApi, start: anthropic.startApi, file: 'anthropic-key.bin',
    name: 'Anthropic API key', maker: 'Claude · pay as you go', company: 'Anthropic', tierLabels: { fast: 'Haiku', smart: 'Sonnet', best: 'Opus' },
    placeholder: 'sk-ant-…', where: 'console.anthropic.com → API keys', cheap: 'about $0.001 for a written answer on Low' },
  openai: { mod: openai, run: openai.runOpenAI, start: openai.startOpenAI, file: 'openai-key.bin',
    name: 'OpenAI API key', maker: 'ChatGPT models · pay as you go', company: 'OpenAI', tierLabels: { fast: 'GPT-6 Luna', smart: 'GPT-6.2 Sol', best: 'GPT-6.3 Astra' },
    placeholder: 'sk-…', where: 'platform.openai.com → API keys', cheap: 'about $0.001 for a written answer on Low' },
  gemini: { mod: gemini, run: gemini.runGemini, start: gemini.startGemini, file: 'gemini-key.bin',
    name: 'Gemini API key', maker: 'Google · pay as you go', company: 'Google', tierLabels: { fast: '3.5 Flash-Lite', smart: '4 Hydrogen', best: '4 Carbon' },
    placeholder: 'AIza…', where: 'aistudio.google.com → Get API key', cheap: 'about $0.003 for a written answer on Low' },
  // Any OpenAI-compatible endpoint (OmniRoute, LiteLLM, OpenRouter, a local server): base URL,
  // model and an optional key, saved together as JSON in one encrypted file. One model for every
  // tier, so tierLabels come from the saved model (brain/providers.js status).
  custom: { mod: custom, run: custom.runCustom, start: custom.startCustom, file: 'custom-endpoint.bin', custom: true,
    name: 'Other endpoint', maker: 'OpenAI-compatible (OmniRoute, LiteLLM, OpenRouter…)', company: 'your endpoint', tierLabels: {},
    placeholder: 'key (leave empty if none)', where: 'your gateway, for example OmniRoute’s dashboard', cheap: 'whatever your endpoint charges' },
};
const isKeyProvider = (id) => Object.prototype.hasOwnProperty.call(KEY_PROVIDERS, id);

module.exports = { KEY_PROVIDERS, isKeyProvider };
