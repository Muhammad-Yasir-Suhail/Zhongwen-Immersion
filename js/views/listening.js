// Listening: dictation, comprehension, sound discrimination, conversation listening
import { LEVELS, lvName } from '../levels.js';
import { kv, setKv } from '../store.js';
import { esc, fetchJSON, sample, shuffle, pick, diffHtml } from '../util.js';
import { speak, stopSpeaking, bindIME, readingOf, toHira, furiganaHtml, loadTokenizer, similarity } from '../lang.js';
import { track } from '../main.js';
import { mcq } from './common.js';
import { recordMiss, recordHit, logResult, missedWords } from '../mastery.js';

export async function render(view, params) {
  track('listening');
  await loadTokenizer();
  const ex = await fetchJSON('data/examples.json');
  let tab = params.tab || 'dictation', level = kv('listenLevel', 1), rate = kv('listenRate', 0.9);
  const draw = () => {
    view.innerHTML = `<h1>Listening</h1><p class="sub">Train your ear. Use the speed control: start slow, then push to natural speed (1.0) and beyond.</p>
      <div class="tabs">${[['dictation', 'Dictation'], ['comp', 'Comprehension'], ['sounds', 'Sound discrimination'], ['tips', 'Tips']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="row" style="margin-bottom:14px">${LEVELS.map(l => `<button class="btn sm ${l === level ? 'on' : ''}" data-lv="${l}">${lvName(l)}</button>`).join('')}
      <span class="small muted" style="margin-left:12px">Speed</span><input type="range" min="0.5" max="1.5" step="0.05" value="${rate}" class="rate"><b class="rv small">${rate}×</b></div><div class="lbody"></div>`;
    const body = view.querySelector('.lbody');
    view.querySelector('.rate').oninput = e => { rate = +e.target.value; setKv('listenRate', rate); view.querySelector('.rv').textContent = rate + '×'; };
    const pool = ex.filter(e => e[4] === level && e[0].length <= (level <= 2 ? 14 : level <= 4 ? 22 : 40));
    const say = t => speak(t, { rate });
    if (tab === 'dictation') dictation(body, pool, say);
    else if (tab === 'comp') comprehension(body, pool, say);
    else if (tab === 'sounds') sounds(body, say);
    else body.innerHTML = tips;
  };
  draw();
  view.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); }
    const l = e.target.closest('[data-lv]'); if (l) { level = +l.dataset.lv; setKv('listenLevel', level); draw(); }
  });
  return () => stopSpeaking();
}

function dictation(body, pool, say) {
  let score = 0, n = 0;
  const next = () => {
    const e = sample(pool);
    body.innerHTML = `<div class="card" style="max-width:760px;margin:0 auto;text-align:center"><div class="hint-line">Listen and type what you hear — pinyin (tone numbers become marks: ni3hao3 → nǐhǎo) or characters</div>
      <button class="audio-btn big" data-play>🔊</button><button class="btn sm" data-slow>🐢 slow</button>
      <div style="margin-top:14px"><input type="text" class="typein" style="width:100%" autocomplete="off"></div>
      <div class="row" style="justify-content:center;margin-top:10px"><button class="btn primary" data-check>Check (Enter)</button><button class="btn" data-skip>Show answer</button></div><div class="res" style="margin-top:14px"></div>
      <div class="small muted" style="margin-top:8px">Score ${score}/${n}</div></div>`;
    const inp = body.querySelector('.typein'); bindIME(inp); inp.focus();
    say(e[0]);
    body.querySelector('[data-play]').onclick = () => say(e[0]);
    body.querySelector('[data-slow]').onclick = () => speak(e[0], { rate: 0.6 });
    const check = (skip) => {
      const target = readingOf(e[0]).replace(/[、。！？\s]/g, '');
      const given = toHira(inp.value).replace(/[、。！？\s]/g, '');
      const givenR = readingOf(inp.value).replace(/[、。！？\s]/g, '');
      const sim = skip ? 0 : Math.max(similarity(inp.value, e[0]), given === target ? 100 : 0);
      n++; if (sim >= 90) score++; logResult('listening', sim); if (!skip) missedWords(e[0], inp.value).forEach(w => recordMiss('word', w, { source: 'dictation', context: e[0] }));
      body.querySelector('.res').innerHTML = `${skip ? '' : `<div class="score-ring ${sim >= 90 ? 'ok' : sim >= 60 ? '' : 'bad'}">${sim}%</div><div class="jpf" style="font-size:20px">${diffHtml(givenR, target)}</div>`}
        <div class="sent-jp" style="margin-top:8px" data-sentence="${esc(e[0])}">${furiganaHtml(e[0])}</div><div class="muted">${esc(e[1])}</div><button class="btn primary" data-next style="margin-top:10px">Next →</button>`;
      body.querySelector('[data-next]').onclick = next; body.querySelector('[data-next]').focus();
    };
    body.querySelector('[data-check]').onclick = () => check(false);
    body.querySelector('[data-skip]').onclick = () => check(true);
    inp.onkeydown = ev => { if (ev.key === 'Enter') check(false); };
  };
  next();
}

function comprehension(body, pool, say) {
  let score = 0, n = 0;
  const next = () => {
    const e = sample(pool); const others = pick(pool.filter(x => x !== e), 3);
    const opts = shuffle([e, ...others]);
    body.innerHTML = `<div class="spread"><span class="muted small">Listen (text hidden) and choose the meaning</span><b>${score}/${n}</b></div><div class="card qz" style="max-width:760px;margin:12px auto"></div><div style="text-align:center"><button class="btn primary nx hidden">Next →</button></div>`;
    mcq(body.querySelector('.qz'), { prompt: `<div style="text-align:center"><button class="audio-btn big" data-again>🔊</button></div>`, choices: opts.map(o => esc(o[1])), answer: opts.indexOf(e) }, ok => {
      n++; if (ok) score++; logResult('listening', ok ? 100 : 0); if (!ok) recordMiss('word', e[3], { source: 'listening', context: e[0] });
      body.querySelector('.mcq-after').innerHTML = `<div class="sent-jp" data-sentence="${esc(e[0])}">${furiganaHtml(e[0])}</div>`;
      body.querySelector('.nx').classList.remove('hidden');
    });
    body.querySelector('[data-again]').onclick = () => say(e[0]);
    body.querySelector('.nx').onclick = next;
    say(e[0]);
  };
  next();
}

// Minimal pairs: tones (mā/mǎ), retroflex vs flat (sh/s, zh/z), aspirated vs plain (p/b, t/d, q/j), -n vs -ng, ü vs u
const PAIRS = [['买', '卖'], ['妈', '马'], ['汤', '糖'], ['书', '树'], ['问', '吻'], ['水饺', '睡觉'], ['汤', '躺'], ['烟', '眼'], ['是', '四'], ['山', '三'], ['找', '早'], ['吃', '次'], ['知道', '资料'], ['怕', '爸'], ['他', '大'], ['七', '鸡'], ['兔', '读'], ['看', '干'], ['人', '仍'], ['新', '星'], ['饭', '放'], ['金', '京'], ['去', '路'], ['女', '努'], ['鱼', '如'], ['十', '四十'], ['请问', '亲吻'], ['数学', '树下'], ['老师', '老是'], ['汉语', '韩语'], ['北京', '背景'], ['同志', '通知']];
function sounds(body, say) {
  let score = 0, n = 0;
  const next = () => {
    const pair = sample(PAIRS); const target = sample(pair);
    body.innerHTML = `<div class="card" style="max-width:520px;margin:0 auto;text-align:center"><div class="hint-line">Which one did you hear? Listen for the tone, sh/s, zh/z, aspiration and -n/-ng.</div><button class="audio-btn big" data-again>🔊</button>
      <div class="choices">${shuffle(pair).map(p => `<button class="choice" style="text-align:center;font-size:22px" data-p="${p}"><span class="jpf">${p}</span><br><span class="small">${esc(readingOf(p))}</span></button>`).join('')}</div><div class="small muted" style="margin-top:10px">${score}/${n}</div></div>`;
    say(target);
    body.querySelector('[data-again]').onclick = () => say(target);
    body.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      n++; const ok = b.dataset.p === target; if (ok) score++; logResult('listening', ok ? 100 : 0);
      body.querySelectorAll('.choice').forEach(x => x.classList.add(x.dataset.p === target ? 'right' : 'wrong'));
      pair.forEach((p, i) => setTimeout(() => say(p), 600 + i * 1300));
      setTimeout(next, 3400);
    });
  };
  next();
}

const tips = `<div class="card"><h3>Becoming able to understand spoken Chinese</h3><ol>
  <li><b>Volume matters most.</b> Hundreds of hours of listening are needed. Keep Chinese audio running while commuting, cooking, cleaning.</li>
  <li><b>Active + passive.</b> Active: dictation, comprehension drills, intensive re-listening of one scene. Passive: background audio of things you've already watched.</li>
  <li><b>Re-listen.</b> Re-watching an episode you understood ~70% of is one of the best exercises.</li>
  <li><b>Dictation</b> exposes exactly what you can't hear yet — tones, 了/的/得, similar initials.</li>
  <li><b>Raise the speed</b> once 1.0× is comfortable — it makes natural speed feel slow.</li>
  <li>Use the <a href="#/immersion">Immersion player</a> with subtitles blurred: listen first, reveal only when lost.</li></ol></div>`;
