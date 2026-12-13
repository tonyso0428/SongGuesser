import { ALL_CATEGORIES, type Song, type SongCategory } from '../shared/types';
import { normalizeQuery } from '../shared/search';

const EXCLUDED_PATTERNS = [
  /\binstrumental\b/i,
  /\boff\s*vocal\b/i,
  /\bkaraoke\b/i,
  /\bbacking\s*track\b/i,
  /\bminus\s*one\b/i,
  /\blive\b/i,
  /\bconcert\b/i,
  /\btour\b/i,
  /\bacoustic\s*ver/i,
  /\bremix\b/i,
  /\btv\s*size\b/i,
  /\bshort\s*ver/i,
  /\banime\s*size\b/i,
  /カラオケ/,
  /インスト/,
  /オフボーカル/,
  /ライブ/,
  /弾き語り/,
];

export function parseReleaseYear(releaseDate?: string | null): number | null {
  if (!releaseDate) return null;
  const match = releaseDate.match(/^(\d{4})/);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : null;
}

export function isExcludedVersion(trackName: string): boolean {
  return EXCLUDED_PATTERNS.some((re) => re.test(trackName));
}

export function cleanTrackTitle(trackName: string): string {
  return trackName
    .replace(/\s*[-–—]\s*(Single|EP|Remaster(?:ed)?|Album\s*Ver\.?)\s*$/i, '')
    .replace(/\s*\((?:Single|Album\s*Ver\.?|Remaster(?:ed)?\s*\d*)\)\s*$/i, '')
    .trim();
}

export function normalizeTrackKey(trackName: string, artistName: string): string {
  const cleanTitle = cleanTrackTitle(trackName);
  return `${normalizeQuery(cleanTitle)}::${normalizeQuery(artistName)}`;
}

export interface CatalogValidationResult {
  ok: boolean;
  errors: string[];
  categoryCounts: Record<SongCategory, number>;
  artistPackCount: number;
}

export function validateCatalog(songs: Song[]): CatalogValidationResult {
  const errors: string[] = [];
  const categoryCounts: Record<SongCategory, number> = {
    jpop: 0,
    anime: 0,
    drama: 0,
    band: 0,
    vocaloid: 0,
    vtuber_utaite: 0,
    citypop: 0,
  };
  const artistCounts = new Map<string, number>();

  for (const song of songs) {
    if (song.year < 1990) {
      errors.push(`Song ${song.id} (${song.titleJa}) has year ${song.year} < 1990`);
    }
    if (!song.previewUrl || !song.previewUrl.startsWith('https://')) {
      errors.push(`Song ${song.id} (${song.titleJa}) has invalid previewUrl`);
    }
    for (const cat of song.categories) {
      if (cat in categoryCounts) {
        categoryCounts[cat] += 1;
      }
    }
    artistCounts.set(song.artistJa, (artistCounts.get(song.artistJa) ?? 0) + 1);
  }

  for (const cat of ALL_CATEGORIES) {
    if (categoryCounts[cat] === 0) {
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
