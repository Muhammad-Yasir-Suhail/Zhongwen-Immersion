// IndexedDB-backed collection, held fully in memory for speed, with write-through persistence.
const DB_NAME = 'zhongwen-immersion';
const STORES = ['notetypes', 'decks', 'dconf', 'notes', 'cards', 'revlog', 'kv', 'activity', 'journal', 'tests'];
let db;

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}

export const col = Object.fromEntries(STORES.map(s => [s, new Map()]));
const pending = new Map(STORES.map(s => [s, new Map()])); // id -> obj | null (delete)
let flushTimer = null;

export async function loadCollection() {
  db = await openDB();
  const tx = db.transaction(STORES, 'readonly');
  await Promise.all(STORES.map(async s => { for (const o of await req(tx.objectStore(s).getAll())) col[s].set(o.id, o); }));
}

function schedule() { if (!flushTimer) flushTimer = setTimeout(flush, 30); }
export async function flush() {
  flushTimer = null;
  const work = [...pending].filter(([, m]) => m.size);
  if (!work.length) return;
  const tx = db.transaction(work.map(([s]) => s), 'readwrite');
  for (const [s, m] of work) { const os = tx.objectStore(s); for (const [id, o] of m) o ? os.put(o) : os.delete(id); m.clear(); }
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
window.addEventListener('beforeunload', () => { if (flushTimer) flush(); });

export function put(store, obj) { col[store].set(obj.id, obj); pending.get(store).set(obj.id, obj); schedule(); return obj; }
export function putMany(store, arr) { for (const o of arr) { col[store].set(o.id, o); pending.get(store).set(o.id, o); } schedule(); }
export function del(store, id) { col[store].delete(id); pending.get(store).set(id, null); schedule(); }
export function get(store, id) { return col[store].get(id); }
export function all(store) { return [...col[store].values()]; }

// Key/value settings
export function kv(key, fallback) { return col.kv.get(key)?.v ?? fallback; }
export function setKv(key, v) { put('kv', { id: key, v }); }

export async function clearAll() {
  await flush();
  const tx = db.transaction(STORES, 'readwrite');
  for (const s of STORES) { tx.objectStore(s).clear(); col[s].clear(); }
  await new Promise(r => { tx.oncomplete = r; });
}
export function exportAll() { return JSON.stringify({ app: 'zhongwen-immersion', version: 1, exported: Date.now(), data: Object.fromEntries(STORES.map(s => [s, all(s)])) }); }
export async function importAll(json) {
  const o = JSON.parse(json);
  if (o.app !== 'zhongwen-immersion') throw new Error('Not a Zhongwen Immersion backup file');
  await clearAll();
  for (const s of STORES) if (o.data[s]) putMany(s, o.data[s]);
  await flush();
}
