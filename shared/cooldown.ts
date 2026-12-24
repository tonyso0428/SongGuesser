import type { Song, SongCategory, SongLanguage } from './types';
import { pickBalancedMultiLanguageSongs, weightedShuffleSongs } from './distractors';

export const COOLDOWN_RATIO = 0.65;
export const MAX_COOLDOWN_WINDOW = 800;
export const MAX_HISTORY_ENTRIES = 2000;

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

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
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
 * Draws `targetCount` unique songs using a seeded PRNG across 3 priority tiers:
 *   1. `neverPlayed` (balanced across languages/categories when scopeType === 'categories')
 *   2. `agedOut` (previously played songs outside the dynamic cooldown window)
 *   3. `inCooldown` (strict LRU oldest-first fallback, only if Tier 1 + Tier 2 < targetCount)
 */
export function pickSongsWithCooldown(params: PickSongsWithCooldownParams): Song[] {
  const { eligible, scopeType, activeLangs, categories, cooldownState, rng, weightsById } = params;
  const target = Math.min(params.targetCount, eligible.length);
  if (target <= 0) return [];

  const { neverPlayed, agedOut, inCooldown } = partitionByCooldown(eligible, cooldownState);

  const drawFromTier = (tier: Song[], needed: number): Song[] => {
    if (needed <= 0 || tier.length === 0) return [];
    if (scopeType === 'categories') {
      return pickBalancedMultiLanguageSongs(tier, activeLangs, categories, needed, rng, weightsById);
    }
    return weightedShuffleSongs(tier, rng, weightsById).slice(0, Math.min(needed, tier.length));
  };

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

  // Tier 1: never played in this room/session
  appendUnique(drawFromTier(neverPlayed, target - picked.length));

  // Tier 2: aged out of current pool's dynamic cooldown window
  if (picked.length < target && agedOut.length > 0) {
    appendUnique(drawFromTier(agedOut, target - picked.length));
  }

  // Tier 3: strict LRU oldest-first fallback from active cooldown (tiny pools only)
  if (picked.length < target && inCooldown.length > 0) {
    appendUnique(inCooldown.slice(0, target - picked.length));
  }

  // Final seeded shuffle so tier boundaries aren't predictable in round order
  return shuffleWithRng(picked, rng);
}

/**
 * Picks a single replacement song (for single-player `swap_song` power-up),
 * preferring neverPlayed -> agedOut -> oldest inCooldown.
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

  const { neverPlayed, agedOut, inCooldown } = partitionByCooldown(candidates, cooldownState);
  if (neverPlayed.length > 0) {
    return weightedShuffleSongs(neverPlayed, rng, weightsById)[0];
  }
  if (agedOut.length > 0) {
    return weightedShuffleSongs(agedOut, rng, weightsById)[0];
  }
  return inCooldown[0] ?? null;
}
