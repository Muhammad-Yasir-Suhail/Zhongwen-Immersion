// Anki-compatible card template renderer with Chinese extensions.
// Supports {{Field}}, {{#F}}..{{/F}}, {{^F}}..{{/F}}, {{FrontSide}}, {{text:F}}, {{furigana:F}}, {{kanji:F}}, {{kana:F}},
// {{cloze:F}}, {{type:F}}, {{tts:F}}, plus: {{jp:F}} (auto pinyin), {{draw:F}} (handwriting quiz), {{strokes:F}}, {{speak:F}}, {{hint:F}}
import { esc, stripHtml } from './util.js';
import { bracketFurigana, bracketKanji, bracketKana } from './lang.js';

export function renderTemplate(tpl, fields, { side = 'q', frontSide = '', cardOrd = 0 } = {}) {
  let s = tpl;
  // sections
  for (let i = 0; i < 5; i++) {
    s = s.replace(/\{\{([#^])([^}]+)\}\}([\s\S]*?)\{\{\/\2\}\}/g, (m, kind, name, body) => {
      const v = stripHtml(fields[name.trim()] ?? '').trim();
      return (kind === '#') === !!v ? body : '';
    });
  }
  return s.replace(/\{\{([^}]+)\}\}/g, (m, inner) => {
    inner = inner.trim();
    if (inner === 'FrontSide') return frontSide;
    const parts = inner.split(':'); const name = parts.pop().trim(); const filters = parts.map(x => x.trim());
    let v = fields[name];
    if (v == null) return '';
    for (const f of filters.reverse()) {
      if (f === 'text') v = stripHtml(v);
      else if (f === 'furigana') v = bracketFurigana(v);
      else if (f === 'kanji') v = bracketKanji(v);
      else if (f === 'kana') v = bracketKana(v);
      else if (f === 'jp') v = `<span class="jp">${esc(stripHtml(v))}</span>`;
      else if (f === 'tts') v = `<button class="audio-btn tts" data-tts="${esc(stripHtml(bracketKanji(v)))}" title="Play (R)">🔊</button>`;
      else if (f === 'type') v = side === 'q' ? `<div><input class="typein" data-type-answer="${esc(stripHtml(bracketKana(v)))}" autocomplete="off" placeholder="type answer…"></div>` : `<div class="typed-result" data-expected="${esc(stripHtml(bracketKana(v)))}"></div>`;
      else if (f === 'draw') v = side === 'q' ? `<div class="draw-slot" data-char="${esc(stripHtml(v))}"></div>` : `<div class="strokes-slot" data-char="${esc(stripHtml(v))}"></div>`;
      else if (f === 'strokes') v = `<div class="strokes-slot" data-char="${esc(stripHtml(v))}"></div>`;
      else if (f === 'speak') v = side === 'q' ? `<div class="speak-slot" data-text="${esc(stripHtml(v))}"></div>` : `<div class="speak-result"></div>`;
      else if (f === 'hint') v = `<details class="hint-line"><summary>Hint</summary>${v}</details>`;
      else if (f.startsWith('cloze')) v = cloze(v, cardOrd + 1, side);
    }
    return v;
  });
}

export function cloze(text, n, side) {
  return String(text).replace(/\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g, (m, num, ans, hint) => {
    if (+num !== n) return ans;
    return side === 'q' ? `<span class="cloze">[${hint ? esc(hint) : '...'}]</span>` : `<span class="cloze">${ans}</span>`;
  });
}
export const clozeNumbers = text => [...new Set([...String(text).matchAll(/\{\{c(\d+)::/g)].map(m => +m[1]))].sort((a, b) => a - b);
