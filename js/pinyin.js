// Pinyin helpers shared by the app and the data build (tools/build-data.mjs imports this file).
// Numbered pinyin (ni3 hao3) ⇄ tone marks (nǐ hǎo), tone numbers of a syllable, plain (toneless) form.
const MARKS = { a: 'āáǎàa', e: 'ēéěèe', i: 'īíǐìi', o: 'ōóǒòo', u: 'ūúǔùu', ü: 'ǖǘǚǜü' };
const UNMARK = {}; for (const [v, s] of Object.entries(MARKS)) [...s].forEach((c, i) => { if (i < 4) UNMARK[c] = [v, i + 1]; });

/** "lu:4" / "lv4" / "nu:3" style → ü; "ni3" → "nǐ"; tone 5 or none → no mark. */
export function markSyllable(s) {
  const m = String(s).match(/^([a-zA-ZüÜ:]+?)([1-5])?$/); if (!m) return s;
  let [, body, t] = m; body = body.replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü');
  const tone = +t || 5; if (tone === 5) return body;
  const low = body.toLowerCase();
  // rule: a or e takes the mark; in "ou" the o; otherwise the last vowel
  let idx = low.search(/[ae]/); if (idx < 0) idx = low.indexOf('ou'); if (idx < 0) { const vs = [...low.matchAll(/[iouü]/g)]; idx = vs.length ? vs[vs.length - 1].index : -1; }
  if (idx < 0) return body;
  const ch = low[idx]; const marked = MARKS[ch][tone - 1];
  return body.slice(0, idx) + (body[idx] === ch ? marked : marked.toUpperCase()) + body.slice(idx + 1);
}
/** Whole numbered string → marked: "ni3 hao3" → "nǐ hǎo" */
export const numToMarks = s => String(s).split(/(\s+|,|·)/).map(x => /[1-5]$|u:/.test(x) ? markSyllable(x) : x).join('');

/** Tone numbers of each syllable of a marked string: "nǐ hǎo" → [3, 3]; neutral → 5 */
export function tonesOf(marked) {
  return String(marked).toLowerCase().split(/[\s'’-]+/).filter(Boolean).map(syl => { for (const c of syl) if (UNMARK[c]) return UNMARK[c][1]; return 5; });
}
/** Remove tone marks: "nǐ hǎo" → "ni hao" (ü kept as v for typing) */
export const plain = s => String(s).normalize('NFC').replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/gi, c => { const u = UNMARK[c.toLowerCase()]; const v = u ? u[0] : c; return c === c.toLowerCase() ? v : v.toUpperCase(); }).replace(/ü/g, 'v').replace(/Ü/g, 'V');
/** Marked → numbered: "nǐ hǎo" → "ni3 hao3" */
export const marksToNum = s => String(s).split(/(\s+)/).map(syl => { if (!syl.trim()) return syl; const t = tonesOf(syl)[0]; return plain(syl) + (t === 5 ? '5' : t); }).join('');
/** Typed pinyin with numbers converts to marks as you type: "ni3hao3" → "nǐhǎo" */
export const liveMarks = s => String(s).replace(/([a-zA-Zü:]+?)([1-5])/g, (m, b, t) => markSyllable(b + t));
