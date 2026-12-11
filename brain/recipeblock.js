// A `recipe NAME params` … `end` block Claude writes inside a lesson (a move it defines and then
// calls in one line). brain/index.js checks it here and sends it to the renderer (runner.addRecipes);
// it lives for that lesson only and is never kept. (Moved from the removed brain/growth.js, which
// also kept such moves for later lessons.)

// Engine actions and built-in recipe names a lesson's recipe may not shadow.
const RESERVED = new Set(('spawn despawn walk run jump pose point face say think write text token box icon arrow ' +
  'highlight cross circle pickup drop throw set move shoot fall rise fly hold measure shock shake draw remove clear ' +
  'wait together title send zoom table lookup closeup wide mood row group attack act links bars grid vector ' +
  'example_move battle trade journey growth cycle meta learn recipe end mark pluck scroll page note underline march charge fight build eat').split(' '));

const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

// Parse one `recipe NAME params` … `end` block written by Claude. null = not usable.
function parseBlock(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines[lines.length - 1] === 'end') lines.pop();
  const head = lines[0] || '';
  const m = head.match(/^recipe\s+([a-z_]{3,30})(\s.*)?$/i);
  if (!m) return null;
  const name = m[1].toLowerCase();
  if (RESERVED.has(name)) return null;
  const descLine = lines.find((l) => l.startsWith('|'));
  const body = lines.slice(1).filter((l) => !l.startsWith('|') && !/^recipe\s/i.test(l));
  if (body.length < 2 || body.length > 12) return null;
  if (body.some((l) => /^\+?\s*(title|clear|zoom|meta|learn|say|think)\b/.test(l))) return null; // moves, not scenes or speech
  // Every line must be key=value after its action (`walk {person} to {desk}` would not play).
  const TOK = /("(?:[^"\\]|\\.)*"|\S)+/g;
  if (body.some((l) => (l.replace(/^\+?\s*(\[[^\]]*\]\s*)?/, '').match(TOK) || []).slice(1).some((t) => !t.includes('=')))) return null;
  // A move must be general: at least one {param} in its lines (else it's one lesson replayed).
  if (!body.some((l) => /\{[a-z_]+[^}]*\}/i.test(l))) return null;
  const params = (m[2] || '').trim();
  const desc = clip(descLine ? descLine.slice(1) : '', 90);
  return { name, params, desc, lines: body, text: [`recipe ${name}${params ? ` ${params}` : ''}`, `| ${desc}`, ...body].join('\n') };
}

module.exports = { parseBlock };
