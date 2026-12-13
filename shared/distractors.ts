import type { Song, SongCategory } from './types';

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Draws `count` unique songs with balanced weight across `selectedCategories`.
 * Prevents huge categories (e.g. J-Pop 1300+) from drowning out smaller ones (e.g. Drama 90).
 */
export function pickBalancedSongs(
  eligible: Song[],
  selectedCategories: SongCategory[],
  count: number,
  rng: () => number = Math.random
): Song[] {
  const target = Math.min(count, eligible.length);
  if (selectedCategories.length <= 1 || target <= 0) {
    return shuffleWithRng(eligible, rng).slice(0, target);
  }

  const buckets = selectedCategories
    .map((cat) => shuffleWithRng(eligible.filter((s) => s.categories.includes(cat)), rng))
    .filter((b) => b.length > 0);

  if (buckets.length <= 1) {
    return shuffleWithRng(eligible, rng).slice(0, target);
  }

  const picked: Song[] = [];
  const usedIds = new Set<string>();
  const cursors = buckets.map(() => 0);

  let order = shuffleWithRng(
    buckets.map((_, i) => i),
    rng
  );

  while (picked.length < target) {
    let progressed = false;
    for (const bIdx of order) {
      if (picked.length >= target) break;
      const bucket = buckets[bIdx];
      while (cursors[bIdx] < bucket.length && usedIds.has(bucket[cursors[bIdx]].id)) {
        cursors[bIdx] += 1;
      }
      if (cursors[bIdx] < bucket.length) {
        const song = bucket[cursors[bIdx]];
        cursors[bIdx] += 1;
        usedIds.add(song.id);
        picked.push(song);
        progressed = true;
      }
    }
    if (!progressed) break;
    order = shuffleWithRng(order, rng);
  }

  return shuffleWithRng(picked, rng);
}

function sharesCategory(a: Song, b: Song): boolean {
  return a.categories.some((c) => b.categories.includes(c));
}

/**
 * Ranks candidate distractors into 4 tiers when smart=true:
 *   Tier 1: same vocalType AND shares at least one category (preferring distinct artist)
 *   Tier 2: same vocalType
 *   Tier 3: shares at least one category
 *   Tier 4: any remaining song in pool (graceful fallback)
 */
export function orderDistractorCandidates(
  answer: Song,
  pool: Song[],
  smart: boolean,
  rng: () => number = Math.random
): Song[] {
  const others = pool.filter((s) => s.id !== answer.id);
  if (!smart) {
    return shuffleWithRng(others, rng);
  }

  const tier1DiffArtist: Song[] = [];
  const tier1SameArtist: Song[] = [];
  const tier2: Song[] = [];
  const tier3: Song[] = [];
  const tier4: Song[] = [];

  for (const s of others) {
    const sameVocal = Boolean(answer.vocalType && s.vocalType && s.vocalType === answer.vocalType);
    const sameCat = sharesCategory(answer, s);

    if (sameVocal && sameCat) {
      if (s.artistJa !== answer.artistJa) {
        tier1DiffArtist.push(s);
      } else {
        tier1SameArtist.push(s);
      }
    } else if (sameVocal) {
      tier2.push(s);
    } else if (sameCat) {
      tier3.push(s);
    } else {
      tier4.push(s);
    }
  }

  return [
    ...shuffleWithRng(tier1DiffArtist, rng),
    ...shuffleWithRng(tier1SameArtist, rng),
    ...shuffleWithRng(tier2, rng),
    ...shuffleWithRng(tier3, rng),
    ...shuffleWithRng(tier4, rng),
  ];
}
