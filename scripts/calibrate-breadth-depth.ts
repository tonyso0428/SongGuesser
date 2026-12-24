import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, SongLanguage } from '../shared/types';
import {
  ALL_PRESET_ORDER,
  computeUnlockedArtistCount,
  computeUnlockedSongCount,
  DIFFICULTY_PRESETS,
  filterAndWeightPool,
} from '../shared/difficulty';
import { extractBaseSongTitle, normalizeTrackKey } from './catalog-utils';
import { ARTIST_SEEDS } from './seeds/artists';
import { CANTOPOP_ARTISTS } from './seeds/cantopop-artists';
import { MANDOPOP_ARTISTS } from './seeds/mandopop-artists';
import { ENGLISH_ARTISTS } from './seeds/english-artists';
import { ENGLISH_ANTHEMS } from './seeds/english-anthems';
import { MEGAHITS_EN, type MegaHitSeed } from './seeds/megahits-en';
import { MEGAHITS_ZH } from './seeds/megahits-zh';
import { MEGAHITS_YUE } from './seeds/megahits-yue';
import { MEGAHITS_JA } from './seeds/megahits-ja';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');
const CACHE_DIR = path.resolve(process.cwd(), 'scripts', '.cache');

const LEGACY_CACHE_BY_LANG: Record<SongLanguage, string[]> = {
  ja: ['itunes-search-cache.json'],
  yue: ['cantopop-itunes-cache.json'],
  zh: ['mandopop-itunes-cache.json'],
  en: ['english-itunes-cache.json'],
};

interface ITunesResult {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
}

function normLoose(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u3000\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]/g, '');
}

async function readJsonOptional<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

async function loadStorefrontRankMap(lang: SongLanguage): Promise<Map<number, number>> {
  const rankMap = new Map<number, number>();

  // 1. Highest-priority storefront popularity signal: attribute=artistTerm from popularity-harvest-cache.json
  const popCache = await readJsonOptional<Record<string, { results?: ITunesResult[] }>>(
    path.join(CACHE_DIR, 'popularity-harvest-cache.json')
  );
  if (popCache) {
    const artistPopPrefix = `artistpop:${lang}:`;
    for (const [key, val] of Object.entries(popCache)) {
      if (!key.startsWith(artistPopPrefix)) continue;
      const results = val?.results;
      if (!Array.isArray(results)) continue;
      let pos = 0;
      for (const r of results) {
        if (r.wrapperType === 'track' && r.kind === 'song' && r.trackId) {
          const prev = rankMap.get(r.trackId);
          if (prev === undefined || pos < prev) {
            rankMap.set(r.trackId, pos);
          }
          pos += 1;
        }
      }
    }
  }

  // 2. Fallback: language-specific legacy caches (offset slightly so attribute=artistTerm wins)
  for (const fileName of LEGACY_CACHE_BY_LANG[lang]) {
    const legacy = await readJsonOptional<
      Record<string, { results?: ITunesResult[] } | ITunesResult[]>
    >(path.join(CACHE_DIR, fileName));
    if (!legacy) continue;

    for (const [key, val] of Object.entries(legacy)) {
      if (key.startsWith('rsslookup:') || key.startsWith('rss:')) continue;
      const results = Array.isArray(val) ? val : val?.results;
      if (!Array.isArray(results)) continue;
      let pos = 0;
      for (const r of results) {
        if (r.wrapperType === 'track' && r.kind === 'song' && r.trackId) {
          const rankVal = 15 + pos;
          const prev = rankMap.get(r.trackId);
          if (prev === undefined || rankVal < prev) {
            rankMap.set(r.trackId, rankVal);
          }
          pos += 1;
        }
      }
    }
  }

  return rankMap;
}

interface MegaHitLookup {
  exactOrder: Map<string, number>;
  baseOrder: Map<string, number>;
  megaHitsByArtistNorm: Map<string, number>;
}

function buildMegaHitLookup(lang: SongLanguage): MegaHitLookup {
  const exactOrder = new Map<string, number>();
  const baseOrder = new Map<string, number>();
  const artistPerSongCounter = new Map<string, number>();

  const seeds: Array<{ artistJa: string; title: string }> = [];
  const rawList: MegaHitSeed[] =
    lang === 'en'
      ? MEGAHITS_EN
      : lang === 'zh'
        ? MEGAHITS_ZH
        : lang === 'yue'
          ? MEGAHITS_YUE
          : MEGAHITS_JA;

  for (const item of rawList) {
    seeds.push({ artistJa: item.artistJa, title: item.title });
  }
  if (lang === 'en') {
    for (const a of ENGLISH_ANTHEMS) {
      if (!a.workOnly) {
        seeds.push({ artistJa: a.artistJa, title: a.title });
      }
    }
  }

  for (const s of seeds) {
    const aNorm = normLoose(s.artistJa);
    const exactKey = normalizeTrackKey(s.title, s.artistJa);
    const baseKey = `${aNorm}::${extractBaseSongTitle(s.title)}`;
    if (exactOrder.has(exactKey) || baseOrder.has(baseKey)) continue;

    const orderIdx = artistPerSongCounter.get(aNorm) ?? 0;
    artistPerSongCounter.set(aNorm, orderIdx + 1);
    exactOrder.set(exactKey, orderIdx);
    baseOrder.set(baseKey, orderIdx);
  }

  return {
    exactOrder,
    baseOrder,
    megaHitsByArtistNorm: artistPerSongCounter,
  };
}

function getMegaHitOrder(song: Song, lookup: MegaHitLookup): number | null {
  const exactKey = normalizeTrackKey(song.titleJa, song.artistJa);
  const exact = lookup.exactOrder.get(exactKey);
  if (exact !== undefined) return exact;
  const baseKey = `${normLoose(song.artistJa)}::${extractBaseSongTitle(song.titleJa)}`;
  const base = lookup.baseOrder.get(baseKey);
  return base !== undefined ? base : null;
}

function buildSeedArtistIndexMap(lang: SongLanguage): Map<string, number> {
  const map = new Map<string, number>();
  const register = (name: string, idx: number) => {
    const n = normLoose(name);
    if (n && !map.has(n)) map.set(n, idx);
  };

  if (lang === 'ja') {
    ARTIST_SEEDS.forEach((a, idx) => {
      register(a.artistJa, idx);
      if (a.artistZh) register(a.artistZh, idx);
      for (const alias of a.matchAliases ?? []) register(alias, idx);
    });
  } else if (lang === 'yue') {
    CANTOPOP_ARTISTS.forEach((a, idx) => {
      register(a.artistJa, idx);
      for (const term of a.searchTerms) register(term, idx);
    });
  } else if (lang === 'zh') {
    MANDOPOP_ARTISTS.forEach((a, idx) => {
      register(a.artistJa, idx);
      for (const term of a.searchTerms) register(term, idx);
    });
  } else {
    ENGLISH_ARTISTS.forEach((a, idx) => {
      register(a.artistJa, idx);
      if (a.artistZh) register(a.artistZh, idx);
      for (const term of a.searchTerms) register(term, idx);
    });
  }

  return map;
}

const COLLAB_SPLIT_RE = /\s*(?:&|×|feat\.?|ft\.?|,|\s+x\s+|\s+with\s+)\s*/i;

async function calibrateLanguage(lang: SongLanguage): Promise<void> {
  const filePath = path.join(DATA_DIR, `songs-${lang}.json`);
  const songs = JSON.parse(await fs.readFile(filePath, 'utf-8')) as Song[];

  const megaLookup = buildMegaHitLookup(lang);
  const seedIdxMap = buildSeedArtistIndexMap(lang);
  const storefrontRankMap = await loadStorefrontRankMap(lang);

  // Group standard (non-workOnly) songs by artistJa
  const byArtist = new Map<string, Song[]>();
  for (const s of songs) {
    if (s.workOnly) continue;
    const arr = byArtist.get(s.artistJa);
    if (arr) arr.push(s);
    else byArtist.set(s.artistJa, [s]);
  }

  interface ArtistMetric {
    artistJa: string;
    normName: string;
    songs: Song[];
    megaHitCount: number;
    isSeeded: boolean;
    seedIdx: number;
    fameScore: number;
    leadArtists?: string[];
  }

  const metrics: ArtistMetric[] = [];
  const metricByNorm = new Map<string, ArtistMetric>();

  for (const [artistJa, list] of byArtist.entries()) {
    const normName = normLoose(artistJa);
    const seedIdx = seedIdxMap.get(normName);
    const isSeeded = seedIdx !== undefined;

    let matchedMegaHits = 0;
    for (const s of list) {
      if (getMegaHitOrder(s, megaLookup) !== null) matchedMegaHits += 1;
    }
    const seedMegaCount = megaLookup.megaHitsByArtistNorm.get(normName) ?? 0;
    const megaHitCount = Math.max(matchedMegaHits, seedMegaCount);

    const N = list.length;
    const allSongsYear2025Plus = list.every((s) => s.year >= 2025);

    const megaHitScore = Math.min(megaHitCount, 12) * 110;
    const seedScore = isSeeded ? Math.max(40, 220 - seedIdx! * 0.8) : 0;
    const catalogScore = Math.min(120, Math.round(Math.log1p(N) * 24));
    const unseededPenalty = !isSeeded && megaHitCount === 0 && N <= 2 && allSongsYear2025Plus ? -350 : 0;

    const fameScore = megaHitScore + seedScore + catalogScore + unseededPenalty;
    const m: ArtistMetric = {
      artistJa,
      normName,
      songs: list,
      megaHitCount,
      isSeeded,
      seedIdx: seedIdx ?? 9999,
      fameScore,
    };
    metrics.push(m);
    metricByNorm.set(normName, m);
  }

  // Collaboration Inheritance & Lead-Artist Attribution:
  // Mega-hit collabs attach to their lead superstar(s) via `leadArtists` so they unlock alongside
  // the lead superstar without consuming independent solo breadth slots K.
  const collabMetrics: ArtistMetric[] = [];
  const soloMetrics: ArtistMetric[] = [];

  for (const m of metrics) {
    if (!m.isSeeded && m.megaHitCount > 0 && COLLAB_SPLIT_RE.test(m.artistJa)) {
      const parts = m.artistJa
        .split(COLLAB_SPLIT_RE)
        .map((p) => normLoose(p))
        .filter((p) => p.length >= 2);

      const matchedLeads: ArtistMetric[] = [];
      for (const part of parts) {
        const exactLead = metricByNorm.get(part);
        if (exactLead && exactLead !== m) {
          matchedLeads.push(exactLead);
        }
      }
      if (matchedLeads.length > 0) {
        matchedLeads.sort((a, b) => b.fameScore - a.fameScore);
        m.leadArtists = Array.from(new Set(matchedLeads.map((l) => l.artistJa)));
        m.fameScore = matchedLeads[0].fameScore - 1;
        collabMetrics.push(m);
        continue;
      }
    }
    soloMetrics.push(m);
  }

  // Assign deterministic 1..M_solo artistRank for independent solo artists
  soloMetrics.sort(
    (a, b) =>
      b.fameScore - a.fameScore ||
      b.megaHitCount - a.megaHitCount ||
      b.songs.length - a.songs.length ||
      a.artistJa.localeCompare(b.artistJa)
  );

  const M = soloMetrics.length;
  const artistRankMap = new Map<string, number>();

  for (let i = 0; i < M; i++) {
    const m = soloMetrics[i];
    const artistRank = i + 1;
    artistRankMap.set(m.artistJa, artistRank);

    // Sort songs within artist from #1 signature mega-hit to #N deepest album cut
    const sortedSongs = [...m.songs].sort((a, b) => {
      const ma = getMegaHitOrder(a, megaLookup);
      const mb = getMegaHitOrder(b, megaLookup);
      if (ma !== null && mb !== null) return ma - mb;
      if (ma !== null) return -1;
      if (mb !== null) return 1;

      const rawRa = storefrontRankMap.get(a.itunesTrackId);
      const rawRb = storefrontRankMap.get(b.itunesTrackId);
      const effRa = rawRa !== undefined ? rawRa + (a.year >= 2026 ? 40 : 0) : 99999;
      const effRb = rawRb !== undefined ? rawRb + (b.year >= 2026 ? 40 : 0) : 99999;
      if (effRa !== effRb) return effRa - effRb;

      const wa = a.workTitleZh ? 0 : 1;
      const wb = b.workTitleZh ? 0 : 1;
      if (wa !== wb) return wa - wb;

      if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
      if (a.year !== b.year) return a.year - b.year;
      return a.id.localeCompare(b.id);
    });

    const N = sortedSongs.length;
    const t1ArtistCap = computeUnlockedArtistCount(M, 22);
    const t2ArtistCap = computeUnlockedArtistCount(M, 60);
    const t1SongCap = computeUnlockedSongCount(N, 18);
    const t2SongCap = computeUnlockedSongCount(N, 45);

    for (let j = 0; j < N; j++) {
      const song = sortedSongs[j];
      const songRank = j + 1;
      const isCuratedMega = getMegaHitOrder(song, megaLookup) !== null;

      song.artistRank = artistRank;
      song.songRank = songRank;
      delete song.leadArtists;

      if (
        (artistRank <= t1ArtistCap && (songRank <= t1SongCap || isCuratedMega)) ||
        (m.megaHitCount >= 1 && songRank === 1 && isCuratedMega)
      ) {
        song.difficulty = 1;
      } else if (artistRank <= t2ArtistCap && songRank <= t2SongCap) {
        song.difficulty = 2;
      } else {
        song.difficulty = 3;
      }
    }
  }

  // Assign inherited lead rank & leadArtists to mega-hit collaborations
  for (const cm of collabMetrics) {
    const leadRanks = (cm.leadArtists ?? [])
      .map((la) => artistRankMap.get(la))
      .filter((r): r is number => r !== undefined);
    const inheritedRank = leadRanks.length > 0 ? Math.min(...leadRanks) : M;
    cm.songs.forEach((song, idx) => {
      song.artistRank = inheritedRank;
      song.songRank = idx + 1;
      song.leadArtists = cm.leadArtists;
      song.difficulty = 1;
    });
  }

  // Assign ranks for workOnly tracks (keep difficulty = 1 and preserve song.id)
  let workOnlySeq = 1;
  for (const s of songs) {
    if (!s.workOnly) continue;
    s.artistRank = artistRankMap.get(s.artistJa) ?? M + 1;
    s.songRank = workOnlySeq++;
    s.difficulty = 1;
  }

  await fs.writeFile(filePath, JSON.stringify(songs), 'utf-8');

  // Print verification summary
  const top15 = soloMetrics
    .slice(0, 15)
    .map((m, idx) => `${idx + 1}.${m.artistJa}(H=${m.megaHitCount},N=${m.songs.length})`)
    .join(', ');
  const stdSongs = songs.filter((s) => !s.workOnly);
  const presetSummary = ALL_PRESET_ORDER.map((key) => {
    const p = DIFFICULTY_PRESETS[key];
    const res = filterAndWeightPool(stdSongs, {
      languages: [lang],
      scopeType: 'categories',
      categories: [],
      artists: [],
      yearMin: 1970,
      yearMax: 2026,
      answerMode: 'choice',
      breadth: p.breadth,
      depth: p.depth,
    });
    return `${key}=${res.unlockedArtistCount}A/${res.eligible.length}S`;
  }).join(' | ');

  console.log(`\n[${lang.toUpperCase()}] Total=${songs.length} (Std=${stdSongs.length}, Artists=${M})`);
  console.log(`  Top 15: ${top15}`);
  console.log(`  Presets: ${presetSummary}`);
}

async function main() {
  for (const lang of ['ja', 'yue', 'zh', 'en'] as SongLanguage[]) {
    await calibrateLanguage(lang);
  }
  console.log('\nBreadth x Depth offline calibration complete!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
