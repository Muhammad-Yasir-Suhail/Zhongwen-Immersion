// Chinese YouTube (#/youtube): browse and search Mandarin-language YouTube, like the YouTube app.
// Topic chips (music, dramas, cartoons, games, vlogs, cooking, comedy, news, travel…), endless feeds, search with
// channels, any channel's page with Videos / Shorts and a local Follow, and your watch history.
// Every video opens in the app's player (#/videos/<id>) with the tappable subtitle sheet.
import { kv, setKv } from '../store.js';
import { esc, toast } from '../util.js';
import { thumb } from '../content/videos.js';
import { searchFeed, ytSearch, anyChannel, cachedVideo, isJpTitle } from '../yt.js';
import { track } from '../main.js';

const TOPICS = [
  ['', '推荐', 'For you', null],
  ['music', '音乐', 'Music', ['华语 新歌 MV 官方', '中文歌 现场 live', '翻唱 中文歌', '抖音 热门 歌曲', '周杰伦 MV', '邓紫棋 MV']],
  ['drama', '电视剧', 'Dramas', ['电视剧 第1集 官方', '古装剧 第1集', '偶像剧 第一集', '短剧 全集', '台剧 第1集']],
  ['cartoon', '动画', 'Cartoons', ['动画 第1集 官方', '中文动画 儿童', '国漫 第1集', '小猪佩奇 中文版', '熊出没 官方']],
  ['games', '游戏', 'Gaming', ['游戏 实况 中文', '我的世界 实况', '原神 中文 剧情', '王者荣耀 解说']],
  ['vlog', 'Vlog', 'Vlogs', ['vlog 日常 中文', '上海 vlog', '北京 vlog', '台北 vlog', '一个人生活 vlog']],
  ['food', '美食', 'Food', ['家常菜 做法', '中国 街头美食', '美食 探店', '早餐 做法 简单', '火锅 吃播']],
  ['comedy', '搞笑', 'Comedy', ['相声 郭德纲', '小品 春晚', '脱口秀 中文', '搞笑 短剧']],
  ['news', '新闻', 'News', ['新闻联播', '中文 新闻 今天', 'BBC 中文', 'CCTV 新闻', '公视新闻']],
  ['travel', '旅行', 'Travel', ['中国 旅行 vlog', '云南 旅行', '西安 旅游', '成都 vlog', '台湾 旅行']],
  ['learn', '知识', 'Learning', ['科普 中文', '历史 讲解', '一分钟 知识', '纪录片 中文']],
  ['slow', '慢速中文', 'Learner Chinese', ['slow chinese 慢速中文', 'comprehensible input chinese', '中文 听力 初级', 'Mandarin Corner', 'Chinese with Mike']],
  ['pets', '动物', 'Animals', ['熊猫 日常', '猫咪 可爱', '狗狗 日常']],
  ['sports', '体育', 'Sports', ['CBA 集锦', '乒乓球 比赛 集锦', '中国女排', '羽毛球 集锦']],
  ['beauty', '美妆', 'Beauty', ['化妆 教程 中文', '护肤 分享', '穿搭 分享']],
];
const follows = () => kv('ytFollow', []);
const history = () => kv('ytHistory', []);
const isFollowing = id => follows().some(c => c.id === id);
function toggleFollow(ch) {
  const f = follows(); const i = f.findIndex(c => c.id === ch.id);
  if (i >= 0) f.splice(i, 1); else f.unshift({ id: ch.id, name: ch.name, avatar: ch.avatar || '' });
  setKv('ytFollow', f); return i < 0;
}
const okV = v => kv('videoRating', {})[v.id] !== -1 && !kv('videoGone', {})[v.id];
const idOf = url => String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1] || null;
const chanOf = url => String(url).match(/channel\/(UC[\w-]{22})/)?.[1] || (/^UC[\w-]{22}$/.test(url) ? url : null);

const avatarHtml = (v, cls = '') => v.avatar ? `<img class="yt-av ${cls}" src="${esc(v.avatar.replace(/^\/\//, 'https://'))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:this.className+' ph',textContent:this.dataset.l}))" data-l="${esc((v.channel || v.name || '?').slice(0, 1))}">` : `<span class="yt-av ${cls} ph">${esc((v.channel || v.name || '?').slice(0, 1))}</span>`;
const meta = v => [v.views, v.age].filter(Boolean).map(esc).join(' · ');
export const ytCard = v => `<div class="yt-card">
  <a class="yt-thumb" href="#/videos/${v.id}" style="background-image:url('${thumb(v.id)}')">${v.len ? `<span class="v-dur">${esc(v.len)}</span>` : ''}${kv(`subs:${v.id}`, null) ? '<span class="v-subs" title="Has tappable subtitles">字</span>' : ''}</a>
  <div class="yt-meta">${v.channelId ? `<a href="#/youtube/channel/${v.channelId}" tabindex="-1">${avatarHtml(v)}</a>` : avatarHtml(v)}
    <div><a class="yt-title jpf" href="#/videos/${v.id}">${esc(v.title)}</a>
    ${v.channelId ? `<a class="yt-ch" href="#/youtube/channel/${v.channelId}">${esc(v.channel || '')}</a>` : `<span class="yt-ch">${esc(v.channel || '')}</span>`}
    <span class="yt-sub">${meta(v)}</span></div></div></div>`;
const shortCard = v => `<a class="yt-short" href="#/videos/shorts?start=${v.id}"><span class="yt-sthumb" style="background-image:url('https://i.ytimg.com/vi/${v.id}/frame0.jpg'),url('${thumb(v.id)}')"></span><b class="jpf">${esc(v.title)}</b><small>${esc(v.views || '')}</small></a>`;
const shelf = list => list.length ? `<section class="yt-shelf"><h3><span class="yt-sicon">▶</span> Shorts</h3><div class="yt-srow">${list.map(shortCard).join('')}</div></section>` : '';

export async function render(view, params) {
  track('immersion');
  if (params.path[0] === 'channel' && params.path[1]) return channelPage(view, params.path[1], params);
  if (params.path[0] === 'history') return historyPage(view);
  return home(view, params);
}

function topBar(q = '', topic = '') {
  return `<div class="yt-top">
    <a class="yt-logo" href="#/youtube"><span class="yt-play">▶</span><b>YouTube</b><small>中文</small></a>
    <form class="yt-search" data-yts><input type="search" name="q" value="${esc(q)}" placeholder="検索 · Search anything, or paste a YouTube link" aria-label="Search YouTube"><button aria-label="Search">🔍</button></form>
    <a class="yt-hist" href="#/youtube/history" title="History">🕘<small>History</small></a></div>
    <div class="yt-chips">${TOPICS.map(([k, ja, en]) => `<a class="yt-chip ${k === topic && !q ? 'on' : ''}" href="#/youtube${k ? '?t=' + k : ''}" title="${en}">${ja}</a>`).join('')}</div>`;
}
function bindSearch(view) {
  view.querySelector('[data-yts]').addEventListener('submit', e => {
    e.preventDefault(); const q = String(new FormData(e.target).get('q') || '').trim(); if (!q) return;
    const id = idOf(q), ch = chanOf(q);
    location.hash = id ? `#/videos/${id}` : ch ? `#/youtube/channel/${ch}` : `#/youtube?q=${encodeURIComponent(q)}`;
  });
}

// ---------- home / topic / search: an endless grid ----------
function home(view, params) {
  const q = params.q || ''; const topic = TOPICS.find(t => t[0] === params.t) ? params.t : '';
  const queries = q ? [q, q + ' 公式'] : topic ? TOPICS.find(t => t[0] === topic)[3]
    : TOPICS.slice(1).flatMap(t => t[3].slice(0, 2)).sort(() => Math.random() - 0.5);
  const recent = history().slice(0, 12).map(h => cachedVideo(h.id) || { id: h.id, title: '' }).filter(v => v.title);
  const fl = follows();
  view.innerHTML = `<div class="yt">${topBar(q, topic)}
    ${!q && !topic && recent.length ? `<section class="yt-row-sec"><div class="spread"><h3>Continue watching</h3><a class="small" href="#/youtube/history">History ›</a></div><div class="yt-hrow">${recent.map(ytCard).join('')}</div></section>` : ''}
    ${!q && !topic && fl.length ? `<section class="yt-row-sec"><h3>From channels you follow</h3><div class="yt-follows">${fl.map(c => `<a class="yt-fch" href="#/youtube/channel/${c.id}">${avatarHtml(c, 'lg')}<small>${esc(c.name)}</small></a>`).join('')}</div><div class="yt-hrow" data-fol><span class="muted small">Loading…</span></div></section>` : ''}
    ${q ? '<div class="yt-chres" data-chres></div>' : ''}
    <div class="yt-grid" data-grid></div>
    <div class="feed-more" data-more>Loading…</div></div>`;
  bindSearch(view);
  if (!q && !topic && fl.length) {
    Promise.all(fl.slice(0, 8).map(c => anyChannel(c.id).then(d => d.list.slice(0, 4)).catch(() => []))).then(ls => {
      const out = []; for (let k = 0; k < 4; k++) for (const l of ls) if (l[k]) out.push(l[k]);
      const el = view.querySelector('[data-fol]'); if (el) el.innerHTML = out.filter(okV).map(ytCard).join('') || '<span class="muted small">No new videos.</span>';
    });
  }
  if (q) ytSearch(q).then(r => { const el = view.querySelector('[data-chres]'); if (el) el.innerHTML = r.channels.slice(0, 3).map(c => `<a class="yt-chcard" href="#/youtube/channel/${c.id}">${avatarHtml(c, 'xl')}<div><b>${esc(c.name)}</b><small>${esc(c.subs || '')}</small></div><span class="btn sm">View channel</span></a>`).join(''); }).catch(() => {});
  const feed = searchFeed(queries); const grid = view.querySelector('[data-grid]'), more = view.querySelector('[data-more]');
  let alive = true, busy = false, shown = 0, shelves = 0, pendingShorts = [];
  const load = async () => {
    if (busy || !alive) return; busy = true;
    try {
      let added = 0;
      while (alive && !feed.done() && added < 12) {
        const { videos, shorts } = await feed.next(2);
        if (!alive) return;
        pendingShorts.push(...shorts.filter(okV));
        const list = videos.filter(okV); added += list.length;
        let html = '';
        for (const v of list) { html += ytCard(v); shown++; if (shown % 12 === 8 && pendingShorts.length >= 4 && shelves < 6) { html += shelf(pendingShorts.splice(0, 12)); shelves++; } }
        grid.insertAdjacentHTML('beforeend', html);
      }
      if (feed.done()) more.innerHTML = shown ? `That’s everything for now. <a href="#/youtube${topic ? '?t=' + topic : ''}" data-again>Load a fresh mix</a>` : (q ? `No Chinese videos found for “${esc(q)}”.` : 'Couldn’t reach YouTube. Check the internet connection (and start the app with start.bat).');
      else more.textContent = 'Loading more…';
    } finally { busy = false; }
    if (alive && !feed.done() && more.getBoundingClientRect().top < innerHeight + 800) load();
  };
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) load(); }, { rootMargin: '800px' });
  io.observe(more); load();
  return () => { alive = false; io.disconnect(); };
}

// ---------- a channel ----------
function channelPage(view, id, params) {
  const tab = params.tab === 'shorts' ? 'shorts' : 'videos';
  view.innerHTML = `<div class="yt">${topBar()}<div class="yt-chhead" data-head><span class="muted">Loading channel…</span></div>
    <div class="sec-tabs yt-tabs"><a class="sec-tab ${tab === 'videos' ? 'on' : ''}" href="#/youtube/channel/${id}">Videos</a><a class="sec-tab ${tab === 'shorts' ? 'on' : ''}" href="#/youtube/channel/${id}?tab=shorts">Shorts</a></div>
    <div class="${tab === 'shorts' ? 'yt-sgrid' : 'yt-grid'}" data-grid></div><div class="feed-more" data-more></div></div>`;
  bindSearch(view);
  let alive = true;
  (async () => {
    try {
      const d = await anyChannel(id, tab); if (!alive) return;
      const ch = { id, name: d.name || d.list[0]?.channel || 'Channel', avatar: d.avatar };
      const head = view.querySelector('[data-head]');
      const paint = () => { const on = isFollowing(id); head.innerHTML = `${avatarHtml(ch, 'xxl')}<div class="grow"><h1 class="jpf">${esc(ch.name)}</h1><small class="muted">${d.list.length} latest ${tab}</small></div><button class="btn ${on ? '' : 'primary'}" data-follow>${on ? '✓ Following' : '＋ Follow'}</button>`;
        head.querySelector('[data-follow]').onclick = () => { toast(toggleFollow(ch) ? `Following ${ch.name} — new videos show on YouTube home` : 'Unfollowed'); paint(); }; };
      paint();
      const list = d.list.filter(okV);
      view.querySelector('[data-grid]').innerHTML = tab === 'shorts' ? list.map(shortCard).join('') : list.map(ytCard).join('');
      view.querySelector('[data-more]').innerHTML = list.length ? `<a href="https://www.youtube.com/channel/${id}/${tab}" target="_blank" rel="noopener">Older ${tab} on YouTube ↗</a> · or search: <a href="#/youtube?q=${encodeURIComponent(ch.name)}">${esc(ch.name)}</a>` : `No ${tab} on this channel.`;
    } catch (e) { view.querySelector('[data-head]').innerHTML = `<span class="muted">${esc(e.message)}</span>`; }
  })();
  return () => { alive = false; };
}

// ---------- history ----------
function historyPage(view) {
  const h = history();
  view.innerHTML = `<div class="yt">${topBar()}<div class="spread"><h1>History</h1>${h.length ? '<button class="btn sm" data-clear>Clear history</button>' : ''}</div>
    <div class="yt-grid">${h.map(x => cachedVideo(x.id) || { id: x.id, title: 'YouTube video' }).map(ytCard).join('') || '<p class="muted">Videos you open appear here.</p>'}</div></div>`;
  bindSearch(view);
  view.querySelector('[data-clear]')?.addEventListener('click', () => { setKv('ytHistory', []); historyPage(view); });
}

/** Called by the player: remember that a video was opened. */
export function addHistory(id) {
  const h = history().filter(x => x.id !== id); h.unshift({ id, at: Date.now() }); setKv('ytHistory', h.slice(0, 300));
}
export { isJpTitle };
