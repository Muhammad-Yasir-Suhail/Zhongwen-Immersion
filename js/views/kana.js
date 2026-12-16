// Pinyin & tones: syllable chart with sound, initials/finals guide, tone quizzes and tone-pair drills
import { col, get } from '../store.js';
import { esc, modal, shuffle, pick, sample, toast, fetchJSON } from '../util.js';
import { TABLE, INITIALS, FINALS, TONES, MA, SANDHI, HINTS, withTone } from '../content/kana.js';
import { speak, bindIME, tonesOf, plain, liveMarks } from '../lang.js';
import { track } from '../main.js';
import { deckByName } from '../sched.js';
import { recordMiss, recordHit } from '../mastery.js';

let charsBySyl = null; // "mǎ" → ['马', meaning]
async function loadChars() {
  if (charsBySyl) return charsBySyl;
  const kanji = await fetchJSON('data/kanji.json'); charsBySyl = new Map();
  for (const k of [...kanji].sort((a, b) => (a.f || 9999) - (b.f || 9999))) for (const py of k.on || []) { const key = py.toLowerCase(); if (!charsBySyl.has(key)) charsBySyl.set(key, [k.c, k.m[0] || '']); }
  return charsBySyl;
}
// words of 2 syllables from HSK 1–3, for tone-pair drills
let pairs = null;
async function loadPairs() {
  if (pairs) return pairs;
  const vocab = await fetchJSON('data/vocab.json');
  pairs = vocab.filter(v => v[4] <= 3 && v[1].length === 2 && v[2].split(' ').length === 2).map(v => ({ w: v[1], py: v[2], m: v[3].split(';')[0], t: tonesOf(v[2]) }));
  return pairs;
}
const TONE_CLS = t => `t${t}`;

export async function render(view, params) {
  track('kana');
  let tab = params.t || 'chart';
  const known = new Map();
  for (const c of col.cards.values()) { if (c.ord !== 0) continue; const n = get('notes', c.nid); if (n?.mid === 'nt-kana') known.set(plain(n.fields.Syllable), c.type === 0 ? '' : c.ivl >= 21 ? 'var(--green)' : 'var(--blue)'); }
  await loadChars();
  const draw = () => {
    const deck = deckByName('中文::0 Pinyin & Tones');
    view.innerHTML = `<div class="spread"><div><h1>Pinyin &amp; Tones</h1><p class="sub">The sound system of Mandarin: 21 initials, 36 finals and 4 tones (+ neutral). Learn these first — about a week of daily practice.</p></div>
      ${deck ? `<a class="btn primary" href="#/review?deck=${deck.id}">Study pinyin flashcards</a>` : ''}</div>
      <div class="tabs">${[['chart', 'Syllable chart'], ['tones', 'The 4 tones'], ['sounds', 'Initials & finals'], ['quiz', 'Tone quiz'], ['pairs', 'Tone pairs'], ['spell', 'Listen & type'], ['guide', 'Rules']].map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="kana-body"></div>`;
    const body = view.querySelector('.kana-body');
    if (tab === 'chart') {
      body.innerHTML = `<p class="small muted">Every syllable of Mandarin. Click one to hear all four tones with a real character for each. Dots: <span style="color:var(--blue)">●</span> learning <span style="color:var(--green)">●</span> known.</p>` +
        TABLE.map(([ini, list]) => `<h3>${ini ? `<b>${ini}</b> <span class="small muted">${esc(INITIALS.find(x => x[0] === ini)?.[1] || '')}</span>` : 'No initial'}</h3><div class="kana-grid py-grid">${list.map(s => `<div class="kcell" data-syl="${s}"><div class="k" style="font-size:20px">${s}</div>${known.get(s.replace(/ü/g, 'v')) ? `<span class="dot" style="background:${known.get(s.replace(/ü/g, 'v'))}"></span>` : ''}</div>`).join('')}</div>`).join('');
    } else if (tab === 'tones') tonesTab(body);
    else if (tab === 'sounds') body.innerHTML = `<div class="card"><h3>Initials (声母)</h3><div class="grid">${INITIALS.map(([i, d]) => `<div class="card flat"><div class="spread"><b style="font-size:26px">${i}</b>${charsBySyl.get(firstSyl(i)) ? `<button class="audio-btn" data-tts="${charsBySyl.get(firstSyl(i))[0]}">🔊</button>` : ''}</div><div class="small">${esc(d)}</div>${HINTS[i] ? `<div class="small muted">💡 ${esc(HINTS[i])}</div>` : ''}</div>`).join('')}</div></div>
      <div class="card"><h3>Finals (韵母)</h3><div class="grid">${FINALS.map(([f, d]) => `<div class="card flat"><b style="font-size:24px">${f}</b><div class="small">${esc(d)}</div>${HINTS[f] ? `<div class="small muted">💡 ${esc(HINTS[f])}</div>` : ''}</div>`).join('')}</div></div>`;
    else if (tab === 'quiz') toneQuiz(body);
    else if (tab === 'pairs') pairDrill(body);
    else if (tab === 'spell') spellQuiz(body);
    else body.innerHTML = guide();
  };
  draw();
  view.addEventListener('click', e => {
    const t = e.target.closest('[data-t]'); if (t) { tab = t.dataset.t; draw(); return; }
    const k = e.target.closest('.kcell[data-syl]'); if (k) sylModal(k.dataset.syl);
  });
}
const firstSyl = ini => { const row = TABLE.find(r => r[0] === ini); if (!row) return ''; for (const s of row[1]) for (const t of [1, 2, 3, 4]) { const m = withTone(s, t); if (charsBySyl.get(m)) return m; } return ''; };

function sylModal(syl) {
  const cells = [1, 2, 3, 4].map(t => { const m = withTone(syl, t); const c = charsBySyl.get(m); return `<div class="card flat ${TONE_CLS(t)}" style="text-align:center">${c ? `<div class="big-jp" style="font-size:54px">${c[0]}</div>` : '<div class="big-jp muted" style="font-size:54px">—</div>'}<div style="font-size:24px"><b class="t${t}">${m}</b></div><div class="small muted">${c ? esc(c[1]) : 'no common character'}</div>${c ? `<button class="audio-btn" data-tts="${c[0]}">🔊</button>` : ''}</div>`; }).join('');
  const m = modal(`<h2 style="margin-top:0">${syl}</h2><p class="small muted">The same syllable with each tone is a different word.</p><div class="grid" style="grid-template-columns:repeat(4,1fr)">${cells}</div>
    <div class="row" style="justify-content:center;margin-top:10px"><button class="btn sm" data-all>▶ Play all four</button></div>`, { wide: true });
  const chars = [1, 2, 3, 4].map(t => charsBySyl.get(withTone(syl, t))?.[0]).filter(Boolean);
  const playAll = () => { let i = 0; const nx = () => { if (i < chars.length && m.el.isConnected) speak(chars[i++], { onend: () => setTimeout(nx, 250) }); }; nx(); };
  m.el.querySelector('[data-all]').onclick = playAll; playAll();
}

function tonesTab(body) {
  body.innerHTML = `<div class="card"><h3>The four tones</h3><p class="small muted">Same sound, different pitch = different word. Tap each to hear it. The numbers are pitch on a 1 (low) – 5 (high) scale.</p>
    <div class="grid">${TONES.map(([t, name, d, contour]) => `<div class="card flat tone-card ${TONE_CLS(t)}"><div class="spread"><b>${name}</b>${MA[t - 1] ? `<button class="audio-btn" data-tts="${MA[t - 1][0]}">🔊</button>` : ''}</div>
      ${contour ? toneSvg(contour, t) : '<div style="height:60px;display:flex;align-items:center;justify-content:center" class="muted">• short</div>'}
      <div class="small">${esc(d)}</div><div style="font-size:22px;margin-top:6px"><span class="jpf">${MA[t - 1][0]}</span> <b class="t${t}">${MA[t - 1][1]}</b> <span class="small muted">${MA[t - 1][2]}</span></div></div>`).join('')}</div>
    <div class="notice small">Colours used everywhere in this app: <b class="t1">1st</b> · <b class="t2">2nd</b> · <b class="t3">3rd</b> · <b class="t4">4th</b> · <b class="t5">neutral</b>. Pinyin over characters is coloured by tone (turn it off in Settings).</div></div>
    <div class="card"><h3>Tone changes (变调)</h3>${SANDHI.map(([t, d, w, py]) => `<div style="margin-bottom:12px"><b>${esc(t)}</b> <button class="audio-btn" data-tts="${w}">🔊</button><div class="small">${esc(d)}</div><div class="small muted"><span class="jpf">${w}</span> ${esc(py)}</div></div>`).join('')}</div>`;
}
const toneSvg = (c, t) => { const y = d => 58 - (d - 1) * 13; const ds = [...c].map(Number); const pts = ds.map((d, i) => `${10 + i * (80 / (ds.length - 1))},${y(d)}`).join(' '); return `<svg viewBox="0 0 100 64" style="width:100%;height:64px"><line x1="0" x2="100" y1="${y(3)}" y2="${y(3)}" stroke="var(--line)" stroke-dasharray="2 3"/><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" class="t${t}"/></svg>`; };

// Hear a character → choose its tone
function toneQuiz(body) {
  let score = 0, n = 0;
  const pool = [...charsBySyl.entries()].filter(([py, c]) => tonesOf(py)[0] <= 4).slice(0, 900);
  const next = () => {
    const [py, [ch, mean]] = sample(pool); const t = tonesOf(py)[0];
    body.querySelector('.qz').innerHTML = `<div style="text-align:center"><button class="audio-btn big" data-tts="${ch}">🔊</button><p class="small muted">Which tone? (keys 1–4)</p></div><div class="choices" style="grid-template-columns:repeat(4,1fr)">${[1, 2, 3, 4].map(x => `<button class="choice t${x}" data-x="${x}" style="text-align:center;font-size:22px">${withTone(plain(py), x)}</button>`).join('')}</div><div class="res small muted" style="text-align:center"></div>`;
    speak(ch);
    const answer = x => {
      n++; const ok = +x === t; if (ok) score++; ok ? recordHit('kana', py, 'tone quiz') : recordMiss('kana', py, { source: 'tone quiz' });
      body.querySelectorAll('.choice').forEach(b => { if (+b.dataset.x === t) b.classList.add('right'); else if (b.dataset.x === String(x)) b.classList.add('wrong'); });
      body.querySelector('.res').innerHTML = `<span class="jpf" style="font-size:26px">${ch}</span> ${py} — ${esc(mean)}`;
      body.querySelector('.sc').textContent = `${score} / ${n}`; document.onkeydown = null;
      setTimeout(next, ok ? 900 : 1900);
    };
    body.querySelectorAll('.choice').forEach(b => b.onclick = () => answer(b.dataset.x));
    document.onkeydown = e => { if (/^[1-4]$/.test(e.key) && body.isConnected) answer(e.key); };
  };
  body.innerHTML = `<div class="spread"><b>Hear it, pick the tone</b><b class="sc">0 / 0</b></div><div class="card" style="max-width:560px;margin:16px auto"><div class="qz"></div></div>`;
  next();
}

// Two-syllable words: identify the tone pair (the real skill for listening)
async function pairDrill(body) {
  const list = await loadPairs(); let score = 0, n = 0;
  const next = () => {
    const it = sample(list); const right = it.t.join('-');
    const wrong = new Set(); while (wrong.size < 3) { const a = 1 + Math.floor(Math.random() * 4), b = 1 + Math.floor(Math.random() * 5); const k = `${a}-${b}`; if (k !== right) wrong.add(k); }
    const opts = shuffle([right, ...wrong]);
    body.querySelector('.qz').innerHTML = `<div style="text-align:center"><button class="audio-btn big" data-tts="${it.w}">🔊</button><p class="small muted">Which tones? (5 = neutral)</p></div><div class="choices">${opts.map(o => `<button class="choice" data-x="${o}" style="text-align:center;font-size:20px">${o.split('-').map(x => `<b class="t${x}">${x === '5' ? '·' : x}</b>`).join(' + ')}</button>`).join('')}</div><div class="res small muted" style="text-align:center"></div>`;
    speak(it.w);
    body.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      n++; const ok = b.dataset.x === right; if (ok) score++; ok ? recordHit('word', it.w, 'tone pairs') : recordMiss('word', it.w, { source: 'tone pairs', weight: 0.5 });
      body.querySelectorAll('.choice').forEach(x => { if (x.dataset.x === right) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
      body.querySelector('.res').innerHTML = `<span class="jpf" style="font-size:26px">${it.w}</span> ${it.py} — ${esc(it.m)}`;
      body.querySelector('.sc').textContent = `${score} / ${n}`; setTimeout(next, ok ? 1000 : 2200);
    });
  };
  body.innerHTML = `<div class="spread"><b>Tone pairs — HSK 1–3 words</b><b class="sc">0 / 0</b></div><div class="card" style="max-width:560px;margin:16px auto"><div class="qz"></div></div>`;
  next();
}

// Hear a word → type its pinyin with tone numbers
async function spellQuiz(body) {
  const list = await loadPairs(); let score = 0, n = 0;
  const next = () => {
    const it = sample(list);
    body.querySelector('.qz').innerHTML = `<div style="text-align:center"><button class="audio-btn big" data-tts="${it.w}">🔊</button><p class="small muted">Type the pinyin. Tone numbers turn into marks: hao3 → hǎo</p><input type="text" class="typeq" style="width:220px;font-size:20px;text-align:center" autocomplete="off"></div><div class="res" style="text-align:center;margin-top:10px"></div>`;
    speak(it.w);
    const inp = body.querySelector('.typeq'); bindIME(inp); inp.focus();
    inp.onkeydown = e => {
      if (e.key !== 'Enter') return;
      const norm = s => liveMarks(s).toLowerCase().replace(/[\s']/g, '');
      n++; const ok = norm(inp.value) === norm(it.py); if (ok) score++;
      body.querySelector('.res').innerHTML = `${ok ? '✓' : '✗'} <span class="jpf" style="font-size:26px">${it.w}</span> <b>${it.py}</b> — ${esc(it.m)}`;
      body.querySelector('.sc').textContent = `${score} / ${n}`; inp.onkeydown = null; setTimeout(next, ok ? 1100 : 2600);
    };
  };
  body.innerHTML = `<div class="spread"><b>Listen &amp; type</b><b class="sc">0 / 0</b></div><div class="card" style="max-width:560px;margin:16px auto"><div class="qz"></div></div>`;
  next();
}

const guide = () => `<div class="card"><h3>How pinyin works</h3><ul>
  <li>Every Chinese character is one syllable. A syllable = <b>initial</b> (consonant) + <b>final</b> (vowel part) + <b>tone</b>.</li>
  <li><b>Aspiration</b>, not voicing, separates b/p, d/t, g/k, z/c, zh/ch, j/q: the second of each pair has a strong puff of air.</li>
  <li><b>ü</b> is written u after j, q, x and y (ju, qu, xu, yu). After n and l it keeps its dots: nǚ (woman) vs nǔ (strive).</li>
  <li><b>i</b> after z, c, s, zh, ch, sh, r is not "ee": 是 shì, 字 zì — the vowel is a buzz that continues the consonant.</li>
  <li>Spelling changes: iou → <b>iu</b>, uei → <b>ui</b>, uen → <b>un</b> (liù, guì, lún). With no initial, i → <b>y</b> and u → <b>w</b> (yī, wǔ).</li>
  <li><b>Tone marks</b> go on a or e if present, on o in "ou", otherwise on the last vowel: hǎo, xiè, duō, guì, liù.</li>
  <li><b>Neutral tone</b> syllables are short and light and have no mark: 吗 ma, 的 de, 了 le, 们 men, and the second syllable of many words (妈妈 māma).</li>
  <li><b>儿化 (-r)</b>: in Beijing speech many words add an r sound: 哪儿 nǎr, 一点儿 yìdiǎnr.</li></ul>
  <h3>Typing Chinese</h3><p>Pinyin boxes in this app accept tone numbers: <code>ni3hao3</code> → nǐhǎo, <code>lv4</code> → lǜ. To type characters, add a Chinese (Pinyin) keyboard to your phone or computer — type <code>nihao</code> and pick 你好.</p></div>`;
