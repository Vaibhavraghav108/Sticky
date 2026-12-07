// Spoken language for hold-to-talk: English or Hindi, chosen by Whisper itself for each question.
// transformers.js 3.8 has no language detection (without a language it assumes English, so Hindi
// speech came out as English, I-123). Whisper's own way is its first decoder step: after
// <|startoftranscript|> it predicts a language token. This processor lets that step choose only
// between the allowed languages, then forces <|transcribe|> and <|notimestamps|>, so detecting
// costs nothing extra: one encoder pass, the same decoding. Only English and Hindi are allowed,
// so a Hinglish question is never read as, say, Urdu or Marathi.
//
// Used with the pipeline as { decoder_input_ids: [sot], logits_processor: [picker] }.
// `Base` is transformers.js's LogitsProcessor (passed in so tests can use a stand-in).
export const TALK_LANGUAGES = ['en', 'hi'];

export function makeLanguagePicker(Base, config, langs = TALK_LANGUAGES) {
  const ids = langs.map((l) => config.lang_to_id?.[`<|${l}|>`]);
  if (ids.some((id) => !Number.isInteger(id))) throw new Error(`no language token for ${langs.join('/')}`);
  const task = config.task_to_id?.transcribe;
  const noTimestamps = config.no_timestamps_token_id;
  const only = (data, id) => { const keep = data[id]; data.fill(-Infinity); data[id] = Number.isFinite(keep) ? keep : 0; };

  class LanguagePicker extends Base {
    constructor() { super(); this.picked = null; }
    _call(inputIds, logits) {
      for (let i = 0; i < inputIds.length; i++) {
        const data = logits[i].data;
        const step = inputIds[i].length; // tokens so far: 1 = only <|startoftranscript|>
        if (step === 1) {
          let best = 0;
          for (let k = 1; k < ids.length; k++) if (data[ids[k]] > data[ids[best]]) best = k;
          this.picked = langs[best];
          only(data, ids[best]);
        } else if (step === 2 && Number.isInteger(task)) only(data, task);
        else if (step === 3 && Number.isInteger(noTimestamps)) only(data, noTimestamps);
      }
      return logits;
    }
  }
  return new LanguagePicker();
}
