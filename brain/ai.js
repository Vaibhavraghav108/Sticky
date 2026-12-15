// One entry point for "ask the AI": picks the provider the user chose in Settings (Claude Code,
// Codex, or the user's own API key for Anthropic, OpenAI or Gemini, D-044) so brain/index.js and
// brain/picture.js don't care which.

const claude = require('./claude');
const codex = require('./codex');
const { KEY_PROVIDERS, isKeyProvider } = require('./apikeys');

const IDS = ['claude', 'codex', ...Object.keys(KEY_PROVIDERS)];
let active = 'claude';
const setProvider = (id) => { if (IDS.includes(id)) active = id; };
const getProvider = () => active;

const runModel = (opts) => (active === 'codex' ? codex.runCodex(opts) : isKeyProvider(active) ? KEY_PROVIDERS[active].run(opts) : claude.runClaude(opts));
const startModel = (opts) => (active === 'codex' ? codex.startCodex(opts) : isKeyProvider(active) ? KEY_PROVIDERS[active].start(opts) : claude.startClaude(opts));
/** Gives a key provider its key ('' removes it). The key stays in the main process. */
const setApiKey = (id, key) => { if (isKeyProvider(id)) KEY_PROVIDERS[id].mod.setKey(key); };

module.exports = { IDS, setProvider, getProvider, runModel, startModel, setApiKey };
