// Dictionary web worker (module): loads CC-CEDICT (compact) once and answers lookups by
// hanzi (simplified or traditional), pinyin (with marks, numbers or no tones) and English.
import { plain, marksToNum } from './pinyin.js';
let E = null, forms = null, sortedForms = null, tags = {};
const key = s => String(s).toLowerCase().replace(/[\s'’·-]+/g, '');
const ready = fetch('../data/dict.json').then(r => r.json()).then(d => {
  E = d.e; tags = d.tags; forms = new Map();
  const add = (f, i) => { if (!f) return; let a = forms.get(f); if (!a) forms.set(f, a = []); if (!a.includes(i)) a.push(i); };
  E.forEach((e, i) => {
    for (const k of e[1].split('|')) add(k, i);
    const py = e[2].toLowerCase();
    add(key(py), i); add(key(plain(py)), i); add(key(marksToNum(py)), i);
  });
  sortedForms = [...forms.keys()].sort();
});
const obj = i => { const e = E[i]; const [s, t] = e[1].split('|'); return { id: e[0], k: t && t !== s ? [s, t] : [s], r: [e[2]], s: e[3].map(([pos, g, misc, info]) => ({ pos: pos ? pos.split(',').map(x => x.trim()) : [], g, misc: misc ? misc.split(',') : [], info })), common: !!e[4], jlpt: e[5] }; };
const rank = i => { const e = E[i]; return (e[5] ? 20 - e[5] : 0) + e[4] * 10 - (/^[A-Z]/.test(e[2]) ? 5 : 0); };
function exact(w, limit = 20) {
  const a = forms.get(w) || forms.get(key(w)) || [];
  return [...a].sort((x, y) => rank(y) - rank(x)).slice(0, limit);
}
function prefix(p, limit) {
  let lo = 0, hi = sortedForms.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sortedForms[m] < p) lo = m + 1; else hi = m; }
  const out = new Set();
  for (let i = lo; i < sortedForms.length && sortedForms[i].startsWith(p) && out.size < limit * 4; i++) for (const x of forms.get(sortedForms[i])) out.add(x);
  return [...out].sort((x, y) => rank(y) - rank(x) || E[x][1].length - E[y][1].length).slice(0, limit);
}
function english(q, limit) {
  const ql = q.toLowerCase().trim(); if (!ql) return [];
  const re = new RegExp(`(^|[;( ])(to )?${ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[;) ,])`, 'i');
  const hits = [];
  for (let i = 0; i < E.length; i++) {
    const ss = E[i][3]; let score = -1;
    for (let j = 0; j < ss.length; j++) {
      const g = ss[j][1].toLowerCase();
      if (g === ql || g === 'to ' + ql) { score = Math.max(score, 100 - j * 5); break; }
      if (g.split('; ').some(x => x === ql || x === 'to ' + ql)) score = Math.max(score, 80 - j * 5);
      else if (re.test(g)) score = Math.max(score, 40 - j * 5);
    }
    if (score >= 0) hits.push([i, score + rank(i)]);
  }
  return hits.sort((a, b) => b[1] - a[1]).slice(0, limit).map(h => h[0]);
}
function scan(text, limit = 8) {
  for (let len = Math.min(12, text.length); len > 0; len--) {
    const s = text.slice(0, len);
    if (forms.get(s)?.length) return { len, ids: exact(s, limit) };
  }
  return { len: 0, ids: [] };
}
const looksPinyin = q => /^[a-zA-ZāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜ:'\s1-5]+$/.test(q);
onmessage = async ({ data: { id, op, q, limit = 30 } }) => {
  await ready;
  let res;
  try {
    if (op === 'lookup') res = exact(q, limit).map(obj);
    else if (op === 'scan') { const s = scan(q, limit); res = { len: s.len, entries: s.ids.map(obj) }; }
    else if (op === 'byId') { const set = new Set(q); res = []; for (let i = 0; i < E.length && res.length < set.size; i++) if (set.has(E[i][0])) res.push(obj(i)); }
    else if (op === 'tags') res = tags;
    else if (op === 'search') {
      const ids = new Set();
      if (!looksPinyin(q)) { for (const x of exact(q, limit)) ids.add(x); for (const x of prefix(q, limit)) ids.add(x); }
      else {
        const k = key(q.replace(/u:|v/g, 'ü'));
        for (const x of exact(k, 12)) ids.add(x);
        for (const x of exact(key(plain(k)), 12)) ids.add(x);
        if (/^[a-z ]+$/i.test(q)) for (const x of english(q, limit)) ids.add(x);
        if (ids.size < limit) for (const x of prefix(key(plain(k)), 10)) ids.add(x);
      }
      res = [...ids].slice(0, limit).map(obj);
    }
  } catch (e) { res = { error: String(e) }; }
  postMessage({ id, res });
};
