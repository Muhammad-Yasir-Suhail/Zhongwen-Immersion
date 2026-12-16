// Anki-style scheduler on top of FSRS: queues, learning steps, limits, bury, suspend, leeches, undo, filtered decks.
import { col, put, get, kv, setKv, del } from './store.js';
import { DEFAULT_W, retrievability, intervalFor, initS, initD, nextD, recallS, forgetS, shortTermS } from './fsrs.js';
import { DAY, uid } from './util.js';

export const NEW = 0, LEARN = 1, REVIEW = 2, RELEARN = 3;
export const Q_SUSPENDED = -1, Q_BURIED = -2;

export const DEFAULT_CONF = {
  id: 1, name: 'Default', newPerDay: 20, revPerDay: 250, learnSteps: [1, 10], relearnSteps: [10],
  retention: 0.9, maxIvl: 36500, leechThreshold: 8, leechAction: 'tag', burySiblings: true,
  newOrder: 'due', newMix: 'mix', autoplay: true, w: null,
};

export function rollover() { return kv('settings', {}).rollover ?? 4; }
export function dayOf(ts = Date.now()) {
  const d = new Date(ts - rollover() * 3600000);
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY);
}
export const today = () => dayOf();

// ---------- decks ----------
export function deckByName(name) { for (const d of col.decks.values()) if (d.name === name) return d; }
export function getOrCreateDeck(name, conf = 1) {
  let d = deckByName(name); if (d) return d;
  const parts = name.split('::');
  for (let i = 1; i < parts.length; i++) getOrCreateDeck(parts.slice(0, i).join('::'), conf);
  return put('decks', { id: uid(), name, conf, desc: '', collapsed: false, dyn: null });
}
export function subtreeIds(did) {
  const d = get('decks', did); if (!d) return new Set();
  const ids = new Set([did]);
  for (const x of col.decks.values()) if (x.name.startsWith(d.name + '::')) ids.add(x.id);
  return ids;
}
export function parentChain(did) {
  const d = get('decks', did); const parts = d.name.split('::'); const out = [];
  for (let i = parts.length; i > 0; i--) { const p = deckByName(parts.slice(0, i).join('::')); if (p) out.push(p.id); }
  return out;
}
export function confFor(did) {
  const d = get('decks', did);
  return { ...DEFAULT_CONF, ...(get('dconf', d?.conf ?? 1) || {}) };
}

// ---------- daily counters ----------
let dayCache = { day: -1, newDone: new Map(), revDone: new Map() };
function ensureDayCache() {
  const t = today();
  if (dayCache.day === t) return;
  dayCache = { day: t, newDone: new Map(), revDone: new Map() };
  const start = dayStart(t);
  for (const r of col.revlog.values()) if (r.id >= start) bumpDone(r);
  unburyOld(t);
}
export function dayStart(day) {
  // inverse of dayOf: local midnight + rollover
  const approx = day * DAY + rollover() * 3600000;
  const off = new Date(approx).getTimezoneOffset() * 60000;
  return approx + off;
}
function bumpDone(r) {
  if (r.type === 4 || r.preview) return;
  const m = r.wasNew ? dayCache.newDone : (r.type === 1 ? dayCache.revDone : null);
  if (!m) return;
  for (const did of r.chain || [r.did]) m.set(did, (m.get(did) || 0) + 1);
}
function unburyOld(t) {
  for (const c of col.cards.values()) if (c.queue === Q_BURIED && (c.buriedDay ?? -1) < t) { c.queue = restoreQueue(c); delete c.buriedDay; put('cards', c); }
}
function restoreQueue(c) { return c.type === NEW ? 0 : c.type === REVIEW ? 2 : 1; }
function extendFor(did) { return kv(`extend:${did}:${today()}`, { new: 0, rev: 0 }); }
export function extendLimits(did, addNew, addRev) {
  const e = extendFor(did); setKv(`extend:${did}:${today()}`, { new: e.new + addNew, rev: e.rev + addRev }); invalidate();
}
function remaining(did, kind) {
  const conf = confFor(did); const e = extendFor(did);
  const lim = kind === 'new' ? conf.newPerDay + e.new : conf.revPerDay + e.rev;
  const done = (kind === 'new' ? dayCache.newDone : dayCache.revDone).get(did) || 0;
  return Math.max(0, lim - done);
}

// ---------- queues ----------
let cache = null; // memo for deck counts
export function invalidate() { cache = null; }

export function buildQueue(did) {
  ensureDayCache();
  const deck = get('decks', did);
  const ids = subtreeIds(did); const now = Date.now(); const t = today();
  const learn = [], rev = [], neu = [];
  const isDyn = !!deck?.dyn;
  for (const c of col.cards.values()) {
    if (!ids.has(c.did)) continue;
    if (c.queue === 1) learn.push(c);
    else if (c.queue === 2 && (isDyn || c.due <= t)) rev.push(c);
    else if (c.queue === 0) neu.push(c);
  }
  learn.sort((a, b) => a.due - b.due);
  rev.sort((a, b) => a.due - b.due || ((a.id * 2654435761) % 1000) - ((b.id * 2654435761) % 1000));
  const conf = confFor(did);
  if (conf.newOrder === 'random') neu.sort(() => Math.random() - .5); else neu.sort((a, b) => a.due - b.due || a.ord - b.ord);
  if (isDyn) return { learn, rev, neu, did };

  // apply per-deck limits along each card's deck chain (up to the selected deck)
  const take = (list, kind) => {
    const left = new Map(); const out = []; const seenNotes = new Set();
    const chainOf = new Map();
    for (const c of list) {
      if (kind === 'new' && seenNotes.has(c.nid) && conf.burySiblings) continue;
      let chain = chainOf.get(c.did);
      if (!chain) { chain = []; for (const p of parentChain(c.did)) { chain.push(p); if (p === did) break; } chainOf.set(c.did, chain); }
      if (chain.some(p => (left.has(p) ? left.get(p) : (left.set(p, remaining(p, kind)), left.get(p))) <= 0)) continue;
      for (const p of chain) left.set(p, left.get(p) - 1);
      out.push(c); seenNotes.add(c.nid);
    }
    return out;
  };
  return { learn, rev: take(rev, 'rev'), neu: take(neu, 'new'), did };
}

export function deckCounts(did) {
  if (!cache) cache = new Map();
  if (cache.has(did)) return cache.get(did);
  const q = buildQueue(did); const now = Date.now();
  const r = { new: q.neu.length, learn: q.learn.filter(c => c.due <= now + 86400000 && c.due < dayStart(today() + 1)).length, review: q.rev.length };
  cache.set(did, r); return r;
}

// Session object driving the reviewer
export class Session {
  constructor(did) { this.did = did; this.undoStack = []; this.counter = 0; this.reload(); }
  reload() { this.q = buildQueue(this.did); this.deck = get('decks', this.did); }
  counts() {
    const now = Date.now();
    return { new: this.q.neu.length, learn: this.q.learn.filter(c => c.due < dayStart(today() + 1)).length, review: this.q.rev.length };
  }
  next() {
    if (this.forced) { const f = this.forced; this.forced = null; return f; }
    const now = Date.now(); const ahead = 20 * 60000;
    const learnDue = this.q.learn.find(c => c.due <= now);
    if (learnDue) return learnDue;
    const conf = confFor(this.did);
    const { rev, neu } = this.q;
    if (rev.length || neu.length) {
      let showNew;
      if (!neu.length) showNew = false; else if (!rev.length) showNew = true;
      else if (conf.newMix === 'before') showNew = true; else if (conf.newMix === 'after') showNew = false;
      else { const every = Math.max(1, Math.floor((rev.length + neu.length) / neu.length)); showNew = (this.counter % every) === every - 1 || this.counter === 0 && neu.length > rev.length; }
      return showNew ? neu[0] : rev[0];
    }
    const soon = this.q.learn.find(c => c.due <= now + ahead && c.due < dayStart(today() + 1));
    return soon || null;
  }
  nextLearnDue() { const l = this.q.learn.filter(c => c.due < dayStart(today() + 1)); return l.length ? l[0].due : null; }
  preview(card) { return [1, 2, 3, 4].map(g => schedule(card, g, Date.now(), effectiveConf(card), false)); }
  answer(card, rating, timeMs = 0) {
    const conf = effectiveConf(card);
    const before = { ...card };
    const preview = this.deck?.dyn && !this.deck.dyn.resched;
    const sibs = [];
    let logId;
    if (preview) {
      // preview mode: no rescheduling; "Again" shows it again soon, otherwise return to home deck
      if (rating === 1) { card.queue = 1; card.due = Date.now() + 60000; card.type = card.type === NEW ? NEW : card.type; card.previewLearn = true; }
      else returnHome(card);
      put('cards', card);
    } else {
      const res = schedule(card, rating, Date.now(), conf, true);
      Object.assign(card, res.card);
      logId = Date.now();
      while (col.revlog.has(logId)) logId++;
      const log = { id: logId, cid: card.id, did: card.odid || card.did, chain: parentChain(card.odid || card.did), ease: rating, ivl: res.ivl, lastIvl: before.ivl, type: res.logType, time: Math.min(timeMs, 60000), s: card.s, d: card.d, wasNew: before.type === NEW };
      put('revlog', log); ensureDayCache(); bumpDone(log);
      // leech handling
      if (before.type === REVIEW && rating === 1 && card.lapses >= conf.leechThreshold && (card.lapses - conf.leechThreshold) % Math.ceil(conf.leechThreshold / 2) === 0) {
        const note = get('notes', card.nid);
        if (note && !note.tags.includes('leech')) { note.tags.push('leech'); put('notes', note); }
        if (conf.leechAction === 'suspend') card.queue = Q_SUSPENDED;
        this.leech = true;
      }
      if (card.odid && card.queue === 2) returnHome(card);
      card.mod = Date.now();
      put('cards', card);
      if (conf.burySiblings) {
        for (const c of col.cards.values()) if (c.nid === card.nid && c.id !== card.id && (c.queue === 0 || c.queue === 2)) { sibs.push({ ...c }); c.queue = Q_BURIED; c.buriedDay = today(); put('cards', c); }
      }
    }
    this.undoStack.push({ before, sibs, logId });
    if (this.undoStack.length > 30) this.undoStack.shift();
    this.counter++;
    invalidate(); this.reload();
  }
  undo() {
    const u = this.undoStack.pop(); if (!u) return null;
    put('cards', { ...u.before }); for (const s of u.sibs) put('cards', s);
    if (u.logId) { del('revlog', u.logId); dayCache.day = -1; }
    invalidate(); this.reload();
    return get('cards', u.before.id);
  }
}
// Items you keep getting wrong ("weak" notes) are scheduled for 95% recall instead of the deck's target,
// so they come back sooner, before they are likely to be forgotten.
export function effectiveConf(card) {
  const conf = confFor(card.odid || card.did);
  const note = get('notes', card.nid);
  return note?.tags?.includes('weak') ? { ...conf, retention: Math.max(conf.retention, 0.95) } : conf;
}
function returnHome(card) { if (card.odid) { card.did = card.odid; delete card.odid; } delete card.previewLearn; if (card.queue === 1 && card.type !== LEARN && card.type !== RELEARN) card.queue = restoreQueue(card); }

// Core scheduling: returns { card, ivl (days, may be fractional for learning), logType }
export function schedule(cardIn, g, now, conf, fuzz) {
  const c = { ...cardIn };
  const w = conf.w || DEFAULT_W; const t = dayOf(now);
  const steps = conf.learnSteps.length ? conf.learnSteps : [];
  const rsteps = conf.relearnSteps;
  const maxIvl = conf.maxIvl; const ret = conf.retention;
  const lastDay = c.last ? dayOf(c.last) : t;
  const elapsed = Math.max(0, t - lastDay);
  let logType = c.type === NEW || c.type === LEARN ? 0 : c.type === REVIEW ? 1 : 2;
  if (c.odid) logType = c.type === REVIEW ? 1 : logType;
  const fz = ivl => {
    if (!fuzz || ivl < 3) return ivl;
    const f = Math.max(1, Math.round(ivl * 0.05));
    return Math.min(maxIvl, ivl + Math.round((Math.random() * 2 - 1) * f));
  };
  const graduate = (extraEasy = false) => {
    let ivl = intervalFor(c.s, ret, maxIvl);
    if (extraEasy) ivl = Math.max(ivl, 2);
    ivl = fz(ivl);
    Object.assign(c, { type: REVIEW, queue: 2, ivl, due: t + ivl, step: 0 });
    return ivl;
  };
  const toStep = (list, idx, delayMin) => {
    Object.assign(c, { queue: 1, step: idx, due: now + delayMin * 60000 });
    return delayMin / 1440;
  };
  let ivl;
  if (c.type === NEW) {
    c.s = initS(w, g); c.d = initD(w, g); c.reps = 0; c.lapses = 0;
    c.type = LEARN;
    if (g === 4 || !steps.length) ivl = graduate(g === 4);
    else if (g === 1) ivl = toStep(steps, 0, steps[0]);
    else if (g === 2) ivl = toStep(steps, 0, steps.length > 1 ? (steps[0] + steps[1]) / 2 : steps[0] * 1.5);
    else if (steps.length > 1) ivl = toStep(steps, 1, steps[1]);
    else ivl = graduate();
  } else if (c.type === LEARN || c.type === RELEARN) {
    const list = c.type === LEARN ? steps : rsteps;
    if (elapsed > 0) { const r = retrievability(elapsed, c.s); c.s = g === 1 ? forgetS(w, c.d, c.s, r) : recallS(w, c.d, c.s, r, g); }
    else c.s = shortTermS(w, c.s, g);
    c.d = nextD(w, c.d, g);
    const step = c.step || 0;
    if (g === 4) ivl = graduate(true);
    else if (g === 1) ivl = toStep(list, 0, list[0] ?? 10);
    else if (g === 2) ivl = toStep(list, step, step === 0 && list.length > 1 ? (list[0] + list[1]) / 2 : (list[step] ?? 10) * 1.5);
    else if (step + 1 < list.length) ivl = toStep(list, step + 1, list[step + 1]);
    else ivl = graduate();
  } else { // REVIEW
    const r = retrievability(elapsed, c.s);
    c.d = nextD(w, c.d, g);
    if (g === 1) {
      c.s = elapsed === 0 ? shortTermS(w, c.s, g) : forgetS(w, cardIn.d, c.s, r);
      c.lapses = (c.lapses || 0) + 1;
      if (rsteps.length) { c.type = RELEARN; ivl = toStep(rsteps, 0, rsteps[0]); }
      else ivl = graduate();
    } else {
      // compute hard/good/easy together to keep them ordered
      const sOf = gg => elapsed === 0 ? shortTermS(w, cardIn.s, gg) : recallS(w, nextD(w, cardIn.d, gg), cardIn.s, r, gg);
      let h = intervalFor(sOf(2), ret, maxIvl), gd = intervalFor(sOf(3), ret, maxIvl), e = intervalFor(sOf(4), ret, maxIvl);
      h = Math.min(h, gd); gd = Math.max(gd, h + 1); e = Math.max(e, gd + 1);
      c.s = sOf(g);
      ivl = fz(Math.min(maxIvl, g === 2 ? h : g === 3 ? gd : e));
      Object.assign(c, { queue: 2, ivl, due: t + ivl });
    }
  }
  c.reps = (c.reps || 0) + 1; c.last = now;
  return { card: c, ivl, logType };
}

// ---------- card operations ----------
export function suspend(cards, on = true) { for (const c of cards) { c.queue = on ? Q_SUSPENDED : restoreQueue(c); put('cards', c); } invalidate(); }
export function bury(cards) { for (const c of cards) { c.queue = Q_BURIED; c.buriedDay = today(); put('cards', c); } invalidate(); }
export function forget(cards) {
  let pos = nextNewPos();
  for (const c of cards) { Object.assign(c, { type: NEW, queue: 0, due: pos++, ivl: 0, s: 0, d: 0, reps: 0, lapses: 0, step: 0, last: 0 }); put('cards', c); }
  invalidate();
}
export function setDue(cards, days) { const t = today(); for (const c of cards) { Object.assign(c, { type: REVIEW, queue: 2, due: t + days, ivl: Math.max(c.ivl || 1, days) }); if (!c.s) { c.s = Math.max(1, days); c.d = 5; } put('cards', c); } invalidate(); }
export function nextNewPos() { let m = 0; for (const c of col.cards.values()) if (c.type === NEW && c.due > m && c.due < 1e12) m = c.due; return Math.floor(m) + 1; }

// ---------- filtered decks ----------
export function buildFiltered(did, cardsFound) {
  emptyFiltered(did);
  const deck = get('decks', did);
  const lim = deck.dyn.limit || 100;
  let cs = cardsFound.filter(c => !c.odid && c.queue >= 0 && !get('decks', c.did)?.dyn);
  const order = deck.dyn.order || 'random';
  if (order === 'random') cs.sort(() => Math.random() - .5);
  else if (order === 'due') cs.sort((a, b) => (a.type === NEW) - (b.type === NEW) || a.due - b.due);
  else if (order === 'lapses') cs.sort((a, b) => (b.lapses || 0) - (a.lapses || 0));
  else if (order === 'retrievability') cs.sort((a, b) => cardR(a) - cardR(b));
  cs = cs.slice(0, lim);
  for (const c of cs) { c.odid = c.did; c.did = did; put('cards', c); }
  invalidate();
  return cs.length;
}
export function emptyFiltered(did) {
  for (const c of col.cards.values()) if (c.did === did && c.odid) { returnHome(c); put('cards', c); }
  invalidate();
}
export function cardR(c) {
  if (c.type === NEW || !c.s) return 0;
  return retrievability(Math.max(0, today() - dayOf(c.last)), c.s);
}
export function deleteDeck(did) {
  const ids = subtreeIds(did);
  const noteIds = new Set();
  for (const c of [...col.cards.values()]) {
    if (c.odid && ids.has(c.did)) { returnHome(c); put('cards', c); continue; }
    if (ids.has(c.did)) { noteIds.add(c.nid); del('cards', c.id); }
  }
  for (const nid of noteIds) { let any = false; for (const c of col.cards.values()) if (c.nid === nid) { any = true; break; } if (!any) del('notes', nid); }
  for (const id of ids) del('decks', id);
  invalidate();
}
