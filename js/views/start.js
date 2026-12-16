// First-run onboarding: why you're learning, your level, a daily goal, your name.
import { esc } from '../util.js';
import { fox } from '../mascot.js';
import { profile, saveProfile } from '../game.js';

const STEPS = [
  { key: 'goal', fox: 'wave', say: '你好！ I\'m Xiao Hu (小狐), your fox guide. Why are you learning Chinese?', options: [
    ['travel', '✈️', 'Travel to China'], ['anime', '🎬', 'Dramas, music & games'], ['work', '💼', 'Work or study in China'],
    ['jlpt', '📝', 'Pass the HSK'], ['people', '💬', 'Talk with friends & family'], ['fun', '🏮', 'Just for fun']] },
  { key: 'level', fox: 'think', say: 'How much Chinese do you know already?', options: [
    ['new', '🌱', 'I\'m brand new'], ['kana', 'ā', 'I know some pinyin'], ['n5', '1', 'Beginner (HSK 1–2)'],
    ['n4', '3', 'Basic conversations (HSK 3)'], ['n3', '4', 'Intermediate (HSK 4)'], ['n2', '5', 'Advanced (HSK 5+)']] },
  { key: 'minutes', fox: 'study', say: 'Pick a daily goal. You can change it any time.', options: [
    [5, '☕', '5 min a day · Casual'], [10, '🍱', '10 min a day · Regular'], [15, '🔥', '15 min a day · Serious'], [20, '🐉', '20 min a day · Intense']] },
  { key: 'name', fox: 'happy', say: 'Last one: what should I call you?' },
];

export async function render(view) {
  document.body.classList.add('landing');
  const p = { ...profile() }; let i = 0;
  const draw = () => {
    const s = STEPS[i];
    view.innerHTML = `<div class="onb">
      <div class="onb-top"><button class="icon-btn" data-back ${i ? '' : 'style="visibility:hidden"'} aria-label="Back">←</button><div class="bar"><span style="width:${100 * (i + 1) / STEPS.length}%"></span></div></div>
      <div class="onb-fox">${fox(s.fox, 150)}<div class="speech">${esc(s.say)}</div></div>
      ${s.options ? `<div class="onb-options">${s.options.map(([v, icon, label]) => `<button class="onb-opt ${String(p[s.key]) === String(v) ? 'on' : ''}" data-v="${v}"><span class="onb-icon">${icon}</span>${esc(label)}</button>`).join('')}</div>`
        : `<input class="onb-name" type="text" maxlength="30" placeholder="Your name (optional)" value="${esc(p.name || '')}"><button class="btn primary lg block" data-done>Start learning →</button>`}
    </div>`;
    view.querySelector('[data-back]').onclick = () => { i--; draw(); };
    view.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { p[s.key] = s.key === 'minutes' ? +b.dataset.v : b.dataset.v; i++; draw(); });
    const done = view.querySelector('[data-done]');
    if (done) {
      const inp = view.querySelector('.onb-name'); inp.focus();
      const finish = async () => {
        p.name = inp.value.trim(); saveProfile(p);
        const m = await import('../main.js'); await m.ensureInstalled();
        location.hash = p.level === 'new' || p.level === 'kana' ? '#/kana' : '#/';
      };
      done.onclick = finish; inp.onkeydown = e => { if (e.key === 'Enter') finish(); };
    }
  };
  draw();
  return () => document.body.classList.remove('landing');
}
