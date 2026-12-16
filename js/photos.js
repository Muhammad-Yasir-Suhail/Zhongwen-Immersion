// Photos of China from Wikimedia Commons (free licences), found through the English Wikipedia API.
// A photo key is either an article title ("Ramen" → the article's free lead photo) or an exact file ("File:Xyz.jpg").
// Lookups are batched (up to 50 per request), the photos are kept in Cache Storage so they work offline,
// and every photo carries its author and licence for the credit line.
// Usage: <div class="photo" data-photo="Ramen" data-credit></div>, then hydratePhotos(root).
import { kv, setKv } from './store.js';

const API = 'https://en.wikipedia.org/w/api.php';
const HDR = { headers: { 'Api-User-Agent': 'ZhongwenImmersion/1.0 (Chinese learning app; photo credits shown in app)' } };
const CACHE = 'kitsune-photos-v1';
const strip = s => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const q = params => fetch(`${API}?${new URLSearchParams({ action: 'query', format: 'json', origin: '*', ...params })}`, HDR).then(r => r.json());

// ---------- batched metadata lookup ----------
let queue = new Map(), timer = null;
function lookup(key) {
  const metas = kv('photoMeta2', {});
  if (metas[key] !== undefined) return Promise.resolve(metas[key]);
  if (queue.has(key)) return queue.get(key).p;
  let resolve; const p = new Promise(r => { resolve = r; });
  queue.set(key, { p, resolve });
  clearTimeout(timer); timer = setTimeout(flush, 60);
  return p;
}
async function flush() {
  const batch = [...queue.entries()].slice(0, 50); for (const [k] of batch) queue.delete(k);
  if (queue.size) timer = setTimeout(flush, 400);
  const files = new Map(); // key → file name
  try {
    const articles = batch.map(([k]) => k).filter(k => !k.startsWith('File:'));
    for (const k of batch.map(([k]) => k).filter(k => k.startsWith('File:'))) files.set(k, k.slice(5));
    if (articles.length) {
      const j = await q({ titles: articles.join('|'), redirects: '1', prop: 'pageimages', piprop: 'name', pilicense: 'free' });
      const alias = new Map(); for (const r of [...(j.query?.normalized || []), ...(j.query?.redirects || [])]) alias.set(r.to, r.from);
      const back = t => { let x = t; while (alias.has(x)) x = alias.get(x); return x; };
      for (const pg of Object.values(j.query?.pages || {})) if (pg.pageimage) files.set(back(pg.title), pg.pageimage);
    }
    const info = new Map();
    if (files.size) {
      const j = await q({ titles: [...new Set(files.values())].map(f => 'File:' + f).join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: '500' });
      const alias = new Map(); for (const r of j.query?.normalized || []) alias.set(r.to, r.from);
      for (const pg of Object.values(j.query?.pages || {})) { const ii = pg.imageinfo?.[0]; if (ii) info.set((alias.get(pg.title) || pg.title).replace(/^File:/, '').replace(/ /g, '_'), ii); }
    }
    const metas = kv('photoMeta2', {});
    for (const [key, { resolve }] of batch) {
      const f = files.get(key); const ii = f && (info.get(f.replace(/ /g, '_')) || info.get(f));
      const ok = ii && /jpe?g|png|webp/i.test(ii.mime) && ii.width >= 360;
      const meta = ok ? { src: ii.thumburl || ii.url, page: ii.descriptionurl, title: f, credit: strip(ii.extmetadata?.Artist?.value).slice(0, 80) || 'Wikimedia Commons', licence: strip(ii.extmetadata?.LicenseShortName?.value) || 'free licence' } : null;
      metas[key] = meta; resolve(meta);
    }
    setKv('photoMeta2', metas);
  } catch { for (const [, { resolve }] of batch) resolve(undefined); } // offline: try again another time
}

// ---------- images (cached for offline) ----------
const blobUrls = new Map();
async function cached(src) { // object URL from Cache Storage, or null
  if (blobUrls.has(src)) return blobUrls.get(src);
  try { const res = await (await caches.open(CACHE)).match(src); if (!res) return null; const u = URL.createObjectURL(await res.blob()); blobUrls.set(src, u); return u; } catch { return null; }
}
const saving = new Set();
function saveForOffline(src) { // background download into the cache (skipped if the server doesn't allow it)
  if (saving.has(src)) return; saving.add(src);
  caches.open(CACHE).then(c => fetch(src, { mode: 'cors' }).then(r => r.ok && c.put(src, r))).catch(() => { });
}
/** Resolves to {url, src, credit, licence, page} or null. */
export async function photo(key) {
  if (!key) return null;
  const meta = await lookup(key);
  if (!meta) return null;
  const url = await cached(meta.src);
  if (!url) saveForOffline(meta.src);
  return { ...meta, url: url || meta.src };
}

let io = null;
/** Fill every [data-photo] element inside root, lazily as it scrolls into view. */
export function hydratePhotos(root = document) {
  const els = [...root.querySelectorAll('[data-photo]:not([data-ph])')];
  if (!els.length) return;
  io = io || new IntersectionObserver(entries => { for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); load(e.target); } }, { rootMargin: '300px' });
  for (const el of els) { el.dataset.ph = '1'; io.observe(el); }
}
async function load(el) {
  const m = await photo(el.dataset.photo);
  if (!m) { el.classList.add('no-photo'); return; }
  el.style.backgroundImage = `url("${m.url}")`;
  el.classList.add('has-photo');
  el.title = `Photo: ${m.credit} · ${m.licence} · Wikimedia Commons`;
  if (el.hasAttribute('data-credit')) el.insertAdjacentHTML('beforeend', `<a class="photo-credit" href="${m.page}" target="_blank" rel="noopener">📷 ${m.credit.replace(/[<>"&]/g, '')} · ${m.licence}</a>`);
}
/** Warm the cache for a list of keys (e.g. before a lesson). */
export const preload = keys => Promise.all(keys.map(k => photo(k).catch(() => null)));
