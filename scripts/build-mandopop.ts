import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, SongCategory } from '../shared/types';
import { cleanTrackTitle, isExcludedVersion, normalizeTrackKey, parseReleaseYear } from './catalog-utils';
import { MANDOPOP_ARTISTS, type MandopopArtistSeed } from './seeds/mandopop-artists';

const CACHE_DIR = path.resolve(process.cwd(), 'scripts', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'mandopop-itunes-cache.json');
const OUT_FILE = path.resolve(process.cwd(), 'public', 'data', 'songs-zh.json');

const POLITE_DELAY_MS = 1650;
const BACKOFF_MS = [5000, 12000, 25000];

const CANTO_CHAR_RE = /[佢嘅咁冇喺唔畀係嚟咗啲諗唞靚睇搵嘢]/;
const EXPLICIT_CANTO_OR_HOKKIEN_RE = /(\(粵\)|\(粵語\)|粵語版|廣東話|cantonese|\(台\)|台語版|閩南語)/i;
const EXPLICIT_MANDARIN_RE = /(\(國\)|\(國語\)|國語版|国语|mandarin)/i;

// Iconic Mandarin Drama / Movie OST mappings for 猜偶像劇／電影名
const MANDO_OST_RULES: Array<{ titleMatch: string; workTitleZh: string; workType: 'drama' | 'movie' }> = [
  { titleMatch: '情非得已', workTitleZh: '流星花園', workType: 'drama' },
  { titleMatch: '流星雨', workTitleZh: '流星花園', workType: 'drama' },
  { titleMatch: '你要的愛', workTitleZh: '流星花園', workType: 'drama' },
  { titleMatch: '遇見', workTitleZh: '向左走向右走', workType: 'movie' },
  { titleMatch: '想見你想見你想見你', workTitleZh: '想見你', workType: 'drama' },
  { titleMatch: 'Last Dance', workTitleZh: '想見你', workType: 'drama' },
  { titleMatch: '那些年', workTitleZh: '那些年，我們一起追的女孩', workType: 'movie' },
  { titleMatch: '小幸運', workTitleZh: '我的少女時代', workType: 'movie' },
  { titleMatch: '刻在我心底的名字', workTitleZh: '刻在你心底的名字', workType: 'movie' },
  { titleMatch: '如果可以', workTitleZh: '月老', workType: 'movie' },
  { titleMatch: '我還是愛著你', workTitleZh: '愛情合約 / 經典偶像劇', workType: 'drama' },
  { titleMatch: '孤單北半球', workTitleZh: '愛情合約', workType: 'drama' },
  { titleMatch: '我難過', workTitleZh: 'MVP 情人', workType: 'drama' },
  { titleMatch: '曖昧', workTitleZh: '惡魔在身邊', workType: 'drama' },
  { titleMatch: '惡作劇', workTitleZh: '惡作劇之吻', workType: 'drama' },
  { titleMatch: '遇到', workTitleZh: '惡作劇之吻', workType: 'drama' },
  { titleMatch: '我不會喜歡你', workTitleZh: '我可能不會愛你', workType: 'drama' },
  { titleMatch: '還是會', workTitleZh: '我可能不會愛你', workType: 'drama' },
  { titleMatch: '翅膀', workTitleZh: '我可能不會愛你', workType: 'drama' },
  { titleMatch: '手掌心', workTitleZh: '蘭陵王', workType: 'drama' },
  { titleMatch: '我愛他', workTitleZh: '下一站，幸福', workType: 'drama' },
  { titleMatch: '猜不透', workTitleZh: '敗犬女王', workType: 'drama' },
  { titleMatch: '沒有如果', workTitleZh: '敗犬女王', workType: 'drama' },
  { titleMatch: '心牆', workTitleZh: '花樣男子 / 偶像劇', workType: 'drama' },
  { titleMatch: '不能說的秘密', workTitleZh: '不能說的秘密', workType: 'movie' },
  { titleMatch: '菊花台', workTitleZh: '滿城盡帶黃金甲', workType: 'movie' },
  { titleMatch: '霍元甲', workTitleZh: '霍元甲', workType: 'movie' },
  { titleMatch: '愛情你比我想的閣較偉大', workTitleZh: '當男人戀愛時', workType: 'movie' },
  { titleMatch: '好不容易', workTitleZh: '華燈初上', workType: 'drama' },
  { titleMatch: '月亮代表我的心', workTitleZh: '華燈初上 / 經典名曲', workType: 'drama' },
  { titleMatch: '以後別做朋友', workTitleZh: '16 個夏天', workType: 'drama' },
  { titleMatch: '你，好不好', workTitleZh: '遺憾拼圖', workType: 'drama' },
  { titleMatch: '光年之外', workTitleZh: '星際過客', workType: 'movie' },
  { titleMatch: '大魚', workTitleZh: '大魚海棠', workType: 'movie' },
  { titleMatch: '涼涼', workTitleZh: '三生三世十里桃花', workType: 'drama' },
  { titleMatch: '年輪', workTitleZh: '花千骨', workType: 'drama' },
  { titleMatch: '不染', workTitleZh: '香蜜沉沉燼如霜', workType: 'drama' },
  { titleMatch: '訣愛', workTitleZh: '蒼蘭訣', workType: 'drama' },
  { titleMatch: '雪落下的聲音', workTitleZh: '延禧攻略', workType: 'drama' },
  { titleMatch: '當', workTitleZh: '還珠格格', workType: 'drama' },
  { titleMatch: '雨蝶', workTitleZh: '還珠格格', workType: 'drama' },
  { titleMatch: '一直很安靜', workTitleZh: '仙劍奇俠傳', workType: 'drama' },
  { titleMatch: '殺破狼', workTitleZh: '仙劍奇俠傳', workType: 'drama' },
  { titleMatch: '偏愛', workTitleZh: '仙劍奇俠傳三', workType: 'drama' },
  { titleMatch: '忘記時間', workTitleZh: '仙劍奇俠傳三', workType: 'drama' },
  { titleMatch: 'Lydia', workTitleZh: '鬥魚', workType: 'drama' },
  { titleMatch: '我們的愛', workTitleZh: '鬥魚', workType: 'drama' },
  { titleMatch: '遺失的美好', workTitleZh: '海豚灣戀人', workType: 'drama' },
  { titleMatch: '專屬天使', workTitleZh: '花樣少年少女', workType: 'drama' },
  { titleMatch: '怎麼辦', workTitleZh: '花樣少年少女', workType: 'drama' },
  { titleMatch: '花香', workTitleZh: '薰衣草', workType: 'drama' },
  { titleMatch: '幸福的瞬間', workTitleZh: '薰衣草', workType: 'drama' },
  { titleMatch: '有一種悲傷', workTitleZh: '比悲傷更悲傷的故事', workType: 'movie' },
  { titleMatch: '摯友', workTitleZh: '比悲傷更悲傷的故事', workType: 'movie' },
  { titleMatch: '魚仔', workTitleZh: '花甲男孩轉大人', workType: 'drama' },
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
    console.log(`Loaded ${Object.keys(cache).length} cached TW iTunes queries.`);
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

export function isMandarinTrack(item: ITunesTrackItem, seed: MandopopArtistSeed): boolean {
  const title = item.trackName ?? '';
  const album = item.collectionName ?? '';
  const genre = (item.primaryGenreName ?? '').toLowerCase();

  // Reject explicit Cantonese / Hokkien or Cantonese-exclusive chars
  if (
    EXPLICIT_CANTO_OR_HOKKIEN_RE.test(title) ||
    EXPLICIT_CANTO_OR_HOKKIEN_RE.test(album) ||
    CANTO_CHAR_RE.test(title)
  ) {
    return false;
  }

  if (EXPLICIT_MANDARIN_RE.test(title)) {
    return true;
  }

  if (genre.includes('cantopop') || genre.includes('廣東歌') || genre.includes('香港流行')) {
    return false;
  }
  if (genre.includes('mandopop') || genre.includes('國語流行') || genre.includes('華語流行')) {
    return true;
  }

  // For HK bilingual stars, require explicit Mandopop genre so Cantonese songs never leak
  if (seed.bilingual) {
    return false;
  }

  return true;
}

function classifyMandoCategories(year: number, seed: MandopopArtistSeed, hasOst: boolean): SongCategory[] {
  const cats: SongCategory[] = [];
  if (year <= 1999) {
    cats.push('mando_classic');
  } else if (year <= 2019) {
    cats.push('mando_ktv');
  } else {
    cats.push('mando_new');
  }
  if (seed.isBand) cats.push('mando_band');
  if (hasOst) cats.push('mando_ost');
  return cats;
}

async function main() {
  await loadCache();
  const songsByKey = new Map<string, Song>();
  let nextSeq = 1;

  console.log(`Fetching ${MANDOPOP_ARTISTS.length} Mandarin artists (1980–2026) from iTunes TW...`);

  let idx = 0;
  for (const seed of MANDOPOP_ARTISTS) {
    idx += 1;
    let artistId: number | null = null;

    for (const term of seed.searchTerms) {
      const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&country=tw&media=music&entity=musicArtist&limit=5`;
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
      console.log(`  [skip] No TW artistId found for ${seed.artistJa}`);
      continue;
    }

    const limit = Math.min(85, (seed.maxTracks ?? 35) + 30);
    const lookupUrl = `https://itunes.apple.com/lookup?id=${artistId}&entity=song&limit=${limit}&country=tw`;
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
      if (!isMandarinTrack(item, seed)) continue;

      const year = parseReleaseYear(item.releaseDate);
      if (!year || year < 1980) continue;

      const cleanTitle = cleanTrackTitle(item.trackName);
      const key = normalizeTrackKey(cleanTitle, seed.artistJa);
      if (songsByKey.has(key)) continue;

      const ost = MANDO_OST_RULES.find((r) => cleanTitle.includes(r.titleMatch));
      const categories = classifyMandoCategories(year, seed, Boolean(ost));

      const song: Song = {
        id: `zh-${String(nextSeq++).padStart(4, '0')}`,
        itunesTrackId: item.trackId,
        language: 'zh',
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
        appleMusicUrl: item.trackViewUrl ?? `https://music.apple.com/tw/song/${item.trackId}`,
        difficulty: added < 8 ? 1 : 2,
      };

      songsByKey.set(key, song);
      added += 1;
    }

    if (idx % 10 === 0 || idx === MANDOPOP_ARTISTS.length) {
      console.log(`  Progress: ${idx}/${MANDOPOP_ARTISTS.length} artists (Mandarin catalog: ${songsByKey.size} songs)`);
    }
  }

  await flushCache(true);

  const songs = Array.from(songsByKey.values()).sort(
    (a, b) => a.difficulty - b.difficulty || b.year - a.year || a.id.localeCompare(b.id)
  );
  songs.forEach((s, i) => {
    s.id = `zh-${String(i + 1).padStart(4, '0')}`;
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

  console.log('--- Mandarin Catalog Summary ---');
  console.log(`Total Mandarin songs: ${songs.length}`);
  console.log('Category counts:', catCounts);
  console.log(`Unique artists: ${artistCounts.size}, artist packs (>=15): ${packs15}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
