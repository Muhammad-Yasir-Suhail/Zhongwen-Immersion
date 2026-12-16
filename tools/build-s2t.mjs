// Builds data/s2t.json (simplified → traditional, one character each) and fixes the "t" field of data/kanji.json.
// For every simplified character it counts how CC-CEDICT writes it in traditional across all words and keeps the most
// common form, so 期, 和, 了 stay as they are and 学 → 學. It also rewrites each character's meanings ("m") from the
// CC-CEDICT senses of its most common reading first (的 → "of, ~'s", not "aim, goal"). Run: node tools/build-s2t.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ced = JSON.parse(readFileSync(path.join(root, 'tools/raw/cedict/package/data/dictionary.json'), 'utf8'));
const counts = new Map();
for (const [trad, simp, , gl] of ced.all) {
  const g = (Array.isArray(gl) ? gl : [gl]).filter(Boolean);
  if (g.length && g.every(x => /^(old |archaic )?variant of |^Japanese variant/.test(x))) continue;
  const T = [...trad], S = [...simp];
  if (T.length !== S.length) continue;
  const w = S.length > 1 ? 2 : 1; // words show real usage; single-character entries include rare variants
  S.forEach((s, i) => { const m = counts.get(s) || new Map(); m.set(T[i], (m.get(T[i]) || 0) + w); counts.set(s, m); });
}
const s2t = {};
for (const [s, m] of counts) { const best = [...m].sort((a, b) => b[1] - a[1])[0][0]; if (best !== s) s2t[s] = best; }
writeFileSync(path.join(root, 'data/s2t.json'), JSON.stringify(s2t));
const kf = path.join(root, 'data/kanji.json'); const kanji = JSON.parse(readFileSync(kf, 'utf8')); let changed = 0;
for (const k of kanji) { const t = s2t[k.c]; if ((k.t || undefined) !== t) { changed++; if (t) k.t = t; else delete k.t; } }
// meanings: senses of the readings in the order kanji.json lists them (most common first)
const MARKS = { ā: 'a1', á: 'a2', ǎ: 'a3', à: 'a4', ē: 'e1', é: 'e2', ě: 'e3', è: 'e4', ī: 'i1', í: 'i2', ǐ: 'i3', ì: 'i4', ō: 'o1', ó: 'o2', ǒ: 'o3', ò: 'o4', ū: 'u1', ú: 'u2', ǔ: 'u3', ù: 'u4', ǖ: 'v1', ǘ: 'v2', ǚ: 'v3', ǜ: 'v4' };
const toNum = py => { let t = 5; const b = [...py.toLowerCase()].map(ch => { const m = MARKS[ch]; if (m) { t = +m[1]; return m[0]; } return ch === 'ü' ? 'v' : ch; }).join(''); return b + t; };
const senses = new Map(); // "的|de5" → glosses
for (const [, simp, py, gl] of ced.all) {
  if ([...simp].length !== 1 || /^[A-Z]/.test(py)) continue;
  const key = simp + '|' + py.toLowerCase().replace(/u:/g, 'v');
  const list = senses.get(key) || []; senses.set(key, list);
  for (const g of (Array.isArray(gl) ? gl : [gl]).filter(Boolean)) for (let x of String(g).split(/;\s*/)) {
    x = x.replace(/\(bound form\)\s*/g, '').replace(/\((Taiwan|also) pr\.[^)]*\)/g, '').replace(/\[[^\]]*\]/g, '').replace(/\s*\|[^\s]+/g, '').trim();
    const whole = x.match(/^\(([^()]+)\)$/); if (whole) x = whole[1]; // "(completed action marker)" → its words
    x = x.replace(/^\((sentence-final|discourse|modal) particle\)\s*/, '$1 particle: ').replace(/\s+/g, ' ').trim();
    if (x.length > 42) x = x.replace(/\s*\(.*$/, '');
    if (!x || /variant of|^CL:|^surname|^used in|^also pr\.|^see |^abbr\. for|^\(/.test(x)) continue;
    if (x.length > 42) { if (!list.long) list.long = x.slice(0, 40).replace(/\s+\S*$/, '') + '…'; continue; } // kept only if nothing shorter
    if (!list.includes(x)) list.push(x);
  }
}
let mfix = 0;
for (const k of kanji) {
  const out = [];
  (k.on || []).forEach((r, i) => { const g = senses.get(k.c + '|' + toNum(r)) || []; const use = g.length ? g : g.long ? [g.long] : []; out.push(...use.slice(0, i === 0 ? 3 : 1)); });
  const m = [...new Set(out)].slice(0, 4);
  if (m.length) { k.m = m; mfix++; }
}
console.log('meanings rewritten', mfix);
writeFileSync(kf, JSON.stringify(kanji));
console.log('s2t entries', Object.keys(s2t).length, '· kanji.json t changed', changed);
for (const c of '的了得地着还行长都和要会过吗呢吧') { const x = kanji.find(e => e.c === c); console.log(c, x.on.join('/'), '→', x.m.join(' | ')); }
console.log([...'期和了吃鞋糕当发干只面里后学这么几复余台系'].map(c => c + '→' + (s2t[c] || c)).join(' '));
