// Landing page for the website (first visit): what the app is, how it works, what you can do, FAQ.
// All numbers are real counts from the app's own data — no invented ratings or reviews.
import { fox, foxMark } from '../mascot.js';
import { SCENES } from '../content/scenes.js';
import { hasProfile } from '../game.js';

const isAndroid = () => !!window.ZhongwenApp?.android;
const phone = (inner, cls = '') => `<div class="phone ${cls}"><div class="phone-notch"></div><div class="phone-screen">${inner}</div></div>`;

const MOCK = {
  cards: phone(`<div class="m-top"><span>中文 · HSK 1</span><span class="m-dot">12</span></div>
    <div class="m-card"><ruby class="t2">学<rt>xué</rt></ruby><ruby class="t4">校<rt>xiào</rt></ruby><div class="m-mean">school</div><div class="m-ex">我每天去<b>学校</b>。</div></div>
    <div class="m-btns"><i class="r">Again</i><i class="a">Hard</i><i class="g">Good</i><i class="b">Easy</i></div>`),
  speak: phone(`<div class="m-top"><span>Tone coach</span></div><div class="m-big">妈妈 mā · 马 mǎ <small>(mother / horse)</small></div>
    <svg viewBox="0 0 200 70" class="m-pitch"><polyline points="10,12 80,12" class="exp"/><polyline points="120,40 150,58 190,24" class="exp"/><polyline points="10,15 45,11 80,14" class="you"/><polyline points="120,38 148,60 188,28" class="you"/></svg>
    <div class="m-score">92%</div><div class="m-mic">🎤</div>`),
  talk: phone(`<div class="m-top"><span>🧋 奶茶店</span></div>
    <div class="m-msg them">您要什么？</div><div class="m-msg me">一杯珍珠奶茶，中杯。</div>
    <div class="m-msg them">在这儿喝还是带走？</div><div class="m-msg me typing">带走…</div>`),
  scenes: phone(`<div class="m-top"><span>Situations</span></div>${SCENES.slice(0, 5).map(s => `<div class="m-row"><span class="m-em" style="background:${s.color}">${s.emoji}</span><span><b>${s.jp}</b><small>${s.title}</small></span></div>`).join('')}`),
  video: phone(`<div class="m-video"><div class="m-play">▶</div><div class="m-sub"><ruby class="t1">今<rt>jīn</rt></ruby><ruby class="t1">天<rt>tiān</rt></ruby><ruby class="t1">天<rt>tiān</rt></ruby><ruby class="t5">气<rt>qi</rt></ruby><ruby class="t2">真<rt>zhēn</rt></ruby><ruby class="t3">好<rt>hǎo</rt></ruby></div></div>
    <div class="m-pop"><b>天气</b> tiānqì<br><small>weather</small></div><div class="m-btn">＋ Mine sentence</div>`, 'dark'),
  streak: phone(`<div class="m-flame">🔥<b>12</b><small>day streak</small></div><div class="m-week">${'MTWTFSS'.split('').map((d, i) => `<span class="${i < 5 ? 'on' : ''}">${d}</span>`).join('')}</div>
    <div class="m-league"><b>Gold league</b><div class="m-bar"><i style="width:68%"></i></div><small>132 XP to Sapphire</small></div>`),
  words: phone(`<div class="m-top"><span>Grammar · HSK 1</span></div><div class="m-gram"><b>想 + verb</b><small>want to do</small></div>
    <div class="m-ex">我<b>想去</b>中国。<small>I want to go to China.</small><small class="ur">میں چین جانا چاہتا ہوں۔</small></div>`),
  play: phone(`<div class="m-top"><span>Match pairs</span><span>⏱ 41s</span></div><div class="m-match">${['水', 'fire', '火', 'tree', 'water', '木'].map((t, i) => `<i class="${i === 1 || i === 2 ? 'gone' : ''} ${/[a-z]/.test(t) ? '' : 'jpk'}">${t}</i>`).join('')}</div>`),
};

export async function render(view) {
  document.body.classList.add('landing');
  const appHref = hasProfile() ? '#/' : '#/start';
  const feature = (eyebrow, title, text, mock, href, flip) => `<section class="feature ${flip ? 'flip' : ''}">
    <div class="feature-art">${mock}</div>
    <div class="feature-copy"><div class="eyebrow">${eyebrow.map(e => `<span>${e}</span>`).join('')}</div><h2>${title}</h2><p>${text}</p><a class="link-arrow" href="${href}">Try it →</a></div></section>`;
  view.innerHTML = `
  <div class="lp">
    <header class="lp-nav"><a class="brand" href="#/welcome">${foxMark(40)}<span><b>Zhongwen</b><small>Immersion</small></span></a>
      <nav><a href="#how">How it works</a><a href="#features">Features</a><a href="#faq">FAQ</a></nav>
      <a class="btn primary" href="${appHref}">${hasProfile() ? 'Open the app' : 'Start learning'}</a></header>

    <section class="lp-hero">
      <div class="lp-hero-copy">
        <h1 class="lp-title"><span>Learn</span><span>Chinese</span></h1>
        <p class="lp-tag">from your first tone to HSK 7–9</p>
        <p class="lp-lead">Flashcards, real-life conversations, dramas and YouTube with clickable pinyin subtitles, a tone coach and games — in one app that works offline. Xiao Hu the fox keeps you company.</p>
        <div class="row lp-ctas"><a class="btn primary lg" href="${appHref}">Start learning — free</a><button class="btn dark lg pwa-install">📲 Install app</button>${isAndroid() ? '' : '<a class="btn dark lg" href="dist/ZhongwenImmersion.apk" download>⬇ Android app</a>'}</div>
        ${isAndroid() ? '' : '<p class="lp-apk-note">Phone won\'t install the APK (Samsung Auto Blocker or Play Protect)? Open this page in Chrome on the phone and tap <b>Install app</b>, or Chrome menu ⋮ → <b>Add to Home screen</b> → Install. Same app, no APK needed. On iPhone: Share → Add to Home Screen.</p>'}
      </div>
      <div class="lp-hero-art"><span class="kana-bg">中</span><span class="kana-bg two">文</span>${fox('wave', 300)}</div>
    </section>
    <div class="lp-facts">
      <div><b>2,970</b><span>HSK hanzi</span></div><div><b>10,969</b><span>words HSK 1–9</span></div><div><b>155</b><span>grammar points</span></div><div><b>${SCENES.length}</b><span>real-life situations</span></div><div><b>100%</b><span>offline &amp; free</span></div>
    </div>

    <section id="how" class="lp-section">
      <div class="lp-head"><h2>How it works</h2>${fox('study', 90)}</div>
      <div class="how">
        <div class="how-step card"><div class="eyebrow"><span>Step 1</span></div><h3>Build your vocabulary</h3><p class="muted">Learn the words, characters and grammar you will actually use, with spaced repetition that shows each card just before you forget it.</p>${MOCK.cards}</div>
        <div class="how-arrow">↘</div>
        <div class="how-step card"><div class="eyebrow"><span>Step 2</span></div><h3>Practise speaking</h3><p class="muted">Shadow native audio, see your pitch next to the real tone contour, and get a pronunciation score on every try.</p>${MOCK.speak}</div>
        <div class="how-arrow">↙</div>
        <div class="how-step card"><div class="eyebrow"><span>Step 3</span></div><h3>Use it in conversation</h3><p class="muted">Play your part in everyday scenes — or talk freely with an AI partner who answers back.</p>${MOCK.talk}</div>
      </div>
    </section>

    <section id="features" class="lp-section">
      <div class="lp-head center">${fox('happy', 90)}<h2>What you can do</h2></div>
      ${feature(['Real-life situations', 'Roleplay'], 'Learn by real-life situations', `${SCENES.length} everyday scenes — the café, the konbini, the train, the doctor, your first day at work. Key phrases with English and Urdu, a model conversation, a quiz, then you play your part.`, MOCK.scenes, '#/situations')}
      ${feature(['Speaking practice', 'Tone feedback'], 'Speak from day one', 'Say each new phrase out loud and get instant feedback. The tone coach draws your pitch against each syllable\'s tone, with tone changes applied. Practise as often as you like.', MOCK.speak, '#/speaking', true)}
      ${feature(['Dramas & YouTube', 'Click any word'], 'Learn from real Chinese videos', 'Watch dramas, cartoons or YouTube with Chinese subtitles and tone-coloured pinyin. Tap any word for its meaning and turn the line into a flashcard with audio and a screenshot.', MOCK.video, '#/immersion')}
      ${feature(['Streaks & leagues', 'Daily goal'], 'Built to keep you going', 'XP for everything you do, a daily goal, a streak with freezes for busy days, three daily quests, badges, and a weekly league against your own best weeks.', MOCK.streak, '#/me', true)}
      ${feature(['Vocabulary', 'Grammar', 'Hanzi'], 'The words and grammar you need to talk', 'Every HSK word and character from HSK 1 to 7–9, and 155 grammar points, each with example sentences in English and Urdu, audio and pinyin.', MOCK.words, '#/grammar')}
      ${feature(['Games', 'Two-minute rounds'], 'Learn like you play', 'Match pairs, ear training, measure-word puzzles and hanzi rush — quick games built from real sentences that feed your weak spots back into review.', MOCK.play, '#/games', true)}
    </section>

    <section class="lp-section">
      <div class="lp-head"><h2>And everything else</h2></div>
      <div class="lp-tiles">
        ${[['典', 'Dictionary', '125,000 entries, simplified & traditional'], ['考', 'HSK mock tests', 'HSK 1 – 7–9 with scaled scores'], ['演', 'AI simulators', 'Job interviews, visa checks, oral exams'], ['资', 'My Material', 'Learn from your own emails & PDFs'], ['声', 'Tone coach', 'See your tones, tone pairs, sandhi'], ['写', 'Handwriting', 'Stroke-by-stroke checking'], ['◎', 'Weak spots', 'Mistakes come back before you forget'], ['📱', 'Hanzi widget', 'On your home & lock screen (Android)']]
          .map(([i, t, d]) => `<div class="lp-tile"><span class="lp-tile-i">${i}</span><b>${t}</b><small>${d}</small></div>`).join('')}
      </div>
    </section>

    <section class="lp-section">
      <div class="lp-head"><h2>Why it works</h2>${fox('think', 90)}</div>
      <div class="grid two">
        <div class="card"><h3>📈 Remember for good</h3><p class="muted">A modern spaced-repetition scheduler (FSRS) plans every review. Anything you get wrong anywhere in the app comes back sooner.</p></div>
        <div class="card"><h3>👂 Lots of real input</h3><p class="muted">You learn a language by understanding it. Graded reading, listening and real videos with a click-dictionary make native Chinese usable early.</p></div>
        <div class="card"><h3>🗣️ Speaking from the start</h3><p class="muted">Short, low-pressure speaking tasks in every lesson — so talking to a real person later feels familiar.</p></div>
      </div>
    </section>

    <section id="faq" class="lp-section faq">
      <div class="lp-head center">${fox('happy', 80)}<h2>FAQ</h2></div>
      ${[
        ['I\'m a complete beginner — is that OK?', 'Yes. You start with pinyin and the four tones and the simplest situations (greetings, introducing yourself). Pinyin appears over every character, coloured by tone, and everything has English (and Urdu) translations.'],
        ['How far can it take me?', 'The path goes from zero to HSK 7–9: all HSK vocabulary, characters and grammar, graded reading, listening, and mock tests for every level. From HSK 3 on, most of your time should go to real Chinese content, which the video player is built for.'],
        ['Can I practise speaking without a teacher?', 'Yes. Every situation has a speaking step and a roleplay; the speaking section has shadowing and a tone coach. Connect any AI (your own key, or a free model on your computer) for open conversations and graded mock interviews.'],
        ['How does review work? Will I forget what I learn?', 'Each card is scheduled to come back just before you would forget it. Mistakes in quizzes, games or lookups are tracked as weak spots and resurfaced early.'],
        ['How much time do I need each day?', 'Pick 5, 10, 15 or 20 minutes when you start. A short session every day beats a long one once a week — the streak and daily goal help with that.'],
        ['Does it work on phone and computer? Offline?', 'Yes. Use it in the browser on your computer, or install the Android app. Everything except the optional AI features works offline. Your progress stays on your device; export a backup from Settings.'],
        ['Is it free?', 'Yes. There are no ads, accounts or subscriptions. The only cost would be an AI provider, if you choose to connect one.'],
      ].map(([q, a]) => `<details class="faq-item"><summary>${q}</summary><p>${a}</p></details>`).join('')}
    </section>

    <section class="lp-cta card hero">
      <div><h2>Ten minutes a day.<br>Xiao Hu will remind you.</h2><p>Start with a two-minute setup and your first real-life conversation.</p><a class="btn white lg" href="${appHref}">Get started</a></div>
      <div class="lp-cta-art">${fox('cheer', 200)}</div>
    </section>

    <footer class="lp-foot"><a class="brand" href="#/welcome">${foxMark(34)}<span><b>Zhongwen</b><small>Immersion</small></span></a>
      <nav><a href="${appHref}">Open the app</a>${isAndroid() ? '' : '<a href="dist/ZhongwenImmersion.apk" download>Android app</a>'}<a href="#/settings">Data sources &amp; licences</a></nav>
      <nav class="lp-sisters">Also free: <a href="https://nihongo-immersion.vercel.app/">Learn Japanese</a><a href="https://hangugeo-immersion.vercel.app/">Learn Korean</a><a href="https://arabiya-immersion.vercel.app/">Learn Arabic</a></nav>
      <small class="muted">Made for learners of Chinese. Dictionary: CC-CEDICT (CC BY-SA 4.0); HSK lists: complete-hsk-vocabulary (MIT); stroke data: Make Me a Hanzi (Arphic PL); sentences: Tatoeba (CC BY 2.0 FR).</small></footer>
  </div>`;
  view.querySelectorAll('.lp-nav nav a').forEach(a => a.onclick = e => { e.preventDefault(); view.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth' }); });
  return () => document.body.classList.remove('landing');
}
