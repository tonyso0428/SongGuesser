import { describe, it, expect } from 'vitest';
import type { Song } from '../../shared/types';
import { createSeededRng } from '../../shared/prng';
import {
  COOLDOWN_RATIO,
  MAX_COOLDOWN_WINDOW,
  MAX_HISTORY_ENTRIES,
  computeCooldownWindow,
  computeRefractoryFloor,
  computeWeibullRecovery,
  createCooldownState,
  partitionByCooldown,
  pickReplacementWithCooldown,
  pickSongsWithCooldown,
  recordPlayedSongs,
} from '../../shared/cooldown';

function makeSong(overrides: Partial<Song> & { id: string }): Song {
  return {
    itunesTrackId: Number(overrides.id.replace(/\D/g, '')) || 1,
    language: 'ja',
    titleJa: `曲_${overrides.id}`,
    titleZh: `歌曲_${overrides.id}`,
    titleRomaji: `kyoku ${overrides.id}`,
    aliases: [],
    artistJa: 'YOASOBI',
    artistZh: 'YOASOBI',
    artistRomaji: 'yoasobi',
    year: 2020,
    categories: ['jpop'],
    workTitleZh: null,
    workTitleJa: null,
    workType: null,
    previewUrl: `https://audio-ssl.itunes.apple.com/${overrides.id}.m4a`,
    artworkUrl: `https://is1-ssl.mzstatic.com/${overrides.id}.jpg`,
    appleMusicUrl: `https://music.apple.com/${overrides.id}`,
    difficulty: 1,
    ...overrides,
  };
}

describe('shared/cooldown', () => {
  it('scales cooldown window dynamically with current pool size and caps at MAX_COOLDOWN_WINDOW', () => {
    expect(COOLDOWN_RATIO).toBe(0.65);
    expect(MAX_COOLDOWN_WINDOW).toBe(800);
    expect(computeCooldownWindow(0)).toBe(0);
    expect(computeCooldownWindow(1)).toBe(0);
    expect(computeCooldownWindow(2)).toBe(1);
    expect(computeCooldownWindow(12)).toBe(7);
    expect(computeCooldownWindow(40)).toBe(26);
    expect(computeCooldownWindow(500)).toBe(325);
    expect(computeCooldownWindow(3800)).toBe(800);
    expect(computeCooldownWindow(10000)).toBe(800);
  });

  it('never flushes or truncates cooldown history when switching between large and small pools', () => {
    const poolA = Array.from({ length: 100 }, (_, i) =>
      makeSong({ id: `jpop-${i + 1}`, categories: ['jpop'], artistJa: `Artist${i % 10}` })
    );
    const poolB = Array.from({ length: 12 }, (_, i) =>
      makeSong({ id: `yoasobi-${i + 1}`, categories: ['anime'], artistJa: 'YOASOBI' })
    );

    let state = createCooldownState();
    const rng = createSeededRng('switch-test');

    // Game 1: Large pool A (N=100, W=65), pick 10 songs
    const game1 = pickSongsWithCooldown({
      eligible: poolA,
      targetCount: 10,
      scopeType: 'categories',
      activeLangs: ['ja'],
      categories: ['jpop'],
      cooldownState: state,
      rng,
    });
    expect(game1).toHaveLength(10);
    state = recordPlayedSongs(
      state,
      game1.map((s) => s.id)
    );
    const game1Ids = new Set(game1.map((s) => s.id));

    // Game 2: Switch to tiny artist pool B (N=12, W=7), pick 5 songs
    const game2 = pickSongsWithCooldown({
      eligible: poolB,
      targetCount: 5,
      scopeType: 'artist',
      activeLangs: ['ja'],
      categories: ['anime'],
      cooldownState: state,
      rng,
    });
    expect(game2).toHaveLength(5);
    state = recordPlayedSongs(
      state,
      game2.map((s) => s.id)
    );

    // Game 3: Switch BACK to large pool A — all 10 Game 1 songs MUST still be in cooldown!
    const partA = partitionByCooldown(poolA, state);
    expect(partA.cooldownWindow).toBe(65);
    expect(partA.inCooldown.map((s) => s.id).sort()).toEqual([...game1Ids].sort());

    const game3 = pickSongsWithCooldown({
      eligible: poolA,
      targetCount: 10,
      scopeType: 'categories',
      activeLangs: ['ja'],
      categories: ['jpop'],
      cooldownState: state,
      rng,
    });
    expect(game3).toHaveLength(10);
    for (const s of game3) {
      expect(game1Ids.has(s.id)).toBe(false);
    }
  });

  it('falls back gracefully in tiny pools using neverPlayed -> agedOut -> LRU oldest inCooldown', () => {
    const tinyPool = Array.from({ length: 10 }, (_, i) => makeSong({ id: `t-${i + 1}` }));
    // W(10) = floor(10 * 0.65) = 6
    let state = createCooldownState();
    // Play t-1 .. t-8 in exact order (t-1 oldest, t-8 newest)
    state = recordPlayedSongs(state, ['t-1', 't-2', 't-3', 't-4', 't-5', 't-6', 't-7', 't-8']);

    const part = partitionByCooldown(tinyPool, state);
    expect(part.cooldownWindow).toBe(6);
    expect(part.neverPlayed.map((s) => s.id)).toEqual(['t-9', 't-10']);
    // Top 6 newest are t-8..t-3 -> agedOut is t-1, t-2; inCooldown (LRU oldest-first) is t-3..t-8
    expect(part.agedOut.map((s) => s.id)).toEqual(['t-1', 't-2']);
    expect(part.inCooldown.map((s) => s.id)).toEqual(['t-3', 't-4', 't-5', 't-6', 't-7', 't-8']);

    const picked = pickSongsWithCooldown({
      eligible: tinyPool,
      targetCount: 8,
      scopeType: 'artist',
      activeLangs: ['ja'],
      categories: ['jpop'],
      cooldownState: state,
      rng: createSeededRng('tiny-lru'),
    });
    expect(picked).toHaveLength(8);
    const pickedIds = new Set(picked.map((s) => s.id));
    // Must include neverPlayed (t-9, t-10), agedOut (t-1, t-2), and 4 oldest inCooldown (t-3..t-6)
    for (const id of ['t-9', 't-10', 't-1', 't-2', 't-3', 't-4', 't-5', 't-6']) {
      expect(pickedIds.has(id)).toBe(true);
    }
    // Must exclude the 2 most recently played songs (t-7, t-8)
    expect(pickedIds.has('t-7')).toBe(false);
    expect(pickedIds.has('t-8')).toBe(false);
  });

  it('preserves multi-language balance while respecting cooldown', () => {
    const jaSongs = Array.from({ length: 20 }, (_, i) =>
      makeSong({ id: `ja-${i + 1}`, language: 'ja', categories: ['jpop'] })
    );
    const yueSongs = Array.from({ length: 20 }, (_, i) =>
      makeSong({ id: `yue-${i + 1}`, language: 'yue', categories: ['canto_ktv'] })
    );
    const eligible = [...jaSongs, ...yueSongs];

    // Put first 10 ja songs into cooldown
    const playedJa = jaSongs.slice(0, 10).map((s) => s.id);
    const state = recordPlayedSongs(createCooldownState(), playedJa);
    const playedSet = new Set(playedJa);

    const picked = pickSongsWithCooldown({
      eligible,
      targetCount: 10,
      scopeType: 'categories',
      activeLangs: ['ja', 'yue'],
      categories: ['jpop', 'canto_ktv'],
      cooldownState: state,
      rng: createSeededRng('multilang-cd'),
    });
    expect(picked).toHaveLength(10);
    expect(picked.filter((s) => s.language === 'ja')).toHaveLength(5);
    expect(picked.filter((s) => s.language === 'yue')).toHaveLength(5);
    for (const s of picked) {
      expect(playedSet.has(s.id)).toBe(false);
    }
  });

  it('caps global history at MAX_HISTORY_ENTRIES and prefers non-cooldown songs for replacements', () => {
    let state = createCooldownState();
    const bulkIds = Array.from({ length: MAX_HISTORY_ENTRIES + 50 }, (_, i) => `bulk-${i + 1}`);
    state = recordPlayedSongs(state, bulkIds);
    const keys = Object.keys(state.lastPlayedSeq);
    expect(keys.length).toBe(MAX_HISTORY_ENTRIES);
    // Oldest 50 evicted, newest kept
    expect(state.lastPlayedSeq['bulk-1']).toBeUndefined();
    expect(state.lastPlayedSeq[`bulk-${MAX_HISTORY_ENTRIES + 50}`]).toBeDefined();

    // Replacement picker
    const pool = Array.from({ length: 6 }, (_, i) => makeSong({ id: `rep-${i + 1}` }));
    const cd = recordPlayedSongs(createCooldownState(), ['rep-3', 'rep-4', 'rep-5']);
    const excludeIds = new Set(['rep-1', 'rep-2']);
    const replacement = pickReplacementWithCooldown(pool, excludeIds, cd, createSeededRng('rep'));
    expect(replacement?.id).toBe('rep-6');
  });

  it('weights Tier 1 mega-hits higher than Tier 3 deep cuts in mixed pools while preserving cooldown', () => {
    const tier1 = Array.from({ length: 30 }, (_, i) =>
      makeSong({ id: `hit-${i + 1}`, difficulty: 1, categories: ['jpop'] })
    );
    const tier3 = Array.from({ length: 30 }, (_, i) =>
      makeSong({ id: `deep-${i + 1}`, difficulty: 3, categories: ['jpop'] })
    );
    const mixed = [...tier1, ...tier3];

    let totalTier1Picked = 0;
    const trials = 30;
    for (let t = 0; t < trials; t++) {
      const picked = pickSongsWithCooldown({
        eligible: mixed,
        targetCount: 10,
        scopeType: 'categories',
        activeLangs: ['ja'],
        categories: ['jpop'],
        cooldownState: createCooldownState(),
        rng: createSeededRng(`weight-trial-${t}`),
      });
      totalTier1Picked += picked.filter((s) => s.difficulty === 1).length;
    }

    // Uniform 50/50 would average ~150/300 (50%); weighted (2.4 vs 0.5) should exceed 215/300 (>71%)
    expect(totalTier1Picked).toBeGreaterThan(215);
  });

  it('enforces hard refractory period then smoothly recovers via Weibull survival curve', () => {
    const tau = computeRefractoryFloor(100);
    expect(tau).toBe(65);
    expect(computeWeibullRecovery(1, 100)).toBe(0);
    expect(computeWeibullRecovery(65, 100)).toBe(0);
    expect(computeWeibullRecovery(75, 100)).toBeGreaterThan(0);
    expect(computeWeibullRecovery(90, 100)).toBeGreaterThan(computeWeibullRecovery(75, 100));
    expect(computeWeibullRecovery(120, 100)).toBeGreaterThan(0.95);
    expect(computeWeibullRecovery(Infinity, 100)).toBe(1.15);
  });

  it('allows recovered aged-out hits to re-enter active weighted sampling instead of starving until neverPlayed=0', () => {
    const pool = Array.from({ length: 100 }, (_, i) =>
      makeSong({
        id: `s-${i + 1}`,
        difficulty: i === 0 ? 1 : 3,
        artistJa: `Artist_${i}`,
        categories: ['jpop'],
      })
    );
    // Play s-1 first, then play 84 other songs (s-2 .. s-85) -> s-1 has delta = 85 > tau(100)=22
    // Meanwhile s-86 .. s-100 (15 songs) are still neverPlayed!
    const playedSeq = pool.slice(0, 85).map((s) => s.id);
    const state = recordPlayedSongs(createCooldownState(), playedSeq);

    const weights = new Map<string, number>();
    for (const s of pool) {
      weights.set(s.id, s.id === 's-1' ? 5.0 : 0.2);
    }

    let s1PickedCount = 0;
    for (let t = 0; t < 25; t++) {
      const picked = pickSongsWithCooldown({
        eligible: pool,
        targetCount: 10,
        scopeType: 'categories',
        activeLangs: ['ja'],
        categories: ['jpop'],
        cooldownState: state,
        rng: createSeededRng(`weibull-reentry-${t}`),
        weightsById: weights,
      });
      if (picked.some((s) => s.id === 's-1')) s1PickedCount += 1;
      // Recently played songs within refractory floor (s-64 .. s-85, delta <= 22) must NOT appear
      for (const s of picked) {
        const idx = Number(s.id.slice(2));
        expect(idx < 64 || idx > 85).toBe(true);
      }
    }

    // s-1 (recovered mega-hit) must re-enter actively even though 15 neverPlayed songs remain!
    expect(s1PickedCount).toBeGreaterThan(10);
  });

  it('falls back cleanly via LRU when all N=5 songs are inside refractory period', () => {
    const tiny = Array.from({ length: 5 }, (_, i) => makeSong({ id: `mini-${i + 1}` }));
    const state = recordPlayedSongs(
      createCooldownState(),
      tiny.map((s) => s.id)
    );
    const picked = pickSongsWithCooldown({
      eligible: tiny,
      targetCount: 5,
      scopeType: 'artist',
      activeLangs: ['ja'],
      categories: ['jpop'],
      cooldownState: state,
      rng: createSeededRng('mini-lru'),
    });
    expect(picked).toHaveLength(5);
    expect(new Set(picked.map((s) => s.id)).size).toBe(5);
  });
});
