// Who an answer is for, read from the request alone: a guess at its field and the level the
// question's own words ask for ("like I'm 5"). Nothing is stored or learned about the user: the
// learning profile that did that was removed (D-043).

const LEVELS = ['new', 'learning', 'comfortable', 'expert'];

// seeds: distinctive lowercase words for the cold-start keyword guess (whole-word match)
const DOMAINS = [
  { id: 'tech', label: 'Tech & software', seeds: ['software', 'code', 'api', 'javascript', 'python', 'function', 'database', 'server', 'compiler', 'algorithm', 'framework', 'frontend', 'backend', 'git', 'linux', 'browser', 'programming', 'bug'] },
  { id: 'engineering', label: 'Engineering', seeds: ['circuit', 'voltage', 'torque', 'load', 'stress', 'beam', 'thermodynamics', 'turbine', 'mechanical', 'electrical', 'schematic', 'tolerance', 'actuator', 'sensor', 'hydraulic', 'welding', 'cad'] },
  { id: 'law', label: 'Law', seeds: ['court', 'statute', 'contract', 'plaintiff', 'defendant', 'liability', 'tort', 'jurisdiction', 'clause', 'judgment', 'legal', 'verdict', 'constitution', 'attorney', 'appeal', 'precedent', 'negligence', 'breach'] },
  { id: 'health', label: 'Health & medicine', seeds: ['patient', 'disease', 'symptom', 'diagnosis', 'clinical', 'treatment', 'medication', 'surgery', 'infection', 'vaccine', 'doctor', 'therapy', 'anatomy', 'dose', 'syndrome', 'chronic', 'immune'] },
  { id: 'fitness', label: 'Fitness & sport', seeds: ['workout', 'exercise', 'muscle', 'cardio', 'reps', 'squat', 'marathon', 'training', 'stretching', 'protein', 'deadlift', 'endurance', 'athlete', 'yoga', 'gym', 'calories'] },
  { id: 'business', label: 'Business & money', seeds: ['revenue', 'profit', 'market', 'investor', 'stock', 'equity', 'startup', 'budget', 'inflation', 'interest', 'portfolio', 'accounting', 'marketing', 'customers', 'valuation', 'loan', 'tax', 'finance'] },
  { id: 'science', label: 'Science', seeds: ['atom', 'molecule', 'cell', 'energy', 'experiment', 'hypothesis', 'gravity', 'chemical', 'species', 'evolution', 'physics', 'chemistry', 'biology', 'quantum', 'particle', 'ecosystem', 'dna'] },
  { id: 'maths', label: 'Maths & statistics', seeds: ['theorem', 'proof', 'equation', 'integral', 'derivative', 'matrix', 'probability', 'variance', 'algebra', 'geometry', 'calculus', 'vector', 'polynomial', 'lemma', 'statistics', 'regression', 'prime'] },
  { id: 'art', label: 'Art & design', seeds: ['painting', 'colour', 'color', 'canvas', 'sketch', 'typography', 'composition', 'palette', 'illustration', 'sculpture', 'brush', 'layout', 'perspective', 'gallery', 'artist', 'design', 'pigment'] },
  { id: 'music', label: 'Music', seeds: ['melody', 'chord', 'rhythm', 'harmony', 'scale', 'tempo', 'guitar', 'piano', 'song', 'notes', 'bass', 'orchestra', 'composer', 'beat', 'lyrics', 'key signature', 'octave'] },
  { id: 'history', label: 'History & society', seeds: ['empire', 'war', 'revolution', 'dynasty', 'colonial', 'treaty', 'government', 'election', 'ancient', 'medieval', 'century', 'politics', 'democracy', 'society', 'culture', 'monarchy', 'civilization'] },
  { id: 'languages', label: 'Languages', seeds: ['grammar', 'vocabulary', 'verb', 'noun', 'pronunciation', 'tense', 'sentence', 'translation', 'syntax', 'dialect', 'alphabet', 'conjugation', 'linguistics', 'phrase', 'fluent', 'idiom'] },
  { id: 'cooking', label: 'Cooking & food', seeds: ['recipe', 'ingredients', 'bake', 'simmer', 'sauce', 'dough', 'oven', 'flavour', 'flavor', 'roast', 'chef', 'cuisine', 'saute', 'whisk', 'marinade', 'tablespoon', 'boil'] },
  { id: 'teaching', label: 'Teaching & learning', seeds: ['curriculum', 'pedagogy', 'classroom', 'lesson', 'teacher', 'students', 'assessment', 'syllabus', 'tutor', 'homework', 'exam', 'literacy', 'learners', 'education', 'school', 'rubric'] },
  { id: 'general', label: 'Everyday & other', seeds: [] },
];
const DOMAIN_IDS = new Set(DOMAINS.map((d) => d.id));

// The level a question asks for in its own words, or null (English only: D-031).
const ASK_NEW = /\b(eli5|like (i'?m|i am|im) (5|five|a kid|a child)|like a (kid|child|5 year old)|for (a )?(kid|child|beginner|layman)s?|beginner|layman|from scratch|no background)\b/i;
const ASK_EASY = /\b(simple|simply|simplest|plain|easy|easily|basic|basics|in short)\b/i;
function askedLevel(question) {
  if (ASK_NEW.test(question)) return 'new';
  if (ASK_EASY.test(question)) return 'learning';
  return null;
}

// The learner's age group, read from what they typed (owner 2026-12-16: "if any user of any age
// is using our app it should give the animation accordingly on the basis of the prompt"). Only
// plain cues count: a stated age ("I'm 8", "my 7 year old"), a school year ("class 4", "3rd
// grade", "high school") or who it is for ("for kids", "my grandma", "I'm retired"). Nothing is
// guessed from spelling or style, and nothing is stored (D-043): a conversation's earlier
// questions are read again for a follow-up. Adults (18 to 59) get null: their lessons are as before.
// "Like I'm 5" is a wish for easy words (askedLevel), not an age.
const UNIT_AFTER = /^\s*(?:%|percent|feet|foot|ft|inch|inches|cm|mm|m\b|metres?|meters?|km|kg|kilos?|g\b|grams?|lbs?|pounds?|minutes?|mins?|hours?|hrs?|seconds?|secs?|days?|weeks?|months?|times?|km\/h|mph|dollars?|rupees?|rs\b|\$|x\b|out of|of\b|in\b|on\b)/i;
const SCHOOL = [
  // [pattern, band]: a school year read from its number (index 1) or a fixed band.
  [/\b(?:kindergarten|kindergarden|nursery school|pre-?school|primary school|elementary school|lower school)\b/i, 'kid'],
  [/\b(?:middle school|junior high|high school|highschool|secondary school|senior secondary|teenager|i'?m a teen|i am a teen)\b/i, 'teen'],
  [/\b(\d{1,2})(?:st|nd|rd|th) ?(?:grade|grader|class|standard|std)\b/i, null],
  [/\b(?:i'?m in|i am in|in|for|a|my) (?:class|grade|std\.?|standard|year) ?(\d{1,2})\b/i, null],
  [/\b(?:class|grade|std\.?|standard) ?(\d{1,2})(?:th|st|nd|rd)? (?:student|kid|child|science|maths?|physics|chemistry|biology|history|geography|english|homework|syllabus|exam|book|chapter|ncert|cbse|icse)\b/i, null],
];
const KID_FOR = /\b(?:for (?:a )?(?:kids?|children|child|little ones?|toddlers?)|to (?:a )?(?:kids?|child|children)|i'?m (?:a|just a) (?:kid|child|little kid)|i am (?:a|just a) (?:kid|child))\b/i;
const SENIOR_FOR = /\b(?:my (?:grand(?:ma|pa|mother|father|parents?|mom|dad)|granny|nani|nana|dadi|dada|grand-?mum)|(?:i'?m|i am) (?:a )?(?:senior citizen|retiree|pensioner|retired)|senior citizens?|elderly|old age home|for (?:old|older|elderly) (?:people|folks|adults?))\b/i;
function bandOfAge(n) {
  if (!Number.isFinite(n) || n < 3 || n > 110) return null;
  return n <= 10 ? 'kid' : n <= 17 ? 'teen' : n >= 60 ? 'senior' : 'adult';
}
// A school year (class/grade 1..12) as an age band: class 1 is about 6, so up to class 5 is a child.
const bandOfYear = (n) => (n >= 1 && n <= 5 ? 'kid' : n >= 6 && n <= 12 ? 'teen' : null);
function ageIn(question) {
  const q = String(question || '').toLowerCase().replace(/[’`]/g, "'");
  if (!q.trim()) return null;
  const found = (band, age = null, cue = '') => (band && band !== 'adult' ? { band, age, cue } : band === 'adult' ? { band: null, age, cue } : null);
  // A stated age: "i'm 8", "i am 8 years old", "my 7 year old", "a 10-year-old".
  // "Like I'm 5" / "like a 5 year old" is a wish for easy words, not the learner's age.
  const likeBefore = (i) => /\blike (?:a |an |)$/.test(q.slice(Math.max(0, i - 8), i));
  let m = /\b(\d{1,3})(?:[- ]?(?:years?|yrs?)[- ]?old|[- ]?yo)\b/.exec(q);
  if (m && !likeBefore(m.index)) return found(bandOfAge(+m[1]), +m[1], m[0]);
  m = /\b(?:i'?m|i am|im|age|aged|my age is|she'?s|he'?s|she is|he is|who is|who'?s|(?:my )?(?:son|daughter|kid|child|brother|sister|nephew|niece|grandson|granddaughter|student)(?:'s| is))\s+(\d{1,3})\b/.exec(q);
  if (m && !likeBefore(m.index) && !UNIT_AFTER.test(q.slice(m.index + m[0].length))) return found(bandOfAge(+m[1]), +m[1], m[0]);
  for (const [re, band] of SCHOOL) {
    const s = re.exec(q);
    if (s) return found(band || bandOfYear(+s[1]), null, s[0]);
  }
  if (KID_FOR.test(q)) return found('kid', null, KID_FOR.exec(q)[0]);
  if (SENIOR_FOR.test(q)) return found('senior', null, SENIOR_FOR.exec(q)[0]);
  return null;
}
// This question first; else this conversation's earlier questions, newest first. An adult age
// stated later ("I'm 35") ends an earlier child's age.
function ageOf(question, earlier = []) {
  const all = [question, ...(Array.isArray(earlier) ? earlier.slice().reverse() : [])];
  for (const q of all) {
    const a = ageIn(q);
    if (a) return a.band ? a : null;
  }
  return null;
}

// The AGE line: how to teach this age. It sits in the message, not the system prompt, so a lesson
// for an adult is written from exactly the same prompt as before (prompt changes lowered kit
// lessons once, I-166). Age sets tone and pace; what they know still follows LEVEL and their words.
const AGE_RULES = {
  kid: 'a young child. Teach like a kind teacher of young children: very short sentences and words a child knows; a comparison from their world (toys, food, pets, school, games); one small idea per step with at most 3 new things drawn at once, big, bright and friendly (icons of real things); small whole numbers; a warm, playful, encouraging tone and a cheer at the end; never scary or grown-up details',
  teen: 'a teenager. Real terms, each explained once; examples from their world (phones, games, sport, music, school); lively but never childish; clear steps',
  senior: 'an older adult. Respectful plain words, never childish and no slang; explain every tech word and do not assume app or computer habits; calm and unhurried: one idea at a time, at most 3 new things drawn per step, large clear labels',
};
function ageLine(age) {
  if (!age || !AGE_RULES[age.band]) return [];
  return [`AGE (from the learner's own words; tone and pace only, what they know follows LEVEL): ${age.age ? `about ${age.age}, ` : ''}${AGE_RULES[age.band]}.`];
}

// The message's AUDIENCE line. Page or file text needs at least 2 keyword hits (one stray word in
// a long text proves little); a typed question alone needs 1 ("how does a vaccine work" is health).
// earlier: this conversation's earlier questions (oldest first), read again for the age only.
function audience({ text, question, earlier } = {}) {
  const t = typeof text === 'string' ? text : '', asked = typeof question === 'string' ? question : '';
  const lower = `${t} ${asked}`.toLowerCase();
  const words = new Set(lower.match(/[\p{L}\p{N}_+#]+/gu) || []);
  const has = (w) => (w.includes(' ') ? lower.includes(w) : words.has(w) || words.has(`${w}s`));
  let domain = 'general', best = t.trim() ? 1 : 0;
  for (const d of DOMAINS) {
    const n = d.seeds.filter(has).length;
    if (n > best) { best = n; domain = d.id; }
  }
  const age = ageOf(asked, earlier);
  // A young child is new to most things unless their words say otherwise ("I'm 9 and I code").
  const level = askedLevel(asked) || (age?.band === 'kid' ? 'new' : 'learning');
  return { domain, level, age: age ? age.band : null, lines: [`AUDIENCE: domain=${domain} level=${level}`, ...ageLine(age)] };
}

// `meta domain=…` is read by the brain and never drawn. `learn …` lines belonged to the learning
// profile: saved lessons still hold them, so they are swallowed too. null = any other line.
function parseMeta(raw) {
  const m = /^\s*(?:\+|-\s)?\s*(meta|learn)(?:\s+|$)(.*)/.exec(String(raw ?? ''));
  if (!m) return null;
  const d = m[1] === 'meta' ? (/\bdomain="?([a-z]+)/.exec(m[2]) || [])[1] : null;
  return { domain: DOMAIN_IDS.has(d) ? d : null };
}

module.exports = { DOMAINS, LEVELS, askedLevel, ageOf, audience, parseMeta };
