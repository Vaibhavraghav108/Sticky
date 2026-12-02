// One entry point for "ask the AI": picks the provider the user chose in Settings
// (Claude Code or Codex) so brain/index.js and brain/picture.js don't care which.

const claude = require('./claude');
const codex = require('./codex');

let active = 'claude';
const setProvider = (id) => { if (id === 'claude' || id === 'codex') active = id; };
const getProvider = () => active;

const impl = () => (active === 'codex' ? codex : claude);
const runModel = (opts) => (active === 'codex' ? codex.runCodex(opts) : claude.runClaude(opts));
const startModel = (opts) => (active === 'codex' ? codex.startCodex(opts) : claude.startClaude(opts));

module.exports = { setProvider, getProvider, runModel, startModel, impl };
