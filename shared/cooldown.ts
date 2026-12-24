import type { Song, SongCategory, SongLanguage } from './types';
import { getSongPopularityWeight, weightedShuffleSongs } from './distractors';
import {
  pickBalancedSubmodularSongs,
  pickSubmodularDiverseSongs,
  sequenceRoundsForFlow,
} from './recommendation';

export const COOLDOWN_RATIO = 0.65;
export const MAX_COOLDOWN_WINDOW = 800;
export const MAX_HISTORY_ENTRIES = 2000;
export const NEVER_PLAYED_NOVELTY_PRIOR = 1.15;

export interface CooldownState {
  seq: number;
  lastPlayedSeq: Record<string, number>;
}

export function createCooldownState(): CooldownState {
  return {
    seq: 0,
    lastPlayedSeq: {},
  };
}

/**
 * Dynamic cooldown window based purely on the currently selected eligible song pool size.
 * - Tiny pools (<= 1): 0
 * - Scales proportionally (~65% of pool size), capped at MAX_COOLDOWN_WINDOW (800).
 */
export function computeCooldownWindow(poolSize: number): number {
  if (poolSize <= 1) return 0;
  return Math.min(MAX_COOLDOWN_WINDOW, Math.max(1, Math.floor(poolSize * COOLDOWN_RATIO)));
}

/**
 * Hard refractory floor (tau_min): equals the dynamic pool-scoped cooldown window W(N).
 * Songs played within this recent distance are strictly suppressed (recovery = 0) unless
 * the pool is too small and requires LRU fallback.
 */
export function computeRefractoryFloor(poolSize: number): number {
  return computeCooldownWindow(poolSize);
}

/**
 * Smooth Weibull survival recovery factor R(delta; N):
 *   - Never played (delta = Infinity): novelty prior 1.15
 *   - Within hard refractory floor (delta <= W(N)): 0 (strictly suppressed)
 *   - Beyond W(N): 1 - exp(-((delta - W(N)) / lambda)^2) smoothly recovering toward 1.0
 */
export function computeWeibullRecovery(deltaSincePlayed: number, poolSize: number): number {
  if (!Number.isFinite(deltaSincePlayed)) return NEVER_PLAYED_NOVELTY_PRIOR;
  if (poolSize <= 1) return 1;
  const tauMin = computeRefractoryFloor(poolSize);
  if (deltaSincePlayed <= tauMin) return 0;
  const lambda = Math.max(1, 0.35 * Math.max(1, tauMin));
  const ratio = (deltaSincePlayed - tauMin) / lambda;
  const recovered = 1 - Math.exp(-(ratio * ratio));
  return Math.max(0.05, Math.min(1, recovered));
}

/**
 * Appends played song IDs to the room/session monotonic play log.
 * Never resets or truncates based on any temporary pool size; only prunes the
 * globally oldest entries if total history exceeds MAX_HISTORY_ENTRIES.
 */
export function recordPlayedSongs(state: CooldownState, songIds: string[]): CooldownState {
  if (songIds.length === 0) return state;

  let seq = state.seq;
  const nextMap: Record<string, number> = { ...state.lastPlayedSeq };

  for (const id of songIds) {
    if (!id) continue;
    seq += 1;
    nextMap[id] = seq;
  }

  const keys = Object.keys(nextMap);
  if (keys.length > MAX_HISTORY_ENTRIES) {
    keys.sort((a, b) => nextMap[a] - nextMap[b]);
    const excess = keys.length - MAX_HISTORY_ENTRIES;
    for (let i = 0; i < excess; i++) {
      delete nextMap[keys[i]];
    }
  }

  return {
    seq,
    lastPlayedSeq: nextMap,
  };
}

export interface CooldownPartition {
  neverPlayed: Song[];
  agedOut: Song[];
  inCooldown: Song[]; // sorted oldest-first (LRU) for graceful fallback in tiny pools
  cooldownWindow: number;
}

/**
 * Projects the global room/session play log onto the CURRENT eligible pool only.
 * Does not mutate or truncate `state`.
 */
export function partitionByCooldown(eligible: Song[], state: CooldownState): CooldownPartition {
  const cooldownWindow = computeCooldownWindow(eligible.length);
  const neverPlayed: Song[] = [];
  const played: Song[] = [];

  for (const song of eligible) {
    if (state.lastPlayedSeq[song.id] === undefined) {
      neverPlayed.push(song);
    } else {
      played.push(song);
    }
  }

  // Sort played descending by lastPlayedSeq (newest first)
  played.sort((a, b) => (state.lastPlayedSeq[b.id] ?? 0) - (state.lastPlayedSeq[a.id] ?? 0));

  // Top `cooldownWindow` newest songs are in active cooldown; reverse to LRU oldest-first
  const inCooldown = played.slice(0, cooldownWindow).reverse();
  // Songs beyond the active cooldown window have aged out; reverse to oldest-first
  const agedOut = played.slice(cooldownWindow).reverse();

  return {
    neverPlayed,
    agedOut,
    inCooldown,
    cooldownWindow,
  };
}

export interface PickSongsWithCooldownParams {
  eligible: Song[];
  targetCount: number;
  scopeType: 'categories' | 'artist';
  activeLangs: SongLanguage[];
  categories: SongCategory[];
  cooldownState: CooldownState;
  rng: () => number;
  weightsById?: ReadonlyMap<string, number>;
}

/**
 * Draws `targetCount` unique songs using a seeded PRNG with Refractory Weibull Survival Recovery:
 *   1. Active pool: combines never-played songs (1.15x novelty prior) AND songs past the hard
 *      refractory floor (weighted by smooth Weibull recovery R(delta; N) * baseWeight).
 *   2. Refractory LRU fallback: songs still inside tau_min, oldest-first, used ONLY when the
 *      active pool has fewer than `targetCount` songs.
 */
export function pickSongsWithCooldown(params: PickSongsWithCooldownParams): Song[] {
  const { eligible, scopeType, activeLangs, categories, cooldownState, rng, weightsById } = params;
  const target = Math.min(params.targetCount, eligible.length);
  if (target <= 0) return [];

  const poolSize = eligible.length;
  const activeSongs: Song[] = [];
  const inRefractory: Array<{ song: Song; lastSeq: number }> = [];
  const effectiveWeights = new Map<string, number>();

  for (const song of eligible) {
    const lastSeq = cooldownState.lastPlayedSeq[song.id];
    const baseW = Math.max(1e-4, weightsById?.get(song.id) ?? getSongPopularityWeight(song));

    if (lastSeq === undefined) {
      activeSongs.push(song);
      effectiveWeights.set(song.id, baseW * NEVER_PLAYED_NOVELTY_PRIOR);
    } else {
      const delta = Math.max(1, cooldownState.seq - lastSeq + 1);
      const recovery = computeWeibullRecovery(delta, poolSize);
      if (recovery > 0) {
        activeSongs.push(song);
        effectiveWeights.set(song.id, Math.max(1e-4, baseW * recovery));
      } else {
        inRefractory.push({ song, lastSeq });
      }
    }
  }

  // Sort refractory songs oldest-first (LRU) for graceful tiny-pool fallback
  inRefractory.sort((a, b) => a.lastSeq - b.lastSeq);

  const picked: Song[] = [];
  const usedIds = new Set<string>();

  const appendUnique = (songs: Song[]) => {
    for (const s of songs) {
      if (picked.length >= target) break;
      if (!usedIds.has(s.id)) {
        usedIds.add(s.id);
        picked.push(s);
      }
    }
  };

  if (activeSongs.length > 0) {
    const needed = Math.min(target, activeSongs.length);
    const drawn =
      scopeType === 'categories'
        ? pickBalancedSubmodularSongs(activeSongs, activeLangs, categories, needed, {
            weightsById: effectiveWeights,
            scopeType,
            rng,
          })
        : pickSubmodularDiverseSongs(activeSongs, needed, {
            weightsById: effectiveWeights,
            scopeType,
            rng,
          });
    appendUnique(drawn);
  }

  if (picked.length < target && inRefractory.length > 0) {
    appendUnique(inRefractory.map((x) => x.song).slice(0, target - picked.length));
  }

  // Flow-paced sequencing: accessible opener, interleaved languages/artists, climax finale
  return sequenceRoundsForFlow(picked, rng);
}

/**
 * Picks a single replacement song (for single-player `swap_song` power-up),
 * using Weibull survival weights over the active pool, falling back to oldest refractory LRU.
 */
export function pickReplacementWithCooldown(
  eligible: Song[],
  excludeIds: Set<string>,
  cooldownState: CooldownState,
  rng: () => number,
  weightsById?: ReadonlyMap<string, number>
): Song | null {
  const candidates = eligible.filter((s) => !excludeIds.has(s.id));
  if (candidates.length === 0) return null;

  const poolSize = eligible.length;
  const activeSongs: Song[] = [];
  const inRefractory: Array<{ song: Song; lastSeq: number }> = [];
  const effectiveWeights = new Map<string, number>();

  for (const song of candidates) {
    const lastSeq = cooldownState.lastPlayedSeq[song.id];
    const baseW = Math.max(1e-4, weightsById?.get(song.id) ?? getSongPopularityWeight(song));

    if (lastSeq === undefined) {
      activeSongs.push(song);
      effectiveWeights.set(song.id, baseW * NEVER_PLAYED_NOVELTY_PRIOR);
    } else {
      const delta = Math.max(1, cooldownState.seq - lastSeq + 1);
      const recovery = computeWeibullRecovery(delta, poolSize);
      if (recovery > 0) {
        activeSongs.push(song);
        effectiveWeights.set(song.id, Math.max(1e-4, baseW * recovery));
      } else {
        inRefractory.push({ song, lastSeq });
      }
    }
  }

  if (activeSongs.length > 0) {
    return weightedShuffleSongs(activeSongs, rng, effectiveWeights)[0];
  }
  inRefractory.sort((a, b) => a.lastSeq - b.lastSeq);
  return inRefractory[0]?.song ?? null;
}
