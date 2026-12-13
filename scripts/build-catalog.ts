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
}

const CACHE_DIR = path.resolve(process.cwd(), 'scripts', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'itunes-search-cache.json');
const SONGS_FILE = path.resolve(process.cwd(), 'public', 'data', 'songs.json');
const META_FILE = path.resolve(process.cwd(), 'public', 'data', 'catalog-meta.json');

const POLITE_DELAY_MS = 2300; // ~26 req/min to stay safely under iTunes rate limit
const BACKOFF_MS = [6000, 15000, 30000];

const EXTRA_WORK_RULES: Array<{
  titleMatch: string;
  workTitleZh: string;
  workTitleJa: string;
  workType: 'anime' | 'drama' | 'movie';
  titleZh?: string;
  romaji?: string;
}> = [
  { titleMatch: '花の塔', workTitleZh: '莉可麗絲 Lycoris Recoil', workTitleJa: 'リコリス・リコイル', workType: 'anime', titleZh: '花之塔', romaji: 'hana no tou' },
  { titleMatch: 'カワキヲアメク', workTitleZh: '家有女友', workTitleJa: 'ドメスティックな彼女', workType: 'anime', titleZh: '聲嘶力竭', romaji: 'kawaki wo ameku' },
  { titleMatch: 'ANIMA', workTitleZh: '刀劍神域 Alicization', workTitleJa: 'ソードアート・オンライン アリシゼーション', workType: 'anime', romaji: 'anima' },
  { titleMatch: '雑踏、僕らの街', workTitleZh: 'GIRLS BAND CRY 少女樂團吶喊吧', workTitleJa: 'ガールズバンドクライ', workType: 'anime', titleZh: '熙攘、我們的街道', romaji: 'zattou bokura no machi' },
  { titleMatch: '空の箱', workTitleZh: 'GIRLS BAND CRY 少女樂團吶喊吧', workTitleJa: 'ガールズバンドクライ', workType: 'anime', titleZh: '空之箱', romaji: 'sora no hako' },
  { titleMatch: '迷星叫', workTitleZh: "BanG Dream! It's MyGO!!!!!", workTitleJa: "BanG Dream! It's MyGO!!!!!", workType: 'anime', romaji: 'mayoiuta' },
  { titleMatch: '壱雫空', workTitleZh: "BanG Dream! It's MyGO!!!!!", workTitleJa: "BanG Dream! It's MyGO!!!!!", workType: 'anime', romaji: 'hitoshizuku' },
  { titleMatch: '春日影', workTitleZh: "BanG Dream! It's MyGO!!!!!", workTitleJa: "BanG Dream! It's MyGO!!!!!", workType: 'anime', romaji: 'haruhikage' },
  { titleMatch: '境界線', workTitleZh: '86―不存在的戰區―', workTitleJa: '86-エイティシックス-', workType: 'anime', romaji: 'kyoukaisen' },
  { titleMatch: 'Avid', workTitleZh: '86―不存在的戰區―', workTitleJa: '86-エイティシックス-', workType: 'anime', romaji: 'avid' },
  { titleMatch: 'aLIEz', workTitleZh: 'ALDNOAH.ZERO', workTitleJa: 'アルドノア・ゼロ', workType: 'anime', romaji: 'aliez' },
  { titleMatch: 'Brave Shine', workTitleZh: 'Fate/stay night [UBW]', workTitleJa: 'Fate/stay night [Unlimited Blade Works]', workType: 'anime', romaji: 'brave shine' },
  { titleMatch: 'My Dearest', workTitleZh: '罪惡王冠', workTitleJa: 'ギルティクラウン', workType: 'anime', romaji: 'my dearest' },
  { titleMatch: 'Departures', workTitleZh: '罪惡王冠', workTitleJa: 'ギルティクラウン', workType: 'anime', romaji: 'departures' },
  { titleMatch: 'ちゅ、多様性', workTitleZh: '鏈鋸人', workTitleJa: 'チェンソーマン', workType: 'anime', titleZh: 'Chu, 多樣性。', romaji: 'chu tayousei' },
  { titleMatch: '残機', workTitleZh: '鏈鋸人', workTitleJa: 'チェンソーマン', workType: 'anime', romaji: 'zanki' },
  { titleMatch: 'TAIDADA', workTitleZh: '膽大黨', workTitleJa: 'ダンダダン', workType: 'anime', romaji: 'taidada' },
  { titleMatch: '絆ノ奇跡', workTitleZh: '鬼滅之刃 刀匠村篇', workTitleJa: '鬼滅の刃 刀鍛冶の里編', workType: 'anime', titleZh: '羈絆的奇蹟', romaji: 'kizuna no kiseki' },
  { titleMatch: '夢幻', workTitleZh: '鬼滅之刃 柱訓練篇', workTitleJa: '鬼滅の刃 柱稽古編', workType: 'anime', romaji: 'mugen' },
  { titleMatch: '裸の勇者', workTitleZh: '國王排名', workTitleJa: '王様ランキング', workType: 'anime', titleZh: '赤裸的勇者', romaji: 'hadaka no yuusha' },
  { titleMatch: '色彩', workTitleZh: '間諜家家酒', workTitleJa: 'SPY×FAMILY', workType: 'anime', romaji: 'shikisai' },
  { titleMatch: 'SOUVENIR', workTitleZh: '間諜家家酒', workTitleJa: 'SPY×FAMILY', workType: 'anime', romaji: 'souvenir' },
  { titleMatch: 'more than words', workTitleZh: '咒術迴戰 澀谷事變', workTitleJa: '呪術廻戦 渋谷事変', workType: 'anime', romaji: 'more than words' },
  { titleMatch: '火炎', workTitleZh: '多羅羅', workTitleJa: 'どろろ', workType: 'anime', romaji: 'kaen' },
  { titleMatch: 'Paradisus-Paradoxum', workTitleZh: 'Re:從零開始的異世界生活', workTitleJa: 'Re:ゼロから始める異世界生活', workType: 'anime', romaji: 'paradisus paradoxum' },
  { titleMatch: 'VORACITY', workTitleZh: 'OVERLORD 不死者之王', workTitleJa: 'オーバーロード', workType: 'anime', romaji: 'voracity' },
  { titleMatch: '青い栞', workTitleZh: '我們仍未知道那天所看見的花名。', workTitleJa: 'あの日見た花の名前を僕達はまだ知らない。', workType: 'anime', titleZh: '藍色書籤', romaji: 'aoi shiori' },
  { titleMatch: 'チューリングラブ', workTitleZh: '理科生墜入情網，故嘗試證明。', workTitleJa: '理系が恋に落ちたので証明してみた。', workType: 'anime', titleZh: '圖靈之愛', romaji: 'turing love' },
  { titleMatch: '悪魔の子', workTitleZh: '進擊的巨人', workTitleJa: '進撃の巨人', workType: 'anime', titleZh: '惡魔之子', romaji: 'akuma no ko' },
  { titleMatch: 'ひまわりの約束', workTitleZh: 'STAND BY ME 哆啦A夢', workTitleJa: 'STAND BY ME ドラえもん', workType: 'movie', titleZh: '向日葵的約定', romaji: 'himawari no yakusoku' },
  { titleMatch: '負けないで', workTitleZh: '白鳥麗子', workTitleJa: '白鳥麗子でございます!', workType: 'drama', titleZh: '不要認輸', romaji: 'makenaide' },
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let cache: Record<string, ITunesResult[]> = {};
let dirtyWrites = 0;

async function loadCache() {
  try {
    const raw = await fs.readFile(CACHE_FILE, 'utf-8');
    cache = JSON.parse(raw) as Record<string, ITunesResult[]>;
    console.log(`Loaded ${Object.keys(cache).length} cached iTunes queries.`);
  } catch {
    cache = {};
  }
}

async function flushCache(force = false) {
  if (!force && dirtyWrites < 3) return;
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(CACHE_FILE, JSON.stringify(cache), 'utf-8');
  dirtyWrites = 0;
}

async function searchITunesCached(
  term: string,
  limit: number,
  country: 'jp' | 'tw' = 'jp'
): Promise<ITunesResult[]> {
  const key = `${country}:${limit}:${term}`;
  if (key in cache) {
    return cache[key];
  }

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&country=${country}&media=music&entity=song&limit=${limit}`;

  for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 429 || res.status === 403) {
        if (attempt < BACKOFF_MS.length) {
          console.log(`  [429 backoff ${BACKOFF_MS[attempt]}ms] ${term}`);
          await sleep(BACKOFF_MS[attempt]);
          continue;
        }
        return [];
      }
      if (!res.ok) return [];
      const data = (await res.json()) as { results?: ITunesResult[] };
      const results = data.results ?? [];
      cache[key] = results;
      dirtyWrites += 1;
      await flushCache(false);
      await sleep(POLITE_DELAY_MS);
      return results;
    } catch {
      if (attempt < BACKOFF_MS.length) {
        await sleep(BACKOFF_MS[attempt]);
      }
    }
  }
  return [];
}

function upgradeArtwork(url?: string): string {
  if (!url) return '';
  return url.replace(/100x100bb\.jpg$/i, '300x300bb.jpg');
}

async function main() {
  await loadCache();

  const songsByKey = new Map<string, Song>();
  const existingArtistCounts = new Map<string, number>();

  // 1. Seed from existing verified songs.json (excluding REMOVED_ARTISTS like 宝鐘マリン)
  try {
    const existingRaw = await fs.readFile(SONGS_FILE, 'utf-8');
    const existingSongs = JSON.parse(existingRaw) as Song[];
    for (const s of existingSongs) {
      if (REMOVED_ARTISTS.has(s.artistJa)) continue;
      if (s.year < 1990 || !s.previewUrl) continue;
      const key = normalizeTrackKey(s.titleJa, s.artistJa);
      songsByKey.set(key, s);
      existingArtistCounts.set(s.artistJa, (existingArtistCounts.get(s.artistJa) ?? 0) + 1);
    }
    console.log(`Seeded ${songsByKey.size} existing verified songs (removed excluded artists).`);
  } catch {
    console.log('No existing songs.json found, starting fresh.');
  }

  let nextSeq = songsByKey.size + 1;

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
    if (REMOVED_ARTISTS.has(artistJa)) return;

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

  // 2. Fetch curated Anime/Drama theme songs not yet present
  console.log(`Checking ${WORK_SONG_SEEDS.length} curated anime/drama theme songs...`);
  for (const seed of WORK_SONG_SEEDS) {
    const existingMatch = Array.from(songsByKey.values()).find(
      (s) => normalizeQuery(s.titleJa) === normalizeQuery(seed.titleJa)
    );
    if (existingMatch) {
      if (!existingMatch.workTitleZh) {
        existingMatch.workTitleZh = seed.workTitleZh;
        existingMatch.workTitleJa = seed.workTitleJa;
        existingMatch.workType = seed.workType;
      }
      continue;
    }
    let results = await searchITunesCached(seed.searchTerm, 5, 'jp');
    if (results.length === 0) results = await searchITunesCached(seed.searchTerm, 5, 'tw');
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
  }

  // 3. Fetch curated special tracks not yet present
  console.log(`Checking ${SPECIAL_TRACK_SEEDS.length} curated Vocaloid/VTuber/CityPop tracks...`);
  for (const seed of SPECIAL_TRACK_SEEDS) {
    const alreadyHas = Array.from(songsByKey.values()).some(
      (s) => normalizeQuery(s.titleJa) === normalizeQuery(seed.titleJa)
    );
    if (alreadyHas) continue;
    let results = await searchITunesCached(seed.searchTerm, 5, 'jp');
    if (results.length === 0) results = await searchITunesCached(seed.searchTerm, 5, 'tw');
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
  }

  // 4. Fetch artist discographies (skipping artists that already have >= 22 verified songs!)
  const artistsToFetch = ARTIST_SEEDS.filter(
    (a) => (existingArtistCounts.get(a.artistJa) ?? 0) < 22
  );
  console.log(
    `Fetching ${artistsToFetch.length} artists needing expansion (skipping ${
      ARTIST_SEEDS.length - artistsToFetch.length
    } already populated artists)...`
  );

  let idx = 0;
  for (const artist of artistsToFetch) {
    idx += 1;
    const results = await searchITunesCached(artist.searchTerm, artist.limit ?? 45, 'jp');
    const matchTerms = [
      artist.artistJa,
      artist.artistRomaji,
      ...(artist.matchAliases ?? []),
    ]
      .map(normalizeQuery)
      .filter((t) => t.length >= 2);

    const maxTracks = artist.maxTracks ?? 28;
    let addedForArtist = existingArtistCounts.get(artist.artistJa) ?? 0;

    for (const item of results) {
      if (!item.artistName) continue;
      const normItemArtist = normalizeQuery(item.artistName);
      const matchesArtist = matchTerms.some(
        (t) => normItemArtist.includes(t) || t.includes(normItemArtist)
      );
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
      if (addedForArtist >= maxTracks) break;
    }
    if (idx % 10 === 0 || idx === artistsToFetch.length) {
      console.log(`  Progress: ${idx}/${artistsToFetch.length} artists (catalog size: ${songsByKey.size})`);
    }
  }

  await flushCache(true);

  // 5. Enrich extra Anime/Drama work metadata on matched tracks
  for (const song of songsByKey.values()) {
    for (const rule of EXTRA_WORK_RULES) {
      if (song.titleJa.includes(rule.titleMatch)) {
        if (!song.workTitleZh) {
          song.workTitleZh = rule.workTitleZh;
          song.workTitleJa = rule.workTitleJa;
          song.workType = rule.workType;
        }
        const cat: SongCategory = rule.workType === 'anime' ? 'anime' : 'drama';
        if (!song.categories.includes(cat)) song.categories.push(cat);
        if (rule.titleZh && !song.titleZh) song.titleZh = rule.titleZh;
        if (rule.romaji && !song.titleRomaji.toLowerCase().includes(rule.romaji.split(' ')[0])) {
          song.titleRomaji = `${rule.romaji} ${song.titleRomaji}`.trim();
        }
      }
    }
  }

  const songs = Array.from(songsByKey.values()).sort(
    (a, b) => a.difficulty - b.difficulty || b.year - a.year || a.id.localeCompare(b.id)
  );

  songs.forEach((s, i) => {
    s.id = `jp-${String(i + 1).padStart(4, '0')}`;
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

  const outDir = path.dirname(SONGS_FILE);
  await fs.mkdir(outDir, { recursive: true });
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

  console.log('--- Expanded Catalog Summary ---');
  console.log(`Total songs: ${songs.length}`);
  console.log('Category counts:', validation.categoryCounts);
  console.log(`Artist packs (>=15 songs): ${artistPacks.length}`);
  if (!validation.ok) {
    console.error('Validation errors:', validation.errors.slice(0, 20));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
