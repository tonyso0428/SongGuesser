import { describe, expect, it } from 'vitest';
import type { Song } from '../../shared/types';
import { createSeededRng } from '../../shared/prng';
import {
  computeDistractorConfusionScore,
  sampleSmartDistractors,
} from '../../shared/distractors';

function makeSong(overrides: Partial<Song> & { id: string }): Song {
  return {
    itunesTrackId: Number(overrides.id.replace(/\D/g, '')) || 1,
    language: 'yue',
    titleJa: `歌_${overrides.id}`,
    titleZh: null,
    titleRomaji: '',
    aliases: [],
    artistJa: `Artist_${overrides.id}`,
    artistZh: null,
    artistRomaji: '',
    year: 1985,
    categories: ['canto_classic'],
    vocalType: 'male_solo',
    workTitleZh: null,
    workTitleJa: null,
    workType: null,
    previewUrl: 'https://example.com/p.m4a',
    artworkUrl: 'https://example.com/a.jpg',
    appleMusicUrl: 'https://music.apple.com',
    difficulty: 1,
    artistRank: 10,
    songRank: 5,
    ...overrides,
  };
}

describe('shared/distractors (5D psychometric confusion kernel)', () => {
  it('prevents era giveaway by strongly preferring same-era distractors (sigma_y = 6 years)', () => {
    const answer = makeSong({
      id: 'ans-1985',
      artistJa: '張國榮',
      year: 1985,
      categories: ['canto_classic'],
      vocalType: 'male_solo',
    });
    const sameEra = Array.from({ length: 10 }, (_, i) =>
      makeSong({
        id: `old-${i}`,
        artistJa: `OldStar_${i}`,
        year: 1983 + (i % 6),
        categories: ['canto_classic'],
        vocalType: 'male_solo',
      })
    );
    const modernEra = Array.from({ length: 10 }, (_, i) =>
      makeSong({
        id: `new-${i}`,
        artistJa: `NewStar_${i}`,
        year: 2023 + (i % 3),
        categories: ['canto_classic'],
        vocalType: 'male_solo',
      })
    );
    const pool = [answer, ...sameEra, ...modernEra];

    let sumGap = 0;
    const trials = 30;
    for (let t = 0; t < trials; t++) {
      const picked = sampleSmartDistractors(answer, pool, 3, true, createSeededRng(`era-${t}`));
      expect(picked).toHaveLength(3);
      for (const d of picked) {
        sumGap += Math.abs(d.year - answer.year);
      }
    }
    expect(sumGap / (trials * 3)).toBeLessThan(7);
  });

  it('prevents fame-asymmetry giveaway by matching intrinsic difficulty proximity', () => {
    const deepAnswer = makeSong({
      id: 'deep-ans',
      language: 'ja',
      artistJa: 'IndieBand',
      year: 2020,
      categories: ['band'],
      vocalType: 'band_male',
      artistRank: 150,
      songRank: 40,
      difficulty: 3,
    });
    const megaHitCandidate = makeSong({
      id: 'mega-hit',
      language: 'ja',
      artistJa: 'YOASOBI',
      year: 2020,
      categories: ['band'],
      vocalType: 'band_male',
      artistRank: 1,
      songRank: 1,
      difficulty: 1,
    });
    const similarDeepCandidate = makeSong({
      id: 'deep-peer',
      language: 'ja',
      artistJa: 'IndiePeer',
      year: 2020,
      categories: ['band'],
      vocalType: 'band_male',
      artistRank: 145,
      songRank: 35,
      difficulty: 3,
    });

    expect(computeDistractorConfusionScore(deepAnswer, similarDeepCandidate)).toBeGreaterThan(
      computeDistractorConfusionScore(deepAnswer, megaHitCandidate)
    );
  });

  it('enforces distinct artists across choices in normal mode while allowing same artist in artist_only mode', () => {
    const answer = makeSong({ id: 'a-0', artistJa: 'Vaundy', titleJa: '怪獣の花唄' });
    const pool = [
      answer,
      makeSong({ id: 'a-1', artistJa: 'Vaundy', titleJa: '踊り子' }),
      makeSong({ id: 'a-2', artistJa: 'Vaundy', titleJa: '東京フラッシュ' }),
      makeSong({ id: 'a-3', artistJa: 'Vaundy', titleJa: '不可幸力' }),
      makeSong({ id: 'b-1', artistJa: '米津玄師', titleJa: 'Lemon' }),
      makeSong({ id: 'b-2', artistJa: '米津玄師', titleJa: 'KICK BACK' }),
      makeSong({ id: 'c-1', artistJa: '藤井 風', titleJa: 'きらり' }),
      makeSong({ id: 'd-1', artistJa: '優里', titleJa: 'ドライフラワー' }),
    ];

    const normalPicked = sampleSmartDistractors(answer, pool, 3, true, createSeededRng('distinct-a'), {
      allowSameArtist: false,
    });
    expect(normalPicked).toHaveLength(3);
    const artistsNormal = new Set([answer.artistJa, ...normalPicked.map((s) => s.artistJa)]);
    expect(artistsNormal.size).toBe(4);

    const artistOnlyPool = pool.filter((s) => s.artistJa === 'Vaundy');
    const artistOnlyPicked = sampleSmartDistractors(
      answer,
      artistOnlyPool,
      3,
      true,
      createSeededRng('same-a'),
      { allowSameArtist: true }
    );
    expect(artistOnlyPicked).toHaveLength(3);
    expect(artistOnlyPicked.every((s) => s.artistJa === 'Vaundy')).toBe(true);
  });
});
