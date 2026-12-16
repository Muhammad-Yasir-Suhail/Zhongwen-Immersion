// Pinyin: initials, finals, the full table of Mandarin syllables, tones and pronunciation tips (original text).
import { markSyllable } from '../pinyin.js';

export const INITIALS = [
  ['b', 'like b in "spy" — unaspirated, no puff of air', 'labial'], ['p', 'like p in "pie" — strong puff of air', 'labial'], ['m', 'm as in "me"', 'labial'], ['f', 'f as in "fun"', 'labial'],
  ['d', 'like t in "stop" — no puff', 'alveolar'], ['t', 't in "top" — strong puff', 'alveolar'], ['n', 'n as in "no"', 'alveolar'], ['l', 'l as in "love"', 'alveolar'],
  ['g', 'like k in "skip" — no puff', 'velar'], ['k', 'k in "kite" — strong puff', 'velar'], ['h', 'rougher than English h, like the Scottish "loch"', 'velar'],
  ['j', 'like "jee" with the tongue flat behind the lower teeth', 'palatal'], ['q', 'like "chee" with a puff, tongue behind the lower teeth', 'palatal'], ['x', 'between "s" and "sh", smiling, tongue low', 'palatal'],
  ['zh', 'like "j" in "jump" with the tongue curled back', 'retroflex'], ['ch', 'like "ch" in "church", tongue curled back, with a puff', 'retroflex'], ['sh', 'like "sh" with the tongue curled back', 'retroflex'], ['r', 'between English r and the s in "pleasure"', 'retroflex'],
  ['z', 'like "ds" in "kids"', 'dental'], ['c', 'like "ts" in "cats", with a puff', 'dental'], ['s', 's as in "sun"', 'dental'],
  ['y', 'y as in "yes" (written for i- syllables with no initial)', 'glide'], ['w', 'w as in "way" (written for u- syllables with no initial)', 'glide'],
];
export const FINALS = [
  ['a', 'ah as in "father"'], ['o', 'aw, lips rounded (only after b p m f w)'], ['e', 'a relaxed "uh" from the back of the throat'], ['i', 'ee as in "see" (after z c s zh ch sh r it is a buzzing continuation of the consonant)'], ['u', 'oo as in "moon"'], ['ü', 'say "ee" with rounded lips; written u after j q x y'],
  ['ai', 'eye'], ['ei', 'ay as in "day"'], ['ao', 'ow as in "cow"'], ['ou', 'oh as in "go"'],
  ['an', 'an with an open a'], ['en', 'un as in "under" + n'], ['ang', 'ahng'], ['eng', 'uhng'], ['ong', 'oong, lips rounded'], ['er', 'ar as in American "are"'],
  ['ia', 'ya'], ['ie', 'yeh'], ['iao', 'yow'], ['iu', 'yo (iou)'], ['ian', 'yen — the a sounds like e'], ['in', 'een'], ['iang', 'yahng'], ['ing', 'eeng'], ['iong', 'yoong'],
  ['ua', 'wa'], ['uo', 'waw'], ['uai', 'why'], ['ui', 'way (uei)'], ['uan', 'wan'], ['un', 'wun (uen)'], ['uang', 'wahng'],
  ['üe', 'ü + eh; written ue after j q x y'], ['üan', 'ü + en; written uan after j q x y'], ['ün', 'ü + n; written un after j q x y'],
];
// every syllable of Mandarin, by initial
const T = {
  '': 'a o e ai ei ao ou an en ang eng er',
  b: 'a o ai ei ao an en ang eng i ie iao ian in ing u', p: 'a o ai ei ao ou an en ang eng i ie iao ian in ing u', m: 'a o e ai ei ao ou an en ang eng i ie iao iu ian in ing u', f: 'a o ei ou an en ang eng u',
  d: 'a e ai ei ao ou an en ang eng ong i ia ie iao iu ian ing u uo ui uan un', t: 'a e ai ao ou an ang eng ong i ie iao ian ing u uo ui uan un',
  n: 'a e ai ei ao ou an en ang eng ong i ie iao iu ian in iang ing u uo uan ü üe', l: 'a o e ai ei ao ou an ang eng ong i ia ie iao iu ian in iang ing u uo uan un ü üe',
  g: 'a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang', k: 'a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang', h: 'a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang',
  j: 'i ia ie iao iu ian in iang ing iong u ue uan un', q: 'i ia ie iao iu ian in iang ing iong u ue uan un', x: 'i ia ie iao iu ian in iang ing iong u ue uan un',
  zh: 'a e i ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang', ch: 'a e i ai ao ou an en ang eng ong u ua uo uai ui uan un uang', sh: 'a e i ai ei ao ou an en ang eng u ua uo uai ui uan un uang', r: 'e i ao ou an en ang eng ong u ua uo ui uan un',
  z: 'a e i ai ei ao ou an en ang eng ong u uo ui uan un', c: 'a e i ai ao ou an en ang eng ong u uo ui uan un', s: 'a e i ai ao ou an en ang eng ong u uo ui uan un',
  y: 'a e ao ou an i in ang ing ong u ue uan un', w: 'a o ai ei an en ang eng u',
};
export const TABLE = Object.entries(T).map(([ini, fs]) => [ini, fs.split(' ').map(f => ini + f)]);
export const SYLLABLES = TABLE.flatMap(([, list]) => list);
/** syllable + tone number → marked pinyin (ma, 3 → mǎ) */
export const withTone = (syl, t) => markSyllable(syl.replace(/ü/g, 'v') + t);

export const TONES = [
  [1, 'First tone', 'High and level, like holding a note: mā', '55', '¯'],
  [2, 'Second tone', 'Rising, like asking "what?": má', '35', 'ˊ'],
  [3, 'Third tone', 'Low dip — in speech mostly just low: mǎ', '214', 'ˇ'],
  [4, 'Fourth tone', 'Sharp falling, like a firm "No!": mà', '51', 'ˋ'],
  [5, 'Neutral tone', 'Short and light, no mark: ma (in 吗, 的, 了…)', '', ''],
];
// classic minimal set
export const MA = [['妈', 'mā', 'mother'], ['麻', 'má', 'hemp; numb'], ['马', 'mǎ', 'horse'], ['骂', 'mà', 'to scold'], ['吗', 'ma', 'question particle']];

// Tone-change rules (tone sandhi)
export const SANDHI = [
  ['3 + 3 → 2 + 3', 'Two third tones in a row: the first becomes a rising second tone. 你好 nǐ hǎo is said ní hǎo.', '你好', 'nǐ hǎo → ní hǎo'],
  ['不 bù before a 4th tone → bú', '不 is fourth tone, but before another fourth tone it rises: 不是 bú shì, 不对 bú duì.', '不是', 'bù shì → bú shì'],
  ['一 yī changes too', '一 is yī alone or at the end, yí before a 4th tone (一个 yí gè), and yì before tones 1–3 (一天 yì tiān).', '一个', 'yī gè → yí gè'],
  ['Half third tone', 'Before tones 1, 2 and 4, a third tone only goes low and does not rise again: 很忙 hěn máng is "low + rise".', '很忙', 'hěn máng'],
];

// Memory hooks for tricky pinyin spellings (original)
export const HINTS = {
  zh: 'Curl the tongue tip back: zh/ch/sh/r are the "curly four".', ch: 'Curl the tongue back and add a puff of air.', sh: 'Curl the tongue back: a deeper "sh".',
  j: 'j q x always come before i or ü — the tongue stays flat and smiling.', q: 'q is not "kw": it sounds like "ch" in "cheese".', x: 'x sounds like "sh" said while smiling.',
  c: 'c sounds like "ts" in "cats".', z: 'z sounds like "ds" in "beds".', r: 'Pinyin r is softer than English r, almost like the s in "measure".',
  ü: 'After j q x y the dots of ü are dropped: ju, qu, xu, yu are all ü sounds.', e: 'Pinyin e is not English e: it is a relaxed "uh".',
  p: 'p t k c q ch have a strong puff of air; b d g z j zh have none — that is the real difference, not voicing.',
};
