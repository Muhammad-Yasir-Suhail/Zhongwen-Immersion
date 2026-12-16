// Live YouTube library. Reads the public video and Shorts pages of the official channels in
// content/videos.js (and YouTube search), so the library keeps growing without a curated list.
// Browsers can't read youtube.com directly, so pages come through the app's own server
// (/yt-proxy in tools/serve.mjs) or, in the Android app, through the native connection.
import { kv, setKv } from './store.js';
import { CHANNELS, GENRE_QUERIES } from './content/videos.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const mem = new Map();
const TTL = 6 * 3600e3;

async function getPage(url) {
  if (window.__nnFetch) {
    const r = await window.__nnFetch(url, { headers: { 'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8', 'user-agent': UA } });
    if (!r.ok) throw new Error('YouTube ' + r.status);
    return r.text();
  }
  const r = await fetch('/yt-proxy?u=' + encodeURIComponent(url));
  if (!r.ok) throw new Error(r.status === 404 ? location.hostname === 'localhost' ? 'Start the app with start.bat to load more videos' : 'Videos could not be loaded right now' : 'YouTube ' + r.status);
  return r.text();
}

const mins = t => { const p = String(t || '').split(':').map(Number); if (p.some(isNaN) || !p[0] && p.length < 2) return 0; const s = p.reduce((a, b) => a * 60 + b, 0); return Math.max(1, Math.round(s / 60)); };
const txt = r => r?.simpleText ?? r?.runs?.map(x => x.text).join('') ?? r?.content ?? '';

// Pull videos and Shorts out of a YouTube page's ytInitialData.
export function parsePage(html) {
  const m = html.match(/ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s);
  if (!m) return { videos: [], shorts: [], channels: [], channel: '' };
  const j = JSON.parse(m[1]);
  const channel = j.metadata?.channelMetadataRenderer?.title || '';
  const channelId = j.metadata?.channelMetadataRenderer?.externalId || '';
  const avatar = j.metadata?.channelMetadataRenderer?.avatar?.thumbnails?.[0]?.url || '';
  const videos = [], shorts = [], channels = [], seen = new Set();
  const add = (list, v) => { if (v.id && !seen.has(v.id)) { seen.add(v.id); list.push(v); } };
  const walk = o => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    const vr = o.videoRenderer || o.gridVideoRenderer;
    if (vr) {
      const own = vr.ownerText?.runs?.[0] || vr.shortBylineText?.runs?.[0];
      const len = txt(vr.lengthText);
      if (len) add(videos, { id: vr.videoId, title: txt(vr.title), channel: own?.text || channel, channelId: own?.navigationEndpoint?.browseEndpoint?.browseId || channelId, min: mins(len), len,
        views: txt(vr.viewCountText).replace(/^視聴回数 ?/, '').replace(/ 回$/, ' 回視聴') || txt(vr.shortViewCountText), age: txt(vr.publishedTimeText),
        avatar: vr.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url || '',
        cc: (vr.badges || []).some(b => /字幕|CC/.test(b.metadataBadgeRenderer?.label || '')) ? 'yes' : '' });
      return;
    }
    const lv = o.lockupViewModel;
    if (lv && /VIDEO/.test(lv.contentType || '')) {
      let len = ''; const findLen = x => { if (!x || typeof x !== 'object' || len) return; if (x.thumbnailBadgeViewModel?.text) { len = x.thumbnailBadgeViewModel.text; return; } for (const k in x) findLen(x[k]); };
      findLen(lv.contentImage);
      const parts = []; for (const row of lv.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || []) for (const pt of row.metadataParts || []) if (pt.text?.content) parts.push(pt.text.content);
      if (/^\d+(:\d+)+$/.test(len)) add(videos, { id: lv.contentId, title: txt(lv.metadata?.lockupMetadataViewModel?.title), channel, channelId, min: mins(len), len, cc: '',
        views: parts.find(x => /視聴|观看|觀看|view/i.test(x)) || '', age: parts.find(x => /前|ago/.test(x)) || '' });
      return;
    }
    const cr = o.channelRenderer;
    if (cr) { if (!channels.some(c => c.id === cr.channelId)) channels.push({ id: cr.channelId, name: txt(cr.title), avatar: (cr.thumbnail?.thumbnails?.slice(-1)[0]?.url || '').replace(/^\/\//, 'https://'), subs: txt(cr.videoCountText) || txt(cr.subscriberCountText) }); return; }
    const sv = o.shortsLockupViewModel;
    if (sv) {
      const id = sv.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId;
      add(shorts, { id, title: txt(sv.overlayMetadata?.primaryText) || String(sv.accessibilityText || '').split(',')[0], channel, channelId, min: 1, short: true, views: txt(sv.overlayMetadata?.secondaryText) });
      return;
    }
    for (const k in o) walk(o[k]);
  };
  walk(j.contents || j);
  return { videos, shorts, channels, channel, channelId, avatar };
}

async function cachedPage(url) {
  const hit = mem.get(url); if (hit && Date.now() - hit.at < TTL) return hit.data;
  const stored = kv('ytFeed', {})[url]; if (stored && Date.now() - stored.at < TTL) { mem.set(url, stored); return stored.data; }
  const data = parsePage(await getPage(url));
  const rec = { at: Date.now(), data }; mem.set(url, rec);
  const all = kv('ytFeed', {}); all[url] = rec;
  const keys = Object.keys(all); if (keys.length > 80) keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - 80).forEach(k => delete all[k]);
  setKv('ytFeed', all);
  return data;
}

// Remember titles so the player can show them for videos that aren't in the curated list.
export function remember(list) {
  const c = kv('videoCache', {}); let n = 0;
  for (const v of list) if (!c[v.id]) { c[v.id] = v; n++; }
  if (!n) return;
  const keys = Object.keys(c); if (keys.length > 1500) keys.slice(0, keys.length - 1500).forEach(k => delete c[k]);
  setKv('videoCache', c);
}
export const cachedVideo = id => kv('videoCache', {})[id];

const tag = (ch, list) => list.map(v => ({ ...v, genre: ch.genre, level: ch.level, channel: v.channel || ch.name, live: true }));

/** Latest videos (tab 'videos') or Shorts (tab 'shorts') of one official channel. */
export async function channelFeed(ch, tab = 'videos') {
  const d = await cachedPage(`https://www.youtube.com/channel/${ch.id}/${tab}?hl=zh-CN&gl=TW`);
  const list = tag(ch, tab === 'shorts' ? d.shorts : d.videos.filter(v => v.min >= 1));
  remember(list); return list;
}

/** Endless feed for a genre: walks the genre's channels one page at a time, interleaving them. */
export function genreFeed(genre, tab = 'videos') {
  const chans = CHANNELS.filter(c => !genre || c.genre === genre);
  if (!chans.length) return queryFeed(genre, tab);
  // rotate the start so each visit opens on different channels
  const start = Math.floor(Math.random() * chans.length);
  const order = chans.map((_, i) => chans[(start + i) % chans.length]);
  let i = 0; const seen = new Set();
  return {
    done: () => i >= order.length,
    total: order.length,
    async next(n = 3) {
      const batch = order.slice(i, i + n); i += batch.length;
      const lists = await Promise.all(batch.map(c => channelFeed(c, tab).catch(() => [])));
      const out = []; const max = Math.max(0, ...lists.map(l => l.length));
      for (let k = 0; k < max; k++) for (const l of lists) { const v = l[k]; if (v && !seen.has(v.id)) { seen.add(v.id); out.push(v); } }
      return out;
    },
  };
}

/** Genre feed built from live YouTube searches (content/videos.js → GENRE_QUERIES). */
function queryFeed(genre, tab) {
  const levelOf = {}; const qs = [];
  for (const [g, byLv] of Object.entries(GENRE_QUERIES)) if (!genre || g === genre) for (const [lv, list] of Object.entries(byLv)) for (const q of list) { levelOf[q] = [g, lv]; qs.push(q); }
  const order = qs.sort(() => Math.random() - 0.5); let i = 0; const seen = new Set();
  return {
    done: () => i >= order.length,
    total: order.length,
    async next(n = 3) {
      const batch = order.slice(i, i + n); i += batch.length;
      const res = await Promise.all(batch.map(q => ytSearch(q).then(r => ({ q, r })).catch(() => ({ q, r: { videos: [], shorts: [] } }))));
      const out = []; const lists = res.map(({ q, r }) => (tab === 'shorts' ? r.shorts : r.videos.filter(v => v.min >= 1)).filter(isJpTitle).map(v => ({ ...v, genre: levelOf[q][0], level: levelOf[q][1] })));
      const max = Math.max(0, ...lists.map(l => l.length));
      for (let k = 0; k < max; k++) for (const l of lists) { const v = l[k]; if (v && !seen.has(v.id)) { seen.add(v.id); out.push(v); } }
      remember(out); return out;
    },
  };
}

/** Search YouTube. officialOnly keeps results from the channels in content/videos.js (when there are any). */
export async function searchVideos(q, { officialOnly = true, shorts = false } = {}) {
  const d = await cachedPage(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=zh-CN&gl=TW`);
  const byId = new Map(CHANNELS.map(c => [c.id, c]));
  let list = shorts ? d.shorts : d.videos;
  if (officialOnly && !shorts && CHANNELS.length) list = list.filter(v => byId.has(v.channelId));
  list = list.filter(isJpTitle);
  const out = list.map(v => { const ch = byId.get(v.channelId); return { ...v, genre: ch?.genre || 'search', level: ch?.level || 'medium', live: true }; });
  remember(out); return out;
}

// ---------- Chinese YouTube: any channel, any search ----------
// Chinese = has Han characters and no Japanese kana / Korean hangul
const HAN = /[\u4e00-\u9fff]/, NOT_ZH = /[\u3040-\u30ff\uac00-\ud7af]/;
export const isJpTitle = v => { const t = `${v.title || ''} ${v.channel || ''}`; return HAN.test(t) && !NOT_ZH.test(v.title || ''); };

/** One page of YouTube search results (Mandarin Chinese), no channel filter. sp = YouTube's filter code. */
export async function ytSearch(q, sp = '') {
  const d = await cachedPage(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=zh-CN&gl=TW${sp ? '&sp=' + sp : ''}`);
  const tagIt = v => ({ ...v, genre: 'yt', level: 'medium', live: true });
  const videos = d.videos.map(tagIt), shorts = d.shorts.map(v => ({ ...tagIt(v), short: true }));
  remember([...videos, ...shorts]);
  return { videos, shorts, channels: d.channels || [] };
}

/** Any channel's page: its name, picture and latest videos or Shorts. */
export async function anyChannel(id, tab = 'videos') {
  const d = await cachedPage(`https://www.youtube.com/channel/${id}/${tab}?hl=zh-CN&gl=TW`);
  const tagIt = v => ({ ...v, channel: v.channel || d.channel, channelId: id, avatar: v.avatar || d.avatar, genre: 'yt', level: 'medium', live: true });
  const list = (tab === 'shorts' ? d.shorts : d.videos).map(tagIt);
  remember(list);
  return { name: d.channel, avatar: d.avatar, list };
}

// YouTube's search filters: newest first, this week, this month, most viewed
export const SP = ['CAI%3D', 'EgIIAw%3D%3D', 'EgIIBA%3D%3D', 'CAM%3D', ''];

/** Endless feed from a set of searches: walks query × filter pages, interleaves, drops repeats. */
// The same filters plus "Subtitles/CC", so feeds are made of videos that have subtitles
const CC = { '': 'EgIoAQ%3D%3D', 'CAI%3D': 'CAISAigB', 'EgIIAw%3D%3D': 'EgQIAygB', 'EgIIBA%3D%3D': 'EgQIBCgB', 'CAM%3D': 'CAMSAigB' };
export function searchFeed(queries) {
  const pages = []; for (const sp of ['', ...SP]) for (const q of queries) pages.push([q, CC[sp] ?? sp]);
  for (let i = queries.length; i < pages.length; i++) { const j = queries.length + Math.floor(Math.random() * (pages.length - queries.length)); [pages[i], pages[j]] = [pages[j], pages[i]]; }
  let i = 0; const seen = new Set();
  return {
    done: () => i >= pages.length,
    async next(n = 2) {
      const batch = pages.slice(i, i + n); i += batch.length;
      const res = await Promise.all(batch.map(([q, sp]) => ytSearch(q, sp).catch(() => ({ videos: [], shorts: [], channels: [] }))));
      const videos = [], shorts = [];
      const max = Math.max(0, ...res.map(r => r.videos.length));
      for (let k = 0; k < max; k++) for (const r of res) { const v = r.videos[k]; if (v && !seen.has(v.id) && isJpTitle(v)) { seen.add(v.id); videos.push(v); } }
      for (const r of res) for (const v of r.shorts) if (!seen.has(v.id) && isJpTitle(v)) { seen.add(v.id); shorts.push(v); }
      return { videos, shorts };
    },
  };
}
