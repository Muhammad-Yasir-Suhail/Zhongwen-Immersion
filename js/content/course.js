// The course path. Three kinds of lessons:
//  • talk  — short phrase lessons ("Start talking"): learn → say it → use it in a conversation
//  • scene — the 14 real-life situations (content in scenes.js), same lesson flow
//  • pics  — picture vocabulary from photos of China: picture choice → say it → swipe review
// Photos are English-Wikipedia article titles; js/photos.js fetches each article's free-licence lead photo.
// Phrase fields: j = Chinese, r = pinyin (optional, made automatically when missing), e = English, u = Urdu,
// s = part the learner already knows (shown dark on the "Say it" screen; the rest is what they say), p = photo.
import { SCENES } from './scenes.js';

const TALK = [
  { id: 'hello', title: 'Say hello and thank you', jp: '你好', photo: 'Beihai Park',
    intro: 'The words you will use every single day.',
    phrases: [
      { j: '你好！', e: 'Hello!', u: 'ہیلو، آداب۔' },
      { j: '您好！', e: 'Hello! (polite, to older people)', u: 'آداب! (احترام کے ساتھ)' },
      { j: '早上好！', e: 'Good morning!', u: 'صبح بخیر۔', s: '早上' },
      { j: '谢谢你！', e: 'Thank you!', u: 'آپ کا شکریہ!', s: '谢谢' },
      { j: '不客气。', e: "You're welcome.", u: 'کوئی بات نہیں۔' },
      { j: '再见！', e: 'Goodbye!', u: 'خدا حافظ۔' },
    ],
    tasks: [['Say hello politely', '您好'], ['Thank them', '谢谢']],
    dialogue: [
      ['A', '你好！', 'Hello!'],
      ['B', '您好！', 'Hello!', 'Say hello back politely'],
      ['A', '这是给你的。', 'This is for you.'],
      ['B', '谢谢你！', 'Thank you!', 'Thank them'],
      ['A', '不客气。', "You're welcome."],
    ], partner: 'Neighbour' },
  { id: 'introduce', title: 'Introduce yourself', jp: '自我介绍', photo: 'Teahouse',
    intro: 'Your name, where you are from, and what you do.',
    phrases: [
      { j: '我叫阿里。', e: 'My name is Ali.', u: 'میرا نام علی ہے۔', s: '我叫' },
      { j: '我是巴基斯坦人。', e: "I'm Pakistani.", u: 'میں پاکستانی ہوں۔', s: '我是' },
      { j: '我是学生。', e: "I'm a student.", u: 'میں طالب علم ہوں۔', s: '我是' },
      { j: '你叫什么名字？', e: "What's your name?", u: 'آپ کا نام کیا ہے؟', s: '你叫' },
      { j: '认识你很高兴。', e: 'Nice to meet you.', u: 'آپ سے مل کر خوشی ہوئی۔', s: '认识你' },
      { j: '你是哪国人？', e: 'Which country are you from?', u: 'آپ کس ملک سے ہیں؟' },
    ],
    tip: { text: 'To say your nationality, add 人 (person) to the country:', ex: '我是中国人。', en: "I'm Chinese." },
    tasks: [['Say your name', '我叫'], ['Say where you are from', '人'], ['Say it is nice to meet them', '认识你很高兴']],
    dialogue: [
      ['A', '你好，我叫李华。你叫什么名字？', "Hello, I'm Li Hua. What's your name?"],
      ['B', '我叫阿里。', 'My name is Ali.', 'Tell them your name'],
      ['A', '你是哪国人？', 'Which country are you from?'],
      ['B', '我是巴基斯坦人。', "I'm Pakistani.", 'Say where you are from'],
      ['A', '认识你很高兴！', 'Nice to meet you!'],
      ['B', '认识你很高兴。', 'Nice to meet you too.', 'Say it is nice to meet them'],
    ], partner: 'Language partner', mine: { pattern: '我叫', en: 'Use 我叫… with the name you like to be called.' } },
  { id: 'understand', title: "When you don't understand", jp: '听不懂', photo: 'Hutong',
    intro: 'Ask people to slow down, repeat, or explain a word.',
    phrases: [
      { j: '我明白了。', e: 'I understand.', u: 'میں سمجھ گیا۔' },
      { j: '我听不懂。', e: "I don't understand (what I hear).", u: 'میں سن کر نہیں سمجھا۔' },
      { j: '请再说一遍。', e: 'Please say it again.', u: 'براہ کرم دوبارہ کہیں۔', s: '请' },
      { j: '请说慢一点儿。', e: 'Please speak more slowly.', u: 'براہ کرم آہستہ بولیں۔', s: '请' },
      { j: '这个用汉语怎么说？', e: 'How do you say this in Chinese?', u: 'اسے چینی میں کیا کہتے ہیں؟', s: '这个' },
      { j: '你会说英语吗？', e: 'Do you speak English?', u: 'کیا آپ انگریزی بولتے ہیں؟' },
    ],
    tip: { text: 'To say which word you do not know, put it before 是什么意思:', ex: '"便宜"是什么意思？', en: 'What does "pianyi" mean?' },
    tasks: [['Ask them to say it again', '再说一遍'], ['Say that you understood', '明白']],
    dialogue: [
      ['A', '请在这儿写你的名字。', 'Please write your name here.'],
      ['B', '对不起，请再说一遍。', 'Sorry, please say it again.', 'Ask them to say it again'],
      ['A', '在这儿，写名字。', 'Here — write your name.'],
      ['B', '我明白了。', 'I understand.', 'Say you understand'],
    ], partner: 'Receptionist', mine: { pattern: '是什么意思', en: 'Use …是什么意思 to ask what a word means.' } },
  { id: 'numbers', title: 'Numbers and money', jp: '多少钱', photo: 'Renminbi',
    intro: 'Count, ask prices and pay at a market stall.',
    phrases: [
      { j: '一、二、三、四、五。', e: 'One, two, three, four, five.', u: 'ایک، دو، تین، چار، پانچ۔' },
      { j: '六、七、八、九、十。', e: 'Six, seven, eight, nine, ten.', u: 'چھ، سات، آٹھ، نو، دس۔' },
      { j: '这个多少钱？', e: 'How much is this?', u: 'یہ کتنے کا ہے؟', s: '这个' },
      { j: '十五块。', e: 'Fifteen yuan.', u: 'پندرہ یوان۔' },
      { j: '太贵了！', e: "That's too expensive!", u: 'بہت مہنگا ہے!' },
      { j: '我要两个。', e: "I'd like two.", u: 'مجھے دو چاہئیں۔', s: '我要' },
    ],
    tip: { text: 'Before a measure word, "two" is 两, not 二:', ex: '两个苹果', en: 'two apples' },
    tasks: [['Ask how much it is', '多少钱'], ['Say how many you want', '我要']],
    dialogue: [
      ['A', '你好，要什么？', 'Hello, what would you like?'],
      ['B', '这个多少钱？', 'How much is this?', 'Ask the price'],
      ['A', '一个五块。', 'Five yuan each.'],
      ['B', '我要两个。', "I'd like two.", 'Say you want two'],
      ['A', '好，一共十块。', 'OK, ten yuan altogether.'],
    ], partner: 'Fruit seller' },
  { id: 'family', title: 'Talking about family', jp: '我的家', photo: 'Chinese family',
    intro: 'Say who is in your family and ask about theirs.',
    phrases: [
      { j: '你家有几口人？', e: 'How many people are in your family?', u: 'آپ کے گھر میں کتنے افراد ہیں؟' },
      { j: '我家有五口人。', e: 'There are five people in my family.', u: 'ہمارے گھر میں پانچ افراد ہیں۔', s: '我家' },
      { j: '爸爸、妈妈、哥哥、妹妹和我。', e: 'Dad, mum, older brother, younger sister and me.', u: 'ابو، امی، بڑا بھائی، چھوٹی بہن اور میں۔' },
      { j: '我有一个姐姐。', e: 'I have an older sister.', u: 'میری ایک بڑی بہن ہے۔', s: '我有' },
      { j: '你结婚了吗？', e: 'Are you married?', u: 'کیا آپ شادی شدہ ہیں؟' },
      { j: '我有两个孩子。', e: 'I have two children.', u: 'میرے دو بچے ہیں۔', s: '我有' },
    ],
    tasks: [['Say how many people are in your family', '口人'], ['Say who you have', '我有']],
    dialogue: [
      ['A', '你家有几口人？', 'How many people are in your family?'],
      ['B', '我家有五口人。', 'There are five people in my family.', 'Say how many'],
      ['A', '你有兄弟姐妹吗？', 'Do you have brothers and sisters?'],
      ['B', '我有一个哥哥和一个妹妹。', 'I have an older brother and a younger sister.', 'Say who you have'],
      ['A', '真好！', 'How nice!'],
    ], partner: 'Classmate' },
  { id: 'table', title: 'At the table', jp: '吃饭', photo: 'Chinese cuisine',
    intro: 'Before, during and after a meal with friends.',
    phrases: [
      { j: '我饿了。', e: "I'm hungry.", u: 'مجھے بھوک لگی ہے۔' },
      { j: '请慢用。', e: 'Enjoy your meal.', u: 'آرام سے کھائیے۔' },
      { j: '太好吃了！', e: "It's delicious!", u: 'بہت مزیدار ہے!' },
      { j: '我吃饱了。', e: "I'm full.", u: 'میرا پیٹ بھر گیا۔' },
      { j: '我不能吃辣的。', e: "I can't eat spicy food.", u: 'میں تیز مرچ والا نہیں کھا سکتا۔', s: '我' },
      { j: '谢谢你的招待。', e: 'Thank you for having me.', u: 'آپ کی مہمان نوازی کا شکریہ۔', s: '谢谢' },
    ],
    tasks: [['Say it is delicious', '好吃'], ["Say you're full", '吃饱了'], ['Thank them for the meal', '谢谢']],
    dialogue: [
      ['A', '来，多吃点儿！', 'Come on, eat more!'],
      ['B', '谢谢！太好吃了！', "Thanks! It's delicious!", 'Say it is delicious'],
      ['A', '再吃一点儿吧。', 'Have a little more.'],
      ['B', '我吃饱了，谢谢你的招待。', "I'm full, thank you for having me.", "Say you're full and thank them"],
    ], partner: "Friend's mother" },
];

// Picture vocabulary: [Chinese, pinyin, pinyin, English, Urdu, photo]
const PICS = [
  { id: 'food', title: "Food you'll want to order", jp: '美食', photo: 'Jiaozi', words: [
    ['饺子', 'jiǎozi', 'jiǎozi', 'dumplings', 'ڈمپلنگ (پکوڑی)', 'Jiaozi'],
    ['包子', 'bāozi', 'bāozi', 'steamed bun', 'بھاپ میں پکا بن', 'Baozi'],
    ['烤鸭', 'kǎoyā', 'kǎoyā', 'roast duck', 'بھنی ہوئی بطخ', 'Peking duck'],
    ['火锅', 'huǒguō', 'huǒguō', 'hot pot', 'ہاٹ پاٹ', 'Hot pot'],
    ['豆腐', 'dòufu', 'dòufu', 'tofu', 'ٹوفو', 'Mapo tofu'],
    ['炒饭', 'chǎofàn', 'chǎofàn', 'fried rice', 'فرائیڈ رائس', 'Fried rice'],
    ['面条', 'miàntiáo', 'miàntiáo', 'noodles', 'نوڈلز', 'Lanzhou beef noodles'],
    ['奶茶', 'nǎichá', 'nǎichá', 'milk tea', 'دودھ والی چائے', 'Bubble tea'],
    ['月饼', 'yuèbing', 'yuèbing', 'mooncake', 'مون کیک', 'Mooncake'],
    ['粽子', 'zòngzi', 'zòngzi', 'sticky-rice parcel', 'پتوں میں لپٹے چاول', 'Zongzi'] ] },
  { id: 'town', title: 'Around town', jp: '城市', photo: 'Wangfujing', words: [
    ['火车站', 'huǒchēzhàn', 'huǒchēzhàn', 'train station', 'ریلوے اسٹیشن', 'Beijing South railway station'],
    ['公园', 'gōngyuán', 'gōngyuán', 'park', 'پارک', 'Beihai Park'],
    ['寺庙', 'sìmiào', 'sìmiào', 'temple', 'مندر', 'Yonghe Temple'],
    ['超市', 'chāoshì', 'chāoshì', 'supermarket', 'سپر مارکیٹ', 'Supermarket'],
    ['胡同', 'hútòng', 'hútòng', 'old alley', 'پرانی گلی', 'Hutong'],
    ['茶馆', 'cháguǎn', 'cháguǎn', 'teahouse', 'چائے خانہ', 'Teahouse'],
    ['夜市', 'yèshì', 'yèshì', 'night market', 'رات کا بازار', 'Night market'],
    ['广场', 'guǎngchǎng', 'guǎngchǎng', 'square', 'چوک', 'Tiananmen Square'],
    ['银行', 'yínháng', 'yínháng', 'bank', 'بینک', 'Bank of China'],
    ['医院', 'yīyuàn', 'yīyuàn', 'hospital', 'ہسپتال', 'Peking Union Medical College Hospital'] ] },
  { id: 'transport', title: 'Getting around', jp: '交通', photo: 'China Railway High-speed', words: [
    ['地铁', 'dìtiě', 'dìtiě', 'subway', 'میٹرو', 'Beijing Subway'],
    ['高铁', 'gāotiě', 'gāotiě', 'high-speed train', 'تیز رفتار ٹرین', 'China Railway High-speed'],
    ['公交车', 'gōngjiāochē', 'gōngjiāochē', 'bus', 'بس', 'Bus'],
    ['出租车', 'chūzūchē', 'chūzūchē', 'taxi', 'ٹیکسی', 'Taxi'],
    ['自行车', 'zìxíngchē', 'zìxíngchē', 'bicycle', 'سائیکل', 'Flying Pigeon'],
    ['飞机场', 'fēijīchǎng', 'fēijīchǎng', 'airport', 'ہوائی اڈہ', 'Beijing Daxing International Airport'],
    ['船', 'chuán', 'chuán', 'boat', 'کشتی', 'Junk (ship)'],
    ['桥', 'qiáo', 'qiáo', 'bridge', 'پل', 'Lugou Bridge'] ] },
  { id: 'house', title: 'In a Chinese home', jp: '家里', photo: 'Siheyuan', words: [
    ['筷子', 'kuàizi', 'kuàizi', 'chopsticks', 'کھانے کی تیلیاں', 'Chopsticks'],
    ['茶壶', 'cháhú', 'cháhú', 'teapot', 'چائے دانی', 'Yixing clay teapot'],
    ['碗', 'wǎn', 'wǎn', 'bowl', 'پیالہ', 'Bowl'],
    ['炒锅', 'chǎoguō', 'chǎoguō', 'wok', 'کڑاہی', 'Wok'],
    ['四合院', 'sìhéyuàn', 'sìhéyuàn', 'courtyard house', 'صحن والا گھر', 'Siheyuan'],
    ['灯笼', 'dēnglong', 'dēnglong', 'lantern', 'لالٹین', 'Paper lantern'],
    ['麻将', 'májiàng', 'májiàng', 'mahjong', 'ماہ جونگ کھیل', 'Mahjong'],
    ['扇子', 'shànzi', 'shànzi', 'fan', 'پنکھا', 'Hand fan'] ] },
  { id: 'nature', title: 'Nature and animals', jp: '自然', photo: 'Li River', words: [
    ['熊猫', 'xióngmāo', 'xióngmāo', 'panda', 'پانڈا', 'Giant panda'],
    ['长城', 'Chángchéng', 'Chángchéng', 'the Great Wall', 'دیوارِ چین', 'Great Wall of China'],
    ['长江', 'Cháng Jiāng', 'Cháng Jiāng', 'the Yangtze River', 'دریائے یانگسی', 'Yangtze'],
    ['竹子', 'zhúzi', 'zhúzi', 'bamboo', 'بانس', 'Bamboo'],
    ['荷花', 'héhuā', 'héhuā', 'lotus', 'کنول کا پھول', 'Nelumbo nucifera'],
    ['梅花', 'méihuā', 'méihuā', 'plum blossom', 'آلو بخارے کے پھول', 'Prunus mume'],
    ['金鱼', 'jīnyú', 'jīnyú', 'goldfish', 'سنہری مچھلی', 'Goldfish'],
    ['山', 'shān', 'shān', 'mountain', 'پہاڑ', 'Mount Tai'],
    ['猫', 'māo', 'māo', 'cat', 'بلی', 'Cat'],
    ['狗', 'gǒu', 'gǒu', 'dog', 'کتا', 'Dog'] ] },
  { id: 'culture', title: 'Festivals and culture', jp: '文化', photo: 'Chinese New Year', words: [
    ['春节', 'Chūnjié', 'Chūnjié', 'Spring Festival', 'چینی نیا سال', 'Chinese New Year'],
    ['舞狮', 'wǔshī', 'wǔshī', 'lion dance', 'شیر رقص', 'Lion dance'],
    ['龙舟', 'lóngzhōu', 'lóngzhōu', 'dragon boat', 'ڈریگن کشتی', 'Dragon boat'],
    ['书法', 'shūfǎ', 'shūfǎ', 'calligraphy', 'خطاطی', 'Chinese calligraphy'],
    ['旗袍', 'qípáo', 'qípáo', 'qipao dress', 'چیپاؤ لباس', 'Cheongsam'],
    ['京剧', 'jīngjù', 'jīngjù', 'Peking opera', 'پیکنگ اوپیرا', 'Peking opera'],
    ['太极拳', 'tàijíquán', 'tàijíquán', 'tai chi', 'تائی چی ورزش', 'Tai chi'],
    ['剪纸', 'jiǎnzhǐ', 'jiǎnzhǐ', 'paper cutting', 'کاغذ کاٹنے کا فن', 'Chinese paper cutting'],
    ['故宫', 'Gùgōng', 'Gùgōng', 'the Forbidden City', 'شہرِ ممنوعہ', 'Forbidden City'],
    ['红包', 'hóngbāo', 'hóngbāo', 'red envelope', 'سرخ لفافہ (عیدی)', 'Red envelope'] ] },
];

// scene photos (shown on the situation tiles and lesson headers)
export const SCENE_PHOTO = { greetings: 'Beihai Park', intro: 'Teahouse', cafe: 'Bubble tea', restaurant: 'Jiaozi', market: 'Supermarket', shopping: 'Wangfujing',
  directions: 'Tiananmen Square', train: 'China Railway High-speed', hotel: 'Hotel', doctor: 'Peking Union Medical College Hospital', plans: 'Hot pot', work: 'Lujiazui',
  phone: 'Mobile phone', smalltalk: 'Temple of Heaven' };
export const SCENE_TAGS = { greetings: 'daily', intro: 'daily', cafe: 'food', restaurant: 'food', market: 'shopping', shopping: 'shopping', directions: 'travel',
  train: 'travel', hotel: 'travel', doctor: 'daily', plans: 'daily', work: 'work', phone: 'work', smalltalk: 'daily' };

const sceneLesson = s => ({ id: s.id, kind: 'scene', title: s.title, jp: s.jp, photo: SCENE_PHOTO[s.id], intro: s.intro, level: s.level, emoji: s.emoji,
  phrases: s.phrases.map(([j, e, u]) => ({ j, e, u })),
  dialogue: s.dialogue.map(([w, j, e]) => [w, j, e, w === 'B' ? e : '']),
  tasks: [], partner: s.partner, role: s.role });
const picLesson = p => ({ id: 'pic-' + p.id, kind: 'pics', title: p.title, jp: p.jp, photo: p.photo, intro: `${p.words.length} words with photos from China.`,
  phrases: p.words.map(([j, k, r, e, u, ph]) => ({ j, k, r, e, u, p: ph })) });

export const SECTIONS = [
  { id: 's1', title: 'Start talking', sub: 'Your first conversations', lessons: TALK.map(l => ({ ...l, kind: 'talk' })) },
  { id: 's2', title: 'Words around you', sub: 'Picture vocabulary from China', lessons: PICS.map(picLesson) },
  { id: 's3', title: 'Out and about', sub: 'Real-life situations', lessons: SCENES.map(sceneLesson) },
];
export const ALL_LESSONS = SECTIONS.flatMap(s => s.lessons.map(l => ({ ...l, section: s.id })));
export const lessonById = id => ALL_LESSONS.find(l => l.id === id);
export const PICTURE_WORDS = PICS.flatMap(p => p.words.map(([j, k, r, e, u, ph]) => ({ j, k, r, e, u, p: ph, set: p.id })));
