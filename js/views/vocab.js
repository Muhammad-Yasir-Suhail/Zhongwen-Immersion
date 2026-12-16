// HSK vocabulary lists with status, search and quick quiz
import { LEVELS, lvName } from '../levels.js';
import { col, get } from '../store.js';
import { esc, fetchJSON, shuffle, pick, sample } from '../util.js';
import { rubyHtml, speak, furiganaHtml, loadTokenizer, plain, toTrad } from '../lang.js';
import { track } from '../main.js';
import { deckByName } from '../sched.js';
import { mcq } from './common.js';
import { recordMiss, recordHit, logResult } from '../mastery.js';

export async function render(view, params) {
  track('vocab');
  const [vocab, vex, ur] = await Promise.all([fetchJSON('data/vocab.json'), fetchJSON('data/vocab-examples.json'), fetchJSON('data/urdu.json'), loadTokenizer()]);
  exData = { vex, ur };
  let level = +params.lv || 1, q = '', mode = 'list', show = 200;
  const status = new Map();
  for (const c of col.cards.values()) { if (c.ord !== 0) continue; const n = get('notes', c.nid); if (n?.mid === 'nt-vocab') status.set(n.fields.Word + '|' + n.fields.Reading, c.type === 0 ? 0 : c.ivl >= 21 ? 2 : 1); }
  const draw = () => {
    const qp = plain(q.toLowerCase()).replace(/[\s\d]/g, '');
    const list = vocab.filter(v => v[4] === level && (!q || v[1].includes(q) || v[6]?.includes(q) || (qp && plain(v[2]).replace(/\s/g, '').startsWith(qp)) || v[3].toLowerCase().includes(q.toLowerCase())));
    const known = list.filter(v => status.get((v[1] || v[2]) + '|' + v[2]) === 2).length;
    const deck = deckByName(`中文::${lvName(level)}::2 Vocabulary`);
    view.innerHTML = `<div class="spread"><div><h1>Vocabulary</h1><p class="sub">The official HSK 3.0 word lists (${vocab.length.toLocaleString()} words). Search by hanzi, pinyin or English. ${known} of ${list.length} ${lvName(level)} words known.</p></div>
      <div class="row"><input type="search" class="vs" placeholder="Filter…" value="${esc(q)}">${deck ? `<a class="btn primary" href="#/review?deck=${deck.id}">Study ${lvName(level)} vocab</a>` : ''}</div></div>
      <div class="tabs">${LEVELS.map(l => `<button data-lv="${l}" class="${l === level ? 'on' : ''}">${lvName(l)}</button>`).join('')}<span style="flex:1"></span><button data-m="list" class="${mode === 'list' ? 'on' : ''}">List</button><button data-m="quiz" class="${mode === 'quiz' ? 'on' : ''}">Quick quiz</button></div>
      <div class="vbody"></div>`;
    const body = view.querySelector('.vbody');
    if (mode === 'quiz') return quiz(body, vocab.filter(v => v[4] === level));
    body.innerHTML = `<div class="card flat" style="padding:0"><table class="tbl"><thead><tr><th>Word</th><th>Meaning</th><th></th></tr></thead><tbody>${list.slice(0, show).map(v => {
      const st = status.get((v[1] || v[2]) + '|' + v[2]);
      return `<tr><td class="jpf" style="font-size:20px;white-space:nowrap"><a href="#/dictionary?q=${encodeURIComponent(v[1] || v[2])}" style="color:inherit;text-decoration:none">${rubyHtml(v[1], v[2])}</a></td><td>${esc(v[3])}<div class="small muted">${esc(v[5] || '')}</div>${exampleBlock(v[0])}</td><td style="white-space:nowrap"><button class="audio-btn" data-tts="${esc(v[1])}">🔊</button> ${st === 2 ? '<span class="pill" style="color:var(--green)">known</span>' : st === 1 ? '<span class="pill" style="color:var(--blue)">learning</span>' : ''}</td></tr>`;
    }).join('')}</tbody></table>${list.length > show ? `<div style="padding:12px"><button class="btn sm" data-more>Show more (${list.length - show})</button></div>` : ''}</div>`;
  };
  draw();
  view.addEventListener('click', e => {
    const b = e.target.closest('[data-lv]'); if (b) { level = +b.dataset.lv; show = 200; draw(); }
    const m = e.target.closest('[data-m]'); if (m) { mode = m.dataset.m; draw(); }
    if (e.target.closest('[data-more]')) { show += 500; draw(); }
  });
  view.addEventListener('change', e => { if (e.target.matches('.vs')) { q = e.target.value.trim(); draw(); } });
}

function quiz(body, pool) {
  let score = 0, n = 0;
  const next = () => {
    const type = sample(['meaning', 'reading', 'listen']);
    const v = sample(pool);
    const others = pick(pool.filter(x => x[2] !== v[2] && x[3] !== v[3]), 3);
    const opts = shuffle([v, ...others]);
    const label = x => type === 'meaning' ? x[3].split(';')[0] : type === 'reading' ? x[2] : toTrad(x[1]);
    const prompt = type === 'meaning' ? `<div class="hint-line">What does this mean?</div><div class="big-jp" style="text-align:center">${esc(toTrad(v[1]))}</div>`
      : type === 'reading' ? `<div class="hint-line">Which pinyin?</div><div class="big-jp" style="text-align:center">${esc(toTrad(v[1]))}</div>`
      : `<div class="hint-line">Listen — which word?</div><div style="text-align:center"><button class="audio-btn big" data-tts="${esc(v[1])}">🔊</button></div>`;
    const item = { prompt, choices: opts.map(x => esc(label(x))), answer: opts.indexOf(v), explain: `<b class="jpf">${esc(toTrad(v[1]))}</b> (${esc(v[2])}) — ${esc(v[3].split(';')[0])}${exampleBlock(v[0])}` };
    if (type === 'listen') speak(v[1]);
    body.innerHTML = `<div class="spread"><span class="muted small">Mixed meaning / reading / listening</span><b>${score} / ${n}</b></div><div class="card qz" style="max-width:640px;margin:12px auto"></div>`;
    mcq(body.querySelector('.qz'), item, ok => { n++; if (ok) score++; ok ? recordHit('word', v[1] || v[2], 'vocab quiz') : recordMiss('word', v[1] || v[2], { source: 'vocab quiz' }); if (type !== 'listen') speak(v[1]); setTimeout(next, ok ? 2500 : 4500); });
  };
  next();
}

// Example sentence with pinyin, audio, English and Urdu for a vocabulary word
let exData = { vex: {}, ur: {} };
export function exampleBlock(seq) {
  const s = exData.vex[seq]; if (!s) return '';
  const u = exData.ur[s[0]];
  return `<div class="ex-block" data-sentence="${esc(s[0])}"><span class="jpf">${furiganaHtml(s[0])}</span> <button class="audio-btn" style="width:28px;height:28px;font-size:12px" data-tts="${esc(s[0])}">🔊</button><div class="muted en">${esc(s[1])}</div>${u ? `<div class="ur" lang="ur" dir="rtl">${esc(u)}</div>` : ''}</div>`;
}
