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

function computeGaussianWeight(
  normPos: number,
  level: number,
  shiftStart: number,
  maxShift: number,
  baseSigma: number,
  scaleSigma: number,
  sigmaExp: number
): number {
  const clamped = clampLevel(level);
  const mu =
    clamped <= shiftStart
      ? 0
      : maxShift * ((clamped - shiftStart) / (100 - shiftStart));
  const sigma = baseSigma + scaleSigma * Math.pow(clamped / 100, sigmaExp);
  const diff = normPos - mu;
  return Math.exp(-(diff * diff) / (2 * sigma * sigma));
}

export function computeBreadthWeight(normArtistPos: number, breadth: number): number {
  return computeGaussianWeight(normArtistPos, breadth, 75, 0.65, 0.04, 0.55, 1.3);
}

export function computeDepthWeight(normSongPos: number, depth: number): number {
  return computeGaussianWeight(normSongPos, depth, 70, 0.7, 0.05, 0.5, 1.4);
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
      return settings.artists.length > 0 ? settings.artists.includes(song.artistJa) : false;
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
    const byArtist = new Map<string, { artistJa: string; minRank: number; songs: Song[] }>();
    for (const s of langSongs) {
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

      const normFactor = Math.pow(Math.max(1e-9, sumDepthW), 0.7);
      for (let j = 0; j < L; j++) {
        const song = sortedSongs[j];
        const finalW = Math.max(1e-4, wBreadth * (depthWeights[j] / normFactor));
        eligible.push(song);
        weightsById.set(song.id, finalW);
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
