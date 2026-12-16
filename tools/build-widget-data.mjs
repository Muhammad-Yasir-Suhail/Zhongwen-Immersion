// Builds the data for the Android hanzi widget: android/app/src/main/assets/widget-kanji.json
// { "1": [[hanzi, meaning, pinyin, "", traditional, "", word, wordPinyin, wordMeaning, ""], ...], "2": [...], ... "7": [...] }
// Run after changing data/kanji.json or data/vocab.json: node tools/build-widget-data.mjs
// Characters are ordered by frequency (most common first) within each HSK level (7 = HSK 7–9).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kanji = JSON.parse(readFileSync(path.join(root, 'data', 'kanji.json'), 'utf8'));
const byChar = new Map(); // character → HSK words containing it
for (const v of JSON.parse(readFileSync(path.join(root, 'data', 'vocab.json'), 'utf8'))) {
  if (!v[1]) continue;
  for (const ch of new Set(v[1])) { if (!byChar.has(ch)) byChar.set(ch, []); byChar.get(ch).push(v); }
}
const gloss = m => String(m || '').split(/;\s*/).filter(x => !/^(variant of|old variant|surname|CL:)/i.test(x)).slice(0, 2).join(', ').replace(/\s*\([^)]*\)/g, '');

const out = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
for (const k of kanji) {
  if (!k.j || !out[k.j]) continue;
  // easiest HSK word containing the character, preferring two-character words and not the bare character
  let best = null;
  const score = v => -v[4] * 10 - Math.abs([...v[1]].length - 2) - (v[1] === k.c ? 3 : 0);
  for (const v of byChar.get(k.c) || []) if (!best || score(v) > score(best)) best = v;
  out[k.j].push({
    f: k.f || 99999,
    row: [k.c, (k.m || []).slice(0, 3).join(', '), (k.on || []).slice(0, 2).join(' · '), '', k.t && k.t !== k.c ? k.t : '', '',
      best && best[1] !== k.c ? best[1] : '', best && best[1] !== k.c ? best[2] : '', best && best[1] !== k.c ? gloss(best[3]) : '', ''],
  });
}
const data = {};
for (const L of Object.keys(out)) data[L] = out[L].sort((a, b) => a.f - b.f).map(x => x.row);
const dir = path.join(root, 'android', 'app', 'src', 'main', 'assets');
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, 'widget-kanji.json'), JSON.stringify(data));
console.log(Object.entries(data).map(([L, a]) => `HSK ${L}: ${a.length}`).join(', '));
console.log('sample', JSON.stringify(data[1].slice(0, 3)), JSON.stringify(data[7][0]));
