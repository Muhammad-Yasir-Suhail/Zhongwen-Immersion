// Chinese text processing: word segmenter (dictionary longest-match over CC-CEDICT), pinyin over every
// character (coloured by tone), simplified ⇄ traditional display, Mandarin text-to-speech and speech recognition.
// Exports keep the names the rest of the app uses (furiganaHtml = text with pinyin, toHira = normalise pinyin…).
import { esc, fetchJSON } from './util.js';
import { kv } from './store.js';
import { numToMarks, tonesOf, plain, marksToNum, liveMarks } from './pinyin.js';
export { numToMarks, tonesOf, plain, marksToNum, liveMarks };

const HAN_RE = /[㐀-鿿豈-﫿]/;
export const isHanChar = ch => HAN_RE.test(ch);
export const hasHan = s => HAN_RE.test(String(s));
export const isChinese = s => HAN_RE.test(String(s));
const PUNCT = /^[\s，。！？、；：「」『』（）《》〈〉“”‘’…—·,.!?;:()"'\-–\d%％]+$/;
// names used by the shared code
export const hasKanji = hasHan, isKanjiChar = isHanChar, isJapanese = isChinese;
export const isKana = () => false;
/** Pinyin as typed → tone marks ("ni3 hao3" → "nǐ hǎo"); hanzi pass through. */
export const toKana = s => liveMarks(s);
/** Normalise a reading for comparison: lower-case pinyin with tone marks. */
export const toHira = s => liveMarks(String(s || '')).toLowerCase();
export const toKata = toHira;
export const toRomaji = s => String(s || '');
/** Typing helper: digits after a syllable become tone marks (ni3 → nǐ). */
export const bindIME = input => {
  if (!input || input.__py) return input; input.__py = true;
  input.addEventListener('input', () => { const v = input.value; if (!/[1-5]/.test(v) || hasHan(v)) return; const pos = input.selectionStart; const nv = liveMarks(v); if (nv !== v) { input.value = nv; try { input.setSelectionRange(pos - (v.length - nv.length), pos - (v.length - nv.length)); } catch { } } });
  return input;
};
export const unbindIME = () => { };

// ---------- segmenter ----------
let lex = null, info = null, lexPromise = null, s2t = {}, t2s = {};
export function loadTokenizer() {
  if (lex) return Promise.resolve(lex);
  if (!lexPromise) lexPromise = Promise.all([fetchJSON('data/lexicon.json'), fetchJSON('data/vocab.json'), fetchJSON('data/s2t.json').catch(() => ({}))]).then(([l, v, st]) => {
    lex = l; s2t = st; t2s = {}; for (const [a, b] of Object.entries(st)) if (a !== b && !(b in t2s)) t2s[b] = a; info = new Map(v.map(x => [x[1], { pos: x[5], gloss: x[3], lv: x[4] }])); return lex; });
  return lexPromise;
}
export const tokenizerReady = () => !!lex;
const posCode = p => !p ? '' : /^verb|^modal verb/.test(p) ? 'verb' : /^adjective|descriptive|attribute/.test(p) ? 'adj' : /^noun|name|place|time|direction|pronoun|proper/.test(p) ? 'noun'
  : /modal particle|^particle/.test(p) ? 'particle' : /preposition|conjunction/.test(p) ? 'link' : /adverb/.test(p) ? 'adverb' : /measure|number/.test(p) ? 'measure' : 'other';
/** Words of a sentence: { surface_form, reading (pinyin), basic_form, pos, gloss, level } */
export function tokenize(text) {
  const s = String(text); const out = [];
  if (!lex) return [{ surface_form: s, reading: '', basic_form: s, pos: '' }];
  // traditional text is matched through its simplified form; the original characters are kept as the surface
  const ss = [...s].length === s.length ? [...s].map(c => t2s[c] || c).join('') : s;
  for (let i = 0; i < s.length;) {
    const ch = s[i];
    if (!HAN_RE.test(ch)) { let j = i + 1; while (j < s.length && !HAN_RE.test(s[j])) j++; const t = s.slice(i, j); out.push({ surface_form: t, reading: '', basic_form: t, pos: PUNCT.test(t) ? 'punct' : 'latin' }); i = j; continue; }
    let n = Math.min(8, s.length - i); while (n > 1 && !lex[s.slice(i, i + n)] && !lex[ss.slice(i, i + n)]) n--;
    const w = s.slice(i, i + n), ws = ss.slice(i, i + n); const e = lex[w] || lex[ws]; const inf = info.get(w) || info.get(ws);
    out.push({ surface_form: w, reading: e ? e[0] : '', basic_form: w, pos: posCode(inf?.pos) || (n === 1 ? '' : 'noun'), gloss: inf?.gloss || '', level: inf?.lv || 0, id: e?.[1] || 0 });
    i += n;
  }
  return out;
}
/** Pinyin of a whole sentence (tone marks, spaces between words) */
export function readingOf(text) {
  return tokenize(String(text)).map(t => t.reading || (PUNCT.test(t.surface_form) ? '' : t.surface_form)).filter(Boolean).join(' ').trim();
}
/** Short English meaning of a word (HSK words), for the word-by-word line */
export const glossOf = w => info?.get(w)?.gloss?.split(/[;(]/)[0].trim() || '';

// ---------- simplified / traditional ----------
export const script = () => kv('settings', {}).script === 'trad' ? 'trad' : 'simp';
// One simplified character can stand for several traditional ones (发 → 發/髮, 干 → 乾/幹). data/s2t.json holds the
// most common form of each (tools/build-s2t.mjs); these common words take the other one.
const WORDS = { 头发: '頭髮', 理发: '理髮', 干净: '乾淨', 干杯: '乾杯', 饼干: '餅乾', 干燥: '乾燥', 干部: '幹部', 干什么: '幹什麼', 能干: '能幹', 干活: '幹活',
  一只: '一隻', 两只: '兩隻', 几只: '幾隻', 面条: '麵條', 面包: '麵包', 方便面: '方便麵', 关系: '關係', 联系: '聯繫', 手表: '手錶',
  复习: '複習', 复杂: '複雜', 复印: '複印', 重复: '重複', 舍不得: '捨不得', 奋斗: '奮鬥', 斗争: '鬥爭', 放松: '放鬆', 轻松: '輕鬆',
  制造: '製造', 制作: '製作', 尽管: '儘管', 日历: '日曆', 特征: '特徵', 征求: '徵求', 萝卜: '蘿蔔', 皇后: '皇后', 王后: '王后', 吃面: '吃麵',
  了解: '了解', 台湾: '台灣', 余下: '餘下', 其余: '其餘', 多余: '多餘', 业余: '業餘', 剩余: '剩餘', 出租车: '出租車', 回答: '回答', 表示: '表示', 发表: '發表',
  松树: '松樹', 系统: '系統', 只是: '只是', 只有: '只有', 只好: '只好', 只要: '只要',
  里面: '裡面', 里边: '裡邊', 这里: '這裡', 那里: '那裡', 哪里: '哪裡', 家里: '家裡', 心里: '心裡', 夜里: '夜裡', 公里: '公里', 干嘛: '幹嘛' };
const tradChar = c => s2t[c] || c;
export const toTrad = s => {
  s = String(s); if (script() !== 'trad') return s;
  let out = '';
  for (let i = 0; i < s.length;) {
    let hit = '';
    for (let n = 3; n >= 2 && !hit; n--) { const w = s.slice(i, i + n); if (w.length === n && WORDS[w]) hit = w; }
    if (hit) { out += WORDS[hit]; i += hit.length; } else { out += tradChar(s[i]); i++; }
  }
  return out;
};

// ---------- pinyin over characters ----------
/** Pair each character with its syllable: [[char, syllable|null], ...] */
export function alignFurigana(word, reading) {
  const chars = [...String(word)]; if (!reading || !hasHan(word)) return [[word, null]];
  const syl = String(reading).trim().split(/\s+/);
  const han = chars.filter(isHanChar);
  if (syl.length !== han.length) return [[word, reading]];
  let k = 0; return chars.map(c => [c, isHanChar(c) ? syl[k++] : null]);
}
const toneCls = syl => { const t = tonesOf(syl)[0]; return kv('settings', {}).toneColors === false ? '' : ` class="t${t}"`; };
export function rubyHtml(word, reading) {
  return alignFurigana(word, reading).map(([t, r]) => r ? `<ruby${toneCls(r)}>${esc(toTrad(t))}<rt>${esc(r)}</rt></ruby>` : esc(toTrad(t))).join('');
}
// Anki-style bracket syntax: 汉字[hàn zì] → ruby
export function bracketFurigana(s) { return String(s).replace(/ ?([^ >\[\]]+?)\[([^\]]+)\]/g, (m, base, rd) => rubyHtml(base, numToMarks(rd))); }
export const bracketKanji = s => String(s).replace(/ ?([^ >\[\]]+?)\[[^\]]+\]/g, '$1');
export const bracketKana = s => String(s).replace(/ ?([^ >\[\]]*?)\[([^\]]+)\]/g, (m, base, rd) => numToMarks(rd) + ' ');

// "Hide pinyin for known characters" mode
let knownKanji = new Set();
export function setKnownKanji(s) { knownKanji = s; }
const furiMode = () => kv('settings', {}).furigana || 'always';

/** Chinese text → HTML with pinyin over each character and clickable words */
export function furiganaHtml(text, { clickable = true, mode = furiMode(), knownWords = null } = {}) {
  if (!text) return '';
  const out = [];
  for (const line of String(text).split(/(\n)/)) {
    if (line === '\n') { out.push('<br>'); continue; }
    for (const t of tokenize(line)) {
      const s = t.surface_form; let inner;
      if (hasHan(s) && t.reading && mode !== 'never') {
        const hide = mode === 'known' && [...s].filter(isHanChar).every(ch => knownKanji.has(ch));
        inner = hide ? esc(toTrad(s)) : rubyHtml(s, t.reading);
      } else inner = esc(toTrad(s));
      if (clickable && hasHan(s)) {
        const unk = knownWords && /^(noun|verb|adj|adverb)$/.test(t.pos) && !knownWords.has(s) ? ' unknown' : '';
        out.push(`<span class="tok${unk}" data-w="${esc(s)}" data-s="${esc(s)}" data-r="${esc(t.reading)}">${inner}</span>`);
      } else out.push(inner);
    }
  }
  return out.join('');
}
export function hideKnownRuby(root) {
  if (furiMode() !== 'known') return;
  for (const r of root.querySelectorAll('ruby')) { const base = [...r.childNodes].filter(n => n.nodeName !== 'RT').map(n => n.textContent).join(''); if ([...base].filter(isHanChar).every(ch => knownKanji.has(ch))) r.querySelector('rt')?.remove(); }
}
/** Add pinyin to every .jp / .jph element in root (class names kept from the shared code) */
export async function furiganize(root) {
  const els = [...root.querySelectorAll('.jp:not([data-furi]), .jph:not([data-furi])')];
  if (!els.length) return;
  await loadTokenizer();
  for (const el of els) {
    el.dataset.furi = '1';
    if (el.classList.contains('jp')) { el.innerHTML = furiganaHtml(el.textContent, { clickable: !el.classList.contains('noclick') }); continue; }
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const nodes = [];
    while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('ruby,rt')) nodes.push(walker.currentNode);
    for (const n of nodes) { if (!hasHan(n.data)) continue; const span = document.createElement('span'); span.innerHTML = furiganaHtml(n.data); n.replaceWith(span); }
  }
}

// ---------- text-to-speech (Mandarin) ----------
let voices = [];
function refreshVoices() { voices = speechSynthesis.getVoices().filter(v => /^(zh|cmn)/i.test(v.lang) && !/HK|yue|Cantonese/i.test(v.lang + v.name)); }
if ('speechSynthesis' in window) { refreshVoices(); speechSynthesis.onvoiceschanged = refreshVoices; }
export const jaVoices = () => voices;
export const zhVoices = jaVoices;

// Online Mandarin voice for devices without one installed (otherwise an English voice reads only the numbers)
const online = { audio: null, run: 0, urls: new Map() };
export const usingOnlineVoice = () => !voices.length;
function chunks(text, max = 150) {
  const parts = text.match(/[^。！？!?\n]+[。！？!?\n]*/g) || [text]; const out = [];
  for (let p of parts) {
    p = p.trim(); if (!p) continue;
    while (p.length > max) { const cut = Math.max(p.lastIndexOf('，', max), p.lastIndexOf(' ', max)); const n = cut > 20 ? cut + 1 : max; out.push(p.slice(0, n)); p = p.slice(n); }
    const last = out[out.length - 1];
    if (last && last.length + p.length <= max) out[out.length - 1] = last + p; else out.push(p);
  }
  return out;
}
async function onlineUrl(q) {
  if (online.urls.has(q)) return online.urls.get(q);
  let url;
  if (window.__nnFetch) {
    const r = await window.__nnFetch('https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=zh-CN&q=' + encodeURIComponent(q), { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error('voice ' + r.status);
    url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }));
  } else url = '/tts?q=' + encodeURIComponent(q);
  if (online.urls.size > 300) online.urls.delete(online.urls.keys().next().value);
  online.urls.set(q, url); return url;
}
function stopOnline() { online.run++; if (online.audio) { online.audio.pause(); online.audio = null; } }
async function speakOnline(text, rate, onend) {
  const run = ++online.run; const done = () => { if (run === online.run && onend) onend(); };
  const parts = chunks(text);
  for (let i = 0; i < parts.length; i++) {
    let url; try { url = await onlineUrl(parts[i]); if (i + 1 < parts.length) onlineUrl(parts[i + 1]).catch(() => { }); } catch { break; }
    if (run !== online.run) return;
    const a = online.audio = new Audio(url);
    a.playbackRate = Math.min(2, Math.max(0.5, rate || 1)); a.preservesPitch = true;
    const ok = await new Promise(res => { a.onended = () => res(true); a.onerror = () => res(false); a.play().catch(() => res(false)); });
    if (run !== online.run) return;
    if (!ok) { if (!speakOnline.warned) { speakOnline.warned = true; import('./util.js').then(m => m.toast('No Chinese voice: install one in Settings → Audio, or check the internet connection.')).catch(() => { }); } break; }
  }
  online.audio = null; done();
}
export function speak(text, { rate, onend, onboundary } = {}) {
  const clean = String(text).replace(/<[^>]+>/g, '').replace(/\[[^\]]*\]/g, '');
  const st = kv('settings', {});
  stopOnline();
  if ('speechSynthesis' in window) { speechSynthesis.cancel(); if (!voices.length) refreshVoices(); }
  if (!('speechSynthesis' in window) || !voices.length) { speakOnline(clean, rate ?? st.ttsRate ?? 0.9, onend); return null; }
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = 'zh-CN';
  const v = voices.find(v => v.name === st.voice) || voices.find(v => /zh-CN/i.test(v.lang) && /Natural|Online/i.test(v.name)) || voices.find(v => /zh-CN/i.test(v.lang)) || voices[0];
  if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = rate ?? st.ttsRate ?? 0.9;
  if (onend) u.onend = onend;
  if (onboundary) u.onboundary = onboundary;
  speechSynthesis.speak(u);
  return u;
}
export const stopSpeaking = () => { stopOnline(); if ('speechSynthesis' in window) speechSynthesis.cancel(); };

// ---------- speech recognition ----------
export const canRecognize = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
export function recognize({ onInterim } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return Promise.reject(new Error('Speech recognition is not supported in this browser. Use Chrome or Edge.'));
  return new Promise((res, rej) => {
    const r = new SR(); r.lang = 'zh-CN'; r.interimResults = true; r.maxAlternatives = 3;
    let final = '';
    r.onresult = e => { let interim = ''; for (const x of e.results) { if (x.isFinal) final = x[0].transcript; else interim += x[0].transcript; } onInterim?.(final || interim); };
    r.onerror = e => rej(new Error(e.error === 'not-allowed' ? 'Microphone permission denied' : e.error));
    r.onend = () => res(final);
    r.start();
    recognize.current = r;
  });
}
export const stopRecognize = () => recognize.current?.stop();

/** Compare two Chinese strings by pinyin with tones (homophones count as the same); 0..100 */
export function similarity(a, b) {
  const norm = s => { const t = String(s); const py = hasHan(t) ? readingOf(t) : liveMarks(t); return marksToNum(py.toLowerCase()).replace(/[\s'’，。！？!?.,、]/g, ''); };
  const x = norm(a), y = norm(b);
  if (!y) return 0;
  const d = lev(x, y);
  return Math.max(0, Math.round(100 * (1 - d / Math.max(x.length, y.length))));
}
function lev(a, b) {
  const m = a.length, n = b.length; const d = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= n; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
  return d[n];
}

// ---------- mic recording ----------
export async function recordAudio() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream); const parts = [];
  rec.ondataavailable = e => parts.push(e.data);
  rec.start();
  return { stop: () => new Promise(res => { rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); res(new Blob(parts, { type: rec.mimeType })); }; rec.stop(); }) };
}
