// Converts tools/raw/* into compact JSON under data/. Run after fetch-data.mjs.
// Sources: CC-CEDICT (CC BY-SA 4.0, via the cc-cedict npm package), HSK 2.0/3.0 lists (complete-hsk-vocabulary, MIT),
// Make Me a Hanzi dictionary + Hanzi Writer stroke data (Arphic Public License), Tatoeba (CC BY 2.0 FR).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { numToMarks } from '../js/pinyin.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = p => path.join(root, 'tools', 'raw', p);
const out = path.join(root, 'data');
mkdirSync(path.join(out, 'strokes'), { recursive: true });
const write = (f, o) => { const s = JSON.stringify(o); writeFileSync(path.join(out, f), s); console.log(f, (s.length / 1e6).toFixed(2) + 'MB'); };
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;

// ---------- HSK (3.0 levels 1–6 and 7–9 = level 7; 2.0 level kept as "old") ----------
const POS = { n: 'noun', nr: 'name', ns: 'place', nt: 'organisation', nz: 'proper noun', t: 'time word', s: 'place word', f: 'direction',
  v: 'verb', vd: 'verb', vn: 'verb/noun', a: 'adjective', ad: 'adjective', an: 'adjective/noun', b: 'attribute', z: 'descriptive', r: 'pronoun',
  m: 'number', q: 'measure word', d: 'adverb', p: 'preposition', c: 'conjunction', u: 'particle', e: 'interjection', y: 'modal particle', o: 'onomatopoeia',
  h: 'prefix', k: 'suffix', i: 'idiom', l: 'set phrase', j: 'abbreviation', x: '', w: '' };
const hsk = JSON.parse(readFileSync(raw('hsk.json'), 'utf8'));
// Everyday reading of characters that have several (HSK lists every reading; the first is not always the common one)
const PREF = { 吗: 'ma', 着: 'zhe', 过: 'guò', 吧: 'ba', 得: 'de', 行: 'xíng', 了: 'le', 地: 'de', 的: 'de', 还: 'hái', 都: 'dōu', 长: 'cháng', 好: 'hǎo', 只: 'zhǐ', 为: 'wèi', 要: 'yào', 和: 'hé', 便: 'biàn',
  觉: 'jué', 重: 'zhòng', 种: 'zhǒng', 乐: 'lè', 少: 'shǎo', 发: 'fā', 干: 'gàn', 当: 'dāng', 看: 'kàn', 教: 'jiāo', 差: 'chà', 数: 'shù', 相: 'xiāng', 调: 'diào', 假: 'jià', 空: 'kōng', 中: 'zhōng',
  应: 'yīng', 难: 'nán', 量: 'liàng', 朝: 'cháo', 处: 'chù', 传: 'chuán', 背: 'bèi', 将: 'jiāng', 省: 'shěng', 正: 'zhèng', 藏: 'cáng', 弹: 'tán', 角: 'jiǎo', 呢: 'ne', 啊: 'a', 么: 'me', 们: 'men',
  个: 'gè', 上: 'shàng', 下: 'xià', 子: 'zǐ', 头: 'tóu', 大: 'dà', 一: 'yī', 不: 'bù', 没: 'méi', 会: 'huì', 说: 'shuō', 对: 'duì', 那: 'nà', 哪: 'nǎ', 几: 'jǐ', 着急: 'zháo jí', 睡着: 'shuì zháo',
  得到: 'dé dào', 觉得: 'jué de', 银行: 'yín háng', 长大: 'zhǎng dà', 校长: 'xiào zhǎng', 音乐: 'yīn yuè', 快乐: 'kuài lè', 还是: 'hái shi', 只有: 'zhǐ yǒu', 一会儿: 'yí huìr', 为了: 'wèi le', 因为: 'yīn wèi' };
const hskOf = new Map(); // simplified → { lv, old, pos, freq, py, pys, mean, trad, cl }
for (const w of hsk) {
  const nl = w.l.filter(x => x[0] === 'n').map(x => +x.slice(1)); const ol = w.l.filter(x => x[0] === 'o').map(x => +x.slice(1));
  const f = w.f[0];
  hskOf.set(w.s, { lv: nl.length ? Math.min(...nl) : 0, old: ol.length ? Math.min(...ol) : 0, pos: (w.p || []).map(p => POS[p] ?? p).filter(Boolean).join(', '),
    freq: w.q || 99999, py: PREF[w.s] || f.i.y, pys: w.f.map(x => x.i.y), mean: (w.f.find(x => x.i.y === PREF[w.s]) || f).m, trad: f.t, cl: f.c || [] });
}

// ---------- CC-CEDICT ----------
const ced = JSON.parse(readFileSync(raw('cedict/package/data/dictionary.json'), 'utf8'));
const entries = []; const bySimp = new Map();
for (const [trad, simp, pyNum, gl] of ced.all) {
  const all = (Array.isArray(gl) ? gl : [gl]).filter(Boolean);
  const glosses = all.length > 1 ? all.filter(g => !/^(old |archaic )?variant of /.test(g)) : all;
  if (!glosses.length) continue;
  const py = numToMarks(pyNum.replace(/u:/g, 'ü'));
  const h = hskOf.get(simp); const proper = /^[A-Z]/.test(pyNum);
  const k = x => String(x).replace(/\s/g, '').toLowerCase();
  const pref = h && k(h.py) === k(py); const anyForm = h && (h.pys || []).some(x => k(x) === k(py));
  const lv = h && !proper && (pref || anyForm || !h.py) ? h.lv : 0;
  // glosses → senses of up to 3; measure words (CL:…) go to the sense info
  let info = ''; const gs = [];
  for (let g of glosses) { g = g.replace(/\[([a-zA-Z:]+[1-5](?: [a-zA-Z:]+[1-5])*)\]/g, (m, p) => `[${numToMarks(p.replace(/u:/g, 'ü'))}]`); if (/^CL:/.test(g)) info = 'Measure word: ' + g.slice(3).replace(/\[([^\]]+)\]/g, (m, p) => ` (${numToMarks(p)})`); else gs.push(g); }
  const senses = [];
  for (let i = 0; i < gs.length && senses.length < 8; i += 3) senses.push([i === 0 ? (h?.pos || (proper ? 'name' : '')) : '', gs.slice(i, i + 3).join('; '), proper ? 'proper noun' : '', i === 0 ? info : '']);
  if (!senses.length) continue;
  const e = [0, trad !== simp ? `${simp}|${trad}` : simp, py, senses, h ? 1 : 0, lv, (h?.freq || 99999) + (h && !pref ? 0.5 : 0)];
  entries.push(e);
  const list = bySimp.get(simp) || []; list.push(e); bySimp.set(simp, list);
}
// HSK words missing from CC-CEDICT: add them from the HSK list
for (const [s, h] of hskOf) if (!bySimp.has(s)) {
  const e = [0, h.trad && h.trad !== s ? `${s}|${h.trad}` : s, h.py, [[h.pos, h.mean.slice(0, 4).join('; '), '', h.cl.length ? 'Measure word: ' + h.cl.join(', ') : '']], 1, h.lv, h.freq];
  entries.push(e); bySimp.set(s, [e]);
}
// rank: HSK level 1 first … level 7, then other words, proper nouns last
const rank = e => (e[5] ? e[5] * 1e6 : 9e6) + (e[3][0][2] === 'proper noun' ? 5e6 : 0) + Math.min(e[6], 999999);
entries.sort((a, b) => rank(a) - rank(b));
entries.forEach((e, i) => { e[0] = i + 1; });
const best = s => bySimp.get(s)?.slice().sort((a, b) => rank(a) - rank(b))[0];
write('dict.json', { tags: {}, e: entries.map(e => e.slice(0, 6)) });

// ---------- lexicon for the word segmenter: word (simplified and traditional) → [pinyin, entry id] ----------
const lex = {};
for (const e of entries.slice().reverse()) { // reversed so the best-ranked entry wins
  for (const w of e[1].split('|')) if (w.length <= 8 && HAN.test(w)) lex[w] = [e[2], e[0]];
}
write('lexicon.json', lex);

// ---------- vocabulary (HSK 3.0): [entry id, simplified, pinyin, gloss, level, part of speech, traditional, HSK 2.0 level] ----------
const vocab = [];
for (const [s, h] of [...hskOf].filter(([, h]) => h.lv).sort((a, b) => a[1].lv - b[1].lv || a[1].freq - b[1].freq)) {
  const e = best(s);
  vocab.push([e?.[0] || 0, s, h.py, h.mean.slice(0, 3).join('; ') || e?.[3][0][1] || '', h.lv, h.pos, h.trad && h.trad !== s ? h.trad : '', h.old]);
}
write('vocab.json', vocab);

// ---------- hanzi ----------
const mmah = new Map(readFileSync(raw('makemeahanzi-dictionary.txt'), 'utf8').split('\n').filter(Boolean).map(l => { const j = JSON.parse(l); return [j.character, j]; }));
const charLv = new Map(); const charOrder = [];
for (const v of vocab) for (const ch of v[1]) if (HAN.test(ch) && !charLv.has(ch)) { charLv.set(ch, v[4]); charOrder.push(ch); }
const tradOf = new Map(); for (const e of entries) { const [s, t] = e[1].split('|'); if (t && s.length === 1 && t.length === 1 && !tradOf.has(s)) tradOf.set(s, t); }
write('s2t.json', Object.fromEntries(tradOf));
const tradOnly = new Set([...tradOf.values()].filter(t => !tradOf.has(t) && !bySimp.has(t)));
const strokeFile = ch => raw(`hwd/package/${ch}.json`);
const strokesOf = ch => { if (!existsSync(strokeFile(ch))) return null; const j = JSON.parse(readFileSync(strokeFile(ch), 'utf8')); const k = 109 / 1024;
  return j.medians.map(m => 'M' + m.map(([x, y]) => `${(x * k).toFixed(1)},${((900 - y) * k).toFixed(1)}`).join('L')); };
const wordsWith = new Map();
for (const v of vocab) for (const ch of new Set(v[1])) { const a = wordsWith.get(ch) || []; if (a.length < 8 && v[0]) { a.push(v[0]); wordsWith.set(ch, a); } }
const kOut = []; const shards = Array.from({ length: 64 }, () => ({})); let nStroke = 0;
const addStrokes = ch => { if (shards[ch.codePointAt(0) % 64][ch]) return shards[ch.codePointAt(0) % 64][ch]; const s = strokesOf(ch); if (s) { shards[ch.codePointAt(0) % 64][ch] = s; nStroke++; } return s; };
charOrder.forEach((ch, i) => {
  const m = mmah.get(ch) || {}; const e = best(ch);
  const meanings = (m.definition ? m.definition.split(/;\s*/) : e?.[3].flatMap(s => s[1].split('; ')) || []).filter(Boolean).slice(0, 6);
  const py = [...new Set([...(bySimp.get(ch) || []).slice().sort((a, b) => rank(a) - rank(b)).filter(x => x[3][0][2] !== 'proper noun').map(x => x[2].toLowerCase()), ...(m.pinyin || [])])].slice(0, 4);
  const st = addStrokes(ch); const t = tradOf.get(ch); if (t) addStrokes(t);
  const comps = [...String(m.decomposition || '')].filter(c => HAN.test(c) && c !== ch).slice(0, 6);
  kOut.push({ c: ch, t: t || '', m: meanings, on: py, kun: [], na: [], s: st ? st.length : 0, g: 0, f: i + 1, j: charLv.get(ch), rad: m.radical || '',
    cp: comps, et: m.etymology ? [m.etymology.type, m.etymology.hint || '', m.etymology.phonetic || '', m.etymology.semantic || ''] : null, v: wordsWith.get(ch) || [] });
});
write('kanji.json', kOut);
// stroke data for the other common characters too (dictionary pages, writing practice)
for (const e of entries.slice(0, 40000)) for (const ch of e[1].replace('|', '')) if (HAN.test(ch)) addStrokes(ch);
shards.forEach((s, i) => writeFileSync(path.join(out, 'strokes', `${i}.json`), JSON.stringify(s)));
console.log('strokes', nStroke, 'chars');

// ---------- example sentences (Tatoeba): [chinese, english, keyword entry id, keyword, HSK level] ----------
const tsv = f => readFileSync(raw('tatoeba/' + f), 'utf8').split('\n').filter(Boolean).map(l => l.split('\t'));
const zh = new Map(tsv('cmn_sentences.tsv').map(([id, , t]) => [id, t]));
const enIds = new Set(); const links = [];
for (const [a, b] of tsv('cmn-eng_links.tsv')) if (zh.has(a)) { links.push([a, b]); enIds.add(b); }
const en = new Map(); for (const line of readFileSync(raw('tatoeba/eng_sentences.tsv'), 'utf8').split('\n')) { const i = line.indexOf('\t'); const id = line.slice(0, i); if (enIds.has(id)) en.set(id, line.slice(line.indexOf('\t', i + 1) + 1).trim()); }
const seen = new Set(); const examples = [];
const segment = s => { const o = []; for (let i = 0; i < s.length;) { let n = Math.min(8, s.length - i); while (n > 1 && !lex[s.slice(i, i + n)]) n--; o.push(s.slice(i, i + n)); i += n; } return o; };
for (const [a, b] of links) {
  const z = zh.get(a)?.trim(), e = en.get(b); if (!z || !e || seen.has(z) || z.length > 40 || !HAN.test(z)) continue;
  if ([...z].some(ch => tradOnly.has(ch))) continue; // traditional-script sentences (the app converts for display instead)
  seen.add(z);
  const words = segment(z).filter(w => HAN.test(w));
  const wl = w => hskOf.get(w)?.lv || ([...w].every(c => charLv.has(c)) ? Math.max(...[...w].map(c => charLv.get(c))) : 7);
  const lv = Math.max(1, ...words.map(wl));
  const key = words.filter(w => hskOf.get(w)?.lv).sort((x, y) => (hskOf.get(y).lv - hskOf.get(x).lv) || y.length - x.length)[0] || words[0] || '';
  examples.push([z, e, best(key)?.[0] || 0, key, lv]);
}
examples.sort((x, y) => x[4] - y[4] || x[0].length - y[0].length);
write('examples.json', examples);

// one example sentence per HSK word: { entryId: [chinese, english] }
const vex = {}; const byWord = new Map();
for (const ex of examples) for (const w of new Set(segment(ex[0]))) { if (!hskOf.get(w)?.lv) continue; const a = byWord.get(w) || []; if (a.length < 4) { a.push(ex); byWord.set(w, a); } }
for (const v of vocab) { const list = byWord.get(v[1]) || []; const c = list.filter(x => x[4] <= Math.max(v[4] + 1, 3)).sort((x, y) => x[0].length - y[0].length)[0] || list[0]; if (c && v[0]) vex[v[0]] = [c[0], c[1]]; }
write('vocab-examples.json', vex);
if (!existsSync(path.join(out, 'urdu.json'))) write('urdu.json', {});
console.log('entries', entries.length, 'vocab', vocab.length, 'hanzi', kOut.length, 'examples', examples.length, 'word examples', Object.keys(vex).length);

// Replace the first-listed traditional forms with the most common ones (data/s2t.json, kanji.json "t")
await import('./build-s2t.mjs');
