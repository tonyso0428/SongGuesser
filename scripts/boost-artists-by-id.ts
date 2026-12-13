import fs from 'node:fs/promises';
import path from 'node:path';
import { toRomaji } from 'wanakana';
import type { Song, SongCategory } from '../shared/types';
import { normalizeQuery } from '../shared/search';
import {
  cleanTrackTitle,
  isExcludedVersion,
  normalizeTrackKey,
  parseReleaseYear,
  validateCatalog,
} from './catalog-utils';
import { ARTIST_SEEDS, REMOVED_ARTISTS } from './seeds/artists';

const SONGS_FILE = path.resolve(process.cwd(), 'public', 'data', 'songs.json');
const META_FILE = path.resolve(process.cwd(), 'public', 'data', 'catalog-meta.json');

interface ITunesArtistItem {
  artistId?: number;
  artistName?: string;
}

interface ITunesTrackItem {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  artistName?: string;
  releaseDate?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson<T>(url: string): Promise<T | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 429 || res.status === 403) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      await sleep(3000 * (attempt + 1));
    }
  }
  return null;
}

function canonicalizeArtistName(artistJa: string): {
  artistJa: string;
  artistZh?: string | null;
  artistRomaji?: string;
} {
  const norm = normalizeQuery(artistJa);
  for (const seed of ARTIST_SEEDS) {
    const terms = [seed.artistJa, ...(seed.matchAliases ?? [])].map(normalizeQuery);
    if (terms.includes(norm)) {
      return {
        artistJa: seed.artistJa,
        artistZh: seed.artistZh,
        artistRomaji: seed.artistRomaji,
      };
    }
  }
  return { artistJa };
}

async function main() {
  const existingSongs = JSON.parse(await fs.readFile(SONGS_FILE, 'utf-8')) as Song[];
  const songsByKey = new Map<string, Song>();

  // Step 0: Canonicalize existing artist names so Romanized/Japanese duplicates merge cleanly
  for (const raw of existingSongs) {
    if (REMOVED_ARTISTS.has(raw.artistJa)) continue;
    const canon = canonicalizeArtistName(raw.artistJa);
    const s: Song = {
      ...raw,
      artistJa: canon.artistJa,
      artistZh: canon.artistZh !== undefined ? canon.artistZh : raw.artistZh,
      artistRomaji: canon.artistRomaji ?? raw.artistRomaji,
    };
    const key = normalizeTrackKey(s.titleJa, s.artistJa);
    if (!songsByKey.has(key)) {
      songsByKey.set(key, s);
    }
  }

  // Count current tracks per seeded artist
  const countMap = new Map<string, number>();
  for (const s of songsByKey.values()) {
    countMap.set(s.artistJa, (countMap.get(s.artistJa) ?? 0) + 1);
  }

  // Target: Vaundy (boost to 55!) + any seeded artist currently < 15 songs
  const targets = ARTIST_SEEDS.filter(
    (seed) => seed.artistJa === 'Vaundy' || (countMap.get(seed.artistJa) ?? 0) < 15
  );
  console.log(`Boosting ${targets.length} artists (including Vaundy and all <15-song seeded artists)...`);

  let nextSeq = songsByKey.size + 1;

  for (const seed of targets) {
    const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
      seed.artistJa
    )}&country=jp&media=music&entity=musicArtist&limit=5`;
    const artistData = await fetchJson<{ results?: ITunesArtistItem[] }>(searchUrl);
    await sleep(1600);

    const artistMatch =
      artistData?.results?.find(
        (a) =>
          a.artistName?.toLowerCase() === seed.artistJa.toLowerCase() ||
          seed.matchAliases?.some((al) => a.artistName?.toLowerCase() === al.toLowerCase())
      ) ?? artistData?.results?.[0];

    if (!artistMatch?.artistId) {
      console.log(`  [skip] Could not find artistId for ${seed.artistJa}`);
      continue;
    }

    const isVaundy = seed.artistJa === 'Vaundy';
    const limit = isVaundy ? 80 : 50;
    const maxCap = isVaundy ? 55 : 30;
    const lookupUrl = `https://itunes.apple.com/lookup?id=${artistMatch.artistId}&entity=song&limit=${limit}&country=jp`;
    const tracksData = await fetchJson<{ results?: ITunesTrackItem[] }>(lookupUrl);
    await sleep(1800);

    const tracks = (tracksData?.results ?? []).filter(
      (r) => r.wrapperType === 'track' && r.kind === 'song' && r.previewUrl && r.trackName
    );

    let added = 0;
    let currentCount = Array.from(songsByKey.values()).filter(
      (s) => s.artistJa === seed.artistJa
    ).length;

    for (const item of tracks) {
      if (currentCount >= maxCap) break;
      if (!item.trackId || !item.trackName || !item.previewUrl) continue;
      if (isExcludedVersion(item.trackName)) continue;
      const year = parseReleaseYear(item.releaseDate);
      if (!year || year < 1990) continue;

      const cleanTitle = cleanTrackTitle(item.trackName);
      const key = normalizeTrackKey(cleanTitle, seed.artistJa);
      if (songsByKey.has(key)) continue;

      const song: Song = {
        id: `jp-${String(nextSeq++).padStart(4, '0')}`,
        itunesTrackId: item.trackId,
        titleJa: cleanTitle,
        titleZh: null,
        titleRomaji: toRomaji(cleanTitle),
        aliases: [],
        artistJa: seed.artistJa,
        artistZh: seed.artistZh,
        artistRomaji: seed.artistRomaji,
        year,
        categories: [...seed.categories] as SongCategory[],
        workTitleZh: null,
        workTitleJa: null,
        workType: null,
        previewUrl: item.previewUrl,
        artworkUrl: (item.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
        appleMusicUrl: item.trackViewUrl ?? `https://music.apple.com/jp/song/${item.trackId}`,
        difficulty: currentCount < 10 ? 1 : 2,
      };
      songsByKey.set(key, song);
      added += 1;
      currentCount += 1;
    }

    console.log(`  ${seed.artistJa}: +${added} -> total ${currentCount}`);
  }

  const songs = Array.from(songsByKey.values()).sort(
    (a, b) => a.difficulty - b.difficulty || b.year - a.year || a.id.localeCompare(b.id)
  );
  songs.forEach((s, idx) => {
    s.id = `jp-${String(idx + 1).padStart(4, '0')}`;
  });

  const validation = validateCatalog(songs);
  const artistCounts = new Map<string, { artistJa: string; artistZh: string | null; count: number }>();
  for (const s of songs) {
    const cur = artistCounts.get(s.artistJa) ?? {
      artistJa: s.artistJa,
      artistZh: s.artistZh,
      count: 0,
    };
    cur.count += 1;
    artistCounts.set(s.artistJa, cur);
  }
  const artistPacks = Array.from(artistCounts.values())
    .filter((a) => a.count >= 15)
    .sort((a, b) => b.count - a.count);

  await fs.writeFile(SONGS_FILE, JSON.stringify(songs), 'utf-8');
  await fs.writeFile(
    META_FILE,
    JSON.stringify(
      {
        totalSongs: songs.length,
        generatedAt: new Date().toISOString(),
        categoryCounts: validation.categoryCounts,
        artistPacks,
      },
      null,
      2
    ),
    'utf-8'
  );

  console.log(`Done! Total songs: ${songs.length}, artist packs (>=15): ${artistPacks.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
