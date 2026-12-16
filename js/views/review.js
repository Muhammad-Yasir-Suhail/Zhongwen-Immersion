// The flashcard reviewer (Anki-style)
import { get, put, kv } from '../store.js';
import { esc, fmtIvl, toast, modal, diffHtml, $ } from '../util.js';
import { Session, confFor, suspend, bury, invalidate, NEW, LEARN, REVIEW } from '../sched.js';
import { renderTemplate } from '../template.js';
import { furiganize, hideKnownRuby, speak, bindIME, isJapanese, toHira, canRecognize, recognize, similarity, isKanjiChar, stopSpeaking } from '../lang.js';
import { drawQuiz, strokeSteps } from '../stroke.js';
import { track, refreshKnown, updateBadge } from '../main.js';
import { updateNote } from '../notes.js';
import { fieldEditorHtml, bindFieldEditor, readFields } from './common.js';
import { recordMiss, recordHit, logResult } from '../mastery.js';

// Map a note to the tracked item it teaches: [kind, key]
function itemOf(n) {
  if (!n) return null;
  if (n.mid === 'nt-vocab' || n.mid === 'nt-mining') return n.fields.Word ? ['word', n.fields.Word] : null;
  if (n.mid === 'nt-kanji') return ['kanji', n.fields.Hanzi];
  if (n.mid === 'nt-kana') return ['kana', n.fields.Syllable];
  if (n.mid === 'nt-grammar') { const g = n.tags.find(t => /^g\d+$/.test(t)); return g ? ['grammar', g] : null; }
  return null;
}

export async function render(view, params) {
  const did = +params.deck;
  const deck = get('decks', did);
  if (!deck) { view.innerHTML = '<div class="empty">Deck not found. <a href="#/decks">Back to decks</a></div>'; return; }
  track('srs');
  const sess = new Session(did);
  let card = null, showingAnswer = false, startTime = 0, typed = null, drawRes = null, speakRes = null, waitTimer = null;

  view.innerHTML = `<div class="reviewer">
    <div class="rev-top"><a href="#/decks">← ${esc(deck.name.split('::').pop())}</a><span class="counts"></span><span class="row"><button class="btn sm ghost" data-act="edit" title="Edit (E)">Edit</button><button class="btn sm ghost" data-act="more">More ▾</button></span></div>
    <div class="rev-card"><span class="flag"></span><div class="rev-content"></div></div>
    <div class="rev-bottom"></div>
    <p class="small muted" style="text-align:center;margin-top:18px">Space: show answer / Good · 1–4: answer · R: replay audio · E: edit · Ctrl+Z: undo · @: suspend · -: bury</p>
  </div>`;
  const content = view.querySelector('.rev-content'), bottom = view.querySelector('.rev-bottom'), countsEl = view.querySelector('.counts'), cardEl = view.querySelector('.rev-card');

  const counts = () => {
    const c = sess.counts();
    const cur = card ? (card.queue === 0 ? 'n' : card.queue === 1 ? 'l' : 'r') : '';
    countsEl.innerHTML = `<b class="c-new ${cur === 'n' ? 'cur' : ''}">${c.new}</b><b class="c-learn ${cur === 'l' ? 'cur' : ''}">${c.learn}</b><b class="c-review ${cur === 'r' ? 'cur' : ''}">${c.review}</b>`;
  };
  const fieldsFor = c => get('notes', c.nid).fields;
  const tmplFor = c => { const n = get('notes', c.nid); const nt = get('notetypes', n.mid); return nt.cloze ? nt.tmpls[0] : nt.tmpls[c.ord]; };

  async function post(side) {
    await furiganize(content);
    hideKnownRuby(content);
    content.querySelectorAll('.strokes-slot').forEach(el => strokeSteps(el, el.dataset.char));
    if (side === 'q') {
      const inp = content.querySelector('[data-type-answer]');
      if (inp) { if (isJapanese(inp.dataset.typeAnswer) || /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/i.test(inp.dataset.typeAnswer)) bindIME(inp); inp.focus(); inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); typed = inp.value; showAnswer(); } }); }
      content.querySelectorAll('.draw-slot').forEach(el => drawQuiz(el, el.dataset.char, { onDone: r => { drawRes = r; setTimeout(showAnswer, 700); } }));
      content.querySelectorAll('.speak-slot').forEach(el => speakWidget(el, el.dataset.text));
    } else {
      const res = content.querySelector('.typed-result');
      if (res) {
        const exp = res.dataset.expected; const given = (typed ?? '').trim();
        const norm = s => toHira(s.toLowerCase().replace(/[\s。、.,!?！？]/g, ''));
        const alts = exp.split(/[;,、／/]/).map(norm).filter(Boolean);
        const ok = given && (alts.includes(norm(given)) || norm(given) === norm(exp));
        res.innerHTML = given ? (ok ? `<div class="typed-ok">✓ ${esc(given)}</div>` : `<div>${diffHtml(norm(given), alts[0] || norm(exp))}</div><div class="small muted">your answer vs. correct</div>`) : '';
        typed = ok ? 'ok' : given ? 'bad' : null;
      }
      const sr = content.querySelector('.speak-result');
      if (sr && speakRes) sr.innerHTML = `<div class="small">You said: <span class="jpf">${esc(speakRes.text)}</span> — <b class="${speakRes.score >= 75 ? 'ok' : 'bad'}">${speakRes.score}%</b></div>`;
    }
    const conf = confFor(card.odid || card.did);
    const first = content.querySelector('.tts');
    if (conf.autoplay && first && (side === 'q' || !content.querySelector('.rev-content .tts[data-played]'))) speak(first.dataset.tts);
  }
  function speakWidget(el, text) {
    if (!canRecognize()) { el.innerHTML = '<div class="small muted">Say it out loud, then reveal. (Speech recognition needs Chrome/Edge.)</div>'; return; }
    el.innerHTML = `<div style="margin-top:12px"><button class="btn" type="button">🎤 Speak</button> <span class="small muted sp-out"></span></div>`;
    const b = el.querySelector('button'), out = el.querySelector('.sp-out');
    b.onclick = async () => {
      b.disabled = true; out.innerHTML = '<span class="rec-dot"></span> listening…';
      try { const t = await recognize({ onInterim: s => out.textContent = s }); speakRes = { text: t, score: similarity(t, text) }; out.innerHTML = `${esc(t)} — <b>${speakRes.score}%</b>`; }
      catch (e) { out.textContent = e.message; }
      b.disabled = false;
    };
  }

  function showCard() {
    clearTimeout(waitTimer); stopSpeaking();
    card = sess.next(); showingAnswer = false; typed = null; drawRes = null; speakRes = null;
    counts();
    if (!card) return finished();
    const fields = fieldsFor(card);
    content.innerHTML = renderTemplate(tmplFor(card).q, fields, { side: 'q', cardOrd: card.ord });
    cardEl.querySelector('.flag').textContent = card.flag ? ['', '🚩', '🟧', '🟩', '🟦', '🩷', '🩵', '🟪'][card.flag] : '';
    bottom.innerHTML = `<button class="btn primary lg" data-act="show">Show answer</button>`;
    startTime = Date.now();
    post('q');
  }
  function showAnswer() {
    if (!card || showingAnswer) return;
    showingAnswer = true; stopSpeaking();
    const fields = fieldsFor(card);
    const front = renderTemplate(tmplFor(card).q, fields, { side: 'q', cardOrd: card.ord }).replace(/<div><input class="typein"[^>]*><\/div>/, '').replace(/<div class="(draw|speak)-slot"[^>]*><\/div>/g, '');
    content.innerHTML = renderTemplate(tmplFor(card).a, fields, { side: 'a', frontSide: front, cardOrd: card.ord });
    const pv = sess.preview(card);
    const lbl = ['Again', 'Hard', 'Good', 'Easy'], cls = ['again', 'hard', 'good', 'easy'];
    let suggest = 3;
    if (typed === 'bad' || (drawRes && drawRes.mistakes > 2) || (speakRes && speakRes.score < 50)) suggest = 1;
    else if (drawRes && drawRes.mistakes > 0) suggest = 2;
    bottom.innerHTML = pv.map((p, i) => `<button class="ans-btn ${cls[i]}" data-ease="${i + 1}" ${suggest === i + 1 ? 'style="outline:2px solid currentColor"' : ''}><small>${fmtIvl(p.ivl)}</small><b>${lbl[i]}</b></button>`).join('');
    bottom.dataset.suggest = suggest;
    post('a');
    const answerHr = content.querySelector('#answer'); if (answerHr && answerHr.getBoundingClientRect().top > innerHeight * .7) answerHr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function answer(ease) {
    if (!card || !showingAnswer) return;
    const item = itemOf(get('notes', card.nid));
    sess.answer(card, ease, Date.now() - startTime);
    import('../game.js').then(g => { g.gain(ease === 1 ? 1 : card.type === NEW ? 3 : 2, 'review'); g.count('reviews'); });
    if (item && card.type !== NEW) { if (ease === 1) recordMiss(item[0], item[1], { source: 'flashcards' }); else if (ease >= 3) recordHit(item[0], item[1], 'flashcards'); }
    if (speakRes) logResult('speaking', speakRes.score);
    if (sess.leech) { toast('Leech: this card keeps being forgotten — tagged "leech"'); sess.leech = false; }
    updateBadge(); showCard();
  }
  function finished() {
    const nextDue = sess.nextLearnDue();
    if (nextDue) {
      const mins = Math.max(1, Math.round((nextDue - Date.now()) / 60000));
      content.innerHTML = `<h2>Waiting for learning cards</h2><p class="muted">The next learning card is due in ${mins} minute${mins > 1 ? 's' : ''}.</p>`;
      bottom.innerHTML = `<button class="btn" data-act="ahead">Study it now</button><a class="btn" href="#/decks">Back to decks</a>`;
      waitTimer = setTimeout(showCard, Math.min(nextDue - Date.now() + 500, 2147483647));
      return;
    }
    refreshKnown();
    content.innerHTML = `<div style="font-size:48px">🎉</div><h2>Congratulations! You have finished this deck for now.</h2>
      <p class="muted">Keep the momentum: read, listen or watch something in Chinese.</p>
      <div class="row" style="justify-content:center"><a class="btn" href="#/immersion">▶ Immersion</a><a class="btn" href="#/reader">読 Reading</a><a class="btn" href="#/listening">聞 Listening</a></div>`;
    bottom.innerHTML = `<a class="btn" href="#/decks">Back to decks</a><button class="btn" data-act="custom">Custom study…</button>`;
  }
  async function editCurrent() {
    if (!card) return;
    const note = get('notes', card.nid), nt = get('notetypes', note.mid);
    const m = modal(`<h2>Edit note</h2>${fieldEditorHtml(nt, note.fields)}<label class="field">Tags<input type="text" data-tags value="${esc(note.tags.join(' '))}"></label><div class="actions"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Save</button></div>`, { wide: true });
    bindFieldEditor(m.el);
    const save = () => { note.fields = { ...note.fields, ...readFields(m.el) }; note.tags = m.el.querySelector('[data-tags]').value.split(/\s+/).filter(Boolean); updateNote(note); m.close(); showingAnswer ? (showingAnswer = false, showAnswer()) : showCard(); };
    m.el.querySelector('[data-x]').onclick = () => m.close();
    m.el.querySelector('[data-ok]').onclick = save;
    m.el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) save(); });
  }
  function moreMenu() {
    if (!card) return;
    const note = get('notes', card.nid);
    const m = modal(`<h2>Card actions</h2><div class="grid tight">
      <button class="btn" data-a="bury">Bury card (-)</button><button class="btn" data-a="buryNote">Bury note</button>
      <button class="btn" data-a="suspend">Suspend card (@)</button><button class="btn" data-a="mark">${note.tags.includes('marked') ? 'Unmark' : 'Mark'} note (*)</button>
      ${[1, 2, 3, 4, 5, 6, 7].map(f => `<button class="btn" data-a="flag${f}">${['', '🚩 Red', '🟧 Orange', '🟩 Green', '🟦 Blue', '🩷 Pink', '🩵 Turquoise', '🟪 Purple'][f]} (Ctrl+${f})</button>`).join('')}
      <button class="btn" data-a="flag0">Clear flag</button><button class="btn" data-a="info">Card info</button><a class="btn" href="#/browse?q=nid:${card.nid}">Open in browser</a>
    </div><div class="card-info"></div>`);
    m.el.onclick = e => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'info') { m.el.querySelector('.card-info').innerHTML = cardInfo(card); return; }
      act(a); m.close();
    };
  }
  function act(a) {
    const note = get('notes', card.nid);
    if (a === 'bury') { bury([card]); toast('Card buried'); }
    else if (a === 'buryNote') { bury([...sess.q.neu, ...sess.q.rev, ...sess.q.learn, card].filter(c => c.nid === card.nid)); toast('Note buried'); }
    else if (a === 'suspend') { suspend([card]); toast('Card suspended'); }
    else if (a === 'mark') { note.tags = note.tags.includes('marked') ? note.tags.filter(t => t !== 'marked') : [...note.tags, 'marked']; put('notes', note); toast('Updated'); return; }
    else if (a.startsWith('flag')) { card.flag = +a.slice(4); put('cards', card); cardEl.querySelector('.flag').textContent = card.flag ? ['', '🚩', '🟧', '🟩', '🟦', '🩷', '🩵', '🟪'][card.flag] : ''; return; }
    invalidate(); sess.reload(); showCard();
  }
  const onClick = e => {
    const b = e.target.closest('[data-act],[data-ease]'); if (!b || !view.contains(b)) return;
    if (b.dataset.ease) return answer(+b.dataset.ease);
    const a = b.dataset.act;
    if (a === 'show') { const inp = content.querySelector('[data-type-answer]'); if (inp) typed = inp.value; showAnswer(); }
    else if (a === 'edit') editCurrent(); else if (a === 'more') moreMenu();
    else if (a === 'ahead') { clearTimeout(waitTimer); const l = sess.q.learn[0]; if (l) { l.due = Date.now(); showCard(); } }
    else if (a === 'custom') location.hash = `#/decks?custom=${did}`;
  };
  const onKey = e => {
    if (document.querySelector('.modal-back')) return;
    if (e.target.matches('input, textarea, [contenteditable]')) return;
    if (e.ctrlKey && e.key === 'z') { e.preventDefault(); const c = sess.undo(); if (c) { toast('Undone'); sess.forced = c; showCard(); } return; }
    if (e.ctrlKey && /^[0-7]$/.test(e.key)) { e.preventDefault(); act('flag' + e.key); return; }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); showingAnswer ? answer(+bottom.dataset.suggest || 3) : showAnswer(); }
    else if (showingAnswer && /^[1-4]$/.test(e.key)) answer(+e.key);
    else if (e.key === 'r' || e.key === 'R') { const t = content.querySelector('.tts'); if (t) speak(t.dataset.tts); }
    else if (e.key === 'e') editCurrent();
    else if (e.key === '@') act('suspend'); else if (e.key === '-') act('bury'); else if (e.key === '*') act('mark');
  };
  view.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  showCard();
  return () => { document.removeEventListener('keydown', onKey); clearTimeout(waitTimer); stopSpeaking(); };
}

function cardInfo(c) {
  const types = ['New', 'Learning', 'Review', 'Relearning'];
  return `<table class="field-tbl"><tr><td>Type</td><td>${types[c.type]}</td></tr><tr><td>Interval</td><td>${fmtIvl(c.ivl || 0)}</td></tr><tr><td>Stability</td><td>${(c.s || 0).toFixed(1)} days</td></tr><tr><td>Difficulty</td><td>${(c.d || 0).toFixed(1)} / 10</td></tr><tr><td>Reviews</td><td>${c.reps || 0}</td></tr><tr><td>Lapses</td><td>${c.lapses || 0}</td></tr></table>`;
}
