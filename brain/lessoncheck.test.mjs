// node --test brain/lessoncheck.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { checkLesson } = createRequire(import.meta.url)('./lessoncheck.js');

test('a scene that only talks is still', () => {
  const c = checkLesson(['title text="1. Talk"', 'icon id=a kind=cat at=100,100', 'say who=me text="One"', 'say who=me text="Two"']);
  assert.equal(c.talk, 2);
  assert.equal(c.change, 0);
  assert.match(c.flags[0], /^still/);
  assert.ok(c.score < 100);
});

test('a scene where each sentence comes with a change is clean', () => {
  const c = checkLesson(['meta domain=tech', 'board', 'title text="1. Move"', 'icon id=a kind=cat at=100,100', 'say who=me text="It goes"', '+send item=x from=a to=b', 'say who=me text="It scans"', '+scan id=o grid=g with=k']);
  assert.deepEqual(c.flags, []);
  assert.equal(c.score, 100);
  assert.equal(c.scenes, 1);
});

test('objects made again in a later scene are flagged as rebuilt', () => {
  const c = checkLesson(['title text="1"', 'icon id=photo kind=camera', 'send item=x from=photo to=y', 'title text="2"', 'icon id=photo2 kind=camera', 'send item=x from=photo2 to=y']);
  assert.equal(c.rebuilt, 1);
  assert.ok(c.flags.some((f) => f.startsWith('rebuilt: photo2')));
});

test('set alone is a weak change; picture reveals are not changes', () => {
  const c = checkLesson(['title text="1"', 'say who=me text="a"', '+set id=b text=1', 'say who=me text="b"', '+show id=p part=x', 'say who=me text="c"', '+show id=p part=y']);
  assert.ok(c.flags.some((f) => f.startsWith('still')));
  assert.ok(c.flags.some((f) => f.startsWith('picture-heavy')));
});

test('code card source lines and the untitled set-up are ignored', () => {
  const c = checkLesson(['picture id=p about="x" parts="a"', 'title text="1"', 'code id=c lang=py', '| say = 1', 'end', 'say who=me text="x"', '+walk who=me to=1,1']);
  assert.equal(c.talk, 1);
  assert.deepEqual(c.flags, []);
});

test('moods and me taking part are counted (not scored)', () => {
  const c = checkLesson(['title text="1"', 'say who=me text="Hmm?" mood=curious', '+token id=t text=x holder=me', 'walk who=me to=500,300', 'say who=me text="Aha!" mood=aha', 'mood who=me mood=aha', 'say who=dns text="Mine" mood=happy']);
  assert.equal(c.moods, 2);
  assert.equal(c.meActs, 2);
});

test('spoken lines (voice on) are counted as a share of me\'s says', () => {
  const c = checkLesson(['title text="1"', 'say who=me text="A" speak="Look here... a thing."', '+walk who=me to=1,1', 'say who=me text="B"', 'say who=dns text="C" speak="Mine"']);
  assert.equal(c.spoken, 0.5);
});
