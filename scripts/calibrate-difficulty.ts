import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, SongLanguage } from '../shared/types';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');
const CACHE_DIR = path.resolve(process.cwd(), 'scripts', '.cache');

const CACHE_FILES_BY_LANG: Record<SongLanguage, string[]> = {
  ja: ['itunes-search-cache.json'],
  yue: ['cantopop-itunes-cache.json'],
  zh: ['mandopop-itunes-cache.json'],
  en: ['english-itunes-cache.json'],
};

interface ITunesResult {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
}

async function buildTrackPopularityRankMap(files: string[]): Promise<Map<number, number>> {
  const rankMap = new Map<number, number>();
  for (const file of files) {
    try {
      const raw = await fs.readFile(path.join(CACHE_DIR, file), 'utf-8');
      const cache = JSON.parse(raw) as Record<string, { results?: ITunesResult[] } | ITunesResult[]>;
      for (const [key, val] of Object.entries(cache)) {
        const results = Array.isArray(val) ? val : val?.results;
        if (!Array.isArray(results)) continue;
        // Prefer artist lookup keys ("tracks:...") since iTunes sorts them strictly by popularity
        const isAnthem = key.startsWith('anthem:');
        let pos = 0;
        for (const r of results) {
          if (r.wrapperType === 'track' && r.kind === 'song' && r.trackId) {
            const assignedRank = isAnthem ? 0 : pos;
            const prev = rankMap.get(r.trackId);
            if (prev === undefined || assignedRank < prev) {
              rankMap.set(r.trackId, assignedRank);
            }
            pos += 1;
          }
        }
      }
    } catch {
      // Cache file optional
    }
  }
  return rankMap;
}

async function calibrateShard(lang: SongLanguage) {
  const filePath = path.join(DATA_DIR, `songs-${lang}.json`);
  const songs = JSON.parse(await fs.readFile(filePath, 'utf-8')) as Song[];
  const rankMap = await buildTrackPopularityRankMap(CACHE_FILES_BY_LANG[lang]);

  // Group songs by artist
  const byArtist = new Map<string, Song[]>();
  for (const s of songs) {
    const list = byArtist.get(s.artistJa) ?? [];
    list.push(s);
    byArtist.set(s.artistJa, list);
  }

  for (const [, list] of byArtist) {
    const total = list.length;
    // Sort artist's songs by real iTunes popularity rank (fallback: existing difficulty, then id)
    list.sort((a, b) => {
      const ra = rankMap.get(a.itunesTrackId) ?? 9999;
      const rb = rankMap.get(b.itunesTrackId) ?? 9999;
      if (ra !== rb) return ra - rb;
      if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
      return a.id.localeCompare(b.id);
    });

    const tier1Cap = total >= 25 ? 4 : total >= 12 ? 3 : 1;
    const tier2Cap = total >= 25 ? 15 : total >= 12 ? 9 : 4;

    list.forEach((song, idx) => {
      if (song.workOnly) {
        song.difficulty = 1;
        return;
      }
      // Demote DJ-mix / key-shifted variants straight to Tier 3
      if (/\(Mixed\)|-\d+Key\b|\+\d+Key\b/i.test(song.titleJa)) {
        song.difficulty = 3;
        return;
      }
      const isFamousOst = Boolean(song.workTitleZh);
      if (idx < tier1Cap || isFamousOst) {
        song.difficulty = 1;
      } else if (idx < tier2Cap) {
        song.difficulty = 2;
      } else {
        song.difficulty = 3;
      }
    });
  }

  await fs.writeFile(filePath, JSON.stringify(songs), 'utf-8');

  const counts = { 1: 0, 2: 0, 3: 0 };
  for (const s of songs) counts[s.difficulty] += 1;
  const sampleEasy = songs
    .filter((s) => s.difficulty === 1 && !s.workOnly)
    .slice(0, 6)
    .map((s) => `${s.artistJa} - ${s.titleJa}`);
  const sampleHard = songs
    .filter((s) => s.difficulty === 3)
    .slice(0, 4)
    .map((s) => `${s.artistJa} - ${s.titleJa}`);

  console.log(
    `[${lang}] total=${songs.length} | Tier1(簡單)=${counts[1]} (${Math.round(
      (counts[1] / songs.length) * 100
    )}%) | Tier2(中等)=${counts[2]} (${Math.round(
      (counts[2] / songs.length) * 100
    )}%) | Tier3(冷門)=${counts[3]} (${Math.round((counts[3] / songs.length) * 100)}%)`
  );
  console.log(`   Easy samples: ${sampleEasy.join(' / ')}`);
  console.log(`   Hard samples: ${sampleHard.join(' / ')}`);
}

async function main() {
  for (const lang of ['ja', 'yue', 'zh', 'en'] as SongLanguage[]) {
    await calibrateShard(lang);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
