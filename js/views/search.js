// Anki-like search syntax for the browser and filtered decks.
import { col, get } from '../store.js';
import { today, dayOf, dayStart } from '../sched.js';
import { toHira } from '../lang.js';

const wild = s => new RegExp('^' + s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/_/g, '.') + '$', 'i');
function tokens(q) {
  const out = []; const re = /(-?)(?:(\w+):)?(?:"([^"]*)"|(\S+))/g; let m;
  while ((m = re.exec(q))) {
    let [, neg, key, quoted, plain] = m; let val = quoted ?? plain;
    if (!key && plain && /^-?\w+:"/.test(plain)) continue;
    if (!quoted && plain?.includes(':') && !key) { const i = plain.indexOf(':'); key = plain.slice(0, i); val = plain.slice(i + 1); }
    if (!key && /^or$/i.test(val)) { out.push({ or: true }); continue; }
    out.push({ neg: !!neg, key: key?.toLowerCase(), val });
  }
  return out;
}
export function searchCards(q) {
  const toks = tokens(q || '');
  const groups = [[]]; for (const t of toks) { if (t.or) groups.push([]); else groups.at(-1).push(t); }
  const t0 = today();
  const deckMatch = new Map();
  const deckFilter = val => {
    if (deckMatch.has(val)) return deckMatch.get(val);
    const r = wild(val); const ids = new Set();
    for (const d of col.decks.values()) if (r.test(d.name)) for (const x of col.decks.values()) if (x.name === d.name || x.name.startsWith(d.name + '::')) ids.add(x.id);
    deckMatch.set(val, ids); return ids;
  };
  const revByCard = new Map();
  const needRated = toks.some(t => t.key === 'rated');
  if (needRated) for (const r of col.revlog.values()) { const a = revByCard.get(r.cid) || []; a.push(r); revByCard.set(r.cid, a); }
  const test = (c, n, t) => {
    const v = t.val ?? '';
    switch (t.key) {
      case 'deck': return deckFilter(v).has(c.odid || c.did) || deckFilter(v).has(c.did);
      case 'note': { const nt = get('notetypes', n.mid); return wild(v).test(nt?.name || ''); }
      case 'tag': { const r = wild(v); return v === 'none' ? !n.tags.length : n.tags.some(x => r.test(x) || x.toLowerCase().startsWith(v.toLowerCase() + '::')); }
      case 'is': return v === 'new' ? c.type === 0 : v === 'learn' ? c.queue === 1 : v === 'review' ? c.type === 2 || c.type === 3 : v === 'due' ? (c.queue === 2 && c.due <= t0) || (c.queue === 1 && c.due <= Date.now()) : v === 'suspended' ? c.queue === -1 : v === 'buried' ? c.queue === -2 : v === 'marked' ? n.tags.includes('marked') : v === 'leech' ? n.tags.includes('leech') : false;
      case 'flag': return (c.flag || 0) === +v;
      case 'card': { const nt = get('notetypes', n.mid); return /^\d+$/.test(v) ? c.ord === +v - 1 : wild(v).test(nt?.tmpls[c.ord]?.name || ''); }
      case 'nid': return String(c.nid) === v;
      case 'cid': return v.split(',').includes(String(c.id));
      case 'added': return c.nid >= (Date.now() - +v * 86400000) * 1000;
      case 'rated': { const [days, ease] = v.split(':'); const start = dayStart(t0 - +days + 1); return (revByCard.get(c.id) || []).some(r => r.id >= start && (!ease || r.ease === +ease)); }
      case 'prop': {
        const m = v.match(/^(\w+)(<=|>=|!=|=|<|>)(-?[\d.]+)$/); if (!m) return true;
        const [, k, op, num] = m; let x;
        if (k === 'ivl') x = c.ivl || 0; else if (k === 'due') { if (c.queue !== 2) return false; x = c.due - t0; } else if (k === 'reps') x = c.reps || 0; else if (k === 'lapses') x = c.lapses || 0;
        else if (k === 's' || k === 'stability') x = c.s || 0; else if (k === 'd' || k === 'difficulty') x = c.d || 0; else if (k === 'pos') x = c.due; else return true;
        const y = +num; return op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : op === '>=' ? x >= y : op === '!=' ? x !== y : x === y;
      }
      default: {
        if (t.key) { // field:value
          const fk = Object.keys(n.fields).find(k => k.toLowerCase() === t.key);
          if (fk !== undefined) return wild(v.includes('*') ? v : v).test(strip(n.fields[fk]));
          return false;
        }
        const needle = v.toLowerCase(); const hira = toHira(needle);
        const r = needle.includes('*') ? wild('*' + needle + '*') : null;
        return Object.values(n.fields).some(f => { const s = strip(f).toLowerCase(); return r ? r.test(s) : s.includes(needle) || s.includes(hira); });
      }
    }
  };
  const out = [];
  for (const c of col.cards.values()) {
    const n = get('notes', c.nid); if (!n) continue;
    if (groups.some(g => g.every(t => t.neg ? !test(c, n, t) : test(c, n, t)))) out.push(c);
  }
  return out;
}
const strip = s => String(s ?? '').replace(/<[^>]+>/g, '');
