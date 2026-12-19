import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, SongCategory } from '../shared/types';
import { cleanTrackTitle, isExcludedVersion, normalizeTrackKey, parseReleaseYear } from './catalog-utils';
import { ENGLISH_ARTISTS, type EnglishArtistSeed } from './seeds/english-artists';
import { ENGLISH_ANTHEMS } from './seeds/english-anthems';

const CACHE_DIR = path.resolve(process.cwd(), 'scripts', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'english-itunes-cache.json');
const OUT_FILE = path.resolve(process.cwd(), 'public', 'data', 'songs-en.json');

const POLITE_DELAY_MS = 1350;
const BACKOFF_MS = [5000, 12000, 25000];
const YEAR_FLOOR = 1970;

// Reject non-English-script tracks (CJK / Cyrillic / Arabic / Hangul / Thai)
const NON_LATIN_SCRIPT_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/;
// Reject common Spanish/French-only versions when artist is bilingual (e.g. Shakira, Enrique)
const SPANISH_VERSION_RE = /\b(?:versi[oó]n\s*en\s*espa[nñ]ol|en\s*espa[nñ]ol|spanish\s*version)\b/i;

interface ITunesArtistItem {
  artistId?: number;
  artistName?: string;
}

interface ITunesTrackItem {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  collectionName?: string;
  artistName?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
}

let cache: Record<string, unknown> = {};
let dirty = 0;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function loadCache() {
  try {
    cache = JSON.parse(await fs.readFile(CACHE_FILE, 'utf-8')) as Record<string, unknown>;
    console.log(`Loaded ${Object.keys(cache).length} cached US iTunes queries.`);
  } catch {
    cache = {};
  }
}

async function flushCache(force = false) {
  if (!force && dirty < 4) return;
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(CACHE_FILE, JSON.stringify(cache), 'utf-8');
  dirty = 0;
}

async function fetchCached<T>(key: string, url: string): Promise<T | null> {
  if (key in cache) return cache[key] as T;

  for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 429 || res.status === 403) {
        if (attempt < BACKOFF_MS.length) {
          console.log(`  [429 backoff ${BACKOFF_MS[attempt]}ms] ${key}`);
          await sleep(BACKOFF_MS[attempt]);
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      const data = (await res.json()) as T;
      cache[key] = data;
      dirty += 1;
      await flushCache(false);
      await sleep(POLITE_DELAY_MS);
      return data;
    } catch {
      if (attempt < BACKOFF_MS.length) await sleep(BACKOFF_MS[attempt]);
    }
  }
  return null;
}

function normArtist(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function artistNameMatches(itunesArtist: string | undefined, expectedPatterns: string[]): boolean {
  if (!itunesArtist) return false;
  const hay = normArtist(itunesArtist);
  return expectedPatterns.some((p) => {
    const needle = normArtist(p);
    return needle.length > 0 && hay.includes(needle);
  });
}

function isAcceptableEnglishTrack(item: ITunesTrackItem, allowInstrumentalScore = false): boolean {
  const title = item.trackName ?? '';
  if (!title || !item.previewUrl || !item.trackId) return false;
  if (!allowInstrumentalScore && isExcludedVersion(title)) return false;
  if (NON_LATIN_SCRIPT_RE.test(title)) return false;
  if (SPANISH_VERSION_RE.test(title)) return false;
  // Skip spoken-word / interview / skit / intro-outro filler
  if (/\b(?:interlude|skit|interview|podcast|medley|megamix|karaoke)\b/i.test(title)) return false;
  return true;
}

function deriveCategories(year: number, seed: EnglishArtistSeed): SongCategory[] {
  const cats = new Set<SongCategory>(seed.primaryCategories);
  if (year <= 1999) {
    cats.add('en_classic');
  } else if (cats.size === 1 && cats.has('en_classic')) {
    cats.add('en_pop');
  }
  return Array.from(cats);
}

async function main() {
  await loadCache();

  const songsByKey = new Map<string, Song>();
  const usedTrackIds = new Set<number>();
  let nextSeq = 1;

  // =========================================================================
  // LAYER 1: Curated Essential Global Anthems, One-Hit Wonders & Verified OSTs
  // =========================================================================
  console.log(`Layer 1: Fetching ${ENGLISH_ANTHEMS.length} curated global anthems & OSTs...`);
  let anthemAdded = 0;

  for (const anthem of ENGLISH_ANTHEMS) {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      anthem.searchQuery
    )}&country=us&media=music&entity=song&limit=10`;
    const data = await fetchCached<{ results?: ITunesTrackItem[] }>(
      `anthem:${anthem.searchQuery}`,
      url
    );
    const candidates = (data?.results ?? []).filter(
      (r) =>
        r.wrapperType === 'track' &&
        r.kind === 'song' &&
        isAcceptableEnglishTrack(r, Boolean(anthem.workOnly)) &&
        artistNameMatches(r.artistName, [anthem.expectedArtistPattern])
    );

    const normTargetTitle = normArtist(cleanTrackTitle(anthem.title));
    const best =
      candidates.find((c) => normArtist(cleanTrackTitle(c.trackName ?? '')) === normTargetTitle) ??
      candidates.find((c) => normArtist(cleanTrackTitle(c.trackName ?? '')).includes(normTargetTitle)) ??
      candidates[0];

    if (!best || !best.trackId || !best.trackName || !best.previewUrl) continue;
    if (usedTrackIds.has(best.trackId)) continue;

    const year = parseReleaseYear(best.releaseDate);
    if (!year || (!anthem.workOnly && year < YEAR_FLOOR)) continue;

    const cleanTitle = cleanTrackTitle(best.trackName);
    const key = normalizeTrackKey(cleanTitle, anthem.artistJa);
    if (songsByKey.has(key)) continue;

    songsByKey.set(key, {
      id: `en-${String(nextSeq++).padStart(4, '0')}`,
      itunesTrackId: best.trackId,
      language: 'en',
      titleJa: cleanTitle,
      titleZh: null,
      titleRomaji: '',
      aliases: [],
      artistJa: anthem.artistJa,
      artistZh: anthem.artistZh ?? null,
      artistRomaji: anthem.artistJa.toLowerCase(),
      year: Math.max(YEAR_FLOOR, year),
      categories: anthem.categories,
      vocalType: anthem.vocalType,
      ...(anthem.workOnly ? { workOnly: true } : {}),
      workTitleZh: anthem.workTitleZh ?? null,
      workTitleJa: null,
      workType: anthem.workType ?? null,
      previewUrl: best.previewUrl,
      artworkUrl: (best.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
      appleMusicUrl: best.trackViewUrl ?? `https://music.apple.com/us/song/${best.trackId}`,
      difficulty: 1,
    });
    usedTrackIds.add(best.trackId);
    anthemAdded += 1;
  }
  console.log(`Layer 1 complete: ${anthemAdded}/${ENGLISH_ANTHEMS.length} curated anthems added.`);

  // =========================================================================
  // LAYER 2: Tiered Superstar Artist Roster (Popularity-Sorted US Lookup)
  // =========================================================================
  console.log(`Layer 2: Fetching ${ENGLISH_ARTISTS.length} tiered English artists (1970–2026)...`);

  let idx = 0;
  for (const seed of ENGLISH_ARTISTS) {
    idx += 1;
    const expectedPatterns = seed.expectedArtistPatterns ?? [seed.artistJa];
    let artistId: number | null = null;

    for (const term of seed.searchTerms) {
      const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&country=us&media=music&entity=musicArtist&limit=8`;
      const data = await fetchCached<{ results?: ITunesArtistItem[] }>(`artist:${term}`, searchUrl);
      const results = data?.results ?? [];
      // STRICT exact match first, then pattern match; NEVER blindly fall back to results[0]
      const exact = results.find((a) => normArtist(a.artistName ?? '') === normArtist(seed.artistJa));
      const pattern = results.find((a) => artistNameMatches(a.artistName, expectedPatterns));
      const match = exact ?? pattern;
      if (match?.artistId) {
        artistId = match.artistId;
        break;
      }
    }

    if (!artistId) {
      console.log(`  [skip] No verified US artistId for ${seed.artistJa}`);
      continue;
    }

    const limit = Math.min(120, seed.maxTracks + 45);
    const lookupUrl = `https://itunes.apple.com/lookup?id=${artistId}&entity=song&limit=${limit}&country=us`;
    const tracksData = await fetchCached<{ results?: ITunesTrackItem[] }>(
      `tracks:${artistId}:${limit}`,
      lookupUrl
    );

    const tracks = (tracksData?.results ?? []).filter(
      (r) =>
        r.wrapperType === 'track' &&
        r.kind === 'song' &&
        isAcceptableEnglishTrack(r) &&
        artistNameMatches(r.artistName, expectedPatterns)
    );

    let added = 0;
    for (const item of tracks) {
      if (added >= seed.maxTracks) break;
      if (!item.trackId || !item.trackName || !item.previewUrl) continue;
      if (usedTrackIds.has(item.trackId)) continue;

      const year = parseReleaseYear(item.releaseDate);
      if (!year || year < YEAR_FLOOR) continue;

      const cleanTitle = cleanTrackTitle(item.trackName);
      if (!cleanTitle) continue;

      const key = normalizeTrackKey(cleanTitle, seed.artistJa);
      if (songsByKey.has(key)) continue;

      const categories = deriveCategories(year, seed);

      songsByKey.set(key, {
        id: `en-${String(nextSeq++).padStart(4, '0')}`,
        itunesTrackId: item.trackId,
        language: 'en',
        titleJa: cleanTitle,
        titleZh: null,
        titleRomaji: '',
        aliases: [],
        artistJa: seed.artistJa,
        artistZh: seed.artistZh,
        artistRomaji: seed.artistRomaji,
        year,
        categories,
        vocalType: seed.vocalType,
        workTitleZh: null,
        workTitleJa: null,
        workType: null,
        previewUrl: item.previewUrl,
        artworkUrl: (item.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
        appleMusicUrl: item.trackViewUrl ?? `https://music.apple.com/us/song/${item.trackId}`,
        difficulty: added < 10 ? 1 : 2,
      });
      usedTrackIds.add(item.trackId);
      added += 1;
    }

    if (idx % 15 === 0 || idx === ENGLISH_ARTISTS.length) {
      console.log(
        `  Progress: ${idx}/${ENGLISH_ARTISTS.length} artists (English catalog: ${songsByKey.size} songs)`
      );
    }
  }

  await flushCache(true);

  const songs = Array.from(songsByKey.values()).sort(
    (a, b) => a.difficulty - b.difficulty || b.year - a.year || a.id.localeCompare(b.id)
  );
  songs.forEach((s, i) => {
    s.id = `en-${String(i + 1).padStart(4, '0')}`;
  });

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(songs), 'utf-8');

  const catCounts: Record<string, number> = {};
  const artistCounts = new Map<string, number>();
  let ostCount = 0;
  for (const s of songs) {
    if (s.workTitleZh) ostCount += 1;
    for (const c of s.categories) catCounts[c] = (catCounts[c] ?? 0) + 1;
    artistCounts.set(s.artistJa, (artistCounts.get(s.artistJa) ?? 0) + 1);
  }
  const packs15 = Array.from(artistCounts.values()).filter((c) => c >= 15).length;

  console.log('--- English Catalog Summary ---');
  console.log(`Total English songs: ${songs.length}`);
  console.log(`Verified OST/Movie tracks: ${ostCount}`);
  console.log('Category counts:', catCounts);
  console.log(`Unique artists: ${artistCounts.size}, artist packs (>=15): ${packs15}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
