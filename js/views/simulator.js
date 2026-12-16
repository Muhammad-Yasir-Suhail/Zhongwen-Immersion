// Voice-first roleplay simulators for high-stakes moments (job & caregiver interviews, immigration/visa
// screening, clinic visits, executive pitches, OPI-style speaking test). With AI turned on (any provider), the model plays the
// examiner: follows up, interrupts long or vague answers, and grades on a rubric. Without one, a scripted
// examiner runs with local measurements (fillers, speed, response time, pitch variation).
import { LEVELS, lvName } from '../levels.js';
import { kv, setKv } from '../store.js';
import { esc, toast, sample } from '../util.js';
import { speak, stopSpeaking, canRecognize, readingOf, furiganaHtml, loadTokenizer, bindIME } from '../lang.js';
import { aiAvailable, streamText, askJSON, aiName } from '../ai.js';
import { track } from '../main.js';
import { logResult, recordMiss } from '../mastery.js';
import { addNote } from '../notes.js';
import { getOrCreateDeck } from '../sched.js';

const RUBRIC_STD = ['Task completion', 'Accuracy (grammar & vocabulary)', 'Fluency', 'Tones & pronunciation', 'Politeness & register', 'Comprehension of questions'];
const SCENARIOS = [
  { id: 'job', icon: '💼', name: 'Job interview (求职面试)', en: 'The HR manager of a Chinese company interviews you for an office job.',
    role: '你是一家中国中型企业人事部的王经理，正在面试一位外国应聘者。你礼貌但问题很尖锐：依次问自我介绍、应聘动机、工作经历、优点和缺点、为什么想在中国工作、五年后的规划，如果回答含糊就要求举具体的例子。',
    rubric: RUBRIC_STD, questions: ['你好，请先做一下自我介绍。', '你为什么想来我们公司工作？', '你的优点和缺点是什么？', '你以前工作中遇到的最大困难是什么？你是怎么解决的？', '你为什么想在中国工作？', '你觉得五年以后自己会是什么样子？', '你怎么看加班？', '最后，你有什么问题想问我们吗？'] },
  { id: 'visa', icon: '🛂', name: 'Immigration / visa interview (签证面谈)', en: 'An immigration officer checks your purpose of stay, employer and plans.',
    role: '你是中国出入境管理局的工作人员，正在审核一位外国人的签证/居留申请。说话公事公办、简洁。依次问入境目的、停留时间、住址、工作单位和工作内容、工资、学汉语的经历、家人。回答有矛盾或不清楚时要追问确认。',
    rubric: ['Clear, consistent answers', 'Accuracy (grammar & vocabulary)', 'Fluency', 'Tones & pronunciation', 'Comprehension of questions'], questions: ['你来中国的目的是什么？', '你打算在中国待多长时间？', '你在中国住在哪儿？', '请说明一下你工作单位的名字和工作内容。', '你的工资是多少？', '你在哪儿学的汉语？学了多长时间？', '你的家人跟你一起来吗？', '签证到期以后，你有什么打算？'] },
  { id: 'study', icon: '🎓', name: 'University admission interview (留学面试)', en: 'A professor interviews you for a scholarship or degree programme in China.',
    role: '你是一所中国大学的教授，正在面试申请奖学金的外国留学生。态度友好但认真：问学习背景、为什么选择中国和这所大学、研究计划、汉语水平、毕业后的打算，并就回答深入追问。',
    rubric: ['Task completion', 'Accuracy (grammar & vocabulary)', 'Fluency', 'Tones & pronunciation', 'Depth of answers'], questions: ['请介绍一下你自己和你的学习背景。', '你为什么选择来中国留学？', '你为什么选择我们学校？', '你来了以后打算研究什么？', '你的汉语是怎么学的？', '你觉得在中国学习会遇到什么困难？', '毕业以后你有什么打算？'] },
  { id: 'clinic', icon: '🩺', name: 'At the clinic, as the patient (看病)', en: 'A doctor asks about your symptoms. Describe them clearly.',
    role: '你是医院内科的医生，正在问诊一位病人（学习者）。依次问症状、从什么时候开始、严重程度（1到10）、发烧没有、过敏、正在吃的药、饮食和睡眠，根据回答继续追问，最后简单说明。用了专业词语就换个简单的说法确认。',
    rubric: ['Describing symptoms clearly', 'Accuracy (grammar & vocabulary)', 'Fluency', 'Tones & pronunciation', 'Comprehension of questions'], questions: ['你好，哪儿不舒服？', '从什么时候开始的？', '如果用一到十来说，疼得有多厉害？', '发烧吗？', '你对什么药过敏吗？', '现在在吃什么药吗？', '最近吃饭和睡觉怎么样？'] },
  { id: 'pitch', icon: '📈', name: 'Business pitch (向领导汇报)', en: 'Pitch your product to skeptical Chinese executives.',
    role: '你是一家中国大公司的副总经理。学习者在向你推销他们公司的产品或服务。你很有礼貌但持怀疑态度，严格地问具体数字、和竞争对手的区别、成功案例、风险、价格，以及为什么现在要用。如果对方说得太长，就打断并要求说重点。',
    rubric: ['Persuasiveness & structure', 'Accuracy (grammar & vocabulary)', 'Fluency', 'Business register & tone', 'Handling tough questions'], questions: ['请简单介绍一下你们的产品。', '你们和竞争对手有什么不同？', '有没有成功的案例？', '价格大概是多少？', '用你们的产品有什么风险？', '为什么我们现在就要用？'] },
  { id: 'opi', icon: '🎙', name: 'Speaking test (HSKK / OPI-style)', en: 'A standard oral proficiency interview: warm-up, level checks, probes, role-play, wind-down.',
    role: '你是汉语口语水平考试（类似HSKK和ACTFL OPI）的考官。按照热身→水平确认→提高难度（说明、比较、发表意见并说明理由、假设）→角色扮演→结束的流程进行面试，并根据考生的水平调整话题难度。',
    rubric: ['Functions & tasks (narrate, describe, argue)', 'Accuracy (grammar & vocabulary)', 'Fluency & discourse (paragraph-length speech)', 'Tones & pronunciation', 'Comprehension of questions'], opi: true,
    questions: ['请说一下你的名字和你是哪国人。', '周末你一般做什么？', '请介绍一下你住的城市。', '请讲一讲你小时候最难忘的一件事。', '你们国家和中国的工作方式有什么不同？', '关于环境问题，你有什么看法？为什么？', '如果你有一年的自由时间，你会做什么？'] },
];
const FILLERS = /那个|这个|就是说|就是|然后|嗯+|呃+|啊+，|对吧/g;
const INTERRUPT_LINES = ['不好意思，请您说一下重点。', '抱歉打断一下，能先说结论吗？', '等一下，具体来说是什么意思？'];
const SILENCE_LINES = ['没关系，慢慢说。', '要不要我再说一遍问题？'];

export async function render(view, params) {
  track('speaking');
  await loadTokenizer();
  const mat = params.material ? kv('materials', []).find(m => String(m.id) === params.material) : null;
  let scenarios = mat?.ai?.roleplay ? [{ id: 'mat', icon: '📄', name: `From your material: ${mat.title}`, en: mat.ai.roleplay.scenario, role: `Roleplay based on the learner's own material.\nScenario: ${mat.ai.roleplay.scenario}\nYou play: ${mat.ai.roleplay.ai_role}\nThe learner plays: ${mat.ai.roleplay.learner_role}\nThe learner's goal: ${mat.ai.roleplay.goal}\nUse the vocabulary and phrases of this material.`, rubric: RUBRIC_STD, questions: [] }, ...SCENARIOS] : SCENARIOS;
  // a real-life situation from Learn → Situations, played as a free conversation
  const scene = params.scene ? (await import('../content/scenes.js')).sceneById(params.scene) : null;
  if (scene) scenarios = [{ id: 'scene', icon: scene.emoji, name: `${scene.title} (${scene.jp})`, en: scene.intro,
    role: `${scene.role}\n学习者可以用的表达：${scene.phrases.map(p => p[0]).join(' / ')}\n说话简短自然，多给学习者说话的机会。`,
    rubric: ['Task completion', 'Accuracy (grammar & vocabulary)', 'Fluency', 'Politeness & register', 'Comprehension'], questions: scene.dialogue.filter(d => d[0] === 'A').map(d => d[1]) }, ...scenarios];
  // a course lesson ("Free talk with AI") or a topic the learner created themselves
  const lesson = params.lesson ? (await import('../content/course.js')).lessonById(params.lesson) : null;
  if (lesson) scenarios = [{ id: 'lesson', icon: '💬', name: lesson.title, en: lesson.intro,
    role: `你是「${lesson.partner || '朋友'}」，用非常简单的汉语和初学者进行简短的对话。话题：${lesson.title}\n学习者可以用的表达：${lesson.phrases.map(p => p.j).join(' / ')}`,
    rubric: ['Task completion', 'Accuracy (grammar & vocabulary)', 'Fluency', 'Politeness & register', 'Comprehension'], questions: (lesson.dialogue || []).filter(d => d[0] === 'A').map(d => d[1]) }, ...scenarios];
  if (params.topic) scenarios = [{ id: 'topic', icon: '✏️', name: params.topic, en: params.role ? `You talk with: ${params.role}` : 'Your own roleplay topic',
    role: `角色扮演的场景：${params.topic}\n你的角色：${params.role || '在这个场景中和学习者说话的、自然的中国人'}\n进行符合场景的自然对话，多给学习者说话的机会。`,
    rubric: ['Task completion', 'Accuracy (grammar & vocabulary)', 'Fluency', 'Politeness & register', 'Comprehension'], questions: [] }, ...scenarios];
  const s = { level: 3, difficulty: 'realistic', furigana: true, english: false, ...kv('simSettings', {}) };
  if (scene) s.level = Math.min(s.level, scene.level || s.level);
  if (lesson) s.level = 1;
  view.innerHTML = `<h1>Career &amp; Exam Simulators</h1><p class="sub">Voice-first roleplays for the moments that matter. Speak your answers; the examiner follows up, interrupts long or vague answers, and grades you at the end.</p>
    ${aiAvailable() ? `<div class="notice small">AI examiner on (${esc(aiName())}): unscripted follow-ups and full rubric grading with corrections.</div>` : '<div class="notice small">Scripted examiner (AI is off). You still get local measurements: filler words, speaking speed, response time and pitch variation. Turn on AI in <a href="#/settings">Settings → AI</a> (any provider, or a free local model) for a real conversational examiner and rubric grading.</div>'}
    ${canRecognize() ? '' : '<div class="notice small bad">Speech recognition needs Chrome or Edge — you can still type your answers.</div>'}
    <div class="row" style="margin:12px 0">
      <label class="small">Your level <select data-k="level">${LEVELS.map(l => `<option value="${l}" ${s.level == l ? 'selected' : ''}>${lvName(l)}</option>`).join('')}</select></label>
      <label class="small">Examiner <select data-k="difficulty"><option value="friendly">Friendly</option><option value="realistic">Realistic</option><option value="tough">Tough (interrupts more)</option></select></label>
      <label class="small"><input type="checkbox" data-k="furigana" ${s.furigana ? 'checked' : ''}> Show examiner's text with pinyin</label>
      <label class="small"><input type="checkbox" data-k="english" ${s.english ? 'checked' : ''}> English hint</label></div>
    <div class="grid">${scenarios.map(sc => `<div class="card"><div class="tile-icon">${sc.icon}</div><b>${esc(sc.name)}</b><p class="small muted">${esc(sc.en)}</p><button class="btn primary" data-start="${sc.id}">Start</button></div>`).join('')}</div>
    <h2>Past sessions</h2>${(kv('simHistory', []).slice(0, 10).map(h => `<div class="small">${new Date(h.t).toLocaleString()} · ${esc(h.name)} · <b>${h.score}%</b></div>`).join('')) || '<p class="muted small">None yet.</p>'}`;
  view.querySelector('[data-k=difficulty]').value = s.difficulty;
  view.querySelectorAll('[data-k]').forEach(el => el.onchange = () => { s[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; setKv('simSettings', s); });
  view.querySelectorAll('[data-start]').forEach(b => b.onclick = () => run(view, scenarios.find(x => x.id === b.dataset.start), s));
  if (scene || lesson || params.topic) run(view, scenarios[0], s);
  return () => { stopSpeaking(); window.__simStop?.(); };
}

function systemPrompt(sc, s) {
  const lv = { 1: 'very simple Chinese (HSK 1): short sentences, the most basic words', 2: 'simple Chinese (HSK 2)', 3: 'simple everyday Chinese (HSK 3)', 4: 'natural everyday Chinese (HSK 4)', 5: 'natural Chinese including some formal expressions (HSK 5)', 6: 'fluent Chinese including idioms and formal register (HSK 6)', 7: 'fully natural, native-level Chinese including chengyu and formal written-style expressions (HSK 7–9)' }[s.level] || 'simple everyday Chinese';
  const style = { friendly: 'Be warm and patient; rephrase if the learner seems lost.', realistic: 'Behave like a real person in this role.', tough: 'Be demanding: press on weak or vague answers, ask for numbers and specifics.' }[s.difficulty];
  return `${sc.role}

Rules:
- Speak ONLY in Mandarin Chinese (simplified characters), using ${lv}. Never translate, never explain grammar, never break character.
- One turn = what you say out loud next: at most 2–3 short sentences, ending with one question (unless you are closing).
- React to what the learner actually said. If an answer is vague, off-topic or contradicts something earlier, ask a follow-up about it. ${style}
- If a message says [INTERRUPT], the learner has been talking too long: cut in politely and ask for the main point.
- If a message says [SILENCE], the learner has not answered: check if they are OK or rephrase the question more simply.
- If the learner's text looks garbled, it is a speech-recognition error: respond to the most likely meaning, or ask them to repeat.
- After about ${sc.opi ? 10 : 8} questions, close the conversation naturally in one or two sentences and end your turn with 【结束】.`;
}

function run(view, sc, s) {
  let turns = [], qi = 0, ended = false, listening = false, rec = null, prosody = null, answerStart = 0, aiDoneAt = 0;
  const metrics = [];
  view.innerHTML = `<div class="spread"><a href="#/simulator">← Simulators</a><div class="row"><span class="small muted st"></span><button class="btn" data-finish>Finish &amp; grade</button></div></div>
    <h2 style="margin-top:8px">${sc.icon} ${esc(sc.name)}</h2>
    <div class="card chat" style="max-height:52vh;overflow-y:auto"></div>
    <div class="card" style="margin-top:10px;text-align:center"><div class="live jpf" style="min-height:2em;font-size:18px"></div>
      <div class="row" style="justify-content:center;margin-top:8px"><button class="btn primary lg" data-talk>🎤 Answer</button><button class="btn" data-repeat>↺ Repeat question</button></div>
      <div class="row" style="margin-top:10px"><input class="typed jpf" style="flex:1" placeholder="…or type your answer (characters, or pinyin with tone numbers)"><button class="btn" data-send>Send</button></div></div>`;
  const chat = view.querySelector('.chat'), live = view.querySelector('.live'), st = view.querySelector('.st'), talk = view.querySelector('[data-talk]');
  bindIME(view.querySelector('.typed'));
  const add = (who, text, extra = '') => {
    const d = document.createElement('div'); d.style.margin = '10px 0'; d.style.textAlign = who === 'ai' ? 'left' : 'right';
    d.innerHTML = `<div class="small muted">${who === 'ai' ? sc.icon + ' Examiner' : 'You'}</div><div class="jpf" style="display:inline-block;max-width:85%;text-align:left;padding:8px 12px;border-radius:12px;background:${who === 'ai' ? 'var(--panel2)' : 'var(--accent-soft)'};font-size:17px;line-height:1.9">${who === 'ai' && s.furigana ? furiganaHtml(text) : esc(text)}</div>${extra}`;
    chat.append(d); chat.scrollTop = chat.scrollHeight; return d;
  };
  const say = text => new Promise(res => { aiDoneAt = 0; speak(text.replace('【结束】', ''), { onend: () => { aiDoneAt = Date.now(); res(); } }); setTimeout(() => { if (!aiDoneAt) { aiDoneAt = Date.now(); res(); } }, 4000 + text.length * 260); });

  async function examinerTurn(note) {
    if (ended) return;
    talk.disabled = true; st.textContent = 'Examiner is speaking…';
    let text;
    if (aiAvailable()) {
      const bubble = add('ai', '…');
      // the conversation must start with a user turn, so a fixed kickoff message always comes first
      const msgs = [{ role: 'user', content: '（请开始对话：先打招呼，然后问第一个问题。）' }, ...turns.map(t => ({ role: t.who === 'ai' ? 'assistant' : 'user', content: t.text }))];
      if (note) msgs.push({ role: 'user', content: note });
      try {
        text = await streamText({ system: systemPrompt(sc, s), messages: msgs, effort: 'low', maxTokens: 1500, onText: (d, full) => { bubble.querySelector('.jpf').textContent = full; } });
      } catch (e) { bubble.remove(); toast(e.message); text = scripted(note); }
      bubble.remove();
    } else text = scripted(note);
    turns.push({ who: 'ai', text });
    const b = add('ai', text.replace('【结束】', ''));
    if (s.english && aiAvailable()) streamText({ messages: [{ role: 'user', content: `Translate into simple English, nothing else:\n${text}` }], effort: 'low', maxTokens: 400 }).then(t => { const e = document.createElement('div'); e.className = 'small muted'; e.textContent = t; b.append(e); }).catch(() => {});
    await say(text);
    if (text.includes('【结束】')) { ended = true; st.textContent = 'Interview finished — grading…'; return grade(); }
    talk.disabled = false; st.textContent = 'Your turn — press Answer and speak.';
    armSilence();
  }
  function scripted(note) {
    if (note?.startsWith('[INTERRUPT')) return sample(INTERRUPT_LINES);
    if (note?.startsWith('[SILENCE')) return sample(SILENCE_LINES);
    if (qi >= sc.questions.length) return '谢谢，今天就到这里。【结束】';
    const q = sc.questions[qi++];
    return (qi === 1 ? '你好，请坐。' : sample(['谢谢。', '明白了。', '好的。', ''])) + q;
  }
  let silenceTimer = null;
  const armSilence = () => { clearTimeout(silenceTimer); silenceTimer = setTimeout(() => { if (!listening && !ended && !talk.disabled) examinerTurn('[SILENCE] 学习者15秒没有回答。'); }, 15000); };

  // ----- listening with interruption + live prosody -----
  const limit = { friendly: 70, realistic: 45, tough: 30 }[s.difficulty] * 1000;
  async function listen() {
    if (listening) { finishAnswer(); return; }
    if (!canRecognize()) { toast('Use the text box to answer (speech recognition needs Chrome/Edge).'); return; }
    clearTimeout(silenceTimer); stopSpeaking();
    listening = true; talk.textContent = '■ Done'; live.innerHTML = '<span class="rec-dot"></span> Listening…';
    answerStart = Date.now(); let firstSpeech = 0, finalText = '', lastChange = Date.now(), interrupted = false;
    try { prosody = await startProsody(); } catch { prosody = null; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    rec = new SR(); rec.lang = 'zh-CN'; rec.interimResults = true; rec.continuous = true;
    rec.onresult = e => {
      let interim = ''; finalText = '';
      for (const r of e.results) { if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; }
      if (!firstSpeech) firstSpeech = Date.now(); lastChange = Date.now();
      live.textContent = finalText + interim;
    };
    rec.onend = () => { if (listening) try { rec.start(); } catch { } };
    rec.start();
    const iv = setInterval(() => {
      if (!listening) { clearInterval(iv); return; }
      const talking = firstSpeech ? Date.now() - firstSpeech : 0;
      if (firstSpeech && Date.now() - lastChange > 2600) finishAnswer();             // natural end of answer
      else if (talking > limit) { interrupted = true; finishAnswer(); }              // talked too long → examiner cuts in
      else if (!firstSpeech && Date.now() - answerStart > 15000) finishAnswer();    // never started
    }, 200);
    run.finish = () => { clearInterval(iv); return { text: live.textContent.replace('Listening…', '').trim(), firstSpeech, interrupted }; };
  }
  async function finishAnswer() {
    if (!listening) return; listening = false; talk.textContent = '🎤 Answer';
    try { rec.onend = null; rec.stop(); } catch { }
    const { text, firstSpeech, interrupted } = run.finish();
    const pros = prosody?.stop(); prosody = null;
    live.textContent = '';
    if (!text) { return examinerTurn('[SILENCE] 学习者没有回答。'); }
    submit(text, { latency: firstSpeech && aiDoneAt ? firstSpeech - aiDoneAt : null, duration: Date.now() - (firstSpeech || answerStart), prosody: pros, interrupted });
  }
  function submit(text, m = {}) {
    clearTimeout(silenceTimer);
    const fillers = (text.match(FILLERS) || []).length;
    const morae = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    const rate = m.duration ? morae / (m.duration / 60000) : null;
    metrics.push({ text, fillers, morae, rate, latency: m.latency, prosody: m.prosody, interrupted: !!m.interrupted });
    const tags = [fillers ? `${fillers} filler${fillers > 1 ? 's' : ''}` : '', rate ? `${Math.round(rate)} syllables/min` : '', m.latency != null ? `${(m.latency / 1000).toFixed(1)}s to start` : '', m.prosody ? (m.prosody.rangeSt < 3 ? 'monotone' : `pitch range ${m.prosody.rangeSt.toFixed(1)} st`) : '', m.interrupted ? 'interrupted' : ''].filter(Boolean);
    turns.push({ who: 'me', text });
    add('me', text, `<div class="small muted">${tags.join(' · ')}</div>`);
    examinerTurn(m.interrupted ? `[INTERRUPT] 学习者已经说了${Math.round(limit / 1000)}秒以上。请礼貌地打断，请对方说重点。` : null);
  }
  talk.onclick = listen;
  view.querySelector('[data-send]').onclick = () => { const i = view.querySelector('.typed'); if (i.value.trim()) { submit(i.value.trim()); i.value = ''; } };
  view.querySelector('.typed').onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) { submit(e.target.value.trim()); e.target.value = ''; } };
  view.querySelector('[data-repeat]').onclick = () => { const last = [...turns].reverse().find(t => t.who === 'ai'); if (last) speak(last.text.replace('【结束】', '')); };
  view.querySelector('[data-finish]').onclick = () => { ended = true; stopSpeaking(); if (listening) finishAnswer(); grade(); };
  window.__simStop = () => { ended = true; clearTimeout(silenceTimer); try { rec?.stop(); } catch { } prosody?.stop(); };

  async function grade() {
    clearTimeout(silenceTimer);
    const mine = metrics.filter(Boolean);
    if (!mine.length) { toast('Answer at least one question first'); ended = false; return; }
    const avg = k => { const v = mine.map(x => x[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const totalFillers = mine.reduce((a, x) => a + x.fillers, 0);
    const local = { answers: mine.length, fillersPerAnswer: +(totalFillers / mine.length).toFixed(1), avgRate: avg('rate'), avgLatency: avg('latency'), pitchRange: mine.map(x => x.prosody?.rangeSt).filter(Boolean).reduce((a, b, _, arr) => a + b / arr.length, 0) || null, interruptions: mine.filter(x => x.interrupted).length };
    const box = document.createElement('div'); box.className = 'card'; box.style.marginTop = '14px'; box.innerHTML = '<span class="rec-dot"></span> Grading…';
    view.querySelector('.chat').after(box);
    let res = null;
    if (aiAvailable()) {
      try {
        res = await askJSON({
          system: `You are a strict but encouraging Mandarin Chinese speaking examiner. Grade the learner (target level ${lvName(s.level)}) in this roleplay: ${sc.name}. Their answers came from speech recognition, so ignore obvious recognition glitches (homophones, missing punctuation) and judge what they meant to say.`,
          content: `Rubric criteria (score each 1–5): ${sc.rubric.join('; ')}.\nMeasured locally: ${JSON.stringify(local)} (fillers per answer, speaking rate in syllables per minute — natural conversation is roughly 200–300, seconds before starting to speak, pitch range in semitones — below 3 sounds monotone, answers cut off for running too long).\n\nTranscript:\n${turns.map(t => `${t.who === 'ai' ? 'Examiner' : 'Learner'}: ${t.text}`).join('\n')}`,
          schema: { type: 'object', additionalProperties: false, required: ['criteria', 'overall', 'level_estimate', 'strengths', 'improvements', 'corrections', 'filler_feedback', 'tone_feedback'], properties: {
            criteria: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'score', 'comment'], properties: { name: { type: 'string' }, score: { type: 'integer' }, comment: { type: 'string' } } } },
            overall: { type: 'integer', description: '0-100' }, level_estimate: { type: 'string', description: 'e.g. "around HSK 4" or OPI level like "Intermediate High"' },
            strengths: { type: 'array', items: { type: 'string' } }, improvements: { type: 'array', items: { type: 'string' } },
            corrections: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['said', 'better', 'why'], properties: { said: { type: 'string' }, better: { type: 'string' }, why: { type: 'string' } } } },
            filler_feedback: { type: 'string' }, tone_feedback: { type: 'string' } } },
          effort: 'medium',
        });
      } catch (e) { toast(`AI grading failed: ${e.message}`); }
    }
    const score = res ? res.overall : localScore(local);
    logResult('speaking', score);
    setKv('simHistory', [{ t: Date.now(), name: sc.name, score }, ...kv('simHistory', [])].slice(0, 50));
    box.innerHTML = `<h2 style="margin-top:0">Your result: ${score}%${res ? ` · ${esc(res.level_estimate)}` : ''}</h2>
      <div class="grid tight"><div><div class="stat-big">${local.fillersPerAnswer}</div><div class="small muted">filler words per answer</div></div><div><div class="stat-big">${local.avgRate ? Math.round(local.avgRate) : '—'}</div><div class="small muted">syllables per minute (natural ≈ 300–450)</div></div>
      <div><div class="stat-big">${local.avgLatency != null ? (local.avgLatency / 1000).toFixed(1) + 's' : '—'}</div><div class="small muted">average time before answering</div></div><div><div class="stat-big">${local.pitchRange ? local.pitchRange.toFixed(1) : '—'}</div><div class="small muted">pitch range in semitones (below 3 = monotone)</div></div></div>
      ${res ? `<table class="tbl" style="margin-top:12px">${res.criteria.map(c => `<tr><td>${esc(c.name)}</td><td><b>${c.score}/5</b></td><td class="small">${esc(c.comment)}</td></tr>`).join('')}</table>
        <h3>Strengths</h3><ul>${res.strengths.map(x => `<li>${esc(x)}</li>`).join('')}</ul><h3>Improve next</h3><ul>${res.improvements.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <p class="small"><b>Fillers:</b> ${esc(res.filler_feedback)}</p><p class="small"><b>Tone &amp; register:</b> ${esc(res.tone_feedback)}</p>
        ${res.corrections.length ? `<h3>Corrections</h3>${res.corrections.map(c => `<div class="ex-block"><div class="jpf bad" style="text-decoration:line-through">${esc(c.said)}</div><div class="jpf ok">${esc(c.better)} <button class="audio-btn" style="width:26px;height:26px;font-size:11px" data-tts="${esc(c.better)}">🔊</button></div><div class="small muted">${esc(c.why)}</div></div>`).join('')}<button class="btn" data-corr>Make flashcards from corrections</button>` : ''}`
        : `<p class="small muted">${aiAvailable() ? 'AI grading was unavailable; this score uses local measurements only.' : 'Score from local measurements (fillers, speed, response time, pitch variation). Turn on AI in Settings for rubric grading with corrections.'}</p>`}`;
    box.querySelector('[data-corr]')?.addEventListener('click', () => {
      const did = getOrCreateDeck('中文::Mining').id;
      for (const c of res.corrections) addNote('nt-mining', { Sentence: c.better, Word: '', Reading: '', Meaning: c.why, SentenceMeaning: `Instead of: ${c.said}`, Image: '', Audio: '', Source: `Simulator: ${sc.name}` }, did, ['simulator']);
      toast(`${res.corrections.length} cards added to Mining`);
    });
  }
  examinerTurn();
}

function localScore(l) {
  let s = 70;
  s -= Math.min(25, l.fillersPerAnswer * 6);
  if (l.avgRate) s += l.avgRate >= 250 ? 10 : l.avgRate >= 150 ? 0 : -10;
  if (l.avgLatency != null) s += l.avgLatency < 3000 ? 10 : l.avgLatency > 7000 ? -10 : 0;
  if (l.pitchRange) s += l.pitchRange >= 3 ? 5 : -5;
  s -= l.interruptions * 5;
  return Math.max(0, Math.min(100, Math.round(s)));
}

// Live pitch/volume measurement from the microphone while the learner talks
async function startProsody() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  const src = ac.createMediaStreamSource(stream); const an = ac.createAnalyser(); an.fftSize = 2048; src.connect(an);
  const buf = new Float32Array(an.fftSize); const f0s = [];
  const iv = setInterval(() => {
    an.getFloatTimeDomainData(buf); let rms = 0; for (const v of buf) rms += v * v; rms = Math.sqrt(rms / buf.length);
    if (rms < 0.02) return;
    const sr = ac.sampleRate; let best = 0, bestC = 0;
    for (let lag = Math.floor(sr / 400); lag < Math.floor(sr / 75); lag++) { let c = 0; for (let i = 0; i < buf.length - lag; i += 2) c += buf[i] * buf[i + lag]; if (c > bestC) { bestC = c; best = lag; } }
    if (best) f0s.push(sr / best);
  }, 60);
  return {
    stop() {
      clearInterval(iv); stream.getTracks().forEach(t => t.stop()); ac.close();
      if (f0s.length < 8) return null;
      const st = f0s.map(f => 12 * Math.log2(f / 100)).sort((a, b) => a - b);
      return { rangeSt: st[Math.floor(st.length * 0.9)] - st[Math.floor(st.length * 0.1)] };
    },
  };
}
