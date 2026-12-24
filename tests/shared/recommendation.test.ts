import { describe, expect, it } from 'vitest';
import type { Song } from '../../shared/types';
import { createSeededRng } from '../../shared/prng';
import {
  pickSmartStartOffset,
  pickSubmodularDiverseSongs,
  sequenceRoundsForFlow,
} from '../../shared/recommendation';
import { computeSongIntrinsicDifficulty } from '../../shared/difficulty';

function makeSong(overrides: Partial<Song> & { id: string }): Song {
  return {
    itunesTrackId: Number(overrides.id.replace(/\D/g, '')) || 1,
    language: 'ja',
    titleJa: `Title_${overrides.id}`,
    titleZh: null,
    titleRomaji: '',
    aliases: [],
    artistJa: 'DefaultArtist',
    artistZh: null,
    artistRomaji: '',
    year: 2020,
    categories: ['jpop'],
    vocalType: 'male_solo',
    workTitleZh: null,
    workTitleJa: null,
    workType: null,
    previewUrl: 'https://example.com/p.m4a',
    artworkUrl: 'https://example.com/a.jpg',
    appleMusicUrl: 'https://music.apple.com',
    difficulty: 1,
    artistRank: 10,
    songRank: 3,
    ...overrides,
  };
}

describe('shared/recommendation', () => {
  it('applies submodular artist repulsion to prevent one prolific artist from dominating a match while never starving small artist pools', () => {
    const songs: Song[] = [];
    const weights = new Map<string, number>();

    // Artist_1 has 40 high-weight songs; 11 other artists have 3 songs each
    for (let i = 0; i < 40; i++) {
      const s = makeSong({ id: `a1-${i}`, artistJa: 'Artist_1', year: 2015 + (i % 10) });
      songs.push(s);
      weights.set(s.id, 1.0);
    }
    for (let a = 2; a <= 12; a++) {
      for (let i = 0; i < 3; i++) {
        const s = makeSong({ id: `a${a}-${i}`, artistJa: `Artist_${a}`, year: 2010 + a });
        songs.push(s);
        weights.set(s.id, 0.8);
      }
    }

    let totalUniqueArtists = 0;
    const trials = 40;
    for (let t = 0; t < trials; t++) {
      const picked = pickSubmodularDiverseSongs(songs, 10, {
        weightsById: weights,
        scopeType: 'categories',
        rng: createSeededRng(`submod-${t}`),
      });
      expect(picked).toHaveLength(10);
      totalUniqueArtists += new Set(picked.map((s) => s.artistJa)).size;
    }
    expect(totalUniqueArtists / trials).toBeGreaterThanOrEqual(8.5);

    // Tiny artist pool (only 2 artists, 10 songs each, draw 10): must still draw full 10 balanced songs
    const twoArtistPool = [
      ...Array.from({ length: 10 }, (_, i) => makeSong({ id: `x-${i}`, artistJa: 'SoloA' })),
      ...Array.from({ length: 10 }, (_, i) => makeSong({ id: `y-${i}`, artistJa: 'SoloB' })),
    ];
    const pickedTwo = pickSubmodularDiverseSongs(twoArtistPool, 10, {
      scopeType: 'artist',
      rng: createSeededRng('two-artists'),
    });
    expect(pickedTwo).toHaveLength(10);
    expect(new Set(pickedTwo.map((s) => s.id)).size).toBe(10);
  });

  it('sequences rounds for flow: warm-up opener, climax finale, and no >=3 consecutive same-language streak', () => {
    const songs: Song[] = [
      makeSong({ id: 'ja-1', language: 'ja', artistJa: 'JA1', artistRank: 1, songRank: 1 }),
      makeSong({ id: 'ja-2', language: 'ja', artistJa: 'JA2', artistRank: 15, songRank: 8 }),
      makeSong({ id: 'ja-3', language: 'ja', artistJa: 'JA3', artistRank: 50, songRank: 20 }),
      makeSong({ id: 'ja-4', language: 'ja', artistJa: 'JA4', artistRank: 140, songRank: 40 }),
      makeSong({ id: 'yue-1', language: 'yue', artistJa: 'YUE1', artistRank: 2, songRank: 1 }),
      makeSong({ id: 'yue-2', language: 'yue', artistJa: 'YUE2', artistRank: 20, songRank: 10 }),
      makeSong({ id: 'yue-3', language: 'yue', artistJa: 'YUE3', artistRank: 70, songRank: 25 }),
      makeSong({ id: 'yue-4', language: 'yue', artistJa: 'YUE4', artistRank: 110, songRank: 50 }),
      makeSong({ id: 'en-1', language: 'en', artistJa: 'EN1', artistRank: 3, songRank: 1 }),
      makeSong({ id: 'en-2', language: 'en', artistJa: 'EN2', artistRank: 30, songRank: 12 }),
      makeSong({ id: 'en-3', language: 'en', artistJa: 'EN3', artistRank: 90, songRank: 30 }),
      makeSong({ id: 'en-4', language: 'en', artistJa: 'EN4', artistRank: 200, songRank: 60 }),
    ];

    const sequenced = sequenceRoundsForFlow(songs, createSeededRng('flow-seq'));
    expect(sequenced).toHaveLength(12);
    expect(new Set(sequenced.map((s) => s.id)).size).toBe(12);

    // Opener must be an accessible warm-up hook; finale must be a harder climax
    expect(computeSongIntrinsicDifficulty(sequenced[0])).toBeLessThan(0.2);
    expect(computeSongIntrinsicDifficulty(sequenced[sequenced.length - 1])).toBeGreaterThan(0.5);

    // No >= 3 consecutive same-language rounds
    for (let i = 2; i < sequenced.length; i++) {
      const same3 =
        sequenced[i].language === sequenced[i - 1].language &&
        sequenced[i - 1].language === sequenced[i - 2].language;
      expect(same3).toBe(false);
    }
  });

  it('samples Beta(2,2)-like smart start offsets safely inside [3.5, 16.5] when 12s extension is possible', () => {
    const rng = createSeededRng('offset-test');
    let sumRandom = 0;
    let sumChorus = 0;
    const N = 200;

    for (let i = 0; i < N; i++) {
      const rOff = pickSmartStartOffset('random', 3, rng, true);
      expect(rOff).toBeGreaterThanOrEqual(3.5);
      expect(rOff).toBeLessThanOrEqual(16.5);
      sumRandom += rOff;

      const cOff = pickSmartStartOffset('chorus', 3, rng, true);
      expect(cOff).toBeGreaterThanOrEqual(7.5);
      expect(cOff).toBeLessThanOrEqual(16.5);
      sumChorus += cOff;
    }

    const avgRandom = sumRandom / N;
    const avgChorus = sumChorus / N;
    expect(avgRandom).toBeGreaterThan(8.5);
    expect(avgRandom).toBeLessThan(11.5);
    expect(avgChorus).toBeGreaterThan(10.5);
    expect(avgChorus).toBeLessThan(13.5);
  });
});
