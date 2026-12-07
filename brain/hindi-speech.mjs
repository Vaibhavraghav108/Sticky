// Hindi speech for the stickman's voice (I-45): text in Devanagari is turned into phonemes here
// and spoken by one of Kokoro's Hindi voices. kokoro-js turns text into phonemes with an
// English-only phonemizer, so Hindi came out as stray sounds, and Hinglish read by an English voice
// was hard to follow (owner, 2026-12-06: "the way kokoro speaks hindi is not good"). The phonemes
// use Kokoro's own symbols (its tokenizer has no dental mark and no breathy ʱ: dentals are plain
// t d, breathy voiced stops use ʰ).
// Checked 2026-12-06 by speaking four lesson lines and hearing them back with Whisper small:
// the English voice reading Hinglish came back as "Chalodecotane, Router Data Coquets…"; these
// phonemes on hf_alpha / hm_omega came back as the Hindi sentences, nearly word for word.

const CONS = {
  'क': 'k', 'ख': 'kʰ', 'ग': 'ɡ', 'घ': 'ɡʰ', 'ङ': 'ŋ',
  'च': 'tʃ', 'छ': 'tʃʰ', 'ज': 'dʒ', 'झ': 'dʒʰ', 'ञ': 'ɲ',
  'ट': 'ʈ', 'ठ': 'ʈʰ', 'ड': 'ɖ', 'ढ': 'ɖʰ', 'ण': 'ɳ',
  'त': 't', 'थ': 'tʰ', 'द': 'd', 'ध': 'dʰ', 'न': 'n',
  'प': 'p', 'फ': 'pʰ', 'ब': 'b', 'भ': 'bʰ', 'म': 'm',
  'य': 'j', 'र': 'ɾ', 'ल': 'l', 'व': 'ʋ', 'श': 'ʃ', 'ष': 'ʂ', 'स': 's', 'ह': 'h',
  'ड़': 'ɽ', 'ढ़': 'ɽʰ', 'क़': 'q', 'ख़': 'x', 'ग़': 'ɣ', 'ज़': 'z', 'फ़': 'f', 'य़': 'j',
};
const NUKTA = { 'ड': 'ɽ', 'ढ': 'ɽʰ', 'क': 'q', 'ख': 'x', 'ग': 'ɣ', 'ज': 'z', 'फ': 'f' };
const VOWEL = { 'अ': 'ə', 'आ': 'aː', 'इ': 'ɪ', 'ई': 'iː', 'उ': 'ʊ', 'ऊ': 'uː', 'ए': 'eː', 'ऐ': 'ɛː', 'ओ': 'oː', 'औ': 'ɔː', 'ऋ': 'ɾɪ', 'ऑ': 'ɔ', 'ऍ': 'ɛ' };
const MATRA = { 'ा': 'aː', 'ि': 'ɪ', 'ी': 'iː', 'ु': 'ʊ', 'ू': 'uː', 'े': 'eː', 'ै': 'ɛː', 'ो': 'oː', 'ौ': 'ɔː', 'ृ': 'ɾɪ', 'ॉ': 'ɔ', 'ॅ': 'ɛ' };
// The nasal an anusvara becomes before a consonant: the one made at the same place (नंबर = nəmbəɾ).
const PLACE_NASAL = [[/^(k|ɡ|x|ɣ|q)/, 'ŋ'], [/^(tʃ|dʒ)/, 'ɲ'], [/^(ʈ|ɖ|ɽ)/, 'ɳ'], [/^(p|b|f)/, 'm'], [/^(t|d|s|z|n|l|ɾ)/, 'n']];
const DIGIT_WORD = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ'];

export const DEVANAGARI = /[ऀ-ॿ]/;

// Stress: Kokoro's Hindi voices learned from phonemes with a stress mark (ˈ, before the vowel,
// as espeak-ng writes it); without any, every syllable got the same weight and the speech sounded
// laboured (owner, 2026-12-06). Hindi stress is weight-based: the heaviest syllable (long vowel or
// closed by a consonant) before the final syllable, the last one on a tie, the first if all are
// light; the final syllable only when it is heavier than all before it (चलो, समझ); small function
// words get none. Returns the index of the stressed segment, or -1.
const UNSTRESSED = new Set(['है', 'हैं', 'को', 'से', 'का', 'की', 'के', 'में', 'ने', 'तो', 'भी', 'ही', 'और', 'या', 'कि', 'पर', 'था', 'थे', 'थी', 'हो', 'न', 'ना']);
function stressAt(seg, word) {
  if (UNSTRESSED.has(word)) return -1;
  const nuclei = [];
  for (let i = 0; i < seg.length; i++) {
    const s = seg[i];
    if (s.v === '') continue;
    const closed = !!s.nasal || (seg[i + 1] && seg[i + 1].v === '');
    nuclei.push({ i, w: (s.v.includes('ː') ? 2 : 1) + (closed ? 1 : 0) });
  }
  if (!nuclei.length) return -1;
  if (nuclei.length === 1) return nuclei[0].i;
  const pool = nuclei.slice(0, -1); // the final syllable only when it is heavier (चलो, समझ)
  const top = Math.max(...pool.map((n) => n.w));
  if (nuclei.at(-1).w > top) return nuclei.at(-1).i;
  const best = pool.filter((n) => n.w === top);
  return (top === 1 ? best[0] : best.at(-1)).i;
}

// One Devanagari word → phonemes.
export function hindiWord(w) {
  const ch = [...w.normalize('NFC')];
  const seg = []; // { c: consonant, v: vowel ('' = none), inherent: v is the written-in schwa, nasal, h }
  for (let i = 0; i < ch.length; i++) {
    const x = ch[i];
    if (CONS[x]) {
      let c = CONS[x];
      if (ch[i + 1] === '़') { c = NUKTA[x] || c; i++; }
      seg.push({ c, v: 'ə', inherent: true });
    } else if (VOWEL[x]) seg.push({ c: '', v: VOWEL[x] });
    else if (MATRA[x] && seg.length) Object.assign(seg.at(-1), { v: MATRA[x], inherent: false });
    else if (x === '्' && seg.length) Object.assign(seg.at(-1), { v: '', inherent: false });
    else if ((x === 'ं' || x === 'ँ') && seg.length) seg.at(-1).nasal = x;
    else if (x === 'ः' && seg.length) seg.at(-1).h = true;
  }
  // Schwa deletion: the written-in अ is not said at the end of a word, nor in the middle between
  // a vowel+consonant and a consonant+vowel (कमरा = kəmɾaː), scanning from the right.
  const voiced = (s) => s && s.v !== '';
  if (seg.length > 1 && seg.at(-1).inherent && !seg.at(-1).nasal) seg.at(-1).v = '';
  for (let i = seg.length - 2; i >= 1; i--) {
    const s = seg[i];
    if (!s.inherent || s.nasal || !s.c) continue;
    if (voiced(seg[i - 1]) && seg[i + 1]?.c && voiced(seg[i + 1])) { s.v = ''; i--; }
  }
  const stressed = stressAt(seg, w);
  let out = '';
  for (let i = 0; i < seg.length; i++) {
    const s = seg[i];
    out += s.c + (i === stressed ? 'ˈ' : '') + s.v;
    if (s.nasal) {
      const next = seg[i + 1]?.c || '';
      const place = s.nasal === 'ं' && next ? PLACE_NASAL.find(([re]) => re.test(next)) : null;
      out += place ? place[1] : s.v ? '̃' : 'n';
    }
    if (s.h) out += 'h';
  }
  return out;
}

// A spoken line with Devanagari in it → phonemes for Kokoro. Digits are read out one by one in
// Hindi (the prompt asks for numbers in words; this is the fallback). Latin words that slip in
// are kept as letters, which the voice reads roughly as written.
export function hindiPhonemes(text) {
  return String(text || '')
    .replace(/\d/g, (d) => ` ${DIGIT_WORD[d]} `)
    .replace(/[०-९]/g, (d) => ` ${DIGIT_WORD[d.charCodeAt(0) - 0x966]} `)
    .replace(/[।॥]/g, '.') // the danda is in the Devanagari block: turn it into a stop before the words are read
    .replace(/[ऀ-ॿ]+/g, hindiWord)
    .replace(/[^\p{L}\p{M}ʰːˈˌ .,!?;:…—'"()-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// The Hindi voice for a chosen English one: same gender (the second letter, f or m), and the two
// voices of each gender spread over the English ones so the stickman and a friend differ.
export function hindiVoiceFor(voice) {
  const v = String(voice || 'af_heart');
  const male = v[1] === 'm';
  const alt = [...v].reduce((n, c) => n + c.charCodeAt(0), 0) % 2 === 1;
  if (v === 'af_heart') return 'hf_alpha';
  if (v === 'am_michael') return 'hm_omega';
  return male ? (alt ? 'hm_psi' : 'hm_omega') : (alt ? 'hf_beta' : 'hf_alpha');
}
