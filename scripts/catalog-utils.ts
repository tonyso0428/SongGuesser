import { CATEGORIES_BY_LANGUAGE, type Song, type SongCategory, type SongLanguage } from '../shared/types';
import { normalizeQuery } from '../shared/search';

const EXCLUDED_PATTERNS = [
  /\binstrumental\b/i,
  /\boff\s*vocal\b/i,
  /\bkaraoke\b/i,
  /\bbacking\s*track\b/i,
  /\bminus\s*one\b/i,
  /[\(\[\-–—]\s*live\b/i,
  /\blive\s+(?:at|in|from|version|ver\.?|session|recording|on)\b/i,
  /\bconcert\b/i,
  /\btour\b/i,
  /[\(\[\-–—]\s*acoustic\b/i,
  /\bacoustic\s*(?:ver|version|session|mix)\b/i,
  /[\(\[]\s*mixed\s*[\)\]]/i,
  /[+-]\d+\s*key\b/i,
  /原曲歌手[:：]/,
  /\bfrom\s+the\s+first\s+take\b/i,
  /\bthe\s+first\s+take\b/i,
  /\bre-?recorded\b/i,
  /\b歌ってみた\b|\butattemita\b/i,
  /\bsped\s*up\b/i,
  /\bslowed\b/i,
  /\blullaby\b/i,
  /\bcommentary\b/i,
  /\ba\s*cappella\b|\bacapella\b/i,
  /\b8[\s-]*bit\b/i,
  /\bdemo\b/i,
  /\bvoice\s*memo\b/i,
  /\btv\s*size\b/i,
  /\bshort\s*ver/i,
  /\banime\s*size\b/i,
  /カラオケ/,
  /インスト/,
  /オフボーカル/,
  /ライブ/,
  /弾き語り/,
];

const REMIX_PATTERN = /\bremix\b/i;

export function parseReleaseYear(releaseDate?: string | null): number | null {
  if (!releaseDate) return null;
  const match = releaseDate.match(/^(\d{4})/);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : null;
}

export function isExcludedVersion(
  trackName: string,
  options?: { allowRemix?: boolean }
): boolean {
  if (EXCLUDED_PATTERNS.some((re) => re.test(trackName))) return true;
  if (!options?.allowRemix && REMIX_PATTERN.test(trackName)) return true;
  return false;
}

export function cleanTrackTitle(trackName: string): string {
  return trackName
    .replace(
      /\s*[-–—]\s*(?:Single(?:\s*Version)?|EP|(?:\d{4}\s+)?Remaster(?:ed)?(?:\s*\d{4})?|Album\s*Ver(?:sion|\.)?|Radio\s*Edit|Mono|Stereo|Explicit)\s*$/i,
      ''
    )
    .replace(
      /\s*[\(\[]\s*(?:Single(?:\s*Version)?|Album\s*Ver(?:sion|\.)?|(?:\d{4}\s+)?Remaster(?:ed)?(?:\s*\d{4})?|Taylor['’]s\s*Version|Radio\s*Edit|Bonus\s*Track|Deluxe(?:\s*Edition)?|From\s*the\s*Vault)\s*[\)\]]\s*$/gi,
      ''
    )
    .replace(
      /\s*[\(\[]\s*(?:Taylor['’]s\s*Version|(?:\d{4}\s+)?Remaster(?:ed)?(?:\s*\d{4})?|Radio\s*Edit)\s*[\)\]]/gi,
      ''
    )
    .trim();
}

export function normalizeTrackKey(trackName: string, artistName: string): string {
  const cleanTitle = cleanTrackTitle(trackName)
    .replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?|with)\s+[^\)\]]+[\)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?)\s+.+$/i, '')
    .trim();
  return `${normalizeQuery(cleanTitle)}::${normalizeQuery(artistName)}`;
}

/**
 * Strips trailing version tags, movie/drama tie-in brackets, AIR/Night Version suffixes,
 * and featuring credits to isolate the core composition title for deduplication.
 * Preserves leading parenthetical phrases like "(I've Had) The Time of My Life".
 */
export function extractBaseSongTitle(trackName: string): string {
  let t = cleanTrackTitle(trackName);
  // Strip non-leading parenthetical / bracketed annotations (tie-ins, versions, feat, etc.)
  t = t
    .replace(/(?<=\S)\s*[\(\[（【][^\)\]）】]*[\)\]）】]/g, '')
    .replace(/\s+[-–—]\s+.*$/, '')
    .replace(/\s*[~～][^~～]+[~～]\s*$/, '')
    .replace(/\s+AIR$/i, '')
    .trim();

  const norm = normalizeQuery(t);
  if (norm.length > 0) return norm;
  return normalizeQuery(cleanTrackTitle(trackName));
}

function hasVersionAnnotation(title: string): boolean {
  return /(?<=\S)\s*[\(\[（【]|[-–—]\s+\S|\b(?:ver\.?|version|edit|mix|remaster|live|acoustic)\b/i.test(
    title
  );
}

function countEnglishWords(rawTitle: string): number {
  const base = rawTitle
    .replace(/(?<=\S)\s*[\(\[（【][^\)\]）】]*[\)\]）】]/g, '')
    .replace(/\s+[-–—]\s+.*$/, '')
    .trim();
  const words = base.match(/[A-Za-z0-9']+/g);
  return words ? words.length : 0;
}

function isDistinctiveCrossArtistTitle(rawTitle: string, baseNorm: string, lang: SongLanguage): boolean {
  if (lang === 'yue' || lang === 'zh') {
    const cjkChars = (baseNorm.match(/[\u4e00-\u9fff]/g) ?? []).length;
    if (cjkChars >= 3) return true;
    // Iconic 2-char Cantonese classics frequently covered
    if (lang === 'yue' && (baseNorm === '如風' || baseNorm === '追')) return true;
    return baseNorm.length >= 12;
  }
  if (lang === 'ja') {
    const jpChars = (baseNorm.match(/[\u3040-\u30ff\u4e00-\u9fff]/g) ?? []).length;
    if (jpChars >= 5) return true;
    // 3-4 char titles with hiragana particles like 雪の華
    if (jpChars >= 3 && /[のをにがはとてで]/.test(baseNorm)) return true;
    return false;
  }
  // English: require >= 4 words so short titles ("Baby", "Stay", "Beautiful") stay distinct per artist
  return countEnglishWords(rawTitle) >= 4 && baseNorm.length >= 14;
}

function pickCanonicalSong(a: Song, b: Song, canonicalKeys?: Set<string>): Song {
  const ka = normalizeTrackKey(a.titleJa, a.artistJa);
  const kb = normalizeTrackKey(b.titleJa, b.artistJa);
  const ca = canonicalKeys?.has(ka) ? 1 : 0;
  const cb = canonicalKeys?.has(kb) ? 1 : 0;
  if (ca !== cb) return ca > cb ? a : b;

  if (a.difficulty !== b.difficulty) return a.difficulty < b.difficulty ? a : b;

  const va = hasVersionAnnotation(a.titleJa) ? 1 : 0;
  const vb = hasVersionAnnotation(b.titleJa) ? 1 : 0;
  if (va !== vb) return va < vb ? a : b;

  // Prefer original earlier release over later covers/re-issues
  if (a.year !== b.year) return a.year < b.year ? a : b;

  return a.titleJa.length <= b.titleJa.length ? a : b;
}

/**
 * Multi-layer shard deduplicator:
 * 1. Exact `itunesTrackId` or `previewUrl`
 * 2. Same artist + same `extractBaseSongTitle` (collapses all multi-version / tie-in / edit duplicates)
 * 3. Same release year + same base title duet/chorus split across collab artists
 * 4. Cross-artist cover versions of distinctive compositions (e.g. 歲月如歌, K歌之王, 雪の華)
 */
export function deduplicateCatalogShard(
  songs: Song[],
  lang: SongLanguage,
  canonicalKeys?: Set<string>
): Song[] {
  const workOnlyTracks: Song[] = [];
  const seenTrackIds = new Set<number>();
  const seenPreviews = new Set<string>();

  // Pass 1: TrackId / PreviewUrl dedup + separate workOnly scores
  const pass1: Song[] = [];
  for (const s of songs) {
    if (seenTrackIds.has(s.itunesTrackId)) continue;
    if (s.previewUrl && seenPreviews.has(s.previewUrl)) continue;
    seenTrackIds.add(s.itunesTrackId);
    if (s.previewUrl) seenPreviews.add(s.previewUrl);

    if (s.workOnly) {
      workOnlyTracks.push(s);
    } else {
      pass1.push(s);
    }
  }

  // Pass 2: Same-artist + same base composition title
  const byArtistBase = new Map<string, Song>();
  for (const s of pass1) {
    const base = extractBaseSongTitle(s.titleJa);
    const artistNorm = normalizeQuery(s.artistJa);
    const key = `${artistNorm}::${base}`;
    const existing = byArtistBase.get(key);
    if (!existing) {
      byArtistBase.set(key, s);
    } else {
      const winner = pickCanonicalSong(existing, s, canonicalKeys);
      if (!winner.workTitleZh && (existing.workTitleZh || s.workTitleZh)) {
        winner.workTitleZh = existing.workTitleZh ?? s.workTitleZh;
        winner.workType = existing.workType ?? s.workType;
      }
      byArtistBase.set(key, winner);
    }
  }

  // Pass 3: Same-year duet / charity-chorus split across multiple artists
  const byYearBase = new Map<string, Song>();
  const pass3: Song[] = [];
  for (const s of byArtistBase.values()) {
    const base = extractBaseSongTitle(s.titleJa);
    const canCollapseSameYear =
      lang !== 'en' ? base.length >= 2 : countEnglishWords(s.titleJa) >= 3;
    if (!canCollapseSameYear) {
      pass3.push(s);
      continue;
    }
    const yKey = `${s.year}::${base}`;
    const existing = byYearBase.get(yKey);
    if (!existing) {
      byYearBase.set(yKey, s);
    } else {
      byYearBase.set(yKey, pickCanonicalSong(existing, s, canonicalKeys));
    }
  }
  pass3.push(...byYearBase.values());

  // Pass 4: Cross-artist cover deduplication on distinctive titles (e.g. 歲月如歌, K歌之王, 雪の華)
  const byDistinctiveTitle = new Map<string, Song>();
  const keptNonDistinctive: Song[] = [];
  for (const s of pass3) {
    const base = extractBaseSongTitle(s.titleJa);
    if (!isDistinctiveCrossArtistTitle(s.titleJa, base, lang)) {
      keptNonDistinctive.push(s);
      continue;
    }
    const existing = byDistinctiveTitle.get(base);
    if (!existing) {
      byDistinctiveTitle.set(base, s);
    } else {
      const winner = pickCanonicalSong(existing, s, canonicalKeys);
      if (!winner.workTitleZh && (existing.workTitleZh || s.workTitleZh)) {
        winner.workTitleZh = existing.workTitleZh ?? s.workTitleZh;
        winner.workType = existing.workType ?? s.workType;
      }
      byDistinctiveTitle.set(base, winner);
    }
  }

  return [...keptNonDistinctive, ...byDistinctiveTitle.values(), ...workOnlyTracks];
}

export interface CatalogValidationResult {
  ok: boolean;
  errors: string[];
  categoryCounts: Partial<Record<SongCategory, number>>;
  artistPackCount: number;
}

export function validateCatalog(songs: Song[]): CatalogValidationResult {
  const errors: string[] = [];
  const categoryCounts: Partial<Record<SongCategory, number>> = {};
  for (const cat of CATEGORIES_BY_LANGUAGE.ja) {
    categoryCounts[cat] = 0;
  }
  const artistCounts = new Map<string, number>();

  for (const song of songs) {
    if (song.year < 1990) {
      errors.push(`Song ${song.id} (${song.titleJa}) has year ${song.year} < 1990`);
    }
    if (!song.previewUrl || !song.previewUrl.startsWith('https://')) {
      errors.push(`Song ${song.id} (${song.titleJa}) has invalid previewUrl`);
    }
    for (const cat of song.categories) {
      categoryCounts[cat] = (categoryCounts[cat] ?? 0) + 1;
    }
    artistCounts.set(song.artistJa, (artistCounts.get(song.artistJa) ?? 0) + 1);
  }

  for (const cat of CATEGORIES_BY_LANGUAGE.ja) {
    if ((categoryCounts[cat] ?? 0) === 0) {
      errors.push(`Category ${cat} has 0 songs`);
    }
  }

  let artistPackCount = 0;
  for (const count of artistCounts.values()) {
    if (count >= 15) artistPackCount += 1;
  }

  return {
    ok: errors.length === 0,
    errors,
    categoryCounts,
    artistPackCount,
  };
}
