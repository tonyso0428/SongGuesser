import fs from 'node:fs/promises';
import path from 'node:path';
import {
  LANGUAGE_YEAR_FLOOR,
  type Song,
  type SongCategory,
  type SongLanguage,
  type VocalType,
} from '../shared/types';
import { cleanTrackTitle, isExcludedVersion, normalizeTrackKey, parseReleaseYear } from './catalog-utils';
import { ENGLISH_ARTISTS } from './seeds/english-artists';
import { ENGLISH_ANTHEMS } from './seeds/english-anthems';
import { MANDOPOP_ARTISTS } from './seeds/mandopop-artists';
import { CANTOPOP_ARTISTS } from './seeds/cantopop-artists';
import { MEGAHITS_EN, type MegaHitSeed } from './seeds/megahits-en';
import { MEGAHITS_ZH } from './seeds/megahits-zh';
import { MEGAHITS_YUE } from './seeds/megahits-yue';
import { MEGAHITS_JA } from './seeds/megahits-ja';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');
const CACHE_DIR = path.resolve(process.cwd(), 'scripts', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'popularity-harvest-cache.json');

const POLITE_DELAY_MS = 1150;
const BACKOFF_MS = [4500, 11000, 22000];

const STOREFRONT: Record<SongLanguage, string> = {
  en: 'us',
  zh: 'tw',
  yue: 'hk',
  ja: 'jp',
};

const NON_LATIN_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/;
const KANA_RE = /[\u3040-\u30ff]/;
const CANTO_CHAR_RE = /[佢嘅咁冇喺唔畀係嚟咗啲諗唞靚睇搵嘢]/;
const EXPLICIT_MANDARIN_RE = /(\(國\)|\(國語\)|\[國\]|國語版|国语|mandarin|普通話)/i;
const EXPLICIT_CANTO_RE = /(\(粵\)|\(粵語\)|\[粵\]|粵語版|廣東話|cantonese)/i;
const EXPLICIT_HOKKIEN_RE = /(\(台\)|\(台語\)|台語版|閩南語)/i;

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

interface AppleRssFeed {
  feed?: {
    results?: Array<{
      id?: string;
      name?: string;
      artistName?: string;
    }>;
  };
}

let cache: Record<string, unknown> = {};
let dirty = 0;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function loadCache() {
  try {
    cache = JSON.parse(await fs.readFile(CACHE_FILE, 'utf-8')) as Record<string, unknown>;
    console.log(`Loaded ${Object.keys(cache).length} cached popularity harvest queries.`);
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

function normLoose(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]/g, '');
}

function matchesExpectedArtist(itunesArtist: string | undefined, patterns: string[]): boolean {
  if (patterns.length === 0 || (patterns.length === 1 && patterns[0] === '')) return true;
  if (!itunesArtist) return false;
  const hay = normLoose(itunesArtist);
  return patterns.some((p) => {
    const needle = normLoose(p);
    return needle.length > 0 && hay.includes(needle);
  });
}

function passesLanguagePurity(
  lang: SongLanguage,
  item: ITunesTrackItem,
  bilingual = false,
  allowRemix = false
): boolean {
  const title = item.trackName ?? '';
  const album = item.collectionName ?? '';
  const genre = (item.primaryGenreName ?? '').toLowerCase();

  if (!title || !item.previewUrl || !item.trackId) return false;
  if (isExcludedVersion(title, { allowRemix })) return false;
  if (/\b(?:interlude|skit|interview|podcast|medley|megamix)\b/i.test(title)) return false;

  if (lang === 'en') {
    if (NON_LATIN_RE.test(title)) return false;
    if (/\b(?:versi[oó]n\s*en\s*espa[nñ]ol|en\s*espa[nñ]ol|spanish\s*version)\b/i.test(title)) {
      return false;
    }
    return true;
  }

  if (lang === 'yue') {
    if (KANA_RE.test(title)) return false;
    if (EXPLICIT_MANDARIN_RE.test(title) || EXPLICIT_MANDARIN_RE.test(album)) return false;
    if (EXPLICIT_CANTO_RE.test(title) || CANTO_CHAR_RE.test(title)) return true;
    if (genre.includes('cantopop') || genre.includes('廣東歌') || genre.includes('香港流行')) {
      return true;
    }
    if (genre.includes('mandopop') || genre.includes('國語流行') || genre.includes('華語流行')) {
      return false;
    }
    return !bilingual;
  }

  if (lang === 'zh') {
    if (KANA_RE.test(title)) return false;
    if (
      EXPLICIT_CANTO_RE.test(title) ||
      EXPLICIT_CANTO_RE.test(album) ||
      EXPLICIT_HOKKIEN_RE.test(title) ||
      CANTO_CHAR_RE.test(title)
    ) {
      return false;
    }
    if (EXPLICIT_MANDARIN_RE.test(title)) return true;
    if (genre.includes('cantopop') || genre.includes('廣東歌') || genre.includes('香港流行')) {
      return false;
    }
    if (genre.includes('mandopop') || genre.includes('國語流行') || genre.includes('華語流行')) {
      return true;
    }
    return !bilingual;
  }

  // ja
  return true;
}

function defaultCategoriesForLang(lang: SongLanguage, year: number, isBand = false): SongCategory[] {
  if (lang === 'en') {
    const cats: SongCategory[] = year <= 1999 ? ['en_classic'] : ['en_pop'];
    if (isBand && !cats.includes('en_rock')) cats.push('en_rock');
    return cats;
  }
  if (lang === 'yue') {
    const cats: SongCategory[] = [year <= 1999 ? 'canto_classic' : year <= 2019 ? 'canto_ktv' : 'canto_new'];
    if (isBand) cats.push('canto_band');
    return cats;
  }
  if (lang === 'zh') {
    const cats: SongCategory[] = [year <= 1999 ? 'mando_classic' : year <= 2019 ? 'mando_ktv' : 'mando_new'];
    if (isBand) cats.push('mando_band');
    return cats;
  }
  const cats: SongCategory[] = ['jpop'];
  if (isBand) cats.push('band');
  return cats;
}

interface ArtistPopTarget {
  artistJa: string;
  artistZh: string | null;
  artistRomaji: string;
  searchTerm: string;
  expectedPatterns: string[];
  vocalType: VocalType;
  categories?: SongCategory[];
  isBand?: boolean;
  bilingual?: boolean;
  tier: 'S' | 'A';
}

function getArtistPopularityTargets(lang: SongLanguage, existingSongs: Song[]): ArtistPopTarget[] {
  if (lang === 'en') {
    return ENGLISH_ARTISTS.filter((a) => a.maxTracks >= 30).map((a) => ({
      artistJa: a.artistJa,
      artistZh: a.artistZh,
      artistRomaji: a.artistRomaji,
      searchTerm: a.searchTerms[0],
      expectedPatterns: a.expectedArtistPatterns ?? [a.artistJa],
      vocalType: a.vocalType,
      categories: a.primaryCategories,
      tier: a.maxTracks >= 45 ? 'S' : 'A',
    }));
  }

  if (lang === 'zh') {
    return MANDOPOP_ARTISTS.filter((a) => a.bilingual || (a.maxTracks ?? 0) >= 35).map((a) => ({
      artistJa: a.artistJa,
      artistZh: null,
      artistRomaji: a.artistRomaji,
      searchTerm: a.searchTerms[0],
      expectedPatterns: a.searchTerms,
      vocalType: a.vocalType,
      isBand: a.isBand,
      bilingual: a.bilingual,
      tier: (a.maxTracks ?? 0) >= 45 || a.artistJa === '陳奕迅' || a.artistJa === 'G.E.M. 鄧紫棋' ? 'S' : 'A',
    }));
  }

  if (lang === 'yue') {
    return CANTOPOP_ARTISTS.filter((a) => a.bilingual || (a.maxTracks ?? 0) >= 35).map((a) => ({
      artistJa: a.artistJa,
      artistZh: null,
      artistRomaji: a.artistRomaji,
      searchTerm: a.searchTerms[0],
      expectedPatterns: a.searchTerms,
      vocalType: a.vocalType,
      isBand: a.isBand,
      bilingual: a.bilingual,
      tier: (a.maxTracks ?? 0) >= 45 || a.artistJa === 'Beyond' ? 'S' : 'A',
    }));
  }

  // ja: top 48 artists by song count in existing catalog
  const byArtist = new Map<string, { count: number; sample: Song }>();
  for (const s of existingSongs) {
    if (s.workOnly) continue;
    const cur = byArtist.get(s.artistJa);
    if (cur) cur.count += 1;
    else byArtist.set(s.artistJa, { count: 1, sample: s });
  }
  return Array.from(byArtist.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 48)
    .map(([artistJa, info], idx) => ({
      artistJa,
      artistZh: info.sample.artistZh,
      artistRomaji: info.sample.artistRomaji,
      searchTerm: artistJa,
      expectedPatterns: [artistJa],
      vocalType: info.sample.vocalType ?? 'male_solo',
      categories: info.sample.categories,
      tier: idx < 22 ? 'S' : 'A',
    }));
}

async function processLanguage(lang: SongLanguage, megahits: MegaHitSeed[]) {
  const filePath = path.join(DATA_DIR, `songs-${lang}.json`);
  const rawSongs = JSON.parse(await fs.readFile(filePath, 'utf-8')) as Song[];
  const yearFloor = LANGUAGE_YEAR_FLOOR[lang];
  const country = STOREFRONT[lang];

  const byKey = new Map<string, Song>();
  const usedTrackIds = new Set<number>();
  const tier1LockedKeys = new Set<string>();
  const tier2MinKeys = new Set<string>();
  // Map songKey -> best all-time popularity rank within artist (0 = #1 most popular)
  const popRankByKey = new Map<string, { rank: number; tier: 'S' | 'A' | 'B' }>();

  let purgedNoise = 0;
  for (const s of rawSongs) {
    if (!s.workOnly && isExcludedVersion(s.titleJa, { allowRemix: true }) && /[\(\[]\s*mixed\s*[\)\]]|[+-]\d+\s*key\b|原曲歌手[:：]/i.test(s.titleJa)) {
      purgedNoise += 1;
      continue;
    }
    const key = s.workOnly ? `workonly::${s.id}` : normalizeTrackKey(s.titleJa, s.artistJa);
    if (byKey.has(key)) continue;
    s.language = lang;
    byKey.set(key, s);
    usedTrackIds.add(s.itunesTrackId);
    if (s.workOnly || s.workTitleZh) {
      tier1LockedKeys.add(key);
    }
  }

  // Also lock existing English Layer-1 anthems if lang === 'en'
  if (lang === 'en') {
    for (const ant of ENGLISH_ANTHEMS) {
      const k = normalizeTrackKey(ant.title, ant.artistJa);
      tier1LockedKeys.add(k);
    }
  }

  console.log(`\n=== [${lang.toUpperCase()}] Loaded ${byKey.size} clean songs (purged ${purgedNoise} Mixed/Key noise tracks) ===`);

  // -------------------------------------------------------------------------
  // STAGE 1: Curated Mega-Hit Charts (0ms promote if present, targeted fetch if missing)
  // -------------------------------------------------------------------------
  let promotedExisting = 0;
  let fetchedNewMega = 0;

  for (const mh of megahits) {
    const targetKey = normalizeTrackKey(mh.title, mh.artistJa);
    const normTitle = normLoose(
      cleanTrackTitle(mh.title).replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?)[^\)\]]+[\)\]]/gi, '')
    );
    const normArtist = normLoose(mh.expectedArtist || mh.artistJa);

    // Check exact key or loose title+artist match in existing clean catalog
    let existing = byKey.get(targetKey);
    if (!existing) {
      for (const s of byKey.values()) {
        if (s.workOnly) continue;
        const st = normLoose(
          cleanTrackTitle(s.titleJa).replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?)[^\)\]]+[\)\]]/gi, '')
        );
        const sa = normLoose(s.artistJa);
        if (st === normTitle && (!normArtist || sa.includes(normArtist) || normArtist.includes(sa))) {
          existing = s;
          break;
        }
      }
    }

    if (existing) {
      const exKey = normalizeTrackKey(existing.titleJa, existing.artistJa);
      tier1LockedKeys.add(exKey);
      if (mh.workTitleZh && !existing.workTitleZh) {
        existing.workTitleZh = mh.workTitleZh;
        existing.workType = mh.workType ?? null;
      }
      if (lang === 'en' && mh.artistZh && !existing.artistZh) {
        existing.artistZh = mh.artistZh;
      }
      promotedExisting += 1;
      continue;
    }

    // Fetch missing mega-hit from iTunes storefront
    const q = mh.searchQuery ?? `${mh.title} ${mh.artistJa}`;
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      q
    )}&country=${country}&media=music&entity=song&limit=10`;
    const data = await fetchCached<{ results?: ITunesTrackItem[] }>(`mega:${lang}:${q}`, url);
    const candidates = (data?.results ?? []).filter(
      (r) =>
        r.wrapperType === 'track' &&
        r.kind === 'song' &&
        passesLanguagePurity(lang, r, false, Boolean(mh.allowRemix)) &&
        matchesExpectedArtist(r.artistName, [mh.expectedArtist ?? mh.artistJa])
    );

    const best =
      candidates.find((c) => {
        const ct = normLoose(
          cleanTrackTitle(c.trackName ?? '').replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?)[^\)\]]+[\)\]]/gi, '')
        );
        return ct === normTitle;
      }) ??
      candidates.find((c) => normLoose(c.trackName ?? '').includes(normTitle)) ??
      candidates[0];

    if (!best || !best.trackId || !best.trackName || !best.previewUrl) continue;
    const rawYear = parseReleaseYear(best.releaseDate) ?? 2010;
    const year = Math.max(yearFloor, rawYear);
    const cleanTitle = cleanTrackTitle(best.trackName);
    const key = normalizeTrackKey(cleanTitle, mh.artistJa);

    if (!byKey.has(key) && !usedTrackIds.has(best.trackId)) {
      byKey.set(key, {
        id: `${lang}-tmp-${best.trackId}`,
        itunesTrackId: best.trackId,
        language: lang,
        titleJa: cleanTitle,
        titleZh: null,
        titleRomaji: '',
        aliases: [],
        artistJa: mh.artistJa,
        artistZh: lang === 'en' ? mh.artistZh ?? null : null,
        artistRomaji: lang === 'en' ? mh.artistJa.toLowerCase() : mh.artistZh ?? '',
        year,
        categories: mh.categories,
        vocalType: mh.vocalType,
        workTitleZh: mh.workTitleZh ?? null,
        workTitleJa: null,
        workType: mh.workType ?? null,
        previewUrl: best.previewUrl,
        artworkUrl: (best.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
        appleMusicUrl: best.trackViewUrl ?? `https://music.apple.com/${country}/song/${best.trackId}`,
        difficulty: 1,
      });
      usedTrackIds.add(best.trackId);
      fetchedNewMega += 1;
    }
    tier1LockedKeys.add(key);
  }
  console.log(
    `  Stage 1 (Curated Mega-Hits): promoted ${promotedExisting} existing + fetched ${fetchedNewMega} missing mega-hits.`
  );

  // -------------------------------------------------------------------------
  // STAGE 2: Apple Music Official RSS Top 100 Most-Played Chart
  // -------------------------------------------------------------------------
  const rssUrl = `https://rss.marketingtools.apple.com/api/v2/${country}/music/most-played/100/songs.json`;
  const rss = await fetchCached<AppleRssFeed>(`rss:${country}:top100`, rssUrl);
  const rssItems = rss?.feed?.results ?? [];
  const missingRssIds: string[] = [];
  const rssRankById = new Map<number, number>();

  rssItems.forEach((item, idx) => {
    const numId = Number(item.id);
    if (!Number.isFinite(numId)) return;
    rssRankById.set(numId, idx);
    if (!usedTrackIds.has(numId)) {
      missingRssIds.push(String(numId));
    } else {
      for (const [k, s] of byKey.entries()) {
        if (s.itunesTrackId === numId) {
          if (idx < 50) tier1LockedKeys.add(k);
          else tier2MinKeys.add(k);
          break;
        }
      }
    }
  });

  let rssAdded = 0;
  for (let i = 0; i < missingRssIds.length; i += 40) {
    const batch = missingRssIds.slice(i, i + 40);
    const lookupUrl = `https://itunes.apple.com/lookup?id=${batch.join(',')}&country=${country}`;
    const looked = await fetchCached<{ results?: ITunesTrackItem[] }>(
      `rsslookup:${country}:${batch[0]}:${batch.length}`,
      lookupUrl
    );
    for (const r of looked?.results ?? []) {
      if (r.wrapperType !== 'track' || r.kind !== 'song' || !r.trackId || !r.trackName || !r.artistName) {
        continue;
      }
      if (!passesLanguagePurity(lang, r, true, false)) continue;
      const year = parseReleaseYear(r.releaseDate);
      if (!year || year < yearFloor) continue;
      const cleanTitle = cleanTrackTitle(r.trackName);
      const key = normalizeTrackKey(cleanTitle, r.artistName);
      if (byKey.has(key) || usedTrackIds.has(r.trackId)) continue;

      const chartIdx = rssRankById.get(r.trackId) ?? 99;
      byKey.set(key, {
        id: `${lang}-rss-${r.trackId}`,
        itunesTrackId: r.trackId,
        language: lang,
        titleJa: cleanTitle,
        titleZh: null,
        titleRomaji: '',
        aliases: [],
        artistJa: r.artistName,
        artistZh: null,
        artistRomaji: lang === 'en' ? r.artistName.toLowerCase() : '',
        year,
        categories: defaultCategoriesForLang(lang, year, false),
        vocalType: 'male_solo',
        workTitleZh: null,
        workTitleJa: null,
        workType: null,
        previewUrl: r.previewUrl!,
        artworkUrl: (r.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
        appleMusicUrl: r.trackViewUrl ?? `https://music.apple.com/${country}/song/${r.trackId}`,
        difficulty: chartIdx < 50 ? 1 : 2,
      });
      usedTrackIds.add(r.trackId);
      if (chartIdx < 50) tier1LockedKeys.add(key);
      else tier2MinKeys.add(key);
      rssAdded += 1;
    }
  }
  console.log(`  Stage 2 (Apple Music RSS Top 100 ${country.toUpperCase()}): added ${rssAdded} fresh chart hits.`);

  // -------------------------------------------------------------------------
  // STAGE 3: All-Time Popularity Artist Search (attribute=artistTerm)
  // -------------------------------------------------------------------------
  const targets = getArtistPopularityTargets(lang, Array.from(byKey.values()));
  let popAdded = 0;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      t.searchTerm
    )}&attribute=artistTerm&country=${country}&media=music&entity=song&limit=65`;
    const data = await fetchCached<{ results?: ITunesTrackItem[] }>(
      `artistpop:${lang}:${t.searchTerm}`,
      url
    );

    const tracks = (data?.results ?? []).filter(
      (r) =>
        r.wrapperType === 'track' &&
        r.kind === 'song' &&
        passesLanguagePurity(lang, r, Boolean(t.bilingual), false) &&
        matchesExpectedArtist(r.artistName, t.expectedPatterns)
    );

    let artistRank = 0;
    for (const item of tracks) {
      if (!item.trackId || !item.trackName || !item.previewUrl) continue;
      const year = parseReleaseYear(item.releaseDate);
      if (!year || year < yearFloor) continue;

      const cleanTitle = cleanTrackTitle(item.trackName);
      if (!cleanTitle) continue;
      const key = normalizeTrackKey(cleanTitle, t.artistJa);

      const prevRank = popRankByKey.get(key);
      if (!prevRank || artistRank < prevRank.rank) {
        popRankByKey.set(key, { rank: artistRank, tier: t.tier });
      }
      artistRank += 1;

      if (!byKey.has(key) && !usedTrackIds.has(item.trackId) && artistRank <= 35) {
        byKey.set(key, {
          id: `${lang}-pop-${item.trackId}`,
          itunesTrackId: item.trackId,
          language: lang,
          titleJa: cleanTitle,
          titleZh: null,
          titleRomaji: '',
          aliases: [],
          artistJa: t.artistJa,
          artistZh: t.artistZh,
          artistRomaji: t.artistRomaji,
          year,
          categories: t.categories ?? defaultCategoriesForLang(lang, year, Boolean(t.isBand)),
          vocalType: t.vocalType,
          workTitleZh: null,
          workTitleJa: null,
          workType: null,
          previewUrl: item.previewUrl,
          artworkUrl: (item.artworkUrl100 ?? '').replace(/100x100bb\.jpg$/i, '300x300bb.jpg'),
          appleMusicUrl: item.trackViewUrl ?? `https://music.apple.com/${country}/song/${item.trackId}`,
          difficulty: 1,
        });
        usedTrackIds.add(item.trackId);
        popAdded += 1;
      }
    }

    if ((i + 1) % 25 === 0 || i + 1 === targets.length) {
      console.log(
        `  Stage 3 (${lang} artist popularity): ${i + 1}/${targets.length} artists (+${popAdded} hits, total ${byKey.size})`
      );
    }
  }

  // -------------------------------------------------------------------------
  // STAGE 4: Calibrate 3-Tier Popularity Difficulty Across Entire Shard
  // -------------------------------------------------------------------------
  const songs = Array.from(byKey.values());
  const byArtist = new Map<string, Song[]>();
  for (const s of songs) {
    const list = byArtist.get(s.artistJa) ?? [];
    list.push(s);
    byArtist.set(s.artistJa, list);
  }

  for (const [, list] of byArtist) {
    const total = list.length;
    list.sort((a, b) => {
      const ka = a.workOnly ? `workonly::${a.id}` : normalizeTrackKey(a.titleJa, a.artistJa);
      const kb = b.workOnly ? `workonly::${b.id}` : normalizeTrackKey(b.titleJa, b.artistJa);
      const la = tier1LockedKeys.has(ka) ? 0 : 1;
      const lb = tier1LockedKeys.has(kb) ? 0 : 1;
      if (la !== lb) return la - lb;
      const pa = popRankByKey.get(ka)?.rank ?? 9999;
      const pb = popRankByKey.get(kb)?.rank ?? 9999;
      if (pa !== pb) return pa - pb;
      return a.difficulty - b.difficulty || a.id.localeCompare(b.id);
    });

    const isSuperstar = total >= 32;
    const isMajor = total >= 16;
    const tier1Cap = isSuperstar ? 11 : isMajor ? 6 : total >= 6 ? 2 : 1;
    const tier2Cap = isSuperstar ? 26 : isMajor ? 15 : total >= 6 ? 6 : 3;

    list.forEach((song, idx) => {
      if (song.workOnly) {
        song.difficulty = 1;
        return;
      }
      const key = normalizeTrackKey(song.titleJa, song.artistJa);
      const popInfo = popRankByKey.get(key);
      if (
        tier1LockedKeys.has(key) ||
        Boolean(song.workTitleZh) ||
        (popInfo && ((popInfo.tier === 'S' && popInfo.rank < 11) || (popInfo.tier === 'A' && popInfo.rank < 6))) ||
        idx < tier1Cap
      ) {
        song.difficulty = 1;
      } else if (
        tier2MinKeys.has(key) ||
        (popInfo && ((popInfo.tier === 'S' && popInfo.rank < 26) || (popInfo.tier === 'A' && popInfo.rank < 15))) ||
        idx < tier2Cap
      ) {
        song.difficulty = 2;
      } else {
        song.difficulty = 3;
      }
    });
  }

  // Stable ID assignment (keep workOnly ost-* IDs intact, renumber standard songs cleanly)
  songs.sort((a, b) => a.difficulty - b.difficulty || b.year - a.year || a.titleJa.localeCompare(b.titleJa));
  let seq = 1;
  for (const s of songs) {
    if (!s.id.startsWith('ost-')) {
      s.id = `${lang}-${String(seq++).padStart(4, '0')}`;
    }
  }

  await fs.writeFile(filePath, JSON.stringify(songs), 'utf-8');
  await flushCache(true);

  const d = { 1: 0, 2: 0, 3: 0 };
  for (const s of songs) d[s.difficulty] += 1;
  console.log(
    `  [${lang.toUpperCase()} DONE] Total=${songs.length} | Tier1(簡單)=${d[1]} (${Math.round(
      (d[1] / songs.length) * 100
    )}%) | Tier2(中等)=${d[2]} (${Math.round((d[2] / songs.length) * 100)}%) | Tier3(困難)=${d[3]} (${Math.round(
      (d[3] / songs.length) * 100
    )}%)`
  );
}

async function main() {
  await loadCache();
  await processLanguage('en', MEGAHITS_EN);
  await processLanguage('zh', MEGAHITS_ZH);
  await processLanguage('yue', MEGAHITS_YUE);
  await processLanguage('ja', MEGAHITS_JA);
  await flushCache(true);
  console.log('\nAll 4 language shards upgraded with curated mega-hits & true popularity tiers!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
