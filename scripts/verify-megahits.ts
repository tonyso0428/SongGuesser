import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, SongLanguage } from '../shared/types';
import { cleanTrackTitle } from './catalog-utils';
import { MEGAHITS_EN, type MegaHitSeed } from './seeds/megahits-en';
import { MEGAHITS_ZH } from './seeds/megahits-zh';
import { MEGAHITS_YUE } from './seeds/megahits-yue';
import { MEGAHITS_JA } from './seeds/megahits-ja';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]/g, '');
}

async function verifyShard(lang: SongLanguage, seeds: MegaHitSeed[]) {
  const songs = JSON.parse(
    await fs.readFile(path.join(DATA_DIR, `songs-${lang}.json`), 'utf-8')
  ) as Song[];

  const mixedCount = songs.filter((s) =>
    /[\(\[]\s*mixed\s*[\)\]]|[+-]\d+\s*key\b|原曲歌手[:：]/i.test(s.titleJa)
  ).length;

  let hitTier1 = 0;
  let hitTier23 = 0;
  const missing: string[] = [];

  for (const mh of seeds) {
    const nt = norm(
      cleanTrackTitle(mh.title).replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?)[^\)\]]+[\)\]]/gi, '')
    );
    const na = norm(mh.expectedArtist || mh.artistJa);

    const found = songs.find((s) => {
      const st = norm(
        cleanTrackTitle(s.titleJa).replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?)[^\)\]]+[\)\]]/gi, '')
      );
      const sa = norm(s.artistJa);
      return (
        (st === nt || st.includes(nt)) &&
        (!na || sa.includes(na) || na.includes(sa))
      );
    });

    if (!found) {
      missing.push(`${mh.artistJa} - ${mh.title}`);
    } else if (found.difficulty === 1) {
      hitTier1 += 1;
    } else {
      hitTier23 += 1;
    }
  }

  const pct = ((hitTier1 / seeds.length) * 100).toFixed(1);
  console.log(
    `[${lang.toUpperCase()}] Total=${songs.length} | MixedNoise=${mixedCount} | Benchmark=${hitTier1}/${seeds.length} (${pct}%) in Tier 1 | Tier2/3=${hitTier23} | Missing=${missing.length}`
  );
  if (missing.length > 0) {
    console.log(`   Missing (${missing.length}): ${missing.slice(0, 12).join(' | ')}`);
  }
  if (mixedCount > 0) {
    throw new Error(`[${lang}] Found ${mixedCount} unpurged Mixed/Key noise tracks!`);
  }
}

async function main() {
  await verifyShard('en', MEGAHITS_EN);
  await verifyShard('zh', MEGAHITS_ZH);
  await verifyShard('yue', MEGAHITS_YUE);
  await verifyShard('ja', MEGAHITS_JA);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
