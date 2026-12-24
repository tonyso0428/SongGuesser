import { CATEGORIES_BY_LANGUAGE, type Song, type SongCategory } from '../shared/types';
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
