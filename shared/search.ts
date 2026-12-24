import { toRomaji } from 'wanakana';
import type { Song } from './types';
import { computeSongIntrinsicDifficulty } from './difficulty';

const SIMPLIFIED_TO_TRADITIONAL: Record<string, string> = {
  残: '殘',
  驱: '驅',
  恋: '戀',
  爱: '愛',
  梦: '夢',
  樱: '櫻',
  蓝: '藍',
  恶: '惡',
  灭: '滅',
  进: '進',
  击: '擊',
  咒: '咒',
  术: '術',
  战: '戰',
  士: '士',
  纪: '紀',
  纲: '綱',
  领: '領',
  动: '動',
  画: '畫',
  剧: '劇',
  乐: '樂',
  团: '團',
  风: '風',
  云: '雲',
  电: '電',
  车: '車',
  门: '門',
  开: '開',
  关: '關',
  时: '時',
  间: '間',
  见: '見',
  听: '聽',
  说: '說',
  语: '語',
  歌: '歌',
  声: '聲',
  响: '響',
  无: '無',
  双: '雙',
  万: '萬',
  与: '與',
  为: '為',
  从: '從',
  来: '來',
  去: '去',
  这: '這',
  个: '個',
  们: '們',
  会: '會',
  发: '發',
  现: '現',
  实: '實',
  对: '對',
  错: '錯',
  难: '難',
  点: '點',
  头: '頭',
  脸: '臉',
  泪: '淚',
  海: '海',
  岛: '島',
  国: '國',
  际: '際',
  东: '東',
  京: '京',
  长: '長',
  假: '假',
  药: '藥',
  师: '師',
  独: '獨',
  孤: '孤',
  摇: '搖',
  滚: '滾',
  链: '鏈',
  锯: '鋸',
  谍: '諜',
  过: '過',
  家: '家',
  排: '排',
  球: '球',
  钢: '鋼',
  炼: '煉',
  金: '金',
  侦: '偵',
  探: '探',
  红: '紅',
  莲: '蓮',
  华: '華',
  炎: '炎',
  铃: '鈴',
  芽: '芽',
  旅: '旅',
  推: '推',
  孩: '孩',
  子: '子',
  剑: '劍',
  域: '域',
  圆: '圓',
  胆: '膽',
  党: '黨',
  逃: '逃',
  避: '避',
  虽: '雖',
  耻: '恥',
  银: '銀',
  魂: '魂',
  龙: '龍',
  珠: '珠',
  火: '火',
  影: '影',
  忍: '忍',
  者: '者',
  死: '死',
  神: '神',
  航: '航',
  王: '王',
  灌: '灌',
  篮: '籃',
  高: '高',
  手: '手',
};

export function normalizeQuery(input: string): string {
  const nfkc = input.normalize('NFKC').toLowerCase();
  let mapped = '';
  for (const ch of nfkc) {
    mapped += SIMPLIFIED_TO_TRADITIONAL[ch] ?? ch;
  }
  return mapped.replace(/[\s\p{P}\p{S}]+/gu, '');
}

export interface SearchIndexEntry {
  song: Song;
  primaryTerms: string[];
  secondaryTerms: string[];
  popularityPrior: number;
}

function buildBigramSet(str: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < str.length - 1; i++) {
    set.add(str.slice(i, i + 2));
  }
  return set;
}

function diceSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const bg of smaller) {
    if (larger.has(bg)) intersection += 1;
  }
  return (2 * intersection) / (a.size + b.size);
}

export function buildSearchIndex(songs: Song[]): SearchIndexEntry[] {
  return songs.map((song) => {
    const primaryRaw: string[] = [
      song.titleJa,
      song.titleZh ?? '',
      song.titleRomaji,
      toRomaji(song.titleJa),
      ...song.aliases,
    ];
    const secondaryRaw: string[] = [
      song.artistJa,
      song.artistZh ?? '',
      song.artistRomaji,
      toRomaji(song.artistJa),
      song.workTitleZh ?? '',
      song.workTitleJa ?? '',
    ];

    const primaryTerms = Array.from(
      new Set(primaryRaw.map(normalizeQuery).filter(Boolean))
    );
    const secondaryTerms = Array.from(
      new Set(secondaryRaw.map(normalizeQuery).filter(Boolean))
    );
    const popularityPrior = 10 * (1 - computeSongIntrinsicDifficulty(song));

    return { song, primaryTerms, secondaryTerms, popularityPrior };
  });
}

export function searchSongs(
  index: SearchIndexEntry[],
  query: string,
  limit = 8
): Song[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const qRomaji = normalizeQuery(toRomaji(query));

  const scored: Array<{ song: Song; score: number }> = [];
  const matchedIds = new Set<string>();

  for (const entry of index) {
    let best = 0;

    for (const term of entry.primaryTerms) {
      if (term === q || (qRomaji && term === qRomaji)) {
        best = Math.max(best, 120);
      } else if (term.startsWith(q)) {
        best = Math.max(best, 92 + 12 * (q.length / Math.max(1, term.length)));
      } else if (qRomaji && term.startsWith(qRomaji)) {
        best = Math.max(best, 92 + 12 * (qRomaji.length / Math.max(1, term.length)));
      } else if (term.includes(q)) {
        best = Math.max(best, 68 + 10 * (q.length / Math.max(1, term.length)));
      } else if (qRomaji && term.includes(qRomaji)) {
        best = Math.max(best, 68 + 10 * (qRomaji.length / Math.max(1, term.length)));
      }
    }

    if (best < 68) {
      for (const term of entry.secondaryTerms) {
        if (term === q || (qRomaji && term === qRomaji)) {
          best = Math.max(best, 58);
        } else if (term.startsWith(q) || (qRomaji && term.startsWith(qRomaji))) {
          best = Math.max(best, 50);
        } else if (term.includes(q) || (qRomaji && term.includes(qRomaji))) {
          best = Math.max(best, 42);
        }
      }
    }

    if (best > 0) {
      matchedIds.add(entry.song.id);
      scored.push({ song: entry.song, score: best + entry.popularityPrior });
    }
  }

  // Bigram Sørensen-Dice typo-tolerant fallback (only for >= 4-char queries when lexical hits < limit)
  const fuzzyQ = qRomaji && qRomaji.length >= q.length ? qRomaji : q;
  if (scored.length < limit && fuzzyQ.length >= 4) {
    const qBigrams = buildBigramSet(fuzzyQ);
    const minLen = Math.max(3, Math.floor(fuzzyQ.length * 0.6));
    const maxLen = Math.ceil(fuzzyQ.length * 1.65);

    for (const entry of index) {
      if (matchedIds.has(entry.song.id)) continue;
      let bestDice = 0;
      for (const term of entry.primaryTerms) {
        if (term.length < minLen || term.length > maxLen) continue;
        const d = diceSimilarity(qBigrams, buildBigramSet(term));
        if (d > bestDice) bestDice = d;
      }
      if (bestDice >= 0.62) {
        scored.push({ song: entry.song, score: 52 * bestDice + entry.popularityPrior });
      }
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (a.song.artistRank ?? 9999) - (b.song.artistRank ?? 9999) ||
      a.song.difficulty - b.song.difficulty
  );
  return scored.slice(0, limit).map((item) => item.song);
}
