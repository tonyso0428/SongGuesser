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
import { ARTIST_SEEDS } from './seeds/artists';
import { WORK_SONG_SEEDS } from './seeds/works';
import { SPECIAL_TRACK_SEEDS } from './seeds/special-tracks';

interface ITunesResult {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  releaseDate?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
  primaryGenreName?: string;
}

const DELAY_MS = 220;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function searchITunes(
  term: string,
  limit: number,
  country: 'jp' | 'tw' = 'jp'
): Promise<ITunesResult[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&country=${country}&media=music&entity=song&limit=${limit}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 429 || res.status === 403) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      if (!res.ok) return [];
      const data = (await res.json()) as { results?: ITunesResult[] };
      return data.results ?? [];
    } catch {
      await sleep(800 * (attempt + 1));
    }
  }
  return [];
}

function upgradeArtwork(url?: string): string {
  if (!url) return '';
  return url.replace(/100x100bb\.jpg$/i, '300x300bb.jpg');
}

async function main() {
  const songsByKey = new Map<string, Song>();
  let nextSeq = 1;

  const upsertSong = (
    item: ITunesResult,
    overrides: Partial<Song> & { categories: SongCategory[] }
  ) => {
    if (!item.trackId || !item.trackName || !item.artistName || !item.previewUrl) return;
    if (isExcludedVersion(item.trackName)) return;

    const year = parseReleaseYear(item.releaseDate);
    if (!year || year < 1990) return;

    const cleanTitle = cleanTrackTitle(item.trackName);
    const artistJa = overrides.artistJa ?? item.artistName.trim();
    const key = normalizeTrackKey(cleanTitle, artistJa);

    const existing = songsByKey.get(key);
    if (existing) {
      existing.categories = Array.from(new Set([...existing.categories, ...overrides.categories]));
      if (overrides.titleZh && !existing.titleZh) existing.titleZh = overrides.titleZh;
      if (overrides.artistZh && !existing.artistZh) existing.artistZh = overrides.artistZh;
      if (overrides.aliases?.length) {
        existing.aliases = Array.from(new Set([...existing.aliases, ...overrides.aliases]));
      }
      if (overrides.workTitleZh && !existing.workTitleZh) {
        existing.workTitleZh = overrides.workTitleZh;
        existing.workTitleJa = overrides.workTitleJa ?? null;
        existing.workType = overrides.workType ?? null;
      }
      if (overrides.difficulty && overrides.difficulty < existing.difficulty) {
        existing.difficulty = overrides.difficulty;
      }
      return;
    }

    const titleJa = overrides.titleJa ?? cleanTitle;
    const song: Song = {
      id: `jp-${String(nextSeq++).padStart(4, '0')}`,
      itunesTrackId: item.trackId,
      titleJa,
      titleZh: overrides.titleZh ?? null,
      titleRomaji: toRomaji(titleJa),
      aliases: overrides.aliases ?? [],
      artistJa,
      artistZh: overrides.artistZh ?? null,
      artistRomaji: overrides.artistRomaji ?? toRomaji(artistJa),
      year,
      categories: Array.from(new Set(overrides.categories)),
      workTitleZh: overrides.workTitleZh ?? null,
      workTitleJa: overrides.workTitleJa ?? null,
      workType: overrides.workType ?? null,
      previewUrl: item.previewUrl,
      artworkUrl: upgradeArtwork(item.artworkUrl100),
      appleMusicUrl: item.trackViewUrl ?? `https://music.apple.com/jp/song/${item.trackId}`,
      difficulty: overrides.difficulty ?? 2,
    };

    songsByKey.set(key, song);
  };

  console.log(`Fetching ${WORK_SONG_SEEDS.length} curated anime/drama theme songs...`);
  for (const seed of WORK_SONG_SEEDS) {
    let results = await searchITunes(seed.searchTerm, 5, 'jp');
    if (results.length === 0) {
      results = await searchITunes(seed.searchTerm, 5, 'tw');
    }
    const match =
      results.find((r) => r.trackName && !isExcludedVersion(r.trackName) && r.previewUrl) ??
      results[0];
    if (match) {
      const cat: SongCategory = seed.workType === 'anime' ? 'anime' : 'drama';
      upsertSong(match, {
        titleZh: seed.titleZh,
        aliases: seed.aliases,
        categories: [cat],
        workTitleZh: seed.workTitleZh,
        workTitleJa: seed.workTitleJa,
        workType: seed.workType,
        difficulty: 1,
      });
    }
    await sleep(DELAY_MS);
  }

  console.log(`Fetching ${SPECIAL_TRACK_SEEDS.length} curated Vocaloid/VTuber/CityPop tracks...`);
  for (const seed of SPECIAL_TRACK_SEEDS) {
    let results = await searchITunes(seed.searchTerm, 5, 'jp');
    if (results.length === 0) {
      results = await searchITunes(seed.searchTerm, 5, 'tw');
    }
    const match =
      results.find((r) => r.trackName && !isExcludedVersion(r.trackName) && r.previewUrl) ??
      results[0];
    if (match) {
      upsertSong(match, {
        titleZh: seed.titleZh,
        aliases: seed.aliases,
        categories: seed.categories,
        difficulty: 1,
      });
    }
    await sleep(DELAY_MS);
  }

  console.log(`Fetching ${ARTIST_SEEDS.length} artist discographies...`);
  for (const artist of ARTIST_SEEDS) {
    const results = await searchITunes(artist.searchTerm, artist.limit ?? 35, 'jp');
    const normSeed = normalizeQuery(artist.artistJa);
    const normRomaji = normalizeQuery(artist.artistRomaji);

    let addedForArtist = 0;
    for (const item of results) {
      if (!item.artistName) continue;
      const normItemArtist = normalizeQuery(item.artistName);
      // Keep tracks where artist name matches the seed artist to keep artist packs clean
      const matchesArtist =
        normItemArtist.includes(normSeed) ||
        normSeed.includes(normItemArtist) ||
        (normRomaji.length >= 4 && normItemArtist.includes(normRomaji));
      if (!matchesArtist) continue;

      const before = songsByKey.size;
      upsertSong(item, {
        artistJa: artist.artistJa,
        artistZh: artist.artistZh,
        artistRomaji: artist.artistRomaji,
        categories: artist.categories,
        difficulty: addedForArtist < 8 ? 1 : 2,
      });
      if (songsByKey.size > before) addedForArtist += 1;
      if (addedForArtist >= 28) break;
    }
    await sleep(DELAY_MS);
  }

  const songs = Array.from(songsByKey.values()).sort(
    (a, b) => a.difficulty - b.difficulty || b.year - a.year || a.id.localeCompare(b.id)
  );

  // Re-assign clean sequential IDs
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

  const outDir = path.resolve(process.cwd(), 'public', 'data');
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(path.join(outDir, 'songs.json'), JSON.stringify(songs), 'utf-8');
  await fs.writeFile(
    path.join(outDir, 'catalog-meta.json'),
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

  console.log('--- Catalog Summary ---');
  console.log(`Total songs: ${songs.length}`);
  console.log('Category counts:', validation.categoryCounts);
  console.log(`Artist packs (>=15 songs): ${artistPacks.length}`);
  if (!validation.ok) {
    console.error('Validation errors:', validation.errors);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
