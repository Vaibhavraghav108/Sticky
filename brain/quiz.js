// Quiz me (release 0.2.0): three quick multiple-choice questions about the answer just given, to
// check it was understood. One small call on the user's chosen model (Low is plenty: the answer
// is in the request, nothing is looked up). Getting all three right moves the field's level up
// one step, as "Too simple" does (main.js quiz:done); a wrong answer changes nothing.
const { runModel } = require('./ai');

const QUIZ_VERSION = 'q1';
const SYSTEM = `You write a short quiz for a learner who just read an explanation.
Write exactly 3 multiple-choice questions that check understanding of THAT explanation, not trivia and not facts it does not contain. Mix: one about the main idea, one about how or why, one applying it to a small new case.
Each question on its own line as one JSON object, nothing else (no prose, no code fences, no numbering):
{"q":"<question, under 110 characters>","options":["<A>","<B>","<C>"],"right":<0, 1 or 2>,"why":"<one short sentence saying why the right option is right, under 120 characters>"}
Rules: 3 options, short (under 60 characters each), only one clearly right, the wrong ones plausible. Vary which index is right. Plain English, no markdown, no emoji. Code or maths in words or plain characters.`;

// Lines of JSON (possibly with stray text, fences or a trailing comma) -> up to 3 valid questions.
function parseQuiz(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim().replace(/,$/, '');
    if (!line.startsWith('{')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    const options = Array.isArray(o.options) ? o.options.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 4) : [];
    const right = Number(o.right);
    const q = String(o.q || '').trim();
    if (!q || options.length < 2 || !Number.isInteger(right) || right < 0 || right >= options.length) continue;
    out.push({ q: q.slice(0, 200), options: options.map((x) => x.slice(0, 100)), right, why: String(o.why || '').trim().slice(0, 200) });
    if (out.length === 3) break;
  }
  return out;
}

// { question, answer } -> { cancel, done: Promise<{ ok, questions, error, usage, costUsd, model, ms }> }
function makeQuiz({ question = '', answer = '', tier = 'fast', cwd } = {}) {
  const user = `The learner asked: ${String(question).slice(0, 300)}\n\nThe explanation they read:\n${String(answer).slice(0, 6000)}`;
  let text = '';
  const t0 = Date.now();
  const run = runModel({ system: SYSTEM, user, tier, cwd, cacheTtl: '5m', onText: (t) => { text += t; } });
  const done = run.done.then((res) => {
    const questions = res.ok ? parseQuiz(text) : [];
    return { ok: res.ok && questions.length > 0, questions, error: res.ok ? (questions.length ? undefined : 'no questions came back') : res.error, usage: res.usage, costUsd: res.costUsd, model: res.model, ms: Date.now() - t0 };
  });
  return { cancel: () => run.cancel(), done };
}

module.exports = { makeQuiz, parseQuiz, QUIZ_VERSION, SYSTEM };
