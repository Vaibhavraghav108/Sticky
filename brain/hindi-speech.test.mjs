// node --test brain/hindi-speech.test.mjs   (no model: text to phonemes only)
// Hindi speech for the voice (I-45): Devanagari → Kokoro phonemes, and the Hindi voice to use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hindiWord as stressedWord, hindiPhonemes, hindiVoiceFor, DEVANAGARI } from './hindi-speech.mjs';
const hindiWord = (w) => stressedWord(w).replace(/ˈ/g, ''); // sounds only; stress has its own test

test('letters, vowel signs and the half letter', () => {
  assert.equal(hindiWord('भेजता'), 'bʰeːdʒtaː');
  assert.equal(hindiWord('कैसे'), 'kɛːseː');
  assert.equal(hindiWord('राउटर'), 'ɾaːʊʈəɾ');
  assert.equal(hindiWord('स्वैप'), 'sʋɛːp');
  assert.equal(hindiWord('पढ़ाई'), 'pəɽʰaːiː'); // nukta
  assert.equal(hindiWord('ज़रूरी'), 'zəɾuːɾiː');
});

test('the written-in a is dropped at the end and between syllables, not where it is said', () => {
  assert.equal(hindiWord('कमरा'), 'kəmɾaː');
  assert.equal(hindiWord('समझ'), 'səmədʒʰ');
  assert.equal(hindiWord('नमस्ते'), 'nəməsteː');
  assert.equal(hindiWord('चल'), 'tʃəl');
});

test('anusvara: the matching nasal before a consonant, a nasal vowel at the end', () => {
  assert.equal(hindiWord('नंबर'), 'nəmbəɾ');
  assert.equal(hindiWord('हिंदी'), 'hɪndiː');
  assert.equal(hindiWord('संख्या'), 'səŋkʰjaː');
  assert.equal(hindiWord('हैं'), 'hɛː̃');
  assert.equal(hindiWord('जहाँ'), 'dʒəhaː̃');
});

test('a sentence: danda becomes a stop, digits are read in Hindi, only Kokoro symbols remain', () => {
  const p = hindiPhonemes('पहले 2 और ३ को देखो। 🎉');
  assert.equal(p.replace(/ˈ/g, ''), 'pəhleː doː ɔːɾ tiːn koː deːkʰoː.');
  assert.ok(!DEVANAGARI.test(p));
});

test('stress: the heavy syllable before the last, the last only when heavier, none on small words', () => {
  assert.equal(stressedWord('कैसे'), 'kˈɛːseː');     // KAI-se
  assert.equal(stressedWord('होता'), 'hˈoːtaː');     // HO-ta
  assert.equal(stressedWord('चलो'), 'tʃəlˈoː');      // cha-LO
  assert.equal(stressedWord('समझ'), 'səmˈədʒʰ');     // sa-MAJH
  assert.equal(stressedWord('पहचाने'), 'pəhtʃˈaːneː'); // peh-CHAA-ne
  assert.equal(stressedWord('नंबर'), 'nˈəmbəɾ');
  for (const w of ['है', 'को', 'से', 'में', 'और']) assert.ok(!stressedWord(w).includes('ˈ'), w);
});

test('the Hindi voice keeps the chosen voice\'s gender', () => {
  assert.equal(hindiVoiceFor('af_heart'), 'hf_alpha');
  assert.equal(hindiVoiceFor('am_michael'), 'hm_omega');
  for (const v of ['af_bella', 'bf_emma', 'af_nicole', 'bf_isabella']) assert.match(hindiVoiceFor(v), /^hf_/, v);
  for (const v of ['am_puck', 'bm_george', 'am_fenrir']) assert.match(hindiVoiceFor(v), /^hm_/, v);
  assert.equal(hindiVoiceFor(''), 'hf_alpha');
});
