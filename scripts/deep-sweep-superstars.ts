import fs from 'node:fs/promises';
import path from 'node:path';
import {
  LANGUAGE_YEAR_FLOOR,
  type Song,
  type SongCategory,
  type SongLanguage,
  type VocalType,
} from '../shared/types';
import {
  cleanTrackTitle,
  deduplicateCatalogShard,
  extractBaseSongTitle,
  isExcludedVersion,
  normalizeTrackKey,
  parseReleaseYear,
} from './catalog-utils';
import { MEGAHITS_EN } from './seeds/megahits-en';
import { MEGAHITS_ZH } from './seeds/megahits-zh';
import { MEGAHITS_YUE } from './seeds/megahits-yue';
import { MEGAHITS_JA } from './seeds/megahits-ja';
import { ENGLISH_ANTHEMS } from './seeds/english-anthems';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');
const CACHE_DIR = path.resolve(process.cwd(), 'scripts', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'deep-sweep-cache.json');

const POLITE_DELAY_MS = 1050;
const BACKOFF_MS = [4500, 11000, 22000];

const STOREFRONT: Record<SongLanguage, string> = {
  ja: 'jp',
  zh: 'tw',
  yue: 'hk',
  en: 'us',
};

const NON_LATIN_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/;
const KANA_RE = /[\u3040-\u30ff]/;
const CANTO_CHAR_RE = /[佢嘅咁冇喺唔畀係嚟咗啲諗唞靚睇搵嘢]/;
const EXPLICIT_MANDARIN_RE = /(\(國\)|\(國語\)|\[國\]|國語版|国语|mandarin|普通話)/i;
const EXPLICIT_CANTO_RE = /(\(粵\)|\(粵語\)|\[粵\]|粵語版|廣東話|cantonese)/i;
const EXPLICIT_HOKKIEN_RE = /(\(台\)|\(台語\)|台語版|閩南語)/i;

const EXCLUDED_ALBUM_RE =
  /\b(?:live|tour|concert|karaoke|instrumental|tribute|commentary|dj\s*mix|utattemita|cover|covers|the\s*first\s*take|lullaby|8-bit|remix(?:es)?)\b|ライブ|カラオケ|インスト|歌ってみた|カバー|トリビュート|演唱會|伴奏/i;

interface SweepArtistTarget {
  artistJa: string;
  artistZh?: string | null;
  artistRomaji: string;
  searchTerms: string[];
  expectedPatterns?: string[];
  vocalType: VocalType;
  categories: SongCategory[];
  bilingual?: boolean;
}

const JA_TARGETS: SweepArtistTarget[] = [
  { artistJa: 'Vaundy', artistRomaji: 'vaundy', searchTerms: ['Vaundy'], vocalType: 'male_solo', categories: ['jpop'] },
  { artistJa: 'ずっと真夜中でいいのに。', artistRomaji: 'zutomayo zutto mayonaka', searchTerms: ['ずっと真夜中でいいのに。'], expectedPatterns: ['ずっと真夜中', 'zutomayo'], vocalType: 'band_female', categories: ['jpop', 'band'] },
  { artistJa: 'YOASOBI', artistRomaji: 'yoasobi', searchTerms: ['YOASOBI'], vocalType: 'duo_group', categories: ['jpop'] },
  { artistJa: '米津玄師', artistRomaji: 'kenshi yonezu', searchTerms: ['米津玄師', 'Kenshi Yonezu'], expectedPatterns: ['米津玄師', 'kenshi yonezu'], vocalType: 'male_solo', categories: ['jpop'] },
  { artistJa: 'Official髭男dism', artistRomaji: 'official higedandism higedan', searchTerms: ['Official髭男dism'], expectedPatterns: ['髭男', 'higedan'], vocalType: 'band_male', categories: ['jpop', 'band'] },
  { artistJa: 'Mrs. GREEN APPLE', artistRomaji: 'mrs green apple', searchTerms: ['Mrs. GREEN APPLE'], vocalType: 'band_male', categories: ['jpop', 'band'] },
  { artistJa: 'Ado', artistRomaji: 'ado', searchTerms: ['Ado'], vocalType: 'female_solo', categories: ['jpop', 'vtuber_utaite'] },
  { artistJa: 'ヨルシカ', artistRomaji: 'yorushika', searchTerms: ['ヨルシカ', 'Yorushika'], expectedPatterns: ['ヨルシカ', 'yorushika'], vocalType: 'band_female', categories: ['jpop', 'band'] },
  { artistJa: '藤井 風', artistRomaji: 'fujii kaze', searchTerms: ['藤井 風', 'Fujii Kaze'], expectedPatterns: ['藤井', 'fujii kaze'], vocalType: 'male_solo', categories: ['jpop', 'citypop'] },
  { artistJa: 'King Gnu', artistRomaji: 'king gnu', searchTerms: ['King Gnu'], vocalType: 'band_male', categories: ['jpop', 'band'] },
  { artistJa: 'あいみょん', artistRomaji: 'aimyon', searchTerms: ['あいみょん', 'Aimyon'], expectedPatterns: ['あいみょん', 'aimyon'], vocalType: 'female_solo', categories: ['jpop'] },
  { artistJa: '優里', artistRomaji: 'yuuri', searchTerms: ['優里'], vocalType: 'male_solo', categories: ['jpop'] },
  { artistJa: 'back number', artistRomaji: 'back number', searchTerms: ['back number'], vocalType: 'band_male', categories: ['jpop', 'band'] },
  { artistJa: 'RADWIMPS', artistRomaji: 'radwimps', searchTerms: ['RADWIMPS'], vocalType: 'band_male', categories: ['band', 'anime'] },
  { artistJa: 'LiSA', artistRomaji: 'lisa', searchTerms: ['LiSA 紅蓮華', 'LiSA'], expectedPatterns: ['lisa'], vocalType: 'female_solo', categories: ['jpop', 'anime'] },
  { artistJa: 'Aimer', artistRomaji: 'aimer', searchTerms: ['Aimer'], vocalType: 'female_solo', categories: ['jpop', 'anime'] },
  { artistJa: '宇多田ヒカル', artistRomaji: 'utada hikaru', searchTerms: ['宇多田ヒカル', 'Hikaru Utada'], expectedPatterns: ['宇多田', 'utada'], vocalType: 'female_solo', categories: ['jpop'] },
  { artistJa: 'Eve', artistRomaji: 'eve', searchTerms: ['Eve 廻廻奇譚', 'Eve'], expectedPatterns: ['eve'], vocalType: 'male_solo', categories: ['jpop', 'anime'] },
  { artistJa: 'キタニタツヤ', artistRomaji: 'tatsuya kitani', searchTerms: ['キタニタツヤ'], expectedPatterns: ['キタニタツヤ', 'kitani'], vocalType: 'male_solo', categories: ['jpop', 'anime'] },
  { artistJa: 'Creepy Nuts', artistRomaji: 'creepy nuts', searchTerms: ['Creepy Nuts'], vocalType: 'duo_group', categories: ['jpop'] },
  { artistJa: '星野源', artistRomaji: 'gen hoshino', searchTerms: ['星野源', 'Gen Hoshino'], expectedPatterns: ['星野源', 'hoshino'], vocalType: 'male_solo', categories: ['jpop'] },
  { artistJa: 'スピッツ', artistRomaji: 'spitz', searchTerms: ['スピッツ', 'Spitz'], expectedPatterns: ['スピッツ', 'spitz'], vocalType: 'band_male', categories: ['band', 'jpop'] },
  { artistJa: 'Mr.Children', artistRomaji: 'mr children', searchTerms: ['Mr.Children'], vocalType: 'band_male', categories: ['band', 'jpop'] },
  { artistJa: 'BUMP OF CHICKEN', artistRomaji: 'bump of chicken', searchTerms: ['BUMP OF CHICKEN'], vocalType: 'band_male', categories: ['band'] },
  { artistJa: '椎名林檎', artistRomaji: 'sheena ringo', searchTerms: ['椎名林檎'], expectedPatterns: ['椎名林檎', 'sheena'], vocalType: 'female_solo', categories: ['jpop', 'band'] },
  { artistJa: 'サカナクション', artistRomaji: 'sakanaction', searchTerms: ['サカナクション'], expectedPatterns: ['サカナクション', 'sakanaction'], vocalType: 'band_male', categories: ['band', 'jpop'] },
  { artistJa: 'ONE OK ROCK', artistRomaji: 'one ok rock', searchTerms: ['ONE OK ROCK'], vocalType: 'band_male', categories: ['band'] },
  { artistJa: '緑黄色社会', artistRomaji: 'ryokuoushoku shakai', searchTerms: ['緑黄色社会'], vocalType: 'band_female', categories: ['jpop', 'band'] },
  { artistJa: 'sumika', artistRomaji: 'sumika', searchTerms: ['sumika'], vocalType: 'band_male', categories: ['jpop', 'band'] },
  { artistJa: 'マカロニえんぴつ', artistRomaji: 'macaroni empitsu', searchTerms: ['マカロニえんぴつ'], vocalType: 'band_male', categories: ['jpop', 'band'] },
  { artistJa: 'Saucy Dog', artistRomaji: 'saucy dog', searchTerms: ['Saucy Dog'], vocalType: 'band_male', categories: ['jpop', 'band'] },
  { artistJa: '羊文学', artistRomaji: 'hitsujibungaku', searchTerms: ['羊文学'], vocalType: 'band_female', categories: ['band'] },
  { artistJa: 'なとり', artistRomaji: 'natori', searchTerms: ['なとり'], expectedPatterns: ['なとり', 'natori'], vocalType: 'male_solo', categories: ['jpop'] },
  { artistJa: 'imase', artistRomaji: 'imase', searchTerms: ['imase'], vocalType: 'male_solo', categories: ['jpop', 'citypop'] },
  { artistJa: 'SEKAI NO OWARI', artistRomaji: 'sekai no owari', searchTerms: ['SEKAI NO OWARI'], vocalType: 'band_male', categories: ['jpop', 'band'] },
  { artistJa: 'いきものがかり', artistRomaji: 'ikimonogakari', searchTerms: ['いきものがかり'], vocalType: 'band_female', categories: ['jpop'] },
  { artistJa: '結束バンド', artistRomaji: 'kessoku band', searchTerms: ['結束バンド'], vocalType: 'band_female', categories: ['band', 'anime'] },
  { artistJa: '星街すいせい', artistRomaji: 'hoshimachi suisei', searchTerms: ['星街すいせい'], vocalType: 'vtuber_utaite', categories: ['vtuber_utaite', 'jpop'] },
];

const ZH_TARGETS: SweepArtistTarget[] = [
  { artistJa: '周杰倫', artistRomaji: 'jay chou zhou jielun', searchTerms: ['周杰倫'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '林俊傑', artistRomaji: 'jj lin lin junjie', searchTerms: ['林俊傑'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '陳奕迅', artistRomaji: 'eason chan chen yixun', searchTerms: ['陳奕迅'], vocalType: 'male_solo', categories: ['mando_ktv'], bilingual: true },
  { artistJa: '五月天', artistRomaji: 'mayday wuyuetian', searchTerms: ['五月天'], vocalType: 'band_male', categories: ['mando_band', 'mando_ktv'] },
  { artistJa: 'G.E.M. 鄧紫棋', artistRomaji: 'gem deng ziqi', searchTerms: ['G.E.M. 鄧紫棋', '鄧紫棋'], expectedPatterns: ['鄧紫棋', 'g.e.m'], vocalType: 'female_solo', categories: ['mando_ktv'], bilingual: true },
  { artistJa: '蔡依林', artistRomaji: 'jolin tsai cai yilin', searchTerms: ['蔡依林'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: '孫燕姿', artistRomaji: 'stefanie sun sun yanzi', searchTerms: ['孫燕姿'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: '張惠妹', artistRomaji: 'a-mei zhang huimei', searchTerms: ['張惠妹'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: '梁靜茹', artistRomaji: 'fish leong liang jingru', searchTerms: ['梁靜茹'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: '王力宏', artistRomaji: 'leehom wang wang lihong', searchTerms: ['王力宏'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '陶喆', artistRomaji: 'david tao tao zhe', searchTerms: ['陶喆'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '薛之謙', artistRomaji: 'joker xue xue zhiqian', searchTerms: ['薛之謙'], expectedPatterns: ['薛之謙', '薛之谦'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '李榮浩', artistRomaji: 'li ronghao', searchTerms: ['李榮浩'], expectedPatterns: ['李榮浩', '李荣浩'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '周興哲', artistRomaji: 'eric chou zhou xingzhe', searchTerms: ['周興哲'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '告五人', artistRomaji: 'accusefive gaowuren', searchTerms: ['告五人'], vocalType: 'band_female', categories: ['mando_band', 'mando_new'] },
  { artistJa: '田馥甄', artistRomaji: 'hebe tien tian fuzhen', searchTerms: ['田馥甄'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: '林宥嘉', artistRomaji: 'yoga lin lin youjia', searchTerms: ['林宥嘉'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '韋禮安', artistRomaji: 'weibird wei lian', searchTerms: ['韋禮安'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '盧廣仲', artistRomaji: 'crowd lu lu guangzhong', searchTerms: ['盧廣仲'], vocalType: 'male_solo', categories: ['mando_ktv'] },
  { artistJa: '蘇打綠', artistRomaji: 'sodagreen sudalv', searchTerms: ['蘇打綠'], vocalType: 'band_male', categories: ['mando_band', 'mando_ktv'] },
  { artistJa: '伍佰 & China Blue', artistRomaji: 'wu bai', searchTerms: ['伍佰 & China Blue', '伍佰'], expectedPatterns: ['伍佰'], vocalType: 'band_male', categories: ['mando_band', 'mando_classic'] },
  { artistJa: '張韶涵', artistRomaji: 'angela zhang zhang shaohan', searchTerms: ['張韶涵'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: '王心凌', artistRomaji: 'cyndi wang wang xinling', searchTerms: ['王心凌'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: '楊丞琳', artistRomaji: 'rainie yang yang chenglin', searchTerms: ['楊丞琳'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: 'A-Lin', artistRomaji: 'a-lin', searchTerms: ['A-Lin'], vocalType: 'female_solo', categories: ['mando_ktv'] },
  { artistJa: '莫文蔚', artistRomaji: 'karen mok mo wenwei', searchTerms: ['莫文蔚'], vocalType: 'female_solo', categories: ['mando_ktv'], bilingual: true },
  { artistJa: 'S.H.E', artistRomaji: 'she', searchTerms: ['S.H.E'], vocalType: 'duo_group', categories: ['mando_ktv'] },
  { artistJa: '八三夭', artistRomaji: '831 basanyao', searchTerms: ['八三夭'], vocalType: 'band_male', categories: ['mando_band'] },
];

const YUE_TARGETS: SweepArtistTarget[] = [
  { artistJa: '陳奕迅', artistRomaji: 'eason chan chen yixun', searchTerms: ['陳奕迅'], vocalType: 'male_solo', categories: ['canto_ktv'], bilingual: true },
  { artistJa: '張敬軒', artistRomaji: 'hins cheung zhang jingxuan', searchTerms: ['張敬軒'], vocalType: 'male_solo', categories: ['canto_ktv'] },
  { artistJa: 'Beyond', artistRomaji: 'beyond', searchTerms: ['Beyond'], vocalType: 'band_male', categories: ['canto_classic', 'canto_band'], bilingual: true },
  { artistJa: '張國榮', artistRomaji: 'leslie cheung zhang guorong', searchTerms: ['張國榮'], vocalType: 'male_solo', categories: ['canto_classic'], bilingual: true },
  { artistJa: '張學友', artistRomaji: 'jacky cheung zhang xueyou', searchTerms: ['張學友'], vocalType: 'male_solo', categories: ['canto_classic'], bilingual: true },
  { artistJa: '容祖兒', artistRomaji: 'joey yung rong zuer', searchTerms: ['容祖兒'], vocalType: 'female_solo', categories: ['canto_ktv'], bilingual: true },
  { artistJa: '楊千嬅', artistRomaji: 'miriam yeung yang qianhua', searchTerms: ['楊千嬅'], vocalType: 'female_solo', categories: ['canto_ktv'], bilingual: true },
  { artistJa: '古巨基', artistRomaji: 'leo ku gu juji', searchTerms: ['古巨基'], vocalType: 'male_solo', categories: ['canto_ktv'], bilingual: true },
  { artistJa: '陳慧嫻', artistRomaji: 'priscilla chan chen huixian', searchTerms: ['陳慧嫻'], vocalType: 'female_solo', categories: ['canto_classic'] },
  { artistJa: '梅艷芳', artistRomaji: 'anita mui mei yanfang', searchTerms: ['梅艷芳'], vocalType: 'female_solo', categories: ['canto_classic'], bilingual: true },
  { artistJa: '譚詠麟', artistRomaji: 'alan tam tan yonglin', searchTerms: ['譚詠麟'], vocalType: 'male_solo', categories: ['canto_classic'], bilingual: true },
  { artistJa: '王菲', artistRomaji: 'faye wong wang fei', searchTerms: ['王菲'], vocalType: 'female_solo', categories: ['canto_classic'], bilingual: true },
  { artistJa: '李克勤', artistRomaji: 'hacken lee li keqin', searchTerms: ['李克勤'], vocalType: 'male_solo', categories: ['canto_classic'] },
  { artistJa: '謝安琪', artistRomaji: 'kay tse xie anqi', searchTerms: ['謝安琪'], vocalType: 'female_solo', categories: ['canto_ktv'] },
  { artistJa: '側田', artistRomaji: 'justin lo ce tian', searchTerms: ['側田'], vocalType: 'male_solo', categories: ['canto_ktv'] },
  { artistJa: '衛蘭', artistRomaji: 'janice vidal wei lan', searchTerms: ['衛蘭'], vocalType: 'female_solo', categories: ['canto_ktv'] },
  { artistJa: '陳柏宇', artistRomaji: 'jason chan chen boyu', searchTerms: ['陳柏宇'], vocalType: 'male_solo', categories: ['canto_ktv'] },
  { artistJa: '周柏豪', artistRomaji: 'pakho chau zhou bohao', searchTerms: ['周柏豪'], vocalType: 'male_solo', categories: ['canto_ktv'] },
  { artistJa: 'Twins', artistRomaji: 'twins', searchTerms: ['Twins'], vocalType: 'duo_group', categories: ['canto_ktv', 'canto_band'], bilingual: true },
  { artistJa: 'Dear Jane', artistRomaji: 'dear jane', searchTerms: ['Dear Jane'], vocalType: 'band_male', categories: ['canto_ktv', 'canto_band'] },
  { artistJa: 'Supper Moment', artistRomaji: 'supper moment', searchTerms: ['Supper Moment'], vocalType: 'band_male', categories: ['canto_ktv', 'canto_band'] },
  { artistJa: 'RubberBand', artistRomaji: 'rubberband', searchTerms: ['RubberBand'], vocalType: 'band_male', categories: ['canto_ktv', 'canto_band'] },
  { artistJa: '林家謙', artistRomaji: 'terence lam lin jiaqian', searchTerms: ['林家謙'], vocalType: 'male_solo', categories: ['canto_new'] },
  { artistJa: 'MC 張天賦', artistRomaji: 'mc cheung zhang tianfu', searchTerms: ['MC 張天賦'], expectedPatterns: ['張天賦'], vocalType: 'male_solo', categories: ['canto_new'] },
  { artistJa: '姜濤', artistRomaji: 'keung to jiang tao', searchTerms: ['姜濤'], expectedPatterns: ['姜濤'], vocalType: 'male_solo', categories: ['canto_new'] },
  { artistJa: '陳蕾', artistRomaji: 'panther chan chen lei', searchTerms: ['陳蕾'], vocalType: 'female_solo', categories: ['canto_new'] },
];

const EN_TARGETS: SweepArtistTarget[] = [
  { artistJa: 'Taylor Swift', artistZh: '泰勒絲', artistRomaji: 'taylor swift', searchTerms: ['Taylor Swift'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Ed Sheeran', artistZh: '紅髮艾德', artistRomaji: 'ed sheeran', searchTerms: ['Ed Sheeran'], vocalType: 'male_solo', categories: ['en_pop'] },
  { artistJa: 'Bruno Mars', artistZh: '火星人布魯諾', artistRomaji: 'bruno mars', searchTerms: ['Bruno Mars'], vocalType: 'male_solo', categories: ['en_pop', 'en_rnb_hiphop'] },
  { artistJa: 'The Weeknd', artistZh: '威肯', artistRomaji: 'the weeknd', searchTerms: ['The Weeknd'], vocalType: 'male_solo', categories: ['en_pop', 'en_rnb_hiphop'] },
  { artistJa: 'Coldplay', artistZh: '酷玩樂團', artistRomaji: 'coldplay', searchTerms: ['Coldplay'], vocalType: 'band_male', categories: ['en_rock', 'en_pop'] },
  { artistJa: 'Maroon 5', artistZh: '魔力紅', artistRomaji: 'maroon 5', searchTerms: ['Maroon 5'], vocalType: 'band_male', categories: ['en_pop', 'en_rock'] },
  { artistJa: 'Justin Bieber', artistZh: '小賈斯汀', artistRomaji: 'justin bieber', searchTerms: ['Justin Bieber'], vocalType: 'male_solo', categories: ['en_pop'] },
  { artistJa: 'Billie Eilish', artistZh: '怪奇比莉', artistRomaji: 'billie eilish', searchTerms: ['Billie Eilish'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Ariana Grande', artistZh: '亞莉安娜', artistRomaji: 'ariana grande', searchTerms: ['Ariana Grande'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Lady Gaga', artistZh: '女神卡卡', artistRomaji: 'lady gaga', searchTerms: ['Lady Gaga'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Rihanna', artistZh: '蕾哈娜', artistRomaji: 'rihanna', searchTerms: ['Rihanna'], vocalType: 'female_solo', categories: ['en_pop', 'en_rnb_hiphop'] },
  { artistJa: 'Adele', artistZh: '愛黛兒', artistRomaji: 'adele', searchTerms: ['Adele'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Linkin Park', artistZh: '聯合公園', artistRomaji: 'linkin park', searchTerms: ['Linkin Park'], vocalType: 'band_male', categories: ['en_rock'] },
  { artistJa: 'Imagine Dragons', artistZh: '謎幻樂團', artistRomaji: 'imagine dragons', searchTerms: ['Imagine Dragons'], vocalType: 'band_male', categories: ['en_rock', 'en_pop'] },
  { artistJa: 'OneRepublic', artistZh: '共和世代', artistRomaji: 'onerepublic', searchTerms: ['OneRepublic'], vocalType: 'band_male', categories: ['en_rock', 'en_pop'] },
  { artistJa: 'Eminem', artistZh: '阿姆', artistRomaji: 'eminem', searchTerms: ['Eminem'], vocalType: 'male_solo', categories: ['en_rnb_hiphop'] },
  { artistJa: 'Post Malone', artistZh: '波茲馬龍', artistRomaji: 'post malone', searchTerms: ['Post Malone'], vocalType: 'male_solo', categories: ['en_rnb_hiphop', 'en_pop'] },
  { artistJa: 'Dua Lipa', artistZh: '杜娃黎波', artistRomaji: 'dua lipa', searchTerms: ['Dua Lipa'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Katy Perry', artistZh: '凱蒂佩芮', artistRomaji: 'katy perry', searchTerms: ['Katy Perry'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Queen', artistZh: '皇后合唱團', artistRomaji: 'queen', searchTerms: ['Queen'], vocalType: 'band_male', categories: ['en_classic', 'en_rock'] },
  { artistJa: 'Michael Jackson', artistZh: '麥可傑克森', artistRomaji: 'michael jackson', searchTerms: ['Michael Jackson'], vocalType: 'male_solo', categories: ['en_classic', 'en_pop'] },
  { artistJa: 'Olivia Rodrigo', artistZh: '奧莉維亞', artistRomaji: 'olivia rodrigo', searchTerms: ['Olivia Rodrigo'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Sabrina Carpenter', artistZh: '莎賓娜卡本特', artistRomaji: 'sabrina carpenter', searchTerms: ['Sabrina Carpenter'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Harry Styles', artistZh: '哈利史泰爾斯', artistRomaji: 'harry styles', searchTerms: ['Harry Styles'], vocalType: 'male_solo', categories: ['en_pop'] },
  { artistJa: 'Shawn Mendes', artistZh: '尚恩曼德斯', artistRomaji: 'shawn mendes', searchTerms: ['Shawn Mendes'], vocalType: 'male_solo', categories: ['en_pop'] },
  { artistJa: 'Charlie Puth', artistZh: '查理普斯', artistRomaji: 'charlie puth', searchTerms: ['Charlie Puth'], vocalType: 'male_solo', categories: ['en_pop'] },
  { artistJa: 'Sia', artistZh: '希雅', artistRomaji: 'sia', searchTerms: ['Sia'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Lana Del Rey', artistZh: '拉娜德芮', artistRomaji: 'lana del rey', searchTerms: ['Lana Del Rey'], vocalType: 'female_solo', categories: ['en_pop'] },
  { artistJa: 'Arctic Monkeys', artistZh: '北極潑猴', artistRomaji: 'arctic monkeys', searchTerms: ['Arctic Monkeys'], vocalType: 'band_male', categories: ['en_rock'] },
  { artistJa: 'Avicii', artistZh: '艾維奇', artistRomaji: 'avicii', searchTerms: ['Avicii'], vocalType: 'male_solo', categories: ['en_edm'] },
];

interface ITunesArtistItem {
  artistId?: number;
  artistName?: string;
}

interface ITunesCollectionItem {
  wrapperType?: string;
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
}

interface ITunesTrackItem {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  collectionName?: string;
  artistName?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
}

let cache: Record<string, unknown> = {};
let dirty = 0;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function loadCache() {
  try {
    cache = JSON.parse(await fs.readFile(CACHE_FILE, 'utf-8')) as Record<string, unknown>;
    console.log(`Loaded ${Object.keys(cache).length} cached deep-sweep queries.`);
  } catch {
    cache = {};
  }
}

async function flushCache(force = false) {
  if (!force && dirty < 4) return;
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(CACHE_FILE, JSON.stringify(cache), 'utf-8');
  dirty = 0;
}

async function fetchCached<T>(key: string, url: string): Promise<T | null> {
  if (key in cache) return cache[key] as T;

  for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 429 || res.status === 403) {
        if (attempt < BACKOFF_MS.length) {
          console.log(`  [429 backoff ${BACKOFF_MS[attempt]}ms] ${key}`);
          await sleep(BACKOFF_MS[attempt]);
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      const data = (await res.json()) as T;
      cache[key] = data;
      dirty += 1;
      await flushCache(false);
      await sleep(POLITE_DELAY_MS);
      return data;
    } catch {
      if (attempt < BACKOFF_MS.length) await sleep(BACKOFF_MS[attempt]);
    }
  }
  return null;
}

function normLoose(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]/g, '');
}

function matchesArtist(itunesArtist: string | undefined, patterns: string[]): boolean {
  if (!itunesArtist) return false;
  const hay = normLoose(itunesArtist);
  return patterns.some((p) => {
    const needle = normLoose(p);
    return needle.length > 0 && hay.includes(needle);
  });
}

function passesTrackFilter(lang: SongLanguage, item: ITunesTrackItem, bilingual = false): boolean {
  const title = item.trackName ?? '';
  const album = item.collectionName ?? '';
  const genre = (item.primaryGenreName ?? '').toLowerCase();

  if (!title || !item.previewUrl || !item.trackId) return false;
  if (isExcludedVersion(title)) return false;
  if (EXCLUDED_ALBUM_RE.test(album)) return false;
  if (/\b(?:interlude|skit|interview|podcast|medley|megamix|intro|outro)\b/i.test(title)) return false;

  if (lang === 'en') {
    if (NON_LATIN_RE.test(title)) return false;
    if (/\b(?:versi[oó]n\s*en\s*espa[nñ]ol|en\s*espa[nñ]ol|spanish\s*version)\b/i.test(title)) {
      return false;
    }
    return true;
  }

  if (lang === 'yue') {
    if (KANA_RE.test(title)) return false;
    if (EXPLICIT_MANDARIN_RE.test(title) || EXPLICIT_MANDARIN_RE.test(album)) return false;
    if (EXPLICIT_CANTO_RE.test(title) || CANTO_CHAR_RE.test(title)) return true;
    if (genre.includes('cantopop') || genre.includes('廣東歌') || genre.includes('香港流行')) return true;
    if (genre.includes('mandopop') || genre.includes('國語流行') || genre.includes('華語流行')) return false;
    return !bilingual;
  }

  if (lang === 'zh') {
    if (KANA_RE.test(title)) return false;
    if (
      EXPLICIT_CANTO_RE.test(title) ||
      EXPLICIT_CANTO_RE.test(album) ||
      EXPLICIT_HOKKIEN_RE.test(title) ||
      CANTO_CHAR_RE.test(title)
    ) {
      return false;
    }
    if (EXPLICIT_MANDARIN_RE.test(title)) return true;
    if (genre.includes('cantopop') || genre.includes('廣東歌') || genre.includes('香港流行')) return false;
    if (genre.includes('mandopop') || genre.includes('國語流行') || genre.includes('華語流行')) return true;
    return !bilingual;
  }

  return true;
}

function buildCanonicalKeySet(lang: SongLanguage): Set<string> {
  const keys = new Set<string>();
  const list =
    lang === 'en'
      ? MEGAHITS_EN
      : lang === 'zh'
        ? MEGAHITS_ZH
        : lang === 'yue'
          ? MEGAHITS_YUE
          : MEGAHITS_JA;
  for (const m of list) {
    keys.add(normalizeTrackKey(m.title, m.artistJa));
  }
  if (lang === 'en') {
    for (const a of ENGLISH_ANTHEMS) {
      keys.add(normalizeTrackKey(a.title, a.artistJa));
    }
  }
  return keys;
}

async function sweepLanguage(lang: SongLanguage, targets: SweepArtistTarget[]) {
  const filePath = path.join(DATA_DIR, `songs-${lang}.json`);
  const rawSongs = JSON.parse(await fs.readFile(filePath, 'utf-8')) as Song[];
  const canonicalKeys = buildCanonicalKeySet(lang);
  const yearFloor = LANGUAGE_YEAR_FLOOR[lang];
  const country = STOREFRONT[lang];

  // Clean out excluded versions (e.g. THE FIRST TAKE, Rerecorded) unless locked in canonicalKeys
  const cleanedExisting = rawSongs.filter((s) => {
    if (s.workOnly) return true;
    const k = normalizeTrackKey(s.titleJa, s.artistJa);
    if (canonicalKeys.has(k)) return true;
    return !isExcludedVersion(s.titleJa);
  });

  const beforeCount = rawSongs.length;
  const existingBaseByArtist = new Set<string>();
  for (const s of cleanedExisting) {
    if (s.workOnly) continue;
    existingBaseByArtist.add(`${normLoose(s.artistJa)}::${extractBaseSongTitle(s.titleJa)}`);
  }

  console.log(`\n=== [${lang.toUpperCase()}] Sweeping full discographies for ${targets.length} top artists ===`);
  const newlyDiscovered: Song[] = [];

  for (let idx = 0; idx < targets.length; idx++) {
    const target = targets[idx];
    const expected = target.expectedPatterns ?? [target.artistJa];
    let artistId: number | null = null;

    for (const term of target.searchTerms) {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&country=${country}&media=music&entity=musicArtist&limit=6`;
      const res = await fetchCached<{ results?: ITunesArtistItem[] }>(
        `aid:${country}:${term}`,
        url
      );
      const list = res?.results ?? [];
      const exact = list.find((a) => normLoose(a.artistName ?? '') === normLoose(target.artistJa));
      const matched = exact ?? list.find((a) => matchesArtist(a.artistName, expected));
      if (matched?.artistId) {
        artistId = matched.artistId;
        break;
      }
    }

    if (!artistId) continue;

    // Fetch up to 200 studio albums / EPs / singles for this artist
    const albumsUrl = `https://itunes.apple.com/lookup?id=${artistId}&country=${country}&entity=album&limit=200`;
    const albumsRes = await fetchCached<{ results?: ITunesCollectionItem[] }>(
      `albums:${country}:${artistId}`,
      albumsUrl
    );

    const collectionIds = (albumsRes?.results ?? [])
      .filter(
        (c) =>
          c.wrapperType === 'collection' &&
          c.collectionId &&
          !EXCLUDED_ALBUM_RE.test(c.collectionName ?? '') &&
          matchesArtist(c.artistName, expected)
      )
      .map((c) => c.collectionId!)
      .slice(0, 75); // Up to 5 batched requests (75 clean albums/EPs/singles!)

    let artistAdded = 0;
    for (let b = 0; b < collectionIds.length; b += 15) {
      const batch = collectionIds.slice(b, b + 15);
      const tracksUrl = `https://itunes.apple.com/lookup?id=${batch.join(
        ','
      )}&country=${country}&entity=song&limit=200`;
      const tracksRes = await fetchCached<{ results?: ITunesTrackItem[] }>(
        `coltracks:${country}:${artistId}:${batch[0]}:${batch.length}`,
        tracksUrl
      );

      for (const item of tracksRes?.results ?? []) {
        if (item.wrapperType !== 'track' || item.kind !== 'song') continue;
        if (!passesTrackFilter(lang, item, Boolean(target.bilingual))) continue;
        if (!matchesArtist(item.artistName, expected)) continue;

        const year = parseReleaseYear(item.releaseDate);
        if (!year || year < yearFloor) continue;

        const cleanTitle = cleanTrackTitle(item.trackName!);
        if (!cleanTitle) continue;
        const baseKey = `${normLoose(target.artistJa)}::${extractBaseSongTitle(cleanTitle)}`;
        if (existingBaseByArtist.has(baseKey)) continue;
        existingBaseByArtist.add(baseKey);

        // Assign medium (2) for first 12 new songs, hard (3) for full-discography deep cuts
        const difficulty: 2 | 3 = artistAdded < 12 ? 2 : 3;

        newlyDiscovered.push({
          id: `${lang}-deep-${item.trackId}`,
          itunesTrackId: item.trackId!,
          language: lang,
          titleJa: cleanTitle,
          titleZh: null,
          titleRomaji: '',
          aliases: [],
          artistJa: target.artistJa,
          artistZh: target.artistZh ?? null,
          artistRomaji: target.artistRomaji,
          year,
          categories: target.categories,
          vocalType: target.vocalType,
          workTitleZh: null,
          workTitleJa: null,
          workType: null,
          previewUrl: item.previewUrl!,
          artworkUrl: (item.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
          appleMusicUrl: item.trackViewUrl ?? `https://music.apple.com/${country}/song/${item.trackId}`,
          difficulty,
        });
        artistAdded += 1;
      }
    }

    if ((idx + 1) % 10 === 0 || idx + 1 === targets.length) {
      console.log(
        `  [${lang}] ${idx + 1}/${targets.length} artists swept (+${newlyDiscovered.length} new full-discography tracks)`
      );
    }
  }

  // Run multi-version, duet-split, and cover deduplication across the entire shard!
  const combined = [...cleanedExisting, ...newlyDiscovered];
  const deduped = deduplicateCatalogShard(combined, lang, canonicalKeys);
  const removedDups = combined.length - deduped.length;

  deduped.sort(
    (a, b) => a.difficulty - b.difficulty || b.year - a.year || a.titleJa.localeCompare(b.titleJa)
  );
  let seq = 1;
  for (const s of deduped) {
    if (!s.id.startsWith('ost-')) {
      s.id = `${lang}-${String(seq++).padStart(4, '0')}`;
    }
  }

  await fs.writeFile(filePath, JSON.stringify(deduped), 'utf-8');
  await flushCache(true);

  const d = { 1: 0, 2: 0, 3: 0 };
  for (const s of deduped) d[s.difficulty] += 1;
  console.log(
    `  [${lang.toUpperCase()} SUMMARY] Before=${beforeCount} -> Added=${newlyDiscovered.length} -> RemovedDups=${removedDups} -> Final=${deduped.length} (T1=${d[1]}, T2=${d[2]}, T3=${d[3]})`
  );
}

async function main() {
  await loadCache();
  await sweepLanguage('ja', JA_TARGETS);
  await sweepLanguage('yue', YUE_TARGETS);
  await sweepLanguage('zh', ZH_TARGETS);
  await sweepLanguage('en', EN_TARGETS);
  await flushCache(true);
  console.log('\nComplete-discography sweep & 4-shard multi-version deduplication finished!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
