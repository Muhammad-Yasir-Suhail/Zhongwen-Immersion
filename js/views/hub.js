// Section hubs for the phone tab bar: Learn, Practice and Watch. Each lists its features as tiles.
import { fox } from '../mascot.js';
import { deckByName, deckCounts } from '../sched.js';
import { ROOT } from '../install.js';
import { scenesCompleted } from './situations.js';
import { SCENES } from '../content/scenes.js';
import { ALL_LESSONS } from '../content/course.js';
import { lessonDone } from './lesson.js';
import { VIDEOS } from '../content/videos.js';

const HUBS = {
  learn: { title: 'Learn', eyebrow: ['Words', 'Grammar', 'Situations'], lead: 'Everything you need to understand Chinese, from your first tone to HSK 7–9.', fox: 'study',
    featured: () => ({ href: '#/course', icon: '📚', title: 'Your course', text: `${ALL_LESSONS.filter(lessonDone).length}/${ALL_LESSONS.length} lessons · words with photos, speaking, conversation` }),
    tiles: [['#/situations', '🗺️', 'Real-life situations', () => `${scenesCompleted()}/${SCENES.length} done · roleplay`],['#/decks', '▤', 'Flashcards', () => { const r = deckByName(ROOT); if (!r) return 'Spaced repetition'; const c = deckCounts(r.id); return `${c.review + c.learn} due · ${c.new} new`; }],
      ['#/kana', 'ā', 'Pinyin & tones', 'Sounds, tones, tone pairs'], ['#/kanji', '字', 'Hanzi', 'One character at a time'], ['#/vocab', '词', 'Vocabulary', '11,000 HSK words'],
      ['#/grammar', '文', 'Grammar', 'Build sentences that get understood'], ['#/dictionary', '典', 'Dictionary', 'Search anything'], ['#/browse', '☰', 'Browse cards', 'Search & edit']] },
  practice: { title: 'Practice', eyebrow: ['Speak', 'Listen', 'Play'], lead: 'Use what you learn: speak, listen, read, write — and play.', fox: 'cheer',
    featured: () => ({ href: '#/games', icon: '🎮', title: 'Games', text: 'Match pairs · Ear training · Measure-word pop · Hanzi rush' }),
    tiles: [['#/speaking', '说', 'Speaking', 'Shadowing with scores'], ['#/accent', '声', 'Tone coach', 'See your tones as you speak'], ['#/listening', '听', 'Listening', 'Dictation & comprehension'],
      ['#/reader', '読', 'Reading', 'Graded passages & your texts'], ['#/writing', '書', 'Writing', 'Handwriting & translation'], ['#/simulator', '演', 'Simulators', 'Interviews & speaking tests'],
      ['#/jlpt', '考', 'HSK tests', 'Mock exams HSK 1–7–9'], ['#/progress', '◎', 'Weak spots', 'What to review next']] },
  watch: { title: 'Watch & read', eyebrow: ['Dramas', 'YouTube', 'Your own material'], lead: 'Real Chinese with pinyin subtitles and a click-dictionary on every word.', fox: 'happy',
    featured: () => ({ href: '#/videos', icon: '🎬', title: 'Dramas, cartoons & vlogs', text: `${VIDEOS.length} free videos from official channels · captions, dictionary, shadowing` }),
    tiles: [['#/youtube', '▶', 'Chinese YouTube', 'Browse & search all of Chinese YouTube'], ['#/immersion', '⏯', 'Subtitle player', 'Your files or YouTube + .srt · pinyin, mining'],['#/material', '资', 'My Material', 'Emails, PDFs, transcripts'], ['#/reader', '读', 'Reader', 'Paste any text'], ['#/dictionary', '典', 'Dictionary', 'Look up words']] },
};

export async function render(view, params, route) {
  const h = HUBS[route] || HUBS.learn; const f = h.featured();
  const sub = t => typeof t === 'function' ? t() : t;
  view.innerHTML = `
    <div class="page-hero"><div><div class="eyebrow">${h.eyebrow.map(e => `<span>${e}</span>`).join('')}</div><h1>${h.title}</h1><p class="sub">${h.lead}</p></div><div class="page-hero-art">${fox(h.fox, 130)}</div></div>
    <a class="card hero featured" href="${f.href}"><span class="feat-icon">${f.icon}</span><div><b>${f.title}</b><div class="small">${f.text}</div></div><span class="btn white sm">Open</span></a>
    <div class="hub-grid">${h.tiles.map(([href, icon, title, text]) => `<a class="hub-tile" href="${href}"><span class="hub-icon jpf">${icon}</span><b>${title}</b><small>${sub(text)}</small></a>`).join('')}</div>`;
}
