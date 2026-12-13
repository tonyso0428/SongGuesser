import { useEffect, useMemo, useState } from 'react';
import { ALL_CATEGORIES, type Song, type SongCategory } from '../../shared/types';
import { buildSearchIndex, type SearchIndexEntry } from '../../shared/search';

export interface ArtistPack {
  artistJa: string;
  artistZh: string | null;
  count: number;
}

export interface CatalogState {
  songs: Song[];
  searchIndex: SearchIndexEntry[];
  categoryCounts: Record<SongCategory, number>;
  artistPacks: ArtistPack[];
  allArtists: ArtistPack[];
  loading: boolean;
  error: string | null;
}

export function useCatalog(): CatalogState {
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/data/songs.json')
      .then(async (res) => {
        if (!res.ok) throw new Error('曲庫檔案載入失敗');
        return (await res.json()) as Song[];
      })
      .then((data) => {
        if (!active) return;
        setSongs(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '曲庫載入失敗');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const searchIndex = useMemo(() => buildSearchIndex(songs), [songs]);

  const categoryCounts = useMemo(() => {
    const counts: Record<SongCategory, number> = {
      jpop: 0,
      anime: 0,
      drama: 0,
      band: 0,
      vocaloid: 0,
      vtuber_utaite: 0,
      citypop: 0,
    };
    for (const s of songs) {
      for (const c of s.categories) {
        if (ALL_CATEGORIES.includes(c)) counts[c] += 1;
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

  const artistPacks = useMemo(
    () => allArtists.filter((a) => a.count >= 3),
    [allArtists]
  );

  return { songs, searchIndex, categoryCounts, artistPacks, allArtists, loading, error };
}
