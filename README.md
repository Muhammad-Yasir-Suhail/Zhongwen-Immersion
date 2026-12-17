# Zhongwen Immersion

A self-contained Mandarin Chinese learning system that takes you from your first tone to HSK 7–9. It combines an Anki-style spaced-repetition engine, premade decks, a drama/YouTube immersion player, a full dictionary, a tone coach, and practice for reading, listening, speaking and writing. Pinyin appears over every character, coloured by tone.

<!-- top -->
<p align="center"><img src="docs/screenshots/01-welcome.jpg" alt="Zhongwen Immersion home page" width="860"></p>

<p align="center"><b><a href="https://zhongwen-immersion.vercel.app">🌐 Open the website</a></b> &nbsp;·&nbsp; <b><a href="dist/ZhongwenImmersion.apk">⬇ Download the Android app (APK)</a></b> &nbsp;·&nbsp; <a href="#running-it">Run the website</a> &nbsp;·&nbsp; <a href="#whats-inside">All features</a></p>

## Highlights

- **From zero to HSK 7–9:** about 16,500 premade flashcards (pinyin and tones, 2,970 characters, 10,969 HSK words, grammar, listening and shadowing) on an FSRS spaced-repetition engine that replaces Anki.
- **Chinese dramas, cartoons and all of YouTube** with tappable subtitles: tone-coloured pinyin over every character, an English line under it, and a dictionary on every tap.
- **14 real-life situations** (bubble-tea shop, market, trains, doctor…) with phrases, a model conversation, a speaking step and a roleplay.
- **Speaking:** shadowing with a score and a Tone Coach that plots your pitch against the target tones, with tone sandhi applied.
- **Simplified or traditional characters**, games, streaks, XP and a weekly league, with Xiao Hu the fox as your guide.
- **A character widget for Android** that shows a new hanzi every time you unlock your phone.
- **Every video has subtitles.** The app uses the channel's Chinese subtitles, YouTube's automatic ones, or YouTube's auto-translation into Chinese, and hides videos that have no subtitles at all.
- **No account and no sign-in.** YouTube plays through youtube-nocookie.com and the app sends no cookies. Your progress stays on your own device.
- **Free, and works offline** (except YouTube and the optional AI features).

## Screenshots

| | |
|---|---|
| <img src="docs/screenshots/02-home.jpg" alt="Home: your daily goal, quests and league"><br>**Home: your daily goal, quests and league** | <img src="docs/screenshots/04-course.jpg" alt="The course: short lessons in order"><br>**The course: short lessons in order** |
| <img src="docs/screenshots/06-situation.jpg" alt="Real-life situations with audio"><br>**Real-life situations with audio** | <img src="docs/screenshots/14-video-subtitles.jpg" alt="Chinese YouTube with tappable subtitles (tone-coloured pinyin)"><br>**Chinese YouTube with tappable subtitles (tone-coloured pinyin)** |
| <img src="docs/screenshots/07-script.jpg" alt="Pinyin & tones"><br>**Pinyin & tones** | <img src="docs/screenshots/08-characters.jpg" alt="Hanzi by level"><br>**Hanzi by level** |
| <img src="docs/screenshots/09-grammar.jpg" alt="Grammar with examples"><br>**Grammar with examples** | <img src="docs/screenshots/10-flashcards.jpg" alt="Flashcard decks (FSRS spaced repetition)"><br>**Flashcard decks (FSRS spaced repetition)** |
| <img src="docs/screenshots/11-games.jpg" alt="Games"><br>**Games** | <img src="docs/screenshots/12-speaking.jpg" alt="Speaking and shadowing"><br>**Speaking and shadowing** |

**On a phone** (the same app, also as the Android APK):

<p align="center"><img src="docs/screenshots/20-phone-home.jpg" alt="Home on a phone" width="200"> <img src="docs/screenshots/21-phone-situation.jpg" alt="A situation on a phone" width="200"> <img src="docs/screenshots/22-phone-video.jpg" alt="A video with subtitles on a phone" width="200"> <img src="docs/screenshots/23-phone-flashcards.jpg" alt="Flashcards on a phone" width="200"></p>

<sub>Video thumbnails and frames are blurred in these screenshots; they belong to their channels.</sub>
<!-- /top -->

## Running it

**Hosted version:** https://zhongwen-immersion.vercel.app works in any browser with nothing to install. On the hosted site YouTube doesn't let the app read subtitles, so videos show YouTube's own captions in the player; tappable subtitles need the Android app or the version below that runs on your computer.

Requires [Node.js](https://nodejs.org) (any recent version). No install step and no internet needed after setup (except for YouTube and AI).

- **Windows:** double-click `start.bat`
- **Any OS:** `node tools/serve.mjs 8652` then open http://localhost:8652

The first visit shows a short introduction and a two-minute setup (your goal, level and daily goal). After that the app builds your decks (about 16,500 cards), which takes 10–30 seconds. The introduction stays available under **About this app**.

Use **Chrome or Edge**. They give the best Chinese text-to-speech, and their speech recognition is used for the speaking exercises and the Tone Coach.

## Android app

`dist/ZhongwenImmersion.apk` is the whole app for Android 8 or newer, working offline. It installs next to the Japanese app (its own package, `com.zhongwen.immersion`) and adds a **hanzi widget**.

**Installing:** copy the APK to your phone and open it. Android will ask you to allow installing apps from that source (for example from Files or Chrome). The first launch builds the decks, which takes about a minute.

**If the phone blocks the APK** (Samsung *Auto Blocker*, or Google Play Protect saying it is from an unknown developer): those protections only allow apps from Google Play or the Galaxy Store, so a downloaded APK can't get past them. Install the website as an app instead. Open https://zhongwen-immersion.vercel.app in Chrome on the phone and tap **📲 Install app** (or Chrome menu ⋮ → *Add to Home screen* → *Install*). It gets its own icon, opens full-screen and works offline. On iPhone, use Safari: Share → *Add to Home Screen*. If you still want the APK, the phone's owner can turn Auto Blocker off for a moment in *Settings → Security and privacy → Auto Blocker*, install it, then turn it back on.

**Hanzi widget:** long-press the home screen → Widgets → Zhongwen Immersion → **Hanzi card**. You can also open the app's Settings → *Hanzi widget & lock screen*.

- Choose the level: HSK 1–6 or HSK 7–9. Characters come in order of frequency, and the widget remembers where you are.
- It shows the character, its pinyin, the traditional form (when different), its meaning and an easy example word.
- 🔊 speaks the character and the word. ▶| moves to the next one. Tapping the character opens its page in the app.
- **Next character every time you unlock** (on by default), a lock-screen card with 🔊 Listen and Next, and optionally the character drawn as your lock-screen wallpaper.
- For the voice, the phone needs a Chinese text-to-speech voice: Settings → System → Languages → Text-to-speech → Speech Services by Google → install Chinese (Mandarin).

**Differences from the desktop version:** voice uses Android's text-to-speech; speech recognition uses the phone's recogniser; backups are saved through Android's "Save as" screen; YouTube's own Chinese captions are read when the video plays and turned into tappable subtitles; AI requests go straight from the phone (a model on your PC works through its network address, e.g. `http://192.168.1.20:11434/v1`).

**Building the APK** (Windows):

```
powershell -ExecutionPolicy Bypass -File android\build-apk.ps1
```

- **Requirements:** JDK 17 (in `%USERPROFILE%\.jdks`), the Android SDK (platform 34 and build-tools 34) and Gradle 8.7 (in `%USERPROFILE%\.gradle-dist`).
- **What the script does:** it regenerates the widget data (`tools/build-widget-data.mjs`), copies the web app into the APK, and signs it with the key in `android/keystore/`.
- **The signing key:** created the first time the script runs. Back it up and keep it private: updates installed over the app must be signed with the same key.

## What's inside

| Area | Features |
|---|---|
| **SRS (Anki replacement)** | FSRS-5 scheduler, decks and subdecks, deck option presets, custom study, filtered decks, card browser with Anki search syntax, editable note types (cloze, type-in, pinyin and TTS filters), images, flags, suspend, bury, undo, CSV import/export, backup/restore, statistics |
| **Premade decks** | Pinyin & tones (listen-and-type); 2,970 characters HSK 1 – 7–9 (meaning/pinyin + handwriting); 10,969 HSK words (recognition, listening, production); 155 grammar points; listening and shadowing sentences. New cards arrive in curriculum order. |
| **Pinyin & Tones** | Full syllable chart with all four tones, initials and finals, tone quiz, tone pairs, listen-and-type, tone sandhi rules |
| **Hanzi** | Explorer by HSK level, stroke animation, components and origin, traditional form, words, example sentences, handwriting practice |
| **Vocabulary / Grammar** | HSK lists with status and quizzes; grammar reference with explanations and audio examples (English and Urdu) |
| **Reading** | Graded passages HSK 1–9 with questions, sentence reading, a reader for any pasted text or .txt/.srt file, read-aloud, unknown-word highlighting |
| **Listening** | Dictation, comprehension, minimal pairs (tones, zh/z, aspiration, -n/-ng), speed control |
| **Speaking** | Shadowing with recording and a score, conversation prompts with model answers, Mandarin pronunciation guide |
| **Tone Coach** | Records you and plots your pitch against the target tone contours syllable by syllable, with tone sandhi applied (3+3, 不, 一). All 20 tone pairs, comparison with native clips, mouth-placement tips. |
| **Writing** | Character handwriting with stroke-by-stroke checking, translation drills, journal with pinyin preview |
| **Dramas & Video** | Live feeds of Chinese dramas, cartoons, variety, travel, C-pop and learner videos (easy / medium / hard), Shorts, and a full **Chinese YouTube** section. YouTube's Chinese captions become lyric-style subtitles: tone-coloured pinyin above each word, the characters, a short meaning below, and the English line. Click any word to look it up. |
| **Subtitle player** | Local video/audio or YouTube with your own Chinese subtitles (.srt/.ass/.vtt), blur/hide modes, auto-pause, line loop, sentence mining with screenshot and audio |
| **Dictionary** | CC-CEDICT (125,582 entries): search in English, pinyin (with or without tone numbers) or characters, sentence breakdown, character panel, example sentences |
| **HSK tests** | Mock tests HSK 1–9 (listening, reading, writing: pinyin, characters, fill-in, grammar, reading, listening) with scaled scores and practice per section |
| **Real-life situations** | 14 everyday scenes (greetings, introductions, café, restaurant, market, shopping, directions, trains, hotel, doctor, plans, work, phone, small talk) with key phrases in English and Urdu, a model conversation, a quiz, a speaking step and a roleplay |
| **Games** | Match pairs, Ear training, Measure-word pop (real sentences with a missing measure word) and Hanzi rush, for every HSK level. Mistakes feed Weak Spots. |
| **Streaks, XP & league** | XP, levels, daily goal ring, streak with freezes, daily quests, badges and a weekly league against your own past weeks |
| **Progress & Weak Spots** | Every missed word, grammar point and character is tracked, pulled back into reviews and collected in the `⚠ Weak Spots` deck. Readiness score per HSK level. |
| **My Material** | Paste text or upload .txt, .pdf, .eml, .srt, .vtt, .html or .md. Extracts HSK vocabulary and grammar, breaks down sentences and builds drills; with AI also summaries, translations and a roleplay. |
| **Simulators** | Voice roleplays: job interview, visa interview, study interview, clinic visit, business pitch, HSKK/OPI-style speaking test, or one built from your own material. The examiner interrupts, reacts to silence, and grades fillers and pace (syllables per minute). |
| **Look & feel** | Card-based design with Xiao Hu the fox as a guide, light and dark mode, a bottom tab bar on phones. Settings for simplified or traditional characters and for tone colours (pinyin only, pinyin and characters, or off). |

**AI features (optional):** choose any AI under **Settings → AI**: Anthropic (Claude), OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, or a local model (Ollama, LM Studio, any OpenAI-compatible server). Everything else works without it. Keys are stored only in your browser and sent only to the provider you choose.

## Your data

Everything is stored in your browser (IndexedDB) on this computer. Use **Settings → Export backup** regularly, since clearing browser data erases your progress.

## Rebuilding the data (optional)

The `data/` folder is already built. To refresh it from the upstream sources:

```
node tools/fetch-data.mjs
node --max-old-space-size=6000 tools/build-data.mjs
```

`build-data.mjs` finishes by running `tools/build-s2t.mjs`, which picks the usual traditional form of each character from CC-CEDICT usage and orders each character's meanings by its most common reading.

## Limitations

- **Tones:** the Tone Coach measures pitch from your recording. It cannot see your mouth, so mouth placement is given as tips.
- **Speech recognition:** uses the browser's online service (Chrome/Edge only).
- **Traditional characters:** converted character by character with common-word exceptions, so a few rare words may use the wrong variant. Dictionary data and decks are built on simplified Chinese.
- **YouTube:** live feeds need the local server (`start.bat`) or the Android app. When a video has no Chinese subtitles, YouTube's auto-translation is used; videos with no subtitles in any language are hidden. Auto-translation can be refused for a while when YouTube or Google are busy, and the app then tries again by itself.
- **HSK levels and mock tests:** HSK 3.0 word lists; mock tests are a practice approximation, not official papers.
- **Text-to-speech:** quality depends on the Chinese voices installed in your system or browser.

## Licences of bundled data

- Dictionary: CC-CEDICT, CC BY-SA 4.0 (via the `cc-cedict` npm package)
- HSK vocabulary: complete-hsk-vocabulary, MIT
- Character data and stroke order: Make Me a Hanzi and Hanzi Writer data, Arphic Public License
- Example sentences: Tatoeba, CC BY 2.0 FR
- pdf.js: Apache 2.0
- Anthropic TypeScript SDK: MIT

The grammar explanations, reading passages, scenes and prompts are original to this project.
