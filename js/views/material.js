// "Bring your own life": turn your own emails, PDFs, contracts, transcripts and subtitles into
// vocabulary cards, sentence-by-sentence grammar breakdowns and audio drills. Works offline;
// with any AI provider (Settings → AI), the model adds translations (English + Urdu), key phrases and a job-specific roleplay.
import { kv, setKv } from '../store.js';
import { esc, toast, uid, readFileText, readFileDataURL, confirmDialog, levelPill } from '../util.js';
import { tokenize, loadTokenizer, furiganaHtml, toHira, speak, readingOf, similarity, bindIME, canRecognize, recognize } from '../lang.js';
import { lookup } from '../dict.js';
import { GRAMMAR, targets } from '../content/grammar.js';
import { splitSentences } from './reader.js';
import { addNote } from '../notes.js';
import { getOrCreateDeck } from '../sched.js';
import { knownWords, track } from '../main.js';
import { aiAvailable, askJSON, aiName } from '../ai.js';
import { posName } from './common.js';
import { logResult, recordMiss } from '../mastery.js';

const POS_EN = { noun: 'noun', verb: 'verb', adj: 'adjective', adverb: 'adverb', particle: 'particle', link: 'conjunction / preposition', measure: 'measure word', other: 'word', punct: 'punctuation', latin: 'latin' };
// Grammar detectors built from the curriculum's example sentences (substrings of 2+ characters that are distinctive)
const STOP = new Set(['的时候', '我们', '你们', '他们', '一个', '这个', '那个', '什么', '没有', '不是', '可以']);
const DETECT = GRAMMAR.flatMap(g => [...new Set(g.ex.flatMap(e => targets(e[0])))].filter(t => t.length >= 2 && !STOP.has(t)).map(t => [t, g]));
// Function words everyone already knows — they would only crowd the vocabulary list
const BASIC = new Set(['我们', '你们', '他们', '她们', '这个', '那个', '这些', '那些', '什么', '没有', '不是', '可以', '一个', '因为', '所以', '但是', '如果', '已经', '还是', '就是', '还有', '自己', '时候', '现在', '今天', '这样', '那样', '怎么', '为什么', '大家']);
const materials = () => kv('materials', []);
const saveMaterials = m => setKv('materials', m);

export async function render(view, params) {
  track('reading');
  await loadTokenizer();
  const open = params.id ? materials().find(m => String(m.id) === params.id) : null;
  if (open) return showMaterial(view, open);
  const list = materials();
  view.innerHTML = `<h1>My Material</h1><p class="sub">Learn Chinese from your own life: work emails, industry PDFs, contracts, manuals, YouTube transcripts, subtitle files. Everything becomes flashcards, grammar breakdowns and audio drills for <i>your</i> situation.</p>
    <div class="card"><label class="field">Title<input type="text" class="mt" placeholder="e.g. Supplier email, Employment contract, Nursing manual ch.2"></label>
      <label class="field">Paste Chinese text<textarea class="mx jpf" style="min-height:150px" placeholder="主题：关于下周的会议…"></textarea></label>
      <div class="row"><label class="btn">📄 Upload file (.txt .pdf .eml .srt .vtt .html .md)<input type="file" hidden class="mf" accept=".txt,.pdf,.eml,.srt,.vtt,.ass,.html,.htm,.md,.csv"></label>
      <label class="btn ${aiAvailable() ? '' : 'hidden'}">🖼 Screenshot / photo (AI)<input type="file" hidden class="mi" accept="image/*"></label>
      <button class="btn" data-yt>▶ YouTube video…</button><span style="flex:1"></span><button class="btn primary" data-go>Process</button></div>
      <p class="small muted fstat"></p>
      <p class="small muted">Processing runs on your computer. ${aiAvailable() ? `<b>AI analysis is on</b> (${esc(aiName())}): it also translates and picks the most useful vocabulary and phrases for your job.` : 'Turn on AI in Settings → AI (any provider, or a free local model) to also get English/Urdu translations, key phrases, PDF/scan reading and a custom roleplay.'}</p></div>
    <h2>Saved material</h2>${list.length ? `<div class="grid">${list.map(m => `<div class="card flat"><a href="#/material?id=${m.id}"><b class="jpf">${esc(m.title)}</b></a><div class="small muted">${new Date(m.created).toLocaleDateString()} · ${m.text.length.toLocaleString()} chars${m.ai ? ' · AI analysed' : ''}</div><button class="btn sm" data-del="${m.id}">Delete</button></div>`).join('')}</div>` : '<p class="muted">Nothing yet.</p>'}`;
  let pdfData = null, imgData = null;
  const stat = view.querySelector('.fstat');
  view.querySelector('.mf').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; view.querySelector('.mt').value ||= f.name.replace(/\.\w+$/, '');
    stat.textContent = 'Reading file…';
    try {
      if (/\.pdf$/i.test(f.name)) { pdfData = await readFileDataURL(f); view.querySelector('.mx').value = await pdfText(f); }
      else { let t = await readFileText(f); if (/\.(srt|vtt|ass)$/i.test(f.name)) t = (await import('./immersion.js')).parseSubs(t, f.name).map(s => s.text).join('\n'); else if (/\.html?$/i.test(f.name)) t = new DOMParser().parseFromString(t, 'text/html').body.innerText; else if (/\.eml$/i.test(f.name)) t = emailBody(t); view.querySelector('.mx').value = t; }
      stat.textContent = `Loaded ${f.name}`;
    } catch (err) { stat.textContent = `Could not read the file: ${err.message}`; }
  };
  view.querySelector('.mi').onchange = async e => { const f = e.target.files[0]; if (!f) return; imgData = await readFileDataURL(f); view.querySelector('.mt').value ||= f.name.replace(/\.\w+$/, ''); stat.textContent = `Image attached — ${aiName()} will read the Chinese text in it (the model must support images).`; };
  view.querySelector('[data-yt]').onclick = () => {
    stat.innerHTML = 'Browsers cannot download YouTube captions directly. Open the video → ⋯ → <b>Show transcript</b> → copy it and paste it above, or download the Chinese subtitle file and upload it. To watch with clickable subtitles, use the <a href="#/immersion">Subtitle player</a> → YouTube.';
  };
  view.querySelector('[data-go]').onclick = async () => {
    let text = view.querySelector('.mx').value.trim(); const title = view.querySelector('.mt').value.trim() || 'Untitled';
    if (!text && !imgData) { toast('Paste text or upload a file first'); return; }
    const m = { id: uid(), title, text, created: Date.now() };
    if (aiAvailable()) {
      stat.innerHTML = `<span class="rec-dot"></span> ${esc(aiName())} is analysing your material… (this can take a minute)`;
      try { m.ai = await analyse(text, pdfData, imgData); if (!text && m.ai.text_jp) m.text = m.ai.text_jp; }
      catch (err) { stat.textContent = `AI analysis failed (${err.message}). Saved with offline analysis only.`; }
    }
    if (!m.text) { toast('No text found'); return; }
    saveMaterials([m, ...materials()]); location.hash = `#/material?id=${m.id}`;
  };
  view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (await confirmDialog('Delete this material?', 'Delete')) { saveMaterials(materials().filter(x => String(x.id) !== b.dataset.del)); render(view, {}); } });
}

async function pdfText(file) {
  const pdfjs = await import('../../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), cMapUrl: new URL('../../vendor/pdfjs/cmaps/', import.meta.url).href, cMapPacked: true }).promise;
  let out = '';
  for (let p = 1; p <= doc.numPages; p++) { const c = await (await doc.getPage(p)).getTextContent(); out += c.items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('') + '\n'; }
  return out.trim();
}
function emailBody(raw) {
  const i = raw.search(/\r?\n\r?\n/); const head = raw.slice(0, i), body = raw.slice(i).trim();
  const subj = head.match(/^Subject:\s*(.*)$/mi)?.[1] || '';
  return (subj && !/=\?/.test(subj) ? `主题：${subj}\n` : '') + body.replace(/<[^>]+>/g, '');
}

// ---------- AI analysis ----------
const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['domain', 'summary_en', 'summary_ur', 'text_jp', 'vocabulary', 'phrases', 'grammar', 'sentences', 'roleplay'],
  properties: {
    domain: { type: 'string' }, summary_en: { type: 'string' }, summary_ur: { type: 'string' },
    text_jp: { type: 'string', description: 'The Chinese text of the material (transcribed if it came from an image or PDF).' },
    vocabulary: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['word', 'reading', 'meaning_en', 'meaning_ur', 'jlpt', 'why', 'example_jp', 'example_en'], properties: { word: { type: 'string' }, reading: { type: 'string' }, meaning_en: { type: 'string' }, meaning_ur: { type: 'string' }, jlpt: { type: 'string' }, why: { type: 'string' }, example_jp: { type: 'string' }, example_en: { type: 'string' } } } },
    phrases: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['jp', 'reading', 'en', 'ur', 'when'], properties: { jp: { type: 'string' }, reading: { type: 'string' }, en: { type: 'string' }, ur: { type: 'string' }, when: { type: 'string' } } } },
    grammar: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['pattern', 'explanation', 'example', 'translation'], properties: { pattern: { type: 'string' }, explanation: { type: 'string' }, example: { type: 'string' }, translation: { type: 'string' } } } },
    sentences: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['jp', 'en', 'ur'], properties: { jp: { type: 'string' }, en: { type: 'string' }, ur: { type: 'string' } } } },
    roleplay: { type: 'object', additionalProperties: false, required: ['scenario', 'ai_role', 'learner_role', 'goal'], properties: { scenario: { type: 'string' }, ai_role: { type: 'string' }, learner_role: { type: 'string' }, goal: { type: 'string' } } },
  },
};
async function analyse(text, pdfData, imgData) {
  const content = [];
  if (pdfData && text.length < 200) content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfData.split(',')[1] } });
  if (imgData) { const [meta, data] = imgData.split(','); content.push({ type: 'image', source: { type: 'base64', media_type: meta.match(/data:([^;]+)/)[1], data } }); }
  if (text) {
    if (text.length > 120000) throw new Error(`the text is ${text.length.toLocaleString()} characters; split it into parts under 120,000`);
    content.push({ type: 'text', text: `<material>\n${text}\n</material>` });
  }
  content.push({ type: 'text', text: 'Analyse this material for my Chinese study. It comes from my own work or life, so focus on the language I will actually need in this situation.' });
  return askJSON({
    system: `You are a Mandarin Chinese tutor for a learner whose native languages are English and Urdu. The learner gives you real material from their job or life.
Return JSON matching the schema:
- domain: the field/situation in a few English words (e.g. "logistics email", "employment contract").
- summary_en / summary_ur: 2–4 sentence summary in English and in Urdu (Urdu script).
- text_jp: the Chinese text itself (simplified characters as in the source) (transcribe it if it came as an image or PDF; otherwise copy it).
- vocabulary: the 15–30 most useful words for this learner's job, in order of usefulness — prefer domain terms and words likely to recur, skip trivial HSK 1 words. reading is the pinyin with tone marks. jlpt is the HSK level: "HSK 1"–"HSK 6", "HSK 7–9" or "beyond". why: one short English reason it matters here. example_jp: the sentence from the material where it appears (or a natural one), example_en its translation.
- phrases: 5–12 set phrases or formulas reusable in this situation (e.g. business email openers), with reading in pinyin (tone marks), English, Urdu, and when to use them.
- grammar: 4–10 grammar patterns that appear in the material, each with a short English explanation, the example from the text, and its translation.
- sentences: every sentence of the material (up to 60), each with English and Urdu translations.
- roleplay: a realistic spoken roleplay based on this material (who the AI plays, who the learner plays, and the learner's goal), written in English.`,
    content, schema: SCHEMA, effort: 'medium',
  });
}

// ---------- offline analysis + UI ----------
async function showMaterial(view, m) {
  const sents = splitSentences(m.text).flat().map(s => s.trim()).filter(s => s.length > 1);
  const counts = new Map(); const firstSent = new Map();
  for (const s of sents) for (const t of tokenize(s)) {
    if (!/^(noun|verb|adj|adverb)$/.test(t.pos) || /^[0-9一二三四五六七八九十百千万]+$/.test(t.surface_form)) continue;
    const b = t.basic_form !== '*' ? t.basic_form : t.surface_form; if ((b.length < 2 && !/[一-鿿]/.test(b)) || BASIC.has(b)) continue;
    counts.set(b, (counts.get(b) || 0) + 1); if (!firstSent.has(b)) firstSent.set(b, s);
  }
  const unknown = [...counts].filter(([w]) => !knownWords.has(w)).sort((a, b) => b[1] - a[1]).slice(0, 120);
  const known = counts.size - [...counts.keys()].filter(w => !knownWords.has(w)).length;
  const coverage = counts.size ? Math.round(100 * known / counts.size) : 0;
  const ai = m.ai; let tab = ai ? 'ai' : 'vocab';
  const trMap = new Map((ai?.sentences || []).map(s => [s.jp.trim(), s]));
  view.innerHTML = `<div class="spread"><a href="#/material">← My Material</a><div class="row">${ai ? `<a class="btn" href="#/simulator?material=${m.id}">🎭 Roleplay this situation</a>` : ''}<a class="btn" href="#/reader?tab=mine" data-read>📖 Open in reader</a></div></div>
    <h1 class="jpf">${esc(m.title)}</h1><p class="sub">${sents.length} sentences · ${counts.size} different words · you already know ~${coverage}% of them${ai ? ` · ${esc(ai.domain)}` : ''}</p>
    <div class="tabs">${[ai && ['ai', 'AI study guide'], ['vocab', `Vocabulary (${unknown.length})`], ['grammar', 'Grammar breakdown'], ['drills', 'Audio drills']].filter(Boolean).map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div><div class="mbody"></div>`;
  view.querySelector('[data-read]').onclick = e => { e.preventDefault(); import('./reader.js').then(r => r.openReader(view, m.title, m.text)); };
  const body = view.querySelector('.mbody');
  const deckName = `中文::My Material::${m.title.replace(/::/g, ' ')}`;
  const draw = async () => {
    view.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    if (tab === 'ai') {
      body.innerHTML = `<div class="card"><p>${esc(ai.summary_en)}</p><p class="ur" lang="ur" dir="rtl">${esc(ai.summary_ur)}</p></div>
        <h2>Key vocabulary for this situation</h2><div class="card flat" style="padding:0"><table class="tbl"><tbody>${ai.vocabulary.map((v, i) => `<tr><td><input type="checkbox" checked data-av="${i}"></td><td class="jpf" style="font-size:19px;white-space:nowrap">${esc(v.word)}<div class="small muted">${esc(v.reading)}</div></td>
          <td>${esc(v.meaning_en)} <span class="pill">${esc(v.jlpt)}</span><div class="ur small" lang="ur" dir="rtl">${esc(v.meaning_ur)}</div><div class="small muted">${esc(v.why)}</div><div class="ex-block"><span class="jpf">${furiganaHtml(v.example_jp)}</span> <button class="audio-btn" style="width:26px;height:26px;font-size:11px" data-tts="${esc(v.example_jp)}">🔊</button><div class="small muted">${esc(v.example_en)}</div></div></td></tr>`).join('')}</tbody></table></div>
        <button class="btn primary" data-aicards style="margin-top:10px">Create cards for selected words</button>
        <h2>Phrases you can reuse</h2>${ai.phrases.map(p => `<div class="ex-block"><span class="jpf" style="font-size:18px">${furiganaHtml(p.jp)}</span> <button class="audio-btn" style="width:26px;height:26px;font-size:11px" data-tts="${esc(p.jp)}">🔊</button><div class="small">${esc(p.en)} <span class="muted">— ${esc(p.when)}</span></div><div class="ur small" lang="ur" dir="rtl">${esc(p.ur)}</div></div>`).join('')}
        <button class="btn" data-phrasecards style="margin-top:10px">Create cards for all phrases</button>
        <h2>Grammar in this text</h2>${ai.grammar.map(g => `<div class="card flat" style="margin-bottom:8px"><b class="jpf">${esc(g.pattern)}</b><div class="small">${esc(g.explanation)}</div><div class="ex-block"><span class="jpf">${furiganaHtml(g.example)}</span><div class="small muted">${esc(g.translation)}</div></div></div>`).join('')}`;
      body.querySelector('[data-aicards]').onclick = () => {
        const did = getOrCreateDeck(deckName).id; let n = 0;
        body.querySelectorAll('[data-av]:checked').forEach(c => { const v = ai.vocabulary[+c.dataset.av]; addNote('nt-mining', { Sentence: v.example_jp, Word: v.word, Reading: v.reading, Meaning: `${v.meaning_en}<div class="ur" lang="ur" dir="rtl">${esc(v.meaning_ur)}</div>`, SentenceMeaning: v.example_en, Image: '', Audio: '', Source: m.title }, did, ['material']); n++; });
        toast(`${n} cards added to ${deckName.split('::').pop()}`);
      };
      body.querySelector('[data-phrasecards]').onclick = () => {
        const did = getOrCreateDeck(deckName).id;
        for (const p of ai.phrases) addNote('nt-mining', { Sentence: p.jp, Word: '', Reading: p.reading, Meaning: `${p.en}<div class="ur" lang="ur" dir="rtl">${esc(p.ur)}</div>`, SentenceMeaning: p.when, Image: '', Audio: '', Source: m.title }, did, ['material', 'phrase']);
        toast(`${ai.phrases.length} phrase cards added`);
      };
    } else if (tab === 'vocab') {
      body.innerHTML = '<div class="muted">Looking up words…</div>';
      const rows = [];
      for (const [w, c] of unknown) { const e = (await lookup(w, 1))[0]; if (e) rows.push({ w, c, e, s: firstSent.get(w) }); }
      rows.sort((a, b) => (b.c - a.c) || ((a.e.jlpt || 9) - (b.e.jlpt || 9)));
      body.innerHTML = `<p class="small muted">Words in this material that you don't know yet, most frequent first. Tick the ones to learn — each card uses the sentence from your own material.</p>
        <div class="row"><button class="btn sm" data-all>Select all</button><button class="btn sm" data-none>Select none</button><span style="flex:1"></span><button class="btn primary" data-cards>Create cards</button></div>
        <div class="card flat" style="padding:0;margin-top:8px"><table class="tbl"><tbody>${rows.map((r, i) => `<tr><td><input type="checkbox" data-i="${i}" ${r.c > 1 || r.e.jlpt ? 'checked' : ''}></td><td class="jpf" style="font-size:18px;white-space:nowrap">${esc(r.e.k[0] || r.e.r[0])}<div class="small muted">${esc(r.e.r[0])}</div></td>
          <td>${esc(r.e.s.slice(0, 2).map(s => s.g).join('; '))} ${levelPill(r.e.jlpt)}<div class="small muted jpf">${esc(r.s.slice(0, 80))}</div></td><td class="num">${r.c}×</td></tr>`).join('')}</tbody></table></div>`;
      body.querySelector('[data-all]').onclick = () => body.querySelectorAll('[data-i]').forEach(c => c.checked = true);
      body.querySelector('[data-none]').onclick = () => body.querySelectorAll('[data-i]').forEach(c => c.checked = false);
      body.querySelector('[data-cards]').onclick = () => {
        const did = getOrCreateDeck(deckName).id; let n = 0;
        body.querySelectorAll('[data-i]:checked').forEach(c => { const r = rows[+c.dataset.i]; const tr = trMap.get(r.s.trim()); addNote('nt-mining', { Sentence: r.s, Word: r.e.k[0] || r.e.r[0], Reading: r.e.r[0], Meaning: r.e.s.slice(0, 2).map(s => s.g).join('; '), SentenceMeaning: tr ? `${esc(tr.en)}<div class="ur" lang="ur" dir="rtl">${esc(tr.ur)}</div>` : '', Image: '', Audio: '', Source: m.title }, did, ['material']); n++; });
        toast(`${n} cards added — study them in Decks → ${deckName.split('::').pop()}`);
      };
    } else if (tab === 'grammar') {
      body.innerHTML = sents.slice(0, 150).map((s, i) => {
        const found = DETECT.filter(([t]) => s.includes(t)).map(([, g]) => g); const uniq = [...new Map(found.map(g => [g.id, g])).values()];
        const tr = trMap.get(s);
        return `<details class="card flat" style="margin-bottom:6px" data-s="${i}"><summary class="jpf" style="cursor:pointer;font-size:17px;line-height:2">${furiganaHtml(s, { clickable: false })}</summary>
          ${tr ? `<div class="small">${esc(tr.en)}</div><div class="ur small" lang="ur" dir="rtl">${esc(tr.ur)}</div>` : ''}
          <div class="bd"></div>${uniq.length ? `<div class="row" style="margin-top:6px">${uniq.map(g => `<a class="pill n${g.lv}" href="#/grammar?lv=${g.lv}" title="${esc(g.m)}">${esc(g.p)} — ${esc(g.m)}</a>`).join('')}</div>` : ''}</details>`;
      }).join('') || '<div class="empty">No sentences</div>';
      body.querySelectorAll('details').forEach(d => d.addEventListener('toggle', async () => {
        if (!d.open || d.dataset.done) return; d.dataset.done = 1;
        const s = sents[+d.dataset.s]; const toks = tokenize(s).filter(t => t.pos !== 'punct');
        const rows = [];
        for (const t of toks) {
          const base = t.basic_form !== '*' ? t.basic_form : t.surface_form;
          const e = t.pos !== 'particle' && t.pos !== 'latin' ? (await lookup(base, 1))[0] : null;
          rows.push(`<tr><td class="jpf" style="font-size:17px">${esc(t.surface_form)}</td><td class="jpf small">${esc(t.reading || '')}</td><td class="small">${POS_EN[t.pos] || t.pos}${t.conjugated_form && t.conjugated_form !== '*' ? ` · ${esc(t.conjugated_form)}` : ''}</td><td class="jpf small">${base !== t.surface_form ? esc(base) : ''}</td><td class="small">${e ? esc(e.s[0].g.split(';').slice(0, 2).join(';')) : t.pos === 'particle' ? particleNote(t.surface_form) : ''}</td></tr>`);
        }
        d.querySelector('.bd').innerHTML = `<table class="tbl small" style="margin-top:6px"><thead><tr><th>Word</th><th>Reading</th><th>Type</th><th>Dictionary form</th><th>Meaning</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
      }));
    } else drills(body, sents, trMap);
  };
  view.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; draw(); } });
  draw();
}
const PARTICLES = { 的: "'s / of (links description to noun)", 了: 'completed action / change of state', 吗: 'yes/no question', 呢: 'and you? / ongoing / softener', 吧: 'suggestion / "right?"', 着: 'ongoing state (-ing)', 过: 'experience (have ever)', 得: 'links verb to how well/how much', 地: 'turns adjective into adverb (-ly)', 啊: 'exclamation / softener', 呀: 'exclamation', 嘛: 'obviously', 们: 'plural for people', 所: 'that which (formal)', 之: 'of (formal, written)' };
const particleNote = p => PARTICLES[p] || 'particle';

function drills(body, sents, trMap) {
  let i = 0; let mode = 'shadow';
  const next = () => {
    const s = sents[i % sents.length]; const tr = trMap.get(s);
    body.innerHTML = `<div class="row"><button class="btn sm ${mode === 'shadow' ? 'on' : ''}" data-m="shadow">Shadowing</button><button class="btn sm ${mode === 'dict' ? 'on' : ''}" data-m="dict">Dictation</button><button class="btn sm ${mode === 'listen' ? 'on' : ''}" data-m="listen">Listen through</button><span class="small muted">Sentence ${i % sents.length + 1} of ${sents.length}</span></div>
      <div class="card" style="text-align:center;margin-top:12px">
        ${mode === 'dict' ? '<div class="hint-line">Listen and type what you hear</div>' : `<div class="sent-jp">${furiganaHtml(s)}</div>${tr ? `<div class="muted">${esc(tr.en)}</div><div class="ur" lang="ur" dir="rtl">${esc(tr.ur)}</div>` : ''}`}
        <div class="row" style="justify-content:center;margin:12px 0"><button class="audio-btn big" data-play>🔊</button><button class="btn sm" data-slow>🐢</button>
        ${mode === 'shadow' ? '<button class="btn primary" data-say>🎤 Say it</button>' : ''}${mode === 'dict' ? '' : ''}<button class="btn" data-next>Next →</button></div>
        ${mode === 'dict' ? '<input class="typein" style="width:100%"><button class="btn primary" data-check style="margin-top:8px">Check</button>' : ''}<div class="out" style="margin-top:10px"></div></div>`;
    body.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; next(); });
    body.querySelector('[data-play]').onclick = () => speak(s);
    body.querySelector('[data-slow]').onclick = () => speak(s, { rate: 0.65 });
    body.querySelector('[data-next]').onclick = () => { i++; next(); };
    const out = body.querySelector('.out');
    if (mode === 'listen') speak(s, { onend: () => setTimeout(() => { if (body.isConnected && mode === 'listen') { i++; next(); } }, 900) });
    else speak(s);
    const inp = body.querySelector('.typein');
    if (inp) {
      bindIME(inp); inp.focus();
      const check = () => { const sc = similarity(inp.value, s); logResult('listening', sc); out.innerHTML = `<div class="score-ring ${sc >= 85 ? 'ok' : 'bad'}">${sc}%</div><div class="sent-jp">${furiganaHtml(s)}</div>`; };
      body.querySelector('[data-check]').onclick = check; inp.onkeydown = e => { if (e.key === 'Enter') check(); };
    }
    body.querySelector('[data-say]')?.addEventListener('click', async () => {
      if (!canRecognize()) { out.textContent = 'Speech recognition needs Chrome or Edge.'; return; }
      out.innerHTML = '<span class="rec-dot"></span> Listening…';
      try { const t = await recognize(); const sc = similarity(t, s); logResult('speaking', sc); out.innerHTML = `<div class="score-ring ${sc >= 85 ? 'ok' : 'bad'}">${sc}%</div><div class="jpf">${esc(t)}</div>`; if (sc < 60) recordMiss('word', tokenize(s).find(t => /名詞|動詞/.test(t.pos))?.basic_form, { source: 'my material', context: s }); }
      catch (e) { out.textContent = e.message; }
    });
  };
  next();
}
