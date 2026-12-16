// Main-thread client for the dictionary worker
let worker, seq = 0; const waiting = new Map();
function call(op, q, limit) {
  if (!worker) { worker = new Worker('js/dict-worker.js', { type: 'module' }); worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data.res); waiting.delete(data.id); }; }
  return new Promise(res => { const id = ++seq; waiting.set(id, res); worker.postMessage({ id, op, q, limit }); });
}
export const warmDict = () => call('tags');
export const lookup = (w, limit) => call('lookup', w, limit);
export const search = (q, limit) => call('search', q, limit);
export const scan = (text, limit) => call('scan', text, limit);
export const byIds = ids => call('byId', ids);
export const dictTags = () => call('tags');
// Look up a word as clicked in text: dictionary form first; a longer compound starting here comes first when one exists
export async function lookupWord(base, surfaceAndAfter = '', surface = '') {
  const seen = new Set(); const out = [];
  const add = list => { for (const e of list || []) if (!seen.has(e.id)) { seen.add(e.id); out.push(e); } };
  const sc = surfaceAndAfter ? await scan(surfaceAndAfter, 6) : { len: 0, entries: [] };
  if (sc.len > Math.max(1, surface.length)) add(sc.entries);
  add(await lookup(base, 8));
  if (surface && surface !== base) add(await lookup(surface, 4));
  if (!out.length) add(sc.entries);
  return out;
}
