// One lesson of the course (#/lesson/<id>), also used for the real-life situations.
//  Overview: the phrase list with sound, pinyin and meaning + a big Start button.
//  Learn:    new-phrase cards, then picture choice / meaning choice / listening / build-the-sentence.
//  Say it:   one phrase at a time — the part you already know is dark, the part to say is grey; tap the mic.
//  Talk:     tasks to complete, then a chat with the other person. You speak (hold the button) or type;
//            when it is off, a "Say it like this" card shows the natural sentence and you try again.
//  Review:   swipe cards over photos — right if you know it, left if not, bookmark to add to flashcards.
import { LEVELS, lvName } from '../levels.js';
import { kv, setKv } from '../store.js';
import { esc, shuffle, toast, sleep } from '../util.js';
import { loadTokenizer, tokenize, furiganaHtml, furiganize, speak, stopSpeaking, canRecognize, recognize, stopRecognize, similarity, toRomaji, readingOf, bindIME } from '../lang.js';
import { SECTIONS, ALL_LESSONS, lessonById } from '../content/course.js';
import { hydratePhotos, preload } from '../photos.js';
import { gain, count, award } from '../game.js';
import { logResult, recordMiss, recordHit } from '../mastery.js';
import { addNote } from '../notes.js';
import { getOrCreateDeck } from '../sched.js';
import { ROOT } from '../install.js';
import { aiAvailable } from '../ai.js';
import { fox } from '../mascot.js';
import { track } from '../main.js';

export const STEP_INFO = { learn: ['Learn', '📖', 'Words & phrases'], speak: ['Say it', '🎤', 'Speak out loud'], convo: ['Conversation', '💬', 'Use it for real'], swipe: ['Review', '🃏', 'Swipe cards'] };
export const stepsFor = l => l.kind === 'pics' ? ['learn', 'speak', 'swipe'] : ['learn', 'speak', 'convo'];

// ---------- progress ----------
export function lessonProgress() {
  let p = kv('lessonProg', null);
  if (!p) { // carry over progress from the first version of Situations
    p = {}; for (const [id, s] of Object.entries(kv('scenes', {}))) { const n = {}; if (s.phrases || s.quiz) n.learn = s.quiz || s.phrases; if (s.speak) n.speak = s.speak; if (s.roleplay || s.talk) n.convo = s.roleplay || s.talk; p[id] = n; }
    setKv('lessonProg', p);
  }
  return p;
}
export const lessonDone = l => stepsFor(l).every(s => lessonProgress()[l.id]?.[s]);
export const lessonSteps = l => stepsFor(l).filter(s => lessonProgress()[l.id]?.[s]).length;
export function nextLesson() { return ALL_LESSONS.find(l => !lessonDone(l)) || null; }
function markStep(l, step, xp) {
  const p = lessonProgress(); p[l.id] = p[l.id] || {};
  const first = !p[l.id][step]; p[l.id][step] = Date.now(); setKv('lessonProg', p);
  count(l.kind === 'scene' ? 'scene' : 'lesson'); gain(first ? xp : Math.max(2, Math.round(xp / 3)), 'lesson');
  if (lessonDone(l)) { award(l.kind === 'scene' ? 'scene1' : 'lesson1'); if (l.kind === 'scene' && ALL_LESSONS.filter(x => x.kind === 'scene' && lessonDone(x)).length >= 10) award('scene10'); }
  return first;
}

// ---------- helpers ----------
const romajiOf = p => p.r || readingOf(p.j).replace(/[。，、！？]/g, m => ({ '。': '.', '，': ',', '、': ',', '！': '!', '？': '?' })[m]);
const jpHtml = (t, cls = '') => `<span class="jpf ${cls}" data-sentence="${esc(t)}">${furiganaHtml(t)}</span>`;
const plainOf = t => String(t).replace(/[。！？、]/g, '');
const lessonIndex = l => { const s = SECTIONS.find(s => s.lessons.some(x => x.id === l.id)); return { section: s, n: s.lessons.findIndex(x => x.id === l.id) + 1 }; };
const photoOf = (l, p) => p?.p || l.photo;
const micSvg = '<span class="wave"><i></i><i></i><i></i><i></i></span>';

export async function render(view, params) {
  track('speaking');
  await loadTokenizer();
  const l = lessonById(params.path[0]);
  if (!l) { view.innerHTML = '<div class="empty">Lesson not found. <a href="#/course">Back to the course</a></div>'; return; }
  const step = params.step;
  if (step && STEP_INFO[step]) return runStep(view, l, step);
  return overview(view, l);
}

// ======================= overview =======================
function overview(view, l) {
  const { section, n } = lessonIndex(l); const prog = lessonProgress()[l.id] || {}; const steps = stepsFor(l);
  const next = steps.find(s => !prog[s]) || steps[0];
  const back = l.kind === 'scene' ? '#/situations' : '#/course';
  view.innerHTML = `<div class="lesson-page">
    <div class="lesson-top"><a class="icon-btn" href="${back}" aria-label="Back">‹</a><div class="grow"><div class="eyebrow"><span>${l.kind === 'scene' ? 'Situation' : `Lesson ${n}`}</span><span>${esc(section.title)}</span></div></div>
      ${l.level ? `<span class="pill n${l.level}">${lvName(l.level)}</span>` : ''}</div>
    <div class="lesson-banner photo" data-photo="${esc(l.photo)}" data-credit><div class="lb-shade"></div><div class="lb-text"><div class="jpf lb-jp">${esc(l.jp)}</div><h1>${esc(l.title)}</h1><p>${esc(l.intro || '')}</p></div></div>
    <div class="step-cards">${steps.map((s, i) => `<a class="step-card ${prog[s] ? 'done' : s === next ? 'next' : ''}" href="#/lesson/${l.id}?step=${s}"><span class="sc-icon">${prog[s] ? '✓' : STEP_INFO[s][1]}</span><span><small>Step ${i + 1}</small><b>${STEP_INFO[s][0]}</b><small>${STEP_INFO[s][2]}</small></span></a>`).join('')}</div>
    <div class="card phrase-list">
      <div class="spread"><h3 style="margin:0">${l.kind === 'pics' ? 'Words' : 'Phrases'} in this lesson</h3><span class="small muted">${l.phrases.length}</span></div>
      ${l.phrases.map((p, i) => `<div class="pl-row">${p.p ? `<span class="pl-thumb photo" data-photo="${esc(p.p)}"></span>` : ''}<button class="audio-btn round" data-say="${i}" aria-label="Play">🔊</button>
        <div class="grow"><div class="pl-jp">${jpHtml(p.j)}</div><div class="pl-ro">${esc(romajiOf(p))}</div><div class="pl-en">${esc(p.e)}</div>${p.u ? `<div class="ur small" lang="ur" dir="rtl">${esc(p.u)}</div>` : ''}</div></div>`).join('')}
      <div class="row" style="margin-top:10px"><button class="btn sm" data-addcards>＋ Add to flashcards</button>${l.kind !== 'pics' ? `<a class="btn sm" href="#/lesson/${l.id}?step=swipe">🃏 Swipe review</a>` : ''}${aiAvailable() && l.kind !== 'pics' ? `<a class="btn sm" href="#/simulator?${l.kind === 'scene' ? 'scene' : 'lesson'}=${l.id}">🤖 Free talk with AI</a>` : ''}</div>
    </div>
    <div class="sticky-cta"><a class="btn primary lg block" href="#/lesson/${l.id}?step=${next}">${prog[next] ? 'Practise again' : `Start: ${STEP_INFO[next][0]}`} · +${prog[next] ? 3 : 10} XP</a></div>
  </div>`;
  hydratePhotos(view); furiganize(view);
  view.querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak(l.phrases[+b.dataset.say].j));
  view.querySelector('[data-addcards]').onclick = () => addCards(l);
}

function addCards(l) {
  const did = getOrCreateDeck(`${ROOT}::Lessons::${l.title}`).id; let n = 0;
  for (const p of l.phrases) { try { addNote('nt-sentence', { Sentence: p.j, Meaning: p.e, MeaningUrdu: p.u || '', Keyword: '', HSK: l.level ? `${lvName(l.level)}` : 'HSK 1' }, did, ['lesson', l.id]); n++; } catch (e) { console.warn(e); } }
  toast(`Added ${n} cards to “Lessons › ${l.title}”`);
}

// ======================= exercise shell =======================
function shell(view, l, step, total) {
  document.body.classList.add('focus-mode');
  view.innerHTML = `<div class="ex-shell">
    <div class="ex-top"><a class="icon-btn" href="#/lesson/${l.id}" aria-label="Close">✕</a><div class="ex-bar"><span></span></div><span class="ex-count small muted"></span></div>
    <div class="ex-body"></div><div class="ex-foot"></div></div>`;
  const bar = view.querySelector('.ex-bar span'), cnt = view.querySelector('.ex-count');
  return { body: view.querySelector('.ex-body'), foot: view.querySelector('.ex-foot'), set: (i, n = total) => { bar.style.width = `${Math.round(100 * i / n)}%`; cnt.textContent = `${Math.min(i + 1, n)} / ${n}`; } };
}
async function runStep(view, l, step) {
  preload([...new Set([l.photo, ...l.phrases.map(p => photoOf(l, p))])]);
  const cleanup = () => { document.body.classList.remove('focus-mode'); stopSpeaking(); try { stopRecognize(); } catch { } };
  const fn = { learn, speak: sayIt, convo, swipe }[step];
  fn(view, l).catch(e => { console.error(e); view.innerHTML = `<div class="empty">Something went wrong: ${esc(e.message)}</div>`; });
  return cleanup;
}
function finish(view, l, step, { title, lines = [], score } = {}) {
  const first = markStep(l, step, step === 'convo' ? 15 : 10);
  if (score != null) logResult(step === 'learn' ? 'vocab' : 'speaking', score);
  const steps = stepsFor(l); const nextStep = steps.find(s => !lessonProgress()[l.id]?.[s]);
  const idx = ALL_LESSONS.findIndex(x => x.id === l.id); const nextL = ALL_LESSONS.slice(idx + 1).find(x => !lessonDone(x));
  document.body.classList.remove('focus-mode');
  view.innerHTML = `<div class="celebrate"><div class="cel-fox">${fox('cheer', 150)}</div><h1>${esc(title || 'Nice work!')}</h1>
    ${lines.map(t => `<p class="sub">${t}</p>`).join('')}<div class="chip xp-chip">⚡ +${first ? (step === 'convo' ? 15 : 10) : 3} XP</div>
    <div class="row center" style="margin-top:18px">
      ${nextStep ? `<a class="btn primary lg" href="#/lesson/${l.id}?step=${nextStep}">Next: ${STEP_INFO[nextStep][0]} →</a>` : nextL ? `<a class="btn primary lg" href="#/lesson/${nextL.id}">Next lesson: ${esc(nextL.title)} →</a>` : ''}
      <a class="btn lg" href="#/lesson/${l.id}">Lesson overview</a>
      ${step === 'convo' && aiAvailable() ? `<a class="btn lg" href="#/simulator?${l.kind === 'scene' ? 'scene' : 'lesson'}=${l.id}">🤖 Free conversation with AI</a>` : ''}</div></div>`;
}

// feedback bar at the bottom (correct / not quite)
function verdict(foot, ok, html, onNext, label = 'Continue') {
  foot.innerHTML = `<div class="verdict ${ok ? 'good' : 'bad'}"><div class="grow"><b>${ok ? '✓ Correct!' : '✗ Not quite'}</b>${html ? `<div class="small">${html}</div>` : ''}</div><button class="btn ${ok ? 'good' : 'primary'} lg">${label}</button></div>`;
  furiganize(foot);
  const b = foot.querySelector('button'); b.focus(); b.onclick = onNext;
}

// ======================= LEARN =======================
async function learn(view, l) {
  const P = l.phrases; const items = [];
  // groups of 3: show the new phrases, then one question each
  for (let g = 0; g < P.length; g += 3) {
    const grp = P.slice(g, g + 3).map((p, k) => ({ p, i: g + k }));
    for (const x of grp) items.push({ type: 'intro', ...x });
    for (const x of grp) items.push({ type: pickType(l, x.i), ...x });
  }
  // a final round mixing everything
  for (const x of shuffle(P.map((p, i) => ({ p, i }))).slice(0, Math.min(4, P.length))) items.push({ type: l.kind === 'pics' ? 'photo2word' : (tokenize(plainOf(x.p.j)).length >= 3 ? 'build' : 'listen'), ...x });
  const ui = shell(view, l, 'learn', items.length);
  let k = 0, right = 0, asked = 0; const retry = new Set();
  const next = () => { if (k >= items.length) return finish(view, l, 'learn', { title: 'Lesson learned!', lines: [`${right} / ${asked} answers right first time.`], score: asked ? Math.round(100 * right / asked) : 100 }); ui.set(k); show(items[k++]); };
  const answered = (it, ok) => {
    if (it.type !== 'intro') { if (!it.again) { asked++; if (ok) right++; } if (!ok && !retry.has(it.i)) { retry.add(it.i); items.push({ ...it, again: true }); } }
    if (l.kind === 'pics') ok ? recordHit('word', it.p.j, 'lesson') : recordMiss('word', it.p.j, { source: 'lesson' });
  };
  const show = it => {
    const { p } = it; ui.foot.innerHTML = ''; ui.body.classList.remove('answered'); ui.body.onclick = null;
    if (it.type === 'intro') {
      ui.body.innerHTML = `<div class="ex-label">New ${l.kind === 'pics' ? 'word' : 'phrase'}</div>
        <div class="intro-card">${l.kind === 'pics' || p.p ? `<div class="ic-photo photo" data-photo="${esc(photoOf(l, p))}" data-credit></div>` : ''}
          <button class="audio-btn round big" data-play>🔊</button><div class="ic-jp">${jpHtml(p.j)}</div><div class="ic-ro">${esc(romajiOf(p))}</div><div class="ic-en">${esc(p.e)}</div>${p.u ? `<div class="ur" lang="ur" dir="rtl">${esc(p.u)}</div>` : ''}</div>`;
      ui.foot.innerHTML = '<button class="btn primary lg block">Got it</button>';
      ui.foot.querySelector('button').onclick = next; ui.body.querySelector('[data-play]').onclick = () => speak(p.j);
      speak(p.j);
    } else if (it.type === 'picture') { // hear + see the word → choose the photo
      const opts = shuffle([p, ...shuffle(P.filter(x => x !== p)).slice(0, 3)]);
      ui.body.innerHTML = `<div class="ex-label">Choose the right picture</div><div class="ex-prompt"><button class="audio-btn round" data-play>🔊</button>${jpHtml(p.j, 'big')}<div class="ic-ro">${esc(romajiOf(p))}</div></div>
        <div class="pic-grid">${opts.map((o, i) => `<button class="pic-opt" data-o="${i}"><span class="photo" data-photo="${esc(photoOf(l, o))}"></span><small>${esc(o.e)}</small></button>`).join('')}</div>`;
      speak(p.j); ui.body.querySelector('[data-play]').onclick = () => speak(p.j);
      choose(ui, it, opts.indexOf(p), `<span class="jpf">${esc(p.j)}</span> = ${esc(p.e)}`, answered, next);
    } else if (it.type === 'photo2word') { // see the photo → choose the Chinese
      const opts = shuffle([p, ...shuffle(P.filter(x => x !== p)).slice(0, 3)]);
      ui.body.innerHTML = `<div class="ex-label">What is this in Chinese?</div><div class="ex-photo photo" data-photo="${esc(photoOf(l, p))}"></div>
        <div class="opt-list">${opts.map((o, i) => `<button class="opt" data-o="${i}">${jpHtml(o.j)}</button>`).join('')}</div>`;
      choose(ui, it, opts.indexOf(p), `${esc(p.e)} = <span class="jpf">${esc(p.j)}</span>`, answered, next, () => speak(p.j));
    } else if (it.type === 'meaning') { // Chinese → English
      const opts = shuffle([p, ...shuffle(P.filter(x => x !== p)).slice(0, 3)]);
      ui.body.innerHTML = `<div class="ex-label">What does this mean?</div><div class="ex-prompt"><button class="audio-btn round" data-play>🔊</button>${jpHtml(p.j, 'big')}</div>
        <div class="opt-list">${opts.map((o, i) => `<button class="opt" data-o="${i}">${esc(o.e)}</button>`).join('')}</div>`;
      speak(p.j); ui.body.querySelector('[data-play]').onclick = () => speak(p.j);
      choose(ui, it, opts.indexOf(p), `${esc(p.e)}`, answered, next);
    } else if (it.type === 'listen') { // audio only → Chinese
      const opts = shuffle([p, ...shuffle(P.filter(x => x !== p)).slice(0, 3)]);
      ui.body.innerHTML = `<div class="ex-label">What do you hear?</div><div class="ex-prompt"><button class="audio-btn round huge" data-play>🔊</button><button class="link small" data-slow>🐢 slower</button></div>
        <div class="opt-list">${opts.map((o, i) => `<button class="opt" data-o="${i}">${jpHtml(o.j)}</button>`).join('')}</div>`;
      speak(p.j); ui.body.querySelector('[data-play]').onclick = () => speak(p.j); ui.body.querySelector('[data-slow]').onclick = () => speak(p.j, { rate: 0.6 });
      choose(ui, it, opts.indexOf(p), `<span class="jpf">${esc(p.j)}</span> — ${esc(p.e)}`, answered, next);
    } else if (it.type === 'build') { // put the words in order
      const words = tokenize(plainOf(p.j)).map(t => t.surface_form).filter(w => w.trim());
      const tiles = shuffle(words.map((w, i) => ({ w, i })));
      let built = [];
      ui.body.innerHTML = `<div class="ex-label">Put the words in order</div><div class="ex-prompt"><div class="ic-en big-en">${esc(p.e)}</div></div>
        <div class="build-line"></div><div class="build-bank">${tiles.map((t, j) => `<button class="tile jpf" data-t="${j}">${esc(t.w)}</button>`).join('')}</div>`;
      const line = ui.body.querySelector('.build-line');
      const paint = () => { line.innerHTML = built.map((j, n) => `<button class="tile jpf" data-b="${n}">${esc(tiles[j].w)}</button>`).join('') || '<span class="muted small">Tap the words below</span>';
        ui.body.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('used', built.includes(+b.dataset.t))); sub.disabled = built.length !== tiles.length; };
      ui.foot.innerHTML = '<button class="btn primary lg block" disabled>Check</button>'; const sub = ui.foot.querySelector('button');
      ui.body.onclick = e => { const t = e.target.closest('[data-t]'); if (t && !t.classList.contains('used')) { built.push(+t.dataset.t); paint(); } const b = e.target.closest('[data-b]'); if (b) { built.splice(+b.dataset.b, 1); paint(); } };
      paint();
      sub.onclick = () => { const ok = built.map(j => tiles[j].w).join('') === words.join(''); answered(it, ok); speak(p.j); ui.body.onclick = null; verdict(ui.foot, ok, `<span class="jpf">${esc(p.j)}</span>`, next); };
    }
    hydratePhotos(ui.body); furiganize(ui.body);
  };
  next();
}
function pickType(l, i) {
  if (l.kind === 'pics') return ['picture', 'photo2word', 'picture'][i % 3];
  return ['meaning', 'listen', 'meaning'][i % 3];
}
function choose(ui, it, answer, explain, answered, next, after) {
  ui.body.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    const ok = +b.dataset.o === answer;
    ui.body.querySelectorAll('[data-o]').forEach(x => { x.disabled = true; if (+x.dataset.o === answer) x.classList.add('right'); });
    if (!ok) b.classList.add('wrong'); ui.body.classList.add('answered');
    answered(it, ok); after?.();
    verdict(ui.foot, ok, explain, next);
  });
}

// ======================= SAY IT =======================
async function sayIt(view, l) {
  const items = [];
  l.phrases.forEach((p, i) => { items.push({ p, i }); if (l.tip && i === Math.floor(l.phrases.length / 2)) items.push({ tip: l.tip }); });
  const ui = shell(view, l, 'speak', items.length); const scores = [];
  let k = 0;
  const next = () => { if (k >= items.length) { const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null; return finish(view, l, 'speak', { title: 'You said it!', lines: [avg != null ? `Average pronunciation match: <b>${avg}%</b>` : 'Great — keep saying new phrases out loud.'], score: avg ?? undefined }); } ui.set(k); show(items[k++]); };
  const canMic = canRecognize();
  const show = it => {
    if (it.tip) {
      ui.body.innerHTML = `<div class="say-tip"><div class="big-wave">${micSvg}</div><p>${esc(it.tip.text)} For example:</p>${jpHtml(it.tip.ex, 'big')}<div class="muted">“${esc(it.tip.en)}”</div><button class="audio-btn round" data-play>🔊</button></div>`;
      ui.body.querySelector('[data-play]').onclick = () => speak(it.tip.ex);
      ui.foot.innerHTML = '<button class="btn primary lg block">Continue</button>'; ui.foot.querySelector('button').onclick = next;
      furiganize(ui.body); return;
    }
    const { p } = it; const pre = p.s && p.j.startsWith(p.s) ? p.s : ''; const target = p.j.slice(pre.length);
    ui.body.innerHTML = `<div class="say-card"><span class="say-chip">Say it</span>
      <div class="say-line">${pre ? `<span class="say-known">${jpHtml(pre)}</span>` : ''}<span class="say-target">${jpHtml(target)}</span></div>
      <div class="ic-ro">${esc(romajiOf(p))}</div><div class="muted">${esc(p.e)}</div>
      <div class="heard small"></div></div>`;
    ui.foot.innerHTML = `<div class="say-bar"><button class="icon-btn" data-skip title="Skip">»</button>
      ${canMic ? `<button class="mic-wave" data-mic aria-label="Tap and speak">${micSvg}</button>` : '<div class="row"><button class="btn" data-again>🔊 Listen again</button><button class="btn primary" data-said>I said it ✓</button></div>'}
      <button class="icon-btn" data-play title="Listen">🔊</button></div>${canMic ? '<div class="small muted center">Tap the button and say the grey part — or the whole sentence</div>' : '<div class="small muted center">Listen, repeat it out loud, then continue. (Speech recognition needs Chrome or Edge.)</div>'}`;
    furiganize(ui.body);
    const heard = ui.body.querySelector('.heard'); const line = ui.body.querySelector('.say-line');
    ui.foot.querySelector('[data-play]').onclick = () => speak(p.j);
    ui.foot.querySelector('[data-skip]').onclick = next;
    ui.foot.querySelector('[data-said]')?.addEventListener('click', () => { count('speak'); next(); });
    ui.foot.querySelector('[data-again]')?.addEventListener('click', () => speak(p.j));
    const mic = ui.foot.querySelector('[data-mic]');
    if (mic) mic.onclick = async () => {
      if (mic.classList.contains('rec')) { stopRecognize(); return; }
      stopSpeaking(); mic.classList.add('rec'); heard.textContent = '…';
      let said = '';
      try { said = await recognize({ onInterim: t => { heard.textContent = t; } }); } catch (e) { heard.textContent = e.message; }
      mic.classList.remove('rec');
      if (!said) { heard.textContent = 'I didn’t catch that — tap and try again.'; return; }
      // score against the whole sentence and against just the target part; take the better one
      const s = Math.max(similarity(said, p.j), target ? similarity(said, target) : 0); count('speak');
      line.classList.toggle('said-good', s >= 75); line.classList.toggle('said-ok', s >= 50 && s < 75);
      heard.innerHTML = `You said: <span class="jpf">${esc(said)}</span> · <b>${s}%</b>`;
      if (s >= 75) { scores.push(s); ui.foot.innerHTML = `<div class="verdict good"><div class="grow"><b>✓ ${s >= 90 ? 'Perfect!' : 'Great!'}</b></div><button class="btn good lg">Continue</button></div>`; ui.foot.querySelector('button').onclick = next; }
      else { heard.innerHTML += `<div class="muted">${s >= 50 ? 'Close! Listen once more and try again.' : 'Listen to the model, then try again.'}</div><div class="row center"><button class="btn sm" data-keep>Keep this try and continue</button></div>`; speak(p.j);
        heard.querySelector('[data-keep]').onclick = () => { scores.push(s); next(); }; }
    };
    speak(p.j);
  };
  next();
}

// ======================= CONVERSATION =======================
async function convo(view, l) {
  const D = l.dialogue || []; const turns = D.filter(d => d[0] === 'B').length;
  const tasks = (l.tasks && l.tasks.length ? l.tasks : D.filter(d => d[0] === 'B').slice(0, 3).map(d => [d[3] || d[2], d[1]])).map(([en, jp]) => ({ en, jp, done: false }));
  // 1) task list
  document.body.classList.add('focus-mode');
  view.innerHTML = `<div class="ex-shell"><div class="ex-top"><a class="icon-btn" href="#/lesson/${l.id}" aria-label="Back">‹</a><b class="grow center">Use it in conversation</b><span style="width:40px"></span></div>
    <div class="ex-body"><p class="muted">Complete these tasks in Chinese.</p>
      <div class="task-list">${tasks.map(t => `<div class="task"><i></i><div><b>${esc(t.en)}</b><div class="small muted jpf">${esc(t.jp)}</div></div></div>`).join('')}</div>
      <div class="convo-who">${fox('wave', 64)}<div><b>You’ll talk with: ${esc(l.partner || 'a friend')}</b><div class="small muted">They speak first unless you need to start. Hold the button to speak, or type.</div></div></div></div>
    <div class="ex-foot"><button class="btn primary lg block" data-go>Start conversation</button></div></div>`;
  await new Promise(r => view.querySelector('[data-go]').onclick = r);
  // 2) chat
  view.innerHTML = `<div class="ex-shell chat-shell"><div class="ex-top"><a class="icon-btn" href="#/lesson/${l.id}" aria-label="Close">✕</a><div class="ex-bar"><span></span></div><span class="ex-count small muted"></span></div>
    <div class="ex-body chat-body"><div class="chat-q small muted center"></div><div class="chat2"></div></div><div class="ex-foot chat-foot"></div></div>`;
  const chat = view.querySelector('.chat2'), foot = view.querySelector('.chat-foot'), bar = view.querySelector('.ex-bar span'), cnt = view.querySelector('.ex-count'), body = view.querySelector('.chat-body');
  const scroll = () => body.scrollTo({ top: body.scrollHeight, behavior: 'smooth' });
  const partnerMsg = (jp, en) => {
    const m = document.createElement('div'); m.className = 'cmsg them';
    m.innerHTML = `<div class="cm-text">${jpHtml(jp)}</div><div class="cm-tools"><button data-a="play" title="Play">🔊</button><button data-a="furi" title="Pinyin">拼</button><button data-a="tr" title="Translate">文A</button></div><div class="cm-tr hidden small muted">${esc(en)}</div>`;
    m.querySelector('[data-a=play]').onclick = () => speak(jp);
    m.querySelector('[data-a=furi]').onclick = () => m.classList.toggle('no-furi');
    m.querySelector('[data-a=tr]').onclick = () => m.querySelector('.cm-tr').classList.toggle('hidden');
    chat.append(m); furiganize(m); scroll();
    return new Promise(r => speak(jp, { onend: r })).catch(() => { });
  };
  const myMsg = text => { const m = document.createElement('div'); m.className = 'cmsg me'; m.innerHTML = `<div class="cm-text jpf">${esc(text)}</div>`; chat.append(m); scroll(); return m; };
  let turn = 0; const scores = [];
  for (let i = 0; i < D.length; i++) {
    const [who, jp, en, hint] = D[i];
    if (who === 'A') { await Promise.race([partnerMsg(jp, en), sleep(Math.max(1500, jp.length * 280))]); continue; }
    turn++; bar.style.width = `${Math.round(100 * (turn - 1) / turns)}%`; cnt.textContent = `Q${turn} / ${turns}`; view.querySelector('.chat-q').textContent = `Q${turn} / ${turns}`;
    const hintEl = document.createElement('div'); hintEl.className = 'chat-hint'; hintEl.innerHTML = `💡 ${esc(hint || en)} <button class="link small" data-show>Show answer</button>`;
    chat.append(hintEl); scroll();
    hintEl.querySelector('[data-show]').onclick = () => { hintEl.querySelector('[data-show]').outerHTML = `<div class="jpf">${furiganaHtml(jp)}</div>`; furiganize(hintEl); };
    let tries = 0, best = 0;
    for (; ;) {
      const said = await getAnswer(foot);
      if (said == null) { best = Math.max(best, 0); break; } // skipped
      const s = similarity(said, jp); best = Math.max(best, s); tries++;
      const mine = myMsg(said); count('speak');
      if (s >= 70) { mine.classList.add('good'); hintEl.remove(); break; }
      // "Say it like this"
      const fix = document.createElement('div'); fix.className = 'say-like';
      fix.innerHTML = `<div class="sl-head">↻ Say it like this</div><div class="sl-jp">${jpHtml(jp)}</div><div class="small muted">${esc(en)}</div><div class="cm-tools"><button data-a="play">🔊</button></div>`;
      fix.querySelector('[data-a=play]').onclick = () => speak(jp);
      chat.append(fix); furiganize(fix); scroll(); speak(jp);
      if (tries >= 2) { foot.innerHTML = '<button class="btn primary lg block">Continue</button>'; await new Promise(r => foot.querySelector('button').onclick = r); hintEl.remove(); break; }
    }
    scores.push(best);
    for (const t of tasks) if (!t.done && (best >= 50) && t.jp.replace(/〜/g, '').split(/[、…]/).some(part => part && plainOf(jp).includes(plainOf(part)))) t.done = true;
  }
  bar.style.width = '100%';
  // 3) make it yours
  if (l.mine) {
    const box = document.createElement('div'); box.className = 'card make-yours';
    box.innerHTML = `<b>Make it yours</b><div class="small muted">${esc(l.mine.en)}</div><div class="jpf small">… ${esc(l.mine.pattern)}</div>`;
    chat.append(box); scroll();
    const said = await getAnswer(foot, true);
    if (said != null) { myMsg(said); const ok = plainOf(said).includes(plainOf(l.mine.pattern)) || similarity(said, l.mine.pattern) > 60; box.insertAdjacentHTML('beforeend', `<div class="${ok ? 'ok' : 'bad'} small"><b>${ok ? '✓ Nice — that’s your own sentence!' : `Try to use ${esc(l.mine.pattern)} in your sentence.`}</b></div>`); scroll(); await sleep(1400); }
  }
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  finish(view, l, 'convo', { title: 'Conversation complete!', lines: [`Tasks done: ${tasks.filter(t => t.done).length} / ${tasks.length}`, `Average match: <b>${avg}%</b>`], score: avg });
}
// Hold-to-speak button with a keyboard fallback. Resolves to the text (or null if skipped).
function getAnswer(foot, free = false) {
  return new Promise(resolve => {
    const canMic = canRecognize(); let typing = !canMic || getAnswer.typing;
    const draw = () => {
      foot.innerHTML = typing
        ? `<form class="type-row"><input class="jp-in" placeholder="Type in Chinese (characters, or pinyin with tone numbers)" autocomplete="off"><button class="btn primary">Send</button>${canMic ? '<button type="button" class="icon-btn" data-mode title="Speak">🎤</button>' : ''}</form><div class="center"><button class="link small" data-skip>${free ? 'Skip' : 'Skip this line'}</button></div>`
        : `<div class="hold-row"><button class="icon-btn" data-mode title="Type instead">⌨</button><button class="hold-btn" data-hold>${micSvg}<span>Hold to speak</span></button><button class="icon-btn" data-skip title="Skip">»</button></div><div class="heard small center muted"></div>`;
      foot.querySelector('[data-mode]')?.addEventListener('click', () => { typing = !typing; getAnswer.typing = typing; draw(); });
      foot.querySelector('[data-skip]').onclick = () => resolve(null);
      if (typing) {
        const inp = bindIME(foot.querySelector('input')); inp.focus();
        foot.querySelector('form').onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (v) resolve(v); };
      } else {
        const btn = foot.querySelector('[data-hold]'), heard = foot.querySelector('.heard'); let rec = null, active = false;
        const start = e => { e.preventDefault(); if (active) return; active = true; stopSpeaking(); btn.classList.add('rec'); heard.textContent = 'Listening…';
          rec = recognize({ onInterim: t => { heard.textContent = t; } }).then(t => { active = false; btn.classList.remove('rec'); if (t) resolve(t); else heard.textContent = 'I didn’t catch that — hold and try again.'; }).catch(err => { active = false; btn.classList.remove('rec'); heard.textContent = err.message; }); };
        const end = () => { if (active) setTimeout(() => stopRecognize(), 250); };
        btn.addEventListener('pointerdown', start); btn.addEventListener('pointerup', end); btn.addEventListener('pointerleave', end);
        btn.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') start(e); }); btn.addEventListener('keyup', end);
      }
    };
    draw();
  });
}

// ======================= SWIPE REVIEW =======================
async function swipe(view, l) {
  let deck = shuffle(l.phrases.map((p, i) => ({ p, i }))); const hist = []; let known = 0, again = 0; const saved = new Set();
  document.body.classList.add('focus-mode');
  view.innerHTML = `<div class="ex-shell swipe-shell"><div class="ex-top"><a class="icon-btn" href="#/lesson/${l.id}" aria-label="Close">✕</a><b class="grow center small muted">Swipe right if you know it · left if not</b><span class="ex-count small muted"></span></div>
    <div class="ex-body swipe-stage"></div>
    <div class="ex-foot swipe-btns"><button class="sw-b sm" data-a="undo" title="Undo">↺</button><button class="sw-b no" data-a="no" title="Don’t know (←)">✕</button><button class="sw-b sm" data-a="save" title="Save to flashcards">🔖</button><button class="sw-b yes" data-a="yes" title="Know it (→)">✓</button><button class="sw-b sm" data-a="play" title="Listen">🔊</button></div></div>`;
  const stage = view.querySelector('.swipe-stage'), cnt = view.querySelector('.ex-count');
  const draw = () => {
    cnt.textContent = `${deck.length} left`;
    if (!deck.length) return finish(view, l, 'swipe', { title: 'Review done!', lines: [`You knew <b>${known}</b> · still learning <b>${again}</b>`], score: known + again ? Math.round(100 * known / (known + again)) : 100 });
    stage.innerHTML = deck.slice(0, 2).reverse().map((x, n, arr) => `<div class="sw-card ${n === arr.length - 1 ? 'top' : 'under'}"><div class="sw-photo photo" data-photo="${esc(photoOf(l, x.p))}" data-credit></div>
      <div class="sw-panel"><div class="sw-jp">${jpHtml(x.p.j)}</div><div class="sw-ro small">${esc(romajiOf(x.p))}</div><div class="sw-en">${esc(x.p.e)}</div></div><div class="sw-stamp yes">KNOW</div><div class="sw-stamp no">AGAIN</div></div>`).join('');
    hydratePhotos(stage); furiganize(stage);
    const top = stage.querySelector('.sw-card.top'); speak(deck[0].p.j);
    let x0 = null, dx = 0;
    top.onpointerdown = e => { x0 = e.clientX; top.setPointerCapture(e.pointerId); top.classList.add('drag'); };
    top.onpointermove = e => { if (x0 == null) return; dx = e.clientX - x0; top.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`; top.classList.toggle('to-yes', dx > 60); top.classList.toggle('to-no', dx < -60); };
    top.onpointerup = () => { top.classList.remove('drag'); if (Math.abs(dx) > 100) decide(dx > 0); else { top.style.transform = ''; top.classList.remove('to-yes', 'to-no'); } x0 = null; dx = 0; };
  };
  const decide = yes => {
    const top = stage.querySelector('.sw-card.top'); if (!top) return;
    const x = deck.shift(); hist.push({ x, yes });
    top.style.transition = 'transform .3s ease, opacity .3s'; top.style.transform = `translateX(${yes ? 600 : -600}px) rotate(${yes ? 25 : -25}deg)`; top.style.opacity = '0';
    if (yes) { known++; if (l.kind === 'pics') recordHit('word', x.p.j, 'swipe'); } else { again++; deck.splice(Math.min(3, deck.length), 0, x); if (l.kind === 'pics') recordMiss('word', x.p.j, { source: 'swipe' }); }
    setTimeout(draw, 260);
  };
  view.querySelector('.swipe-btns').onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a || !deck.length && a !== 'undo') return;
    if (a === 'yes') decide(true); else if (a === 'no') decide(false); else if (a === 'play') speak(deck[0].p.j);
    else if (a === 'undo') { const h = hist.pop(); if (!h) return; if (h.yes) known--; else { again--; deck.splice(deck.indexOf(h.x), 1); } deck.unshift(h.x); draw(); }
    else if (a === 'save') { const p = deck[0].p; if (saved.has(p.j)) return toast('Already saved'); saved.add(p.j);
      try { addNote('nt-sentence', { Sentence: p.j, Meaning: p.e, MeaningUrdu: p.u || '', Keyword: '', HSK: 'HSK 1' }, getOrCreateDeck(`${ROOT}::Lessons::Saved`).id, ['lesson', 'saved']); toast('🔖 Saved to flashcards (Lessons › Saved)'); } catch (err) { toast(err.message); } }
  };
  const onKey = e => { if (!view.isConnected) return document.removeEventListener('keydown', onKey); if (e.key === 'ArrowRight') decide(true); if (e.key === 'ArrowLeft') decide(false); };
  document.addEventListener('keydown', onKey);
  draw();
}
