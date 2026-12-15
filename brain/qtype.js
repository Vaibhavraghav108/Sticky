// The question's type, decided locally from its words (no AI call): the answer card's shape
// (brain/prompt.js "SHAPE BY QUESTION TYPE") and whether a written answer becomes a drawing
// (brain/index.js answerMode). Owner 2026-12-11 (docs/working/answer-card.md): words only, never
// Claude guessing (the 2026-12-02 rule).
//
//   define  "what is X", "meaning of X", "define X", a bare term
//   how     "how does X work", "why does X", "what happens when", a process or mechanism
//   compare "X vs Y", "difference between X and Y", "compare"
//   page    an attached screenshot, selection or file with no more specific question
//   solve   "solve 2x+3=7", "calculate…", an equation or a sum
//   other   anything else, and "how do I…" tasks (guidance's words, renderer/guide.js wantsGuide)
//
// Checked in this order: solve, compare, guidance task, how, define; then 'page' when something
// is attached and nothing more specific matched.

const SOLVE = /\b(solve|calculate|compute|evaluate|simplify|factori[sz]e|differentiate|integrate|work out|find the (value|sum|product|area|volume|derivative|integral|roots?) of)\b|[a-z0-9)]\s*=\s*[-a-z0-9(]|\b\d+(\.\d+)?\s*([+*/^×÷]|-(?=\s*\d)|x(?=\s*\d))\s*\(?\d/i;
const COMPARE = /\b(vs\.?|versus|differences? between|differen(t|ce) from|differs? from|compared? (to|with)|compare|comparison (of|between)|which is better)\b/i;
// A task in an app ("how do I…"), not a mechanism to explain. Broader than renderer/guide.js
// GUIDE_WORDS on purpose: since I-244 such questions are answered, not guided, unless the Guide
// button is on, and this only shapes that answer.
const GUIDE = /\b(how (do|can|should|would) i|how i (can|should|do)|how to|guide me|walk me through|show me (how|where)|take me (to|through)|where (do|should|can) i|where is the .+ (button|option|setting|menu)|help me (to )?(order|book|find|change|set|open|buy|send|pay|cancel|search|get|go|use|make|do)|navigate to)\b/i;
// "how many / how much / how long…" asks for a fact, not a mechanism.
const HOW_FACT = /\bhow (many|much|long|old|far|big|tall|often|fast|heavy|large|small|deep|high)\b/i;
// A bare "why?" or "how?" (a follow-up) is not a new mechanism to draw: words must follow.
const HOW = /^\s*(how|why)\s+\w|\b(how (does|do|is|are|did|was|were|can|could|would|will)\b|why (does|do|is|are|did|was|were|can|can't|cannot|don't|doesn't|isn't|aren't)\b|what happens (when|if|after|before|during|in|to|inside)|what (causes|makes)|explain (how|why)|how (the|a|an|it|this|that|these|those|they|we|our|my|your)\b|(the )?process of|steps (of|in|to)|mechanism|how .{1,60}\bworks?\b)/i;
// Small talk ("hey, how are you doing today?", "what are you up to?"): a chat, not a mechanism to
// draw. Owner 2026-12-11: "why is it drawing for every question" after "how are you" drew a lesson.
const SMALLTALK = /^\s*(?:(?:hey|hi|hello|yo|so|ok(?:ay)?|well|like|bro|buddy|sticky|man|dude)[\s,!.]+)*(?:like\s+)?(?:how (?:are|r) (?:you|u|ya)(?: doing| going| feeling)?|how(?:'s| is) (?:it going|life|your day|everything|things)|how (?:have|were) you(?: been)?|how was your (?:day|night|weekend)|how do you do|what(?:'s| is| are) (?:up|new|you (?:doing|up to))|what are you (?:doing|up to)|who are you|who (?:made|built|created) you|what(?:'s| is) your name|what are you|are you (?:ok|okay|there|alive|(?:an? )?(?:ai|bot|robot|human|real|claude|chatgpt|gpt))|(?:good )?(?:morning|evening|night)|thanks?(?: you)?|thank you)\b/i;
const GREETING_ONLY = /^\s*(?:(?:hey|hi|hello|yo|sup|bro|buddy|sticky|man|dude|there|ok(?:ay)?|cool|nice|thanks?)[\s,!.?]*)+$/i;
const DEFINE = /^\s*(what('s| is| are| was| were)\b|what does .+ (mean|stand for)|what do you mean by|what is meant by|who (is|was|were|are)\b|define\b|definition of|(the )?meaning of|explain the (term|word|concept|idea) |tell me about\b)|\bmean(s|ing)?\s*[?.!]*\s*$|\bstands? for\b/i;
// "what is this / that / it (about)?": the attached thing itself, not a word to define.
const DEICTIC = /^\s*what('s| is| are)\s+(this|that|it|these|those|here)\b(?!\s+(word|term|phrase|symbol|abbreviation|acronym)\b)/i;
// A bare term ("photosynthesis", "black holes?"): at most 3 words, no verb-like question words.
const BARE_TERM = /^\s*[a-z][\w'-]*(\s+[\w'-]+){0,2}\s*\??\s*$/i;
const NOT_TERM = /\b(this|that|it|explain|tell|show|summar\w*|help|please|notes?|why|how|what|who|when|where|which|can|could|should|is|are|do|does)\b/i;

function questionType({ question = '', hasScreen = false, hasSelection = false, hasFile = false } = {}) {
  const q = String(question || '').replace(/\s+/g, ' ').trim();
  const attached = !!(hasScreen || hasSelection || hasFile);
  if (!q) return attached ? 'page' : 'other';
  if ((SMALLTALK.test(q) && q.length < 80) || GREETING_ONLY.test(q)) return 'other';
  if (SOLVE.test(q)) return 'solve';
  if (COMPARE.test(q)) return 'compare';
  if (GUIDE.test(q)) return 'other';
  if (HOW.test(q) && !HOW_FACT.test(q)) return 'how';
  if (DEICTIC.test(q)) return attached ? 'page' : 'other';
  if (DEFINE.test(q)) return 'define';
  if (!attached && BARE_TERM.test(q) && !NOT_TERM.test(q)) return 'define';
  return attached ? 'page' : 'other';
}

const QUESTION_TYPES = ['define', 'how', 'compare', 'page', 'solve', 'other'];

// Match explicit presentation instructions separately from the subject of the question.
const EXACT_REPLY = /\b(?:(?:just|only) (?:the |an? )?(?:acronym|expansion|sentence|number|name|result|answer|letter)|(?:in |with )?(?:one|a single) (?:word|sentence)|(?:acronym|number|name|result|answer) only)\b/i;
const TEXT_REPLY = /\b(?:text[- ]only|in (?:plain )?text only|(?:no|without) (?:an? |any )?(?:diagrams?|drawings?|animations?|pictures?|whiteboards?)|(?:do not|don['’]t) (?:draw|animate|sketch|illustrate))\b/i;
function wantsWritten(question) {
  return TEXT_REPLY.test(question) || EXACT_REPLY.test(question);
}
module.exports = { questionType, QUESTION_TYPES, wantsWritten, EXACT_REPLY };
