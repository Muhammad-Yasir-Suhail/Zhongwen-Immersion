// Dictionary: CC-CEDICT (125k entries), English / pinyin / hanzi (simplified or traditional) search, sentence breakdown, hanzi info, example sentences
import { kv, setKv } from '../store.js';
import { esc, fetchJSON, debounce, toast } from '../util.js';
import { search, lookup } from '../dict.js';
import { liveMarks, tokenize, loadTokenizer, furiganaHtml, hasKanji, isKanjiChar } from '../lang.js';
import { entryHtml } from './common.js';
import { track, refreshKnown } from '../main.js';

export async function render(view, params) {
  track('dictionary');
  view.innerHTML = `<h1>Dictionary</h1><p class="sub">Chinese ⇄ English. Search by English, pinyin (with or without tones — ni3hao3, nihao), simplified or traditional characters, or paste a whole sentence.</p>
    <input type="search" class="dq" style="width:100%;font-size:20px;padding:12px 16px" placeholder="e.g. xuexi · xue2xi2 · 学习 · 學習 · study · 我今天在家学习汉语" value="${esc(params.q || '')}" autofocus>
    <div class="small muted hint" style="margin:6px 2px 14px"></div>
    <div class="split"><div class="results"></div><div class="side"></div></div>`;
  const inp = view.querySelector('.dq'), results = view.querySelector('.results'), side = view.querySelector('.side'), hint = view.querySelector('.hint');
  const hist = kv('dictHistory', []);
  const showHistory = () => { results.innerHTML = hist.length ? `<h3>Recent searches</h3>${hist.map(h => `<a class="pill jpf" style="margin:3px;font-size:14px" href="#/dictionary?q=${encodeURIComponent(h)}">${esc(h)}</a>`).join('')}` : '<div class="empty">Start typing to search 125,000+ entries.</div>'; side.innerHTML = ''; };
  const run = async () => {
    const q = inp.value.trim();
    if (!q) { hint.textContent = ''; showHistory(); return; }
    const isLatin = /^[\x00-\x7f]+$/.test(q);
    hint.textContent = isLatin && /[1-5]/.test(q) ? `Searching as pinyin: ${liveMarks(q)}` : '';
    results.innerHTML = '<div class="muted">Searching…</div>';
    let entries = await search(q, 40);
    // sentence or inflected form: tokenize and look up each content word
    let parsed = '';
    if (!isLatin && (entries.length === 0 || q.length > 4)) {
      await loadTokenizer();
      const toks = tokenize(q).filter(t => t.pos !== 'punct' && t.pos !== 'latin');
      if (toks.length > 1 || entries.length === 0) {
        const bases = [...new Set(toks.map(t => t.surface_form))];
        parsed = `<div class="card flat" style="margin-bottom:12px"><div class="small muted">Sentence breakdown — click a word</div><div class="sent-jp" style="font-size:22px" data-sentence="${esc(q)}">${furiganaHtml(q)}</div></div>`;
        if (!entries.length) for (const b of bases.slice(0, 8)) entries.push(...(await lookup(b, 3)));
      }
    }
    if (inp.value.trim() !== q) return;
    results.innerHTML = parsed + (entries.length ? entries.map(e => entryHtml(e, { mine: true })).join('') : '<div class="empty">No results</div>');
    if (!hist.includes(q)) { hist.unshift(q); hist.length = Math.min(hist.length, 30); setKv('dictHistory', hist); }
    // side: hanzi + examples for the top entry
    const top = entries[0];
    if (!top) { side.innerHTML = ''; return; }
    const word = top.k[0] || top.r[0];
    const kanjiData = await fetchJSON('data/kanji.json');
    const ks = [...new Set([...(hasKanji(q) ? q : word)].filter(isKanjiChar))].slice(0, 6).map(c => kanjiData.find(k => k.c === c)).filter(Boolean);
    const ex = (await fetchJSON('data/examples.json')).filter(e => e[0].includes(word)).sort((a, b) => a[4] - b[4] || a[0].length - b[0].length).slice(0, 8);
    const known = new Set(kv('knownWords', [])); const ur = await fetchJSON('data/urdu.json');
    side.innerHTML = `<div class="card"><div class="spread"><b class="jpf" style="font-size:20px">${esc(word)}</b><button class="btn sm" data-known="${esc(word)}">${known.has(word) ? '✓ Known' : 'Mark as known'}</button></div>
      ${ks.length ? `<h3>Hanzi</h3>${ks.map(k => `<a href="#/kanji/${k.c}" class="row" style="text-decoration:none;color:inherit;margin-bottom:8px"><span class="jpf" style="font-size:36px">${k.c}</span><span><b>${esc(k.m.slice(0, 3).join(', '))}</b><br><span class="small muted jpf">${esc(k.on.slice(0, 3).join(', '))}${k.t ? ` · trad. ${esc(k.t)}` : ''}</span></span></a>`).join('')}` : ''}
      <h3>Example sentences</h3>${ex.length ? ex.map(e => `<div style="margin-bottom:10px" data-sentence="${esc(e[0])}"><span class="jpf" style="font-size:17px">${furiganaHtml(e[0])}</span> <button class="audio-btn" style="width:28px;height:28px;font-size:12px" data-tts="${esc(e[0])}">🔊</button><div class="small muted">${esc(e[1])}</div>${ur[e[0]] ? `<div class="ur" lang="ur" dir="rtl">${esc(ur[e[0]])}</div>` : ''}</div>`).join('') : '<p class="muted small">No examples found.</p>'}</div>`;
    side.querySelector('[data-known]').onclick = ev => {
      const w = ev.target.dataset.known; const list = new Set(kv('knownWords', []));
      list.has(w) ? list.delete(w) : list.add(w); setKv('knownWords', [...list]); refreshKnown();
      ev.target.textContent = list.has(w) ? '✓ Known' : 'Mark as known'; toast(list.has(w) ? 'Marked as known' : 'Unmarked');
    };
  };
  inp.addEventListener('input', debounce(run, 250));
  if (params.q) run(); else showHistory();
}
