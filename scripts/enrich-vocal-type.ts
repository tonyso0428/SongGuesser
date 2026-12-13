import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, VocalType } from '../shared/types';

const ARTIST_VOCAL_TYPE: Record<string, VocalType> = {
  // female_solo
  Ado: 'female_solo',
  宇多田ヒカル: 'female_solo',
  あいみょん: 'female_solo',
  LiSA: 'female_solo',
  Aimer: 'female_solo',
  椎名林檎: 'female_solo',
  milet: 'female_solo',
  浜崎あゆみ: 'female_solo',
  中島美嘉: 'female_solo',
  倉木麻衣: 'female_solo',
  幾田りら: 'female_solo',
  yama: 'female_solo',
  'tuki.': 'female_solo',
  Uru: 'female_solo',
  ano: 'female_solo',
  '『ユイカ』': 'female_solo',
  'りりあ。': 'female_solo',
  asmi: 'female_solo',
  MISIA: 'female_solo',
  ZARD: 'female_solo',
  '大塚 愛': 'female_solo',
  西野カナ: 'female_solo',
  YUI: 'female_solo',
  miwa: 'female_solo',
  Superfly: 'female_solo',
  さユり: 'female_solo',
  美波: 'female_solo',
  ReoNa: 'female_solo',
  藍井エイル: 'female_solo',
  土岐麻子: 'female_solo',
  高橋洋子: 'female_solo',
  木村弓: 'female_solo',
  小松未歩: 'female_solo',

  // male_solo
  米津玄師: 'male_solo',
  '藤井 風': 'male_solo',
  Vaundy: 'male_solo',
  優里: 'male_solo',
  星野源: 'male_solo',
  菅田将暉: 'male_solo',
  imase: 'male_solo',
  なとり: 'male_solo',
  キタニタツヤ: 'male_solo',
  川崎鷹也: 'male_solo',
  'Tani Yuuki': 'male_solo',
  平井堅: 'male_solo',
  福山雅治: 'male_solo',
  '秦 基博': 'male_solo',
  SIRUP: 'male_solo',
  小田和正: 'male_solo',
  桑田佳祐: 'male_solo',
  きただにひろし: 'male_solo',
  和田光司: 'male_solo',

  // band_female
  ヨルシカ: 'band_female',
  'ずっと真夜中でいいのに。': 'band_female',
  緑黄色社会: 'band_female',
  結束バンド: 'band_female',
  トゲナシトゲアリ: 'band_female',
  'MyGO!!!!!': 'band_female',
  羊文学: 'band_female',
  いきものがかり: 'band_female',
  あたらよ: 'band_female',
  ロクデナシ: 'band_female',
  EGOIST: 'band_female',
  supercell: 'band_female',
  'DREAMS COME TRUE': 'band_female',
  ZONE: 'band_female',
  'Cö shu Nie': 'band_female',

  // band_male
  Official髭男dism: 'band_male',
  'Mrs. GREEN APPLE': 'band_male',
  'King Gnu': 'band_male',
  RADWIMPS: 'band_male',
  'back number': 'band_male',
  'ONE OK ROCK': 'band_male',
  'BUMP OF CHICKEN': 'band_male',
  サカナクション: 'band_male',
  スピッツ: 'band_male',
  'Mr.Children': 'band_male',
  'SEKAI NO OWARI': 'band_male',
  マカロニえんぴつ: 'band_male',
  'Saucy Dog': 'band_male',
  'ASIAN KUNG-FU GENERATION': 'band_male',
  "L'Arc~en~Ciel": 'band_male',
  amazarashi: 'band_male',
  SPYAIR: 'band_male',
  'KANA-BOON': 'band_male',
  Novelbright: 'band_male',
  'SUPER BEAVER': 'band_male',
  sumika: 'band_male',
  wacci: 'band_male',
  '[Alexandros]': 'band_male',
  'MY FIRST STORY': 'band_male',
  女王蜂: 'band_male',
  'MAN WITH A MISSION': 'band_male',
  'UNISON SQUARE GARDEN': 'band_male',
  ポルノグラフィティ: 'band_male',
  UVERworld: 'band_male',
  GReeeeN: 'band_male',
  スキマスイッチ: 'band_male',
  FLOW: 'band_male',
  Omoinotake: 'band_male',
  'DISH//': 'band_male',
  KIRINJI: 'band_male',
  Suchmos: 'band_male',
  Nulbarich: 'band_male',
  'Lucky Kilimanjaro': 'band_male',
  '10-FEET': 'band_male',
  WANDS: 'band_male',
  BAAD: 'band_male',
  DOES: 'band_male',
  SiM: 'band_male',
  'TK from 凛として時雨': 'band_male',
  'BURNOUT SYNDROMES': 'band_male',

  // duo_group
  YOASOBI: 'duo_group',
  'Creepy Nuts': 'duo_group',
  MAISONdes: 'duo_group',
  乃木坂46: 'duo_group',
  Perfume: 'duo_group',
  嵐: 'duo_group',
  'Da-iCE': 'duo_group',
  'CHiCO with HoneyWorks': 'duo_group',
  'MYTH & ROID': 'duo_group',
  'SawanoHiroyuki[nZk]': 'duo_group',
  fripSide: 'duo_group',
  ClariS: 'duo_group',
  'Linked Horizon': 'duo_group',
  'Goose house': 'duo_group',

  // vocaloid
  'DECO*27': 'vocaloid',
  ピノキオピー: 'vocaloid',
  稲葉曇: 'vocaloid',
  Kanaria: 'vocaloid',
  ハチ: 'vocaloid',
  wowaka: 'vocaloid',
  ナユタン星人: 'vocaloid',
  じん: 'vocaloid',
  Orangestar: 'vocaloid',
  すりぃ: 'vocaloid',
  カンザキイオリ: 'vocaloid',
  須田景凪: 'vocaloid',
  MIMI: 'vocaloid',
  羽生まゐご: 'vocaloid',
  ゆこぴ: 'vocaloid',
  吉田夜世: 'vocaloid',

  // vtuber_utaite
  星街すいせい: 'vtuber_utaite',
  Eve: 'vtuber_utaite',
  まふまふ: 'vtuber_utaite',
  花譜: 'vtuber_utaite',
  Reol: 'vtuber_utaite',
  majiko: 'vtuber_utaite',
  ナナヲアカリ: 'vtuber_utaite',
  'P丸様。': 'vtuber_utaite',
  DAZBEE: 'vtuber_utaite',
  理芽: 'vtuber_utaite',
  鹿乃: 'vtuber_utaite',
  しぐれうい: 'vtuber_utaite',
};

export function inferVocalType(song: Song): VocalType {
  if (ARTIST_VOCAL_TYPE[song.artistJa]) {
    return ARTIST_VOCAL_TYPE[song.artistJa];
  }
  if (song.categories.includes('vocaloid')) return 'vocaloid';
  if (song.categories.includes('vtuber_utaite')) return 'vtuber_utaite';
  if (song.categories.includes('band')) return 'band_male';
  if (song.categories.includes('citypop')) return 'male_solo';
  return 'female_solo';
}

async function main() {
  const songsPath = path.resolve(process.cwd(), 'public', 'data', 'songs.json');
  const raw = await fs.readFile(songsPath, 'utf-8');
  const songs = JSON.parse(raw) as Song[];

  const counts: Record<VocalType, number> = {
    female_solo: 0,
    male_solo: 0,
    band_female: 0,
    band_male: 0,
    duo_group: 0,
    vocaloid: 0,
    vtuber_utaite: 0,
  };

  for (const s of songs) {
    const vt = inferVocalType(s);
    s.vocalType = vt;
    counts[vt] += 1;
  }

  await fs.writeFile(songsPath, JSON.stringify(songs), 'utf-8');
  console.log('Tagged vocalType on', songs.length, 'songs:', counts);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
