// Speaking: shadowing with recording + speech recognition scoring, conversation prompts, pronunciation guide
import { LEVELS, lvName } from '../levels.js';
import { kv, setKv } from '../store.js';
import { esc, fetchJSON, sample, toast } from '../util.js';
import { speak, stopSpeaking, canRecognize, recognize, stopRecognize, similarity, furiganaHtml, loadTokenizer, recordAudio, readingOf } from '../lang.js';
import { CONVERSATIONS } from '../content/readings.js';
import { track } from '../main.js';
import { recordMiss, recordHit, logResult, missedWords } from '../mastery.js';

export async function render(view, params) {
  track('speaking');
  await loadTokenizer();
  const ex = await fetchJSON('data/examples.json');
  let tab = params.tab || 'shadow', level = kv('speakLevel', 1);
  const draw = () => {
    view.innerHTML = `<h1>Speaking</h1><p class="sub">Shadow native-speed sentences, record yourself, and get an automatic pronunciation score.${canRecognize() ? '' : ' <b>Speech recognition needs Chrome or Edge</b> — recording and playback still work.'}</p>
      <div class="tabs">${[['shadow', 'Shadowing'], ['conv', 'Conversation'], ['pron', 'Pronunciation guide']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${tab !== 'pron' ? `<div class="row" style="margin-bottom:14px">${LEVELS.map(l => `<button class="btn sm ${l === level ? 'on' : ''}" data-lv="${l}">${lvName(l)}</button>`).join('')}</div>` : ''}<div class="sbody"></div>`;
    const body = view.querySelector('.sbody');
    if (tab === 'shadow') shadow(body, ex.filter(e => e[4] === level && e[0].length <= (level <= 2 ? 12 : level <= 4 ? 20 : 30)));
    else if (tab === 'conv') conversation(body, CONVERSATIONS.filter(c => c.lv >= level));
    else body.innerHTML = pron;
  };
  draw();
  view.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); }
    const l = e.target.closest('[data-lv]'); if (l) { level = +l.dataset.lv; setKv('speakLevel', level); draw(); }
  });
  return () => { stopSpeaking(); stopRecognize(); };
}

function shadow(body, pool) {
  const next = () => {
    const e = sample(pool);
    body.innerHTML = `<div class="card" style="max-width:780px;margin:0 auto;text-align:center">
      <div class="sent-jp" data-sentence="${esc(e[0])}">${furiganaHtml(e[0])}</div><div class="muted">${esc(e[1])}</div>
      <div class="row" style="justify-content:center;margin:16px 0"><button class="btn" data-play>🔊 Native</button><button class="btn" data-slow>🐢 Slow</button><button class="btn primary" data-rec>🎤 Record &amp; check</button><button class="btn" data-mine-play disabled>▶ My voice</button><button class="btn" data-next>Next →</button></div>
      <div class="out"></div>
      <p class="small muted">Method: listen 2–3×, then speak <i>along with</i> the audio, then record yourself alone. Match rhythm and intonation, not just sounds.</p></div>`;
    speak(e[0]);
    let myAudio = null;
    body.querySelector('[data-play]').onclick = () => speak(e[0]);
    body.querySelector('[data-slow]').onclick = () => speak(e[0], { rate: 0.65 });
    body.querySelector('[data-next]').onclick = next;
    body.querySelector('[data-mine-play]').onclick = () => myAudio && new Audio(myAudio).play();
    body.querySelector('[data-rec]').onclick = async ev => {
      const b = ev.currentTarget; b.disabled = true; const out = body.querySelector('.out');
      out.innerHTML = '<span class="rec-dot"></span> Speak now…';
      let rec = null; try { rec = await recordAudio(); } catch { out.innerHTML = '<span class="bad">Microphone not available</span>'; }
      let text = '';
      if (canRecognize()) { try { text = await recognize({ onInterim: s => out.innerHTML = `<span class="rec-dot"></span> ${esc(s)}` }); } catch (err) { out.innerHTML = `<span class="bad">${esc(err.message)}</span>`; } }
      else await new Promise(r => setTimeout(r, Math.max(2500, e[0].length * 250)));
      if (rec) { const blob = await rec.stop(); myAudio = URL.createObjectURL(blob); body.querySelector('[data-mine-play]').disabled = false; }
      b.disabled = false;
      if (!canRecognize()) { out.innerHTML = 'Recorded. Compare your voice with the native audio.'; return; }
      const score = similarity(text, e[0]); logResult('speaking', score); missedWords(e[0], text).forEach(w => recordMiss('word', w, { source: 'shadowing', context: e[0] }));
      out.innerHTML = `<div class="score-ring ${score >= 85 ? 'ok' : score >= 60 ? '' : 'bad'}">${score}%</div><div>Recognized: <span class="jpf">${esc(text || '(nothing)')}</span></div><div class="small muted jpf">Target reading: ${esc(readingOf(e[0]))}</div>`;
    };
  };
  next();
}

function conversation(body, pool) {
  let i = 0; const list = [...pool].sort(() => Math.random() - .5);
  const next = () => {
    const c = list[i++ % list.length];
    body.innerHTML = `<div class="card" style="max-width:780px;margin:0 auto"><div class="hint-line">Answer out loud in Chinese</div>
      <div class="row"><button class="audio-btn big" data-q>🔊</button><div><div class="sent-jp" data-sentence="${esc(c.q)}">${furiganaHtml(c.q)}</div><details><summary class="small muted">English</summary>${esc(c.en)}</details></div></div>
      <div class="row" style="margin:14px 0"><button class="btn primary" data-ans>🎤 Answer</button><button class="btn" data-model>Show model answers</button><button class="btn" data-next>Next question →</button></div>
      <div class="out"></div><div class="model hidden"><h3>Model answers</h3>${c.a.map(a => `<div style="margin:6px 0" data-sentence="${esc(a)}"><span class="jpf" style="font-size:18px">${furiganaHtml(a)}</span> <button class="audio-btn" data-tts="${esc(a)}">🔊</button></div>`).join('')}</div></div>`;
    speak(c.q);
    body.querySelector('[data-q]').onclick = () => speak(c.q);
    body.querySelector('[data-next]').onclick = next;
    body.querySelector('[data-model]').onclick = () => body.querySelector('.model').classList.remove('hidden');
    body.querySelector('[data-ans]').onclick = async () => {
      const out = body.querySelector('.out');
      if (!canRecognize()) { toast('Speech recognition needs Chrome or Edge'); return; }
      out.innerHTML = '<span class="rec-dot"></span> Listening…';
      try {
        const t = await recognize({ onInterim: s => out.innerHTML = `<span class="rec-dot"></span> ${esc(s)}` });
        out.innerHTML = t ? `<div class="notice">You said: <span class="jpf" style="font-size:18px" data-sentence="${esc(t)}">${furiganaHtml(t)}</span> <button class="audio-btn" data-tts="${esc(t)}">🔊</button><div class="small muted">Compare with the model answers. If the transcript matches what you meant, your pronunciation was understood.</div></div>` : 'Nothing recognized — try again.';
      } catch (err) { out.innerHTML = `<span class="bad">${esc(err.message)}</span>`; }
    };
  };
  next();
}

const pron = `<div class="card"><h3>Mandarin pronunciation essentials</h3>
  <h3>1. Tones carry meaning</h3><p>mā 妈 (mother), má 麻 (hemp), mǎ 马 (horse), mà 骂 (scold). A wrong tone is a wrong word. Practise in <a href="#/kana?t=tones">Pinyin &amp; Tones</a> and see your pitch in the <a href="#/accent">Tone coach</a>.</p>
  <h3>2. Tone changes (sandhi)</h3><p>Two 3rd tones: the first becomes 2nd — nǐ hǎo is said ní hǎo. 不 becomes bú before a 4th tone (bú shì); 一 is yí before a 4th tone and yì before others.</p>
  <h3>3. Neutral tone</h3><p>Particles and second syllables are often short and light: 吗 ma, 的 de, 了 le, 妈妈 māma, 东西 dōngxi.</p>
  <h3>4. Retroflex vs flat</h3><p>zh / ch / sh / r curl the tongue tip back; z / c / s keep it behind the teeth. 是 shì vs 四 sì, 找 zhǎo vs 早 zǎo.</p>
  <h3>5. Aspiration</h3><p>p, t, k, q, ch, c have a strong puff of air; b, d, g, j, zh, z have none (and are not voiced like English b/d/g). Hold paper in front of your mouth: it should move for 怕 pà, not for 爸 bà.</p>
  <h3>6. j / q / x and ü</h3><p>j, q, x are said with the tongue flat against the lower teeth, always before i or ü. ü is "ee" with rounded lips; after j/q/x/y the dots are dropped: 去 qù, 鱼 yú.</p>
  <h3>7. -n vs -ng</h3><p>-n ends at the teeth, -ng at the back of the mouth: 金 jīn vs 京 jīng, 饭 fàn vs 放 fàng.</p>
  <h3>8. Erhua</h3><p>In Beijing speech many words add -r: 一点儿 yìdiǎnr, 哪儿 nǎr. Understand it; using it is optional.</p></div>`;
