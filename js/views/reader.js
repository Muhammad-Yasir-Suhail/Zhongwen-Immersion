// Reading: graded library, sentence reading, and a reader for any pasted text / .txt file
import { LEVELS, lvName } from '../levels.js';
import { kv, setKv } from '../store.js';
import { esc, fetchJSON, levelPill, sample, toast, readFileText, uid, confirmDialog } from '../util.js';
import { READINGS } from '../content/readings.js';
import { furiganaHtml, loadTokenizer, speak, stopSpeaking, toTrad } from '../lang.js';
import { track, knownWords } from '../main.js';
import { mcq } from './common.js';
import { recordMiss, recordHit, logResult } from '../mastery.js';

export async function render(view, params) {
  track('reading');
  let tab = params.tab || 'library';
  const draw = () => {
    view.innerHTML = `<h1>Reading</h1><p class="sub">Every word is clickable for the dictionary. Pinyin over every character (colour = tone). Click 🔊 to hear any sentence.</p>
      <div class="tabs">${[['library', 'Graded library'], ['sentences', 'Sentence reading'], ['mine', 'Your texts'], ['tips', 'How to read']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="rbody"></div>`;
    const body = view.querySelector('.rbody');
    if (tab === 'library') library(body);
    else if (tab === 'sentences') sentences(body);
    else if (tab === 'mine') myTexts(body);
    else body.innerHTML = tips;
  };
  draw();
  view.addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); } });
  if (params.text) { const t = kv('texts', []).find(x => String(x.id) === params.text); if (t) openReader(view, t.title, t.text); }
  if (params.r) { const r = READINGS.find(x => x.id === params.r); if (r) openReader(view, toTrad(r.title), r.text, r); }
  return () => stopSpeaking();
}

function library(body) {
  const done = kv('readingsDone', {});
  body.innerHTML = LEVELS.map(L => `<h3>${lvName(L)}</h3><div class="grid">${READINGS.filter(r => r.lv === L).map(r => `<a class="card" href="#/reader?r=${r.id}"><div class="spread"><b class="jpf">${esc(toTrad(r.title))}</b>${levelPill(r.lv)}</div><div class="muted small">${esc(r.en)} · ${r.text.length} characters ${done[r.id] != null ? `· ✓ ${done[r.id]}/${r.q.length}` : ''}</div></a>`).join('')}</div>`).join('') +
    `<p class="small muted" style="margin-top:20px">Want more? Paste any Chinese text — news articles, web novels, game scripts, lyrics — into <b>Your texts</b>.</p>`;
}

export async function openReader(view, title, text, reading) {
  await loadTokenizer();
  const sents = splitSentences(text);
  let furi = true, playing = false;
  view.innerHTML = `<div class="spread"><a href="#/reader">← Reading</a><div class="row"><button class="btn sm" data-a="play">▶ Read aloud</button><button class="btn sm" data-a="furi">Pinyin: on</button><button class="btn sm" data-a="unk">Highlight unknown</button></div></div>
    <h1 class="jpf" style="margin-top:12px">${esc(title)}</h1>
    <div class="passage reader-text">${sents.map(p => `<p>${p.map((s, i) => `<span class="sent" data-sentence="${esc(s)}">${furiganaHtml(s)}</span><button class="audio-btn" style="width:24px;height:24px;font-size:11px" data-tts="${esc(s)}">🔊</button>`).join('')}</p>`).join('')}</div>
    ${reading ? `<h2>Comprehension</h2><div class="qs"></div>` : ''}`;
  if (reading) {
    let score = 0, answered = 0; const qs = view.querySelector('.qs');
    reading.q.forEach(([q, ch, a], i) => {
      const d = document.createElement('div'); d.className = 'card flat'; d.style.marginBottom = '10px'; qs.append(d);
      mcq(d, { prompt: `<b class="jpf">${i + 1}. ${furiganaHtml(q, { clickable: false })}</b>`, choices: ch.map(c => furiganaHtml(c, { clickable: false })), answer: a }, ok => {
        answered++; if (ok) score++; logResult('reading', ok ? 100 : 0);
        if (answered === reading.q.length) { const done = kv('readingsDone', {}); done[reading.id] = score; setKv('readingsDone', done); toast(`${score}/${reading.q.length} correct`); }
      });
    });
  }
  const textEl = view.querySelector('.reader-text');
  view.querySelector('[data-a=furi]').onclick = e => { furi = !furi; textEl.classList.toggle('furi-off', !furi); e.target.textContent = `Pinyin: ${furi ? 'on' : 'off'}`; };
  view.querySelector('[data-a=unk]').onclick = () => {
    textEl.querySelectorAll('.sent').forEach(s => { s.innerHTML = furiganaHtml(s.dataset.sentence, { knownWords }); });
    toast('Dotted words are not yet in your known vocabulary');
  };
  view.querySelector('[data-a=play]').onclick = e => {
    if (playing) { playing = false; stopSpeaking(); e.target.textContent = '▶ Read aloud'; return; }
    playing = true; e.target.textContent = '■ Stop';
    const all = [...textEl.querySelectorAll('.sent')]; let i = 0;
    const step = () => {
      all.forEach(s => s.classList.remove('playing'));
      if (!playing || i >= all.length || !textEl.isConnected) { playing = false; e.target.textContent = '▶ Read aloud'; return; }
      const s = all[i++]; s.classList.add('playing'); s.scrollIntoView({ block: 'center', behavior: 'smooth' });
      speak(s.dataset.sentence, { onend: step });
    };
    step();
  };
}
export function splitSentences(text) {
  return text.split(/\n+/).map(p => p.trim()).filter(Boolean).map(p => p.match(/[^。！？!?]+[。！？!?」』]*|[。！？]+/g) || [p]);
}

async function sentences(body) {
  const ex = await fetchJSON('data/examples.json');
  let level = kv('sentLevel', 1);
  const next = () => {
    const pool = ex.filter(e => e[4] === level && e[0].length < (level <= 2 ? 16 : 40));
    const e = sample(pool);
    body.querySelector('.sbox').innerHTML = `<div class="sent-jp" data-sentence="${esc(e[0])}">${furiganaHtml(e[0])}</div><div class="row" style="justify-content:center;margin-top:8px"><button class="audio-btn" data-tts="${esc(e[0])}">🔊</button><button class="btn" data-reveal>Show translation</button><button class="btn primary" data-next>Next →</button></div><div class="tr muted hidden" style="margin-top:10px;font-size:18px">${esc(e[1])}</div>`;
    body.querySelector('[data-reveal]').onclick = () => body.querySelector('.tr').classList.remove('hidden');
    body.querySelector('[data-next]').onclick = next;
  };
  body.innerHTML = `<div class="row">${LEVELS.map(l => `<button class="btn sm ${l === level ? 'on' : ''}" data-sl="${l}">${lvName(l)}</button>`).join('')}<span class="small muted">Read the sentence, try to understand it, then check. Click unknown words.</span></div><div class="card sbox" style="text-align:center;margin-top:14px;max-width:820px"></div>`;
  body.querySelectorAll('[data-sl]').forEach(b => b.onclick = () => { level = +b.dataset.sl; setKv('sentLevel', level); body.querySelectorAll('[data-sl]').forEach(x => x.classList.toggle('on', x === b)); next(); });
  next();
}

function myTexts(body) {
  const texts = kv('texts', []);
  body.innerHTML = `<div class="card"><label class="field">Title<input type="text" class="tt" placeholder="e.g. news article, web novel chapter 1"></label><label class="field">Chinese text<textarea class="tx jpf" style="min-height:160px" placeholder="Paste Chinese text here (simplified or traditional)…"></textarea></label>
    <div class="row"><button class="btn primary" data-open>Open in reader</button><button class="btn" data-save>Save to library</button><label class="btn">Open .txt file<input type="file" accept=".txt,.srt,.md" hidden class="tf"></label></div></div>
    <h3>Saved texts</h3>${texts.length ? `<div class="grid">${texts.map(t => `<div class="card flat"><a href="#/reader?tab=mine&text=${t.id}"><b class="jpf">${esc(t.title)}</b></a><div class="small muted">${t.text.length} chars</div><button class="btn sm" data-del="${t.id}">Delete</button></div>`).join('')}</div>` : '<p class="muted">None yet</p>'}`;
  const get = () => ({ title: body.querySelector('.tt').value || 'Untitled', text: body.querySelector('.tx').value.trim() });
  body.querySelector('[data-open]').onclick = () => { const t = get(); if (t.text) openReader(body.closest('#view'), t.title, t.text); };
  body.querySelector('[data-save]').onclick = () => { const t = get(); if (!t.text) return; setKv('texts', [...texts, { id: uid(), ...t }]); toast('Saved'); myTexts(body); };
  body.querySelector('.tf').onchange = async e => { const f = e.target.files[0]; body.querySelector('.tt').value = f.name.replace(/\.\w+$/, ''); let t = await readFileText(f); if (f.name.endsWith('.srt')) t = t.replace(/^\d+\s*$|^[\d:,]+ --> .*$/gm, '').replace(/\n{2,}/g, '\n'); body.querySelector('.tx').value = t; };
  body.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (await confirmDialog('Delete this text?', 'Delete')) { setKv('texts', texts.filter(t => String(t.id) !== b.dataset.del)); myTexts(body); } });
}

const tips = `<div class="card"><h3>Reading the immersion way</h3><ol>
  <li><b>Read a lot of easy material</b> rather than a little hard material. Aim to know ~90% of the words.</li>
  <li><b>Click only what blocks understanding.</b> Don't look up every word — guess from context first.</li>
  <li><b>Mine sentences</b> with exactly one unknown word (＋ Card in the popup). These are the best flashcards you can make.</li>
  <li><b>Read aloud</b> and listen to the TTS — it trains reading speed, pronunciation and listening at once.</li>
  <li><b>Turn pinyin off</b> for re-reads, or set Settings → Pinyin to "hide for known characters".</li>
  <li>Good sources: graded readers (HSK-levelled), Chinese Wikipedia, web novels, comics (漫画), game text, news sites, blogs about your hobbies.</li></ol></div>`;
