import { describe, expect, it } from 'vitest';
import type { Song } from '../../shared/types';
import {
  buildBaseScopePool,
  computeUnlockedArtistCount,
  computeUnlockedSongCount,
  DIFFICULTY_PRESETS,
  filterAndWeightPool,
  resolveDifficulty,
} from '../../shared/difficulty';

function makeMockCatalog(): Song[] {
  const songs: Song[] = [];
  // 20 Japanese artists (artistRank 1..20), each with 15 songs (songRank 1..15)
  for (let a = 1; a <= 20; a++) {
    for (let s = 1; s <= 15; s++) {
      songs.push({
        id: `ja-a${a}-s${s}`,
        itunesTrackId: a * 1000 + s,
        language: 'ja',
        titleJa: `Song_${a}_${s}`,
        titleZh: null,
        titleRomaji: '',
        aliases: [],
        artistJa: `Artist_${a}`,
        artistZh: null,
        artistRomaji: '',
        year: 2020,
        categories: a % 2 === 0 ? ['vocaloid'] : ['jpop'],
        vocalType: 'female_solo',
        workTitleZh: s === 1 && a <= 10 ? `Work_${a}` : null,
        workTitleJa: null,
        workType: s === 1 && a <= 10 ? 'anime' : null,
        previewUrl: 'https://example.com/p.m4a',
        artworkUrl: 'https://example.com/a.jpg',
        appleMusicUrl: 'https://music.apple.com',
        difficulty: a <= 3 && s <= 2 ? 1 : a <= 10 && s <= 6 ? 2 : 3,
        artistRank: a,
        songRank: s,
      });
    }
  }
  return songs;
}

describe('shared/difficulty', () => {
  it('computes monotonic boundary-accurate artist & song counts for 0..100', () => {
    expect(computeUnlockedArtistCount(200, 0)).toBe(1);
    expect(computeUnlockedArtistCount(200, 15)).toBe(16);
    expect(computeUnlockedArtistCount(200, 100)).toBe(200);

    expect(computeUnlockedSongCount(80, 0)).toBe(1);
    expect(computeUnlockedSongCount(80, 15)).toBe(3);
    expect(computeUnlockedSongCount(80, 100)).toBe(80);
  });

  it('resolves legacy difficultyFilter when breadth/depth are omitted and auto-matches preset coordinates', () => {
    expect(resolveDifficulty({ difficultyFilter: 'easy' })).toEqual({
      preset: 'easy',
      breadth: DIFFICULTY_PRESETS.easy.breadth,
      depth: DIFFICULTY_PRESETS.easy.depth,
    });
    expect(resolveDifficulty({ breadth: 85, depth: 20 })).toEqual({
      preset: 'hard_breadth',
      breadth: 85,
      depth: 20,
    });
    expect(resolveDifficulty({ breadth: 33, depth: 77 })).toEqual({
      preset: 'custom',
      breadth: 33,
      depth: 77,
    });
  });

  it('unlocks only top famous artists and top songs at low breadth/depth, and widens distractorPool at B=0, D=0', () => {
    const catalog = makeMockCatalog();
    const settings = {
      languages: ['ja' as const],
      scopeType: 'categories' as const,
      categories: ['jpop' as const, 'vocaloid' as const],
      artists: [],
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice' as const,
      optionCount: 4,
      breadth: 0,
      depth: 0,
    };
    const base = buildBaseScopePool(catalog, settings);
    const res = filterAndWeightPool(base, settings, catalog);
    expect(res.unlockedArtistCount).toBe(1);
    expect(res.eligible.map((s) => s.id)).toEqual(['ja-a1-s1']);
    expect(res.distractorPool.length).toBeGreaterThanOrEqual(8);
  });

  it('ranks relative to active category subset (e.g. vocaloid-only still unlocks top vocaloid artists)', () => {
    const catalog = makeMockCatalog(); // even artists 2,4,...,20 are vocaloid
    const settings = {
      languages: ['ja' as const],
      scopeType: 'categories' as const,
      categories: ['vocaloid' as const],
      artists: [],
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice' as const,
      optionCount: 4,
      breadth: 0,
      depth: 0,
    };
    const base = buildBaseScopePool(catalog, settings);
    const res = filterAndWeightPool(base, settings, catalog);
    expect(res.eligible.map((s) => s.id)).toEqual(['ja-a2-s1']);
  });

  it('bypasses breadth filter in artist mode while still applying depth filter', () => {
    const catalog = makeMockCatalog();
    const settings = {
      languages: ['ja' as const],
      scopeType: 'artist' as const,
      categories: ['jpop' as const],
      artists: ['Artist_19'], // low global fame artist manually picked
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice' as const,
      optionCount: 4,
      breadth: 5,
      depth: 0,
    };
    const base = buildBaseScopePool(catalog, settings);
    const res = filterAndWeightPool(base, settings, catalog);
    expect(res.eligible.map((s) => s.id)).toEqual(['ja-a19-s1']);
  });

  it('shifts Gaussian weights from top hits at Normal toward deep cuts at Hell', () => {
    const catalog = makeMockCatalog();
    const baseSettings = {
      languages: ['ja' as const],
      scopeType: 'categories' as const,
      categories: ['jpop' as const, 'vocaloid' as const],
      artists: [],
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice' as const,
      optionCount: 4,
    };
    const base = buildBaseScopePool(catalog, baseSettings);

    const normalRes = filterAndWeightPool(base, { ...baseSettings, breadth: 50, depth: 50 }, catalog);
    expect(normalRes.weightsById.get('ja-a1-s1')!).toBeGreaterThan(
      normalRes.weightsById.get('ja-a8-s4')!
    );

    const hellRes = filterAndWeightPool(base, { ...baseSettings, breadth: 100, depth: 100 }, catalog);
    // At Hell (100/100), shifted Gaussian center (mu_B=0.65, mu_D=0.70) gives deep artist/song higher weight than #1 mega-hit
    expect(hellRes.weightsById.get('ja-a14-s11')!).toBeGreaterThan(
      hellRes.weightsById.get('ja-a1-s1')!
    );
  });

  it('preserves at least 8 distinct works (when available) in work answerMode even at B=0, D=0', () => {
    const catalog = makeMockCatalog(); // has 10 works (Work_1 .. Work_10)
    const settings = {
      languages: ['ja' as const],
      scopeType: 'categories' as const,
      categories: ['jpop' as const, 'vocaloid' as const],
      artists: [],
      artistDistractorMode: 'artist_only' as const,
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'work' as const,
      optionCount: 4,
      breadth: 0,
      depth: 0,
    };
    const base = buildBaseScopePool(catalog, settings);
    const res = filterAndWeightPool(base, settings, catalog);
    const works = new Set(res.eligible.map((s) => s.workTitleZh).filter(Boolean));
    expect(works.size).toBeGreaterThanOrEqual(8);
  });
});
