// Hides every video card whose video has no subtitles on YouTube in any language, so each video the
// app shows can get tappable subtitles (its own, YouTube's automatic ones, or YouTube's auto-translation).
// Website: asks the app's server (/yt-hascc). Android app: asks YouTube through the phone's own connection.
// Answers are remembered for a week (a month for "yes").
const HL = 'zh-CN', GL = 'TW';
const CARDS = '.v-card, .top-pick, .yt-card, .yt-short';
const KEY = 'ccCheck', WEEK = 7 * 864e5;
let memo; const load = () => memo || (memo = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })());
const save = () => { const e = Object.entries(memo); if (e.length > 4000) memo = Object.fromEntries(e.sort((a, b) => b[1][1] - a[1][1]).slice(0, 3000)); try { localStorage.setItem(KEY, JSON.stringify(memo)); } catch { /* storage full */ } };
const known = id => { const r = load()[id]; return r && Date.now() - r[1] < (r[0] > 0 ? 4 * WEEK : WEEK) ? r[0] : null; };

let session = null;
async function androidTracks(id) {
  const F = window.__nnFetch;
  if (!session || Date.now() - session.at > 3600e3) {
    const page = await (await F(`https://www.youtube.com/?hl=${HL}`, { headers: { 'accept-language': HL } })).text();
    session = { at: Date.now(), key: page.match(/"INNERTUBE_API_KEY":\s*"([^"]+)"/)?.[1], visitor: page.match(/"VISITOR_DATA":\s*"([^"]+)"/)?.[1] };
  }
  if (!session.key) return null;
  const r = await F(`https://www.youtube.com/youtubei/v1/player?key=${session.key}&prettyPrint=false`, { method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip', ...(session.visitor ? { 'x-goog-visitor-id': session.visitor } : {}) },
    body: JSON.stringify({ context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 34, hl: HL, gl: GL, ...(session.visitor ? { visitorData: session.visitor } : {}) } }, videoId: id }) });
  const pl = await r.json().catch(() => ({}));
  if (pl?.playabilityStatus?.status !== 'OK') return null; // unknown: keep the card
  return (pl.captions?.playerCaptionsTracklistRenderer?.captionTracks || []).length;
}
async function ask(ids) {
  if (window.__nnFetch) { const out = {}; for (const id of ids) out[id] = await androidTracks(id).catch(() => null); return out; }
  if (!/^https?:$/.test(location.protocol)) return {};
  const r = await fetch('/yt-hascc?ids=' + ids.join(',')).catch(() => null);
  return r?.ok ? r.json() : {};
}

const idOf = a => (a.getAttribute('href') || a.querySelector('a[href]')?.getAttribute('href') || '').match(/(?:#\/videos\/|start=)([\w-]{11})/)?.[1];
const queue = new Map(); let busy = false;
function hide(card) { card.hidden = true; card.dataset.noSubs = '1'; }
async function pump() {
  if (busy || !queue.size) return; busy = true;
  try {
    while (queue.size) {
      const ids = [...queue.keys()].slice(0, 8);
      const res = await ask(ids);
      for (const id of ids) {
        const n = res[id];
        if (n != null && n >= 0) { load()[id] = [n, Date.now()]; }
        const cards = queue.get(id) || []; queue.delete(id);
        if (n === 0) cards.forEach(hide);
      }
      save();
    }
  } finally { busy = false; }
}
function scan(root = document) {
  for (const card of root.querySelectorAll(`${CARDS}`)) {
    if (card.dataset.cc) continue; card.dataset.cc = '1';
    const id = idOf(card); if (!id) continue;
    const k = known(id);
    if (k === 0) { hide(card); continue; }
    if (k == null) { if (!queue.has(id)) queue.set(id, []); queue.get(id).push(card); }
  }
  pump();
}
new MutationObserver(() => scan()).observe(document.documentElement, { childList: true, subtree: true });
scan();
