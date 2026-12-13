import type { AnswerMode, OptionCount } from './types';

export interface SingleScoreParams {
  answerMode: AnswerMode;
  optionCount: OptionCount;
  extensionsUsed: number;
  effectiveClipSec?: number;
  elapsedMs: number;
  combo: number;
}

export function getClipDurationMultiplier(clipSec: number): number {
  if (clipSec <= 0.5) return 2.0;
  if (clipSec <= 1) return 1.5;
  if (clipSec <= 5) return 1.0;
  if (clipSec <= 6) return 0.6;
  return 0.35;
}

export function calculateSingleScore(params: SingleScoreParams): number {
  let modeMultiplier = 1;
  if (params.answerMode === 'typing') {
    modeMultiplier = 1.5;
  } else if (params.optionCount === 6) {
    modeMultiplier = 1.15;
  } else if (params.optionCount === 9) {
    modeMultiplier = 1.3;
  }

  let clipMultiplier = 1;
  if (params.effectiveClipSec !== undefined) {
    clipMultiplier = getClipDurationMultiplier(params.effectiveClipSec);
  } else if (params.extensionsUsed === 1) {
    clipMultiplier = 0.6;
  } else if (params.extensionsUsed >= 2) {
    clipMultiplier = 0.35;
  }

  const base = Math.round(1000 * modeMultiplier * clipMultiplier);
  const speedBonus =
    params.elapsedMs < 5000
      ? Math.round(300 * (1 - Math.max(0, params.elapsedMs) / 5000))
      : 0;
  const comboBonus = params.combo > 1 ? Math.min(500, (params.combo - 1) * 50) : 0;

  return base + speedBonus + comboBonus;
}

export function calculateMultiplayerScore(
  elapsedMs: number,
  limitMs: number,
  isFirstCorrect: boolean
): number {
  const safeLimit = Math.max(1, limitMs);
  const clampedElapsed = Math.max(0, Math.min(elapsedMs, safeLimit));
  const speedBonus = Math.round(500 * (1 - clampedElapsed / safeLimit));
  const firstBonus = isFirstCorrect ? 100 : 0;
  return 500 + speedBonus + firstBonus;
}

export function getRankTitle(
  correct: number,
  total: number
): { title: string; subtitle: string } {
  const ratio = total > 0 ? correct / total : 0;
  if (ratio >= 1) {
    return { title: '👑 日音神耳殿堂', subtitle: '全數命中！你根本是行走的 Oricon 榜單。' };
  }
  if (ratio >= 0.8) {
    return { title: '🎧 深夜唱片行店長', subtitle: '前奏響起三秒就知道是哪張專輯！' };
  }
  if (ratio >= 0.6) {
    return { title: '💿 日音資深聽眾', subtitle: '實力很穩，熱門與經典都難不倒你。' };
  }
  if (ratio >= 0.4) {
    return { title: '🎵 副歌才會唱', subtitle: '等等，再給我多聽三秒我就想起來了！' };
  }
  if (ratio > 0) {
    return { title: '📻 路過便利商店聽過', subtitle: '好像在哪部動畫或日劇聽過這旋律…' };
  }
  return { title: '🌱 日音新手村村民', subtitle: '正好趁這局把好聽的日語歌都收進歌單吧！' };
}
