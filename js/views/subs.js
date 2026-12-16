// Our own subtitles for YouTube videos, shown as a scrolling lyric sheet under the video: every word has its
// tone-coloured pinyin above, a short meaning below and a colour bar for its word type; the word being spoken is boxed; the
// English line sits under each Chinese line. Tap a word for its meaning, tap a line to jump to it.
// Tools: previous / repeat / next line, auto-pause after each line, pinyin / word meanings / English on/off, timing fix.
// Subtitles come from a file the learner loads (.srt / .vtt / .ass) or are made by AI, and are kept per video.
import { kv, setKv } from '../store.js';
import { esc, toast, readFileText } from '../util.js';
import { loadTokenizer, tokenize, rubyHtml, hasKanji, readingOf, tonesOf, toTrad } from '../lang.js';
import { parseSubs } from './immersion.js';
import { aiAvailable, aiSettings, askJSON } from '../ai.js';

const key = id => `subs:${id}`;
export const savedSubs = id => kv(key(id), null);
const saveSubs = (id, s) => setKv(key(id), s);
const prefs = () => ({ furi: true, romaji: true, en: true, pause: false, ...kv('subPrefs', {}) });
const setPref = (k, v) => { const p = prefs(); p[k] = v; setKv('subPrefs', p); };

// ---------- lyric-style line: tone-coloured pinyin / word / short meaning, colour bar by word type ----------
const PUNCT = /^[，。！？、；：!?…·「」『』《》（）()“”‘’—～~\s"',.]+$/;
const CLS = { noun: 'n', verb: 'v', adj: 'a', particle: 'p', link: 'x', adverb: 'd', measure: 'x' };
const wcls = t => CLS[t.pos] || 'o';
function wordsOf(text) {
  const words = []; let pos = 0;
  for (const t of tokenize(String(text).replace(/\n/g, ' '))) {
    const s = t.surface_form; const start = pos; pos += s.length;
    if (!s.trim()) continue;
    const last = words[words.length - 1];
    if (last && PUNCT.test(s)) { last.s += s; last.punct = (last.punct || '') + s; continue; }
    if (PUNCT.test(s)) { words.push({ s, toks: [], cls: 'q', start }); continue; }
    words.push({ s, toks: [t], cls: wcls(t), head: t, start });
  }
  return words;
}
const pinyinHtml = rd => String(rd).split(/\s+/).filter(Boolean).map(x => `<b class="t${tonesOf(x)[0] || 5}">${esc(x)}</b>`).join(' ');
const shortGloss = g => { const x = String(g || '').split(/[;/]/)[0].replace(/\(.*?\)|\[.*?\]/g, '').trim(); return x.length > 16 ? x.slice(0, 15) + '…' : x; };
export function lineHtml(text) {
  return wordsOf(text).map(w => {
    if (!w.toks.length) return `<span class="w c-q"><span class="w-f">&nbsp;</span><span class="w-j">${esc(w.s)}</span><span class="w-r">&nbsp;</span></span>`;
    const h = w.head; const body = w.s.slice(0, w.s.length - (w.punct || '').length);
    const rd = hasKanji(body) ? (h.reading || readingOf(body)) : '';
    const mean = hasKanji(body) ? shortGloss(h.gloss) : '';
    return `<span class="w c-${w.cls} tok" data-c="${w.start}" data-w="${esc(body)}" data-s="${esc(body)}" data-r="${esc(rd)}"><span class="w-f">${rd ? pinyinHtml(rd) : '&nbsp;'}</span><span class="w-j">${esc(toTrad(body))}${w.punct ? `<i>${esc(w.punct)}</i>` : ''}</span><span class="w-r">${mean ? esc(mean) : '&nbsp;'}</span></span>`;
  }).join('');
}

// ---------- AI: English for every line, or whole subtitles from the video ----------
async function translateAll(cues, onProgress) {
  const en = [];
  for (let i = 0; i < cues.length; i += 40) {
    const part = cues.slice(i, i + 40);
    const r = await askJSON({ system: 'You translate Chinese (Mandarin) subtitles into natural, short English subtitles. Keep the same number of lines, same order.',
      content: 'Translate each line:\n' + part.map((c, k) => `${k + 1}. ${c.text.replace(/\n/g, ' ')}`).join('\n'),
      schema: { type: 'object', properties: { lines: { type: 'array', items: { type: 'string' } } }, required: ['lines'], additionalProperties: false }, effort: 'low', maxTokens: 4000 });
    part.forEach((c, k) => en.push({ start: c.start, end: c.end, text: r.lines?.[k] || '' }));
    onProgress?.(Math.min(cues.length, i + 40), cues.length);
  }
  return en;
}
// Google Gemini can watch a public YouTube video itself and write timed subtitles.
async function geminiSubs(id) {
  const { provider, key: apiKey, model } = aiSettings();
  if (provider !== 'gemini' || !apiKey) throw new Error('Making subtitles from the video needs a Google Gemini key: Settings → AI → Google Gemini.');
  const m = /gemini/.test(model) ? model : 'gemini-2.5-flash';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({ contents: [{ parts: [{ file_data: { file_uri: `https://www.youtube.com/watch?v=${id}` } }, { text: 'Transcribe every line of Mandarin Chinese speech (or lyrics) in this video as subtitles in simplified Chinese characters, exactly as spoken, with natural English translations. Start and end are seconds from the start of the video. Return JSON: {"lines":[{"start":0.0,"end":2.5,"ja":"…","en":"…"}]}' }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Gemini: ' + (j.error?.message || r.status));
  const text = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  const lines = (JSON.parse(text).lines || []).filter(l => l.ja);
  if (!lines.length) throw new Error('Gemini found no speech in this video.');
  return { ja: lines.map(l => ({ start: +l.start, end: +l.end, text: l.ja })), en: lines.map(l => ({ start: +l.start, end: +l.end, text: l.en || '' })), src: 'ai' };
}

// ---------- YouTube's own captions (Android app: read when YouTube's player loads them) ----------
export function json3Cues(text) {
  const out = [];
  let j; try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch { j = null; }
  if (!j && /<p\s/.test(text)) { // YouTube's XML caption format
    const doc = new DOMParser().parseFromString(text, 'text/xml');
    for (const el of doc.querySelectorAll('p')) { const t = el.textContent.trim(); if (!t) continue; const st = +el.getAttribute('t') / 1000; out.push({ start: st, end: st + (+el.getAttribute('d') || 2000) / 1000, text: t }); }
    j = { events: [] };
  }
  if (!j) return [];
  for (const e of j?.events || []) {
    if (!e.segs) continue;
    const t = e.segs.map(x => x.utf8 || '').join('').replace(/\u200b/g, '').trim();
    if (!t) continue;
    const start = (e.tStartMs || 0) / 1000; const cue = { start, end: start + (e.dDurationMs || 2000) / 1000, text: t };
    if (e.segs.length > 1) { let c = 0; cue.w = e.segs.map(x => { const r = [(x.tOffsetMs || 0) / 1000, c]; c += (x.utf8 || '').length; return r; }); } // word timing (automatic captions)
    out.push(cue);
  }
  out.sort((a, b) => a.start - b.start);
  for (let i = 0; i + 1 < out.length; i++) if (out[i].end > out[i + 1].start) out[i].end = Math.max(out[i].start + 0.3, out[i + 1].start);
  return out.filter((c, i) => !(i && c.text === out[i - 1].text && (out[i - 1].end = Math.max(out[i - 1].end, c.end))));
}

// ---------- the bar ----------
/**
 * host: element to fill. p: { id, time(), seek(t), pause(), play(), playing() , onLine(cue) }
 * Returns { tick(), line(), destroy() }.
 */
export function subtitleBar(host, p) {
  let subs = savedSubs(p.id); let idx = -1, pausedAt = -1, shownKey = '';
  const P = prefs();
  host.classList.add('vp-subs');
  const offset = () => subs?.offset || 0;
  const find = (list, t) => { if (!list) return -1; for (let i = 0; i < list.length; i++) { if (t >= list[i].start && t <= list[i].end + 0.15) return i; if (list[i].start > t) break; } return -1; };
  const enFor = c => { if (!c || !subs?.en?.length) return ''; const mid = (c.start + c.end) / 2; return subs.en.find(e => mid >= e.start - 0.3 && mid <= e.end + 0.3)?.text || ''; };

  // Android app: take YouTube's own Chinese captions (and its English translation) when the player loads them
  const onCaptions = async e => {
    const d = e.detail; if (d.id !== p.id || (subs && (subs.src === 'file' || subs.src === 'ai') && d.type === 'ja')) return;
    const cues = json3Cues(d.text); if (!cues.length) return;
    if (d.type === 'en') { if (!subs || subs.en?.length) return; subs.en = cues; saveSubs(p.id, subs); subs.ja.forEach((c, i) => { const el = lineEl(i)?.querySelector('.sl-en'); if (el) el.textContent = enFor(c); }); p.onEnglish?.(); return; }
    const rank = k => k === 'translated' ? 0 : k === 'asr' ? 1 : 2; // the channel's own > automatic > auto-translated
    if (subs?.src === 'youtube' && rank(subs.kind) > rank(d.kind || 'manual')) return;
    if (subs?.src === 'youtube' && (subs.kind || '') === (d.kind || '') && subs.ja.length === cues.length) return; // already have these
    subs = { ja: cues, en: subs?.src === 'youtube' ? subs.en || [] : [], offset: subs?.offset || 0, src: 'youtube', kind: d.kind || 'manual' };
    saveSubs(p.id, subs);
    await loadTokenizer(); shell(); p.onReady?.();
  };
  window.addEventListener('yt-captions', onCaptions);
  const early = window.__nn?.capStore?.[p.id];
  if (early) setTimeout(() => { if (early.ja && !subs) onCaptions({ detail: early.ja }); if (early.en) onCaptions({ detail: early.en }); });
  // Website: the local server fetches YouTube's subtitles for this video
  let fetching = false;
  const fromServer = async () => {
    if (window.ZhongwenApp?.android || !/^https?:$/.test(location.protocol) || (subs?.ja?.length && (subs.src !== 'youtube' || subs.en?.length))) return;
    fetching = true; if (!subs?.ja?.length) shell();
    try {
      const r = await fetch('/yt-captions?v=' + encodeURIComponent(p.id)); const d = r.ok ? await r.json() : {};
      fetching = false;
      if (d.ja) await onCaptions({ detail: { id: p.id, kind: d.kind, type: 'ja', text: d.ja } });
      if (!d.en && d.needsEn && d.ja) { try { d.en = (await (await fetch('/yt-captions?en=1&v=' + encodeURIComponent(p.id))).json()).en; } catch { /* no English */ } }
      if (d.en) await onCaptions({ detail: { id: p.id, kind: d.kind, type: 'en', text: d.en } });
      if (!d.ja && !subs?.ja?.length) { host.dataset.none = r.status === 404 ? 'old' : d.tracks === 0 ? 'none' : d.tracks === -2 ? 'busy' : d.status === 'LOGIN_REQUIRED' ? 'blocked' : 'fail'; shell(); if (d.from || host.dataset.none === 'blocked') p.onNoSubs?.(d.from || ''); if (d.tracks === -2 && !fromServer.retried) { fromServer.retried = true; setTimeout(() => { if (host.isConnected) fromServer(); }, 30000); } }
    } catch { fetching = false; if (!subs?.ja?.length) shell(); }
  };

  let userScrollAt = 0, nowWord = null;
  const shell = () => {
    if (!subs?.ja?.length) {
      host.classList.remove('has-subs');
      if (fetching) { host.innerHTML = '<div class="sub-empty"><b>Getting YouTube\'s subtitles…</b></div>'; return; }
      const msg = host.dataset.none === 'old' ? 'The app\'s server is an older version that can\'t get YouTube\'s subtitles. Close the start.bat window and run start.bat again, then reload this page.'
        : host.dataset.none === 'none' ? 'This video has no subtitles on YouTube. Load a subtitle file or make them with AI.'
        : host.dataset.none === 'busy' ? 'This video has no Chinese subtitles, and YouTube isn\'t translating them for the app right now, so the video shows YouTube\'s auto-translated Chinese captions instead. Try again later for tappable ones, or load a subtitle file / make them with AI.'
        : host.dataset.none === 'blocked' ? 'On this website YouTube doesn\'t let the app read subtitles, so the video shows YouTube\'s own Chinese captions instead (auto-translated when needed). For tappable subtitles, use the Android app or run the app on your computer with start.bat.'
        : host.dataset.none === 'fail' ? 'YouTube didn\'t send subtitles for this video just now. Try again in a minute, or load a subtitle file / make them with AI.'
        : window.ZhongwenApp?.android ? 'Play the video: YouTube\'s Chinese subtitles turn into tappable subtitles here (if the video has them). Or load a file / make them with AI.' : 'Get word-by-word subtitles with tone-coloured pinyin, word meanings and English for this video.';
      host.innerHTML = `<div class="sub-empty"><b>Tappable subtitles</b><span class="small">${msg}</span>
        <div class="row"><label class="btn sm">📄 Load subtitle file<input type="file" accept=".srt,.vtt,.ass,.ssa,.txt" hidden data-file></label>
        <button class="btn sm" data-ai>✨ Make them with AI</button></div></div>`;
      return;
    }
    host.classList.add('has-subs'); host.classList.toggle('compact', !!p.compact);
    const view = () => { host.classList.toggle('no-furi', !P.furi); host.classList.toggle('no-romaji', !P.romaji); host.classList.toggle('no-en', !P.en); };
    host.innerHTML = `<div class="sub-list" aria-live="polite">${subs.ja.map((c, i) => `<div class="sl" data-i="${i}"><div class="sl-ja">${lineHtml(c.text)}</div><div class="sl-en">${esc(enFor(c))}</div></div>`).join('')}</div>
      <div class="sub-tools">
        <button class="sb" data-s="prev" title="Previous line">⏮</button><button class="sb" data-s="again" title="Repeat this line">↻</button><button class="sb" data-s="next" title="Next line">⏭</button>
        <button class="sb ${P.pause ? 'on' : ''}" data-s="pause" title="Pause after every line">⏸<small>Auto</small></button>
        <button class="sb ${P.furi ? 'on' : ''}" data-s="furi" title="Pinyin">拼</button>
        <button class="sb ${P.romaji ? 'on' : ''}" data-s="romaji" title="Word meanings">Aa</button>
        <button class="sb ${P.en ? 'on' : ''}" data-s="en" title="English line">EN</button>
        <button class="sb" data-s="early" title="Subtitles 0.5 s earlier">−½s</button><button class="sb" data-s="late" title="Subtitles 0.5 s later">+½s</button>
        <button class="sb" data-s="more" title="More">⋯</button></div>`;
    view(); shell.view = view;
    const list = host.querySelector('.sub-list');
    list.addEventListener('wheel', () => { userScrollAt = Date.now(); }, { passive: true });
    list.addEventListener('touchmove', () => { userScrollAt = Date.now(); }, { passive: true });
    shownKey = ''; nowWord = null; paint(true);
  };
  const lineEl = i => host.querySelector(`.sl[data-i="${i}"]`);
  const paint = (force = false) => {
    if (!subs?.ja?.length) return;
    const t = p.time() - offset(); const i = find(subs.ja, t);
    const k = String(i); if (k === shownKey && !force) return; shownKey = k;
    if (i >= 0) idx = i;
    host.querySelectorAll('.sl.cur').forEach(el => el.classList.remove('cur'));
    const el = lineEl(idx); if (!el) return;
    el.classList.add('cur');
    const list = host.querySelector('.sub-list');
    if (list && Date.now() - userScrollAt > 4000) list.scrollTo({ top: Math.max(0, list.scrollTop + el.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight * 0.28), behavior: force ? 'auto' : 'smooth' });
    if (i >= 0) p.onLine?.(subs.ja[i], enFor(subs.ja[i]));
  };
  // box the word being spoken: YouTube's word timing when there is one, otherwise spread over the line
  const markWord = () => {
    const c = subs.ja[idx]; const el = lineEl(idx); if (!c || !el) return;
    const t = p.time() - offset(); let ci = -1;
    if (t >= c.start && t <= c.end + 0.15) {
      if (c.w) { for (const [o, n] of c.w) if (t - c.start >= o) ci = n; }
      else ci = Math.floor(Math.min(0.999, (t - c.start) / Math.max(0.4, (c.end - c.start) * 0.92)) * c.text.length);
    }
    let w = null; if (ci >= 0) for (const x of el.querySelectorAll('.w.tok')) { if (+x.dataset.c <= ci) w = x; else break; }
    if (w !== nowWord) { nowWord?.classList.remove('now'); w?.classList.add('now'); nowWord = w; }
  };
  const tick = () => {
    if (!subs?.ja?.length) return;
    paint(); markWord();
    if (P.pause && idx >= 0 && p.playing()) { const c = subs.ja[idx]; const t = p.time() - offset(); if (t > c.end - 0.05 && t < c.end + 0.6 && pausedAt !== idx) { pausedAt = idx; p.pause(); } }
  };
  const go = i => { if (!subs?.ja?.length) return; i = Math.max(0, Math.min(subs.ja.length - 1, i)); idx = i; pausedAt = -1; p.seek(subs.ja[i].start + offset() + 0.01); p.play(); };

  host.addEventListener('click', async e => {
    if (e.target.closest('.sub-list .tok')) { p.pause(); return; } // the app's word popup opens; keep the video still
    const ln = e.target.closest('.sl'); if (ln) { userScrollAt = 0; go(+ln.dataset.i); return; }
    const b = e.target.closest('[data-s]'); const s = b?.dataset.s;
    if (s === 'prev') { const t = p.time() - offset(); const cur = subs.ja[idx]; go(cur && t - cur.start > 1.2 ? idx : idx - 1); }
    if (s === 'again') go(idx < 0 ? 0 : idx);
    if (s === 'next') go(idx + 1);
    if (s === 'pause') { P.pause = !P.pause; setPref('pause', P.pause); b.classList.toggle('on', P.pause); toast(P.pause ? 'Pauses after every line' : 'Auto-pause off'); }
    if (s === 'furi' || s === 'romaji' || s === 'en') { P[s] = !P[s]; setPref(s, P[s]); b.classList.toggle('on', P[s]); shell.view?.(); if (s === 'en' && P.en && !subs.en?.length) toast('No English yet — tap ⋯ → Add English with AI, or load an English subtitle file'); }
    if (s === 'early' || s === 'late') { subs.offset = +(offset() + (s === 'early' ? -0.5 : 0.5)).toFixed(1); saveSubs(p.id, subs); paint(true); toast(`Timing ${subs.offset > 0 ? '+' : ''}${subs.offset}s`); }
    if (s === 'more') more();
    if (e.target.closest('[data-ai]')) makeWithAI(e.target.closest('[data-ai]'));
  });
  host.addEventListener('change', async e => { if (e.target.matches('[data-file]')) loadFile(e.target.files[0]); });
  host.addEventListener('dragover', e => e.preventDefault());
  host.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadFile(f); });

  async function loadFile(f, forceEn = false) {
    if (!f) return;
    const cues = parseSubs(await readFileText(f), f.name);
    if (!cues.length) return toast('No subtitle lines found in that file');
    const jp = cues.filter(c => hasKanji(c.text)).length > cues.length / 3;
    subs = subs || { ja: [], en: [], offset: 0 };
    if (jp && !forceEn) subs.ja = cues; else subs.en = cues;
    subs.src = 'file'; saveSubs(p.id, subs);
    toast(jp && !forceEn ? `Loaded ${cues.length} Chinese lines` : `Loaded ${cues.length} English lines`);
    await loadTokenizer(); shell(); p.onReady?.();
  }
  async function makeWithAI(btn) {
    if (!aiAvailable()) return toast('Set up AI first: Settings → AI (a free Google Gemini key works best)');
    btn.disabled = true; btn.textContent = '✨ Watching the video…';
    try { subs = { ...(await geminiSubs(p.id)), offset: 0 }; saveSubs(p.id, subs); await loadTokenizer(); shell(); p.onReady?.(); toast(`Made ${subs.ja.length} subtitle lines`); }
    catch (err) { toast(err.message, 6000); btn.disabled = false; btn.textContent = '✨ Make them with AI'; }
  }
  async function more() {
    const { modal } = await import('../util.js');
    const m = modal(`<h2>Subtitles</h2><p class="small muted">${subs.ja.length} Chinese lines${subs.en?.length ? `, ${subs.en.length} English lines` : ''}${subs.src === 'ai' ? ' · made by AI, may contain mistakes' : subs.src === 'youtube' ? ` · from YouTube (${subs.kind === 'translated' ? 'auto-translated by YouTube from another language, so expect some mistakes' : subs.kind === 'asr' ? 'automatic' : 'by the channel'})` : ''}.</p>
      <div style="display:grid;gap:8px">
        <label class="btn">📄 Replace Chinese subtitles<input type="file" accept=".srt,.vtt,.ass,.ssa,.txt" hidden data-f="ja"></label>
        <label class="btn">🇬🇧 Load English subtitles<input type="file" accept=".srt,.vtt,.ass,.ssa,.txt" hidden data-f="en"></label>
        <button class="btn" data-m="tr" ${aiAvailable() ? '' : 'disabled title="Set up AI in Settings → AI"'}>✨ Add English with AI</button>
        <button class="btn" data-m="del">🗑 Remove subtitles</button></div>`);
    m.el.addEventListener('change', e => { const f = e.target.files?.[0]; if (f) { m.close(); loadFile(f, e.target.dataset.f === 'en'); } });
    m.el.querySelector('[data-m="tr"]').onclick = async ev => { const b = ev.target; b.disabled = true;
      try { subs.en = await translateAll(subs.ja, (d, n) => { b.textContent = `✨ Translating… ${d}/${n}`; }); saveSubs(p.id, subs); m.close(); P.en = true; setPref('en', true); shell(); toast('English added'); }
      catch (err) { toast(err.message, 5000); b.disabled = false; b.textContent = '✨ Add English with AI'; } };
    m.el.querySelector('[data-m="del"]').onclick = () => { setKv(key(p.id), null); subs = null; m.close(); shell(); p.onReady?.(); };
  }

  if (subs?.ja?.length) loadTokenizer().then(shell); else shell();
  fromServer();
  return { tick, has: () => !!subs?.ja?.length, kind: () => subs?.kind || '', needsEnglish: () => subs?.src === 'youtube' && !!subs.ja?.length && !subs.en?.length, line: () => (idx >= 0 && subs?.ja?.[idx]) || null, en: () => enFor(subs?.ja?.[idx]), destroy() { window.removeEventListener('yt-captions', onCaptions); host.innerHTML = ''; host.className = ''; } };
}
