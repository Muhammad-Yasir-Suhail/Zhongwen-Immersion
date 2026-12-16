// Grammar reference + practice
import { LEVELS, lvName } from '../levels.js';
import { esc, shuffle, sample, levelPill } from '../util.js';
import { GRAMMAR, plain, blanked, targets, highlighted } from '../content/grammar.js';
import { furiganize } from '../lang.js';
import { track } from '../main.js';
import { deckByName } from '../sched.js';
import { mcq } from './common.js';
import { recordMiss, recordHit, logResult, weakItems } from '../mastery.js';
import { kv, setKv } from '../store.js';

// per-point status for the course view: new → learning (opened) → mastered (2+ right in practice); review = currently weak
const gStats = () => kv('grammarStats', {});
function bump(id, ok) { const s = gStats(); const x = s[id] || { seen: 0, hits: 0, misses: 0 }; ok == null ? x.seen++ : ok ? x.hits++ : x.misses++; s[id] = x; setKv('grammarStats', s); }
function statusOf(g, weak) { const x = gStats()[g.id]; if (weak.has(String(g.id))) return 'review'; if (!x) return 'new'; if (x.hits >= 2 && x.hits > x.misses) return 'mastered'; return 'learning'; }
const ST = { mastered: ['Mastered', 'var(--green)'], review: ['Review', 'var(--accent)'], learning: ['Learning', 'var(--amber)'], new: ['New', 'var(--line)'] };
function courseCard(level) {
  const pts = GRAMMAR.filter(g => g.lv === level); const weak = new Set(weakItems().filter(w => w.kind === 'grammar').map(w => String(w.key)));
  const c = { mastered: 0, review: 0, learning: 0, new: 0 }; for (const g of pts) c[statusOf(g, weak)]++;
  const started = pts.length - c.new; const pct = Math.round(100 * c.mastered / pts.length);
  let acc = 0; const stops = ['mastered', 'review', 'learning'].map(k => { const a = acc; acc += 100 * c[k] / pts.length; return `${ST[k][1]} ${a}% ${acc}%`; }).join(', ');
  return `<div class="card g-course"><div class="g-ring" style="background:conic-gradient(${stops}, var(--panel2) ${acc}% 100%)"><div><b>${started}</b><small>started</small></div></div>
    <div class="grow"><div class="spread small"><span>${c.mastered} / ${pts.length} points mastered</span><b>${pct}%</b></div><div class="bar"><span style="width:${pct}%"></span></div>
      <div class="g-legend">${Object.entries(ST).map(([k, [n, col]]) => `<span><i style="background:${col}"></i>${n} <b>${c[k]}</b></span>`).join('')}</div>
      <button class="btn primary" data-m="quiz">Test yourself</button></div></div>`;
}


export async function render(view, params) {
  track('grammar');
  let level = +params.lv || 1, mode = 'list', q = '';
  const draw = () => {
    const list = GRAMMAR.filter(g => g.lv === level && (!q || (g.p + g.m).toLowerCase().includes(q.toLowerCase())));
    const deck = deckByName(`中文::${lvName(level)}::3 Grammar`);
    view.innerHTML = `<div class="spread"><div><h1>Grammar</h1><p class="sub">${GRAMMAR.length} core HSK grammar points with explanations and example sentences in Chinese, English and Urdu.</p></div>
      <div class="row"><input type="search" class="gs" placeholder="Filter…" value="${esc(q)}">${deck ? `<a class="btn primary" href="#/review?deck=${deck.id}">Study ${lvName(level)} grammar cards</a>` : ''}</div></div>
      <div class="tabs">${LEVELS.map(l => `<button data-lv="${l}" class="${l === level ? 'on' : ''}">${lvName(l)}</button>`).join('')}<span style="flex:1"></span><button data-m="list" class="${mode === 'list' ? 'on' : ''}">Reference</button><button data-m="quiz" class="${mode === 'quiz' ? 'on' : ''}">Practice</button></div>${mode === 'list' ? courseCard(level) : ''}<div class="gbody"></div>`;
    const body = view.querySelector('.gbody');
    if (mode === 'quiz') { quiz(body, GRAMMAR.filter(g => g.lv === level)); return; }
    const weak = new Set(weakItems().filter(w => w.kind === 'grammar').map(w => String(w.key)));
    body.innerHTML = list.map(g => `<details class="card flat g-item" data-g="${g.id}" style="margin-bottom:8px"><summary class="spread" style="cursor:pointer"><span><i class="g-dot" style="background:${ST[statusOf(g, weak)][1]}" title="${ST[statusOf(g, weak)][0]}"></i><b class="jpf" style="font-size:18px">${esc(g.p)}</b> <span class="muted">— ${esc(g.m)}</span></span><span class="g-plus">＋</span></summary>
      <table class="field-tbl" style="margin:10px 0"><tr><td>Formation</td><td class="jpf">${esc(g.f)}</td></tr><tr><td>Usage</td><td>${esc(g.e)}</td></tr></table>
      <div class="small muted" style="margin-top:6px">Example sentences</div>
      ${g.ex.map(([j, e, u]) => `<div class="ex-block" data-sentence="${esc(plain(j))}"><span class="jph sent-jp" style="font-size:20px">${highlighted(esc(j))}</span> <button class="audio-btn" data-tts="${esc(plain(j))}">🔊</button><div class="muted en">${esc(e)}</div>${u ? `<div class="ur" lang="ur" dir="rtl">${esc(u)}</div>` : ''}</div>`).join('')}</details>`).join('');
    body.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => { furiganize(d); if (d.open && !gStats()[d.dataset.g]) bump(d.dataset.g, null); }));
  };
  draw();
  view.addEventListener('click', e => {
    const b = e.target.closest('[data-lv]'); if (b) { level = +b.dataset.lv; draw(); }
    const m = e.target.closest('[data-m]'); if (m) { mode = m.dataset.m; draw(); }
  });
  view.addEventListener('change', e => { if (e.target.matches('.gs')) { q = e.target.value; draw(); } });
}

export function grammarQuestion(pool, all = GRAMMAR) {
  const g = sample(pool); const [j, e, u] = sample(g.ex);
  const ans = targets(j).join(' … ');
  const distract = shuffle([...new Set(all.filter(x => x !== g && x.lv === g.lv).flatMap(x => x.ex.map(ex => targets(ex[0]).join(' … '))))]).filter(t => t !== ans);
  const choices = shuffle([ans, ...distract.slice(0, 3)]);
  return { g, prompt: `<div class="sent-jp jp" style="font-size:22px">${esc(blanked(j))}</div><div class="muted">${esc(e)}</div>${u ? `<div class="ur" lang="ur" dir="rtl">${esc(u)}</div>` : ''}`, choices: choices.map(esc), answer: choices.indexOf(ans), explain: `<b class="jpf">${esc(g.p)}</b> — ${esc(g.m)}<br><span class="small">${esc(g.e)}</span>`, full: plain(j) };
}
function quiz(body, pool) {
  let score = 0, n = 0;
  const next = () => {
    const item = grammarQuestion(pool);
    body.innerHTML = `<div class="spread"><span class="muted small">Choose the grammar that fits the blank</span><b>${score} / ${n}</b></div><div class="card qz" style="max-width:720px;margin:12px auto"></div><div style="text-align:center"><button class="btn primary nx hidden">Next →</button></div>`;
    mcq(body.querySelector('.qz'), item, ok => { n++; if (ok) score++; bump(item.g.id, ok); ok ? recordHit('grammar', item.g.id, 'grammar quiz') : recordMiss('grammar', item.g.id, { source: 'grammar quiz', context: item.full }); body.querySelector('.nx').classList.remove('hidden'); });
    furiganize(body);
    body.querySelector('.nx').onclick = next;
  };
  next();
}
