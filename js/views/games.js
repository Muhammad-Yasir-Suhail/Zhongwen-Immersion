// "Learn like you play": quick games built on the app's real data (HSK hanzi, vocabulary and
// example sentences). Every game earns XP, counts for the daily quest, and feeds weak spots.
import { LEVELS, lvName } from '../levels.js';
import { kv, setKv } from '../store.js';
import { esc, fetchJSON, shuffle, sample } from '../util.js';
import { loadTokenizer, tokenize, speak, stopSpeaking, furiganize } from '../lang.js';
import { gain, count, award } from '../game.js';
import { recordMiss, recordHit, logResult } from '../mastery.js';
import { fox } from '../mascot.js';
import { track } from '../main.js';

const GAMES = [
  { id: 'match', icon: '🀄', name: 'Match pairs', desc: 'Pair each character with its meaning before the clock runs out.', color: '#ffd8c7' },
  { id: 'ear', icon: '👂', name: 'Ear training', desc: 'Hear a word, pick its meaning. Build a combo streak.', color: '#d4e6f7' },
  { id: 'particle', icon: '🧩', name: 'Measure-word pop', desc: 'Real sentences with a missing measure word: 个, 本, 张, 杯, 只…', color: '#e3dcf5' },
  { id: 'rush', icon: '⚡', name: 'Hanzi rush', desc: '60 seconds. Pick the right pinyin (with tone!) as fast as you can.', color: '#fff0bf' },
];
const level = () => kv('gameLevel', 1);
const best = id => kv('gameBest', {})[`${id}:${level()}`] || 0;
function saveBest(id, score) { const b = kv('gameBest', {}); const k = `${id}:${level()}`; if (score > (b[k] || 0)) { b[k] = score; setKv('gameBest', b); return true; } return false; }

let data = null;
async function load() {
  if (data) return data;
  const [kanji, vocab, vex] = await Promise.all([fetchJSON('data/kanji.json'), fetchJSON('data/vocab.json'), fetchJSON('data/vocab-examples.json')]);
  data = { kanji: kanji.filter(k => k.j), vocab: vocab.filter(v => v[3]), vex };
  return data;
}
const gloss = m => String(m).split(/\s*[;/]\s*/)[0].replace(/\(.*?\)/g, '').trim();

export async function render(view, params) {
  track('games');
  const g = params.path[0] && GAMES.find(x => x.id === params.path[0]);
  if (g) { view.innerHTML = `<div class="boot">Loading…</div>`; await load(); return play(view, g); }
  view.innerHTML = `
    <div class="page-hero">
      <div><div class="eyebrow"><span>Games</span><span>Learn like you play</span></div>
        <h1>Learn like you play</h1>
        <p class="sub">Two-minute games that drill what you are learning. Every round earns XP and quietly feeds your weak-spot reviews.</p>
        <div class="tabs level-tabs">${LEVELS.map(l => `<button class="${l === level() ? 'on' : ''}" data-lv="${l}">${lvName(l)}</button>`).join('')}</div></div>
      <div class="page-hero-art">${fox('cheer', 150)}</div>
    </div>
    <div class="game-grid">${GAMES.map(x => `<a class="game-card" href="#/games/${x.id}">
      <div class="game-icon" style="background:${x.color}">${x.icon}</div>
      <div><b>${x.name}</b><div class="small muted">${x.desc}</div><div class="small" style="margin-top:6px">Best (${lvName(level())}): <b>${best(x.id)}</b></div></div>
      <span class="btn primary sm">Play</span></a>`).join('')}</div>`;
  view.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { setKv('gameLevel', +b.dataset.lv); render(view, params); });
}

function frame(view, g, inner) {
  view.innerHTML = `<a class="back-link" href="#/games">← Games</a>
    <div class="game-stage card"><div class="spread game-hud"><b>${g.icon} ${g.name} <span class="pill n${level()}">${lvName(level())}</span></b><div class="hud"></div></div><div class="game-area"></div></div>`;
  return view.querySelector('.game-area');
}
function finish(view, g, { score, mistakes = 0, xp, detail = '' }) {
  const record = saveBest(g.id, score);
  count('game'); award('game1'); if (mistakes === 0 && score > 0) award('perfect');
  gain(xp, 'game');
  view.querySelector('.game-area').innerHTML = `<div class="celebrate">${fox(score > 0 ? 'cheer' : 'think', 140)}
    <h2>${score} point${score === 1 ? '' : 's'}${record ? ' · new best!' : ''}</h2><p class="muted">${detail} +${xp} XP</p>
    <div class="row" style="justify-content:center"><button class="btn primary lg" data-again>Play again</button><a class="btn lg" href="#/games">All games</a></div></div>`;
  view.querySelector('[data-again]').onclick = () => play(view, g);
}

function play(view, g) {
  stopSpeaking();
  return ({ match, ear, particle, rush })[g.id](view, g);
}

// ---------- Match pairs ----------
function match(view, g) {
  const area = frame(view, g); const hud = view.querySelector('.hud');
  const pool = shuffle(data.kanji.filter(k => k.j === level() && k.m?.length)).slice(0, 6);
  const cards = shuffle([...pool.map(k => ({ id: k.c, face: k.c, jp: true })), ...pool.map(k => ({ id: k.c, face: gloss(k.m[0]) }))]);
  let sel = null, found = 0, mistakes = 0; const t0 = Date.now(); let limit = 75;
  area.innerHTML = `<p class="small muted center">Tap a character, then its meaning.</p><div class="match-grid">${cards.map((c, i) => `<button class="match-tile ${c.jp ? 'jpk' : ''}" data-i="${i}">${esc(c.face)}</button>`).join('')}</div>`;
  const tick = setInterval(() => { const left = limit - Math.floor((Date.now() - t0) / 1000); hud.innerHTML = `⏱ ${Math.max(0, left)}s · ✓ ${found}/6 · ✗ ${mistakes}`; if (left <= 0) end(); }, 250);
  const end = () => { clearInterval(tick); const secs = Math.round((Date.now() - t0) / 1000); finish(view, g, { score: Math.max(0, found * 10 + Math.max(0, limit - secs) - mistakes * 3), mistakes, xp: 8 + found * 2, detail: `${found}/6 pairs in ${secs}s, ${mistakes} mistake${mistakes === 1 ? '' : 's'}.` }); };
  area.querySelectorAll('.match-tile').forEach(b => b.onclick = () => {
    const c = cards[+b.dataset.i]; if (b.classList.contains('gone')) return;
    if (!sel) { sel = b; b.classList.add('sel'); if (c.jp) speak(c.face); return; }
    if (sel === b) { b.classList.remove('sel'); sel = null; return; }
    const a = cards[+sel.dataset.i];
    if (a.id === c.id && a.jp !== c.jp) { sel.classList.add('gone'); b.classList.add('gone'); found++; recordHit('kanji', c.id, 'game'); if (found === 6) end(); }
    else { mistakes++; recordMiss('kanji', a.jp ? a.id : c.jp ? c.id : a.id, { source: 'game', weight: .5 }); b.classList.add('shake'); sel.classList.add('shake'); const s = sel; setTimeout(() => { b.classList.remove('shake'); s.classList.remove('shake'); }, 400); }
    sel.classList.remove('sel'); sel = null;
  });
  return () => clearInterval(tick);
}

// ---------- Ear training ----------
function ear(view, g) {
  const area = frame(view, g); const hud = view.querySelector('.hud');
  const words = shuffle(data.vocab.filter(v => v[4] === level())).slice(0, 10);
  let i = 0, score = 0, combo = 0, mistakes = 0;
  const round = () => {
    if (i >= words.length) { logResult('listening', 100 * (words.length - mistakes) / words.length); finish(view, g, { score, mistakes, xp: 8 + (words.length - mistakes) * 2, detail: `${words.length - mistakes}/${words.length} correct.` }); return; }
    const w = words[i]; const opts = shuffle([w, ...shuffle(data.vocab.filter(v => v[4] === level() && v !== w)).slice(0, 3)]);
    hud.innerHTML = `${i + 1}/${words.length} · ${score} pts${combo > 1 ? ` · 🔥×${combo}` : ''}`;
    area.innerHTML = `<div class="quiz-q"><div class="q-label">What did you hear?</div><button class="audio-btn big" data-hear>🔊</button></div>
      <div class="choices">${opts.map(o => `<button class="choice en" data-s="${o[0]}">${esc(gloss(o[3]))}</button>`).join('')}</div><div class="reveal-word"></div>`;
    const hear = () => speak(w[1] || w[2]); area.querySelector('[data-hear]').onclick = hear; setTimeout(hear, 250);
    area.querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
      const ok = +b.dataset.s === w[0];
      area.querySelectorAll('[data-s]').forEach(x => { x.disabled = true; if (+x.dataset.s === w[0]) x.classList.add('right'); });
      if (ok) { combo++; score += 10 * Math.min(combo, 5); recordHit('word', w[1] || w[2], 'game'); } else { combo = 0; mistakes++; b.classList.add('wrong'); recordMiss('word', w[1] || w[2], { source: 'game', weight: .6 }); }
      area.querySelector('.reveal-word').innerHTML = `<span class="jpf">${esc(w[1] || w[2])}</span> <span class="muted">(${esc(w[2])})</span>`;
      setTimeout(() => { i++; round(); }, ok ? 900 : 1800);
    });
  };
  round();
}

// ---------- Measure-word pop ----------
const PARTICLES = ['个', '本', '张', '杯', '只', '件', '条', '位', '辆', '双', '家', '次', '块', '口', '节', '首', '瓶', '碗', '封', '台', '座', '棵', '支', '把'];
const MW_RE = new RegExp(`([一二两三四五六七八九十几这那每哪半0-9])(${PARTICLES.join('|')})`);
async function particle(view, g) {
  const area = frame(view, g); const hud = view.querySelector('.hud');
  area.innerHTML = '<div class="boot">Preparing sentences…</div>';
  await loadTokenizer();
  const seqs = new Set(data.vocab.filter(v => v[4] <= Math.max(2, level())).map(v => String(v[0])));
  let pool = shuffle(Object.entries(data.vex).filter(([s, e]) => seqs.has(s) && e[0].length <= 24 && MW_RE.test(e[0])));
  if (pool.length < 8) pool = shuffle(Object.entries(data.vex).filter(([, e]) => e[0].length <= 24 && MW_RE.test(e[0])));
  pool = pool.slice(0, 60);
  const qs = [];
  for (const [, [jp, en]] of pool) {
    if (qs.length >= 8) break;
    const m = jp.match(MW_RE); if (!m) continue;
    const at = m.index + m[1].length; const ans = m[2];
    // 个 is the general measure word and often acceptable, so never offer it as a wrong answer
    const wrong = PARTICLES.filter(p => p !== ans && p !== '个');
    qs.push({ before: jp.slice(0, at), after: jp.slice(at + 1), ans, en, full: jp, options: shuffle([ans, ...shuffle(wrong).slice(0, 3)]) });
  }
  let i = 0, right = 0;
  const round = () => {
    if (i >= qs.length) { logResult('reading', 100 * right / Math.max(1, qs.length)); finish(view, g, { score: right * 10, mistakes: qs.length - right, xp: 8 + right * 2, detail: `${right}/${qs.length} measure words right.` }); return; }
    const q = qs[i]; hud.innerHTML = `${i + 1}/${qs.length} · ✓ ${right}`;
    area.innerHTML = `<div class="quiz-q"><div class="q-label">Which measure word fits?</div>
      <div class="q-jp particle-sent"><span class="jpf">${esc(q.before)}</span><span class="gap">？</span><span class="jpf">${esc(q.after)}</span></div><div class="small muted">${esc(q.en)}</div></div>
      <div class="choices particles">${q.options.map(o => `<button class="choice big-jp-choice" data-o="${o}">${o}</button>`).join('')}</div>`;
    furiganize(area.querySelector('.quiz-q'));
    area.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
      const ok = b.dataset.o === q.ans; if (ok) right++; else b.classList.add('wrong');
      area.querySelectorAll('[data-o]').forEach(x => { x.disabled = true; if (x.dataset.o === q.ans) x.classList.add('right'); });
      area.querySelector('.gap').textContent = q.ans; area.querySelector('.gap').classList.add(ok ? 'ok' : 'bad');
      speak(q.full);
      setTimeout(() => { i++; round(); }, ok ? 1300 : 2200);
    });
  };
  round();
}

// ---------- Hanzi rush ----------
function rush(view, g) {
  const area = frame(view, g); const hud = view.querySelector('.hud');
  const pool = data.kanji.filter(k => k.j === level() && k.on?.length);
  const reading = k => k.on?.[0] || '';
  let score = 0, mistakes = 0, n = 0; const end = Date.now() + 60000; let timer;
  const round = () => {
    const k = sample(pool); const ans = reading(k);
    const opts = shuffle([ans, ...shuffle([...new Set(pool.map(reading).filter(r => r && r !== ans))]).slice(0, 3)]);
    area.innerHTML = `<div class="rush-kanji jpf">${esc(k.c)}</div><div class="small muted center">${esc((k.m || []).slice(0, 2).join(', '))}</div>
      <div class="choices">${opts.map(o => `<button class="choice big-jp-choice" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
    area.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
      n++;
      if (b.dataset.o === ans) { score++; recordHit('kanji', k.c, 'game'); round(); }
      else { mistakes++; recordMiss('kanji', k.c, { source: 'game', weight: .5 }); b.classList.add('wrong'); area.querySelectorAll('[data-o]').forEach(x => { x.disabled = true; if (x.dataset.o === ans) x.classList.add('right'); }); setTimeout(round, 900); }
    });
  };
  timer = setInterval(() => { const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)); hud.innerHTML = `⏱ ${left}s · ⚡ ${score}`; if (left <= 0) { clearInterval(timer); finish(view, g, { score, mistakes, xp: 8 + score * 2, detail: `${score} right out of ${n}.` }); } }, 200);
  round();
  return () => clearInterval(timer);
}
