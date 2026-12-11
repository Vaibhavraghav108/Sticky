const { spawn } = require('child_process');
const { createInterface } = require('readline');

const DISABLED_FEATURES = ['apps', 'hooks', 'in_app_browser', 'memories', 'plugins', 'shell_tool'];
const SERVER_ARGS = [
  'app-server', '--listen', 'stdio://',
  ...DISABLED_FEATURES.flatMap((feature) => ['--disable', feature]),
  '--enable', 'skip_host_skill_discovery',
  '-c', 'web_search="disabled"',
  '-c', 'project_doc_max_bytes=0',
  '-c', 'model_provider="openai"',
];

// One server handles one lesson request. We can initialize it before the user types,
// and closing it cancels that request without affecting a picture or 3D model request.
function startServer(bin, cwd) {
  const child = spawn(bin, SERVER_ARGS, { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const replies = new Map();
  let nextId = 0;
  let stderr = '';
  let closeError;
  let onEvent;
  let onClose;

  function close(error) {
    if (closeError) return;
    closeError = error;
    for (const { reject } of replies.values()) reject(error);
    replies.clear();
    onClose?.(error);
  }

  function send(message) {
    if (closeError) throw closeError;
    child.stdin.write(JSON.stringify(message) + '\n');
  }

  function call(method, params) {
    return new Promise((resolve, reject) => {
      send({ id: ++nextId, method, params });
      replies.set(nextId, { resolve, reject });
    });
  }

  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (!message || closeError) return;
    if (message.method) {
      if (message.id === undefined) onEvent?.(message.method, message.params);
      else send({ id: message.id, error: { code: -32601, message: 'Interactive requests are unavailable in lessons.' } });
      return;
    }
    const reply = replies.get(message.id);
    if (reply) {
      replies.delete(message.id);
      if (message.error) reply.reject(new Error(message.error.message || 'Codex request failed.'));
      else reply.resolve(message.result);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
  child.stdin.on('error', close);
  child.on('error', close);
  child.on('close', () => close(new Error(stderr.trim().split('\n').pop() || 'Codex App Server closed.')));

  const kill = () => {
    close(new Error('Codex App Server stopped.'));
    if (!child.killed && child.exitCode === null) child.kill('SIGTERM');
  };
  const deadline = setTimeout(kill, 8000);
  const ready = (async () => {
    try {
      await call('initialize', { clientInfo: { name: 'sticky', title: 'Sticky', version: '0.1.0' } });
      send({ method: 'initialized' });
      const { config } = await call('config/read', { cwd });
      // App Server reads the normal Codex config to use the installed login. Empty
      // config tables merge with user entries, so disable each configured MCP server.
      if (config.model_provider !== 'openai' || config.openai_base_url ||
          (config.chatgpt_base_url && config.chatgpt_base_url !== 'https://chatgpt.com/backend-api/') ||
          config.web_search !== 'disabled' || DISABLED_FEATURES.some((feature) => config.features?.[feature] !== false)) {
        throw new Error('Codex App Server could not isolate the lesson configuration.');
      }
      return Object.fromEntries(Object.keys(config.mcp_servers || {}).map((name) => [name, { enabled: false }]));
    } catch {
      kill();
      return null;
    } finally {
      clearTimeout(deadline);
    }
  })();

  return {
    ready, call, kill, alive: () => !closeError,
    listen(event, closed) {
      onEvent = event;
      onClose = closed;
      if (closeError) onClose(closeError);
    },
  };
}

function streamTurn(server, threadId, input, effort, onText) {
  return new Promise((resolve, reject) => {
    const messages = new Map();
    let usage;
    const state = (id) => {
      if (!messages.has(id)) messages.set(id, { text: '', commentary: false });
      return messages.get(id);
    };
    server.listen((method, params) => {
      if (params?.threadId !== threadId) return;
      const item = params.item;
      if (method === 'item/started' && item?.type === 'agentMessage') {
        state(item.id).commentary = item.phase === 'commentary';
      } else if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
        const message = state(params.itemId);
        if (!message.commentary) {
          message.text += params.delta;
          onText(params.delta);
        }
      } else if (method === 'item/completed' && item?.type === 'agentMessage' && typeof item.text === 'string') {
        const message = state(item.id);
        if (!message.commentary && item.phase !== 'commentary') {
          // Some turns deliver the whole message or a final suffix only at completion.
          const text = item.text.startsWith(message.text) ? item.text : message.text;
          const suffix = text.slice(message.text.length);
          if (suffix) onText(suffix);
          if (text && !text.endsWith('\n')) onText('\n');
        }
        messages.delete(item.id);
      } else if (method === 'thread/tokenUsage/updated') {
        const total = params.tokenUsage?.total;
        if (total) usage = {
          input_tokens: total.inputTokens,
          output_tokens: total.outputTokens,
          cache_read_input_tokens: total.cachedInputTokens,
          cache_creation_input_tokens: total.cacheWriteInputTokens,
        };
      } else if (method === 'turn/completed') {
        const { status, error } = params.turn || {};
        resolve({
          ok: status === 'completed',
          cancelled: status === 'interrupted',
          error: status === 'completed' ? undefined : error?.message || `Codex turn ${status || 'failed'}.`,
          usage,
        });
      }
    }, reject);
    server.call('turn/start', { threadId, input, effort, serviceTierForTurn: 'default' }).catch(reject);
  });
}

module.exports = { startServer, streamTurn };
