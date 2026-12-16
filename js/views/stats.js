// Statistics: today, forecast, review history, heatmap, retention, card states, intervals, hours, skill time.
import { col, get, all } from '../store.js';
import { esc, fmtDuration, fmtIvl } from '../util.js';
import { today, dayOf, subtreeIds, deckByName, cardR } from '../sched.js';

export async function render(view, params) {
  const decks = all('decks').filter(d => !d.dyn).sort((a, b) => a.name.localeCompare(b.name));
  const root = deckByName('中文');
  let did = +params.deck || 0;
  const draw = () => {
    const ids = did ? subtreeIds(did) : null;
    const cards = [...col.cards.values()].filter(c => !ids || ids.has(c.odid || c.did));
    const cardIds = new Set(cards.map(c => c.id));
    const logs = [...col.revlog.values()].filter(r => !ids || cardIds.has(r.cid));
    const t = today();
    // today
    const todays = logs.filter(r => dayOf(r.id) === t);
    const todayTime = todays.reduce((a, r) => a + (r.time || 0), 0);
    const todayAgain = todays.filter(r => r.ease === 1).length;
    // per day counts
    const byDay = new Map(); for (const r of logs) { const d = dayOf(r.id); const x = byDay.get(d) || { n: 0, l: 0, ms: 0 }; x.n++; if (r.wasNew) x.l++; x.ms += r.time || 0; byDay.set(d, x); }
    const days30 = Array.from({ length: 30 }, (_, i) => t - 29 + i);
    const max30 = Math.max(1, ...days30.map(d => byDay.get(d)?.n || 0));
    // forecast
    const fc = new Array(31).fill(0); for (const c of cards) if (c.queue === 2) { const k = Math.max(0, c.due - t); if (k <= 30) fc[k]++; }
    const maxFc = Math.max(1, ...fc);
    // states
    let nNew = 0, nLearn = 0, nYoung = 0, nMature = 0, nSusp = 0;
    for (const c of cards) { if (c.queue === -1) nSusp++; else if (c.type === 0) nNew++; else if (c.type === 1 || c.type === 3) nLearn++; else if (c.ivl < 21) nYoung++; else nMature++; }
    const total = cards.length || 1;
    // retention (true retention on review cards, last 30 days)
    const rev30 = logs.filter(r => r.type === 1 && dayOf(r.id) > t - 30);
    const ret = rev30.length ? Math.round(100 * rev30.filter(r => r.ease > 1).length / rev30.length) : null;
    const young = rev30.filter(r => (r.lastIvl || 0) < 21), mature = rev30.filter(r => (r.lastIvl || 0) >= 21);
    const pct = a => a.length ? Math.round(100 * a.filter(r => r.ease > 1).length / a.length) + '%' : '—';
    // streak
    let streak = 0; for (let d = t; byDay.has(d) || d === t; d--) { if (byDay.has(d)) streak++; else if (d !== t) break; if (d < t - 3650) break; }
    // intervals histogram
    const ivBuckets = [[1, '1d'], [3, '≤3d'], [7, '≤1w'], [14, '≤2w'], [30, '≤1mo'], [90, '≤3mo'], [180, '≤6mo'], [365, '≤1y'], [1e9, '>1y']];
    const ivCounts = ivBuckets.map(() => 0); for (const c of cards) if (c.type === 2) ivCounts[ivBuckets.findIndex(b => c.ivl <= b[0])]++;
    const maxIv = Math.max(1, ...ivCounts);
    // hours
    const hours = new Array(24).fill(0).map(() => ({ n: 0, ok: 0 })); for (const r of logs) { const h = new Date(r.id).getHours(); hours[h].n++; if (r.ease > 1) hours[h].ok++; }
    const maxH = Math.max(1, ...hours.map(h => h.n));
    // answer buttons
    const btn = [0, 0, 0, 0]; for (const r of logs) btn[r.ease - 1]++;
    // heatmap 52 weeks
    const start = t - 364 - ((new Date().getDay() + 6) % 7);
    let heat = ''; for (let d = start; d <= t; d++) { const n = byDay.get(d)?.n || 0; const l = n === 0 ? '' : n < 20 ? 'l1' : n < 60 ? 'l2' : n < 150 ? 'l3' : 'l4'; heat += `<i class="${l}" title="${n} reviews"></i>`; }
    // difficulty / retrievability
    const avgR = cards.filter(c => c.type === 2).map(cardR); const meanR = avgR.length ? Math.round(100 * avgR.reduce((a, b) => a + b, 0) / avgR.length) : null;
    // skill time (activity log)
    const act = all('activity'); const actBy = {}; for (const a of act) actBy[a.module] = (actBy[a.module] || 0) + a.ms;
    const actWeek = {}; for (const a of act) if (a.day > t - 7) actWeek[a.module] = (actWeek[a.module] || 0) + a.ms;
    const totalImm = actBy.immersion || 0;

    view.innerHTML = `<div class="spread"><div><h1>Statistics</h1><p class="sub">Your memory, your habits, your progress.</p></div>
      <select class="deck-sel"><option value="0">Whole collection</option>${decks.map(d => `<option value="${d.id}" ${d.id === did ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div class="grid">
        <div class="card"><h3>Today</h3><div class="stat-big">${todays.length}</div><div class="muted small">cards studied in ${fmtDuration(todayTime)} · ${todayAgain} again${todays.length ? ` (${Math.round(100 * (1 - todayAgain / todays.length))}% correct)` : ''}</div></div>
        <div class="card"><h3>Streak</h3><div class="stat-big">${streak} day${streak === 1 ? '' : 's'}</div><div class="muted small">${byDay.size} days studied in total</div></div>
        <div class="card"><h3>True retention (30d)</h3><div class="stat-big">${ret == null ? '—' : ret + '%'}</div><div class="muted small">young ${pct(young)} · mature ${pct(mature)} · avg. recall now ${meanR == null ? '—' : meanR + '%'}</div></div>
        <div class="card"><h3>Immersion time</h3><div class="stat-big">${fmtDuration(totalImm)}</div><div class="muted small">total watched/listened in the player</div></div>
      </div>
      <h2>Card states</h2><div class="card"><div class="bar" style="height:16px;display:flex">${[[nMature, 'var(--green)'], [nYoung, 'var(--blue)'], [nLearn, 'var(--red)'], [nNew, 'var(--line)'], [nSusp, 'var(--amber)']].map(([n, c]) => `<span style="width:${n / total * 100}%;background:${c};border-radius:0"></span>`).join('')}</div>
        <div class="legend" style="margin-top:8px"><span><i style="background:var(--green)"></i>Mature ${nMature}</span><span><i style="background:var(--blue)"></i>Young ${nYoung}</span><span><i style="background:var(--red)"></i>Learning ${nLearn}</span><span><i style="background:var(--line)"></i>New ${nNew}</span><span><i style="background:var(--amber)"></i>Suspended ${nSusp}</span></div></div>
      <div class="split"><div><h2>Reviews — last 30 days</h2><div class="card"><div class="chart">${days30.map(d => { const x = byDay.get(d) || { n: 0, l: 0 }; return `<div class="b" style="height:${x.n / max30 * 100}%" data-t="${x.n} reviews (${x.l} new)"></div>`; }).join('')}</div></div></div>
      <div><h2>Forecast — next 30 days</h2><div class="card"><div class="chart">${fc.map((n, i) => `<div class="b alt" style="height:${n / maxFc * 100}%" data-t="${i === 0 ? 'Today' : '+' + i + 'd'}: ${n} due"></div>`).join('')}</div></div></div></div>
      <h2>Activity — past year</h2><div class="card"><div class="heat">${heat}</div></div>
      <div class="split"><div><h2>Review intervals</h2><div class="card"><div class="chart">${ivCounts.map((n, i) => `<div class="b alt" style="height:${n / maxIv * 100}%" data-t="${ivBuckets[i][1]}: ${n}"></div>`).join('')}</div><div class="legend" style="justify-content:space-between">${ivBuckets.map(b => `<span>${b[1]}</span>`).join('')}</div></div></div>
      <div><h2>Hourly breakdown</h2><div class="card"><div class="chart">${hours.map((h, i) => `<div class="b" style="height:${h.n / maxH * 100}%" data-t="${i}:00 — ${h.n} reviews, ${h.n ? Math.round(100 * h.ok / h.n) : 0}% correct"></div>`).join('')}</div><div class="legend" style="justify-content:space-between"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div></div></div></div>
      <div class="split"><div><h2>Answer buttons</h2><div class="card"><table class="tbl"><tr><th>Again</th><th>Hard</th><th>Good</th><th>Easy</th></tr><tr>${btn.map(n => `<td>${n} <span class="small muted">(${logs.length ? Math.round(100 * n / logs.length) : 0}%)</span></td>`).join('')}</tr></table></div></div>
      <div><h2>Time by skill (all time / last 7 days)</h2><div class="card"><table class="tbl">${['srs', 'immersion', 'reading', 'listening', 'speaking', 'writing', 'kana', 'kanji', 'grammar', 'vocab', 'jlpt', 'dictionary'].filter(k => actBy[k]).map(k => `<tr><td>${k === 'srs' ? 'Flashcards' : k === 'kana' ? 'Pinyin' : k === 'kanji' ? 'Hanzi' : k === 'jlpt' ? 'HSK tests' : k[0].toUpperCase() + k.slice(1)}</td><td>${fmtDuration(actBy[k])}</td><td class="muted">${fmtDuration(actWeek[k] || 0)}</td></tr>`).join('') || '<tr><td class="muted">No activity yet</td></tr>'}</table></div></div></div>`;
    view.querySelector('.deck-sel').onchange = e => { did = +e.target.value; draw(); };
  };
  draw();
}
