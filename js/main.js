import './subcheck.js';
import { loadCollection, kv, setKv, col, get, put, flush } from './store.js';
import { $, $$, esc, modal, toast, on } from './util.js';
import { isInstalled, installPremade, upgradeContent, DATA_VERSION, ROOT } from './install.js';
import { ensureNotetypes } from './notes.js';
import { deckByName, deckCounts, today, dayOf } from './sched.js';
import { loadTokenizer, setKnownKanji, furiganize, speak, toHira } from './lang.js';
import { lookupWord, warmDict } from './dict.js';
import { entryHtml, mineDialog } from './views/common.js';
import * as game from './game.js';
import { fox, foxMark } from './mascot.js';

const routes = {
  home: () => import('./views/home.js'), decks: () => import('./views/decks.js'), review: () => import('./views/review.js'),
  browse: () => import('./views/browse.js'), stats: () => import('./views/stats.js'), kana: () => import('./views/kana.js'),
  kanji: () => import('./views/kanji.js'), vocab: () => import('./views/vocab.js'), grammar: () => import('./views/grammar.js'),
  reader: () => import('./views/reader.js'), listening: () => import('./views/listening.js'), speaking: () => import('./views/speaking.js'),
  writing: () => import('./views/writing.js'), immersion: () => import('./views/immersion.js'), dictionary: () => import('./views/dictionary.js'),
  jlpt: () => import('./views/jlpt.js'), progress: () => import('./views/progress.js'), accent: () => import('./views/accent.js'), material: () => import('./views/material.js'), simulator: () => import('./views/simulator.js'), settings: () => import('./views/settings.js'), add: () => import('./views/browse.js'),
  situations: () => import('./views/situations.js'), course: () => import('./views/course.js'), lesson: () => import('./views/lesson.js'), videos: () => import('./views/videos.js'), youtube: () => import('./views/youtube.js'), games: () => import('./views/games.js'), me: () => import('./views/me.js'),
  welcome: () => import('./views/welcome.js'), start: () => import('./views/start.js'),
  learn: () => import('./views/hub.js'), practice: () => import('./views/hub.js'), watch: () => import('./views/hub.js'),
};
const TITLES = { home: 'Home', decks: 'Flashcards', review: 'Review', browse: 'Browse', stats: 'Statistics', kana: 'Pinyin & Tones', kanji: 'Hanzi', vocab: 'Vocabulary', grammar: 'Grammar', reader: 'Reading', listening: 'Listening', speaking: 'Speaking', writing: 'Writing', immersion: 'Watch', dictionary: 'Dictionary', jlpt: 'HSK Tests', progress: 'Progress', accent: 'Tone Coach', material: 'My Material', simulator: 'Simulators', settings: 'Settings', add: 'Add', situations: 'Situations', course: 'Course', lesson: 'Lesson', videos: 'Videos', youtube: 'Chinese YouTube', games: 'Games', me: 'Me', welcome: 'Zhongwen Immersion', start: 'Welcome', learn: 'Learn', practice: 'Practice', watch: 'Watch' };
// which bottom tab (phone) each page belongs to
const TAB = { home: 'home', learn: 'learn', situations: 'learn', course: 'learn', lesson: 'learn', videos: 'watch', youtube: 'watch', decks: 'learn', review: 'learn', kana: 'learn', kanji: 'learn', vocab: 'learn', grammar: 'learn', dictionary: 'learn', browse: 'learn', add: 'learn',
  practice: 'practice', games: 'practice', speaking: 'practice', accent: 'practice', listening: 'practice', reader: 'practice', writing: 'practice', simulator: 'practice', jlpt: 'practice', progress: 'practice',
  watch: 'watch', immersion: 'watch', material: 'watch', me: 'me', stats: 'me', settings: 'me' };
const NO_INSTALL = new Set(['welcome', 'start']);

/** Builds the premade decks the first time they are needed (shows progress). */
let installing = null;
export function ensureInstalled() {
  if (isInstalled()) return Promise.resolve();
  if (installing) return installing;
  installing = (async () => {
    const m = modal(`<div class="install-box">${fox('study', 120)}<h2>Setting up your Chinese course</h2><p class="muted">Building the premade decks: pinyin &amp; tones, ~3,000 hanzi, ~11,000 HSK words, grammar HSK 1–6, listening and speaking sentences. This happens once.</p><div class="bar"><span style="width:0%"></span></div><p class="small muted" id="inst-msg">Starting…</p></div>`);
    const n = await installPremade((msg, pct) => { m.el.querySelector('#inst-msg').textContent = msg; m.el.querySelector('.bar span').style.width = pct + '%'; });
    m.close(); toast(`Installed ${n.toLocaleString()} cards`); refreshKnown();
  })();
  return installing;
}

// Streak / XP chips and celebrations
function updateChips() {
  const s = game.streak(), x = game.xpToday(), lv = game.levelOf(), p = game.profile();
  const cs = $('#chip-streak'); cs.textContent = `🔥 ${s}`; cs.classList.toggle('off', !s);
  $('#chip-xp').textContent = `⚡ ${x}`;
  $('#me-lv').textContent = lv.level; $('#me-name').textContent = p.name || 'Your profile';
  $('#me-sub').textContent = `${game.totalXp().toLocaleString()} XP · 🔥 ${s}`;
}
function celebrate(ev) {
  updateChips();
  if (ev.amount) { const c = $('#chip-xp'); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
  for (const e of ev.events || []) {
    const msg = e.type === 'goal' ? ['cheer', 'Daily goal reached!', `You earned ${game.dailyGoalXp()} XP today. 🔥 ${game.streak()}-day streak.`]
      : e.type === 'level' ? ['cheer', `Level ${e.level}!`, 'Keep it up — every review, lesson and game counts.']
        : e.type === 'badge' ? ['cheer', `${e.badge.icon} Badge: ${e.badge.name}`, e.badge.desc] : null;
    if (msg) celebration(...msg);
  }
}
function celebration(pose, title, text) {
  const el = document.createElement('div'); el.className = 'celebration';
  el.innerHTML = `${fox(pose, 70)}<div><b>${esc(title)}</b><small>${esc(text)}</small></div>`;
  $('#toasts').append(el); setTimeout(() => el.classList.add('out'), 3800); setTimeout(() => el.remove(), 4300);
}

let cleanup = null, activity = null;
export function applySettings() {
  const s = kv('settings', {});
  document.documentElement.dataset.theme = s.theme && s.theme !== 'auto' ? s.theme : '';
  if (!s.theme || s.theme === 'auto') delete document.documentElement.dataset.theme;
  document.body.classList.toggle('furi-hover', s.furigana === 'hover');
  document.body.classList.toggle('furi-off', s.furigana === 'never');
  document.body.classList.toggle('no-tone-colors', s.toneColors === 'off');
  document.body.classList.toggle('tone-hanzi', s.toneColors === 'both');
}
// Known hanzi: hanzi cards (recognition) with interval ≥ 21 days
export function refreshKnown() {
  const kanjiNotes = new Map(); const words = new Set();
  for (const c of col.cards.values()) {
    if (c.ord !== 0 || c.ivl < 21) continue;
    const n = get('notes', c.nid); if (!n) continue;
    if (n.mid === 'nt-kanji') kanjiNotes.set(n.fields.Hanzi, 1);
    else if (n.mid === 'nt-vocab') { words.add(n.fields.Word); words.add(n.fields.Reading); }
    else if (n.mid === 'nt-mining' && n.fields.Word) words.add(n.fields.Word);
  }
  for (const w of kv('knownWords', [])) words.add(w);
  setKnownKanji(new Set(kanjiNotes.keys()));
  knownWords = words;
}
export let knownWords = new Set();
export function updateBadge() {
  const root = deckByName(ROOT); if (!root) return;
  const c = deckCounts(root.id); const n = c.review + c.learn;
  $('#due-badge').textContent = n ? n : '';
}

// Activity time tracking per skill (feeds the daily plan + stats)
export function track(module) {
  stopTrack();
  let last = Date.now();
  const tick = () => {
    if (document.hidden) { last = Date.now(); return; }
    const now = Date.now(); const ms = Math.min(now - last, 120000); last = now;
    const id = `${today()}:${module}`; const a = get('activity', id) || { id, day: today(), module, ms: 0 };
    const before = Math.floor(a.ms / 60000);
    a.ms += ms; put('activity', a);
    // 1 XP per minute of active study, and minute counters for quests (e.g. immersion_min)
    const mins = Math.floor(a.ms / 60000) - before;
    if (mins > 0) import('./game.js').then(g => { g.count(`${module}_min`, mins); g.gain(mins, 'time'); });
  };
  const iv = setInterval(tick, 15000);
  activity = () => { tick(); clearInterval(iv); };
}
export function stopTrack() { activity?.(); activity = null; }
export function logActivity(module, ms) { const id = `${today()}:${module}`; const a = get('activity', id) || { id, day: today(), module, ms: 0 }; a.ms += ms; put('activity', a); }

async function route() {
  const hash = location.hash.slice(2) || '';
  const [pathPart, query = ''] = hash.split('?');
  const [name = 'home', ...rest] = pathPart.split('/');
  const params = Object.fromEntries(new URLSearchParams(query)); params.path = rest.map(decodeURIComponent);
  const r = routes[name] ? name : 'home';
  if (cleanup) { try { cleanup(); } catch { } cleanup = null; }
  stopTrack(); hidePopup();
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.r === r || (r === 'review' && a.dataset.r === 'decks') || (r === 'add' && a.dataset.r === 'browse')));
  $$('#tabbar a').forEach(a => a.classList.toggle('active', a.dataset.t === (TAB[r] || 'home')));
  $('#top-title').textContent = TITLES[r];
  document.body.classList.remove('nav-open');
  document.body.dataset.route = r;
  const view = $('#view');
  view.innerHTML = '<div class="boot">Loading…</div>';
  try {
    if (!NO_INSTALL.has(r)) await ensureInstalled();
    const mod = await routes[r]();
    view.innerHTML = '';
    cleanup = await mod.render(view, params, r) || null;
    furiganize(view);
    updateChips();
  } catch (e) { console.error(e); view.innerHTML = `<div class="card"><h2>Something went wrong</h2><pre class="small">${esc(e.stack || e)}</pre></div>`; }
  window.scrollTo(0, 0);
  updateBadge();
}

// ---------- word popup (click any Chinese word) ----------
const popup = $('#popup');
export function hidePopup() { popup.classList.add('hidden'); }
export async function showWordPopup(x, y, base, after = '', context = '', surface = '') {
  popup.innerHTML = '<div class="muted">Looking up…</div>';
  popup.classList.remove('hidden'); placePopup(x, y);
  const entries = await lookupWord(base, after, surface);
  if (!entries.length) { popup.innerHTML = `<div class="muted">No dictionary entry for <span class="jpf">${esc(base)}</span></div>`; return; }
  popup.innerHTML = entries.slice(0, 4).map(e => entryHtml(e, { compact: true, mine: true })).join('') + `<div class="small muted" style="margin-top:6px"><a href="#/dictionary?q=${encodeURIComponent(base)}">Open in dictionary →</a></div>`;
  popup.dataset.context = context;
  placePopup(x, y);
}
function placePopup(x, y) {
  const r = popup.getBoundingClientRect();
  let left = Math.min(x, innerWidth - r.width - 12), top = y + 18;
  if (top + r.height > innerHeight - 10) top = Math.max(10, y - r.height - 12);
  popup.style.left = Math.max(10, left) + 'px'; popup.style.top = top + 'px';
}
document.addEventListener('click', e => {
  const tok = e.target.closest('.tok');
  if (tok && !e.target.closest('.no-popup')) {
    e.preventDefault();
    // text after this token (for compound lookups)
    let after = ''; let n = tok;
    while (n && after.length < 16) { after += n.dataset?.s || ''; n = n.nextElementSibling; if (n && !n.classList?.contains('tok')) break; }
    const ctxEl = tok.closest('[data-sentence]') || tok.closest('.sent') || tok.parentElement;
    const context = ctxEl?.dataset?.sentence || ctxEl?.textContent?.replace(/\s+/g, '') || '';
    showWordPopup(e.clientX, e.clientY, tok.dataset.w, after, context.length < 200 ? stripRt(ctxEl) : '', tok.dataset.s);
    // Looking a word up is a (weak) sign it isn't known yet
    if (!knownWords.has(tok.dataset.w)) import('./mastery.js').then(m => m.recordMiss('word', tok.dataset.w, { source: 'lookup', weight: 0.4, context: context.slice(0, 120) }));
    return;
  }
  if (!e.target.closest('#popup')) hidePopup();
});
function stripRt(el) { if (!el) return ''; const c = el.cloneNode(true); c.querySelectorAll('rt').forEach(r => r.remove()); return c.textContent.trim(); }
on(document, 'click', '[data-tts]', (e, b) => { e.preventDefault(); speak(b.dataset.tts); });
on(popup, 'click', '[data-mine]', (e, b) => { const ent = JSON.parse(b.dataset.mine); mineDialog({ word: ent.w, reading: ent.r, meaning: ent.m, sentence: popup.dataset.context || '' }); });

// Global keys
document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select, [contenteditable]')) return;
  if (e.key === '/' && !location.hash.startsWith('#/review')) { e.preventDefault(); location.hash = '#/dictionary'; }
  if (e.key === 'Escape') hidePopup();
});
$('#menu-btn').onclick = () => document.body.classList.toggle('nav-open');
// close the phone menu: ✕ button, tapping outside it, or Escape
$('#side-close').onclick = () => document.body.classList.remove('nav-open');
document.addEventListener('click', e => { if (document.body.classList.contains('nav-open') && !e.target.closest('#sidebar, #menu-btn')) document.body.classList.remove('nav-open'); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('nav-open'); });
// light / dark / auto switch
function paintThemeToggle() { const t = kv('settings', {}).theme || 'auto'; $$('[data-theme-set]').forEach(b => b.classList.toggle('on', b.dataset.themeSet === t)); }
$$('[data-theme-set]').forEach(b => b.onclick = () => { const s = kv('settings', {}); s.theme = b.dataset.themeSet; setKv('settings', s); applySettings(); paintThemeToggle(); });
$('#quick-dict').onclick = () => { location.hash = '#/dictionary'; };

async function boot() {
  await loadCollection();
  ensureNotetypes();
  applySettings(); paintThemeToggle();
  $('.brand-slot').innerHTML = foxMark(42);
  game.onChange(celebrate);
  // First visit: the website shows the landing page, the Android app goes straight to onboarding.
  // People who already use the app (decks installed) just get a default profile.
  if (!game.hasProfile()) {
    if (isInstalled()) game.saveProfile({});
    else if (!location.hash || location.hash === '#/' || location.hash === '#') location.hash = window.ZhongwenApp?.android ? '#/start' : '#/welcome';
  }
  if (isInstalled() && kv('dataVersion', 1) < DATA_VERSION) {
    const m = modal(`<h2>Updating your course</h2><p class="muted">Adding example sentences with English and Urdu translations to your vocabulary and grammar cards. Your progress is kept.</p>`);
    const n = await upgradeContent();
    m.close(); toast(`Updated ${n.toLocaleString()} notes`);
  }
  refreshKnown();
  window.addEventListener('hashchange', route);
  route();
  // warm up heavy resources in background
  setTimeout(() => { loadTokenizer().then(() => furiganize($('#view'))); warmDict(); }, 300);
  setInterval(updateBadge, 60000);
}
boot().catch(e => { console.error(e); $('#view').innerHTML = `<div class="card"><h2>Startup failed</h2><p>Make sure you opened the app through the local server (start.bat), not as a file.</p><pre class="small">${esc(e.stack || e)}</pre></div>`; });

// installable web app (not inside the Android app, which has its own files)
if ('serviceWorker' in navigator && location.hostname !== 'appassets.androidplatform.net' && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  let installEvt = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; document.body.classList.add('can-install'); });
  addEventListener('appinstalled', () => { installEvt = null; document.body.classList.remove('can-install'); });
  document.addEventListener('click', e => {
    if (!e.target.closest('.pwa-install') || !installEvt) return;
    e.preventDefault(); installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; document.body.classList.remove('can-install'); });
  });
}
