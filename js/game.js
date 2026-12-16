// "Built to keep you going": XP, levels, streak (with freezes), daily goal, daily quests,
// badges and a personal weekly league. Everything is about the learner's own progress —
// the league compares this week with your own past weeks, not with invented players.
import { kv, setKv, col } from './store.js';
import { today, dayOf } from './sched.js';

const XP = () => kv('xp', { total: 0, days: {} });
const PROFILE_DEFAULT = { goal: 'general', level: 'new', minutes: 10, name: '' };
export const profile = () => ({ ...PROFILE_DEFAULT, ...kv('profile', {}) });
export const hasProfile = () => !!kv('profile', null);
export function saveProfile(p) { setKv('profile', { ...profile(), ...p }); }

// ---------- XP & levels ----------
export const dailyGoalXp = () => ({ 5: 20, 10: 40, 15: 60, 20: 80, 30: 120 }[profile().minutes] || 40);
export const xpToday = () => XP().days[today()] || 0;
export const xpOn = d => XP().days[d] || 0;
export const totalXp = () => XP().total;
export function levelOf(total = totalXp()) {
  // level n needs 60·n^1.6 XP in total
  let n = 1; while (60 * Math.pow(n, 1.6) <= total) n++;
  const lo = n === 1 ? 0 : 60 * Math.pow(n - 1, 1.6), hi = 60 * Math.pow(n, 1.6);
  return { level: n, into: Math.round(total - lo), need: Math.round(hi - lo), pct: Math.round(100 * (total - lo) / (hi - lo)) };
}

let listeners = [];
export const onChange = fn => { listeners.push(fn); return () => { listeners = listeners.filter(f => f !== fn); }; };

/** Award XP for any learning action. source = 'review' | 'lesson' | 'game' | 'exercise' | 'immersion' | … */
export function gain(amount, source = '') {
  amount = Math.round(amount); if (!(amount > 0)) return;
  const x = XP(); const t = today();
  const before = x.days[t] || 0; const lvBefore = levelOf(x.total).level;
  x.total += amount; x.days[t] = before + amount;
  // keep ~1 year of daily history
  const keys = Object.keys(x.days); if (keys.length > 400) for (const k of keys.sort((a, b) => a - b).slice(0, keys.length - 400)) delete x.days[k];
  setKv('xp', x);
  count('xp', amount);
  const goal = dailyGoalXp();
  const events = [];
  if (before < goal && before + amount >= goal) events.push({ type: 'goal' });
  const lv = levelOf(x.total).level; if (lv > lvBefore) events.push({ type: 'level', level: lv });
  checkBadges(events);
  for (const f of listeners) try { f({ amount, source, events }); } catch { }
}

// ---------- daily counters (for quests) ----------
const dayKey = () => `daily:${today()}`;
export function count(what, n = 1) { const d = kv(dayKey(), {}); d[what] = (d[what] || 0) + n; setKv(dayKey(), d); }
export const counter = (what, d = today()) => (kv(`daily:${d}`, {})[what] || 0);

// ---------- streak ----------
function activeDays() {
  const s = new Set(Object.keys(XP().days).filter(d => XP().days[d] > 0).map(Number));
  for (const r of col.revlog.values()) s.add(dayOf(r.id));
  for (const d of kv('frozenDays', [])) s.add(d);
  return s;
}
/** Current streak; a missed day is covered automatically if you have a streak freeze. */
export function streak() {
  const t = today(); const days = activeDays();
  // use a freeze for yesterday if needed
  if (!days.has(t - 1) && days.has(t - 2) && kv('freezes', 0) > 0 && !kv('frozenDays', []).includes(t - 1)) {
    setKv('freezes', kv('freezes', 0) - 1); setKv('frozenDays', [...kv('frozenDays', []), t - 1].slice(-30)); days.add(t - 1);
  }
  let n = 0; for (let d = days.has(t) ? t : t - 1; days.has(d); d--) n++;
  // earn a freeze every 7 days of streak (max 2)
  const earnedAt = kv('freezeEarnedAt', 0);
  if (n >= 7 && n % 7 === 0 && earnedAt !== t && kv('freezes', 0) < 2) { setKv('freezes', kv('freezes', 0) + 1); setKv('freezeEarnedAt', t); }
  return n;
}
export const freezes = () => kv('freezes', 0);
export function bestStreak() {
  const days = [...activeDays()].sort((a, b) => a - b); let best = 0, run = 0, prev = null;
  for (const d of days) { run = prev !== null && d === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}
/** Last 7 days (oldest first): [{day, xp, met}] */
export function week() {
  const t = today(); const goal = dailyGoalXp(); const days = activeDays();
  return Array.from({ length: 7 }, (_, i) => { const d = t - 6 + i; const xp = xpOn(d); return { day: d, xp, active: days.has(d), met: xp >= goal, isToday: d === t }; });
}

// ---------- daily quests ----------
const QUESTS = [
  { id: 'reviews', text: n => `Review ${n} flashcards`, n: 20, metric: 'reviews', href: '#/decks' },
  { id: 'scene', text: () => 'Finish a real-life situation step', n: 1, metric: 'scene', href: '#/situations' },
  { id: 'game', text: () => 'Play a game', n: 1, metric: 'game', href: '#/games' },
  { id: 'speak', text: n => `Say ${n} sentences out loud`, n: 5, metric: 'speak', href: '#/speaking' },
  { id: 'listen', text: n => `Do ${n} listening exercises`, n: 5, metric: 'listening', href: '#/listening' },
  { id: 'immersion', text: n => `Watch Chinese for ${n} minutes`, n: 10, metric: 'immersion_min', href: '#/immersion' },
  { id: 'xp', text: n => `Earn ${n} XP`, n: 0, metric: 'xp', href: '#/' },
  { id: 'read', text: n => `Read for ${n} minutes`, n: 5, metric: 'reading_min', href: '#/reader' },
];
/** Today's three quests (the same all day), with progress. */
export function quests() {
  const t = today(); let seed = t * 9301 + 49297;
  const rnd = () => (seed = (seed * 233280 + 1) % 2147483647) / 2147483647;
  const pool = QUESTS.filter(q => q.id !== 'xp'); const picked = [];
  while (picked.length < 2) { const q = pool[Math.floor(rnd() * pool.length)]; if (!picked.includes(q)) picked.push(q); }
  const xpQ = { ...QUESTS.find(q => q.id === 'xp'), n: dailyGoalXp() };
  return [xpQ, ...picked].map(q => { const have = counter(q.metric); return { ...q, label: q.text(q.n), have: Math.min(have, q.n), done: have >= q.n }; });
}

// ---------- weekly league (you vs. your own past weeks) ----------
export const TIERS = [
  { name: 'Bronze', min: 0, color: '#b8763f' }, { name: 'Silver', min: 150, color: '#8f9bab' }, { name: 'Gold', min: 400, color: '#d9a22b' },
  { name: 'Sapphire', min: 800, color: '#3d6fd1' }, { name: 'Ruby', min: 1400, color: '#d13d5a' }, { name: 'Diamond', min: 2200, color: '#36b5c9' },
];
const weekStart = d => d - ((d + 3) % 7); // weeks start on Monday (day 0 = Thursday 1 Jan 1970)
export function weekXp(offset = 0) { const s = weekStart(today()) - 7 * offset; let n = 0; for (let d = s; d < s + 7; d++) n += xpOn(d); return n; }
export function league() {
  const xp = weekXp(); let tier = TIERS[0]; for (const t of TIERS) if (xp >= t.min) tier = t;
  const next = TIERS[TIERS.indexOf(tier) + 1];
  const past = Array.from({ length: 8 }, (_, i) => weekXp(i + 1));
  return { xp, tier, next, toNext: next ? next.min - xp : 0, best: Math.max(0, ...past), past, daysLeft: 7 - ((today() + 3) % 7) };
}

// ---------- badges ----------
export const BADGES = [
  { id: 'first', icon: '🌱', name: 'First steps', desc: 'Earn your first XP' },
  { id: 'goal', icon: '🎯', name: 'Goal getter', desc: 'Meet your daily goal' },
  { id: 'streak3', icon: '🔥', name: 'On fire', desc: '3-day streak' },
  { id: 'streak7', icon: '📅', name: 'One week', desc: '7-day streak' },
  { id: 'streak30', icon: '🏮', name: 'Habit', desc: '30-day streak' },
  { id: 'streak100', icon: '🏆', name: 'Unstoppable', desc: '100-day streak' },
  { id: 'xp1000', icon: '⭐', name: '1,000 XP', desc: 'Earn 1,000 XP' },
  { id: 'xp10000', icon: '🌟', name: '10,000 XP', desc: 'Earn 10,000 XP' },
  { id: 'lesson1', icon: '📖', name: 'First lesson', desc: 'Finish a course lesson' },
  { id: 'video1', icon: '🎬', name: 'Movie night', desc: 'Watch a Chinese video in the library' },
  { id: 'scene1', icon: '🍵', name: 'Out in the world', desc: 'Complete a real-life situation' },
  { id: 'scene10', icon: '🗺️', name: 'Local', desc: 'Complete 10 situations' },
  { id: 'game1', icon: '🎮', name: 'Player one', desc: 'Play a game' },
  { id: 'perfect', icon: '💯', name: 'Flawless', desc: 'Finish a game with no mistakes' },
  { id: 'gold', icon: '🥇', name: 'Gold league', desc: 'Reach Gold in a week' },
  { id: 'diamond', icon: '💎', name: 'Diamond league', desc: 'Reach Diamond in a week' },
  { id: 'level10', icon: '🦊', name: 'Little fox', desc: 'Reach level 10' },
];
export const earned = () => kv('badges', {});
export function award(id) {
  const b = earned(); if (b[id]) return false;
  b[id] = Date.now(); setKv('badges', b);
  const badge = BADGES.find(x => x.id === id);
  for (const f of listeners) try { f({ amount: 0, events: [{ type: 'badge', badge }] }); } catch { }
  return true;
}
function checkBadges(events) {
  const x = XP(); const s = streak(); const lg = league();
  const done = [];
  if (x.total > 0) done.push('first');
  if (xpToday() >= dailyGoalXp()) done.push('goal');
  if (s >= 3) done.push('streak3'); if (s >= 7) done.push('streak7'); if (s >= 30) done.push('streak30'); if (s >= 100) done.push('streak100');
  if (x.total >= 1000) done.push('xp1000'); if (x.total >= 10000) done.push('xp10000');
  if (lg.xp >= 400) done.push('gold'); if (lg.xp >= 2200) done.push('diamond');
  if (levelOf(x.total).level >= 10) done.push('level10');
  for (const id of done) award(id);
}
