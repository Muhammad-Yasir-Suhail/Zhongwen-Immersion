// Writing: hanzi handwriting, sentence translation, journal with prompts
import { LEVELS, lvName } from '../levels.js';
import { kv, setKv, put, all, del } from '../store.js';
import { esc, fetchJSON, sample, uid, toast, confirmDialog, debounce, diffHtml } from '../util.js';
import { bindIME, unbindIME, furiganaHtml, loadTokenizer, similarity, readingOf, speak } from '../lang.js';
import { drawQuiz, animateStrokes } from '../stroke.js';
import { GRAMMAR, plain } from '../content/grammar.js';
import { WRITING_PROMPTS } from '../content/readings.js';
import { track } from '../main.js';
import { recordMiss, recordHit, logResult } from '../mastery.js';

export async function render(view, params) {
  track('writing');
  await loadTokenizer();
  let tab = params.tab || 'kanji', level = kv('writeLevel', 1);
  const draw = () => {
    view.innerHTML = `<h1>Writing</h1><p class="sub">Handwriting with stroke-by-stroke checking, translation drills, and a journal. Type characters with your own Chinese keyboard, or pinyin with tone numbers (hao3 → hǎo).</p>
      <div class="tabs">${[['kanji', 'Hanzi handwriting'], ['translate', 'Translation drill'], ['journal', 'Journal'], ['tips', 'Tips']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${tab === 'kanji' || tab === 'translate' ? `<div class="row" style="margin-bottom:14px">${LEVELS.map(l => `<button class="btn sm ${l === level ? 'on' : ''}" data-lv="${l}">${lvName(l)}</button>`).join('')}</div>` : ''}<div class="wbody"></div>`;
    const body = view.querySelector('.wbody');
    if (tab === 'kanji') kanjiDrill(body, level);
    else if (tab === 'translate') translate(body, GRAMMAR.filter(g => g.lv === level));
    else if (tab === 'journal') journal(body);
    else body.innerHTML = tips;
  };
  draw();
  view.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); }
    const l = e.target.closest('[data-lv]'); if (l) { level = +l.dataset.lv; setKv('writeLevel', level); draw(); }
  });
}

async function kanjiDrill(body, level) {
  const kanji = (await fetchJSON('data/kanji.json')).filter(k => k.j === level);
  const next = () => {
    const k = sample(kanji);
    body.innerHTML = `<div class="split"><div class="card" style="text-align:center"><div class="hint-line">Write the character for</div><div class="meaning"><b>${esc(k.m.slice(0, 3).join(', '))}</b></div><div class="jpf muted">${esc(k.on.slice(0, 3).join(', '))}</div><div class="dq"></div></div>
      <div class="card res" style="text-align:center"><p class="muted">Draw each stroke in the correct order and direction. After two misses on a stroke a hint appears.</p></div></div>`;
    drawQuiz(body.querySelector('.dq'), k.c, { onDone: r => { r.mistakes > 1 ? recordMiss('kanji', k.c, { source: 'handwriting' }) : recordHit('kanji', k.c, 'handwriting');
      const res = body.querySelector('.res');
      res.innerHTML = `<div class="score-ring ${r.mistakes ? '' : 'ok'}">${r.mistakes ? r.mistakes + ' mistake' + (r.mistakes > 1 ? 's' : '') : 'Perfect'}</div><a class="big-jp" href="#/kanji/${k.c}" style="text-decoration:none;color:inherit">${k.c}</a><div class="anim"></div><button class="btn primary" data-n>Next →</button>`;
      animateStrokes(res.querySelector('.anim'), k.c);
      res.querySelector('[data-n]').onclick = next;
    } });
  };
  next();
}

function translate(body, pool) {
  const items = pool.flatMap(g => g.ex.map(([j, e]) => ({ jp: plain(j), en: e, g })));
  const next = () => {
    const it = sample(items);
    body.innerHTML = `<div class="card" style="max-width:780px;margin:0 auto"><div class="hint-line">Translate into Chinese (uses: <b class="jpf">${esc(it.g.p)}</b>)</div><div class="meaning" style="margin:10px 0"><b>${esc(it.en)}</b></div>
      <textarea class="ans jpf" style="min-height:70px;font-size:20px" placeholder="Type characters, or pinyin with tone numbers (wo3 xi3huan1 → wǒ xǐhuān)."></textarea>
      <div class="row" style="margin-top:8px"><button class="btn primary" data-check>Check (Ctrl+Enter)</button><button class="btn" data-show>Show answer</button><button class="btn" data-next>Skip →</button></div><div class="out" style="margin-top:12px"></div></div>`;
    const ta = body.querySelector('.ans'); bindIME(ta); ta.focus();
    const check = show => {
      const score = show ? null : similarity(ta.value, it.jp);
      body.querySelector('.out').innerHTML = `${score != null ? `<div class="score-ring ${score >= 85 ? 'ok' : score >= 60 ? '' : 'bad'}">${score}%</div><div class="small muted">Similarity of readings (different but correct phrasings can score lower)</div><div class="jpf" style="font-size:18px">${diffHtml(readingOf(ta.value), readingOf(it.jp))}</div>` : ''}
        <div class="sent-jp" style="margin-top:10px" data-sentence="${esc(it.jp)}">${furiganaHtml(it.jp)} <button class="audio-btn" data-tts="${esc(it.jp)}">🔊</button></div><div class="small muted">${esc(it.g.p)} — ${esc(it.g.m)}</div><button class="btn primary" data-next2 style="margin-top:10px">Next →</button>`;
      body.querySelector('[data-next2]').onclick = next;
    };
    body.querySelector('[data-check]').onclick = () => check(false);
    body.querySelector('[data-show]').onclick = () => check(true);
    body.querySelector('[data-next]').onclick = next;
    ta.onkeydown = e => { if (e.key === 'Enter' && e.ctrlKey) check(false); };
  };
  next();
}

function journal(body) {
  const entries = all('journal').sort((a, b) => b.id - a.id);
  const prompt = sample(WRITING_PROMPTS);
  body.innerHTML = `<div class="split"><div class="card"><div class="spread"><b>New entry</b><button class="btn sm" data-np>New prompt</button></div>
    <div class="notice small"><b>Prompt (${lvName(prompt.lv)}):</b> <span class="pp">${esc(prompt.p)}</span><br><span class="jpf ph">${esc(prompt.hint)}</span></div>
    <label class="row small"><input type="checkbox" class="ime" checked> Tone numbers → tone marks (turn off when using your own Chinese keyboard/IME)</label>
    <textarea class="jt jpf" style="min-height:200px;font-size:18px" placeholder="今天…"></textarea>
    <div class="spread small muted"><span class="wc">0 characters</span><button class="btn primary" data-save>Save entry</button></div></div>
    <div class="card"><b>Preview with pinyin</b> <span class="small muted">(click words to check them)</span><div class="pv reader-text" style="margin-top:10px"></div><button class="btn sm" data-read>🔊 Read it to me</button></div></div>
    <h3>Past entries</h3>${entries.length ? entries.map(e => `<details class="card flat" style="margin-bottom:8px"><summary>${new Date(e.id).toLocaleDateString()} — <span class="jpf">${esc(e.text.slice(0, 40))}…</span> <span class="small muted">(${e.text.length} chars)</span></summary><div class="reader-text" style="margin-top:8px">${furiganaHtml(e.text)}</div><button class="btn sm" data-del="${e.id}">Delete</button></details>`).join('') : '<p class="muted">No entries yet. Writing a few sentences a day builds output fluency.</p>'}`;
  const ta = body.querySelector('.jt'); bindIME(ta);
  body.querySelector('.ime').onchange = e => { if (e.target.checked) bindIME(ta); else unbindIME(ta); };
  const upd = debounce(() => { body.querySelector('.pv').innerHTML = furiganaHtml(ta.value); body.querySelector('.wc').textContent = `${ta.value.replace(/\s/g, '').length} characters`; setKv('journalDraft', ta.value); }, 250);
  ta.value = kv('journalDraft', ''); upd();
  ta.oninput = upd;
  body.querySelector('[data-read]').onclick = () => speak(ta.value);
  body.querySelector('[data-np]').onclick = () => { const p = sample(WRITING_PROMPTS); body.querySelector('.pp').textContent = p.p; body.querySelector('.ph').textContent = p.hint; };
  body.querySelector('[data-save]').onclick = () => { if (!ta.value.trim()) return; put('journal', { id: Date.now(), text: ta.value.trim() }); setKv('journalDraft', ''); toast('Saved'); journal(body); };
  body.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (await confirmDialog('Delete this entry?', 'Delete')) { del('journal', +b.dataset.del); journal(body); } });
}

const tips = `<div class="card"><h3>Writing Chinese</h3><ul>
  <li><b>Handwriting:</b> stroke order (top→bottom, left→right, horizontal before vertical, outside before inside, close the box last) makes characters legible and easier to remember, and lets you use handwriting input on phones.</li>
  <li><b>Components:</b> most characters are a meaning part (radical) plus a sound part: 妈 = 女 (woman) + 马 (mǎ). Learn the common components and new characters become easy.</li>
  <li><b>Typing:</b> Chinese is typed with a pinyin IME — type <code>nihao</code>, pick 你好. Add the Microsoft Pinyin keyboard (Windows) or Gboard Pinyin (phone). In this app you can also type pinyin with tone numbers and it shows tone marks.</li>
  <li><b>Output from input:</b> write what you can already say. Copy patterns from sentences you've read; the Translation drill builds that habit.</li>
  <li><b>Journal daily</b> — 3 sentences is enough. Check unknown words with the click dictionary in the preview.</li></ul></div>`;
