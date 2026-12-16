// Picks one example sentence (Japanese + English) for every JLPT vocabulary word.
// Sources: JMdict sense-linked examples first, then the full Tatoeba jpn-eng corpus (CC BY 2.0 FR).
// Output: data/vocab-examples.json  { seq: [japanese, english] }
// Also writes tools/urdu/todo-n{L}.tsv listing sentences that still need an Urdu translation.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const require = createRequire(import.meta.url);
const kuromoji = require('kuromoji');
const tsv = f => readFileSync(path.join(here, 'raw', 'tatoeba', f), 'utf8').split('\n').filter(Boolean).map(l => l.split('\t'));

const vocab = JSON.parse(readFileSync(path.join(root, 'data', 'vocab.json'), 'utf8'));
const examples = JSON.parse(readFileSync(path.join(root, 'data', 'examples.json'), 'utf8'));

// Tatoeba pairs
const jpn = new Map(tsv('jpn_sentences.tsv').map(([id, , t]) => [id, t]));
const eng = new Map(tsv('eng_sentences.tsv').map(([id, , t]) => [id, t]));
const pairs = []; const seenJp = new Set();
for (const [j, e] of tsv('jpn-eng_links.tsv')) {
  const jp = jpn.get(j), en = eng.get(e);
  if (!jp || !en || seenJp.has(jp) || jp.length > 60) continue;
  seenJp.add(jp); pairs.push([jp, en]);
}
console.log('tatoeba pairs', pairs.length);

const tokenizer = await new Promise((res, rej) => kuromoji.builder({ dicPath: path.join(here, 'node_modules', 'kuromoji', 'dict') }).build((e, t) => e ? rej(e) : res(t)));
const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const byBase = new Map(); const byKanji = new Map();
pairs.forEach(([jp], i) => {
  for (const t of tokenizer.tokenize(jp)) {
    const keys = new Set([t.basic_form, t.surface_form, t.reading ? hira(t.reading) : null].filter(k => k && k !== '*'));
    for (const k of keys) { let a = byBase.get(k); if (!a) byBase.set(k, a = []); if (a.at(-1) !== i) a.push(i); }
  }
  for (const ch of new Set(jp)) if (/[一-鿿]/.test(ch)) { let a = byKanji.get(ch); if (!a) byKanji.set(ch, a = []); a.push(i); }
});
console.log('indexed');

const BLOCK = /エッチ|セックス|ちんちん|ちんこ|おっぱい|売春|レイプ|強姦|ファック|クソ|くそ|麻薬|自殺|死ね|ブス|童貞|処女|ポルノ|裸|ヤる|やらせて|ムラムラ|勃起|射精|殺|精液|おしっこ|うんこ/;
const BLOCK_EN = /\b(sex|sexy|fuck|shit|rape|porn|naked|nude|kill|suicide|drugs?|bitch|virgin)\b/i;
const maxLen = L => L >= 4 ? 22 : L === 3 ? 30 : 40;
const exByEntry = new Map(); for (const e of examples) { const a = exByEntry.get(e[2]) || []; a.push(e); exByEntry.set(e[2], a); }
const used = new Map();
const out = {};
const kanjiCount = s => [...s].filter(c => /[一-鿿]/.test(c)).length;
const score = (jp, L) => { const len = jp.length; let s = Math.abs(len - (L >= 4 ? 12 : L === 3 ? 18 : 24)) + kanjiCount(jp) * 0.6 + (used.get(jp) || 0) * 8; if (len < 6) s += 20; if (len > maxLen(L)) s += 40; return s; };
const done = new Set();
for (const [seq, kanji, kana, , L] of vocab) {
  if (done.has(seq)) continue; done.add(seq);
  const word = kanji || kana;
  const cands = [];
  for (const e of exByEntry.get(seq) || []) cands.push({ jp: e[0], en: e[1], bonus: -4 });
  let idx = byBase.get(word) || [];
  if (kanji) {
    const first = [...kanji].find(c => /[一-鿿]/.test(c));
    const stem = kanji.replace(/[ぁ-ん]+$/, '');
    const extra = (byKanji.get(first) || []).filter(i => pairs[i][0].includes(kanji) || (stem.length >= 1 && stem !== kanji && pairs[i][0].includes(stem) && (byBase.get(kanji) || []).includes(i)));
    idx = [...new Set([...idx, ...extra])];
  } else if (kana.length <= 2) idx = idx.filter(i => tokenizer.tokenize(pairs[i][0]).some(t => t.basic_form === kana || t.surface_form === kana));
  for (const i of idx.slice(0, 4000)) cands.push({ jp: pairs[i][0], en: pairs[i][1], bonus: 0 });
  // keep learner-appropriate sentences (unless the word itself is the topic)
  for (let k = cands.length - 1; k >= 0; k--) { const m = cands[k].jp.match(BLOCK) || cands[k].en.match(BLOCK_EN); if (m && !word.includes(m[0])) cands.splice(k, 1); }
  if (!cands.length) continue;
  const stem = kanji ? kanji.replace(/[ぁ-ん]+$/, '') || kanji : kana;
  for (const c of cands) if (!c.jp.includes(stem) && !(kanji && c.jp.includes(kana))) c.bonus += 25;
  cands.sort((a, b) => score(a.jp, L) + a.bonus - (score(b.jp, L) + b.bonus));
  const best = cands[0];
  if (best.bonus >= 20) continue; // no sentence actually containing the word: better none than a wrong one
  used.set(best.jp, (used.get(best.jp) || 0) + 1);
  out[seq] = [best.jp, best.en];
}
// Hand-written sentences (tools/urdu/authored.tsv: seq, japanese, english, urdu) fill gaps and override picks
const authoredFile = path.join(here, 'urdu', 'authored.tsv');
const urdu = {};
const lines = f => readFileSync(f, 'utf8').split(/\r?\n/).filter(l => l.includes('\t')).map(l => l.split('\t'));
if (existsSync(authoredFile)) for (const [seq, jp, en, ur] of lines(authoredFile)) {
  if (!jp || !en) continue;
  out[seq] = [jp, en]; if (ur) urdu[jp] = ur.trim();
}
writeFileSync(path.join(root, 'data', 'vocab-examples.json'), JSON.stringify(out));
// Compile Urdu translations: tools/urdu/n*.tsv (japanese, urdu) + authored
for (const L of [5, 4, 3, 2, 1]) { const f = path.join(here, 'urdu', `n${L}.tsv`); if (existsSync(f)) for (const [jp, ur] of lines(f)) if (jp && ur) urdu[jp] = ur.trim(); }
writeFileSync(path.join(root, 'data', 'urdu.json'), JSON.stringify(urdu));
console.log('urdu translations', Object.keys(urdu).length);
console.log('vocab with sentence', Object.keys(out).length);

// To-do lists by level: sentences still needing Urdu, and words still lacking a sentence
const urDir = path.join(here, 'urdu'); mkdirSync(urDir, { recursive: true });
for (const L of [5, 4, 3, 2, 1]) {
  const rows = []; const seen = new Set(); const miss = []; const ms = new Set();
  for (const v of vocab) {
    if (v[4] !== L) continue;
    const s = out[v[0]];
    if (s && !urdu[s[0]] && !seen.has(s[0])) { seen.add(s[0]); rows.push(`${s[0]}\t${s[1]}`); }
    if (!s && !ms.has(v[0])) { ms.add(v[0]); miss.push(`${v[0]}\t${v[1]}\t${v[2]}\t${v[3]}`); }
  }
  writeFileSync(path.join(urDir, `todo-n${L}.tsv`), rows.join('\n'));
  writeFileSync(path.join(urDir, `missing-n${L}.tsv`), miss.join('\n'));
  console.log(`N${L}: ${rows.length} sentences need Urdu, ${miss.length} words need a sentence`);
}
