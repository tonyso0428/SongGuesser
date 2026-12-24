import type { AnswerMode, OptionCount, SongLanguage } from './types';

export interface SingleScoreParams {
  answerMode: AnswerMode;
  optionCount: OptionCount;
  extensionsUsed: number;
  effectiveClipSec?: number;
  elapsedMs: number;
  combo: number;
  /** Intrinsic song difficulty index theta_s in [0, 1] from computeSongIntrinsicDifficulty */
  songDifficultyIndex?: number;
}

export function getClipDurationMultiplier(clipSec: number): number {
  if (clipSec <= 0.5) return 2.0;
  if (clipSec <= 1) return 1.5;
  if (clipSec <= 5) return 1.0;
  if (clipSec <= 6) return 0.6;
  return 0.35;
}

/**
 * Information-Theoretic + IRT Single-Player Scoring:
 *   - Shannon information multiplier: log2(optionCount) / log2(4) for choice/work, 1.75 for open typing
 *   - Clip duration multiplier: 0.5s (x2.0), 1s (x1.5), 3s/5s (x1.0), 6s (x0.6), 12s (x0.35)
 *   - IRT intrinsic item difficulty multiplier: 1 + 0.35 * theta_s
 *   - Auditory reaction-time exponential speed bonus (floor t0 = 650ms, tau = 2600ms, no 5s cliff)
 *   - Smooth nonlinear combo bonus: min(600, 55 * (combo - 1)^1.15)
 */
export function calculateSingleScore(params: SingleScoreParams): number {
  let modeMultiplier = 1;
  if (params.answerMode === 'typing') {
    modeMultiplier = 1.75;
  } else {
    const k = Math.max(2, params.optionCount);
    modeMultiplier = Math.log2(k) / 2; // log2(4) = 2.0 -> 1.00, 6 -> 1.292, 9 -> 1.585
  }

  let clipMultiplier = 1;
  if (params.effectiveClipSec !== undefined) {
    clipMultiplier = getClipDurationMultiplier(params.effectiveClipSec);
  } else if (params.extensionsUsed === 1) {
    clipMultiplier = 0.6;
  } else if (params.extensionsUsed >= 2) {
    clipMultiplier = 0.35;
  }

  const theta =
    typeof params.songDifficultyIndex === 'number' && Number.isFinite(params.songDifficultyIndex)
      ? Math.max(0, Math.min(1, params.songDifficultyIndex))
      : 0;
  const irtMultiplier = 1 + 0.35 * theta;

  const base = Math.round(1000 * modeMultiplier * clipMultiplier * irtMultiplier);

  const REACTION_FLOOR_MS = 650;
  const effectiveMs = Math.max(0, params.elapsedMs - REACTION_FLOOR_MS);
  const speedBonus = Math.round(350 * Math.exp(-effectiveMs / 2600));

  const comboBonus =
    params.combo > 1 ? Math.round(Math.min(600, 55 * Math.pow(params.combo - 1, 1.15))) : 0;

  return base + speedBonus + comboBonus;
}

const MP_DECAY_K = 2.4;
const MP_DECAY_FLOOR = Math.exp(-MP_DECAY_K);

/**
 * Multiplayer Reaction-Time Exponential Scoring:
 *   - 500 base points + up to 500 convex exponential speed bonus (auditory floor t0 = 600ms)
 *   - +100 first-correct speed bonus
 *   - Exact endpoints: <= 600ms -> 1000 (+100 first), >= limitMs -> 500 (+100 first)
 */
export function calculateMultiplayerScore(
  elapsedMs: number,
  limitMs: number,
  isFirstCorrect: boolean
): number {
  const safeLimit = Math.max(1, limitMs);
  const reactionFloor = Math.min(600, safeLimit * 0.25);
  const span = Math.max(1, safeLimit - reactionFloor);
  const u = Math.max(0, Math.min(1, (elapsedMs - reactionFloor) / span));
  const normalizedDecay = (Math.exp(-MP_DECAY_K * u) - MP_DECAY_FLOOR) / (1 - MP_DECAY_FLOOR);
  const speedBonus = Math.round(500 * Math.max(0, Math.min(1, normalizedDecay)));
  const firstBonus = isFirstCorrect ? 100 : 0;
  return 500 + speedBonus + firstBonus;
}

interface RankTheme {
  prefix: string;
  chartRef: string;
  noviceHint: string;
}

function resolveRankTheme(languages?: SongLanguage[]): RankTheme {
  if (!languages || languages.length === 0) {
    return { prefix: '日音', chartRef: 'Oricon 榜單', noviceHint: '日語歌' };
  }
  if (languages.length > 1) {
    return { prefix: '全語系', chartRef: '跨國金曲百科', noviceHint: '多語好歌' };
  }
  switch (languages[0]) {
    case 'yue':
      return { prefix: '港樂', chartRef: '叱咤殿堂金榜', noviceHint: '粵語經典' };
    case 'zh':
      return { prefix: '華語', chartRef: 'KTV 點播金榜', noviceHint: '華語金曲' };
    case 'en':
      return { prefix: '西洋', chartRef: 'Billboard 冠軍榜', noviceHint: '西洋金曲' };
    default:
      return { prefix: '日音', chartRef: 'Oricon 榜單', noviceHint: '日語歌' };
  }
}

export function getRankTitle(
  correct: number,
  total: number,
  languages?: SongLanguage[]
): { title: string; subtitle: string } {
  const ratio = total > 0 ? correct / total : 0;
  const theme = resolveRankTheme(languages);

  if (ratio >= 1) {
    return {
      title: `👑 ${theme.prefix}神耳殿堂`,
      subtitle: `全數命中！你根本是行走的${theme.chartRef}。`,
    };
  }
  if (ratio >= 0.8) {
    return {
      title: '🎧 深夜唱片行店長',
      subtitle: '前奏響起三秒就知道是哪張專輯！',
    };
  }
  if (ratio >= 0.6) {
    return {
      title: `💿 ${theme.prefix}資深聽眾`,
      subtitle: '實力很穩，熱門與經典都難不倒你。',
    };
  }
  if (ratio >= 0.4) {
    return {
      title: '🎵 副歌才會唱',
      subtitle: '等等，再給我多聽三秒我就想起來了！',
    };
  }
  if (ratio > 0) {
    return {
      title: '📻 路過便利商店聽過',
      subtitle: '好像在哪部作品或街頭聽過這旋律…',
    };
  }
  return {
    title: `🌱 ${theme.prefix}新手村村民`,
    subtitle: `正好趁這局把好聽的${theme.noviceHint}都收進歌單吧！`,
  };
}
