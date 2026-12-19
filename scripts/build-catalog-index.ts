import fs from 'node:fs/promises';
import path from 'node:path';
import type { CatalogIndex, CatalogLanguageSummary, Song, SongCategory, SongLanguage } from '../shared/types';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

function summarizeShard(lang: SongLanguage, file: string, songs: Song[]): CatalogLanguageSummary {
  const categoryCounts: Partial<Record<SongCategory, number>> = {};
  const artists = new Set<string>();
  let yearMin = 2026;
  let yearMax = 1970;

  for (const s of songs) {
    artists.add(s.artistJa);
    if (s.year < yearMin) yearMin = s.year;
    if (s.year > yearMax) yearMax = s.year;
    for (const c of s.categories) {
      categoryCounts[c] = (categoryCounts[c] ?? 0) + 1;
    }
  }

  return {
    language: lang,
    file,
    totalSongs: songs.length,
    artistCount: artists.size,
    yearMin: songs.length > 0 ? yearMin : 1990,
    yearMax: songs.length > 0 ? yearMax : 2026,
    categoryCounts,
  };
}

async function main() {
  // 1. Ensure songs-ja.json exists (migrated from songs.json with explicit language: 'ja')
  const jaPath = path.join(DATA_DIR, 'songs-ja.json');
  const legacyPath = path.join(DATA_DIR, 'songs.json');
  let jaSongs = await readJsonSafe<Song[]>(jaPath);
  if (!jaSongs) {
    const legacy = await readJsonSafe<Song[]>(legacyPath);
    if (legacy) {
      jaSongs = legacy.map((s) => ({ ...s, language: 'ja' as const }));
      await fs.writeFile(jaPath, JSON.stringify(jaSongs), 'utf-8');
      console.log(`Migrated ${jaSongs.length} Japanese songs to songs-ja.json`);
    }
  } else {
    // Ensure language tag is present
    let patched = false;
    for (const s of jaSongs) {
      if (!s.language) {
        s.language = 'ja';
        patched = true;
      }
    }
    if (patched) {
      await fs.writeFile(jaPath, JSON.stringify(jaSongs), 'utf-8');
    }
  }

  const yueSongs = await readJsonSafe<Song[]>(path.join(DATA_DIR, 'songs-yue.json'));
  const zhSongs = await readJsonSafe<Song[]>(path.join(DATA_DIR, 'songs-zh.json'));
  const enSongs = await readJsonSafe<Song[]>(path.join(DATA_DIR, 'songs-en.json'));

  const languages: CatalogLanguageSummary[] = [];
  if (jaSongs && jaSongs.length > 0) {
    languages.push(summarizeShard('ja', '/data/songs-ja.json', jaSongs));
  }
  if (yueSongs && yueSongs.length > 0) {
    languages.push(summarizeShard('yue', '/data/songs-yue.json', yueSongs));
  }
  if (zhSongs && zhSongs.length > 0) {
    languages.push(summarizeShard('zh', '/data/songs-zh.json', zhSongs));
  }
  if (enSongs && enSongs.length > 0) {
    languages.push(summarizeShard('en', '/data/songs-en.json', enSongs));
  }

  const index: CatalogIndex = {
    generatedAt: new Date().toISOString(),
    totalSongs: languages.reduce((sum, l) => sum + l.totalSongs, 0),
    languages,
  };

  await fs.writeFile(path.join(DATA_DIR, 'catalog-index.json'), JSON.stringify(index, null, 2), 'utf-8');
  console.log('Generated catalog-index.json:', index.totalSongs, 'total songs across', languages.map((l) => `${l.language}:${l.totalSongs}`).join(', '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
