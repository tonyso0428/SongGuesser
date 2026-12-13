import type { Song } from './types';

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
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
