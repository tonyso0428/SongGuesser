import { describe, expect, it } from 'vitest';
import type { Song } from '../../shared/types';
import {
  buildBaseScopePool,
  computeBetaDensity,
  computeSongIntrinsicDifficulty,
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

  it('computes bounded conjugate Beta density shapes across Easy, Hard, and Hell without NaN', () => {
    // Easy (15): steeply peaked near x -> 0
    expect(computeBetaDensity(0.01, 15)).toBeGreaterThan(computeBetaDensity(0.5, 15));
    expect(computeBetaDensity(0.5, 15)).toBeGreaterThan(computeBetaDensity(0.95, 15));

    // Hard (68): unimodal arch peaked in the middle (~0.55) above both extremes
    expect(computeBetaDensity(0.55, 68)).toBeGreaterThan(computeBetaDensity(0.01, 68));
    expect(computeBetaDensity(0.55, 68)).toBeGreaterThan(computeBetaDensity(0.99, 68));

    // Hell (100): monotonically favoring tail x -> 1
    expect(computeBetaDensity(0.99, 100)).toBeGreaterThan(computeBetaDensity(0.5, 100));
    expect(computeBetaDensity(0.5, 100)).toBeGreaterThan(computeBetaDensity(0.01, 100));

    for (const lvl of [0, 15, 45, 68, 88, 100]) {
      for (const x of [0, 0.001, 0.5, 0.999, 1]) {
        const d = computeBetaDensity(x, lvl);
        expect(Number.isFinite(d)).toBe(true);
        expect(d).toBeGreaterThan(0);
        expect(d).toBeLessThanOrEqual(1.000001);
      }
    }
  });

  it('keeps total artist draw weight invariant to discography size (100 songs vs 5 songs)', () => {
    const songs: Song[] = [];
    // Two adjacent top artists: Prolific (100 songs) vs Compact (5 songs)
    for (let s = 1; s <= 100; s++) {
      songs.push({
        id: `p-${s}`,
        itunesTrackId: 10000 + s,
        language: 'ja',
        titleJa: `Prolific_${s}`,
        titleZh: null,
        titleRomaji: '',
        aliases: [],
        artistJa: 'Artist_Prolific',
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
        artistRank: 1,
        songRank: s,
      });
    }
    for (let s = 1; s <= 5; s++) {
      songs.push({
        id: `c-${s}`,
        itunesTrackId: 20000 + s,
        language: 'ja',
        titleJa: `Compact_${s}`,
        titleZh: null,
        titleRomaji: '',
        aliases: [],
        artistJa: 'Artist_Compact',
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
        artistRank: 2,
        songRank: s,
      });
    }

    const res = filterAndWeightPool(songs, {
      languages: ['ja'],
      scopeType: 'categories',
      categories: ['jpop'],
      artists: [],
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice',
      breadth: 100,
      depth: 80,
    });

    const sumProlific = res.eligible
      .filter((s) => s.artistJa === 'Artist_Prolific')
      .reduce((acc, s) => acc + (res.weightsById.get(s.id) ?? 0), 0);
    const sumCompact = res.eligible
      .filter((s) => s.artistJa === 'Artist_Compact')
      .reduce((acc, s) => acc + (res.weightsById.get(s.id) ?? 0), 0);

    // At breadth=100, Artist_Compact (x=1) actually has >= Artist_Prolific (x=0) Beta weight,
    // and crucially Prolific's 100 songs must NOT inflate its total weight 20x over Compact!
    expect(sumProlific / sumCompact).toBeLessThan(2.0);
  });

  it('unlocks collab tracks via leadArtists without consuming solo artist breadth slots K', () => {
    const baseSong = (id: string, artistJa: string, artistRank: number, leadArtists?: string[]): Song => ({
      id,
      itunesTrackId: Number(id.replace(/\D/g, '')) || 1,
      language: 'en',
      titleJa: `Title_${id}`,
      titleZh: null,
      titleRomaji: '',
      aliases: [],
      artistJa,
      artistZh: null,
      artistRomaji: '',
      year: 2024,
      categories: ['en_pop'],
      vocalType: 'male_solo',
      workTitleZh: null,
      workTitleJa: null,
      workType: null,
      previewUrl: 'https://example.com/p.m4a',
      artworkUrl: 'https://example.com/a.jpg',
      appleMusicUrl: 'https://music.apple.com',
      difficulty: 1,
      artistRank,
      songRank: 1,
      leadArtists,
    });

    // 2 solo artists (Bruno Mars #1, Adele #2) + 1 collab track attached to Bruno Mars
    const catalog = [
      baseSong('en-1', 'Bruno Mars', 1),
      baseSong('en-2', 'ROSÉ & Bruno Mars', 1, ['Bruno Mars']),
      baseSong('en-3', 'Adele', 2),
    ];

    // At breadth = 0 -> K = 1 solo artist (Bruno Mars), collab automatically unlocks alongside Bruno Mars!
    const resB0 = filterAndWeightPool(catalog, {
      languages: ['en'],
      scopeType: 'categories',
      categories: ['en_pop'],
      artists: [],
      yearMin: 1970,
      yearMax: 2026,
      answerMode: 'choice',
      breadth: 0,
      depth: 0,
    });
    expect(resB0.totalScopeArtistCount).toBe(2);
    expect(resB0.unlockedArtistCount).toBe(1);
    expect(resB0.eligible.map((s) => s.id).sort()).toEqual(['en-1', 'en-2']);
  });

  it('computes monotonic intrinsic song difficulty theta_s in [0, 1]', () => {
    const catalog = makeMockCatalog();
    const easiest = catalog.find((s) => s.id === 'ja-a1-s1')!;
    const mid = catalog.find((s) => s.id === 'ja-a10-s6')!;
    const hardest = catalog.find((s) => s.id === 'ja-a20-s15')!;

    expect(computeSongIntrinsicDifficulty(easiest)).toBe(0);
    expect(computeSongIntrinsicDifficulty(mid)).toBeGreaterThan(computeSongIntrinsicDifficulty(easiest));
    expect(computeSongIntrinsicDifficulty(hardest)).toBeGreaterThan(computeSongIntrinsicDifficulty(mid));
    expect(computeSongIntrinsicDifficulty(hardest)).toBeLessThanOrEqual(1);
  });
});
