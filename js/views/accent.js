// Tone coach: record yourself, see your pitch curve per syllable against the target tone contour
// (with tone sandhi applied), find which tones were off, plus tone-pair drills, mouth-placement tips
// and contour comparison against real native audio clips you mined.
import { LEVELS, lvName } from '../levels.js';
import { col, get, kv, setKv } from '../store.js';
import { esc, fetchJSON, sample, toast, diffHtml } from '../util.js';
import { speak, recordAudio, canRecognize, recognize, stopRecognize, readingOf, rubyHtml, loadTokenizer, tonesOf, plain } from '../lang.js';
import { decode, pitchTrack, speechSpan, semitones } from '../audio.js';
import { track } from '../main.js';
import { recordMiss, recordHit, logResult } from '../mastery.js';
import { lookup } from '../dict.js';

// Chao tone letters: start → (middle) → end on a 1–5 scale
const CHAO = { 1: [5, 5], 2: [3, 5], 3: [2, 1, 4], '3h': [2, 1, 1], 4: [5, 1], 5: [3, 3] };

// Every tone combination with an everyday example word
const PAIRS = [
  ['1-1', '飞机', 'fēi jī'], ['1-2', '中国', 'Zhōng guó'], ['1-3', '铅笔', 'qiān bǐ'], ['1-4', '工作', 'gōng zuò'], ['1-5', '东西', 'dōng xi'],
  ['2-1', '明天', 'míng tiān'], ['2-2', '学习', 'xué xí'], ['2-3', '没有', 'méi yǒu'], ['2-4', '同事', 'tóng shì'], ['2-5', '朋友', 'péng you'],
  ['3-1', '老师', 'lǎo shī'], ['3-2', '旅游', 'lǚ yóu'], ['3-3', '你好', 'nǐ hǎo'], ['3-4', '可是', 'kě shì'], ['3-5', '喜欢', 'xǐ huan'],
  ['4-1', '上班', 'shàng bān'], ['4-2', '问题', 'wèn tí'], ['4-3', '电脑', 'diàn nǎo'], ['4-4', '再见', 'zài jiàn'], ['4-5', '谢谢', 'xiè xie'],
];

const TIPS = [
  [/^(zh|ch|sh|r)/, 'zh / ch / sh / r: curl the tongue tip up and back towards the roof of the mouth — not "j" or "s".'],
  [/^(z|c|s)(?!h)/, 'z / c / s: tongue tip flat behind the lower front teeth. c is "ts" with a strong puff of air.'],
  [/^(j|q|x)/, 'j / q / x: tongue blade flat against the hard palate, lips spread as in "ee". q has a puff of air.'],
  [/^(p|t|k|q|ch|c)/, 'Aspirated sound: release a strong puff of air (a paper in front of your mouth should move).'],
  [/^(b|d|g)/, 'b / d / g: no puff of air and no voicing — softer than English p/t/k, harder than English b/d/g.'],
  [/v|^(j|q|x|y)u/, 'ü: say "ee" and round your lips without moving the tongue.'],
  [/ng$/, '-ng: end with the back of the tongue against the soft palate (like "song"), mouth open.'],
  [/n$/, '-n: end with the tongue tip touching the ridge behind the upper teeth.'],
  [/^h/, 'h: a rougher sound from the back of the mouth, closer to Scottish "loch" than English "h".'],
];

// Tone sandhi: what the tones actually sound like in this word
export function surfaceTones(hanzi, tones) {
  const t = tones.slice(); const ch = [...hanzi];
  for (let i = t.length - 2; i >= 0; i--) if (t[i] === 3 && t[i + 1] === 3) t[i] = 2;
  for (let i = 0; i < t.length - 1; i++) {
    if (ch[i] === '不' && t[i + 1] === 4) t[i] = 2;
    if (ch[i] === '一' && t[i + 1] !== 5) t[i] = t[i + 1] === 4 ? 2 : 4;
  }
  return t;
}

// Measure each syllable: start / end / lowest point in semitones relative to the speaker's median
function syllableShapes(frames, n) {
  const span = speechSpan(frames); if (!span) return null;
  const fr = frames.slice(span.a, span.b + 1);
  const v = fr.map(f => f.f0).filter(Boolean).sort((a, b) => a - b); if (v.length < 6) return null;
  const ref = v[v.length >> 1];
  const per = [];
  for (let k = 0; k < n; k++) {
    const seg = fr.slice(Math.floor(k * fr.length / n), Math.floor((k + 1) * fr.length / n)).map(f => f.f0 ? semitones(f.f0, ref) : null).filter(x => x != null);
    if (seg.length < 3) { per.push(null); continue; }
    const q = Math.max(1, Math.floor(seg.length * 0.3)); const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
    per.push({ start: avg(seg.slice(0, q)), end: avg(seg.slice(-q)), min: Math.min(...seg), mean: avg(seg), curve: seg });
  }
  return { per, ref };
}
// Does the measured shape fit the expected tone?
function judge(s, tone, last, single) {
  if (!s) return { ok: tone === 5, why: 'no voice heard here' };
  const slope = s.end - s.start, dip = Math.min(s.start, s.end) - s.min;
  if (tone === 5) return { ok: true, why: '' };
  if (tone === 1) return Math.abs(slope) <= 2.2 && (single || s.mean > -1.5) ? { ok: true } : { ok: false, why: slope > 2.2 ? 'it rose — keep it high and flat' : slope < -2.2 ? 'it fell — keep it level' : 'it was too low — start higher' };
  if (tone === 2) return slope >= 1.5 ? { ok: true } : { ok: false, why: 'it did not rise enough — go up like asking "huh?"' };
  if (tone === 4) return slope <= -2 ? { ok: true } : { ok: false, why: 'it did not fall enough — drop sharply like "No!"' };
  if (tone === 3) return (!single && s.mean < -0.5 && slope > -3) || dip >= 1.5 || (last && slope >= 1.5 && s.min < s.start) ? { ok: true } : { ok: false, why: 'it was not low enough — dip down into your low voice' };
  return { ok: true };
}

export async function render(view, params) {
  track('speaking');
  const [vocab] = await Promise.all([fetchJSON('data/vocab.json'), loadTokenizer()]);
  let tab = params.tab || 'words', level = kv('accentLevel', 1);
  const draw = () => {
    view.innerHTML = `<h1>Tone Coach</h1><p class="sub">Record yourself and see your pitch curve against the correct tone contour, syllable by syllable, with tone changes (sandhi) applied, which tones were off, and how to place your mouth for the sounds that were misheard.</p>
      <div class="tabs">${[['words', 'Word tones'], ['pairs', 'Tone pairs'], ['native', 'Compare with native clips'], ['guide', 'How tones work']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="abody"></div>`;
    const body = view.querySelector('.abody');
    if (tab === 'words') words(body); else if (tab === 'pairs') pairs(body); else if (tab === 'native') native(body); else body.innerHTML = guide;
  };
  view.addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); } });

  function words(body) {
    const pool = vocab.filter(v => v[4] === level && [...v[1]].length <= 4 && /^[一-鿿]+$/.test(v[1]) && !v[1].endsWith('儿') && v[2].split(/\s+/).length === [...v[1]].length);
    body.innerHTML = `<div class="row" style="margin-bottom:12px">${LEVELS.map(l => `<button class="btn sm ${l === level ? 'on' : ''}" data-lv="${l}">${lvName(l)}</button>`).join('')}
      <input type="search" class="aw" placeholder="Or type any word (e.g. 学习, xuexi, study)…" style="flex:1;min-width:200px"><button class="btn sm" data-rand>Random word</button></div><div class="drill"></div>`;
    body.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { level = +b.dataset.lv; setKv('accentLevel', level); words(body); });
    body.querySelector('[data-rand]').onclick = () => { const v = sample(pool); drill(body.querySelector('.drill'), v[1], v[2], v[3]); };
    body.querySelector('.aw').onchange = async e => {
      const q = e.target.value.trim(); if (!q) return;
      const ent = (await lookup(q, 3))[0]; if (!ent) { toast('Word not found'); return; }
      drill(body.querySelector('.drill'), ent.k[0], ent.r[0], ent.s[0]?.g || '');
    };
    const v = sample(pool); if (v) drill(body.querySelector('.drill'), v[1], v[2], v[3]);
  }

  function pairs(body) {
    body.innerHTML = `<p class="small muted">Two-syllable words cover every tone combination you will meet. Practise all 20 until each graph matches.</p>
      <div class="grid tight">${PAIRS.map((p, i) => `<button class="btn" data-p="${i}"><b>${p[0]}</b> <span class="jpf">${p[1]}</span> <span class="small muted">${p[2]}</span></button>`).join('')}</div><div class="drill"></div>`;
    body.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => { const p = PAIRS[+b.dataset.p]; const ent = (await lookup(p[1], 1))[0]; drill(body.querySelector('.drill'), p[1], p[2], ent?.s[0]?.g || ''); });
  }

  function drill(el, word, reading, meaning) {
    const chars = [...word], syl = String(reading).trim().split(/\s+/).filter(Boolean);
    const lex = tonesOf(reading);
    if (lex.length !== chars.length) { el.innerHTML = `<div class="card">Could not split <span class="jpf">${esc(word)}</span> (${esc(reading)}) into syllables.</div>`; return; }
    const tones = surfaceTones(word, lex);
    const sandhi = tones.some((t, i) => t !== lex[i]);
    el.innerHTML = `<div class="card" style="margin-top:12px"><div class="spread"><div><span class="big-jp" style="font-size:44px">${rubyHtml(word, reading)}</span> <button class="audio-btn" data-say>🔊</button> <button class="btn sm" data-slow>🐢 slow</button></div>
      <div class="small muted" style="text-align:right">${esc(String(meaning).split(';')[0] || '')}<br>${lex.map(t => t === 5 ? 'neutral' : 'tone ' + t).join(' + ')}${sandhi ? ` <b>→ said as ${tones.join(' + ')}</b> (tone change)` : ''}</div></div>
      <div class="plot">${plot({ chars, syl, tones })}</div>
      <div class="row" style="justify-content:center;margin:10px 0"><button class="btn primary" data-rec>🎤 Record</button><span class="small muted st">Say the word clearly, at a natural pace.</span></div>
      <div class="res"></div></div>`;
    el.querySelector('[data-say]').onclick = () => speak(word);
    el.querySelector('[data-slow]').onclick = () => speak(word, { rate: 0.55 });
    el.querySelector('[data-rec]').onclick = ev => recordAndAnalyse(el, ev.currentTarget, async (frames, heard) => {
      const m = syllableShapes(frames, tones.length);
      if (!m) { el.querySelector('.res').innerHTML = '<p class="bad">No clear voice detected — speak a little louder and closer to the microphone.</p>'; return; }
      const verdict = m.per.map((s, i) => judge(s, tones[i], i === tones.length - 1, tones.length === 1));
      const score = Math.round(100 * verdict.filter(v => v.ok).length / tones.length);
      el.querySelector('.plot').innerHTML = plot({ chars, syl, tones, per: m.per, verdict });
      const issues = verdict.map((v, i) => v.ok ? '' : `<li><b class="jpf t${tones[i]}">${esc(chars[i])} ${esc(syl[i] || '')}</b> (tone ${tones[i]}): ${esc(v.why)}.</li>`).filter(Boolean);
      const tips = tipsFor(syl, heard, word);
      el.querySelector('.res').innerHTML = `<div class="split"><div><div class="score-ring ${score >= 80 ? 'ok' : score >= 50 ? '' : 'bad'}">${score}%</div><div class="small muted">tones matched</div>
        ${issues.length ? `<ul class="small">${issues.join('')}</ul>` : '<p class="ok small">Every tone matches the contour.</p>'}</div>
        <div>${heard != null ? `<div class="small"><b>Heard as:</b> <span class="jpf">${esc(heard || '(nothing)')}</span>${heard ? ` <span class="small">${esc(readingOf(heard))}</span>${heard.includes(word) ? '<div class="ok small">✓ Recognised as the right word.</div>' : `<div>${diffHtml(plain(readingOf(heard)).replace(/\s/g, ''), plain(reading).replace(/\s/g, ''))}</div>`}` : ''}</div>` : '<div class="small muted">Speech recognition is not available in this browser; only tones were checked.</div>'}</div></div>
        ${tips.length ? `<div class="notice small"><b>Mouth placement</b><ul>${tips.map(t => `<li>${t}</li>`).join('')}</ul></div>` : ''}`;
      logResult('speaking', score);
      score < 60 ? recordMiss('word', word, { source: 'tone coach' }) : recordHit('word', word, 'tone coach');
    });
  }

  function native(body) {
    const clips = [...col.notes.values()].filter(n => n.mid === 'nt-mining' && /<audio[^>]+src="data:/.test(n.fields.Audio || ''));
    body.innerHTML = clips.length ? `<p class="small muted">These are real audio clips you mined from dramas or videos. Record yourself saying the same line and compare the melody.</p>
      <div class="card flat" style="padding:0"><table class="tbl"><tbody>${clips.slice(0, 100).map(n => `<tr data-n="${n.id}"><td class="jpf">${esc(n.fields.Sentence)}</td><td class="small muted">${esc(n.fields.Source || '')}</td></tr>`).join('')}</tbody></table></div><div class="drill"></div>`
      : `<div class="empty">No native clips yet. In the <a href="#/immersion">Subtitle player</a>, press <b>M</b> on a subtitle line to mine it — the audio clip is saved with the card and appears here for shadowing practice.</div>`;
    body.querySelectorAll('[data-n]').forEach(tr => tr.onclick = async () => {
      const n = get('notes', +tr.dataset.n); const src = n.fields.Audio.match(/src="([^"]+)"/)[1];
      const el = body.querySelector('.drill');
      el.innerHTML = `<div class="card" style="margin-top:12px"><div class="sent-jp">${esc(n.fields.Sentence)}</div><audio controls src="${src}"></audio><div class="plot small muted">Analysing native clip…</div>
        <div class="row" style="justify-content:center;margin:10px 0"><button class="btn primary" data-rec>🎤 Record my version</button><span class="small muted st"></span></div><div class="res"></div></div>`;
      const nat = pitchTrack(await decode(src));
      el.querySelector('.plot').innerHTML = contourPlot(nat, null);
      el.querySelector('[data-rec]').onclick = ev => recordAndAnalyse(el, ev.currentTarget, (frames, heard) => {
        const sim = contourSimilarity(nat, frames);
        el.querySelector('.plot').innerHTML = contourPlot(nat, frames);
        el.querySelector('.res').innerHTML = `<div class="score-ring ${sim >= 75 ? 'ok' : sim >= 50 ? '' : 'bad'}">${sim}%</div><div class="small muted">melody similarity (shape of the pitch curve, independent of how high your voice is)</div>
          ${heard ? `<div class="small" style="margin-top:6px"><b>Heard as:</b> <span class="jpf">${esc(heard)}</span> ${diffHtml(plain(readingOf(heard)).replace(/\s/g, ''), plain(readingOf(n.fields.Sentence)).replace(/\s/g, ''))}</div>` : ''}`;
        logResult('speaking', sim);
      });
    });
  }

  draw();
  return () => { stopRecognize(); };
}

// Record (stop by clicking again or after 6 s), optionally run speech recognition in parallel, then analyse
async function recordAndAnalyse(el, btn, onDone) {
  if (btn.dataset.recording) { btn.dataset.stop = '1'; return; }
  let rec; try { rec = await recordAudio(); } catch { toast('Microphone not available'); return; }
  btn.dataset.recording = '1'; btn.textContent = '■ Stop'; const st = el.querySelector('.st'); if (st) st.innerHTML = '<span class="rec-dot"></span> Recording…';
  let heard = null; const srP = canRecognize() ? recognize().then(t => heard = t).catch(() => {}) : Promise.resolve();
  const t0 = Date.now();
  await new Promise(r => { const iv = setInterval(() => { if (btn.dataset.stop || Date.now() - t0 > 6000) { clearInterval(iv); r(); } }, 100); });
  stopRecognize();
  const blob = await rec.stop(); await Promise.race([srP, new Promise(r => setTimeout(r, 1500))]);
  delete btn.dataset.recording; delete btn.dataset.stop; btn.textContent = '🎤 Record again';
  if (st) st.innerHTML = `<audio controls src="${URL.createObjectURL(blob)}" style="height:32px;vertical-align:middle"></audio>`;
  try { const frames = pitchTrack(await decode(blob)); await onDone(frames, heard); }
  catch (e) { console.error(e); el.querySelector('.res').innerHTML = `<p class="bad">Could not analyse the recording (${esc(e.message)}).</p>`; }
}

function tipsFor(syl, heard, word) {
  if (heard && heard.includes(word)) return [];
  let focus = syl.map(s => plain(s).toLowerCase());
  if (heard) { const h = plain(readingOf(heard)).toLowerCase().split(/\s+/); const bad = focus.filter((s, i) => h[i] !== s); focus = bad.length ? bad : focus; }
  const out = [];
  for (const [re, t] of TIPS) if (focus.some(s => re.test(s)) && !out.includes(t)) out.push(t);
  return out.slice(0, 3);
}

// SVG: target tone contour per syllable (Chao 1–5 scale), optional measured curve per syllable
function plot({ chars, syl, tones, per, verdict }) {
  const n = tones.length, W = Math.max(280, 150 * n), H = 210, pad = 22, colW = (W - pad * 2) / n;
  const y = c => 22 + (5 - c) * 30;                            // Chao level → y
  const ys = st => Math.max(12, Math.min(150, 82 - st * 9));    // semitones from your median → y
  let svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block;margin:auto">`;
  for (let c = 1; c <= 5; c++) svg += `<line x1="${pad}" x2="${W - pad}" y1="${y(c)}" y2="${y(c)}" stroke="var(--line)" stroke-width="1"/><text x="${pad - 6}" y="${y(c) + 4}" font-size="10" text-anchor="end" fill="var(--muted)">${c}</text>`;
  tones.forEach((t, i) => {
    const x0 = pad + colW * i + 14, x1 = pad + colW * (i + 1) - 14;
    const pts = CHAO[t === 3 && i < n - 1 ? '3h' : t]; const step = (x1 - x0) / (pts.length - 1);
    svg += `<polyline points="${pts.map((c, k) => `${x0 + step * k},${y(c)}`).join(' ')}" fill="none" stroke="var(--blue)" stroke-width="${per ? 3 : 5}" stroke-linecap="round" stroke-dasharray="${per ? '6 5' : '0'}" opacity=".85"/>`;
    const bad = verdict && !verdict[i].ok;
    svg += `<text x="${(x0 + x1) / 2}" y="${H - 26}" text-anchor="middle" font-size="22" font-family="var(--jp)" class="t${t}" ${bad ? 'fill="var(--red)"' : ''}>${esc(chars[i] || '')}</text>`;
    svg += `<text x="${(x0 + x1) / 2}" y="${H - 6}" text-anchor="middle" font-size="12" fill="var(--muted)">${esc(syl[i] || '')} · ${t === 5 ? 'neutral' : 'tone ' + t}</text>`;
    const s = per?.[i];
    if (s) {
      const sx = (x1 - x0) / Math.max(1, s.curve.length - 1);
      svg += `<polyline points="${s.curve.map((v, k) => `${(x0 + sx * k).toFixed(1)},${ys(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${verdict[i].ok ? 'var(--green)' : 'var(--accent)'}" stroke-width="3" stroke-linecap="round"/>`;
    }
  });
  svg += `</svg><div class="legend" style="justify-content:center"><span><i style="background:var(--blue)"></i>target tone</span>${per ? '<span><i style="background:var(--green)"></i>your pitch (ok)</span><span><i style="background:var(--accent)"></i>your pitch (off)</span>' : ''}</div>`;
  return svg;
}

// Time-normalised semitone curve sampled at 60 points
function curve(frames) {
  const span = speechSpan(frames); if (!span) return null;
  const fr = frames.slice(span.a, span.b + 1); const v = fr.map(f => f.f0).filter(Boolean).sort((a, b) => a - b); if (v.length < 5) return null;
  const ref = v[v.length >> 1]; const out = [];
  for (let i = 0; i < 60; i++) { const f = fr[Math.floor(i * (fr.length - 1) / 59)]; out.push(f.f0 ? semitones(f.f0, ref) : null); }
  for (let i = 0; i < out.length; i++) if (out[i] == null) { const prev = out.slice(0, i).reverse().find(x => x != null); out[i] = prev ?? 0; }
  return out;
}
function contourSimilarity(a, b) {
  const x = curve(a), y = curve(b); if (!x || !y) return 0;
  const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
  let num = 0, dx = 0, dy = 0; for (let i = 0; i < x.length; i++) { num += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; }
  const r = dx && dy ? num / Math.sqrt(dx * dy) : 0;
  return Math.max(0, Math.round(r * 100));
}
function contourPlot(nat, mine) {
  const W = 560, H = 160, pad = 20; const path = (c, color) => c ? `<polyline points="${c.map((v, i) => `${pad + (W - pad * 2) * i / 59},${Math.max(10, Math.min(H - 10, H / 2 - v * 6))}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5"/>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block;margin:auto">${path(curve(nat), 'var(--blue)')}${mine ? path(curve(mine), 'var(--accent)') : ''}</svg>
    <div class="legend" style="justify-content:center"><span><i style="background:var(--blue)"></i>native speaker</span>${mine ? '<span><i style="background:var(--accent)"></i>you</span>' : ''}</div>`;
}

const guide = `<div class="card"><h3>Mandarin tones in 2 minutes</h3>
  <p>Every syllable has a pitch shape, and the shape is part of the word: <span class="jpf t1">妈 mā</span> mother, <span class="jpf t2">麻 má</span> hemp, <span class="jpf t3">马 mǎ</span> horse, <span class="jpf t4">骂 mà</span> to scold. Pitch is measured on a 1 (lowest) to 5 (highest) scale of <i>your own</i> voice.</p>
  <ul><li><b class="t1">1st tone (55)</b>: high and level, held steady — like singing one note.</li>
  <li><b class="t2">2nd tone (35)</b>: rises from mid to high — like asking "huh?"</li>
  <li><b class="t3">3rd tone (214)</b>: low and dipping. On its own it dips and rises; before another syllable it is just <b>low (21)</b> — that "half third tone" is how you will say it most of the time.</li>
  <li><b class="t4">4th tone (51)</b>: falls sharply from high to low — like a firm "No!"</li>
  <li><b class="t5">Neutral tone</b>: short and light; its pitch depends on the tone before: 妈妈 māma, 谢谢 xièxie, particles 吗 / 的 / 了.</li></ul>
  <h3>Tone changes (sandhi)</h3><ul>
  <li>3 + 3 → 2 + 3: 你好 nǐ hǎo is said <b>ní hǎo</b>.</li>
  <li>不 bù → <b>bú</b> before a 4th tone: 不是 bú shì.</li>
  <li>一 yī → <b>yí</b> before a 4th tone (一个 yí gè), <b>yì</b> before other tones (一天 yì tiān).</li></ul>
  <h3>How the coach measures you</h3><p class="small">Your recording is analysed in the browser: the pitch (F0) is tracked every 10 ms, silence is trimmed, and the voiced part is split into equal slices — one per syllable. Each slice's start, end and lowest point are compared with the tone's shape, relative to the middle of your own voice, so it works for low and high voices alike. Speech recognition (Chrome/Edge) shows which syllables were heard differently, and the tips explain where to put your tongue and lips. The syllable split is an approximation: speak at an even pace, one word at a time.</p>
  <p class="small muted">Text-to-speech voices are usually accurate for tones but can be flat on neutral tones — trust the blue contour and real native clips.</p></div>`;
