import type { SongCategory } from '../../shared/types';

export interface ArtistSeed {
  artistJa: string;
  artistZh: string | null;
  artistRomaji: string;
  searchTerm: string;
  categories: SongCategory[];
  limit?: number;
}

export const ARTIST_SEEDS: ArtistSeed[] = [
  // J-Pop & Solo Superstars
  { artistJa: 'YOASOBI', artistZh: 'YOASOBI', artistRomaji: 'yoasobi', searchTerm: 'YOASOBI', categories: ['jpop'], limit: 45 },
  { artistJa: '米津玄師', artistZh: '米津玄師', artistRomaji: 'yonezu kenshi', searchTerm: '米津玄師', categories: ['jpop'], limit: 45 },
  { artistJa: 'Ado', artistZh: 'Ado', artistRomaji: 'ado', searchTerm: 'Ado', categories: ['jpop', 'vtuber_utaite'], limit: 45 },
  { artistJa: '宇多田ヒカル', artistZh: '宇多田光', artistRomaji: 'utada hikaru', searchTerm: '宇多田ヒカル', categories: ['jpop'], limit: 45 },
  { artistJa: '藤井 風', artistZh: '藤井風', artistRomaji: 'fujii kaze', searchTerm: '藤井 風', categories: ['jpop', 'citypop'], limit: 40 },
  { artistJa: 'Vaundy', artistZh: 'Vaundy', artistRomaji: 'vaundy', searchTerm: 'Vaundy', categories: ['jpop', 'band'], limit: 45 },
  { artistJa: 'あいみょん', artistZh: '愛繆', artistRomaji: 'aimyon', searchTerm: 'あいみょん', categories: ['jpop'], limit: 45 },
  { artistJa: '優里', artistZh: '優里', artistRomaji: 'yuuri', searchTerm: '優里', categories: ['jpop'], limit: 35 },
  { artistJa: '星野源', artistZh: '星野源', artistRomaji: 'hoshino gen', searchTerm: '星野源', categories: ['jpop'], limit: 40 },
  { artistJa: '菅田将暉', artistZh: '菅田將暉', artistRomaji: 'suda masaki', searchTerm: '菅田将暉', categories: ['jpop'], limit: 35 },
  { artistJa: 'LiSA', artistZh: 'LiSA', artistRomaji: 'lisa', searchTerm: 'LiSA 紅蓮華', categories: ['jpop', 'anime'], limit: 45 },
  { artistJa: 'Aimer', artistZh: 'Aimer', artistRomaji: 'aimer', searchTerm: 'Aimer', categories: ['jpop', 'anime'], limit: 45 },
  { artistJa: '椎名林檎', artistZh: '椎名林檎', artistRomaji: 'shiina ringo', searchTerm: '椎名林檎', categories: ['jpop', 'band'], limit: 40 },
  { artistJa: 'milet', artistZh: 'milet', artistRomaji: 'milet', searchTerm: 'milet', categories: ['jpop'], limit: 35 },
  { artistJa: 'imase', artistZh: 'imase', artistRomaji: 'imase', searchTerm: 'imase', categories: ['jpop', 'citypop'], limit: 30 },
  { artistJa: 'なとり', artistZh: 'natori', artistRomaji: 'natori', searchTerm: 'なとり Overdose', categories: ['jpop'], limit: 25 },
  { artistJa: 'キタニタツヤ', artistZh: '木谷龍也', artistRomaji: 'kitani tatsuya', searchTerm: 'キタニタツヤ', categories: ['jpop', 'anime'], limit: 35 },
  { artistJa: 'Creepy Nuts', artistZh: 'Creepy Nuts', artistRomaji: 'creepy nuts', searchTerm: 'Creepy Nuts', categories: ['jpop'], limit: 35 },
  { artistJa: '浜崎あゆみ', artistZh: '濱崎步', artistRomaji: 'hamasaki ayumi', searchTerm: '浜崎あゆみ', categories: ['jpop'], limit: 40 },
  { artistJa: '中島美嘉', artistZh: '中島美嘉', artistRomaji: 'nakashima mika', searchTerm: '中島美嘉', categories: ['jpop'], limit: 35 },
  { artistJa: '倉木麻衣', artistZh: '倉木麻衣', artistRomaji: 'kuraki mai', searchTerm: '倉木麻衣', categories: ['jpop', 'anime'], limit: 35 },
  { artistJa: '安室奈美恵', artistZh: '安室奈美惠', artistRomaji: 'amuro namie', searchTerm: '安室奈美恵', categories: ['jpop'], limit: 35 },
  { artistJa: '乃木坂46', artistZh: '乃木坂46', artistRomaji: 'nogizaka46', searchTerm: '乃木坂46', categories: ['jpop'], limit: 40 },
  { artistJa: 'Perfume', artistZh: 'Perfume', artistRomaji: 'perfume', searchTerm: 'Perfume ポリリズム', categories: ['jpop'], limit: 35 },
  { artistJa: '嵐', artistZh: '嵐 ARASHI', artistRomaji: 'arashi', searchTerm: '嵐 Love so sweet', categories: ['jpop'], limit: 35 },

  // Bands / J-Rock
  { artistJa: 'Official髭男dism', artistZh: 'Official髭男dism', artistRomaji: 'official higedan dism', searchTerm: 'Official髭男dism', categories: ['band', 'jpop'], limit: 45 },
  { artistJa: 'Mrs. GREEN APPLE', artistZh: 'Mrs. GREEN APPLE', artistRomaji: 'mrs green apple', searchTerm: 'Mrs. GREEN APPLE', categories: ['band', 'jpop'], limit: 45 },
  { artistJa: 'King Gnu', artistZh: 'King Gnu', artistRomaji: 'king gnu', searchTerm: 'King Gnu', categories: ['band', 'jpop'], limit: 40 },
  { artistJa: 'RADWIMPS', artistZh: 'RADWIMPS', artistRomaji: 'radwimps', searchTerm: 'RADWIMPS', categories: ['band', 'jpop'], limit: 45 },
  { artistJa: 'ヨルシカ', artistZh: 'Yorushika 夜鹿', artistRomaji: 'yorushika', searchTerm: 'ヨルシカ', categories: ['band', 'jpop'], limit: 45 },
  { artistJa: 'ずっと真夜中でいいのに。', artistZh: '永遠是深夜有多好。', artistRomaji: 'zutto mayonaka de iinoni zutomayo', searchTerm: 'ずっと真夜中でいいのに。', categories: ['band', 'jpop'], limit: 40 },
  { artistJa: 'back number', artistZh: 'back number', artistRomaji: 'back number', searchTerm: 'back number', categories: ['band', 'jpop'], limit: 40 },
  { artistJa: 'ONE OK ROCK', artistZh: 'ONE OK ROCK', artistRomaji: 'one ok rock', searchTerm: 'ONE OK ROCK', categories: ['band'], limit: 40 },
  { artistJa: 'BUMP OF CHICKEN', artistZh: 'BUMP OF CHICKEN', artistRomaji: 'bump of chicken', searchTerm: 'BUMP OF CHICKEN', categories: ['band'], limit: 40 },
  { artistJa: 'サカナクション', artistZh: '魚韻 Sakanaction', artistRomaji: 'sakanaction', searchTerm: 'サカナクション', categories: ['band'], limit: 35 },
  { artistJa: 'スピッツ', artistZh: 'Spitz', artistRomaji: 'spitz', searchTerm: 'スピッツ', categories: ['band'], limit: 35 },
  { artistJa: 'Mr.Children', artistZh: 'Mr.Children', artistRomaji: 'mr children', searchTerm: 'Mr.Children', categories: ['band'], limit: 40 },
  { artistJa: 'SEKAI NO OWARI', artistZh: '世界末日', artistRomaji: 'sekai no owari', searchTerm: 'SEKAI NO OWARI', categories: ['band', 'jpop'], limit: 35 },
  { artistJa: '緑黄色社会', artistZh: '綠黃色社會', artistRomaji: 'ryokuoushoku shakai', searchTerm: '緑黄色社会', categories: ['band', 'jpop'], limit: 35 },
  { artistJa: 'マカロニえんぴつ', artistZh: '通心粉鉛筆', artistRomaji: 'macaroni empitsu', searchTerm: 'マカロニえんぴつ', categories: ['band'], limit: 30 },
  { artistJa: 'Saucy Dog', artistZh: 'Saucy Dog', artistRomaji: 'saucy dog', searchTerm: 'Saucy Dog', categories: ['band'], limit: 30 },
  { artistJa: 'ASIAN KUNG-FU GENERATION', artistZh: '亞細亞功夫世代', artistRomaji: 'asian kung fu generation', searchTerm: 'ASIAN KUNG-FU GENERATION', categories: ['band'], limit: 35 },
  { artistJa: "L'Arc~en~Ciel", artistZh: '彩虹樂團', artistRomaji: 'larc en ciel', searchTerm: "L'Arc~en~Ciel", categories: ['band'], limit: 35 },
  { artistJa: '結束バンド', artistZh: '團結Band', artistRomaji: 'kessoku band', searchTerm: '結束バンド', categories: ['band', 'anime'], limit: 25 },
  { artistJa: '羊文学', artistZh: '羊文學', artistRomaji: 'hitsujibungaku', searchTerm: '羊文学', categories: ['band'], limit: 30 },

  // Vocaloid Producers
  { artistJa: 'DECO*27', artistZh: 'DECO*27', artistRomaji: 'deco 27', searchTerm: 'DECO*27', categories: ['vocaloid'], limit: 45 },
  { artistJa: 'ピノキオピー', artistZh: 'PinocchioP', artistRomaji: 'pinocchiop', searchTerm: 'ピノキオピー', categories: ['vocaloid'], limit: 40 },
  { artistJa: '稲葉曇', artistZh: '稻葉曇', artistRomaji: 'inabakumori', searchTerm: '稲葉曇', categories: ['vocaloid'], limit: 30 },
  { artistJa: 'Kanaria', artistZh: 'Kanaria', artistRomaji: 'kanaria', searchTerm: 'Kanaria KING', categories: ['vocaloid'], limit: 25 },
  { artistJa: 'ハチ', artistZh: 'Hachi (米津玄師)', artistRomaji: 'hachi', searchTerm: 'ハチ 砂の惑星', categories: ['vocaloid'], limit: 30 },
  { artistJa: 'wowaka', artistZh: 'wowaka', artistRomaji: 'wowaka', searchTerm: 'wowaka ローリンガール', categories: ['vocaloid'], limit: 25 },
  { artistJa: 'ナユタン星人', artistZh: 'Nayutalien', artistRomaji: 'nayutalien', searchTerm: 'ナユタン星人', categories: ['vocaloid'], limit: 30 },
  { artistJa: 'じん', artistZh: 'Jin 自然之敵P', artistRomaji: 'jin', searchTerm: 'じん カゲロウデイズ', categories: ['vocaloid'], limit: 25 },

  // VTuber / Utaite
  { artistJa: '星街すいせい', artistZh: '星街彗星', artistRomaji: 'hoshimachi suisei', searchTerm: '星街すいせい', categories: ['vtuber_utaite'], limit: 40 },
  { artistJa: 'Eve', artistZh: 'Eve', artistRomaji: 'eve', searchTerm: 'Eve 廻廻奇譚', categories: ['vtuber_utaite', 'jpop'], limit: 40 },
  { artistJa: 'まふまふ', artistZh: 'Mafumafu', artistRomaji: 'mafumafu', searchTerm: 'まふまふ', categories: ['vtuber_utaite'], limit: 35 },
  { artistJa: '宝鐘マリン', artistZh: '寶鐘瑪琳', artistRomaji: 'houshou marine', searchTerm: '宝鐘マリン', categories: ['vtuber_utaite'], limit: 25 },
  { artistJa: 'Mori Calliope', artistZh: '森美聲', artistRomaji: 'mori calliope', searchTerm: 'Mori Calliope', categories: ['vtuber_utaite'], limit: 30 },
  { artistJa: '葛葉', artistZh: '葛葉', artistRomaji: 'kuzuha', searchTerm: '葛葉 コントレイル', categories: ['vtuber_utaite'], limit: 20 },
  { artistJa: '花譜', artistZh: '花譜 KAF', artistRomaji: 'kaf', searchTerm: '花譜', categories: ['vtuber_utaite'], limit: 35 },

  // City Pop (1990+ / Neo-City Pop / Shibuya-kei)
  { artistJa: 'KIRINJI', artistZh: '麒麟兒 KIRINJI', artistRomaji: 'kirinji', searchTerm: 'KIRINJI エイリアンズ', categories: ['citypop', 'band'], limit: 35 },
  { artistJa: 'Suchmos', artistZh: 'Suchmos', artistRomaji: 'suchmos', searchTerm: 'Suchmos STAY TUNE', categories: ['citypop', 'band'], limit: 30 },
  { artistJa: 'Nulbarich', artistZh: 'Nulbarich', artistRomaji: 'nulbarich', searchTerm: 'Nulbarich', categories: ['citypop', 'band'], limit: 30 },
  { artistJa: '土岐麻子', artistZh: '土岐麻子', artistRomaji: 'toki asako', searchTerm: '土岐麻子', categories: ['citypop'], limit: 30 },
  { artistJa: 'SIRUP', artistZh: 'SIRUP', artistRomaji: 'sirup', searchTerm: 'SIRUP', categories: ['citypop', 'jpop'], limit: 30 },
  { artistJa: 'Lucky Kilimanjaro', artistZh: 'Lucky Kilimanjaro', artistRomaji: 'lucky kilimanjaro', searchTerm: 'Lucky Kilimanjaro', categories: ['citypop', 'band'], limit: 25 },
];
