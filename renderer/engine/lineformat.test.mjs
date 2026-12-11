// node --test renderer/engine/lineformat.test.mjs
// The script line parser: key=value pairs, quoted strings, points, bare words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLine } from './lineformat.js';

const step = (l) => parseLine(l).step;

test('quoted values, points, numbers and the + prefix', () => {
  const r = parseLine('+arrow from=laptop to=srv label="connects to" at=300,200 ms=400');
  assert.equal(r.parallel, true);
  assert.deepEqual(r.step, { do: 'arrow', from: 'laptop', to: 'srv', label: 'connects to', at: [300, 200], ms: 400 });
  assert.equal(step('token id=ip text=142.250.1.1').text, '142.250.1.1');
});

test('bare words fill the action\'s positional slots', () => {
  assert.deepEqual(step('walk hunter to=home'), { do: 'walk', to: 'home', who: 'hunter' });
  assert.deepEqual(step('show jet fan'), { do: 'show', id: 'jet', part: 'fan' });
  assert.deepEqual(step('battle north south'), { do: 'battle', _args: ['north', 'south'] });
  assert.equal(step('pose who=me pose=point at=jet 300').ms, 300);
});

// I-90: `pick=Left ventricle` (quotes forgotten) gave pick="Left", and "ventricle" went to the
// PDF reader's quote= slot (that reader is gone), so the note ticked "Left atrium".
test('an unquoted words value keeps the bare words after it', () => {
  const s = step('note id=parts title="What each part does" items="Left atrium: in; Left ventricle: out" pick=Left ventricle');
  assert.equal(s.pick, 'Left ventricle');
  assert.equal(s.quote, undefined);
  assert.deepEqual(step('say who=me text=Hello there mood=happy'), { do: 'say', who: 'me', text: 'Hello there', mood: 'happy' });
  assert.equal(step('icon id=t kind=fire truck at=100,200').kind, 'fire truck');
  // Not for ids, targets or points: those bare words still fill slots.
  assert.deepEqual(step('send item=letter to=house fast'), { do: 'send', item: 'letter', to: 'house', _args: ['fast'] });
  // A quoted value is complete: a bare word after it is a positional, as before.
  assert.deepEqual(step('say text="Hi" me'), { do: 'say', text: 'Hi', who: 'me' });
});

test('junk lines are skipped', () => {
  assert.equal(parseLine(''), null);
  assert.equal(parseLine('# a comment'), null);
  assert.equal(parseLine('```'), null);
  assert.equal(parseLine('3d model'), null);
  assert.equal(step('model3d id=jet cut=on').do, 'model3d');
});

// Haiku copied the reference's `[mood]` notation: `say ... text="..." [happy]` (2026-12-05).
test('a bracketed bare word on a say is its mood', () => {
  assert.equal(step('say who=me text="Paudhe khana banate hain." [happy]').mood, 'happy');
  assert.equal(step('think who=me text="Hmm" [Curious]').mood, 'curious');
  // An explicit mood wins; other actions keep the word as an extra argument.
  assert.equal(step('say who=me text="Hi" mood=aha [happy]').mood, 'aha');
  assert.equal(step('wave who=me [happy]').mood, undefined);
});
