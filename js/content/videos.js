// Chinese video library, played through YouTube's embedded player. Nothing is downloaded or re-hosted.
// Instead of a fixed list of video IDs, every genre is a set of YouTube searches that the library reads
// live (see genreFeed in yt.js), so it always shows current, available videos. Learners can add their
// own favourite videos and channels from the library ("Add a video").
// [genre id, English name, emoji]
export const GENRES = [['drama', 'Dramas', '🎭'], ['cartoon', 'Cartoons & animation', '🐼'], ['variety', 'Variety & talk shows', '📺'], ['travel', 'Travel & vlogs', '🧳'], ['music', 'C-pop & songs', '🎵'], ['learner', 'For learners', '🌱']];
export const LEVELS = [['easy', 'Easy', 1], ['medium', 'Medium', 2], ['hard', 'Hard', 3]];

// Hand-picked videos: [youtube id, genre, level, minutes, channel, title, English description, captions]
// Empty by default — the library is built from the live searches below plus the videos you add.
const V = [];
export const VIDEOS = V.map(([id, genre, level, min, channel, title, en, cc]) => ({ id, genre, level, min, channel, title, en, cc }));

// Official channels you trust: [channel id, name, genre, level]. Added from the app ("Follow channel")
// are kept in your own data; this built-in list starts empty so no unverified IDs are shipped.
export const CHANNELS = [].map(([id, name, genre, level]) => ({ id, name, genre, level }));

// Live searches per genre and level (Mandarin titles only; Japanese/Korean titles are filtered out).
export const GENRE_QUERIES = {
  drama: { easy: ['中文短剧 简单', '儿童剧 中文'], medium: ['电视剧 第1集 官方', '偶像剧 第一集', '台剧 第1集'], hard: ['古装剧 第1集 官方', '悬疑剧 第1集', '都市剧 第1集 官方'] },
  cartoon: { easy: ['小猪佩奇 中文版', '中文儿歌 动画', '熊出没 官方'], medium: ['中文动画 第1集', '喜羊羊与灰太狼 第1集'], hard: ['国漫 第1集 官方', '中国动画 电影'] },
  variety: { easy: ['中文 采访 街头'], medium: ['综艺 官方 中文', '脱口秀 中文'], hard: ['相声 郭德纲', '圆桌派', '奇葩说'] },
  travel: { easy: ['慢速中文 vlog'], medium: ['vlog 日常 中文', '中国 旅行 vlog', '台北 vlog'], hard: ['纪录片 中国', '舌尖上的中国'] },
  music: { easy: ['中文儿歌', '慢歌 中文 歌词'], medium: ['华语 MV 官方', '中文歌 歌词 动态', '周杰伦 MV'], hard: ['中国风 歌曲 MV', '说唱 中文 MV'] },
  learner: { easy: ['comprehensible input chinese beginner', '慢速中文 初级', 'learn chinese story beginner'], medium: ['Mandarin Corner', 'slow chinese podcast', '中文 听力 中级'], hard: ['中文 听力 高级', 'TED 中文 演讲'] },
};
export const thumb = id => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
