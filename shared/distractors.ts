import type { Song, SongCategory, SongLanguage } from './types';

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getSongPopularityWeight(song: Song): number {
  if (song.difficulty === 1) return 2.4;
  if (song.difficulty === 2) return 1.15;
  return 0.5;
}

/**
 * Efraimidis-Spirakis weighted random permutation without replacement:
 * Gives Tier 1 mega-hits higher draw priority in mixed pools while remaining
 * 100% uniform whenever all songs in the pool share the same difficulty tier.
 */
export function weightedShuffleSongs(
  songs: Song[],
  rng: () => number,
  weightsById?: ReadonlyMap<string, number>
): Song[] {
  if (songs.length <= 1) return [...songs];
  return songs
    .map((song) => {
      const u = Math.max(1e-9, Math.min(1 - 1e-9, rng()));
      const weight = Math.max(1e-4, weightsById?.get(song.id) ?? getSongPopularityWeight(song));
      const key = Math.pow(u, 1 / weight);
      return { song, key };
    })
    .sort((a, b) => b.key - a.key)
    .map((x) => x.song);
}

function getSongLang(s: Song): SongLanguage {
  return s.language ?? 'ja';
}

/**
 * Draws `count` unique songs with balanced weight across `selectedCategories`.
 * Prevents huge categories from drowning out smaller ones.
 */
export function pickBalancedSongs(
  eligible: Song[],
  selectedCategories: SongCategory[],
  count: number,
  rng: () => number = Math.random,
  weightsById?: ReadonlyMap<string, number>
): Song[] {
  const target = Math.min(count, eligible.length);
  if (selectedCategories.length <= 1 || target <= 0) {
    return weightedShuffleSongs(eligible, rng, weightsById).slice(0, target);
  }

  const buckets = selectedCategories
    .map((cat) =>
      weightedShuffleSongs(
        eligible.filter((s) => s.categories.includes(cat)),
        rng,
        weightsById
      )
    )
    .filter((b) => b.length > 0);

  if (buckets.length <= 1) {
    return weightedShuffleSongs(eligible, rng, weightsById).slice(0, target);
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

/**
 * Draws `count` unique songs balancing across BOTH `selectedLanguages` (outer tier)
 * and `selectedCategories` (inner tier within each language).
 */
export function pickBalancedMultiLanguageSongs(
  eligible: Song[],
  selectedLanguages: SongLanguage[],
  selectedCategories: SongCategory[],
  count: number,
  rng: () => number = Math.random,
  weightsById?: ReadonlyMap<string, number>
): Song[] {
  const target = Math.min(count, eligible.length);
  if (target <= 0) return [];

  const activeLangs = selectedLanguages.filter((lang) =>
    eligible.some((s) => getSongLang(s) === lang)
  );

  if (activeLangs.length <= 1) {
    return pickBalancedSongs(eligible, selectedCategories, target, rng, weightsById);
  }

  // Distribute quota evenly across selected languages, then balance categories inside each
  const shuffledLangs = shuffleWithRng(activeLangs, rng);
  const baseQuota = Math.floor(target / shuffledLangs.length);
  const remainder = target % shuffledLangs.length;

  const picked: Song[] = [];
  const usedIds = new Set<string>();

  shuffledLangs.forEach((lang, idx) => {
    const langQuota = baseQuota + (idx < remainder ? 1 : 0);
    const langSongs = eligible.filter((s) => getSongLang(s) === lang);
    const chosen = pickBalancedSongs(langSongs, selectedCategories, langQuota, rng, weightsById);
    for (const s of chosen) {
      if (!usedIds.has(s.id)) {
        usedIds.add(s.id);
        picked.push(s);
      }
    }
  });

  // If a smaller language couldn't fill its quota, top up from remaining eligible songs
  if (picked.length < target) {
    const remaining = weightedShuffleSongs(
      eligible.filter((s) => !usedIds.has(s.id)),
      rng,
      weightsById
    );
    for (const s of remaining) {
      if (picked.length >= target) break;
      picked.push(s);
    }
  }

  return shuffleWithRng(picked, rng);
}

function sharesCategory(a: Song, b: Song): boolean {
  return a.categories.some((c) => b.categories.includes(c));
}

/**
 * Ranks candidate distractors when smart=true:
 *   Tier 1: SAME language + same vocalType + shares category (distinct artist preferred)
 *   Tier 2: SAME language + same vocalType
 *   Tier 3: SAME language + shares category
 *   Tier 4: SAME language (any)
 *   Tier 5: Cross-language fallback (only if same-language pool is too small)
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

  const ansLang = getSongLang(answer);
  const tier1DiffArtist: Song[] = [];
  const tier1SameArtist: Song[] = [];
  const tier2: Song[] = [];
  const tier3: Song[] = [];
  const tier4: Song[] = [];
  const tier5: Song[] = [];

  for (const s of others) {
    const sameLang = getSongLang(s) === ansLang;
    const sameVocal = Boolean(answer.vocalType && s.vocalType && s.vocalType === answer.vocalType);
    const sameCat = sharesCategory(answer, s);

    if (sameLang && sameVocal && sameCat) {
      if (s.artistJa !== answer.artistJa) {
        tier1DiffArtist.push(s);
      } else {
        tier1SameArtist.push(s);
      }
    } else if (sameLang && sameVocal) {
      tier2.push(s);
    } else if (sameLang && sameCat) {
      tier3.push(s);
    } else if (sameLang) {
      tier4.push(s);
    } else {
      tier5.push(s);
    }
  }

  return [
    ...shuffleWithRng(tier1DiffArtist, rng),
    ...shuffleWithRng(tier1SameArtist, rng),
    ...shuffleWithRng(tier2, rng),
    ...shuffleWithRng(tier3, rng),
    ...shuffleWithRng(tier4, rng),
    ...shuffleWithRng(tier5, rng),
  ];
}
