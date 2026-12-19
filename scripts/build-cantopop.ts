import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, SongCategory } from '../shared/types';
import { cleanTrackTitle, isExcludedVersion, normalizeTrackKey, parseReleaseYear } from './catalog-utils';
import { CANTOPOP_ARTISTS, type CantopopArtistSeed } from './seeds/cantopop-artists';

const CACHE_DIR = path.resolve(process.cwd(), 'scripts', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'cantopop-itunes-cache.json');
const OUT_FILE = path.resolve(process.cwd(), 'public', 'data', 'songs-yue.json');

const POLITE_DELAY_MS = 1650;
const BACKOFF_MS = [5000, 12000, 25000];

// Cantonese-exclusive characters strongly indicating Cantonese lyrics
const CANTO_CHAR_RE = /[佢嘅咁冇喺唔畀係嚟咗啲諗唞靚睇搵咗嘢]/;
const EXPLICIT_MANDARIN_RE = /(\(國\)|\(國語\)|國語版|国语|mandarin|普通話)/i;
const EXPLICIT_CANTO_RE = /(\(粵\)|\(粵語\)|粵語版|廣東話|cantonese)/i;

// Well-known HK Drama / Movie OST mappings for 猜港劇／港片名
const CANTO_OST_RULES: Array<{ titleMatch: string; workTitleZh: string; workType: 'drama' | 'movie' }> = [
  { titleMatch: '上海灘', workTitleZh: '上海灘', workType: 'drama' },
  { titleMatch: '鐵血丹心', workTitleZh: '射鵰英雄傳', workType: 'drama' },
  { titleMatch: '世間始終你好', workTitleZh: '射鵰英雄傳', workType: 'drama' },
  { titleMatch: '滄海一聲笑', workTitleZh: '笑傲江湖', workType: 'movie' },
  { titleMatch: '追', workTitleZh: '金枝玉葉', workType: 'movie' },
  { titleMatch: '無間道', workTitleZh: '無間道', workType: 'movie' },
  { titleMatch: '歲月如歌', workTitleZh: '衝上雲霄', workType: 'drama' },
  { titleMatch: '友情歲月', workTitleZh: '古惑仔之人在江湖', workType: 'movie' },
  { titleMatch: '越難越愛', workTitleZh: '使徒行者', workType: 'drama' },
  { titleMatch: '愛在記憶中找你', workTitleZh: '歲月風雲', workType: 'drama' },
  { titleMatch: '講不出聲', workTitleZh: '溏心風暴', workType: 'drama' },
  { titleMatch: '無心害你', workTitleZh: '溏心風暴之家好月圓', workType: 'drama' },
  { titleMatch: '義海豪情', workTitleZh: '巾幗梟雄之義海豪情', workType: 'drama' },
  { titleMatch: '紅蝴蝶', workTitleZh: '巾幗梟雄', workType: 'drama' },
  { titleMatch: '天命最高', workTitleZh: '尋秦記', workType: 'drama' },
  { titleMatch: '祝君好', workTitleZh: '十月初五的月光', workType: 'drama' },
  { titleMatch: '終身美麗', workTitleZh: '瘦身男女', workType: 'movie' },
  { titleMatch: '長相廝守', workTitleZh: '救殭清道夫', workType: 'movie' },
  { titleMatch: '差一點我們會飛', workTitleZh: '哪一天我們會飛', workType: 'movie' },
  { titleMatch: '記憶棉', workTitleZh: '記憶棉', workType: 'movie' },
  { titleMatch: '夕陽之歌', workTitleZh: '英雄本色 III', workType: 'movie' },
  { titleMatch: '當年情', workTitleZh: '英雄本色', workType: 'movie' },
  { titleMatch: '一生所愛', workTitleZh: '西遊記大結局之仙履奇緣', workType: 'movie' },
  { titleMatch: '難唸的經', workTitleZh: '天龍八部', workType: 'drama' },
  { titleMatch: '萬水千山縱橫', workTitleZh: '天龍八部', workType: 'drama' },
  { titleMatch: '雪山飛狐', workTitleZh: '雪山飛狐', workType: 'drama' },
  { titleMatch: '笑看風雲', workTitleZh: '笑看風雲', workType: 'drama' },
  { titleMatch: '難兄難弟', workTitleZh: '難兄難弟', workType: 'drama' },
  { titleMatch: '今生今世', workTitleZh: '金枝玉葉', workType: 'movie' },
  { titleMatch: '分分鐘需要你', workTitleZh: '分分鐘需要你', workType: 'movie' },
  { titleMatch: '真的愛你', workTitleZh: 'Beyond 經典', workType: 'movie' },
  { titleMatch: '誰明浪子心', workTitleZh: '還我本色', workType: 'drama' },
  { titleMatch: '一生何求', workTitleZh: '義不容情', workType: 'drama' },
  { titleMatch: '現代愛情故事', workTitleZh: '現代愛情故事', workType: 'movie' },
  { titleMatch: '片片楓葉情', workTitleZh: '片片楓葉情', workType: 'movie' },
  { titleMatch: '化蝶', workTitleZh: '梁祝', workType: 'movie' },
  { titleMatch: '愛與誠', workTitleZh: '愛與誠', workType: 'movie' },
];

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
    console.log(`Loaded ${Object.keys(cache).length} cached HK iTunes queries.`);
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

/**
 * 4-Layer Cantonese Purity Filter:
 * Separates Cantopop from Mandopop for bilingual superstars cleanly.
 */
export function isCantoneseTrack(item: ITunesTrackItem, seed: CantopopArtistSeed): boolean {
  const title = item.trackName ?? '';
  const album = item.collectionName ?? '';
  const genre = (item.primaryGenreName ?? '').toLowerCase();

  // Explicit Mandarin marker in title or album -> reject
  if (EXPLICIT_MANDARIN_RE.test(title) || EXPLICIT_MANDARIN_RE.test(album)) {
    return false;
  }

  // Explicit Cantonese marker or Cantonese-exclusive chars -> accept!
  if (EXPLICIT_CANTO_RE.test(title) || CANTO_CHAR_RE.test(title)) {
    return true;
  }

  // Apple Music official genre tag (English or Traditional Chinese HK storefront)
  if (genre.includes('cantopop') || genre.includes('廣東歌') || genre.includes('香港流行')) {
    return true;
  }
  if (genre.includes('mandopop') || genre.includes('國語流行')) {
    return false;
  }

  // For bilingual stars, if Apple Music didn't tag Cantopop (e.g. generic "Pop"), be cautious
  if (seed.bilingual) {
    return false;
  }

  // Pure Cantopop artists pass on generic Pop / Rock / Soundtrack
  return true;
}

function classifyCantoCategories(year: number, seed: CantopopArtistSeed, hasOst: boolean): SongCategory[] {
  const cats: SongCategory[] = [];
  if (year <= 1999) {
    cats.push('canto_classic');
  } else if (year <= 2019) {
    cats.push('canto_ktv');
  } else {
    cats.push('canto_new');
  }
  if (seed.isBand) cats.push('canto_band');
  if (hasOst) cats.push('canto_ost');
  return cats;
}

async function main() {
  await loadCache();
  const songsByKey = new Map<string, Song>();
  let nextSeq = 1;

  console.log(`Fetching ${CANTOPOP_ARTISTS.length} Cantonese artists (1975–2026) from iTunes HK...`);

  let idx = 0;
  for (const seed of CANTOPOP_ARTISTS) {
    idx += 1;
    let artistId: number | null = null;

    for (const term of seed.searchTerms) {
      const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&country=hk&media=music&entity=musicArtist&limit=5`;
      const data = await fetchCached<{ results?: ITunesArtistItem[] }>(`artist:${term}`, searchUrl);
      const match =
        data?.results?.find((a) => {
          const n = (a.artistName ?? '').toLowerCase();
          return seed.searchTerms.some((t) => n.includes(t.toLowerCase()));
        }) ?? data?.results?.[0];
      if (match?.artistId) {
        artistId = match.artistId;
        break;
      }
    }

    if (!artistId) {
      console.log(`  [skip] No HK artistId found for ${seed.artistJa}`);
      continue;
    }

    const limit = Math.min(80, (seed.maxTracks ?? 35) + 30);
    const lookupUrl = `https://itunes.apple.com/lookup?id=${artistId}&entity=song&limit=${limit}&country=hk`;
    const tracksData = await fetchCached<{ results?: ITunesTrackItem[] }>(
      `tracks:${artistId}:${limit}`,
      lookupUrl
    );

    const tracks = (tracksData?.results ?? []).filter(
      (r) => r.wrapperType === 'track' && r.kind === 'song' && r.previewUrl && r.trackName
    );

    let added = 0;
    const maxTracks = seed.maxTracks ?? 35;

    for (const item of tracks) {
      if (added >= maxTracks) break;
      if (!item.trackId || !item.trackName || !item.previewUrl) continue;
      if (isExcludedVersion(item.trackName)) continue;
      if (!isCantoneseTrack(item, seed)) continue;

      const year = parseReleaseYear(item.releaseDate);
      if (!year || year < 1975) continue;

      const cleanTitle = cleanTrackTitle(item.trackName);
      const key = normalizeTrackKey(cleanTitle, seed.artistJa);
      if (songsByKey.has(key)) continue;

      const ost = CANTO_OST_RULES.find((r) => cleanTitle.includes(r.titleMatch));
      const categories = classifyCantoCategories(year, seed, Boolean(ost));

      const song: Song = {
        id: `yue-${String(nextSeq++).padStart(4, '0')}`,
        itunesTrackId: item.trackId,
        language: 'yue',
        titleJa: cleanTitle,
        titleZh: null,
        titleRomaji: '',
        aliases: [],
        artistJa: seed.artistJa,
        artistZh: null,
        artistRomaji: seed.artistRomaji,
        year,
        categories,
        vocalType: seed.vocalType,
        workTitleZh: ost?.workTitleZh ?? null,
        workTitleJa: null,
        workType: ost?.workType ?? null,
        previewUrl: item.previewUrl,
        artworkUrl: (item.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
        appleMusicUrl: item.trackViewUrl ?? `https://music.apple.com/hk/song/${item.trackId}`,
        difficulty: added < 8 ? 1 : 2,
      };

      songsByKey.set(key, song);
      added += 1;
    }

    if (idx % 10 === 0 || idx === CANTOPOP_ARTISTS.length) {
      console.log(`  Progress: ${idx}/${CANTOPOP_ARTISTS.length} artists (Cantonese catalog: ${songsByKey.size} songs)`);
    }
  }

  await flushCache(true);

  const songs = Array.from(songsByKey.values()).sort(
    (a, b) => a.difficulty - b.difficulty || b.year - a.year || a.id.localeCompare(b.id)
  );
  songs.forEach((s, i) => {
    s.id = `yue-${String(i + 1).padStart(4, '0')}`;
  });

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(songs), 'utf-8');

  const catCounts: Record<string, number> = {};
  const artistCounts = new Map<string, number>();
  for (const s of songs) {
    for (const c of s.categories) catCounts[c] = (catCounts[c] ?? 0) + 1;
    artistCounts.set(s.artistJa, (artistCounts.get(s.artistJa) ?? 0) + 1);
  }
  const packs15 = Array.from(artistCounts.values()).filter((c) => c >= 15).length;

  console.log('--- Cantonese Catalog Summary ---');
  console.log(`Total Cantonese songs: ${songs.length}`);
  console.log('Category counts:', catCounts);
  console.log(`Unique artists: ${artistCounts.size}, artist packs (>=15): ${packs15}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
