// Weak-spot tracking across every exercise + resurfacing through the SRS + fluency readiness score.
import { LEVELS, lvName } from './levels.js';
import { col, get, put, kv, setKv, all } from './store.js';
import { today, dayOf, cardR, invalidate, getOrCreateDeck, deckByName, buildFiltered, subtreeIds } from './sched.js';
import { searchCards } from './views/search.js';
import { tokenize, readingOf, toHira } from './lang.js';

export const WEAK_DECK = '中文::⚠ Weak Spots';
const DECAY = 0.93; // per day

// ---------- tracking ----------
function weakMap() { return kv('weak', {}); }
function decayed(w) { return w.score * Math.pow(DECAY, Math.max(0, today() - (w.day ?? today()))); }

// Record that the learner struggled with an item. kind: word | grammar | kanji (hanzi) | kana (pinyin)
export function recordMiss(kind, key, { source = '', weight = 1, context = '' } = {}) {
  if (!key) return;
  const m = weakMap(); const id = `${kind}:${key}`;
  const w = m[id] || { kind, key, score: 0, misses: 0, hits: 0, sources: [] };
  w.score = decayed(w) + weight; w.day = today(); w.misses++; w.last = Date.now();
  if (source && !w.sources.includes(source)) w.sources = [...w.sources, source].slice(-6);
  if (context) w.context = context.slice(0, 120);
  m[id] = w; setKv('weak', m);
  if (w.score >= 1) resurface(kind, key);
}
export function recordHit(kind, key, source = '') {
  const m = weakMap(); const id = `${kind}:${key}`; const w = m[id]; if (!w) return;
  w.score = Math.max(0, decayed(w) - 0.5); w.day = today(); w.hits++;
  if (w.score < 0.2 && w.hits >= 2) { delete m[id]; unmarkWeak(kind, key); } else m[id] = w;
  setKv('weak', m);
}
export function weakItems() {
  return Object.values(weakMap()).map(w => ({ ...w, now: decayed(w) })).filter(w => w.now >= 0.5).sort((a, b) => b.now - a.now);
}

// Content words of `target` that do not appear in what the learner typed or said
export function missedWords(target, given) {
  const g = String(given || ''); const gr = readingOf(g);
  const out = new Set();
  for (const t of tokenize(target)) {
    if (!/^(名詞|動詞|形容詞|副詞)$/.test(t.pos) || /数|非自立|接尾|代名詞/.test(t.pos_detail_1 || '')) continue;
    const r = t.reading && t.reading !== '*' ? toHira(t.reading) : t.surface_form;
    if (g.includes(t.surface_form) || gr.includes(r)) continue;
    out.add(t.basic_form && t.basic_form !== '*' ? t.basic_form : t.surface_form);
  }
  return [...out].slice(0, 3);
}

// Results per skill (0–100) feed the readiness score
export function logResult(skill, value) {
  const r = kv('results', []); r.push({ t: Date.now(), skill, v: Math.max(0, Math.min(100, Math.round(value))) });
  setKv('results', r.slice(-600));
  // every finished exercise earns XP and counts towards daily quests
  import('./game.js').then(g => { g.gain(3 + Math.round(Math.max(0, value) / 25), 'exercise'); g.count(skill); });
}
function recent(skill, n = 25) { const r = kv('results', []).filter(x => x.skill === skill).slice(-n); return r.length ? r.reduce((a, x) => a + x.v, 0) / r.length : null; }

// ---------- linking items to notes ----------
function notesFor(kind, key) {
  const out = [];
  for (const n of col.notes.values()) {
    const f = n.fields;
    if (kind === 'word' && (n.mid === 'nt-vocab' && (f.Word === key || (f.Reading === key && !/[一-鿿]/.test(f.Word))) || n.mid === 'nt-mining' && f.Word === key)) out.push(n);
    else if (kind === 'grammar' && n.mid === 'nt-grammar' && n.tags.includes(key)) out.push(n);
    else if (kind === 'kanji' && n.mid === 'nt-kanji' && f.Hanzi === key) out.push(n);
    else if (kind === 'kana' && n.mid === 'nt-kana' && f.Syllable === key) out.push(n);
  }
  return out;
}
export const hasCard = (kind, key) => notesFor(kind, key).length > 0;

// Bring a struggling item back: tag the note "weak", pull its review forward to today (once per day),
// and move a not-yet-learned card to the front of the new queue.
export function resurface(kind, key) {
  const notes = notesFor(kind, key); if (!notes.length) return false;
  const t = today(); let minNew = Infinity;
  for (const c of col.cards.values()) if (c.type === 0 && c.due < minNew) minNew = c.due;
  for (const n of notes) {
    if (!n.tags.includes('weak')) { n.tags.push('weak'); put('notes', n); }
    for (const c of col.cards.values()) {
      if (c.nid !== n.id || c.queue < 0) continue;
      if (c.type === 2 && c.queue === 2 && c.due > t && c.pulled !== t) { c.due = t; c.pulled = t; put('cards', c); }
      else if (c.type === 0 && isFinite(minNew)) { c.due = minNew - 1; put('cards', c); }
    }
  }
  invalidate(); return true;
}
function unmarkWeak(kind, key) {
  for (const n of notesFor(kind, key)) if (n.tags.includes('weak')) { n.tags = n.tags.filter(t => t !== 'weak'); put('notes', n); }
}
export function isWeakNote(note) { return note?.tags?.includes('weak'); }

// Filtered deck holding every weak card, rebuilt once a day (and on demand)
export function rebuildWeakDeck(force = false) {
  if (!force && kv('weakDeckDay', -1) === today()) return deckByName(WEAK_DECK);
  let d = deckByName(WEAK_DECK);
  if (!d) d = getOrCreateDeck(WEAK_DECK);
  d.dyn = { search: 'tag:weak -is:suspended', limit: 100, order: 'retrievability', resched: true };
  d.desc = 'Cards for words and grammar you got wrong in any exercise, quiz, test or lookup. Rebuilt daily.';
  put('decks', d);
  buildFiltered(d.id, searchCards(d.dyn.search));
  setKv('weakDeckDay', today());
  return d;
}

// ---------- readiness ----------
function levelR(mid, L, ord = 0) {
  let sum = 0, n = 0;
  for (const c of col.cards.values()) {
    if (c.ord !== ord) continue; const note = get('notes', c.nid);
    if (note?.mid !== mid || note.fields.HSK !== `${lvName(L)}`) continue;
    n++; sum += c.type === 0 ? 0 : cardR(c);
  }
  return n ? sum / n * 100 : null;
}
export const READINESS_PARTS = [['vocab', 'Vocabulary', 0.28], ['kanji', 'Hanzi', 0.14], ['grammar', 'Grammar', 0.14], ['listening', 'Listening', 0.16], ['reading', 'Reading', 0.1], ['speaking', 'Speaking', 0.12], ['mock', 'Mock test', 0.06]];
export function readiness(L) {
  const best = Math.max(-1, ...all('tests').filter(t => t.lv === L && t.kind === 'full').map(t => t.score));
  const parts = {
    vocab: levelR('nt-vocab', L), kanji: levelR('nt-kanji', L), grammar: levelR('nt-grammar', L),
    listening: recent('listening'), reading: recent('reading'), speaking: recent('speaking'),
    mock: best >= 0 ? best / 180 * 100 : null,
  };
  let score = 0; const missing = [];
  for (const [k, , w] of READINESS_PARTS) { if (parts[k] == null) missing.push(k); score += (parts[k] || 0) * w; }
  return { score: Math.round(score), parts, missing };
}
// Cards predicted to fall below 85% recall within the next N days (they will be shown before that)
export function forgetForecast(days = 3) {
  let n = 0; const t = today();
  for (const c of col.cards.values()) {
    if (c.type !== 2 || !c.s || c.queue < 0) continue;
    const ahead = t + days - dayOf(c.last); const r = Math.pow(1 + 19 / 81 * ahead / c.s, -0.5);
    if (r < 0.85) n++;
  }
  return n;
}
