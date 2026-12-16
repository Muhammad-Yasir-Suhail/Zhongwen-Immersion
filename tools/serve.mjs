// Tiny dependency-free static server. Usage: node tools/serve.mjs [port]
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = +process.argv[2] || 8652;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.gz': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8' };

// Relays AI requests from the app to the provider the learner chose (cloud API or a local model server),
// so neither needs CORS configured. Only same-origin requests from this app are accepted: the custom
// x-ai-target header forces a CORS preflight for any other website, and this server never approves one.
async function aiProxy(req, res) {
  const fail = (code, msg) => res.writeHead(code, { 'content-type': 'application/json', 'x-ai-proxy': '1' }).end(JSON.stringify({ error: { message: msg } }));
  const target = req.headers['x-ai-target'];
  const origin = req.headers.origin;
  if (req.method === 'OPTIONS') { res.writeHead(403).end(); return; }
  if (origin && origin !== `http://${req.headers.host}`) return fail(403, 'Requests from other websites are not allowed.');
  if (!target || !/^https?:\/\/[^\s]+$/i.test(target)) return fail(400, 'Missing or invalid target URL.');
  const chunks = []; for await (const c of req) chunks.push(c);
  const headers = { 'content-type': req.headers['content-type'] || 'application/json' };
  if (req.headers.authorization) headers.authorization = req.headers.authorization;
  const ac = new AbortController(); res.on('close', () => ac.abort());
  let up;
  try { up = await fetch(target, { method: req.method, headers, body: req.method === 'GET' ? undefined : Buffer.concat(chunks), signal: ac.signal }); }
  catch (e) { if (!ac.signal.aborted) fail(502, `${new URL(target).host}: ${e.cause?.code || e.message}`); return; }
  res.writeHead(up.status, { 'content-type': up.headers.get('content-type') || 'application/json', 'cache-control': 'no-cache', 'x-ai-proxy': '1' });
  try { if (up.body) for await (const c of up.body) res.write(c); } catch { /* client went away */ }
  res.end();
}

// Online Mandarin voice, used when the computer has no Chinese text-to-speech voice installed
// (an English voice would skip the Chinese and read only the numbers). Fetched here because the
// voice service refuses requests that carry a web page's Referer. Same-origin requests only.
const ttsCache = new Map();
async function ttsProxy(req, res) {
  const q = new URL(req.url, 'http://x').searchParams.get('q') || '';
  const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
  if ((origin && origin !== `http://${req.headers.host}`) || (site && site !== 'same-origin' && site !== 'none')) { res.writeHead(403).end(); return; }
  if (!q || q.length > 200) { res.writeHead(400).end(); return; }
  let buf = ttsCache.get(q);
  if (!buf) {
    const up = await fetch('https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=zh-CN&q=' + encodeURIComponent(q), { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!up.ok) { res.writeHead(502).end(); return; }
    buf = Buffer.from(await up.arrayBuffer());
    if (ttsCache.size > 500) ttsCache.delete(ttsCache.keys().next().value);
    ttsCache.set(q, buf);
  }
  res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': buf.length, 'cache-control': 'private, max-age=86400' }).end(buf);
}

// YouTube search for the endless video library: the page asks, this server fetches YouTube's public
// search results and official channels' video / Shorts pages (browsers block them otherwise).
// Only those pages, only same-origin requests.
const ytCache = new Map();
async function ytProxy(req, res) {
  const u = new URL(req.url, 'http://x').searchParams.get('u') || '';
  const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
  if ((origin && origin !== `http://${req.headers.host}`) || (site && site !== 'same-origin' && site !== 'none')) { res.writeHead(403).end(); return; }
  if (!/^https:\/\/www\.youtube\.com\/(results\?|channel\/UC[\w-]{22}\/(videos|shorts)\?)[^\s]*$/.test(u)) { res.writeHead(400).end(); return; }
  let hit = ytCache.get(u);
  if (!hit || Date.now() - hit.at > 3600e3) {
    const up = await fetch(u, { headers: { 'accept-language': CAP.accept, 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36' } });
    if (!up.ok) { res.writeHead(502).end(); return; }
    hit = { at: Date.now(), body: await up.text() };
    if (ytCache.size > 200) ytCache.delete(ytCache.keys().next().value);
    ytCache.set(u, hit);
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(hit.body);
}

// YouTube's own subtitles for a video (Chinese, plus YouTube's English), for the app's subtitle sheet.
// The video page's player is asked for its caption list the way YouTube's Android app asks, whose
// caption links work without the web player's token. Same-origin requests only; cached per video.
const capCache = new Map();
const YT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
// This app's subtitle language. When a video has no subtitles in it, YouTube's automatic translation
// of the video's other subtitles is used (YouTube's own "Auto-translate"), so almost every video gets them.
const CAP = { re: /^zh|^cmn/, hl: 'zh-CN', gl: 'TW', accept: 'zh-CN,zh;q=0.9,en;q=0.8', tl: 'zh-Hans', gt: 'zh-CN' };
// Google Translate for subtitles, one line out per line in, same timing: English for the learner when
// YouTube has none, and the subtitle language itself when YouTube won't translate a video right now.
async function translateCaptions(json3, sl = CAP.gt, tl = 'en') {
  const lines = [];
  for (const e of JSON.parse(json3).events || []) {
    const t = (e.segs || []).map(x => x.utf8 || '').join('').replace(/​/g, '').replace(/\s+/g, ' ').trim();
    if (t) lines.push({ tStartMs: e.tStartMs || 0, dDurationMs: e.dDurationMs || 2000, t });
  }
  const tr = async list => {
    const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t`, { method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8', 'user-agent': 'Mozilla/5.0' }, body: 'q=' + encodeURIComponent(list.join('\n')) });
    if (!r.ok) throw new Error('translate ' + r.status);
    const out = (await r.json())[0].map(x => x[0]).join('').split('\n').map(x => x.trim());
    if (out.length !== list.length) { if (list.length === 1) return [out.join(' ')]; const h = list.length >> 1; return [...await tr(list.slice(0, h)), ...await tr(list.slice(h))]; }
    return out;
  };
  const en = [];
  for (let i = 0; i < lines.length; ) { let j = i, n = 0; while (j < lines.length && n + lines[j].t.length < 3500) n += lines[j++].t.length + 1; if (j === i) j++; en.push(...await tr(lines.slice(i, j).map(l => l.t))); i = j; }
  return JSON.stringify({ events: lines.map((l, k) => ({ tStartMs: l.tStartMs, dDurationMs: l.dDurationMs, segs: [{ utf8: en[k] || '' }] })) });
}
const hasLines = s => { try { return (JSON.parse(s).events || []).some(e => (e.segs || []).some(x => (x.utf8 || '').trim())); } catch { return false; } };
// YouTube's player info for a video (its subtitle tracks), asked the way YouTube's Android app asks.
// The API key and visitor id come from YouTube's home page, read once an hour.
let ytSession = null;
async function ytPlayer(v) {
  for (const fresh of [false, true]) {
    if (fresh || !ytSession || Date.now() - ytSession.at > 3600e3) {
      const page = await (await fetch(`https://www.youtube.com/?hl=${CAP.hl}`, { headers: { 'user-agent': YT_UA, 'accept-language': CAP.accept, cookie: 'CONSENT=YES+1' } })).text();
      ytSession = { at: Date.now(), key: page.match(/"INNERTUBE_API_KEY":\s*"([^"]+)"/)?.[1], visitor: page.match(/"VISITOR_DATA":\s*"([^"]+)"/)?.[1] };
    }
    const { key, visitor } = ytSession; if (!key) continue;
    const pl = await (await fetch(`https://www.youtube.com/youtubei/v1/player?key=${key}&prettyPrint=false`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip', ...(visitor ? { 'x-goog-visitor-id': visitor } : {}) },
      body: JSON.stringify({ context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 34, hl: CAP.hl, gl: CAP.gl, ...(visitor ? { visitorData: visitor } : {}) } }, videoId: v }),
    })).json().catch(() => ({}));
    if (pl?.playabilityStatus) return pl;
  }
  return null;
}
// How many subtitle tracks each video has (0 = none in any language), for the app's video lists.
const ccCache = new Map();
async function ytHasCC(req, res) {
  const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
  const send = (code, obj) => res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(obj));
  if ((origin && origin !== `http://${req.headers.host}`) || (site && site !== 'same-origin' && site !== 'none')) return send(403, { error: 'forbidden' });
  const ids = (new URL(req.url, 'http://x').searchParams.get('ids') || '').split(',').filter(id => /^[\w-]{11}$/.test(id)).slice(0, 20);
  const out = {};
  await Promise.all(ids.map(async id => {
    const c = ccCache.get(id) ?? (capCache.get(id)?.data?.tracks > 0 ? { n: capCache.get(id).data.tracks, at: Date.now() } : null);
    if (c && Date.now() - c.at < 24 * 3600e3) { out[id] = c.n; return; }
    const pl = await ytPlayer(id).catch(() => null);
    if (pl?.playabilityStatus?.status !== 'OK') { out[id] = null; return; }
    const n = (pl.captions?.playerCaptionsTracklistRenderer?.captionTracks || []).length;
    if (ccCache.size > 5000) ccCache.delete(ccCache.keys().next().value);
    ccCache.set(id, { n, at: Date.now() }); out[id] = n;
  }));
  send(200, out);
}
async function ytCaptions(req, res) {
  const v = new URL(req.url, 'http://x').searchParams.get('v') || '';
  const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
  const send = (code, obj) => res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(obj));
  if ((origin && origin !== `http://${req.headers.host}`) || (site && site !== 'same-origin' && site !== 'none')) return send(403, { error: 'forbidden' });
  if (!/^[\w-]{11}$/.test(v)) return send(400, { error: 'bad id' });
  const hit = capCache.get(v);
  if (new URL(req.url, 'http://x').searchParams.get('en') === '1') { // the English translation, asked for after the subtitles are showing
    const d = hit?.data; if (!d?.ja) return send(404, { error: 'no subtitles' });
    if (d.needsEn) { d.en = await translateCaptions(d.ja); d.enSrc = 'translate'; d.needsEn = false; }
    return send(200, { en: d.en, enSrc: d.enSrc || '' });
  }
  if (hit && Date.now() - hit.at < 6 * 3600e3) return send(200, hit.data);
  const pl = await ytPlayer(v);
  if (!pl) return send(502, { error: 'YouTube page not readable' });
  const tracks = pl?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  const j3 = t => t.baseUrl.replace(/&fmt=[^&]*/, '') + '&fmt=json3';
  const get = async u => { const r = await fetch(u, { headers: { 'user-agent': YT_UA } }); const t = r.ok ? await r.text() : ''; return hasLines(t) ? t : ''; };
  const own = tracks.filter(t => CAP.re.test(t.languageCode)).sort((a, b) => (/Hant|TW|HK/.test(a.languageCode) ? 1 : 0) - (/Hant|TW|HK/.test(b.languageCode) ? 1 : 0));
  const data = { ja: '', en: '', kind: '', from: '', tracks: tracks.length, status: pl?.playabilityStatus?.status || '' };
  // 1. the channel's own subtitles in this language, 2. YouTube's automatic ones
  let src = own.find(t => t.kind !== 'asr') || own[0];
  if (src) { data.ja = await get(j3(src)); data.kind = src.kind === 'asr' ? 'asr' : 'manual'; }
  // 3. none in this language: YouTube's automatic translation of the video's other subtitles
  if (!data.ja && tracks.length) {
    src = tracks.find(t => t.kind !== 'asr' && /^en/.test(t.languageCode)) || tracks.find(t => t.kind !== 'asr') || tracks.find(t => /^en/.test(t.languageCode)) || tracks[0];
    data.kind = 'translated'; data.from = src.languageCode;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    data.ja = await get(j3(src) + '&tlang=' + CAP.tl) || await wait(1500).then(() => get(j3(src) + '&tlang=' + CAP.tl));
    if (!data.ja) { const orig = await get(j3(src)); if (orig) data.ja = await translateCaptions(orig, 'auto', CAP.gt).catch(() => wait(2500).then(() => translateCaptions(orig, 'auto', CAP.gt)).catch(() => '')); }
  }
  if (data.ja) {
    const enTrack = tracks.find(t => /^en/.test(t.languageCode) && t.kind !== 'asr') || (/^en/.test(src.languageCode) ? src : null);
    data.en = await get(enTrack ? j3(enTrack) : j3(src) + '&tlang=en');
    data.needsEn = !data.en;
  }
  if (!data.ja && data.kind === 'translated') data.tracks = -2; // YouTube / Google are limiting translation right now
  if (!data.ja && data.status !== 'OK') data.tracks = -1; // YouTube didn't answer properly: not "this video has no subtitles"
  if (data.ja || (data.status === 'OK' && !tracks.length)) { if (capCache.size > 300) capCache.delete(capCache.keys().next().value); capCache.set(v, { at: Date.now(), data }); }
  send(200, data);
}

http.createServer((req, res) => {
  if (new URL(req.url, 'http://x').pathname === '/yt-hascc') { ytHasCC(req, res).catch(() => { try { res.writeHead(502).end('{}'); } catch { /* already closed */ } }); return; }
  if (new URL(req.url, 'http://x').pathname === '/yt-captions') { ytCaptions(req, res).catch(e => { try { res.writeHead(502, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message })); } catch { /* already closed */ } }); return; }
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/ai-proxy') { aiProxy(req, res).catch(() => { try { res.end(); } catch { /* already closed */ } }); return; }
  if (p === '/yt-proxy') { ytProxy(req, res).catch(() => { try { res.writeHead(502).end(); } catch { /* already closed */ } }); return; }
  if (p === '/tts') { ttsProxy(req, res).catch(() => { try { res.writeHead(502).end(); } catch { /* already closed */ } }); return; }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, p);
  if (!file.startsWith(root) || file.includes(`${path.sep}tools${path.sep}`)) { res.writeHead(403).end(); return; }
  let st; try { st = statSync(file); } catch { res.writeHead(404).end('not found'); return; }
  if (st.isDirectory()) { res.writeHead(302, { Location: p + '/' }).end(); return; }
  const lm = st.mtime.toUTCString();
  if (req.headers['if-modified-since'] === lm) { res.writeHead(304).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Last-Modified': lm, 'Cache-Control': 'no-cache' });
  createReadStream(file).pipe(res);
}).on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Port ${port} is already in use: Zhongwen Immersion is probably already running. Open http://localhost:${port} or close the other window first.`);
}).listen(port, '127.0.0.1', () => console.log(`Zhongwen Immersion running at http://localhost:${port}`));
