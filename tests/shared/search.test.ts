import { describe, it, expect } from 'vitest';
import type { Song } from '../../shared/types';
import { buildSearchIndex, normalizeQuery, searchSongs } from '../../shared/search';

const sampleSongs: Song[] = [
  {
    id: 'jp-1',
    itunesTrackId: 1001,
    titleJa: '残酷な天使のテーゼ',
    titleZh: '殘酷天使的行動綱領',
    titleRomaji: 'zankoku na tenshi no teeze',
    aliases: ['EVA', '新世紀福音戰士'],
    artistJa: '高橋洋子',
    artistZh: '高橋洋子',
    artistRomaji: 'takahashi youko',
    year: 1995,
    categories: ['anime', 'jpop'],
    workTitleZh: '新世紀福音戰士',
    workTitleJa: '新世紀エヴァンゲリオン',
    workType: 'anime',
    previewUrl: 'https://audio-ssl.itunes.apple.com/1.m4a',
    artworkUrl: 'https://is1-ssl.mzstatic.com/1.jpg',
    appleMusicUrl: 'https://music.apple.com/1',
    difficulty: 1,
  },
  {
    id: 'jp-2',
    itunesTrackId: 1002,
    titleJa: '夜に駆ける',
    titleZh: '向夜晚奔去',
    titleRomaji: 'yoru ni kakeru',
    aliases: ['夜驅', 'Racing into the Night'],
    artistJa: 'YOASOBI',
    artistZh: 'YOASOBI',
    artistRomaji: 'yoasobi',
    year: 2019,
    categories: ['jpop'],
    workTitleZh: null,
    workTitleJa: null,
    workType: null,
    previewUrl: 'https://audio-ssl.itunes.apple.com/2.m4a',
    artworkUrl: 'https://is1-ssl.mzstatic.com/2.jpg',
    appleMusicUrl: 'https://music.apple.com/2',
    difficulty: 1,
  },
  ...Array.from({ length: 10 }, (_, idx) => ({
    id: `jp-extra-${idx}`,
    itunesTrackId: 2000 + idx,
    titleJa: `テスト曲 ${idx}`,
    titleZh: `測試歌曲 ${idx}`,
    titleRomaji: `tesuto kyoku ${idx}`,
    aliases: [],
    artistJa: 'テスト歌手',
    artistZh: '測試歌手',
    artistRomaji: 'tesuto kashu',
    year: 2020,
    categories: ['jpop'] as Song['categories'],
    workTitleZh: null,
    workTitleJa: null,
    workType: null,
    previewUrl: `https://audio-ssl.itunes.apple.com/${2000 + idx}.m4a`,
    artworkUrl: `https://is1-ssl.mzstatic.com/${2000 + idx}.jpg`,
    appleMusicUrl: `https://music.apple.com/${2000 + idx}`,
    difficulty: 2 as const,
  })),
];

describe('shared/search', () => {
  const index = buildSearchIndex(sampleSongs);

  it('normalizes full-width, case, punctuation, and simplified Chinese', () => {
    expect(normalizeQuery('  残酷！！ ')).toBe('殘酷');
    expect(normalizeQuery('ＹＯＲＵ　ＮＩ　ＫＡＫＥＲＵ')).toBe('yorunikakeru');
  });

  it('matches Romaji, Kana, Traditional/Simplified Chinese, aliases, and artist', () => {
    expect(searchSongs(index, 'zankoku')[0]?.id).toBe('jp-1');
    expect(searchSongs(index, '残酷')[0]?.id).toBe('jp-1');
    expect(searchSongs(index, '殘酷')[0]?.id).toBe('jp-1');
    expect(searchSongs(index, 'EVA')[0]?.id).toBe('jp-1');
    expect(searchSongs(index, 'YORU NI KAKERU')[0]?.id).toBe('jp-2');
    expect(searchSongs(index, '向夜晚奔去')[0]?.id).toBe('jp-2');
    expect(searchSongs(index, 'yoasobi')[0]?.id).toBe('jp-2');
  });

  it('returns empty array for blank or unmatched queries', () => {
    expect(searchSongs(index, '')).toEqual([]);
    expect(searchSongs(index, '   ')).toEqual([]);
    expect(searchSongs(index, 'zzzznotfound')).toEqual([]);
  });

  it('limits results to 8 by default', () => {
    const results = searchSongs(index, 'tesuto');
    expect(results.length).toBe(8);
  });

  it('matches Romaji queries for kanji-titled classics in real songs.json', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const raw = await fs.readFile(path.resolve(process.cwd(), 'public/data/songs-ja.json'), 'utf-8');
    const realSongs = JSON.parse(raw) as Song[];
    const realIndex = buildSearchIndex(realSongs);

    expect(searchSongs(realIndex, 'zankoku').some((s) => s.titleJa.includes('残酷な天使'))).toBe(true);
    expect(searchSongs(realIndex, 'gurenge').some((s) => s.titleJa.includes('紅蓮華'))).toBe(true);
    expect(searchSongs(realIndex, 'yoru ni kakeru').some((s) => s.titleJa.includes('夜に駆ける'))).toBe(true);
    expect(searchSongs(realIndex, 'senbonzakura').some((s) => s.titleJa.includes('千本桜'))).toBe(true);
  });

  it('surfaces high-popularity mega-hits first via Bayesian popularity prior when many titles share a prefix', () => {
    const obscureLoves: Song[] = Array.from({ length: 15 }, (_, i) => ({
      ...sampleSongs[0],
      id: `obs-love-${i}`,
      itunesTrackId: 5000 + i,
      language: 'en',
      titleJa: `Love Track ${i}`,
      titleZh: null,
      titleRomaji: `love track ${i}`,
      aliases: [],
      artistJa: `Obscure_${i}`,
      artistZh: null,
      artistRomaji: `obscure ${i}`,
      difficulty: 3,
      artistRank: 200,
      songRank: 40,
    }));
    const megaHit: Song = {
      ...sampleSongs[0],
      id: 'mega-love-yourself',
      itunesTrackId: 9999,
      language: 'en',
      titleJa: 'Love Yourself',
      titleZh: null,
      titleRomaji: 'love yourself',
      aliases: [],
      artistJa: 'Justin Bieber',
      artistZh: '小賈斯汀',
      artistRomaji: 'justin bieber',
      difficulty: 1,
      artistRank: 5,
      songRank: 1,
    };
    const loveIdx = buildSearchIndex([...obscureLoves, megaHit]);
    const hits = searchSongs(loveIdx, 'love');
    expect(hits[0]?.id).toBe('mega-love-yourself');
  });

  it('recovers single-character typos on >=4-char queries via Sørensen-Dice bigram fallback without short-query noise', () => {
    const extraSongs: Song[] = [
      ...sampleSongs,
      {
        ...sampleSongs[1],
        id: 'en-shake',
        itunesTrackId: 8001,
        language: 'en',
        titleJa: 'Shake It Off',
        titleZh: null,
        titleRomaji: 'shake it off',
        aliases: [],
        artistJa: 'Taylor Swift',
        artistZh: '泰勒絲',
        artistRomaji: 'taylor swift',
        artistRank: 1,
        songRank: 1,
      },
      {
        ...sampleSongs[1],
        id: 'ja-pretender',
        itunesTrackId: 8002,
        language: 'ja',
        titleJa: 'Pretender',
        titleZh: null,
        titleRomaji: 'pretender',
        aliases: [],
        artistJa: 'Official髭男dism',
        artistZh: null,
        artistRomaji: 'higedan',
        artistRank: 4,
        songRank: 1,
      },
      {
        ...sampleSongs[1],
        id: 'zh-qingtian',
        itunesTrackId: 8003,
        language: 'zh',
        titleJa: '晴天',
        titleZh: '晴天',
        titleRomaji: 'qing tian',
        aliases: [],
        artistJa: '周杰倫',
        artistZh: '周杰倫',
        artistRomaji: 'jay chou',
        artistRank: 1,
        songRank: 1,
      },
    ];
    const idx = buildSearchIndex(extraSongs);

    expect(searchSongs(idx, 'yorunikaker')[0]?.id).toBe('jp-2');
    expect(searchSongs(idx, 'pretendr')[0]?.id).toBe('ja-pretender');
    expect(searchSongs(idx, 'shakeitof')[0]?.id).toBe('en-shake');
    // Short 2-char Chinese query must match cleanly without fuzzy false positives
    const zhHits = searchSongs(idx, '晴天');
    expect(zhHits).toHaveLength(1);
    expect(zhHits[0]?.id).toBe('zh-qingtian');
  });
});
