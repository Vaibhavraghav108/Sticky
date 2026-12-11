// A lesson's own `recipe … end` block (brain/recipeblock.js). Cases carried over from the
// removed brain/growth.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { parseBlock } = createRequire(import.meta.url)('./recipeblock.js');

const QUEUE = `recipe queue_served who=people n=3 server=desk
| people wait in a line and are served one by one
group id={who} n={n} at=300,540 label="waiting"
icon id={server} kind=desk at=760,500 label="served here"
walk who={who}1 to={server}
end`;

test('parseBlock: a good move', () => {
  const r = parseBlock(QUEUE);
  assert.equal(r.name, 'queue_served');
  assert.equal(r.params, 'who=people n=3 server=desk');
  assert.equal(r.desc, 'people wait in a line and are served one by one');
  assert.equal(r.lines.length, 3);
  assert.ok(r.text.startsWith('recipe queue_served who=people'));
});

test('parseBlock: refuses reserved names, scenes, too short', () => {
  assert.equal(parseBlock('recipe walk a\n| x\nsay who=me text=hi\nwalk who=me to=1,1\nend'), null);
  assert.equal(parseBlock('recipe my_scene a\n| x\ntitle text="1. hi"\nsay who=me text=hi\nend'), null);
  assert.equal(parseBlock('recipe talky a\n| x\nsay who=me text="Next!"\nwalk who={a} to=1,1\nend'), null, 'no speech in a move');
  assert.equal(parseBlock('recipe tiny a\n| x\nsay who=me text=hi\nend'), null);
  assert.equal(parseBlock('recipe bare_words person desk\n| x\nwalk {person} to {desk}\nremove id={person}\nend'), null, 'bare words would not play');
  assert.equal(parseBlock('recipe example_move a\n| x\nsay who=me text=hi\nwalk who=me to=1,1\nend'), null);
});

test('a move with no {param} is rejected (it would replay one lesson)', () => {
  assert.equal(parseBlock('recipe serve_people q=c1\n| x\nspawn id=c4 at=200,540\nwalk who=c1 to=760,540\nend'), null);
  assert.ok(parseBlock(QUEUE));
});
