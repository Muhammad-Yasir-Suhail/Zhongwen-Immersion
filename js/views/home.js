// Home: daily plan + the zero-to-HSK 7–9 path
import { LEVELS, lvName } from '../levels.js';
import { col, get, kv, all } from '../store.js';
import { esc, fmtDuration } from '../util.js';
import { deckByName, deckCounts, today, dayOf, subtreeIds } from '../sched.js';
import { ROOT } from '../install.js';
import { readiness, weakItems } from '../mastery.js';

const STAGES = [
  { key: 'kana', L: 1, name: 'Pinyin', deck: `${ROOT}::0 Pinyin & Tones`, goal: 'Hear and say all four tones; read any pinyin syllable.',
    todo: ['Go through the syllable chart in <a href="#/kana">Pinyin &amp; Tones</a> with sound.', 'Do the pinyin flashcards daily (listening + saying).', 'Drill the tone quiz and tone pairs until you score 80%+.', 'Start listening to Chinese daily, even if you understand nothing yet: your ear needs hours.'],
    immerse: 'Passive listening: children\'s songs, cartoon openings, Chinese ambient vlogs. Focus on the tones, not meaning.' },
  { key: 'h1', L: 1, name: 'HSK 1', deck: `${ROOT}::HSK 1`, goal: '300 hanzi, 500 words, basic sentences: introduce yourself, numbers, daily routines.',
    todo: ['Study the 中文 deck daily — it mixes hanzi, vocab, grammar, listening and speaking.', 'Read the HSK 1 graded passages in <a href="#/reader">Reading</a>.', 'Do 5–10 minutes of <a href="#/listening">dictation</a> per day.', 'Shadow sentences in <a href="#/speaking">Speaking</a>.', 'Take the HSK 1 mock test in <a href="#/jlpt">HSK Tests</a> when the level bar is ~90%.'],
    immerse: 'Very simple content with Chinese subtitles: kids\' cartoons, picture books, learner podcasts. Pause and click words — mine 1–3 sentences per episode.' },
  { key: 'h2', L: 2, name: 'HSK 2', deck: `${ROOT}::HSK 2`, goal: '600 hanzi total, ~1,270 words: shopping, directions, past experiences, comparisons.',
    todo: ['Keep the daily deck going (≈25 new cards/day).', 'Read HSK 2 passages and paste simple texts into the Reader.', 'Write a short daily journal in <a href="#/writing">Writing</a>.', 'Answer the conversation prompts out loud in Speaking.'],
    immerse: 'Slow vlogs and short dramas with Chinese subtitles. Rewatch episodes — the second time is where learning happens.' },
  { key: 'h3', L: 3, name: 'HSK 3', deck: `${ROOT}::HSK 3`, goal: '900 hanzi, ~2,250 words. 把/被, complements; hold everyday conversations.',
    todo: ['Switch more time from flashcards to immersion (aim for 1h+/day).', 'Mine sentences from what you watch instead of only premade cards.', 'Read web novels and comics with the click dictionary.', 'Take HSK 3 mock tests; drill weak sections.'],
    immerse: 'Youth and family dramas with subtitles, YouTubers talking about hobbies, easy web novels. Try hiding subtitles, revealing only when lost.' },
  { key: 'h4', L: 4, name: 'HSK 4', deck: `${ROOT}::HSK 4`, goal: '1,200 hanzi, ~3,250 words. Understand most everyday TV and articles.',
    todo: ['Read news articles in the Reader daily.', 'Listen without subtitles; use subtitles only on rewatch.', 'Write opinion paragraphs using HSK 4 grammar.', 'Mine unknown words from native material.'],
    immerse: 'Dramas, variety shows, podcasts for natives. Turn subtitles off for content you know well.' },
  { key: 'h5', L: 5, name: 'HSK 5', deck: `${ROOT}::HSK 5`, goal: '1,500 hanzi, ~4,300 words. News, reports, longer discussions.',
    todo: ['Read longer articles and short stories.', 'Listen to news and podcasts at normal speed.', 'Write 300–500 character essays.', 'Full HSK 5 mock tests under time pressure.'],
    immerse: 'News broadcasts, documentaries, talk shows, novels.' },
  { key: 'h6', L: 6, name: 'HSK 6', deck: `${ROOT}::HSK 6`, goal: '1,800 hanzi, ~5,450 words. Abstract topics, formal writing, idioms.',
    todo: ['Read essays, editorials and literature.', 'Learn chengyu from what you read.', 'Practise formal written Chinese.', 'Full HSK 6 mock tests.'],
    immerse: 'Anything native: literature, lectures, debate shows.' },
  { key: 'h7', L: 7, name: 'HSK 7–9', deck: `${ROOT}::HSK 7–9`, goal: '3,000 hanzi, ~11,000 words. Near-native reading, academic and professional Chinese.',
    todo: ['Read classical-flavoured texts and academic writing.', 'Listen to lectures, debates and documentaries.', 'Write and speak on specialised topics.', 'HSK 7–9 mock tests.'],
    immerse: 'At this stage immersion is the main teacher — the deck only catches what you mine.' },
];

export function stageProgress() {
  const out = {};
  for (const s of STAGES) {
    const d = deckByName(s.deck); if (!d) { out[s.key] = { seen: 0, mature: 0, total: 0 }; continue; }
    const ids = subtreeIds(d.id); let total = 0, seen = 0, mature = 0;
    for (const c of col.cards.values()) if (ids.has(c.odid || c.did)) { total++; if (c.type !== 0) seen++; if (c.ivl >= 21) mature++; }
    out[s.key] = { total, seen, mature };
  }
  return out;
}

export async function render(view) {
  const root = deckByName(ROOT);
  const c = root ? deckCounts(root.id) : { new: 0, learn: 0, review: 0 };
  const t = today();
  const goals = { reading: 10, listening: 10, speaking: 5, writing: 5, immersion: 30, ...kv('settings', {}).goals };
  const actToday = {}; for (const a of all('activity')) if (a.day === t) actToday[a.module] = a.ms;
  const revToday = [...col.revlog.values()].filter(r => dayOf(r.id) === t);
  const newToday = revToday.filter(r => r.wasNew).length;
  const prog = stageProgress();
  let curIdx = STAGES.findIndex(s => { const p = prog[s.key]; return p.total && p.seen / p.total < 0.85; }); if (curIdx < 0) curIdx = STAGES.length - 1;
  // streak
  const days = new Set([...col.revlog.values()].map(r => dayOf(r.id))); let streak = 0; for (let d = days.has(t) ? t : t - 1; days.has(d); d--) streak++;
  // known counts
  let kKnown = 0, vKnown = 0; for (const card of col.cards.values()) if (card.ord === 0 && card.ivl >= 21) { const n = get('notes', card.nid); if (n?.mid === 'nt-kanji') kKnown++; else if (n?.mid === 'nt-vocab' || n?.mid === 'nt-mining') vKnown++; }
  const due = c.review + c.learn;
  const min = ms => Math.round((ms || 0) / 60000);
  const item = (done, label, detail, href) => `<label><input type="checkbox" disabled ${done ? 'checked' : ''}><span class="grow">${href ? `<a href="${href}">${label}</a>` : label}</span><span class="small muted">${detail}</span></label>`;
  const st = STAGES[curIdx];

  const g = await import('../game.js'); const { fox } = await import('../mascot.js');
  const me = await import('./me.js'); const { nextLesson, lessonSteps, stepsFor } = await import('./lesson.js');
  const p = g.profile(); const xpT = g.xpToday(), goal = g.dailyGoalXp(); const gs = g.streak();
  const hr = new Date().getHours(); const hello = hr < 11 ? '早上好' : hr < 18 ? '你好' : '晚上好';
  const les = nextLesson();
  // the single most useful next step
  const cont = due ? { eyebrow: 'Flashcards', title: `Review ${due} card${due === 1 ? '' : 's'}`, text: 'Your reviews are due — they take a few minutes and keep everything fresh.', href: `#/review?deck=${root.id}`, cta: 'Start review' }
    : ['new', 'kana'].includes(p.level) && (prog.kana?.seen || 0) < 20 ? { eyebrow: 'Pinyin', title: 'Learn the four tones', text: 'Start with the tones and the syllable chart, with sound for every syllable.', href: '#/kana?t=tones', cta: 'Start' }
      : les ? { eyebrow: les.kind === 'scene' ? 'Real-life situation' : 'Course', title: les.title, text: `${les.intro || ''} ${lessonSteps(les) ? `(${lessonSteps(les)}/${stepsFor(les).length} steps done)` : ''}`, href: `#/lesson/${les.id}`, cta: lessonSteps(les) ? 'Continue' : 'Start lesson', photo: les.photo }
        : c.new ? { eyebrow: 'Flashcards', title: `Learn ${c.new} new cards`, text: 'New words, hanzi and grammar for your level.', href: `#/review?deck=${root.id}`, cta: 'Learn' }
          : { eyebrow: 'Immersion', title: 'Watch something in Chinese', text: 'All caught up! Put on a drama or vlog with Chinese captions.', href: '#/videos', cta: 'Open videos' };
  view.innerHTML = `
    <div class="home-head">
      <div class="home-fox">${fox(gs > 0 ? 'wave' : 'happy', 92)}</div>
      <div class="grow"><h1>${hello}${p.name ? `, ${esc(p.name)}` : ''}！</h1><p class="sub" style="margin:0">${gs ? `${gs}-day streak — keep it going!` : 'Start your streak today.'} Stage: <b>${st.name}</b> · Level ${g.levelOf().level}</p></div>
    </div>
    <a class="card hero continue" href="${cont.href}">
      <div class="grow"><div class="eyebrow light"><span>Continue</span><span>${cont.eyebrow}</span></div><h2>${cont.title}</h2><p>${cont.text}</p><span class="btn white lg">${cont.cta} →</span></div>
      <div class="continue-art">${cont.photo ? `<span class="cont-photo photo" data-photo="${esc(cont.photo)}"></span>` : fox('cheer', 150)}</div></a>
    <div class="home-grid">
      <div class="card goal-card"><div class="spread"><h3 style="margin:0">Daily goal</h3><a class="small" href="#/me">Change</a></div>
        <div class="row" style="gap:18px;margin-top:10px">${me.ring(xpT / goal, 108, 12, `<b>${xpT}</b><small>/ ${goal} XP</small>`)}<div class="grow"><div class="small muted">${xpT >= goal ? 'Goal reached today 🎉' : `${goal - xpT} XP to go`}</div>${me.weekDots()}</div></div></div>
      <div class="card"><div class="spread"><h3 style="margin:0">Daily quests</h3><a class="small" href="#/me">All</a></div>${me.questList()}</div>
      <div class="card"><div class="spread"><h3 style="margin:0">This week</h3><a class="small" href="#/me">League</a></div>${me.leagueCard(true)}</div>
    </div>
    <div class="quick">${[['#/course', '📚', 'Course'], ['#/situations', '🗺️', 'Roleplay'], [root ? `#/review?deck=${root.id}` : '#/decks', '🃏', due ? `Review · ${due}` : 'Flashcards'], ['#/games', '🎮', 'Games'], ['#/speaking', '🎤', 'Speak'], ['#/videos', '🎬', 'Videos'], ['#/dictionary', '辞', 'Dictionary']]
      .map(([h, i, t]) => `<a class="quick-tile" href="${h}"><span>${i}</span>${t}</a>`).join('')}</div>
    <div class="grid two">
      <div class="card"><h3>Today's plan</h3><div class="checklist">
        ${item(due === 0, 'Flashcard reviews', due ? `${due} left` : 'done', root ? `#/review?deck=${root.id}` : '')}
        ${item(c.new === 0 || newToday >= 10, 'New cards', `${newToday} learned`, root ? `#/review?deck=${root.id}` : '')}
        ${item(min(actToday.immersion) >= goals.immersion, 'Immersion (drama / video / audio)', `${min(actToday.immersion)}/${goals.immersion} min`, '#/immersion')}
        ${item(min(actToday.reading) >= goals.reading, 'Reading', `${min(actToday.reading)}/${goals.reading} min`, '#/reader')}
        ${item(min(actToday.listening) >= goals.listening, 'Listening practice', `${min(actToday.listening)}/${goals.listening} min`, '#/listening')}
        ${item(min(actToday.speaking) >= goals.speaking, 'Speaking (shadowing)', `${min(actToday.speaking)}/${goals.speaking} min`, '#/speaking')}
        ${item(min(actToday.writing) >= goals.writing, 'Writing', `${min(actToday.writing)}/${goals.writing} min`, '#/writing')}
      </div></div>
      <div class="card"><h3>Your Chinese</h3>
        <div class="row" style="gap:26px"><div><div class="stat-big">${kKnown}</div><div class="small muted">hanzi known</div></div><div><div class="stat-big">${vKnown}</div><div class="small muted">words known</div></div><div><div class="stat-big">${revToday.length}</div><div class="small muted">reviews today</div></div></div>
        <p class="small muted">"Known" = recognition card with an interval of 21+ days. Pinyin can automatically disappear over characters you know (Settings → Pinyin).</p>
        ${(() => { const L = st.L; const r = readiness(L); const w = weakItems().length; return `<div style="margin:8px 0"><div class="spread small"><span>${lvName(L)} readiness</span><b>${r.score}%</b></div><div class="bar"><span style="width:${r.score}%"></span></div><div class="small muted">${w} weak spot${w === 1 ? '' : 's'} being resurfaced</div></div>`; })()}
        <div class="row"><a class="btn sm" href="#/progress">Progress</a><a class="btn sm" href="#/stats">Statistics</a><a class="btn sm" href="#/dictionary">Dictionary</a><a class="btn sm" href="#/jlpt">Mock test</a></div></div>
    </div>
    <h2>Your path: zero → HSK 7–9</h2>
    <div class="path">${STAGES.map((s, i) => {
      const p = prog[s.key]; const pct = p.total ? Math.round(100 * p.seen / p.total) : 0; const mpct = p.total ? Math.round(100 * p.mature / p.total) : 0;
      const cls = i < curIdx ? 'done' : i === curIdx ? 'cur' : '';
      const d = deckByName(s.deck);
      return `<div class="stage ${cls}"><div class="badge">${s.name}</div><div class="card ${i === curIdx ? '' : 'flat'}">
        <div class="spread"><b>${s.goal}</b>${d ? `<a class="btn sm" href="#/decks?deck=${d.id}">Deck</a>` : ''}</div>
        <div class="bar" style="margin:10px 0 4px"><span style="width:${pct}%"></span></div><div class="small muted">${pct}% introduced · ${mpct}% mature · ${p.total.toLocaleString()} cards</div>
        ${i === curIdx ? `<h3>What to do now</h3><ul>${s.todo.map(x => `<li>${x}</li>`).join('')}</ul><div class="notice"><b>Immersion at this stage:</b> ${s.immerse}</div>` : `<details><summary class="small">Plan &amp; immersion tips</summary><ul class="small">${s.todo.map(x => `<li>${x}</li>`).join('')}</ul><p class="small">${s.immerse}</p></details>`}
      </div></div>`;
    }).join('')}</div>
    <h2>How this method works</h2>
    <details class="card"><summary><b>Six habits that take you to fluency</b></summary><ol>
      <li><b>Input first.</b> You acquire a language by understanding lots of it. The flashcards exist to make native content understandable sooner — they are not the goal.</li>
      <li><b>Spaced repetition daily.</b> 20–40 minutes in the 中文 deck. Never skip reviews; lower new cards per day if reviews pile up.</li>
      <li><b>Immerse every day.</b> Watch dramas and videos with Chinese subtitles in the <a href="#/immersion">player</a>. Click unknown words, mine good sentences into cards.</li>
      <li><b>Read with support.</b> Pinyin everywhere, a click-dictionary on every word, and audio on every sentence.</li>
      <li><b>Output follows input.</b> Shadow, answer prompts out loud, write a little journal. Output gets easy once you've heard enough.</li>
      <li><b>Check yourself.</b> Mock HSK tests show what to drill next.</li>
    </ol></details>`;
  import('../photos.js').then(p => p.hydratePhotos(view));
}
