import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_CATEGORIES,
  type CatalogIndex,
  type Song,
  type SongCategory,
  type SongLanguage,
} from '../../shared/types';
import { buildSearchIndex, type SearchIndexEntry } from '../../shared/search';

export interface ArtistPack {
  artistJa: string;
  artistZh: string | null;
  count: number;
}

export interface CatalogState {
  index: CatalogIndex | null;
  availableLanguages: SongLanguage[];
  songs: Song[];
  searchIndex: SearchIndexEntry[];
  categoryCounts: Record<SongCategory, number>;
  artistPacks: ArtistPack[];
  allArtists: ArtistPack[];
  loading: boolean;
  loadingShard: boolean;
  error: string | null;
}

const EMPTY_CATEGORY_COUNTS = ALL_CATEGORIES.reduce(
  (acc, c) => {
    acc[c] = 0;
    return acc;
  },
  {} as Record<SongCategory, number>
);

export function useCatalog(
  selectedLanguages: SongLanguage[],
  needSearchIndex = false
): CatalogState {
  const [index, setIndex] = useState<CatalogIndex | null>(null);
  const [loadedShards, setLoadedShards] = useState<Partial<Record<SongLanguage, Song[]>>>({});
  const [loading, setLoading] = useState(true);
  const [loadingShard, setLoadingShard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inflightRef = useRef<Set<SongLanguage>>(new Set());
  // Cache pre-built SearchIndexEntry[] per shard so language switches never rebuild from scratch
  const searchShardCacheRef = useRef<Partial<Record<SongLanguage, SearchIndexEntry[]>>>({});

  // Stable string key so new array references with identical languages don't trigger recomputes
  const langsKey = selectedLanguages.join(',');
  const stableLanguages = useMemo<SongLanguage[]>(
    () => (langsKey ? (langsKey.split(',') as SongLanguage[]) : ['ja']),
    [langsKey]
  );

  // 1. Load tiny catalog-index.json on startup
  useEffect(() => {
    let active = true;
    fetch('/data/catalog-index.json')
      .then(async (res) => {
        if (!res.ok) throw new Error('曲庫索引載入失敗');
        return (await res.json()) as CatalogIndex;
      })
      .then((data) => {
        if (!active) return;
        setIndex(data);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setIndex({
          generatedAt: new Date().toISOString(),
          totalSongs: 0,
          languages: [
            {
              language: 'ja',
              file: '/data/songs.json',
              totalSongs: 0,
              artistCount: 0,
              yearMin: 1990,
              yearMax: 2026,
              categoryCounts: {},
            },
          ],
        });
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. Lazy-load only the selected language shards and cache in memory
  useEffect(() => {
    if (!index) return;
    const langsToFetch = stableLanguages.filter((lang) => {
      const existsInIndex = index.languages.some((l) => l.language === lang);
      return existsInIndex && !loadedShards[lang] && !inflightRef.current.has(lang);
    });
    if (langsToFetch.length === 0) return;

    let active = true;
    setLoadingShard(true);

    Promise.all(
      langsToFetch.map(async (lang) => {
        inflightRef.current.add(lang);
        const meta = index.languages.find((l) => l.language === lang);
        const url = meta?.file ?? `/data/songs-${lang}.json`;
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`無法載入 ${lang} 曲庫`);
          const data = ((await res.json()) as Song[]).map((s) => ({
            ...s,
            language: s.language ?? lang,
          }));
          return [lang, data] as const;
        } finally {
          inflightRef.current.delete(lang);
        }
      })
    )
      .then((entries) => {
        if (!active) return;
        setLoadedShards((prev) => {
          const next = { ...prev };
          for (const [lang, data] of entries) {
            next[lang] = data;
          }
          return next;
        });
        setLoadingShard(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '曲庫載入失敗');
        setLoadingShard(false);
      });

    return () => {
      active = false;
    };
  }, [index, stableLanguages, loadedShards]);

  const availableLanguages = useMemo(
    () => (index ? index.languages.map((l) => l.language) : (['ja'] as SongLanguage[])),
    [index]
  );

  const songs = useMemo(() => {
    const out: Song[] = [];
    for (const lang of stableLanguages) {
      const shard = loadedShards[lang];
      if (shard) out.push(...shard);
    }
    return out;
  }, [stableLanguages, loadedShards]);

  // Only build searchIndex when actually in an active game (typing mode), cached per shard!
  const searchIndex = useMemo(() => {
    if (!needSearchIndex) return [];
    const out: SearchIndexEntry[] = [];
    for (const lang of stableLanguages) {
      const shard = loadedShards[lang];
      if (!shard) continue;
      let cached = searchShardCacheRef.current[lang];
      if (!cached) {
        cached = buildSearchIndex(shard.filter((s) => !s.workOnly));
        searchShardCacheRef.current[lang] = cached;
      }
      out.push(...cached);
    }
    return out;
  }, [needSearchIndex, stableLanguages, loadedShards]);

  return {
    index,
    availableLanguages,
    songs,
    searchIndex,
    categoryCounts: EMPTY_CATEGORY_COUNTS,
    artistPacks: [],
    allArtists: [],
    loading,
    loadingShard,
    error,
  };
}
