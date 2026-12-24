import { describe, it, expect } from 'vitest';
import { calculateMultiplayerScore, calculateSingleScore, getRankTitle } from '../../shared/scoring';

describe('shared/scoring', () => {
  it('computes multiplayer exponential reaction-time speed score with first-correct bonus and 500 floor', () => {
    expect(calculateMultiplayerScore(0, 20000, true)).toBe(1100);
    expect(calculateMultiplayerScore(0, 20000, false)).toBe(1000);
    expect(calculateMultiplayerScore(600, 20000, false)).toBe(1000); // within auditory reaction floor
    expect(calculateMultiplayerScore(20000, 20000, false)).toBe(500);
    expect(calculateMultiplayerScore(25000, 20000, false)).toBe(500);

    // Convex exponential speed decay: early 1s -> 3s drop is steeper than late 12s -> 14s drop
    const s1 = calculateMultiplayerScore(1000, 20000, false);
    const s3 = calculateMultiplayerScore(3000, 20000, false);
    const s12 = calculateMultiplayerScore(12000, 20000, false);
    const s14 = calculateMultiplayerScore(14000, 20000, false);
    expect(s1).toBeGreaterThan(s3);
    expect(s1 - s3).toBeGreaterThan(s12 - s14);
  });

  it('computes single-player score using Shannon information gain log2(k)/log2(4), clip multipliers, and IRT difficulty bonus', () => {
    // At slow elapsedMs (e.g. 60000ms), speedBonus -> 0 so base multipliers are isolated cleanly
    const c4 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 60000,
      combo: 1,
    });
    const c6 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 6,
      extensionsUsed: 0,
      elapsedMs: 60000,
      combo: 1,
    });
    const c9 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 9,
      extensionsUsed: 0,
      elapsedMs: 60000,
      combo: 1,
    });
    const typing = calculateSingleScore({
      answerMode: 'typing',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 60000,
      combo: 1,
    });

    expect(c4).toBe(1000);
    expect(c6).toBe(Math.round(1000 * (Math.log2(6) / 2))); // 1292
    expect(c9).toBe(Math.round(1000 * (Math.log2(9) / 2))); // 1585
    expect(typing).toBe(1750);
    expect(typing).toBeGreaterThan(c9);
    expect(c9).toBeGreaterThan(c6);
    expect(c6).toBeGreaterThan(c4);

    // Extension & clip duration multipliers
    expect(
      calculateSingleScore({
        answerMode: 'choice',
        optionCount: 4,
        extensionsUsed: 1,
        elapsedMs: 60000,
        combo: 1,
      })
    ).toBe(600);
    expect(
      calculateSingleScore({
        answerMode: 'choice',
        optionCount: 4,
        extensionsUsed: 0,
        effectiveClipSec: 0.5,
        elapsedMs: 60000,
        combo: 1,
      })
    ).toBe(2000);

    // IRT intrinsic difficulty multiplier: deep cut (0.9) scores higher than mega-hit (0.0)
    const easySongScore = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 60000,
      combo: 1,
      songDifficultyIndex: 0.0,
    });
    const hardSongScore = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 60000,
      combo: 1,
      songDifficultyIndex: 0.9,
    });
    expect(hardSongScore).toBeGreaterThan(easySongScore);
  });

  it('uses smooth exponential reaction-time speed bonus without a 5000ms cliff', () => {
    const at4900 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 4900,
      combo: 1,
    });
    const at5200 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 5200,
      combo: 1,
    });
    const at1000 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 1000,
      combo: 1,
    });
    const at2500 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 2500,
      combo: 1,
    });
    const at6500 = calculateSingleScore({
      answerMode: 'choice',
      optionCount: 4,
      extensionsUsed: 0,
      elapsedMs: 6500,
      combo: 1,
    });

    expect(at4900).toBeGreaterThan(1000);
    expect(at5200).toBeGreaterThan(1000);
    expect(at4900 - at5200).toBeLessThan(20);
    expect(at1000 - at2500).toBeGreaterThan(at5200 - at6500);
  });

  it('returns language-adaptive Traditional Chinese rank titles for ja, yue, zh, en, and multi-language mixes', () => {
    const yueTop = getRankTitle(10, 10, ['yue']);
    expect(yueTop.title).toContain('港樂');
    expect(yueTop.subtitle).not.toContain('Oricon');

    const zhTop = getRankTitle(10, 10, ['zh']);
    expect(zhTop.title).toContain('華語');

    const enTop = getRankTitle(10, 10, ['en']);
    expect(enTop.title).toContain('西洋');

    const mixTop = getRankTitle(10, 10, ['ja', 'yue', 'zh', 'en']);
    expect(mixTop.title).toContain('全語系');

    expect(getRankTitle(0, 10).title).toBeTruthy();
  });
});
