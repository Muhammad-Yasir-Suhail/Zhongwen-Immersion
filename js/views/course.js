// The course path (#/course): sections of short lessons on a timeline, each with a photo from China.
import { kv, setKv } from '../store.js';
import { esc } from '../util.js';
import { SECTIONS } from '../content/course.js';
import { lessonDone, lessonSteps, stepsFor, nextLesson } from './lesson.js';
import { hydratePhotos } from '../photos.js';
import { fox } from '../mascot.js';
import { track } from '../main.js';

export async function render(view, params) {
  track('speaking');
  const nx = nextLesson();
  let sec = params.s || kv('courseSection', null) || SECTIONS.find(s => s.lessons.some(l => l.id === nx?.id))?.id || SECTIONS[0].id;
  const draw = () => {
    const S = SECTIONS.find(s => s.id === sec) || SECTIONS[0];
    const done = S.lessons.filter(lessonDone).length; const cur = S.lessons.find(l => !lessonDone(l));
    view.innerHTML = `
      <div class="page-hero"><div><div class="eyebrow"><span>Course</span><span>Zero → conversation</span></div><h1>Your course</h1>
        <p class="sub">Short lessons built around real moments. Each one: learn the words → say them out loud → use them in a conversation.</p></div>
        <div class="page-hero-art">${fox('study', 130)}</div></div>
      <div class="sec-tabs">${SECTIONS.map((s, i) => `<button class="sec-tab ${s.id === S.id ? 'on' : ''}" data-sec="${s.id}"><small>Section ${i + 1}</small><b>${esc(s.title)}</b><span class="small">${s.lessons.filter(lessonDone).length}/${s.lessons.length}</span></button>`).join('')}</div>
      <div class="path-card">
        <div class="path-head"><div><div class="eyebrow-sm">SECTION ${SECTIONS.indexOf(S) + 1} · ${S.lessons.length} LESSONS</div><h2>${esc(S.title)}</h2><div class="small muted">${esc(S.sub)} · ${done} of ${S.lessons.length} done</div></div>
          <div class="bar slim" style="width:140px"><span style="width:${Math.round(100 * done / S.lessons.length)}%"></span></div></div>
        <ol class="path">${S.lessons.map((l, i) => {
          const st = lessonDone(l) ? 'done' : l === cur ? 'current' : ''; const n = lessonSteps(l), N = stepsFor(l).length;
          return `<li class="path-item ${st}"><span class="path-dot">${st === 'done' ? '✓' : ''}</span>
            <a class="lesson-card" href="#/lesson/${l.id}"><div class="grow"><div class="lc-num">Lesson ${i + 1}${n && n < N ? ` · ${n}/${N}` : ''}</div><b>${esc(l.title)}</b><div class="small muted jpf">${esc(l.jp)}</div></div>
              <span class="lc-photo photo" data-photo="${esc(l.photo)}"></span></a></li>`; }).join('')}</ol>
      </div>
      <p class="small muted center">Photos: Wikimedia Commons contributors (free licences) — hover a photo for its author and licence.</p>`;
    hydratePhotos(view);
    view.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => { sec = b.dataset.sec; setKv('courseSection', sec); draw(); });
    view.querySelector('.path-item.current')?.scrollIntoView?.({ block: 'nearest' });
  };
  draw();
}
