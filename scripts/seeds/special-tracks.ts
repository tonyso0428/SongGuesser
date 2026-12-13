import type { SongCategory } from '../../shared/types';

export interface SpecialTrackSeed {
  searchTerm: string;
  titleJa: string;
  titleZh: string | null;
  aliases: string[];
  categories: SongCategory[];
}

export const SPECIAL_TRACK_SEEDS: SpecialTrackSeed[] = [
  // Vocaloid Legends
  { searchTerm: '黒うさP 千本桜', titleJa: '千本桜', titleZh: '千本櫻', aliases: ['初音未來', 'Senbonzakura'], categories: ['vocaloid'] },
  { searchTerm: 'ryo メルト', titleJa: 'メルト', titleZh: 'Melt 融化', aliases: ['初音', 'supercell'], categories: ['vocaloid'] },
  { searchTerm: 'DECO*27 ゴーストルール', titleJa: 'ゴーストルール', titleZh: '幽靈法則 Ghost Rule', aliases: ['鬼規則'], categories: ['vocaloid'] },
  { searchTerm: 'DECO*27 ヴァンパイア', titleJa: 'ヴァンパイア', titleZh: '吸血鬼 Vampire', aliases: ['Vampire'], categories: ['vocaloid'] },
  { searchTerm: 'ピノキオピー 神っぽいな', titleJa: '神っぽいな', titleZh: '像神一樣吶', aliases: ['God-ish'], categories: ['vocaloid'] },
  { searchTerm: '稲葉曇 ラグトレイン', titleJa: 'ラグトレイン', titleZh: '延遲列車 Lagtrain', aliases: ['Lagtrain'], categories: ['vocaloid'] },
  { searchTerm: 'Kanaria KING', titleJa: 'KING', titleZh: 'KING', aliases: ['國王'], categories: ['vocaloid'] },
  { searchTerm: 'wowaka ローリンガール', titleJa: 'ローリンガール', titleZh: 'Rolling Girl 翻滾女孩', aliases: ['Rolling Girl'], categories: ['vocaloid'] },
  { searchTerm: 'バルーン シャルル', titleJa: 'シャルル', titleZh: 'Charles 夏爾', aliases: ['須田景凪'], categories: ['vocaloid'] },
  { searchTerm: 'みきとP ロキ', titleJa: 'ロキ', titleZh: 'ROKI', aliases: ['洛基'], categories: ['vocaloid'] },
  { searchTerm: 'neru 東京テディベア', titleJa: '東京テディベア', titleZh: '東京泰迪熊', aliases: ['鏡音鈴'], categories: ['vocaloid'] },
  { searchTerm: '40mP からくりピエロ', titleJa: 'からくりピエロ', titleZh: '活動小丑', aliases: ['發條小丑'], categories: ['vocaloid'] },
  { searchTerm: 'Orangestar アスノヨゾラ哨戒班', titleJa: 'アスノヨゾラ哨戒班', titleZh: '明日的夜空哨戒班', aliases: ['夜空哨戒班'], categories: ['vocaloid'] },
  { searchTerm: 'kz livetune Tell Your World', titleJa: 'Tell Your World', titleZh: 'Tell Your World', aliases: ['初音'], categories: ['vocaloid'] },
  { searchTerm: 'sasakure.UK トンデモワンダーズ', titleJa: 'トンデモワンダーズ', titleZh: '奇蹟大亂鬥', aliases: ['世界計畫'], categories: ['vocaloid'] },
  { searchTerm: 'ゆこぴ 強風オールバック', titleJa: '強風オールバック', titleZh: '強風大背頭', aliases: ['強風吹拂'], categories: ['vocaloid'] },
  { searchTerm: '吉田夜世 オーバーライド', titleJa: 'オーバーライド', titleZh: 'Override 覆寫', aliases: ['重音Teto'], categories: ['vocaloid'] },
  { searchTerm: 'サツキ メズマライザー', titleJa: 'メズマライザー', titleZh: '催眠者 Mesmerizer', aliases: ['初音Teto'], categories: ['vocaloid'] },

  // VTuber / Utaite Hits
  { searchTerm: '星街すいせい Stellar Stellar', titleJa: 'Stellar Stellar', titleZh: 'Stellar Stellar', aliases: ['星街'], categories: ['vtuber_utaite'] },
  { searchTerm: '星街すいせい ビビデバ', titleJa: 'ビビデバ', titleZh: 'BIBBIDIBA', aliases: ['星街'], categories: ['vtuber_utaite'] },
  { searchTerm: '宝鐘マリン 美少女無罪♡パイレーツ', titleJa: '美少女無罪♡パイレーツ', titleZh: '美少女無罪♡海賊', aliases: ['船長'], categories: ['vtuber_utaite'] },
  { searchTerm: 'しぐれうい 粛聖!! ロリ神レクイエム☆', titleJa: '粛聖!! ロリ神レクイエム☆', titleZh: '肅聖!! 蘿莉神鎮魂曲☆', aliases: ['時雨羽衣', '羽衣媽媽'], categories: ['vtuber_utaite'] },
  { searchTerm: 'Ado うっせぇわ', titleJa: 'うっせぇわ', titleZh: '煩死了 Usseewa', aliases: ['閉嘴'], categories: ['vtuber_utaite', 'jpop'] },
  { searchTerm: 'Ado 踊', titleJa: '踊', titleZh: '踊 Odo', aliases: ['舞'], categories: ['vtuber_utaite', 'jpop'] },
  { searchTerm: 'Ado 唱', titleJa: '唱', titleZh: '唱 Show', aliases: ['USJ'], categories: ['vtuber_utaite', 'jpop'] },
  { searchTerm: 'YOASOBI 夜に駆ける', titleJa: '夜に駆ける', titleZh: '向夜晚奔去', aliases: ['夜驅', 'Racing into the Night'], categories: ['jpop'] },
  { searchTerm: 'YOASOBI 群青', titleJa: '群青', titleZh: '群青', aliases: ['藍色時期'], categories: ['jpop'] },
  { searchTerm: 'YOASOBI 怪物', titleJa: '怪物', titleZh: '怪物', aliases: ['BEASTARS'], categories: ['jpop', 'anime'] },

  // Neo-City Pop (1990+)
  { searchTerm: 'KIRINJI エイリアンズ', titleJa: 'エイリアンズ', titleZh: 'Aliens 外星人', aliases: ['麒麟兒'], categories: ['citypop', 'band'] },
  { searchTerm: 'Suchmos STAY TUNE', titleJa: 'STAY TUNE', titleZh: 'STAY TUNE', aliases: ['Honda'], categories: ['citypop', 'band'] },
  { searchTerm: '藤井 風 きらり', titleJa: 'きらり', titleZh: 'Kirari 閃耀', aliases: ['閃亮'], categories: ['citypop', 'jpop'] },
  { searchTerm: '藤井 風 死ぬのがいいわ', titleJa: '死ぬのがいいわ', titleZh: '不如去死', aliases: ['Shinunoga E-Wa'], categories: ['citypop', 'jpop'] },
  { searchTerm: 'imase NIGHT DANCER', titleJa: 'NIGHT DANCER', titleZh: 'NIGHT DANCER', aliases: ['夜舞者'], categories: ['citypop', 'jpop'] },
  { searchTerm: '東京事変 群青日和', titleJa: '群青日和', titleZh: '群青日和', aliases: ['椎名林檎'], categories: ['band', 'citypop'] },
  { searchTerm: 'Cymbals Rally', titleJa: 'RALLY', titleZh: 'RALLY', aliases: ['澀谷系'], categories: ['citypop', 'band'] },
  { searchTerm: '小沢健二 今夜はブギー・バック', titleJa: '今夜はブギー・バック', titleZh: '今晚 Boogie Back', aliases: ['澀谷系'], categories: ['citypop', 'jpop'] },
  { searchTerm: 'Original Love 接吻', titleJa: '接吻', titleZh: '接吻', aliases: ['Kiss'], categories: ['citypop', 'jpop'] },
  { searchTerm: 'cero Summer Soul', titleJa: 'Summer Soul', titleZh: 'Summer Soul', aliases: ['Neo City Pop'], categories: ['citypop', 'band'] },
];
