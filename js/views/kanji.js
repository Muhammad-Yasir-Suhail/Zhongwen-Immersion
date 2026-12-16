// Hanzi explorer + detail page (HSK characters with stroke order, pinyin, components and origin)
import { LEVELS, lvName } from '../levels.js';
import { col, get } from '../store.js';
import { esc, fetchJSON, toast, levelPill } from '../util.js';
import { animateStrokes, drawQuiz } from '../stroke.js';
import { byIds } from '../dict.js';
import { entryHtml } from './common.js';
import { track } from '../main.js';
import { deckByName } from '../sched.js';
import { plain } from '../lang.js';

const ET = { pictographic: 'Pictograph — a drawing of the thing', ideographic: 'Ideograph — parts combined for meaning', pictophonetic: 'Sound + meaning — one part gives the meaning, the other the sound' };

export async function render(view, params) {
  track('kanji');
  const kanji = await fetchJSON('data/kanji.json');
  if (params.path[0]) return detail(view, params.path[0], kanji);
  let level = +params.lv || 1;
  const status = new Map();
  for (const c of col.cards.values()) { if (c.ord !== 0) continue; const n = get('notes', c.nid); if (n?.mid === 'nt-kanji') status.set(n.fields.Hanzi, c.type === 0 ? 'st-new' : c.type !== 2 ? 'st-learn' : c.ivl >= 21 ? 'st-mature' : 'st-young'); }
  const cell = k => `<a href="#/kanji/${k.c}" class="${status.get(k.c) || ''}">${k.c}<small>${esc(k.on[0] || '')} · ${esc((k.m[0] || '').split(/[,;]/)[0])}</small></a>`;
  const draw = () => {
    const list = kanji.filter(k => k.j === level).sort((a, b) => (a.f || 9999) - (b.f || 9999));
    const learned = list.filter(k => status.get(k.c) === 'st-mature').length;
    const deck = deckByName(`中文::${lvName(level)}::1 Hanzi`);
    view.innerHTML = `<div class="spread"><div><h1>Hanzi</h1><p class="sub">Every HSK character with stroke order, pinyin, components, origin, words and handwriting practice.</p></div>
      <div class="row"><input type="search" class="ks" placeholder="Find hanzi / pinyin / meaning…">${deck ? `<a class="btn primary" href="#/review?deck=${deck.id}">Study ${lvName(level)} hanzi</a>` : ''}</div></div>
      <div class="tabs">${LEVELS.map(l => `<button data-lv="${l}" class="${l === level ? 'on' : ''}">${lvName(l)}</button>`).join('')}</div>
      <p class="small muted">${list.length} hanzi · ${learned} known. Ordered by frequency. Bar: <span style="color:var(--amber)">learning</span> · <span style="color:var(--blue)">young</span> · <span style="color:var(--green)">known</span></p>
      <div class="kanji-grid">${list.map(cell).join('')}</div>`;
    view.querySelector('.ks').oninput = e => {
      const q = e.target.value.trim().toLowerCase(); if (!q) return draw();
      const qp = plain(q).replace(/\d/g, '');
      const hits = kanji.filter(k => k.c === q || k.t === q || k.m.some(m => m.toLowerCase().includes(q)) || k.on.some(r => r === q || plain(r) === qp)).slice(0, 200);
      view.querySelector('.kanji-grid').innerHTML = hits.map(cell).join('');
    };
  };
  draw();
  view.addEventListener('click', e => { const b = e.target.closest('[data-lv]'); if (b) { level = +b.dataset.lv; draw(); } });
}

async function detail(view, ch, kanji) {
  const k = kanji.find(x => x.c === ch || x.t === ch);
  if (!k) { view.innerHTML = `<div class="empty">No data for ${esc(ch)}. <a href="#/kanji">Back</a></div>`; return; }
  ch = k.c;
  const card = [...col.cards.values()].find(c => { const n = get('notes', c.nid); return n?.mid === 'nt-kanji' && n.fields.Hanzi === ch && c.ord === 0; });
  const known = new Set(kanji.map(x => x.c));
  const link = c => known.has(c) ? `<a href="#/kanji/${c}">${c}</a>` : esc(c);
  const et = k.et ? `<tr><td>Origin</td><td>${esc(ET[k.et[0]] || k.et[0])}${k.et[1] ? `<div class="small">${esc(k.et[1])}</div>` : ''}${k.et[2] ? `<div class="small">Sound: <span class="jpf">${link(k.et[2])}</span>${k.et[3] ? ` · Meaning: <span class="jpf">${link(k.et[3])}</span>` : ''}</div>` : ''}</td></tr>` : '';
  view.innerHTML = `<a href="#/kanji?lv=${k.j || 1}">← Hanzi</a>
    <div class="split" style="margin-top:10px"><div class="card" style="text-align:center"><div class="anim"></div><div class="row" style="justify-content:center"><button class="btn sm" data-replay>Replay strokes</button><button class="btn sm" data-tts="${esc(ch)}">🔊</button></div></div>
    <div class="card"><div class="spread"><span class="big-jp" style="font-size:80px">${ch}</span><div class="row">${levelPill(k.j)}${k.f ? `<span class="pill">Freq #${k.f}</span>` : ''}</div></div>
      <div class="meaning"><b>${esc(k.m.join('; '))}</b></div>
      <table class="field-tbl" style="margin:10px 0"><tr><td>Pinyin</td><td class="jpf" style="font-size:20px">${k.on.map(p => `<b class="t${'āēīōūǖ'.split('').some(c => p.includes(c)) ? 1 : /[áéíóúǘ]/.test(p) ? 2 : /[ǎěǐǒǔǚ]/.test(p) ? 3 : /[àèìòùǜ]/.test(p) ? 4 : 5}">${esc(p)}</b>`).join(', ') || '—'}</td></tr>
      ${k.t ? `<tr><td>Traditional</td><td class="jpf" style="font-size:26px">${esc(k.t)}</td></tr>` : ''}<tr><td>Strokes</td><td>${k.s}</td></tr>
      ${k.rad ? `<tr><td>Radical</td><td class="jpf">${link(k.rad)}</td></tr>` : ''}
      ${k.cp?.length ? `<tr><td>Components</td><td class="jpf">${k.cp.map(link).join(' + ')}</td></tr>` : ''}${et}</table>
      <div class="small muted">${card ? `Flashcard: ${card.type === 0 ? 'not started yet' : `interval ${card.ivl}d, ${card.reps} reviews`}` : ''}</div></div></div>
    <div class="split"><div><h2>Write it</h2><div class="card" style="text-align:center"><div class="dq"></div><button class="btn sm" data-again>Try again</button></div></div>
    <div><h2>Words</h2><div class="card words"><div class="muted">Loading…</div></div></div></div>
    <h2>Example sentences</h2><div class="card exs"><div class="muted">Loading…</div></div>`;
  let ctl; animateStrokes(view.querySelector('.anim'), ch).then(c => ctl = c);
  view.querySelector('[data-replay]').onclick = () => ctl?.replay();
  const dq = () => drawQuiz(view.querySelector('.dq'), ch, { onDone: r => toast(r.mistakes ? `${r.mistakes} mistakes` : 'Perfect!') });
  dq(); view.querySelector('[data-again]').onclick = dq;
  const entries = k.v.length ? await byIds(k.v) : [];
  entries.sort((a, b) => (a.jlpt || 9) - (b.jlpt || 9) || b.common - a.common);
  view.querySelector('.words').innerHTML = entries.length ? entries.map(e => entryHtml(e, { compact: true, mine: true })).join('') : '<div class="muted">No common words</div>';
  const ur = await fetchJSON('data/urdu.json');
  const ex = (await fetchJSON('data/examples.json')).filter(e => e[0].includes(ch)).sort((a, b) => a[4] - b[4] || a[0].length - b[0].length).slice(0, 6);
  view.querySelector('.exs').innerHTML = ex.length ? ex.map(e => `<div style="margin-bottom:10px" data-sentence="${esc(e[0])}"><span class="jp sent-jp" style="font-size:19px">${esc(e[0])}</span> <button class="audio-btn" data-tts="${esc(e[0])}">🔊</button><div class="muted small">${esc(e[1])}</div>${ur[e[0]] ? `<div class="ur" lang="ur" dir="rtl">${esc(ur[e[0]])}</div>` : ''}</div>`).join('') : '<div class="muted">No examples</div>';
  const { furiganize } = await import('../lang.js'); furiganize(view);
}
