// Video library (#/videos), player (#/videos/<youtubeId>) and Shorts feed (#/videos/shorts).
// Library: your own videos plus an endless live feed built from YouTube searches per genre and level (dramas,
// cartoons, variety, C-pop, vlogs, learner videos), YouTube search,
// Shorts, browse by level / genre, your own links, saved moments.
// Player: YouTube's player plus our own tappable subtitle bar (word chips with tone-coloured pinyin, colour by
// word type, English line) and learning tools: replay, loop, slow down, shadow, save moments and lines.
import { kv, setKv } from '../store.js';
import { esc, toast, shuffle } from '../util.js';
import { VIDEOS, GENRES, LEVELS, CHANNELS, thumb } from '../content/videos.js';
import { genreFeed, searchVideos, cachedVideo, anyChannel } from '../yt.js';
import { search } from '../dict.js';
import { entryHtml } from './common.js';
import { subtitleBar } from './subs.js';
import { addHistory } from './youtube.js';
import { loadTokenizer, furiganaHtml, furiganize, canRecognize, recognize, stopRecognize, bindIME, similarity, readingOf } from '../lang.js';
import { addNote } from '../notes.js';
import { getOrCreateDeck } from '../sched.js';
import { ROOT } from '../install.js';
import { count, award, profile } from '../game.js';
import { fox } from '../mascot.js';
import { track } from '../main.js';

const gone = () => kv('videoGone', {});
const mine = () => kv('myVideos', []);
const all = () => [...mine(), ...VIDEOS].filter(v => !gone()[v.id]);
const byId = id => all().find(v => v.id === id) || mine().find(v => v.id === id) || VIDEOS.find(v => v.id === id) || cachedVideo(id) || { id, title: 'YouTube video', genre: 'mine', level: 'medium', channel: '', en: '' };
const rating = () => kv('videoRating', {});
const lvName = l => LEVELS.find(x => x[0] === l)?.[1] || '';
const gName = g => GENRES.find(x => x[0] === g)?.[1] || (g === 'search' ? 'Search' : g === 'yt' ? 'YouTube' : 'Your videos');
const bars = n => `<span class="lv-bars">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
const seen = id => kv('videoSeen', {})[id];
const card = (v, cls = '') => v.short
  ? `<a class="v-card short ${cls}" href="#/videos/shorts?g=${v.genre || ''}&start=${v.id}"><span class="v-thumb tall" style="background-image:url('https://i.ytimg.com/vi/${v.id}/frame0.jpg'),url('${thumb(v.id)}')"><span class="v-dur">Shorts</span></span><b class="jpf">${esc(v.title)}</b><small>${esc(v.channel || '')}</small></a>`
  : `<a class="v-card ${cls}" href="#/videos/${v.id}"><span class="v-thumb" style="background-image:url('${thumb(v.id)}')">${v.min ? `<span class="v-dur">${v.min} min</span>` : ''}${seen(v.id) ? '<span class="v-seen">✓ watched</span>' : ''}${kv(`subs:${v.id}`, null) ? '<span class="v-subs" title="Has tappable subtitles">字</span>' : ''}</span><b class="jpf">${esc(v.title)}</b><small>${esc(v.channel || gName(v.genre))}</small></a>`;
const idOf = url => String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1] || (/^[\w-]{11}$/.test(url) ? url : null);
const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const okLive = v => !gone()[v.id] && rating()[v.id] !== -1;

export async function render(view, params) {
  track('immersion');
  if (params.path[0] === 'shorts') return shortsFeed(view, params);
  if (params.path[0]) return player(view, params.path[0]);
  return library(view, params);
}

// ======================= library =======================
function library(view, params) {
  const goal = profile().goal; let forYou = kv('videoGenre', 'drama');
  const filt = { genre: params.genre || '', level: params.level || '', q: params.q || '', tab: params.tab === 'shorts' ? 'shorts' : 'videos' };
  const cleanups = [];
  const searchBar = `<form class="v-search" data-search><input type="search" name="q" placeholder="Search dramas, cartoons, songs, shows…" value="${esc(filt.q)}" aria-label="Search videos"><button class="btn primary">Search</button></form>`;
  const draw = () => {
    cleanups.splice(0).forEach(f => f());
    const A = all(); const r = rating();
    const liked = new Set(A.filter(v => r[v.id] === 1).map(v => v.genre));
    const lvPref = ['new', 'kana', 'n5'].includes(profile().level) ? 'easy' : ['n4', 'n3'].includes(profile().level) ? 'medium' : 'hard';
    const score = v => (liked.has(v.genre) ? 3 : 0) + (v.genre === forYou ? 2 : 0) + (v.level === lvPref ? 2 : 0) - (seen(v.id) ? 4 : 0) - (r[v.id] === -1 ? 9 : 0) + Math.random();
    const moments = kv('videoMoments', []);
    if (filt.q) {
      view.innerHTML = `<a class="back-link" href="#/videos">← Videos</a>${searchBar}
        <div class="spread"><h2>Results for “${esc(filt.q)}”</h2><label class="small"><input type="checkbox" data-allch ${kv('searchAll', false) ? 'checked' : ''}> Include unofficial channels</label></div>
        <div class="v-grid" data-res><div class="muted">Searching…</div></div><h2>Shorts</h2><div class="v-row" data-sres></div>`;
      const run = async () => {
        const every = kv('searchAll', false);
        try {
          const [vids, sh] = await Promise.all([searchVideos(filt.q, { officialOnly: !every }), searchVideos(filt.q + ' 中文', { shorts: true })]);
          const local = A.filter(v => (v.title + v.channel + (v.en || '')).toLowerCase().includes(filt.q.toLowerCase()));
          const list = [...local, ...vids.filter(v => !local.some(l => l.id === v.id))].filter(okLive);
          view.querySelector('[data-res]').innerHTML = list.map(v => card(v)).join('') || `<p class="muted">No videos from official channels. ${every ? '' : 'Tick “Include unofficial channels” to see everything.'}</p>`;
          view.querySelector('[data-sres]').innerHTML = sh.filter(okLive).slice(0, 20).map(v => card({ ...v, genre: '' }, 'wide')).join('') || '<p class="muted">No Shorts.</p>';
        } catch (e) { view.querySelector('[data-res]').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
      };
      view.querySelector('[data-allch]').onchange = e => { setKv('searchAll', e.target.checked); run(); };
      run();
    } else if (filt.genre || filt.level) {
      const local = A.filter(v => (!filt.genre || v.genre === filt.genre) && (!filt.level || v.level === filt.level));
      const qs = t => `#/videos?${filt.genre ? `genre=${filt.genre}&` : ''}${filt.level ? `level=${filt.level}&` : ''}tab=${t}`;
      view.innerHTML = `<a class="back-link" href="#/videos">← Videos</a>
        <div class="spread"><h1>${filt.genre ? esc(gName(filt.genre)) : ''}${filt.genre && filt.level ? ' · ' : ''}${filt.level ? esc(lvName(filt.level)) : ''}</h1>
        <div class="sec-tabs"><a class="sec-tab ${filt.tab === 'videos' ? 'on' : ''}" href="${qs('videos')}">Videos</a><a class="sec-tab ${filt.tab === 'shorts' ? 'on' : ''}" href="${qs('shorts')}">Shorts</a></div></div>
        <div class="v-grid ${filt.tab === 'shorts' ? 'shorts' : ''}" data-grid>${filt.tab === 'videos' ? local.map(v => card(v)).join('') : ''}</div>
        <div class="feed-more" data-more>Loading more from official channels…</div>`;
      const feed = genreFeed(filt.genre, filt.tab); const have = new Set(local.map(v => v.id));
      const grid = view.querySelector('[data-grid]'); const more = view.querySelector('[data-more]'); let busy = false, alive = true;
      cleanups.push(() => { alive = false; });
      const load = async () => {
        if (busy || feed.done() || !alive) return; busy = true;
        let added = 0;
        while (alive && !feed.done() && added < 8) {
          const list = (await feed.next(3)).filter(v => okLive(v) && !have.has(v.id) && (!filt.level || v.level === filt.level));
          list.forEach(v => have.add(v.id)); added += list.length;
          if (alive) grid.insertAdjacentHTML('beforeend', list.map(v => card(v)).join(''));
        }
        busy = false; if (!alive) return;
        if (feed.done()) more.innerHTML = `That’s ${have.size} ${filt.tab === 'shorts' ? 'Shorts' : 'videos'} from ${feed.total} official channels. <a href="#/videos?q=${encodeURIComponent(filt.genre ? gName(filt.genre) : '日本語')}">Search for more</a>`;
        else if (more.getBoundingClientRect().top < innerHeight + 600) load();
      };
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) load(); }, { rootMargin: '600px' });
      io.observe(more); cleanups.push(() => io.disconnect()); load();
    } else {
      const top = [...A].sort((a, b) => score(b) - score(a)).slice(0, 3);
      view.innerHTML = `
      <div class="page-hero"><div><div class="eyebrow"><span>#Dramas</span><span>#Cartoons</span><span>#C-pop</span><span>#Shorts</span></div><h1>Learn from real Chinese videos</h1>
        <p class="sub">Dramas, cartoons, songs, vlogs and learner videos in Mandarin, found live on YouTube — with tappable pinyin subtitles, a dictionary, line looping and shadowing.</p>
        ${searchBar}<a class="btn yt-open" href="#/youtube"><span class="yt-play">▶</span> Open Chinese YouTube — browse everything</a></div>
        <div class="page-hero-art">${fox('happy', 130)}</div></div>
      <div class="top3">${top.map((v, i) => `<a class="top-pick" href="#/videos/${v.id}"><span class="tp-num">${i + 1}</span><span class="tp-img" style="background-image:url('${thumb(v.id)}')"></span><small class="jpf">${esc(v.title)}</small></a>`).join('')}</div>
      <div class="spread"><h2><span class="accent-text">${esc(gName(forYou))}</span> videos for you <select class="g-pick" aria-label="Genre">${GENRES.map(([g, n]) => `<option value="${g}" ${g === forYou ? 'selected' : ''}>${n}</option>`).join('')}</select></h2><a class="small" href="#/videos?genre=${forYou}">See all ›</a></div>
      <div class="v-row" data-live="${forYou}">${shuffle(A.filter(v => v.genre === forYou)).map(v => card(v, 'wide')).join('')}</div>
      <div class="spread"><h2>📱 ${esc(gName(forYou))} Shorts</h2><a class="small" href="#/videos/shorts?g=${forYou}">Watch Shorts ›</a></div>
      <div class="v-row" data-shorts="${forYou}"><span class="muted small">Loading Shorts…</span></div>
      ${forYou !== 'music' ? `<div class="spread"><h2>🎵 C-pop &amp; songs</h2><a class="small" href="#/videos?genre=music">See all ›</a></div>
      <div class="v-row" data-live="music">${A.filter(v => v.genre === 'music').map(v => card(v, 'wide')).join('')}</div>` : ''}
      <h2>Browse by level</h2>
      <div class="lv-grid">${LEVELS.map(([l, n, b]) => `<a class="lv-card" href="#/videos?level=${l}"><b>${n}</b><small>${CHANNELS.filter(c => c.level === l).length} channels</small>${bars(b)}</a>`).join('')}</div>
      <h2>Browse by genre</h2>
      <div class="genre-grid">${GENRES.map(([g, n, i]) => { const f = A.find(v => v.genre === g); return `<a class="genre-tile" href="#/videos?genre=${g}"><span class="gt-img" style="background-image:url('${f ? thumb(f.id) : ''}')"></span><b>${i} ${n}</b><small>${CHANNELS.filter(c => c.genre === g).length} channels</small></a>`; }).join('')}</div>
      <div class="row" style="margin-top:14px"><button class="btn" data-add>＋ Add a YouTube video</button><a class="btn" href="#/immersion">▶ Your own files + subtitles</a></div>
      ${mine().length ? `<h2>Your videos</h2><div class="v-row">${mine().map(v => card(v, 'wide')).join('')}</div>` : ''}
      ${moments.length ? `<h2>Saved moments</h2><div class="moments">${moments.slice(0, 12).map(m => `<a class="moment" href="#/videos/${m.id}?t=${Math.floor(m.t)}"><span class="v-thumb sm" style="background-image:url('${thumb(m.id)}')"></span><div><b class="jpf">${esc(m.line || byId(m.id).title)}</b><small>${fmt(m.t)} · ${esc(byId(m.id).title)}</small></div></a>`).join('')}</div>` : ''}
      <div class="card flat small muted" style="margin-top:20px">Everything plays from the official YouTube channels of studios, TV stations, artists and creators — nothing is downloaded. New uploads appear here automatically. Some episodes are free only for a limited time; removed videos disappear from the library.</div>`;
      view.querySelector('.g-pick')?.addEventListener('change', e => { forYou = e.target.value; setKv('videoGenre', forYou); draw(); });
      view.querySelector('[data-add]').onclick = () => addVideo();
      view.querySelectorAll('[data-live]').forEach(async row => {
        const have = new Set([...row.querySelectorAll('a')].map(a => a.getAttribute('href').split('/').pop()));
        const list = (await genreFeed(row.dataset.live).next(4).catch(() => [])).filter(v => okLive(v) && !have.has(v.id)).slice(0, 16);
        row.insertAdjacentHTML('beforeend', list.map(v => card(v, 'wide')).join(''));
      });
      const sr = view.querySelector('[data-shorts]');
      genreFeed(forYou, 'shorts').next(3).then(list => { sr.innerHTML = list.filter(okLive).slice(0, 18).map(v => card(v, 'wide')).join('') || '<span class="muted small">No Shorts right now.</span>'; })
        .catch(e => { sr.innerHTML = `<span class="muted small">${esc(e.message)}</span>`; });
    }
    view.querySelector('[data-search]')?.addEventListener('submit', e => { e.preventDefault(); const q = String(new FormData(e.target).get('q') || '').trim(); if (!q) return; const id = idOf(q); location.hash = id ? `#/videos/${id}` : `#/videos?q=${encodeURIComponent(q)}`; });
  };
  draw();
  return () => cleanups.splice(0).forEach(f => f());
}
async function addVideo() {
  const { modal } = await import('../util.js');
  const m = modal(`<h2>Add a YouTube video</h2><label class="small">YouTube link<input class="a-url" placeholder="https://www.youtube.com/watch?v=…" style="width:100%"></label>
    <div class="row"><label class="small">Genre <select class="a-g">${GENRES.map(([g, n]) => `<option value="${g}">${n}</option>`).join('')}</select></label><label class="small">Level <select class="a-l">${LEVELS.map(([l, n]) => `<option value="${l}" ${l === 'medium' ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <label class="small">Title (optional)<input class="a-t" style="width:100%"></label><div class="row" style="margin-top:12px"><button class="btn primary" data-ok>Add</button><button class="btn" data-x>Cancel</button></div>`);
  const $ = s => m.el.querySelector(s); $('[data-x]').onclick = m.close;
  $('[data-ok]').onclick = () => {
    const id = idOf($('.a-url').value.trim()); if (!id) return toast('That doesn’t look like a YouTube link');
    const list = mine().filter(v => v.id !== id); list.unshift({ id, genre: $('.a-g').value, level: $('.a-l').value, title: $('.a-t').value.trim() || 'My video', channel: 'Added by you', en: '', mine: true });
    setKv('myVideos', list); const g = gone(); delete g[id]; setKv('videoGone', g); m.close(); location.hash = `#/videos/${id}`;
  };
}

// ======================= YouTube API =======================
async function ytApi() {
  if (!window.YT?.Player) await new Promise((res, rej) => { const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { prev?.(); res(); }; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => rej(new Error('offline')); document.head.append(s); setTimeout(res, 8000); }).catch(() => { });
  return !!window.YT?.Player;
}
const markGone = (id, code, v) => { if (code === 100 || ((code === 101 || code === 150) && !v?.mine)) { const g = gone(); g[id] = Date.now(); setKv('videoGone', g); } };
// Chinese captions on/off. Picks the Chinese track explicitly (the channel's own before automatic ones),
// because YouTube otherwise reuses whichever caption language was chosen last.
function jaTrack(yt, kind) {
  const ja = (yt.getOption('captions', 'tracklist') || []).filter(t => /^(zh|cmn)/.test(t.languageCode)).sort((a, b) => /Hant|TW|HK/.test(a.languageCode) - /Hant|TW|HK/.test(b.languageCode)); // automatic captions aren't listed here
  const cur = yt.getOption('captions', 'track');
  const pick = ja.find(t => t.kind !== 'asr') || ja[0] || (/^zh/.test(cur?.languageCode || '') ? cur : null) || { languageCode: 'zh-Hans', ...(kind === 'asr' ? { kind: 'asr' } : {}) };
  const { translationLanguage, ...plain } = pick; void translationLanguage; return plain;
}
// Android app: a video with no Chinese subtitles gets YouTube's automatic translation of its other subtitles
// (YouTube's "Auto-translate"), which the app captures like any other subtitles.
function autoTranslate(yt, bar) {
  if (!window.ZhongwenApp?.android || bar?.has?.() || !yt?.loadModule || autoTranslate.tried.has(yt?.getVideoData?.()?.video_id)) return;
  autoTranslate.tried.add(yt?.getVideoData?.()?.video_id);
  try { yt.loadModule('captions'); } catch { }
  setTimeout(() => {
    try {
      if (bar.has() || (yt.getOption('captions', 'tracklist') || []).some(t => /^zh/.test(t.languageCode))) return;
      translateInPlayer(yt);
      setTimeout(() => { if (bar.has()) try { yt.unloadModule('captions'); } catch { } }, 6000);
    } catch { }
  }, 1500);
}
autoTranslate.tried = new Set();
// No Chinese subtitles on the video: show YouTube's automatic translation of its other subtitles
// in the player (YouTube's "Auto-translate"). `from` is the language of the video's subtitles when known.
function translateInPlayer(yt, from, tries = 0) {
  // the player lists a video's subtitles only once it is playing
  try { if (yt.getPlayerState?.() !== 1) { if (tries < 600) setTimeout(() => translateInPlayer(yt, from, tries + 1), 1000); return; } } catch { return; }
  try { yt.loadModule('captions'); } catch { }
  setTimeout(() => {
    try {
      const list = yt.getOption('captions', 'tracklist') || []; // automatic subtitles aren't listed here
      if (list.some(t => /^zh/.test(t.languageCode))) return;
      const src = list.find(t => /^en/.test(t.languageCode) && t.kind !== 'asr') || list.find(t => t.kind !== 'asr') || list[0] || { languageCode: from || 'en', kind: 'asr' };
      const { translationLanguage, ...plain } = src; void translationLanguage;
      yt.setOption('captions', 'track', { ...plain, translationLanguage: { languageCode: 'zh-Hans' } });
    } catch { }
  }, 1200);
}
function captions(yt, on) {
  try {
    yt.loadModule('captions');
    if (!/^zh/.test(yt.getOption('captions', 'track')?.translationLanguage?.languageCode || '')) yt.setOption('captions', 'track', jaTrack(yt)); // keep YouTube's auto-translation if it's on
    if (!on) yt.unloadModule('captions');
  } catch { }
}
// Android app: once YouTube's Chinese captions are in, have YouTube's player load its English version
// (the channel's English track, or YouTube's automatic translation) for a moment so it is captured too.
function askEnglish(yt, bar) {
  const vid = yt?.getVideoData?.()?.video_id || '';
  if (!window.ZhongwenApp?.android || !bar?.needsEnglish?.() || !yt?.loadModule || askEnglish.busy || askEnglish.tried.has(vid)) return;
  askEnglish.busy = true; askEnglish.tried.add(vid); // one try per video, so YouTube isn't asked over and over
  try { yt.loadModule('captions'); } catch { }
  setTimeout(() => { // the captions module needs a moment before its tracks can be read
    try {
      const en = (yt.getOption('captions', 'tracklist') || []).find(t => /^en/.test(t.languageCode) && t.kind !== 'asr');
      const tl = (yt.getOption('captions', 'translationLanguages') || []).find(t => t.languageCode === 'en') || { languageCode: 'en', languageName: 'English' };
      const plain = t => { const { translationLanguage, ...x } = t; void translationLanguage; return x; };
      const list = yt.getOption('captions', 'tracklist') || [];
      const src = bar.kind?.() === 'translated' ? list.find(t => t.kind !== 'asr') || list[0] : null; // auto-translated: English from the same source
      yt.setOption('captions', 'track', en || (src && /^en/.test(src.languageCode) ? plain(src) : { ...(src ? plain(src) : jaTrack(yt, bar.kind?.())), translationLanguage: tl }));
    } catch { }
    setTimeout(() => { askEnglish.busy = false; captions(yt, !bar.has()); }, 6000);
  }, 1200);
}
askEnglish.tried = new Set();
function saveLine(id, t, line, mean) {
  addNote('nt-sentence', { Sentence: line, Meaning: mean || '', MeaningUrdu: '', Keyword: '', HSK: '' }, getOrCreateDeck(`${ROOT}::Videos`).id, ['video', 'mined', `yt_${id}`]);
  const m = kv('videoMoments', []); m.unshift({ id, t, line, at: Date.now() }); setKv('videoMoments', m.slice(0, 200));
}

// ======================= player =======================
async function player(view, id) {
  const v = byId(id); const t0 = +new URLSearchParams(location.hash.split('?')[1] || '').get('t') || 0;
  const r = rating()[id] || 0; const others = shuffle(all().filter(x => x.id !== id && x.genre === v.genre)).slice(0, 6);
  view.innerHTML = `<div class="vp">
    <div class="vp-main">
      <div class="row" style="gap:14px"><a class="back-link" href="#/videos">← Videos</a><a class="back-link" href="#/youtube">▶ Chinese YouTube</a></div>
      <div class="vp-stage"><div class="vp-frame"><div id="vp-yt"></div></div><div class="vp-subhost"></div></div>
      <div class="vp-bar">
        <button class="vb" data-a="cc" title="YouTube's captions in the video on/off">💬<small>CC</small></button>
        <button class="vb" data-a="back" title="Back 5 seconds">⏪<small>5s</small></button>
        <button class="vb" data-a="loop" title="Loop this line (or the last 6 seconds)">🔁<small>Loop</small></button>
        <button class="vb" data-a="slow" title="Slow down">🐢<small>Speed</small></button>
        <button class="vb" data-a="mic" title="Shadow: say the line you just heard">🎤<small>Shadow</small></button>
        <button class="vb" data-a="mark" title="Save this moment (and line) as a flashcard">🔖<small>Save</small></button>
      </div>
      <div class="vp-info"><div class="grow"><h1 class="jpf">${esc(v.title)}</h1><div class="small muted">${v.channelId ? `<a href="#/youtube/channel/${v.channelId}">${esc(v.channel || 'Channel')}</a>` : esc(v.channel || '')}${v.views ? ` · ${esc(v.views)}` : ''}${v.min ? ` · ${v.min} min` : ''} · ${esc(gName(v.genre))}${v.level ? ` · ${esc(lvName(v.level))}` : ''}</div><p>${esc(v.en || '')}</p></div>
        <div class="row"><button class="icon-btn ${r === 1 ? 'on' : ''}" data-rate="1" title="More like this">👍</button><button class="icon-btn ${r === -1 ? 'on' : ''}" data-rate="-1" title="Less like this">👎</button></div></div>
      <div class="shadow-box card hidden"></div>
    </div>
    <aside class="vp-side">
      <div class="card"><h3>Look up a word</h3><input type="search" class="vp-q" placeholder="Type what you heard (pinyin or characters)…"><div class="vp-res small"></div></div>
      <div class="card"><h3>Save a line</h3><p class="small muted">Type a line (or tap 🔖 while subtitles are on) — it becomes a flashcard linked to this moment.</p>
        <input class="vp-line" placeholder="e.g. 我先走了"><input class="vp-mean" placeholder="Meaning (optional)" style="margin-top:6px"><button class="btn primary sm" data-saveline style="margin-top:8px">Save as flashcard</button></div>
      ${v.channelId ? `<h3>More from ${esc(v.channel || 'this channel')}</h3><div class="v-mini" data-chmore></div>` : ''}
      ${others.length ? `<h3>More ${esc(gName(v.genre))}</h3><div class="v-mini">${others.map(o => card(o, 'mini')).join('')}</div>` : ''}
    </aside></div>`;
  furiganize(view); addHistory(id);
  if (v.channelId) anyChannel(v.channelId).then(d => { const el = view.querySelector('[data-chmore]'); if (el) el.innerHTML = d.list.filter(x => x.id !== id).slice(0, 8).map(o => card(o, 'mini')).join(''); }).catch(() => {});
  if (!await ytApi()) { view.querySelector('.vp-frame').innerHTML = '<div class="empty">Couldn’t load YouTube. Check your internet connection.</div>'; return; }
  let yt = null, cc = true, loop = null, speed = 1, watched = 0, lastT = Date.now(), played = false;
  const now = () => yt?.getCurrentTime?.() || 0;
  const ccBtn = view.querySelector('[data-a="cc"]');
  const bar = subtitleBar(view.querySelector('.vp-subhost'), {
    id, time: now, seek: t => yt?.seekTo?.(t, true), pause: () => yt?.pauseVideo?.(), play: () => yt?.playVideo?.(), playing: () => yt?.getPlayerState?.() === 1,
    onReady: () => { cc = !bar.has(); if (yt?.loadModule) captions(yt, cc); ccBtn.classList.toggle('off', !cc); setTimeout(() => askEnglish(yt, bar), 800); setTimeout(() => autoTranslate(yt, bar), 3500); },
    onEnglish: () => { if (yt?.loadModule) captions(yt, cc); },
    onNoSubs: from => { if (yt?.loadModule) { cc = true; ccBtn.classList.remove('off'); captions(yt, true); translateInPlayer(yt, from); } },
  });
  cc = !bar.has(); ccBtn.classList.toggle('off', !cc);
  yt = new YT.Player('vp-yt', { host: 'https://www.youtube-nocookie.com', videoId: id, playerVars: { cc_load_policy: cc ? 1 : 0, cc_lang_pref: 'zh-Hans', hl: 'zh-CN', rel: 0, playsinline: 1, start: t0, modestbranding: 1, origin: location.origin },
    events: {
      onReady: () => captions(yt, cc),
      onStateChange: e => { if (e.data === 1) { lastT = Date.now(); if (!played) { played = true; setTimeout(() => captions(yt, cc), 300); } if (bar.needsEnglish()) setTimeout(() => askEnglish(yt, bar), 1500); } },
      onError: e => { markGone(id, e.data, v);
        view.querySelector('.vp-frame').innerHTML = `<div class="empty">${e.data === 100 ? 'This video was removed. It has been hidden from the library.' : `YouTube won’t play this video here (error ${e.data}). <a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener">Watch it on YouTube</a>.`}</div>`; },
    } });
  const timer = setInterval(() => {
    if (!yt?.getPlayerState) return;
    bar.tick();
    if (yt.getPlayerState() === 1) { watched += Date.now() - lastT; lastT = Date.now();
      if (watched > 60000 && !seen(id)) { const s = kv('videoSeen', {}); s[id] = Date.now(); setKv('videoSeen', s); award('video1'); count('video'); }
      if (loop && yt.getCurrentTime() >= loop[1]) yt.seekTo(loop[0], true);
    } else lastT = Date.now();
  }, 120);
  view.querySelector('.vp-bar').onclick = async e => {
    const b = e.target.closest('[data-a]'); const a = b?.dataset.a; if (!a || !yt?.seekTo) return;
    if (a === 'back') yt.seekTo(Math.max(0, now() - 5), true);
    if (a === 'cc') { cc = !cc; captions(yt, cc); b.classList.toggle('off', !cc); toast(cc ? 'YouTube captions on' : 'YouTube captions off'); }
    if (a === 'loop') { if (loop) { loop = null; b.classList.remove('on'); toast('Loop off'); } else { const c = bar.line(); loop = c ? [c.start + 0.01, c.end] : [Math.max(0, now() - 6), now()]; yt.seekTo(loop[0], true); yt.playVideo(); b.classList.add('on'); toast(c ? 'Looping this line' : 'Looping the last 6 seconds'); } }
    if (a === 'slow') { speed = speed === 1 ? 0.75 : speed === 0.75 ? 0.5 : 1; yt.setPlaybackRate(speed); b.querySelector('small').textContent = speed === 1 ? 'Speed' : `${speed}×`; b.classList.toggle('on', speed !== 1); }
    if (a === 'mark') { const t = now(); const c = bar.line();
      if (c) { try { saveLine(id, t, c.text.replace(/\n/g, ' '), bar.en()); toast('🔖 Line saved as a flashcard (Videos)'); } catch (err) { toast(err.message); } }
      else { const m = kv('videoMoments', []); m.unshift({ id, t, line: view.querySelector('.vp-line').value.trim(), at: Date.now() }); setKv('videoMoments', m.slice(0, 200)); toast(`🔖 Saved ${fmt(t)} — find it under Videos › Saved moments`); } }
    if (a === 'mic') shadow(view, yt, now, bar.line());
  };
  view.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => { const R = rating(); R[id] = R[id] === +b.dataset.rate ? 0 : +b.dataset.rate; setKv('videoRating', R); view.querySelectorAll('[data-rate]').forEach(x => x.classList.toggle('on', R[id] === +x.dataset.rate)); toast(R[id] === 1 ? 'You’ll see more like this' : R[id] === -1 ? 'You’ll see less like this' : 'Rating removed'); });
  const q = bindIME(view.querySelector('.vp-q')); let qt;
  q.oninput = () => { clearTimeout(qt); qt = setTimeout(async () => { const s = q.value.trim(); const res = view.querySelector('.vp-res'); if (!s) { res.innerHTML = ''; return; } const es = await search(s, 5); res.innerHTML = es.map(e => entryHtml(e, { compact: true, mine: true })).join('') || '<div class="muted">No results</div>'; }, 250); };
  bindIME(view.querySelector('.vp-line'));
  view.querySelector('[data-saveline]').onclick = () => {
    const line = view.querySelector('.vp-line').value.trim(); if (!line) return toast('Type the line first');
    try { saveLine(id, now(), line, view.querySelector('.vp-mean').value.trim()); toast('Saved to flashcards (Videos)'); view.querySelector('.vp-line').value = ''; view.querySelector('.vp-mean').value = ''; } catch (err) { toast(err.message); }
  };
  return () => { clearInterval(timer); bar.destroy(); try { yt?.destroy?.(); } catch { } try { stopRecognize(); } catch { } };
}
// Shadowing: replay the line (or the last few seconds), then the learner says it.
async function shadow(view, yt, now, cue) {
  const box = view.querySelector('.shadow-box'); box.classList.remove('hidden');
  const t = now(); const from = cue ? cue.start : Math.max(0, t - 5); const to = cue ? cue.end : t;
  box.innerHTML = `<div class="spread"><b>🎤 Shadowing</b><button class="link small" data-x>Close</button></div><p class="small muted">Listen again, then say it the same way — same speed, same melody.</p>
    ${cue ? `<div class="jp big">${esc(cue.text)}</div>` : ''}
    <div class="row"><button class="btn" data-replay>▶ Replay</button>${canRecognize() ? '<button class="btn primary" data-say>🎤 Say it</button>' : '<span class="small muted">Speech recognition needs Chrome or Edge — say it out loud anyway!</span>'}</div><div class="heard"></div>`;
  furiganize(box);
  box.querySelector('[data-x]').onclick = () => box.classList.add('hidden');
  const replay = () => { yt.seekTo(from, true); yt.playVideo(); setTimeout(() => yt.pauseVideo(), (to - from) * 1000 / (yt.getPlaybackRate?.() || 1) + 250); };
  box.querySelector('[data-replay]').onclick = replay; replay();
  box.querySelector('[data-say]')?.addEventListener('click', async () => {
    const h = box.querySelector('.heard'); h.textContent = 'Listening…';
    try { await loadTokenizer(); const said = await recognize({ onInterim: s => { h.textContent = s; } }); count('speak');
      let score = '';
      if (said && cue) { const pct = similarity(readingOf(said), readingOf(cue.text)); score = `<div class="verdict ${pct >= 70 ? 'good' : 'bad'}">${pct >= 70 ? '✓' : '△'} ${pct}% match</div>`; }
      h.innerHTML = said ? `You said: <span class="jpf big">${furiganaHtml(said)}</span>${score}` : 'I didn’t catch that — try again.'; furiganize(h);
      if (said && !cue) view.querySelector('.vp-line').value ||= said; } catch (e) { h.textContent = e.message; }
  });
}

// ======================= Shorts =======================
async function shortsFeed(view, params) {
  const g = params.g || ''; const startId = params.start;
  const list = []; const have = new Set(); let i = 0;
  const feed = genreFeed(g, 'shorts');
  const push = arr => { for (const v of arr) if (okLive(v) && !have.has(v.id)) { have.add(v.id); list.push(v); } };
  if (startId) push([cachedVideo(startId) || { id: startId, title: '', channel: '', short: true, genre: g }]);
  view.innerHTML = `<div class="sh">
    <a class="back-link" href="#/videos">← Videos</a>
    <div class="sh-wrap"><div class="sh-stage"><div class="sh-frame"><div id="sh-yt"></div></div><div class="sh-subhost"></div></div>
      <div class="sh-side"><button class="sh-btn" data-n="-1" title="Previous (↑)">▲</button><button class="sh-btn" data-like title="More like this">👍</button><button class="sh-btn" data-dislike title="Not for me — skip">👎</button><a class="sh-btn" data-open title="Open with all tools">🛠</a><button class="sh-btn" data-n="1" title="Next (↓)">▼</button></div></div>
    <div class="sh-meta"><b class="jpf sh-title"></b><small class="sh-ch"></small></div>
    <div class="chips-row sh-genres">${[['', 'All'], ...GENRES.map(([k, n]) => [k, n])].map(([k, n]) => `<a class="fchip ${k === g ? 'on' : ''}" href="#/videos/shorts?g=${k}">${esc(n)}</a>`).join('')}</div></div>`;
  const fill = async () => { while (list.length < i + 4 && !feed.done()) push(await feed.next(2)); };
  await fill();
  if (!list.length) { view.querySelector('.sh-frame').innerHTML = '<div class="empty">Couldn’t load Shorts. Check the internet connection (and start the app with start.bat).</div>'; return; }
  if (!await ytApi()) { view.querySelector('.sh-frame').innerHTML = '<div class="empty">Couldn’t load YouTube.</div>'; return; }
  let yt, bar, hostRef = view.querySelector('.sh-subhost');
  const show = () => {
    const v = list[i];
    view.querySelector('.sh-title').textContent = v.title || ''; view.querySelector('.sh-ch').textContent = v.channel || '';
    view.querySelector('[data-open]').href = `#/videos/${v.id}`;
    view.querySelector('[data-like]').classList.toggle('on', rating()[v.id] === 1);
    bar?.destroy(); const fresh = document.createElement('div'); fresh.className = 'sh-subhost'; hostRef.replaceWith(fresh); hostRef = fresh;
    bar = subtitleBar(fresh, { id: v.id, time: () => yt?.getCurrentTime?.() || 0, seek: t => yt?.seekTo?.(t, true), pause: () => yt?.pauseVideo?.(), play: () => yt?.playVideo?.(), playing: () => yt?.getPlayerState?.() === 1,
      compact: true, onReady: () => { captions(yt, false); setTimeout(() => askEnglish(yt, bar), 800); setTimeout(() => autoTranslate(yt, bar), 3500); }, onEnglish: () => captions(yt, false), onNoSubs: from => { if (yt?.loadModule) { captions(yt, true); translateInPlayer(yt, from); } } });
    if (yt?.loadVideoById) { yt.loadVideoById(v.id); captions(yt, !bar.has()); }
    fill();
  };
  const go = d => { const n = i + d; if (n < 0) return; if (n >= list.length) { fill().then(() => { if (i + 1 < list.length) { i++; show(); } }); return; } i = n; show(); };
  yt = new YT.Player('sh-yt', { host: 'https://www.youtube-nocookie.com', videoId: list[0].id, playerVars: { autoplay: 1, playsinline: 1, rel: 0, cc_load_policy: 1, cc_lang_pref: 'zh-Hans', hl: 'zh-CN', modestbranding: 1, origin: location.origin },
    events: { onReady: () => captions(yt, !bar?.has()),
      onError: e => { markGone(list[i].id, e.data, list[i]); go(1); },
      onStateChange: e => { if (e.data === 0) go(1); if (e.data === 1) setTimeout(() => { if (!bar?.has()) captions(yt, true); }, 300); } } });
  show();
  const timer = setInterval(() => bar?.tick(), 120);
  view.querySelector('.sh-side').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.n) go(+b.dataset.n);
    const v = list[i]; const R = rating();
    if ('like' in b.dataset) { R[v.id] = R[v.id] === 1 ? 0 : 1; setKv('videoRating', R); b.classList.toggle('on', R[v.id] === 1); toast(R[v.id] === 1 ? 'You’ll see more like this' : 'Rating removed'); }
    if ('dislike' in b.dataset) { R[v.id] = -1; setKv('videoRating', R); toast('Skipped'); list.splice(i, 1); if (i >= list.length) i = Math.max(0, list.length - 1); show(); }
  };
  const key = e => { if (e.target.matches('input, textarea')) return; if (e.key === 'ArrowDown') { e.preventDefault(); go(1); } if (e.key === 'ArrowUp') { e.preventDefault(); go(-1); } };
  let ty = null; const ts = e => { ty = e.touches[0].clientY; }; const te = e => { if (ty == null) return; const d = e.changedTouches[0].clientY - ty; ty = null; if (Math.abs(d) > 60) go(d < 0 ? 1 : -1); };
  document.addEventListener('keydown', key);
  const sh = view.querySelector('.sh'); sh.addEventListener('touchstart', ts, { passive: true }); sh.addEventListener('touchend', te);
  return () => { clearInterval(timer); bar?.destroy(); document.removeEventListener("keydown", key); try { yt?.destroy?.(); } catch { } };
}
