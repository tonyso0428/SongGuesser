import { describe, it, expect } from 'vitest';
import { calculateMultiplayerScore, calculateSingleScore, getRankTitle } from '../../shared/scoring';

describe('shared/scoring', () => {
  it('computes multiplayer speed score with first-correct bonus and 500 floor', () => {
    expect(calculateMultiplayerScore(0, 20000, true)).toBe(1100);
    expect(calculateMultiplayerScore(0, 20000, false)).toBe(1000);
    expect(calculateMultiplayerScore(10000, 20000, false)).toBe(750);
    expect(calculateMultiplayerScore(20000, 20000, false)).toBe(500);
    expect(calculateMultiplayerScore(25000, 20000, false)).toBe(500);
  });

  it('computes single-player score with mode and extension multipliers', () => {
    const base = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 6000,
      combo: 1,
    });
    expect(base).toBe(1000);

    const ext1 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 1,
      elapsedMs: 6000,
      combo: 1,
    });
    expect(ext1).toBe(600);

    const ext2 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 2,
      elapsedMs: 6000,
      combo: 1,
    });
    expect(ext2).toBe(350);

    const typing = calculateSingleScore({
      answerMode: 'typing',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 6000,
      combo: 1,
    });
    expect(typing).toBe(1500);

    const nineChoice = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 9,
      extensionsUsed: 0,
      elapsedMs: 6000,
      combo: 1,
    });
    expect(nineChoice).toBe(1300);

    const hell05 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      effectiveClipSec: 0.5,
      elapsedMs: 6000,
      combo: 1,
    });
    expect(hell05).toBe(2000);

    const hard10 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      effectiveClipSec: 1,
      elapsedMs: 6000,
      combo: 1,
    });
    expect(hard10).toBe(1500);
  });

  it('returns Traditional Chinese rank title', () => {
    expect(getRankTitle(10, 10).title).toBeTruthy();
    expect(getRankTitle(0, 10).title).toBeTruthy();
  });
});
