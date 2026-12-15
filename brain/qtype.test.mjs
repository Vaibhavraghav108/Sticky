// node --test brain/qtype.test.mjs: the question's type, read locally from its words (brain/qtype.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { questionType } = createRequire(import.meta.url)('./qtype.js');

const t = (question, extra = {}) => questionType({ question, ...extra });
const each = (type, qs, extra) => { for (const q of qs) assert.equal(t(q, extra), type, q); };

test('define: what is, meaning, define, a bare term', () => {
  each('define', ['what is a turtle?', "what's photosynthesis", 'What are mitochondria', 'what is the meaning of this', 'meaning of serendipity',
    'define entropy', 'what does HTTP stand for', 'what does ephemeral mean?', 'who was Ada Lovelace', 'photosynthesis', 'black holes?',
    'what is this word', 'what is a drawing account', 'what is CSS animation', 'what is a process in an operating system']);
  each('define', ['what does this word mean'], { hasSelection: true });
});

test('how: mechanisms, causes, what happens', () => {
  each('how', ['how does DNS work?', 'why does ice float', 'Why is the sky blue', 'what happens when I type google.com', 'explain how backprop works',
    'how do vaccines train the immune system', 'what causes tides', 'the process of mitosis', 'how are rainbows formed', 'how the heart pumps blood works',
    'animate how the heart pumps']);
});

test('how-many style questions are facts, not mechanisms', () => {
  each('other', ['how many planets are there', 'how long is the Nile', 'how much does a cow weigh']);
});

test('compare: vs, difference, compare', () => {
  each('compare', ['difference between TCP and UDP', 'TCP vs UDP', 'tcp vs. udp', 'React versus Vue', 'compare mitosis and meiosis',
    'how is a virus different from bacteria', 'how does RAM differ from ROM', 'which is better, SQL or NoSQL', 'what are the differences between DNA and RNA']);
});

test('solve: equations, sums, solve verbs', () => {
  each('solve', ['solve 2x+3=7', '2x + 3 = 7', 'what is 12 * 7', 'calculate the compound interest on 1000 at 10% for 3 years',
    'simplify (x+1)(x-1)', 'find the area of a circle of radius 3', 'work out 15% of 80', 'what is 3 - 1']);
  each('solve', ['solve this'], { hasScreen: true });
});

test('guidance tasks ("how do I…") are other: guidance handles them (renderer/guide.js wantsGuide)', () => {
  each('other', ['how do I export in figma', 'how to change my wallpaper', 'how can I search instagram', 'where is the save button', 'guide me', 'take me to settings']);
});

test('page: an attachment with no more specific question', () => {
  for (const extra of [{ hasScreen: true }, { hasSelection: true }, { hasFile: true }]) {
    each('page', ['explain this page', '', 'summarise this', 'what is this about', 'what is this?', 'explain it like a kid', 'make short notes', 'explain the whole page'], extra);
  }
});

test('an attachment keeps a specific type', () => {
  assert.equal(t('how does this work', { hasScreen: true }), 'how');
  assert.equal(t('what is the meaning of this', { hasScreen: true }), 'define');
  assert.equal(t('X vs Y on this slide', { hasFile: true }), 'compare');
});

test('no attachment and nothing specific is other', () => {
  each('other', ['', 'why?', 'how?', 'explain backprop', 'what is this', 'tell me a joke please', 'explain this page', 'help']);
  assert.equal(questionType(), 'other');
});

// Owner 2026-12-11: "how are you" started a drawn lesson.
test('small talk is other, never a mechanism to draw', () => {
  each('other', ['How are you?', 'Hey, how are you doing today?', 'So like how are you doing today? Like what are you doing?', 'hey bro', "what's up", 'hi sticky, how is it going', 'thank you', 'who are you', "what's your name", 'who made you?', 'are you claude?', 'are you an AI']);
  each('how', ['how are rainbows formed', 'hey, how does DNS work?']);
});
