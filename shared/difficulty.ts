import {
  LANGUAGE_YEAR_FLOOR,
  matchesDifficultyFilter,
  type AnswerMode,
  type ArtistDistractorMode,
  type DifficultyFilter,
  type DifficultyPreset,
  type Song,
  type SongCategory,
  type SongLanguage,
} from './types';

export type NamedDifficultyPreset = Exclude<DifficultyPreset, 'custom'>;

export interface DifficultyPresetMeta {
  id: NamedDifficultyPreset;
  breadth: number;
  depth: number;
  label: string;
  shortLabel: string;
  desc: string;
}

export const DIFFICULTY_PRESETS: Record<NamedDifficultyPreset, DifficultyPresetMeta> = {
  easy: {
    id: 'easy',
    breadth: 15,
    depth: 15,
    label: '🌟 簡單',
    shortLabel: '簡單',
    desc: '頂尖巨星 · 國民神曲',
  },
  normal: {
    id: 'normal',
    breadth: 45,
    depth: 38,
    label: '🎯 普通',
    shortLabel: '普通',
    desc: '主流歌手 · 熱門主打',
  },
  hard: {
    id: 'hard',
    breadth: 68,
    depth: 62,
    label: '🔥 困難',
    shortLabel: '困難',
    desc: '進階歌手 · 專輯好歌',
  },
  hard_breadth: {
    id: 'hard_breadth',
    breadth: 85,
    depth: 20,
    label: '🌐 困難·廣度',
    shortLabel: '廣度困難',
    desc: '百位歌手 · 只考代表作',
  },
  hard_depth: {
    id: 'hard_depth',
    breadth: 20,
    depth: 85,
    label: '💿 困難·深度',
    shortLabel: '深度困難',
    desc: '頂尖巨星 · 全專輯冷門曲',
  },
  extreme: {
    id: 'extreme',
    breadth: 88,
    depth: 85,
    label: '⚡ 極限',
    shortLabel: '極限',
    desc: '曲庫大開 · 深水區挑戰',
  },
  hell: {
    id: 'hell',
    breadth: 100,
    depth: 100,
    label: '💀 地獄',
    shortLabel: '地獄',
    desc: '全曲庫解鎖 · 冷門高權重',
  },
};

export const MAIN_DIFFICULTY_ORDER: Array<'easy' | 'normal' | 'hard' | 'extreme' | 'hell'> = [
  'easy',
  'normal',
  'hard',
  'extreme',
  'hell',
];

export const HARD_VARIANT_ORDER: Array<'hard' | 'hard_breadth' | 'hard_depth'> = [
  'hard',
  'hard_breadth',
  'hard_depth',
];

export const ALL_PRESET_ORDER: NamedDifficultyPreset[] = [
  'easy',
  'normal',
  'hard',
  'hard_breadth',
  'hard_depth',
  'extreme',
  'hell',
];

export interface DifficultyInput {
  difficultyPreset?: DifficultyPreset;
  breadth?: number;
  depth?: number;
  difficultyFilter?: DifficultyFilter;
}

export interface ResolvedDifficulty {
  preset: DifficultyPreset;
  breadth: number;
  depth: number;
}

export interface ScopeFilterSettings {
  languages: SongLanguage[];
  scopeType: 'categories' | 'artist';
  categories: SongCategory[];
  artists: string[];
  artistDistractorMode?: ArtistDistractorMode;
  yearMin: number;
  yearMax: number;
  answerMode: AnswerMode;
  optionCount?: number;
}

export interface FilteredPoolResult {
  eligible: Song[];
  distractorPool: Song[];
  weightsById: Map<string, number>;
  unlockedArtistCount: number;
  totalScopeArtistCount: number;
  resolved: ResolvedDifficulty;
}

function clampLevel(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v)));
}

function findMatchingPreset(breadth: number, depth: number): NamedDifficultyPreset | null {
  for (const key of ALL_PRESET_ORDER) {
    const p = DIFFICULTY_PRESETS[key];
    if (p.breadth === breadth && p.depth === depth) return key;
  }
  return null;
}

function legacyFilterToPreset(filter?: DifficultyFilter): NamedDifficultyPreset {
  if (filter === 'easy') return 'easy';
  if (filter === 'hard') return 'hard';
  if (filter === 'all') return 'hell';
  return 'normal';
}

export function resolveDifficulty(input?: DifficultyInput): ResolvedDifficulty {
  if (!input) {
    return {
      preset: 'normal',
      breadth: DIFFICULTY_PRESETS.normal.breadth,
      depth: DIFFICULTY_PRESETS.normal.depth,
    };
  }

  const hasB = typeof input.breadth === 'number' && Number.isFinite(input.breadth);
  const hasD = typeof input.depth === 'number' && Number.isFinite(input.depth);

  if (hasB || hasD) {
    const fallbackKey: NamedDifficultyPreset =
      input.difficultyPreset && input.difficultyPreset !== 'custom'
        ? input.difficultyPreset
        : legacyFilterToPreset(input.difficultyFilter);
    const fallback = DIFFICULTY_PRESETS[fallbackKey];
    const breadth = hasB ? clampLevel(input.breadth!) : fallback.breadth;
    const depth = hasD ? clampLevel(input.depth!) : fallback.depth;
    const matched = findMatchingPreset(breadth, depth);
    return {
      preset: matched ?? 'custom',
      breadth,
      depth,
    };
  }

  if (input.difficultyPreset && input.difficultyPreset !== 'custom') {
    const p = DIFFICULTY_PRESETS[input.difficultyPreset];
    if (p) {
      return { preset: p.id, breadth: p.breadth, depth: p.depth };
    }
  }

  const key = legacyFilterToPreset(input.difficultyFilter);
  const p = DIFFICULTY_PRESETS[key];
  return { preset: p.id, breadth: p.breadth, depth: p.depth };
}

export function computeUnlockedArtistCount(totalArtists: number, breadth: number): number {
  if (totalArtists <= 0) return 0;
  const b = clampLevel(breadth) / 100;
  const raw = Math.round(1 + (totalArtists - 1) * Math.pow(b, 1.35));
  return Math.min(totalArtists, Math.max(1, raw));
}

export function computeUnlockedSongCount(artistTrackCount: number, depth: number): number {
  if (artistTrackCount <= 0) return 0;
  const d = clampLevel(depth) / 100;
  const raw = Math.round(1 + (artistTrackCount - 1) * Math.pow(d, 2.0));
  return Math.min(artistTrackCount, Math.max(1, raw));
}

/**
 * Bounded conjugate Beta(alpha(u), beta(u)) density normalized by its mode peak in (0, 1].
 * Smoothly transitions from J-curve (Easy) -> right-skewed bell (Normal) ->
 * mid-range arch (Hard) -> inverted J-curve tail focus (Hell).
 */
export function computeBetaDensity(normPos: number, level: number): number {
  const u = clampLevel(level) / 100;
  // For Easy & Normal (u <= 0.50), keep alpha = 1 so peak stays at x = 0 (top superstars/mega-hits
  // never collapse at the boundary). Above 0.50 (Hard -> Extreme -> Hell), alpha rises smoothly
  // to form a mid-range arch and then an inverted-J tail curve.
  const alpha = u <= 0.5 ? 1 : 1 + 3.2 * Math.pow((u - 0.5) / 0.5, 1.4);
  const beta = 1 + 7.0 * Math.pow(1 - u, 1.6);
  const x = Math.max(0.02, Math.min(0.98, normPos));
  const xMode =
    alpha <= 1.001
      ? 0.02
      : beta <= 1.001
        ? 0.98
        : Math.max(0.02, Math.min(0.98, (alpha - 1) / (alpha + beta - 2)));

  const logRatio =
    (alpha - 1) * Math.log(x / xMode) +
    (beta - 1) * Math.log((1 - x) / (1 - xMode));
  const val = Math.exp(logRatio);
  if (!Number.isFinite(val)) return 1e-4;
  return Math.max(1e-4, Math.min(1, val));
}

export function computeBreadthWeight(normArtistPos: number, breadth: number): number {
  return computeBetaDensity(normArtistPos, breadth);
}

export function computeDepthWeight(normSongPos: number, depth: number): number {
  return computeBetaDensity(normSongPos, depth);
}

/**
 * Intrinsic item difficulty index theta_s in [0, 1] combining log-scaled artistRank & songRank.
 * 0 = #1 superstar's #1 signature anthem; 1 = deep-tail artist's deep album cut.
 */
export function computeSongIntrinsicDifficulty(song: Song): number {
  if (song.artistRank === undefined && song.songRank === undefined) {
    if (song.difficulty === 1) return 0.1;
    if (song.difficulty === 2) return 0.5;
    return 0.9;
  }
  const aRank = Math.max(1, song.artistRank ?? 100);
  const sRank = Math.max(1, song.songRank ?? 20);
  const aTerm = Math.log(1 + (aRank - 1)) / Math.log(1 + 200);
  const sTerm = Math.log(1 + (sRank - 1)) / Math.log(1 + 80);
  return Math.max(0, Math.min(1, 0.55 * aTerm + 0.45 * sTerm));
}

export function buildBaseScopePool(songs: Song[], settings: ScopeFilterSettings): Song[] {
  const activeLangs: SongLanguage[] = settings.languages?.length ? settings.languages : ['ja'];
  const minFloor = Math.min(...activeLangs.map((l) => LANGUAGE_YEAR_FLOOR[l] ?? 1990));
  const effectiveYearMin = Math.max(minFloor, settings.yearMin);

  return songs.filter((song) => {
    const lang = song.language ?? 'ja';
    if (!activeLangs.includes(lang)) return false;
    if (song.year < effectiveYearMin || song.year > settings.yearMax) return false;

    if (settings.answerMode === 'work') {
      if (!song.workTitleZh) return false;
    } else if (song.workOnly) {
      return false;
    }

    if (settings.scopeType === 'artist') {
      if (settings.artists.length === 0) return false;
      if (settings.artists.includes(song.artistJa)) return true;
      return Boolean(song.leadArtists?.some((la) => settings.artists.includes(la)));
    }

    if (settings.categories.length === 0) return false;
    return song.categories.some((c) => settings.categories.includes(c));
  });
}

function compareSongsWithinArtist(a: Song, b: Song): number {
  const ra = a.songRank ?? 999999;
  const rb = b.songRank ?? 999999;
  if (ra !== rb) return ra - rb;
  if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
  return a.id.localeCompare(b.id);
}

interface InternalFilterRun {
  eligible: Song[];
  weightsById: Map<string, number>;
  unlockedArtistCount: number;
  totalScopeArtistCount: number;
}

function runCoreFilter(
  baseScopeSongs: Song[],
  scopeType: 'categories' | 'artist',
  answerMode: AnswerMode,
  breadth: number,
  depth: number
): InternalFilterRun {
  const eligible: Song[] = [];
  const weightsById = new Map<string, number>();

  if (baseScopeSongs.length === 0) {
    return {
      eligible,
      weightsById,
      unlockedArtistCount: 0,
      totalScopeArtistCount: 0,
    };
  }

  // Group by language so Breadth & Depth evaluate fairly per language
  const byLang = new Map<SongLanguage, Song[]>();
  for (const s of baseScopeSongs) {
    const lang: SongLanguage = s.language ?? 'ja';
    const arr = byLang.get(lang);
    if (arr) arr.push(s);
    else byLang.set(lang, [s]);
  }

  let unlockedArtistCount = 0;
  let totalScopeArtistCount = 0;

  if (answerMode === 'work') {
    const combinedLevel = Math.round((breadth + depth) / 2);
    const coverage = Math.pow(clampLevel(combinedLevel) / 100, 1.4);

    for (const langSongs of byLang.values()) {
      const sorted = [...langSongs].sort((a, b) => {
        if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
        const aa = a.artistRank ?? 999999;
        const ab = b.artistRank ?? 999999;
        if (aa !== ab) return aa - ab;
        const sa = a.songRank ?? 999999;
        const sb = b.songRank ?? 999999;
        if (sa !== sb) return sa - sb;
        return a.id.localeCompare(b.id);
      });

      const allArtists = new Set(sorted.map((s) => s.artistJa));
      totalScopeArtistCount += allArtists.size;

      const totalDistinctWorks = new Set(sorted.map((s) => s.workTitleZh).filter(Boolean)).size;
      const minWorksFloor = Math.min(totalDistinctWorks, 8);
      const targetWorks = Math.max(
        minWorksFloor,
        Math.round(minWorksFloor + (totalDistinctWorks - minWorksFloor) * coverage)
      );

      const seenWorks = new Set<string>();
      const unlocked: Song[] = [];
      for (const s of sorted) {
        const w = s.workTitleZh;
        if (!w) continue;
        if (seenWorks.has(w)) {
          unlocked.push(s);
        } else if (seenWorks.size < targetWorks) {
          seenWorks.add(w);
          unlocked.push(s);
        }
      }

      const unlockedArtists = new Set(unlocked.map((s) => s.artistJa));
      unlockedArtistCount += unlockedArtists.size;

      const denom = Math.max(1, sorted.length - 1);
      for (let idx = 0; idx < unlocked.length; idx++) {
        const s = unlocked[idx];
        const normPos = idx / denom;
        const w = Math.max(1e-4, computeDepthWeight(normPos, combinedLevel));
        eligible.push(s);
        weightsById.set(s.id, w);
      }
    }

    return {
      eligible,
      weightsById,
      unlockedArtistCount,
      totalScopeArtistCount,
    };
  }

  for (const langSongs of byLang.values()) {
    // Identify solo artists present in this language scope so collab tracks with `leadArtists`
    // unlock alongside their lead superstar without consuming independent breadth slots K.
    const soloArtistNames = new Set<string>();
    for (const s of langSongs) {
      if (!s.leadArtists || s.leadArtists.length === 0) {
        soloArtistNames.add(s.artistJa);
      }
    }

    const byArtist = new Map<string, { artistJa: string; minRank: number; songs: Song[] }>();
    const collabsByLead = new Map<string, Song[]>();

    for (const s of langSongs) {
      const matchedLeads =
        scopeType === 'categories' && s.leadArtists && !soloArtistNames.has(s.artistJa)
          ? s.leadArtists.filter((la) => soloArtistNames.has(la))
          : [];

      if (matchedLeads.length > 0) {
        for (const lead of matchedLeads) {
          const list = collabsByLead.get(lead);
          if (list) list.push(s);
          else collabsByLead.set(lead, [s]);
        }
        continue;
      }

      const rank = s.artistRank ?? 999999;
      const existing = byArtist.get(s.artistJa);
      if (existing) {
        if (rank < existing.minRank) existing.minRank = rank;
        existing.songs.push(s);
      } else {
        byArtist.set(s.artistJa, { artistJa: s.artistJa, minRank: rank, songs: [s] });
      }
    }

    const sortedArtists = Array.from(byArtist.values()).sort((a, b) => {
      if (a.minRank !== b.minRank) return a.minRank - b.minRank;
      if (b.songs.length !== a.songs.length) return b.songs.length - a.songs.length;
      return a.artistJa.localeCompare(b.artistJa);
    });

    const M = sortedArtists.length;
    totalScopeArtistCount += M;

    // Artist scope mode bypasses breadth gate so user-picked artists are never filtered out
    const K = scopeType === 'artist' ? M : computeUnlockedArtistCount(M, breadth);
    unlockedArtistCount += K;

    const artistDenom = Math.max(1, M - 1);
    const addedIds = new Set<string>();

    for (let i = 0; i < K; i++) {
      const group = sortedArtists[i];
      const sortedSongs = [...group.songs].sort(compareSongsWithinArtist);
      const N = sortedSongs.length;
      const L = computeUnlockedSongCount(N, depth);

      const xArtist = i / artistDenom;
      const wBreadth = scopeType === 'artist' ? 1 : computeBreadthWeight(xArtist, breadth);
      const songDenom = Math.max(1, N - 1);

      const depthWeights: number[] = [];
      let sumDepthW = 0;
      for (let j = 0; j < L; j++) {
        const ySong = j / songDenom;
        const dw = computeDepthWeight(ySong, depth);
        depthWeights.push(dw);
        sumDepthW += dw;
      }

      // Two-stage hierarchical normalization: total weight for an artist with >= 3 unlocked songs
      // equals wBreadth exactly, eliminating discography-size bias while dampening 1-track saturation.
      const depthSaturation = Math.min(1, Math.pow(L / 3, 0.35));
      const Z = Math.max(1e-9, sumDepthW / Math.max(1e-4, depthSaturation));

      for (let j = 0; j < L; j++) {
        const song = sortedSongs[j];
        const finalW = Math.max(1e-4, wBreadth * (depthWeights[j] / Z));
        if (!addedIds.has(song.id)) {
          addedIds.add(song.id);
          eligible.push(song);
          weightsById.set(song.id, finalW);
        }
      }

      // Attach collaboration tracks whose lead superstar just unlocked
      const attachedCollabs = collabsByLead.get(group.artistJa);
      if (attachedCollabs && attachedCollabs.length > 0) {
        const sortedCollabs = [...attachedCollabs].sort(compareSongsWithinArtist);
        const collabW = Math.max(1e-4, wBreadth * 0.45 * computeDepthWeight(0, depth));
        for (const cs of sortedCollabs) {
          if (!addedIds.has(cs.id)) {
            addedIds.add(cs.id);
            eligible.push(cs);
            weightsById.set(cs.id, collabW);
          }
        }
      }
    }
  }

  return {
    eligible,
    weightsById,
    unlockedArtistCount,
    totalScopeArtistCount,
  };
}

export function filterAndWeightPool(
  baseScopeSongs: Song[],
  settings: ScopeFilterSettings & DifficultyInput,
  allCatalogSongs?: Song[]
): FilteredPoolResult {
  const resolved = resolveDifficulty(settings);
  const hasCalibratedRanks = baseScopeSongs.some(
    (s) => s.artistRank !== undefined || s.songRank !== undefined
  );
  const isLegacyUnrankedFallback =
    !hasCalibratedRanks &&
    (resolved.preset === 'normal' ||
      (settings.breadth === undefined &&
        settings.depth === undefined &&
        settings.difficultyPreset === undefined));

  if (isLegacyUnrankedFallback) {
    const legacyEligible = baseScopeSongs.filter((s) =>
      matchesDifficultyFilter(s, settings.difficultyFilter)
    );
    const artistCount = new Set(legacyEligible.map((s) => s.artistJa)).size;
    const totalScopeArtistCount = new Set(baseScopeSongs.map((s) => s.artistJa)).size;
    let distractorPool = legacyEligible;
    if (
      settings.scopeType === 'artist' &&
      settings.artistDistractorMode === 'normal' &&
      allCatalogSongs
    ) {
      const activeLangs: SongLanguage[] = settings.languages?.length ? settings.languages : ['ja'];
      const minFloor = Math.min(...activeLangs.map((l) => LANGUAGE_YEAR_FLOOR[l] ?? 1990));
      const effectiveYearMin = Math.max(minFloor, settings.yearMin);
      distractorPool = allCatalogSongs.filter(
        (s) =>
          activeLangs.includes(s.language ?? 'ja') &&
          s.year >= effectiveYearMin &&
          s.year <= settings.yearMax &&
          (settings.answerMode === 'work' ? Boolean(s.workTitleZh) : !s.workOnly)
      );
    }
    return {
      eligible: legacyEligible,
      distractorPool,
      weightsById: new Map<string, number>(),
      unlockedArtistCount: artistCount,
      totalScopeArtistCount,
      resolved,
    };
  }

  const core = runCoreFilter(
    baseScopeSongs,
    settings.scopeType,
    settings.answerMode,
    resolved.breadth,
    resolved.depth
  );

  const optionCount = settings.optionCount ?? 4;
  let distractorPool: Song[];

  if (
    settings.scopeType === 'artist' &&
    settings.artistDistractorMode === 'normal' &&
    allCatalogSongs
  ) {
    const activeLangs: SongLanguage[] = settings.languages?.length ? settings.languages : ['ja'];
    const minFloor = Math.min(...activeLangs.map((l) => LANGUAGE_YEAR_FLOOR[l] ?? 1990));
    const effectiveYearMin = Math.max(minFloor, settings.yearMin);
    distractorPool = allCatalogSongs.filter(
      (s) =>
        activeLangs.includes(s.language ?? 'ja') &&
        s.year >= effectiveYearMin &&
        s.year <= settings.yearMax &&
        (settings.answerMode === 'work' ? Boolean(s.workTitleZh) : !s.workOnly)
    );
  } else {
    distractorPool = core.eligible;
    const minRecommendedDistractors = Math.max(optionCount * 2, 12);
    if (
      distractorPool.length < minRecommendedDistractors &&
      baseScopeSongs.length > distractorPool.length
    ) {
      const widened = runCoreFilter(
        baseScopeSongs,
        settings.scopeType,
        settings.answerMode,
        Math.max(resolved.breadth, 25),
        Math.max(resolved.depth, 25)
      ).eligible;
      distractorPool = widened.length >= optionCount ? widened : baseScopeSongs;
    }
  }

  return {
    eligible: core.eligible,
    distractorPool,
    weightsById: core.weightsById,
    unlockedArtistCount: core.unlockedArtistCount,
    totalScopeArtistCount: core.totalScopeArtistCount,
    resolved,
  };
}
