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

// The message's AUDIENCE line. Page or file text needs at least 2 keyword hits (one stray word in
// a long text proves little); a typed question alone needs 1 ("how does a vaccine work" is health).
function audience({ text, question } = {}) {
  const t = typeof text === 'string' ? text : '', asked = typeof question === 'string' ? question : '';
  const lower = `${t} ${asked}`.toLowerCase();
  const words = new Set(lower.match(/[\p{L}\p{N}_+#]+/gu) || []);
  const has = (w) => (w.includes(' ') ? lower.includes(w) : words.has(w) || words.has(`${w}s`));
  let domain = 'general', best = t.trim() ? 1 : 0;
  for (const d of DOMAINS) {
    const n = d.seeds.filter(has).length;
    if (n > best) { best = n; domain = d.id; }
  }
  const level = askedLevel(asked) || 'learning';
  return { domain, level, lines: [`AUDIENCE: domain=${domain} level=${level}`] };
}

// `meta domain=…` is read by the brain and never drawn. `learn …` lines belonged to the learning
// profile: saved lessons still hold them, so they are swallowed too. null = any other line.
function parseMeta(raw) {
  const m = /^\s*(?:\+|-\s)?\s*(meta|learn)(?:\s+|$)(.*)/.exec(String(raw ?? ''));
  if (!m) return null;
  const d = m[1] === 'meta' ? (/\bdomain="?([a-z]+)/.exec(m[2]) || [])[1] : null;
  return { domain: DOMAIN_IDS.has(d) ? d : null };
}

module.exports = { DOMAINS, LEVELS, askedLevel, audience, parseMeta };
