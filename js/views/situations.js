// Real-life situations / roleplay topics. The list is a photo grid with topic chips and a
// "Create your own" tile (AI roleplay on any topic). Each scene opens in the lesson player:
// learn the phrases → say them → hold the conversation.
import { LEVELS, lvName } from '../levels.js';
import { kv, setKv } from '../store.js';
import { esc } from '../util.js';
import { SCENES } from '../content/scenes.js';
import { SCENE_PHOTO, SCENE_TAGS, lessonById } from '../content/course.js';
import { lessonDone, lessonSteps, stepsFor } from './lesson.js';
import { hydratePhotos } from '../photos.js';
import { aiAvailable } from '../ai.js';
import { fox } from '../mascot.js';
import { track } from '../main.js';

export const sceneDone = id => { const l = lessonById(id); return !!l && lessonDone(l); };
export const scenesCompleted = () => SCENES.filter(s => sceneDone(s.id)).length;
/** The first scene not yet finished. */
export function nextScene() {
  const lv = { new: 1, kana: 1, n5: 1, n4: 2, n3: 3, n2: 3, n1: 3 }[kv('profile', {}).level] || 1;
  return SCENES.find(s => !sceneDone(s.id) && s.level >= Math.min(lv, 5)) || SCENES.find(s => !sceneDone(s.id)) || null;
}
const TAGS = [['all', 'All'], ['mine', 'My topics'], ['food', 'Food'], ['shopping', 'Shopping'], ['travel', 'Travel'], ['daily', 'Daily life'], ['work', 'Work']];

export async function render(view, params) {
  track('speaking');
  if (params.path[0]) { const m = await import('./lesson.js'); return m.render(view, { ...params, path: [params.path[0]] }); }
  let tag = kv('sceneTag', 'all');
  const draw = () => {
    const mine = kv('myTopics', []);
    const list = tag === 'mine' ? [] : SCENES.filter(s => tag === 'all' || SCENE_TAGS[s.id] === tag);
    view.innerHTML = `
      <div class="page-hero">
        <div><div class="eyebrow"><span>#Speaking practice</span><span>#Roleplay</span></div>
          <h1>Speak from day one</h1>
          <p class="sub">Pick a situation. Learn the phrases, say each one out loud, then hold the conversation yourself — with hints, and a “say it like this” correction when you’re off.${aiAvailable() ? ' With AI on, you can also roleplay any topic freely, as many times as you like.' : ''}</p>
          <div class="row"><span class="chip">🗺️ ${scenesCompleted()} / ${SCENES.length} completed</span><a class="chip" href="#/course">📚 Full course</a></div></div>
        <div class="page-hero-art">${fox('wave', 150)}</div>
      </div>
      <div class="chips-row">${TAGS.map(([id, n]) => `<button class="fchip ${tag === id ? 'on' : ''}" data-tag="${id}">${n}</button>`).join('')}</div>
      <div class="rp-grid">
        <button class="rp-tile create" data-create><span class="rp-art">✏️</span><b>Create your own</b><small>${aiAvailable() ? 'Any place, any role' : 'Needs AI (Settings → AI)'}</small></button>
        ${tag === 'mine' || tag === 'all' ? mine.map((t, i) => `<a class="rp-tile" href="#/simulator?topic=${encodeURIComponent(t.topic)}&role=${encodeURIComponent(t.role || '')}"><span class="rp-art">💬</span><b>${esc(t.topic)}</b><small>${esc(t.role || 'Your topic')}</small><span class="rp-del" data-del="${i}" title="Remove">✕</span></a>`).join('') : ''}
        ${list.map(s => { const l = lessonById(s.id); const n = lessonSteps(l), N = stepsFor(l).length;
          return `<a class="rp-tile photo-tile" href="#/situations/${s.id}"><span class="rp-photo photo" data-photo="${esc(SCENE_PHOTO[s.id])}"></span>
            <span class="rp-meta"><span class="pill n${s.level}">${lvName(s.level)}</span>${n === N ? '<span class="rp-done">✓</span>' : n ? `<span class="rp-prog">${n}/${N}</span>` : ''}</span>
            <b>${esc(s.title)}</b><small class="jpf">${esc(s.jp)}</small></a>`; }).join('')}
      </div>
      ${tag === 'mine' && !mine.length ? '<p class="muted center">Your own topics appear here. Tap “Create your own”.</p>' : ''}`;
    hydratePhotos(view);
    view.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => { tag = b.dataset.tag; setKv('sceneTag', tag); draw(); });
    view.querySelectorAll('[data-del]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); const m = kv('myTopics', []); m.splice(+b.dataset.del, 1); setKv('myTopics', m); draw(); });
    view.querySelector('[data-create]').onclick = () => createOwn(draw);
  };
  draw();
}

async function createOwn(redraw) {
  const { modal } = await import('../util.js');
  if (!aiAvailable()) { location.hash = '#/settings'; return; }
  const m = modal(`<h2>Create your own roleplay</h2><p class="small muted">Describe the place and who you’ll talk to. The AI plays the other person, in Chinese at your level.</p>
    <label class="small">Situation<input class="t-topic" placeholder="e.g. Buying a SIM card at an electronics store" style="width:100%"></label>
    <label class="small">The other person (optional)<input class="t-role" placeholder="e.g. a busy shop assistant" style="width:100%"></label>
    <div class="row" style="margin-top:12px"><button class="btn primary" data-go>Start roleplay</button><button class="btn" data-x>Cancel</button></div>`);
  const root = m.el || document.querySelector('.modal:last-of-type') || document;
  root.querySelector('[data-x]').onclick = () => m.close?.();
  root.querySelector('[data-go]').onclick = () => {
    const topic = root.querySelector('.t-topic').value.trim(); const role = root.querySelector('.t-role').value.trim(); if (!topic) return;
    const mine = kv('myTopics', []); if (!mine.some(t => t.topic === topic)) { mine.unshift({ topic, role }); setKv('myTopics', mine.slice(0, 30)); }
    m.close?.(); location.hash = `#/simulator?topic=${encodeURIComponent(topic)}&role=${encodeURIComponent(role)}`;
  };
}
