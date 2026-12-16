// Progress: fluency readiness per HSK level, weak spots from every exercise, forgetting forecast
import { LEVELS, lvName } from '../levels.js';
import { esc, toast, fetchJSON, levelPill } from '../util.js';
import { readiness, READINESS_PARTS, weakItems, rebuildWeakDeck, forgetForecast, hasCard, resurface, WEAK_DECK } from '../mastery.js';
import { GRAMMAR } from '../content/grammar.js';
import { deckByName, deckCounts } from '../sched.js';
import { addNote } from '../notes.js';
import { lookup } from '../dict.js';

const LABEL = { word: 'Word', grammar: 'Grammar', kanji: 'Hanzi', kana: 'Pinyin' };
const grammarName = id => { const g = GRAMMAR.find(x => x.id === id); return g ? `${g.p} — ${g.m}` : id; };

export async function render(view) {
  const deck = rebuildWeakDeck();
  const draw = () => {
    const weak = weakItems(); const wd = deckByName(WEAK_DECK); const wc = wd ? deckCounts(wd.id) : { new: 0, learn: 0, review: 0 };
    const levels = LEVELS.map(L => ({ L, ...readiness(L) }));
    const target = levels.find(l => l.score < 80) || levels.at(-1);
    view.innerHTML = `<h1>Progress &amp; Readiness</h1><p class="sub">Every quiz, test, dictation, shadowing attempt, flashcard and word lookup feeds this page.</p>
      <div class="grid">
        <div class="card"><h3>Next goal: ${lvName(target.L)}</h3><div class="stat-big">${target.score}%</div><div class="small muted">fluency readiness for ${lvName(target.L)}</div>
          ${target.missing.length ? `<p class="small notice">No data yet for: ${target.missing.map(m => READINESS_PARTS.find(p => p[0] === m)[1]).join(', ')}. These count as 0 until you practise them.</p>` : ''}</div>
        <div class="card"><h3>Memory protection</h3><div class="stat-big">${forgetForecast(3)}</div><div class="small muted">cards would drop below 85% recall in the next 3 days — they are scheduled before that. Keep up with daily reviews.</div></div>
        <div class="card"><h3>Weak spots</h3><div class="stat-big">${weak.length}</div><div class="small muted">items you struggled with recently · ${wc.review + wc.learn + wc.new} cards in the Weak Spots deck</div>
          ${wd ? `<a class="btn primary sm" href="#/review?deck=${wd.id}" style="margin-top:8px">Study weak spots</a>` : ''}</div>
      </div>
      <h2>Readiness by level</h2>
      <div class="card">${levels.map(l => `<div style="margin-bottom:14px"><div class="spread"><b>${lvName(l.L)}</b><b>${l.score}%</b></div><div class="bar ${l.score >= 80 ? 'green' : ''}"><span style="width:${l.score}%"></span></div>
        <div class="legend" style="margin-top:4px">${READINESS_PARTS.map(([k, name, w]) => `<span title="weight ${Math.round(w * 100)}%">${name}: ${l.parts[k] == null ? '—' : Math.round(l.parts[k]) + '%'}</span>`).join('')}</div></div>`).join('')}
        <p class="small muted">How it's calculated: vocabulary, hanzi and grammar use the predicted recall (FSRS) of every card at that level, so unlearned cards count as 0. Listening, reading and speaking use your last 25 exercise scores; mock test uses your best full test. 80% or more means you are likely ready for that level. This is an estimate, not a guarantee of a JLPT result.</p></div>
      <h2>What you keep getting wrong</h2>
      ${weak.length ? `<div class="card flat" style="padding:0"><table class="tbl"><thead><tr><th>Item</th><th>Type</th><th>Misses</th><th>Where</th><th></th></tr></thead><tbody>
        ${weak.slice(0, 80).map(w => `<tr><td class="jpf" style="font-size:17px">${w.kind === 'grammar' ? esc(grammarName(w.key)) : `<a href="#/dictionary?q=${encodeURIComponent(w.key)}">${esc(w.key)}</a>`}${w.context ? `<div class="small muted">${esc(w.context)}</div>` : ''}</td>
        <td>${LABEL[w.kind]}</td><td>${w.misses}</td><td class="small muted">${esc(w.sources.join(', '))}</td>
        <td>${hasCard(w.kind, w.key) ? '<span class="pill">in review</span>' : w.kind === 'word' ? `<button class="btn sm" data-card="${esc(w.key)}">＋ Card</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="row" style="margin-top:10px"><button class="btn" data-allcards>Create cards for all words without one</button><button class="btn" data-rebuild>Rebuild Weak Spots deck</button></div>`
        : '<div class="empty">Nothing yet. Do some quizzes, dictation, tests or reading — mistakes show up here and come back in your reviews.</div>'}`;
  };
  draw();
  const makeCard = async w => {
    const e = (await lookup(w, 1))[0];
    addNote('nt-mining', { Word: e ? (e.k[0] || e.r[0]) : w, Reading: e?.r[0] || '', Meaning: e ? e.s.slice(0, 2).map(s => s.g).join('; ') : '', Sentence: weakItems().find(x => x.key === w)?.context || '', SentenceMeaning: '', Image: '', Audio: '', Source: 'Weak spot' },
      (deckByName('中文::Mining') || {}).id, ['mined', 'weak']);
    resurface('word', w);
  };
  view.addEventListener('click', async e => {
    const b = e.target.closest('[data-card]'); if (b) { b.disabled = true; await makeCard(b.dataset.card); toast('Card created'); rebuildWeakDeck(true); draw(); }
    if (e.target.closest('[data-allcards]')) { let n = 0; for (const w of weakItems()) if (w.kind === 'word' && !hasCard('word', w.key)) { await makeCard(w.key); n++; } toast(`${n} cards created`); rebuildWeakDeck(true); draw(); }
    if (e.target.closest('[data-rebuild]')) { rebuildWeakDeck(true); toast('Weak Spots deck rebuilt'); draw(); }
  });
}
