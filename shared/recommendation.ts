import type { ClipPosition, Song, SongCategory, SongLanguage } from './types';
import { computeSongIntrinsicDifficulty } from './difficulty';
import { getSongPopularityWeight } from './distractors';

export interface SubmodularDrawOptions {
  weightsById?: ReadonlyMap<string, number>;
  scopeType: 'categories' | 'artist';
  rng: () => number;
  artistDecay?: number;
  eraDecay?: number;
  sharedArtistCounts?: Map<string, number>;
  sharedEraCounts?: Map<number, number>;
}

function getEraBucket(year: number): number {
  return Math.floor(year / 3);
}

/**
 * Sequential Submodular Marginal-Gain Sampler (DPP-inspired repulsion):
 * Draws `count` unique songs without replacement where each picked song softly decays
 * the marginal weight of remaining songs sharing the same artist (`gamma_artist^c`)
 * and nearby release era (`gamma_era^c`). Soft multiplicative decay (> 0) guarantees
 * small pools never starve while preventing same-artist/same-year clumping.
 */
export function pickSubmodularDiverseSongs(
  candidates: Song[],
  count: number,
  options: SubmodularDrawOptions
): Song[] {
  const target = Math.min(count, candidates.length);
  if (target <= 0) return [];
  if (candidates.length === 1) return [candidates[0]];

  const { weightsById, scopeType, rng } = options;
  const artistDecay = options.artistDecay ?? (scopeType === 'artist' ? 0.65 : 0.15);
  const eraDecay = options.eraDecay ?? 0.72;
  const artistCounts = options.sharedArtistCounts ?? new Map<string, number>();
  const eraCounts = options.sharedEraCounts ?? new Map<number, number>();

  const remaining = [...candidates];
  const baseWeights = remaining.map((s) =>
    Math.max(1e-4, weightsById?.get(s.id) ?? getSongPopularityWeight(s))
  );
  const picked: Song[] = [];

  for (let step = 0; step < target && remaining.length > 0; step++) {
    let totalW = 0;
    const stepWeights = new Array<number>(remaining.length);

    for (let i = 0; i < remaining.length; i++) {
      const s = remaining[i];
      const aCount = artistCounts.get(s.artistJa) ?? 0;
      const eCount = eraCounts.get(getEraBucket(s.year)) ?? 0;
      const aMult = aCount === 0 ? 1 : Math.pow(artistDecay, aCount);
      const eMult = eCount === 0 ? 1 : Math.pow(eraDecay, eCount);
      const w = Math.max(1e-6, baseWeights[i] * aMult * eMult);
      stepWeights[i] = w;
      totalW += w;
    }

    let r = rng() * totalW;
    let chosenIdx = remaining.length - 1;
    for (let i = 0; i < remaining.length; i++) {
      r -= stepWeights[i];
      if (r <= 0) {
        chosenIdx = i;
        break;
      }
    }

    const chosen = remaining[chosenIdx];
    picked.push(chosen);

    artistCounts.set(chosen.artistJa, (artistCounts.get(chosen.artistJa) ?? 0) + 1);
    const eb = getEraBucket(chosen.year);
    eraCounts.set(eb, (eraCounts.get(eb) ?? 0) + 1);

    // O(1) swap-remove
    const lastIdx = remaining.length - 1;
    if (chosenIdx !== lastIdx) {
      remaining[chosenIdx] = remaining[lastIdx];
      baseWeights[chosenIdx] = baseWeights[lastIdx];
    }
    remaining.pop();
    baseWeights.pop();
  }

  return picked;
}

/**
 * Multi-language + multi-category balanced submodular draw:
 * Preserves equal quotas across selected languages and categories while sharing
 * artist/era repulsion counts across buckets to maximize whole-match diversity.
 */
export function pickBalancedSubmodularSongs(
  candidates: Song[],
  selectedLanguages: SongLanguage[],
  selectedCategories: SongCategory[],
  count: number,
  options: SubmodularDrawOptions
): Song[] {
  const target = Math.min(count, candidates.length);
  if (target <= 0) return [];

  const { rng } = options;
  const sharedArtistCounts = options.sharedArtistCounts ?? new Map<string, number>();
  const sharedEraCounts = options.sharedEraCounts ?? new Map<number, number>();
  const drawOpts: SubmodularDrawOptions = {
    ...options,
    sharedArtistCounts,
    sharedEraCounts,
  };

  const pickByCategories = (pool: Song[], needed: number): Song[] => {
    if (needed <= 0 || pool.length === 0) return [];
    if (selectedCategories.length <= 1) {
      return pickSubmodularDiverseSongs(pool, needed, drawOpts);
    }

    const activeCats = selectedCategories.filter((cat) =>
      pool.some((s) => s.categories.includes(cat))
    );
    if (activeCats.length <= 1) {
      return pickSubmodularDiverseSongs(pool, needed, drawOpts);
    }

    // Shuffle category order deterministically and distribute quota evenly
    const cats = [...activeCats];
    for (let i = cats.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cats[i], cats[j]] = [cats[j], cats[i]];
    }

    const picked: Song[] = [];
    const usedIds = new Set<string>();
    const baseQ = Math.floor(needed / cats.length);
    const rem = needed % cats.length;

    cats.forEach((cat, idx) => {
      const q = baseQ + (idx < rem ? 1 : 0);
      if (q <= 0) return;
      const catPool = pool.filter((s) => !usedIds.has(s.id) && s.categories.includes(cat));
      const drawn = pickSubmodularDiverseSongs(catPool, q, drawOpts);
      for (const s of drawn) {
        usedIds.add(s.id);
        picked.push(s);
      }
    });

    if (picked.length < needed) {
      const leftover = pool.filter((s) => !usedIds.has(s.id));
      const extra = pickSubmodularDiverseSongs(leftover, needed - picked.length, drawOpts);
      for (const s of extra) {
        usedIds.add(s.id);
        picked.push(s);
      }
    }

    return picked;
  };

  const activeLangs = selectedLanguages.filter((lang) =>
    candidates.some((s) => (s.language ?? 'ja') === lang)
  );
  if (activeLangs.length <= 1) {
    return pickByCategories(candidates, target);
  }

  const langs = [...activeLangs];
  for (let i = langs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [langs[i], langs[j]] = [langs[j], langs[i]];
  }

  const picked: Song[] = [];
  const usedIds = new Set<string>();
  const baseQuota = Math.floor(target / langs.length);
  const remainder = target % langs.length;

  langs.forEach((lang, idx) => {
    const langQuota = baseQuota + (idx < remainder ? 1 : 0);
    const langPool = candidates.filter((s) => (s.language ?? 'ja') === lang && !usedIds.has(s.id));
    const chosen = pickByCategories(langPool, langQuota);
    for (const s of chosen) {
      if (!usedIds.has(s.id)) {
        usedIds.add(s.id);
        picked.push(s);
      }
    }
  });

  if (picked.length < target) {
    const remaining = candidates.filter((s) => !usedIds.has(s.id));
    const topUp = pickSubmodularDiverseSongs(remaining, target - picked.length, drawOpts);
    for (const s of topUp) {
      usedIds.add(s.id);
      picked.push(s);
    }
  }

  return picked;
}

/**
 * Flow-Paced Stratified Round Sequencer:
 *   - Round 1: accessible warm-up hook from the lowest intrinsic-difficulty quartile
 *   - Final Round: challenging climax from the highest intrinsic-difficulty quartile
 *   - Middle Rounds: greedy low-discrepancy interleaving avoiding consecutive same-language
 *     streaks, same-artist repeats, and same-vocalType clustering.
 */
export function sequenceRoundsForFlow(songs: Song[], rng: () => number): Song[] {
  if (songs.length <= 3) {
    const copy = [...songs];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  const scored = songs.map((song) => ({
    song,
    theta: computeSongIntrinsicDifficulty(song),
    tieBreak: rng(),
  }));
  scored.sort((a, b) => a.theta - b.theta || a.tieBreak - b.tieBreak);

  const openerCandidatesCount = Math.min(3, Math.max(1, Math.floor(scored.length / 4)));
  const openerIdx = Math.floor(rng() * openerCandidatesCount);
  const opener = scored.splice(openerIdx, 1)[0].song;

  const finaleCandidatesCount = Math.min(3, Math.max(1, Math.floor(scored.length / 4)));
  const finaleStart = scored.length - finaleCandidatesCount;
  const finaleIdx = finaleStart + Math.floor(rng() * finaleCandidatesCount);
  const finale = scored.splice(finaleIdx, 1)[0].song;

  const remaining = scored.map((x) => x.song);
  const ordered: Song[] = [opener];

  while (remaining.length > 0) {
    const prev = ordered[ordered.length - 1];
    const prev2 = ordered.length >= 2 ? ordered[ordered.length - 2] : null;
    const prevLang = prev.language ?? 'ja';
    const prev2Lang = prev2 ? (prev2.language ?? 'ja') : null;

    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const cLang = cand.language ?? 'ja';
      let score = rng() * 0.4;

      if (cLang === prevLang) {
        score -= prev2Lang === prevLang ? 10 : 3.5;
      }
      if (cand.artistJa === prev.artistJa) {
        score -= 5.0;
      }
      if (cand.vocalType && prev.vocalType && cand.vocalType === prev.vocalType) {
        score -= 0.8;
      }

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }

  ordered.push(finale);
  return ordered;
}

/**
 * Beta(2,2)-like (Irwin-Hall 2-uniform mean) start offset sampler for 30s Apple Music previews.
 * Concentrates playback inside the acoustically rich vocal hook window while guaranteeing
 * playback never clips past 28.5s even after maximum single-player extension (12s).
 */
export function pickSmartStartOffset(
  position: ClipPosition,
  clipDurationSec: number,
  rng: () => number,
  allowExtendTo12s = true
): number {
  const maxPlaySec = allowExtendTo12s ? Math.max(clipDurationSec, 12) : Math.max(clipDurationSec, 5);
  const safeMax = Math.max(6.0, 28.5 - maxPlaySec);
  const minOffset = position === 'chorus' ? 7.5 : 3.5;
  const maxOffset = Math.max(minOffset, Math.min(position === 'chorus' ? 16.5 : 17.5, safeMax));

  // Irwin-Hall triangular mean (u1 + u2) / 2 approximates Beta(2, 2) in O(1)
  const bell = (rng() + rng()) * 0.5;
  return Number((minOffset + bell * (maxOffset - minOffset)).toFixed(1));
}
