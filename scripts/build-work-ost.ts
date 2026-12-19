import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, SongCategory, SongLanguage, WorkType } from '../shared/types';
import { parseReleaseYear } from './catalog-utils';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');
const CACHE_FILE = path.resolve(process.cwd(), 'scripts', '.cache', 'work-ost-cache.json');

interface WorkOstSeed {
  language: SongLanguage;
  country: 'jp' | 'hk' | 'tw' | 'us';
  searchTerm: string;
  workTitleZh: string;
  workTitleJa?: string | null;
  workType: Exclude<WorkType, null>;
  category: SongCategory;
  labelHint?: string; // e.g. '經典 BGM' / '主題曲'
}

// Exclusive workOnly: true OSTs, BGMs, and iconic themes (only appear in 猜作品名, never in normal song guessing!)
const WORK_OST_SEEDS: WorkOstSeed[] = [
  // === 🇯🇵 動漫 / 吉卜力 / 日劇 經典 BGM & OST ===
  { language: 'ja', country: 'jp', searchTerm: '久石譲 あの夏へ 千と千尋の神隠し', workTitleZh: '神隱少女', workTitleJa: '千と千尋の神隠し', workType: 'movie', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '久石譲 人生のメリーゴーランド', workTitleZh: '霍爾的移動城堡', workTitleJa: 'ハウルの動く城', workType: 'movie', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '久石譲 となりのトトロ', workTitleZh: '龍貓', workTitleJa: 'となりのトトロ', workType: 'movie', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '久石譲 風のとおり道', workTitleZh: '龍貓', workTitleJa: 'となりのトトロ', workType: 'movie', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '井上あずみ 君をのせて', workTitleZh: '天空之城', workTitleJa: '天空の城ラピュタ', workType: 'movie', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '久石譲 海の見える街 魔女の宅急便', workTitleZh: '魔女宅急便', workTitleJa: '魔女の宅急便', workType: 'movie', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '久石譲 アシタカせっ記 もののけ姫', workTitleZh: '魔法公主', workTitleJa: 'もののけ姫', workType: 'movie', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '大野克夫 名探偵コナン メインテーマ', workTitleZh: '名偵探柯南', workTitleJa: '名探偵コナン', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '澤野弘之 Attack on Titan', workTitleZh: '進擊的巨人', workTitleJa: '進撃の巨人', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '澤野弘之 YouSeeBIGGIRL', workTitleZh: '進擊的巨人', workTitleJa: '進撃の巨人', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '椎名豪 竈門炭治郎のうた', workTitleZh: '鬼滅之刃', workTitleJa: '鬼滅の刃', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '高梨康治 動天 NARUTO', workTitleZh: '火影忍者疾風傳', workTitleJa: 'NARUTO -ナルト- 疾風伝', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'Toshio Masuda Sadness and Sorrow Naruto', workTitleZh: '火影忍者', workTitleJa: 'NARUTO -ナルト-', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'きただにひろし ウィーアー ONE PIECE', workTitleZh: '航海王', workTitleJa: 'ONE PIECE', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'Shiro Sagisu Number One Bleach', workTitleZh: '死神 BLEACH', workTitleJa: 'BLEACH', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '鷺巣詩郎 Decisive Battle Evangelion', workTitleZh: '新世紀福音戰士', workTitleJa: '新世紀エヴァンゲリオン', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '影山ヒロノブ CHA-LA HEAD-CHA-LA', workTitleZh: '七龍珠Z', workTitleJa: 'ドラゴンボールZ', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '大黒摩季 あなただけ見つめてる', workTitleZh: '灌籃高手', workTitleJa: 'スラムダンク', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'ZARD マイ フレンド', workTitleZh: '灌籃高手', workTitleJa: 'スラムダンク', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '宮崎歩 brave heart デジモン', workTitleZh: '數碼寶貝大冒險', workTitleJa: 'デジモンアドベンチャー', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '松本梨香 めざせポケモンマスター', workTitleZh: '寶可夢（神奇寶貝）', workTitleJa: 'ポケットモンスター', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'mao 夢をかなえてドラえもん', workTitleZh: '哆啦A夢', workTitleJa: 'ドラえもん', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'B.B.クィーンズ おどるポンポコリン', workTitleZh: '櫻桃小丸子', workTitleJa: 'ちびまる子ちゃん', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'Evan Call Zoltraak Frieren', workTitleZh: '葬送的芙莉蓮', workTitleJa: '葬送のフリーレン', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'Evan Call Frieren the Slayer', workTitleZh: '葬送的芙莉蓮', workTitleJa: '葬送のフリーレン', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '山崎まさよし One more time One more chance', workTitleZh: '秒速5公分', workTitleJa: '秒速5センチメートル', workType: 'movie', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'Yuki Kajiura Swordland Sword Art Online', workTitleZh: '刀劍神域', workTitleJa: 'ソードアート・オンライン', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '女王蜂 メフィスト', workTitleZh: '我推的孩子', workTitleJa: '【推しの子】', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: 'ヒグチアイ 悪魔の子', workTitleZh: '進擊的巨人', workTitleJa: '進撃の巨人', workType: 'anime', category: 'anime' },
  { language: 'ja', country: 'jp', searchTerm: '服部隆之 Theme of Hanzawa Naoki', workTitleZh: '半澤直樹', workTitleJa: '半沢直樹', workType: 'drama', category: 'drama' },
  { language: 'ja', country: 'jp', searchTerm: '林ゆうき Legal High', workTitleZh: '王牌大律師 Legal High', workTitleJa: 'リーガル・ハイ', workType: 'drama', category: 'drama' },
  { language: 'ja', country: 'jp', searchTerm: '福山雅治 vs. 知覚と快楽の螺旋', workTitleZh: '神探伽利略', workTitleJa: 'ガリレオ', workType: 'drama', category: 'drama' },
  { language: 'ja', country: 'jp', searchTerm: '澤野弘之 Aesthetic 医龍', workTitleZh: '醫龍', workTitleJa: '医龍', workType: 'drama', category: 'drama' },

  // === 🇭🇰 港劇 / 港片經典 OST & BGM ===
  { language: 'yue', country: 'hk', searchTerm: '葉麗儀 上海灘', workTitleZh: '上海灘', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '盧冠廷 一生所愛', workTitleZh: '西遊記大結局之仙履奇緣（大話西遊）', workType: 'movie', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '袁鳳瑛 天若有情', workTitleZh: '天若有情', workType: 'movie', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '關菊英 講不出聲', workTitleZh: '溏心風暴', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '關菊英 無心害你', workTitleZh: '溏心風暴之家好月圓', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '吳卓羲 紅蝴蝶', workTitleZh: '巾幗梟雄', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '黃聖依 只要為你活一天 功夫', workTitleZh: '功夫', workType: 'movie', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '周華健 齊豫 神話情話', workTitleZh: '神鵰俠侶', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '關正傑 萬水千山縱橫', workTitleZh: '天龍八部', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '鄭少秋 笑看風雲', workTitleZh: '笑看風雲', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '汪明荃 勇敢的中國人', workTitleZh: '萬水千山總是情', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '陳奕迅 歲月如歌', workTitleZh: '衝上雲霄', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '古天樂 天命最高', workTitleZh: '尋秦記', workType: 'drama', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '劉德華 梁朝偉 無間道', workTitleZh: '無間道', workType: 'movie', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '張國榮 追 金枝玉葉', workTitleZh: '金枝玉葉', workType: 'movie', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '張國榮 當年情', workTitleZh: '英雄本色', workType: 'movie', category: 'canto_ost' },
  { language: 'yue', country: 'hk', searchTerm: '梅艷芳 夕陽之歌', workTitleZh: '英雄本色 III', workType: 'movie', category: 'canto_ost' },

  // === 🇹🇼 華語劇 / 華語電影經典 OST & BGM ===
  { language: 'zh', country: 'tw', searchTerm: 'F4 流星雨', workTitleZh: '流星花園', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '王藍茵 惡作劇', workTitleZh: '惡作劇之吻', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '方雅賢 遇到', workTitleZh: '惡作劇之吻', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '林依晨 翅膀', workTitleZh: '我可能不會愛你', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '林依晨 孤單北半球', workTitleZh: '愛情合約', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '許紹洋 花香', workTitleZh: '薰衣草', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: 'Tank 專屬天使', workTitleZh: '花樣少年少女', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: 'Tank 給我你的愛', workTitleZh: '終極一班', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '范逸臣 國境之南', workTitleZh: '海角七號', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '范逸臣 無樂不作', workTitleZh: '海角七號', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '李翊君 雨蝶', workTitleZh: '還珠格格', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '姚貝娜 紅顏劫', workTitleZh: '後宮甄嬛傳', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '嚴藝丹 三寸天堂', workTitleZh: '步步驚心', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '阿桑 一直很安靜', workTitleZh: '仙劍奇俠傳', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: 'JS 殺破狼', workTitleZh: '仙劍奇俠傳', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '張芸京 偏愛', workTitleZh: '仙劍奇俠傳三', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '胡歌 忘記時間', workTitleZh: '仙劍奇俠傳三', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '楊宗緯 張碧晨 涼涼', workTitleZh: '三生三世十里桃花', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '張碧晨 年輪', workTitleZh: '花千骨', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '詹雯婷 訣愛', workTitleZh: '蒼蘭訣', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '陸虎 雪落下的聲音', workTitleZh: '延禧攻略', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '肖戰 王一博 無羈', workTitleZh: '陳情令', workType: 'drama', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '茄子蛋 愛情你比我想的閣較偉大', workTitleZh: '當男人戀愛時', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '周杰倫 一路向北', workTitleZh: '頭文字D', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'tw', searchTerm: '周杰倫 Secret 不能說的秘密', workTitleZh: '不能說的秘密', workType: 'movie', category: 'mando_ost' },

  // === 🎬 經典好萊塢 / 全球爆紅電影 BGM & 主題曲（歸入 zh 繁中電影池 workOnly）===
  { language: 'zh', country: 'us', searchTerm: "John Williams Hedwig's Theme Harry Potter", workTitleZh: '哈利波特', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: "Klaus Badelt He's a Pirate Pirates of the Caribbean", workTitleZh: '神鬼奇航', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Hans Zimmer Cornfield Chase Interstellar', workTitleZh: '星際效應', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Alan Silvestri The Avengers', workTitleZh: '復仇者聯盟', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Celine Dion My Heart Will Go On', workTitleZh: '鐵達尼號', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Lalo Schifrin Mission Impossible Theme', workTitleZh: '不可能的任務', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'John Williams The Imperial March Star Wars', workTitleZh: '星際大戰', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'John Williams Theme from Jurassic Park', workTitleZh: '侏羅紀公園', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Hans Zimmer Time Inception', workTitleZh: '全面啟動', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Idina Menzel Let It Go Frozen', workTitleZh: '冰雪奇緣', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Wiz Khalifa See You Again Furious 7', workTitleZh: '玩命關頭 7', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Nino Rota Speak Softly Love Godfather', workTitleZh: '教父', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Monty Norman James Bond Theme', workTitleZh: '007 龐德系列', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Lady Gaga Shallow A Star Is Born', workTitleZh: '一個巨星的誕生', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Berlin Take My Breath Away Top Gun', workTitleZh: '捍衛戰士', workType: 'movie', category: 'mando_ost' },
  { language: 'zh', country: 'us', searchTerm: 'Linkin Park What Ive Done Transformers', workTitleZh: '變形金剛', workType: 'movie', category: 'mando_ost' },
];

interface ITunesItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  releaseDate?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

let cache: Record<string, ITunesItem[]> = {};
let dirty = 0;

async function loadCache() {
  try {
    cache = JSON.parse(await fs.readFile(CACHE_FILE, 'utf-8')) as Record<string, ITunesItem[]>;
  } catch {
    cache = {};
  }
}

async function flushCache(force = false) {
  if (!force && dirty < 4) return;
  await fs.mkdir(path.dirname(CACHE_FILE), { recursive: true });
  await fs.writeFile(CACHE_FILE, JSON.stringify(cache), 'utf-8');
  dirty = 0;
}

async function searchITunes(term: string, country: string): Promise<ITunesItem[]> {
  const key = `${country}:${term}`;
  if (key in cache) return cache[key];

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&country=${country}&media=music&entity=song&limit=5`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 429 || res.status === 403) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      if (!res.ok) return [];
      const data = (await res.json()) as { results?: ITunesItem[] };
      const results = data.results ?? [];
      cache[key] = results;
      dirty += 1;
      await flushCache(false);
      await sleep(1650);
      return results;
    } catch {
      await sleep(3000 * (attempt + 1));
    }
  }
  return [];
}

async function main() {
  await loadCache();

  const shards: Record<SongLanguage, Song[]> = {
    ja: JSON.parse(await fs.readFile(path.join(DATA_DIR, 'songs-ja.json'), 'utf-8')) as Song[],
    yue: JSON.parse(await fs.readFile(path.join(DATA_DIR, 'songs-yue.json'), 'utf-8')) as Song[],
    zh: JSON.parse(await fs.readFile(path.join(DATA_DIR, 'songs-zh.json'), 'utf-8')) as Song[],
    en: [],
  };

  // Remove old workOnly tracks so re-running is idempotent
  for (const lang of ['ja', 'yue', 'zh'] as const) {
    shards[lang] = shards[lang].filter((s) => !s.workOnly);
  }

  const existingTrackIds = new Set<number>();
  for (const lang of ['ja', 'yue', 'zh'] as const) {
    for (const s of shards[lang]) existingTrackIds.add(s.itunesTrackId);
  }

  console.log(`Fetching ${WORK_OST_SEEDS.length} exclusive workOnly OST/BGM tracks...`);
  let added = 0;

  for (let i = 0; i < WORK_OST_SEEDS.length; i++) {
    const seed = WORK_OST_SEEDS[i];
    const results = await searchITunes(seed.searchTerm, seed.country);
    const match = results.find((r) => r.trackId && r.previewUrl && r.trackName);
    if (!match || !match.trackId || !match.previewUrl || !match.trackName) continue;

    // If this exact trackId is already in the normal catalog with workTitleZh, skip duplicate
    if (existingTrackIds.has(match.trackId)) {
      continue;
    }

    const rawYear = parseReleaseYear(match.releaseDate) ?? 2000;
    const minYear = seed.language === 'ja' ? 1990 : seed.language === 'yue' ? 1975 : 1980;
    const safeYear = Math.max(minYear, rawYear);

    const song: Song = {
      id: `ost-${seed.language}-${String(added + 1).padStart(4, '0')}`,
      itunesTrackId: match.trackId,
      language: seed.language,
      workOnly: true,
      titleJa: match.trackName.trim(),
      titleZh: null,
      titleRomaji: '',
      aliases: [],
      artistJa: match.artistName?.trim() || 'Original Soundtrack',
      artistZh: null,
      artistRomaji: '',
      year: safeYear,
      categories: [seed.category],
      workTitleZh: seed.workTitleZh,
      workTitleJa: seed.workTitleJa ?? null,
      workType: seed.workType,
      previewUrl: match.previewUrl,
      artworkUrl: (match.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
      appleMusicUrl: match.trackViewUrl ?? `https://music.apple.com/${seed.country}/song/${match.trackId}`,
      difficulty: 1,
    };

    shards[seed.language].push(song);
    existingTrackIds.add(match.trackId);
    added += 1;

    if ((i + 1) % 15 === 0 || i + 1 === WORK_OST_SEEDS.length) {
      console.log(`  Progress: ${i + 1}/${WORK_OST_SEEDS.length} (added ${added} workOnly OST/BGMs)`);
    }
  }

  await flushCache(true);

  for (const lang of ['ja', 'yue', 'zh'] as const) {
    await fs.writeFile(
      path.join(DATA_DIR, `songs-${lang}.json`),
      JSON.stringify(shards[lang]),
      'utf-8'
    );
  }

  console.log(`Done! Added ${added} exclusive workOnly OST/BGM tracks across ja/yue/zh.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
