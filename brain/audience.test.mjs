// The AUDIENCE line and the model's meta line. Run: node --test brain/audience.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { DOMAINS, askedLevel, audience, parseMeta } = createRequire(import.meta.url)('./audience.js');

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
