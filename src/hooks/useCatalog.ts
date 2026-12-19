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

export function useCatalog(selectedLanguages: SongLanguage[]): CatalogState {
  const [index, setIndex] = useState<CatalogIndex | null>(null);
  const [loadedShards, setLoadedShards] = useState<Partial<Record<SongLanguage, Song[]>>>({});
  const [loading, setLoading] = useState(true);
  const [loadingShard, setLoadingShard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inflightRef = useRef<Set<SongLanguage>>(new Set());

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
        // Fallback for legacy single-file songs.json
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
    const langsToFetch = selectedLanguages.filter((lang) => {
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
  }, [index, selectedLanguages, loadedShards]);

  const availableLanguages = useMemo(
    () => (index ? index.languages.map((l) => l.language) : (['ja'] as SongLanguage[])),
    [index]
  );

  const songs = useMemo(() => {
    const out: Song[] = [];
    for (const lang of selectedLanguages) {
      const shard = loadedShards[lang];
      if (shard) out.push(...shard);
    }
    return out;
  }, [selectedLanguages, loadedShards]);

  const searchIndex = useMemo(
    () => buildSearchIndex(songs.filter((s) => !s.workOnly)),
    [songs]
  );

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<SongCategory, number>;
    for (const c of ALL_CATEGORIES) counts[c] = 0;
    for (const s of songs) {
      if (s.workOnly) continue;
      for (const c of s.categories) {
        if (c in counts) counts[c] += 1;
      }
    }
    return counts;
  }, [songs]);

  const allArtists = useMemo(() => {
    const map = new Map<string, ArtistPack>();
    for (const s of songs) {
      const cur = map.get(s.artistJa) ?? {
        artistJa: s.artistJa,
        artistZh: s.artistZh,
        count: 0,
      };
      cur.count += 1;
      map.set(s.artistJa, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [songs]);

  const artistPacks = useMemo(() => allArtists.filter((a) => a.count >= 3), [allArtists]);

  return {
    index,
    availableLanguages,
    songs,
    searchIndex,
    categoryCounts,
    artistPacks,
    allArtists,
    loading,
    loadingShard,
    error,
  };
}
