// Immersion player: watch dramas / cartoons / any video with Chinese subtitles, pinyin, click-lookup and sentence mining.
import { kv, setKv } from '../store.js';
import { esc, toast, readFileText, blobToDataURL, fmtDuration, debounce } from '../util.js';
import { furiganaHtml, loadTokenizer, tokenize, speak } from '../lang.js';
import { knownWords, logActivity, hidePopup } from '../main.js';
import { mineDialog } from './common.js';

// ---------- subtitle parsing ----------
const ts = s => { const m = s.trim().match(/(?:(\d+):)?(\d+):(\d+)(?:[.,](\d+))?/); if (!m) return 0; return (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (m[4] ? +('0.' + m[4]) : 0); };
export function parseSubs(text, name = '') {
  text = text.replace(/^﻿/, '').replace(/\r/g, '');
  const out = [];
  if (/\[Events\]/i.test(text) || /\.ass$|\.ssa$/i.test(name)) {
    let fmt = null;
    for (const line of text.split('\n')) {
      if (/^Format:/i.test(line) && fmt === null && /Start/.test(line) && /Text/.test(line)) fmt = line.slice(7).split(',').map(s => s.trim().toLowerCase());
      if (/^Dialogue:/i.test(line) && fmt) {
        const parts = line.slice(9).split(','); const o = {};
        fmt.forEach((f, i) => o[f] = f === 'text' ? parts.slice(i).join(',') : parts[i]);
        const t = o.text.replace(/\{[^}]*\}/g, '').replace(/\\N|\\n/g, '\n').replace(/\\h/g, ' ').trim();
        if (t && !/^(sign|op|ed|song|karaoke)/i.test(o.style || '')) out.push({ start: ts(o.start), end: ts(o.end), text: t });
      }
    }
  } else {
    for (const block of text.split(/\n\s*\n/)) {
      const lines = block.split('\n').filter(Boolean);
      const i = lines.findIndex(l => l.includes('-->')); if (i < 0) continue;
      const [a, b] = lines[i].split('-->');
      const t = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').trim();
      if (t) out.push({ start: ts(a), end: ts(b), text: t });
    }
  }
  out.sort((a, b) => a.start - b.start);
  // merge identical consecutive lines
  return out.filter((s, i) => !(i && out[i - 1].text === s.text && Math.abs(out[i - 1].end - s.start) < 0.05 && (out[i - 1].end = s.end)));
}

export async function render(view, params = {}) {
  await loadTokenizer().catch(() => {});
  let subs = [], subsEn = [], offset = 0, cur = -1, mode = kv('immMode', 'show'), autoPause = false, loopLine = false, yt = null, ytTimer = null, fileName = '', subsName = '', lastWord = null;
  let video = null; const furiCache = new Map();

  view.innerHTML = `<div class="spread"><div><h1>Subtitle Player</h1><p class="sub">Load any video or audio file from your computer plus Chinese subtitles (.srt / .ass / .vtt). Every word becomes clickable, with tone-coloured pinyin.</p></div>
    <div class="row"><label class="btn primary">🎬 Open video/audio<input type="file" accept="video/*,audio/*,.mkv" hidden class="vf"></label><label class="btn">字 Chinese subs<input type="file" accept=".srt,.ass,.ssa,.vtt,.txt" hidden class="sf"></label><label class="btn">EN subs<input type="file" accept=".srt,.ass,.ssa,.vtt" hidden class="ef"></label><button class="btn" data-yt>YouTube…</button></div></div>
    <div class="player-wrap"><div>
      <div class="video-box"><div class="empty vb-empty" style="color:#bbb;padding-top:12%">Open a video file to start.<br><span class="small">Drag &amp; drop video and subtitle files here too.</span></div><div class="sub-overlay"><div class="line hidden"></div><br><span class="en hidden"></span></div></div>
      <div class="ctrl-bar">
        <button class="btn sm" data-c="prev" title="Previous line (←)">⏮ Line</button><button class="btn sm" data-c="replay" title="Replay line (↓)">↺ Replay</button><button class="btn sm" data-c="play" title="Play/Pause (Space)">⏯</button><button class="btn sm" data-c="next" title="Next line (→)">Line ⏭</button>
        <select class="mode" title="Subtitle mode (S)"><option value="show">Subs: show</option><option value="blur">Subs: blurred (hover)</option><option value="hide">Subs: hidden</option></select>
        <button class="btn sm ${autoPause ? 'on' : ''}" data-c="ap" title="Pause after each line (P)">Auto-pause</button><button class="btn sm" data-c="loop" title="Loop current line (L)">Loop line</button>
        <button class="btn sm" data-c="en">EN</button>
        <select class="speed"><option value="0.75">0.75×</option><option value="0.9">0.9×</option><option value="1" selected>1×</option><option value="1.15">1.15×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select>
        <span class="small muted">Offset</span><button class="btn sm" data-c="off-">−</button><b class="off small">0.0s</b><button class="btn sm" data-c="off+">＋</button>
        <button class="btn sm primary" data-c="mine" title="Mine current line (M)">⛏ Mine line</button><button class="btn sm" data-c="fs">⛶</button>
      </div>
      <div class="stats small muted"></div>
    </div>
    <div><input type="search" class="ss" placeholder="Search subtitles…" style="width:100%;margin-bottom:8px"><div class="sub-list"><div class="muted" style="cursor:default">Subtitles appear here. Click a line to jump to it.</div></div></div></div>
    <h2>How to immerse with dramas and video</h2><div class="grid">
      <div class="card"><h3>1 · Get Chinese subtitles</h3><p class="small">Many Chinese dramas and shows have hard-coded or downloadable Chinese subtitles. Search "<i>show name</i> 中文字幕 srt", or use YouTube videos that have Chinese captions. Match the episode, then fix timing with the offset buttons.</p></div>
      <div class="card"><h3>2 · Watch actively</h3><p class="small">Pause on lines you almost understand. Click unknown words. Use <b>Auto-pause</b> for intensive study of one episode, then rewatch it normally.</p></div>
      <div class="card"><h3>3 · Mine sentences</h3><p class="small">Press <b>M</b> on a line with one unknown word. You get a card with the sentence, a screenshot and the audio clip from the show, in your Mining deck.</p></div>
      <div class="card"><h3>4 · Wean off subtitles</h3><p class="small">Use <b>blurred</b> mode: listen first, hover to reveal only when lost. Later, hide subs completely.</p></div>
    </div>
    <p class="small muted">Shortcuts: Space play/pause · ←/→ previous/next line · ↓ replay line · S cycle subtitles · P auto-pause · L loop · M mine · F fullscreen</p>`;

  const box = view.querySelector('.video-box'), lineEl = view.querySelector('.sub-overlay .line'), enEl = view.querySelector('.sub-overlay .en'), list = view.querySelector('.sub-list'), overlay = view.querySelector('.sub-overlay');
  view.querySelector('.mode').value = mode; overlay.classList.toggle('blur', mode === 'blur');
  let showEn = false;

  const now = () => yt ? (yt.getCurrentTime?.() || 0) : (video?.currentTime || 0);
  const seek = t => { if (yt) yt.seekTo(t, true); else if (video) video.currentTime = t; };
  const play = () => yt ? yt.playVideo() : video?.play();
  const pause = () => yt ? yt.pauseVideo() : video?.pause();
  const paused = () => yt ? yt.getPlayerState?.() !== 1 : video?.paused;
  const lineAt = t => { t -= offset; let idx = -1; for (let i = 0; i < subs.length; i++) { if (subs[i].start <= t + 0.01) idx = i; else break; } return idx; };
  const furi = i => { if (!furiCache.has(i)) furiCache.set(i, furiganaHtml(subs[i].text, { knownWords })); return furiCache.get(i); };

  const show = i => {
    const t = now() - offset;
    const active = i >= 0 && t <= subs[i].end + 0.05;
    if (!active || mode === 'hide') lineEl.classList.add('hidden');
    else { if (lineEl.dataset.i !== String(i)) { lineEl.innerHTML = furi(i); lineEl.dataset.i = i; lineEl.dataset.sentence = subs[i].text.replace(/\n/g, ' '); } lineEl.classList.remove('hidden'); }
    if (showEn && subsEn.length) { const e = subsEn.find(s => s.start <= t && s.end >= t); enEl.textContent = e?.text || ''; enEl.classList.toggle('hidden', !e); } else enEl.classList.add('hidden');
    if (i !== cur) {
      list.querySelector('.cur')?.classList.remove('cur');
      const row = list.querySelector(`[data-i="${i}"]`); if (row) { row.classList.add('cur'); if (!list.matches(':hover')) row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }
  };
  let lastT = 0, playedMs = 0;
  const tick = () => {
    if (!subs.length && !video && !yt) return;
    const t = now();
    if (!paused()) { const d = t - lastT; if (d > 0 && d < 2) playedMs += d * 1000; }
    lastT = t;
    if (playedMs > 15000) { logActivity('immersion', playedMs); playedMs = 0; }
    if (!subs.length) return;
    const i = lineAt(t);
    if (cur >= 0 && i !== cur && !paused()) {
      if (loopLine) { seek(subs[cur].start + offset); return; }
      if (autoPause && (t - offset) >= subs[cur].end) { pause(); seek(subs[cur].end + offset - 0.05); return; }
    }
    show(i); cur = i;
    if (fileName) savePos();
  };
  const savePos = debounce(() => { const p = kv('immPos', {}); p[fileName] = now(); setKv('immPos', p); }, 3000);
  const drawList = (filter = '') => {
    list.innerHTML = subs.map((s, i) => !filter || s.text.includes(filter) ? `<div data-i="${i}"><small>${fmtT(s.start)}</small>${esc(s.text)}</div>` : '').join('') || '<div class="muted">No lines</div>';
  };
  const fmtT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const stats = () => {
    if (!subs.length) return;
    let content = 0, known = 0; const uniq = new Set();
    for (const s of subs) for (const t of tokenize(s.text)) if (/^(名詞|動詞|形容詞|副詞)$/.test(t.pos) && !/数|非自立|接尾/.test(t.pos_detail_1 || '')) { const b = t.basic_form !== '*' ? t.basic_form : t.surface_form; content++; uniq.add(b); if (knownWords.has(b) || knownWords.has(t.surface_form)) known++; }
    const pct = content ? Math.round(100 * known / content) : 0;
    view.querySelector('.stats').innerHTML = `${subs.length} lines · ${uniq.size} unique words · you know ~<b>${pct}%</b> of word occurrences ${pct >= 90 ? '(great for extensive watching)' : pct >= 70 ? '(good for active study)' : '(challenging — consider easier content or use auto-pause)'} · Known = your mature flashcards + words you marked known.`;
  };

  // ---------- loading ----------
  const loadVideo = file => {
    yt?.destroy?.(); yt = null; clearInterval(ytTimer);
    box.querySelector('.vb-empty')?.remove(); box.querySelector('video, .yt')?.remove();
    video = document.createElement('video'); video.controls = true; video.src = URL.createObjectURL(file); video.preload = 'auto';
    box.prepend(video); fileName = file.name;
    video.ontimeupdate = tick; video.onseeked = tick;
    video.onloadedmetadata = () => { const p = kv('immPos', {})[fileName]; if (p > 5 && p < video.duration - 10) { video.currentTime = p; toast('Resumed where you left off'); } };
    video.playbackRate = +view.querySelector('.speed').value;
    clearInterval(ytTimer); ytTimer = setInterval(tick, 150);
  };
  const loadSubs = async (file, en = false) => {
    const parsed = parseSubs(await readFileText(file), file.name);
    if (!parsed.length) { toast('Could not read any subtitle lines'); return; }
    if (en) { subsEn = parsed; showEn = true; view.querySelector('[data-c=en]').classList.add('on'); toast(`${parsed.length} English lines`); return; }
    subs = parsed; subsName = file.name; furiCache.clear(); offset = kv('immOffset', {})[file.name] || 0; view.querySelector('.off').textContent = offset.toFixed(1) + 's';
    drawList(); toast(`${subs.length} subtitle lines loaded`); setTimeout(stats, 50);
  };
  view.querySelector('.vf').onchange = e => e.target.files[0] && loadVideo(e.target.files[0]);
  view.querySelector('.sf').onchange = e => e.target.files[0] && loadSubs(e.target.files[0]);
  view.querySelector('.ef').onchange = e => e.target.files[0] && loadSubs(e.target.files[0], true);
  box.addEventListener('dragover', e => e.preventDefault());
  box.addEventListener('drop', e => {
    e.preventDefault();
    for (const f of e.dataTransfer.files) { if (/\.(srt|ass|ssa|vtt)$/i.test(f.name)) loadSubs(f, /\.en\.|eng|english/i.test(f.name)); else loadVideo(f); }
  });
  view.querySelector('[data-yt]').onclick = async () => {
    const url = prompt('YouTube URL (then load a Chinese subtitle file for it):'); if (!url) return;
    const id = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/)?.[1]; if (!id) { toast('Not a YouTube URL'); return; }
    loadYT(id);
  };
  const loadYT = async id => {
    if (!window.YT?.Player) { await new Promise(res => { window.onYouTubeIframeAPIReady = res; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s); }); }
    video?.pause(); video?.remove(); video = null; box.querySelector('.vb-empty')?.remove(); box.querySelector('.yt')?.remove();
    const d = document.createElement('div'); d.className = 'yt'; box.prepend(d); fileName = 'yt:' + id;
    yt = new YT.Player(d, { host: 'https://www.youtube-nocookie.com', videoId: id, playerVars: { cc_load_policy: 0, rel: 0, playsinline: 1, origin: location.origin }, events: { onReady: () => { clearInterval(ytTimer); ytTimer = setInterval(tick, 200); } } });
  };
  if (params.yt) { loadYT(params.yt); toast('Now open a Chinese subtitle file (.srt / .vtt) for this video'); }

  // ---------- controls ----------
  const go = i => { if (!subs.length) return; i = Math.max(0, Math.min(subs.length - 1, i)); seek(subs[i].start + offset); cur = i; show(i); play(); };
  const cycleMode = () => { mode = mode === 'show' ? 'blur' : mode === 'blur' ? 'hide' : 'show'; view.querySelector('.mode').value = mode; overlay.classList.toggle('blur', mode === 'blur'); setKv('immMode', mode); show(cur); };
  view.querySelector('.mode').onchange = e => { mode = e.target.value; overlay.classList.toggle('blur', mode === 'blur'); setKv('immMode', mode); show(cur); };
  view.querySelector('.speed').onchange = e => { if (video) video.playbackRate = +e.target.value; yt?.setPlaybackRate?.(+e.target.value); };
  view.querySelector('.ss').oninput = e => drawList(e.target.value.trim());
  const ctl = c => {
    if (c === 'prev') go(cur - 1); else if (c === 'next') go(cur + 1); else if (c === 'replay') go(cur);
    else if (c === 'play') paused() ? play() : pause();
    else if (c === 'ap') { autoPause = !autoPause; view.querySelector('[data-c=ap]').classList.toggle('on', autoPause); toast(`Auto-pause ${autoPause ? 'on' : 'off'}`); }
    else if (c === 'loop') { loopLine = !loopLine; view.querySelector('[data-c=loop]').classList.toggle('on', loopLine); }
    else if (c === 'en') { showEn = !showEn; view.querySelector('[data-c=en]').classList.toggle('on', showEn); if (showEn && !subsEn.length) toast('Load an English subtitle file with "EN subs"'); show(cur); }
    else if (c === 'off-' || c === 'off+') { offset += c === 'off+' ? 0.5 : -0.5; view.querySelector('.off').textContent = offset.toFixed(1) + 's'; const o = kv('immOffset', {}); o[subsName || fileName] = offset; setKv('immOffset', o); tick(); }
    else if (c === 'fs') { document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen(); }
    else if (c === 'mine') mine();
  };
  view.addEventListener('click', e => {
    const c = e.target.closest('[data-c]'); if (c) { ctl(c.dataset.c); return; }
    const row = e.target.closest('.sub-list [data-i]'); if (row) go(+row.dataset.i);
    const tok = e.target.closest('.sub-overlay .tok'); if (tok) { pause(); lastWord = tok.dataset.w; }
  });
  const onKey = e => {
    if (e.target.matches('input, textarea, select') || document.querySelector('.modal-back')) return;
    const k = e.key;
    if (k === ' ') { e.preventDefault(); ctl('play'); } else if (k === 'ArrowLeft') { e.preventDefault(); ctl('prev'); } else if (k === 'ArrowRight') { e.preventDefault(); ctl('next'); }
    else if (k === 'ArrowDown') { e.preventDefault(); ctl('replay'); } else if (k === 's' || k === 'S') cycleMode(); else if (k === 'p' || k === 'P') ctl('ap');
    else if (k === 'l' || k === 'L') ctl('loop'); else if (k === 'm' || k === 'M') ctl('mine'); else if (k === 'f' || k === 'F') ctl('fs');
  };
  document.addEventListener('keydown', onKey);

  async function mine() {
    if (cur < 0 || !subs[cur]) { toast('No subtitle line at this position'); return; }
    pause(); hidePopup();
    const s = subs[cur]; const sentence = s.text.replace(/\n/g, ' ');
    let image = '', audio = '';
    if (video && video.videoWidth) {
      try { const c = document.createElement('canvas'); const w = Math.min(640, video.videoWidth); c.width = w; c.height = Math.round(video.videoHeight * w / video.videoWidth); c.getContext('2d').drawImage(video, 0, 0, c.width, c.height); image = c.toDataURL('image/jpeg', 0.72); } catch { }
      try { audio = await recordClip(video, s.start + offset, s.end + offset); } catch (err) { console.warn(err); }
    }
    const en = subsEn.find(x => x.start <= s.end && x.end >= s.start)?.text || '';
    let word = lastWord || '', reading = '', meaning = '';
    if (word) { const { lookup } = await import('../dict.js'); const e = (await lookup(word, 1))[0]; if (e) { reading = e.r[0]; meaning = e.s.slice(0, 2).map(x => x.g).join('; '); word = e.k[0] || e.r[0]; } }
    mineDialog({ word, reading, meaning, sentence, sentenceMeaning: en, image, audio, source: fileName.startsWith('yt:') ? 'YouTube ' + fileName.slice(3) : `${fileName} ${fmtT(s.start)}` });
    lastWord = null;
  }
  return () => { document.removeEventListener('keydown', onKey); clearInterval(ytTimer); if (playedMs) logActivity('immersion', playedMs); video?.pause(); yt?.destroy?.(); };
}

// Record the audio of [start, end] from a video element
async function recordClip(video, start, end) {
  const stream = (video.captureStream || video.mozCaptureStream).call(video);
  const tracks = stream.getAudioTracks(); if (!tracks.length) return '';
  const rec = new MediaRecorder(new MediaStream(tracks)); const chunks = [];
  rec.ondataavailable = e => chunks.push(e.data);
  const wasMuted = video.muted;
  video.currentTime = Math.max(0, start - 0.15);
  await new Promise(r => video.addEventListener('seeked', r, { once: true }));
  rec.start(); await video.play();
  toast('Recording audio clip…', 1500);
  await new Promise(r => { const chk = () => { if (video.currentTime >= end + 0.25 || video.paused) r(); else requestAnimationFrame(chk); }; chk(); });
  video.pause(); video.muted = wasMuted;
  const blob = await new Promise(r => { rec.onstop = () => r(new Blob(chunks, { type: rec.mimeType })); rec.stop(); });
  return blobToDataURL(blob);
}
