// The AUDIENCE line and the model's meta line. Run: node --test brain/audience.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { DOMAINS, askedLevel, ageOf, audience, parseMeta } = req('./audience.js');
const { buildKitMessage } = req('./prompt.js');

test('field: a typed question needs one keyword, page text two', () => {
  assert.equal(audience({ question: 'okay tell me how a vaccine works' }).domain, 'health');
  assert.equal(audience({ text: 'A recipe page that mentions a vaccine once among other words.', question: 'what is this' }).domain, 'general');
  assert.equal(audience({ text: 'The contract says the plaintiff may appeal.' }).domain, 'law');
  assert.equal(audience({ question: 'hey' }).domain, 'general');
  assert.equal(audience().domain, 'general');
  assert.equal(new Set(DOMAINS.map((d) => d.id)).size, 15);
});

test('level: from the question\'s own words, else learning; nothing is remembered', () => {
  assert.equal(askedLevel('explain DNS like im 5'), 'new');
  assert.equal(askedLevel('for a beginner please'), 'new');
  assert.equal(askedLevel('how a vaccine works in simple plain eng'), 'learning');
  assert.equal(askedLevel('how does a vaccine work'), null);
  assert.deepEqual(audience({ question: 'vaccines like im 5' }).lines, ['AUDIENCE: domain=health level=new']);
  assert.deepEqual(audience({ question: 'how a vaccine works' }).lines, ['AUDIENCE: domain=health level=learning']);
});

test('meta gives the field; learn lines in saved lessons are swallowed', () => {
  assert.deepEqual(parseMeta('meta domain=law'), { domain: 'law' });
  assert.deepEqual(parseMeta('+ meta domain="tech"'), { domain: 'tech' });
  assert.deepEqual(parseMeta('meta domain=__proto__'), { domain: null });
  assert.deepEqual(parseMeta('learn term="estoppel" status=known domain=law'), { domain: null });
  assert.equal(parseMeta('say who=me text="meta domain=law"'), null);
  assert.equal(parseMeta('metal id=a'), null);
});

test('age: read from plain cues in the question; adults and look-alikes give null (owner 2026-12-16)', () => {
  const band = (q, earlier) => ageOf(q, earlier)?.band ?? null;
  // Children: a stated age, a school year, who it is for.
  assert.equal(band('im 8 what is gravity'), 'kid');
  assert.equal(band('I am 8 years old, how do plants eat'), 'kid');
  assert.equal(band('explain photosynthesis to my 7 year old'), 'kid');
  assert.equal(band('my son is 9, how do planes fly'), 'kid');
  assert.equal(band('i am in class 4 how does rain form'), 'kid');
  assert.equal(band('3rd grade science: what is a magnet'), 'kid');
  assert.equal(band('for kids: what is the sun'), 'kid');
  // Teens and older adults.
  assert.equal(band('i am 15 how do vaccines work'), 'teen');
  assert.equal(band('high school chemistry bonds'), 'teen');
  assert.equal(band('explain wifi to my grandma'), 'senior');
  assert.equal(band("I'm 72 how does a whatsapp video call work"), 'senior');
  assert.equal(band('i am retired, what is upi'), 'senior');
  // Adults, numbers that are not ages, and "like I'm 5" (a wish for easy words, not an age).
  for (const q of ['im 30 explain mortgages', 'im 5 feet tall is that short', 'i scored 8 out of 10', 'im 25 minutes late',
    'what is class 5 in python', 'grade 5 steel strength', 'i was 8 when i first saw snow', 'explain dns like im 5',
    'explain it like a 5 year old', 'explain recursion', '']) assert.equal(band(q), null, q);
  // A follow-up keeps the conversation's age; an adult age said later ends it.
  assert.equal(band('why do things fall', ['im 8 what is gravity']), 'kid');
  assert.equal(band('why', ['im 8 what is gravity', 'actually im 35']), null);
});

test('age: a child is new to things; the AGE line is added only when an age was found', () => {
  const kid = audience({ question: 'im 8 what is gravity' });
  assert.equal(kid.age, 'kid');
  assert.equal(kid.level, 'new');
  assert.equal(kid.lines.length, 2);
  assert.match(kid.lines[1], /^AGE .*about 8, a young child/);
  assert.equal(audience({ question: "im 9 and i'm a beginner coder, what is a loop" }).level, 'new');
  const old = audience({ question: 'explain wifi to my grandma' });
  assert.equal(old.level, 'learning'); // age changes tone and pace, never what they are assumed to know
  assert.match(old.lines[1], /an older adult/);
  const adult = audience({ question: 'how a vaccine works' });
  assert.equal(adult.age, null);
  assert.deepEqual(adult.lines, ['AUDIENCE: domain=health level=learning']);
});

test("age: the kit message carries the AGE line; an adult's message is unchanged", () => {
  const msg = (question) => buildKitMessage({ kind: 'question', question, audience: audience({ question }).lines });
  assert.match(msg('im 8 how do magnets work'), /\nAGE \(from the learner's own words/);
  assert.doesNotMatch(msg('how do magnets work'), /AGE/);
  assert.equal(msg('how do magnets work'), buildKitMessage({ kind: 'question', question: 'how do magnets work', audience: ['AUDIENCE: domain=general level=learning'] }));
});
