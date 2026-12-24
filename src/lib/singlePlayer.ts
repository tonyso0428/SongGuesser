import {
  ALL_CATEGORIES,
  type AnswerMode,
  type ChoiceOption,
  type OptionCount,
  type SingleGameSettings,
  type Song,
  type SongLanguage,
} from '../../shared/types';
import {
  buildBaseScopePool,
  computeSongIntrinsicDifficulty,
  filterAndWeightPool,
} from '../../shared/difficulty';
import { createSeededRng, getTaipeiDateKey, pickDailySongs } from '../../shared/prng';
import { calculateSingleScore, getClipDurationMultiplier } from '../../shared/scoring';
import { orderDistractorCandidates, sampleSmartDistractors } from '../../shared/distractors';
import { pickSmartStartOffset } from '../../shared/recommendation';
import {
  createCooldownState,
  pickReplacementWithCooldown,
  pickSongsWithCooldown,
  type CooldownState,
} from '../../shared/cooldown';

const CLIP_LADDER = [0.5, 1, 3, 6, 12] as const;

export function getNextClipDuration(currentSec: number): number | null {
  for (const step of CLIP_LADDER) {
    if (step > currentSec) return step;
  }
  return null;
}

export function getNextClipLabel(currentSec: number): string | null {
  const next = getNextClipDuration(currentSec);
  if (next === null) return null;
  const mult = getClipDurationMultiplier(next);
  return `${next}s · ×${mult}`;
}

export type PowerUpType = 'fifty_fifty' | 'free_extend' | 'swap_song';

export interface SingleRound {
  song: Song;
  startOffset: number;
  choices: ChoiceOption[];
}

export interface SingleRoundRecord {
  song: Song;
  correct: boolean;
  skipped: boolean;
  elapsedMs: number;
  pointsEarned: number;
}

export interface SingleSession {
  mode: 'classic' | 'daily';
  dateKey?: string;
  settings: SingleGameSettings;
  pool: Song[];
  distractorPool: Song[];
  weightsById?: ReadonlyMap<string, number>;
  rounds: SingleRound[];
  currentIndex: number;
  phase: 'playing' | 'reveal' | 'finished';
  score: number;
  combo: number;
  maxCombo: number;
  currentClipDurationSec: number;
  scoringClipDurationSec: number;
  extensionStep: number;
  extensionsUsed: number; // paid extensions only
  eliminatedChoices: string[];
  typingHintText: string | null;
  powerUps: Record<PowerUpType, number>;
  records: SingleRoundRecord[];
  lastAnswerCorrect: boolean | null;
  lastPointsEarned: number;
}

export function filterSongsForSettings(songs: Song[], settings: SingleGameSettings): Song[] {
  const base = buildBaseScopePool(songs, settings);
  return filterAndWeightPool(base, settings, songs).eligible;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateChoices(
  answer: Song,
  pool: Song[],
  optionCount: OptionCount,
  answerMode: AnswerMode,
  rng: () => number = Math.random,
  smartDistractors = true,
  allowSameArtist = false
): ChoiceOption[] {
  if (answerMode === 'typing') return [];

  if (answerMode === 'work') {
    const orderedCandidates = orderDistractorCandidates(answer, pool, smartDistractors, rng);
    const answerWork = answer.workTitleZh ?? answer.titleJa;
    const seenWorks = new Set<string>([answerWork]);
    const distractorWorks: ChoiceOption[] = [];

    for (const candidate of orderedCandidates) {
      if (!candidate.workTitleZh || seenWorks.has(candidate.workTitleZh)) continue;
      seenWorks.add(candidate.workTitleZh);
      distractorWorks.push({
        value: candidate.workTitleZh,
        label: candidate.workTitleZh,
        sublabel: candidate.workTitleJa ?? undefined,
      });
      if (distractorWorks.length >= optionCount - 1) break;
    }

    const correctOption: ChoiceOption = {
      value: answerWork,
      label: answerWork,
      sublabel: answer.workTitleJa ?? undefined,
    };
    return shuffle([correctOption, ...distractorWorks], rng);
  }

  const pickedDistractors = sampleSmartDistractors(
    answer,
    pool,
    optionCount - 1,
    smartDistractors,
    rng,
    { allowSameArtist }
  );

  const distractors: ChoiceOption[] = pickedDistractors.map((candidate) => ({
    value: candidate.id,
    label: candidate.titleJa,
    sublabel: candidate.titleZh
      ? `${candidate.titleZh} · ${candidate.artistJa}`
      : candidate.artistJa,
  }));

  const correctOption: ChoiceOption = {
    value: answer.id,
    label: answer.titleJa,
    sublabel: answer.titleZh ? `${answer.titleZh} · ${answer.artistJa}` : answer.artistJa,
  };
  return shuffle([correctOption, ...distractors], rng);
}

export function createSingleSession(
  allSongs: Song[],
  settings: SingleGameSettings,
  mode: 'classic' | 'daily',
  dateKey?: string,
  cooldownState?: CooldownState,
  rngSeed?: string
): { ok: true; session: SingleSession } | { ok: false; error: string } {
  const effectiveDateKey = mode === 'daily' ? dateKey ?? getTaipeiDateKey() : undefined;
  const rng =
    mode === 'daily'
      ? createSeededRng(`daily-session-${effectiveDateKey}`)
      : createSeededRng(rngSeed ?? `classic-${Date.now()}-${Math.random().toString(36).slice(2)}`);

  let eligible: Song[];
  let distractorPool: Song[];
  let selectedSongs: Song[];
  let weightsById: Map<string, number> | undefined;

  if (mode === 'daily') {
    const activeLangs: SongLanguage[] = settings.languages?.length ? settings.languages : ['ja'];
    const dailyBase = allSongs.filter(
      (s) => !s.workOnly && activeLangs.includes(s.language ?? 'ja')
    );
    const hasCalibrated = dailyBase.some(
      (s) => s.artistRank !== undefined || s.songRank !== undefined
    );
    if (hasCalibrated) {
      const dailyFiltered = filterAndWeightPool(
        dailyBase,
        {
          languages: activeLangs,
          scopeType: 'categories',
          categories: ALL_CATEGORIES,
          artists: [],
          yearMin: 1970,
          yearMax: 2026,
          answerMode: 'choice',
          optionCount: 4,
          breadth: 50,
          depth: 45,
        },
        allSongs
      );
      eligible = dailyFiltered.eligible.length >= 5 ? dailyFiltered.eligible : dailyBase;
      distractorPool =
        dailyFiltered.distractorPool.length >= 4 ? dailyFiltered.distractorPool : dailyBase;
    } else {
      eligible = dailyBase;
      distractorPool = dailyBase;
    }
    selectedSongs = pickDailySongs(eligible, effectiveDateKey!, 5);
  } else {
    const baseScope = buildBaseScopePool(allSongs, settings);
    const filtered = filterAndWeightPool(baseScope, settings, allSongs);
    eligible = filtered.eligible;
    distractorPool = filtered.distractorPool;
    weightsById = filtered.weightsById;
    const activeLangs: SongLanguage[] = settings.languages?.length ? settings.languages : ['ja'];

    if (settings.answerMode === 'work') {
      const distinctWorks = new Set(distractorPool.map((s) => s.workTitleZh).filter(Boolean));
      if (distinctWorks.size < Math.min(4, settings.optionCount)) {
        return {
          ok: false,
          error: `目前篩選條件下僅有 ${distinctWorks.size} 部作品，至少需要 4 部作品才能開始「猜作品名」。`,
        };
      }
    }

    if (eligible.length < 1) {
      return {
        ok: false,
        error: '目前篩選條件下沒有符合的歌曲，請放寬分類、年代或闊度／深度範圍。',
      };
    }

    const minDistractors =
      settings.answerMode === 'typing' ? 1 : Math.min(4, settings.optionCount);
    if (distractorPool.length < minDistractors) {
      return {
        ok: false,
        error: `目前篩選條件下僅有 ${distractorPool.length} 首歌，請放寬分類或年代範圍（至少需要 ${minDistractors} 首）。`,
      };
    }

    const targetCount = Math.min(settings.questionCount || 10, eligible.length);
    selectedSongs = pickSongsWithCooldown({
      eligible,
      targetCount,
      scopeType: settings.scopeType,
      activeLangs,
      categories: settings.categories,
      cooldownState: cooldownState ?? createCooldownState(),
      rng,
      weightsById,
    });
  }

  const effectiveSettings: SingleGameSettings =
    mode === 'daily'
      ? {
          ...settings,
          questionCount: 10,
          answerMode: settings.answerMode === 'typing' ? 'typing' : 'choice',
          optionCount: 4,
          clipDurationSec: 3,
          timeLimitSec: 0,
        }
      : settings;

  const allowSameArtist =
    effectiveSettings.scopeType === 'artist' &&
    effectiveSettings.artistDistractorMode === 'artist_only';

  const rounds: SingleRound[] = selectedSongs.map((song) => ({
    song,
    startOffset: pickSmartStartOffset(
      effectiveSettings.clipPosition,
      effectiveSettings.clipDurationSec,
      rng,
      true
    ),
    choices: generateChoices(
      song,
      distractorPool,
      effectiveSettings.optionCount,
      effectiveSettings.answerMode,
      rng,
      effectiveSettings.smartDistractors,
      allowSameArtist
    ),
  }));

  const initialPowerUpCount =
    mode === 'daily' ? 0 : effectiveSettings.questionCount >= 20 ? 2 : 1;

  return {
    ok: true,
    session: {
      mode,
      dateKey: effectiveDateKey,
      settings: effectiveSettings,
      pool: eligible,
      distractorPool,
      weightsById,
      rounds,
      currentIndex: 0,
      phase: 'playing',
      score: 0,
      combo: 0,
      maxCombo: 0,
      currentClipDurationSec: effectiveSettings.clipDurationSec,
      scoringClipDurationSec: effectiveSettings.clipDurationSec,
      extensionStep: 0,
      extensionsUsed: 0,
      eliminatedChoices: [],
      typingHintText: null,
      powerUps: {
        fifty_fifty: initialPowerUpCount,
        free_extend: initialPowerUpCount,
        swap_song: initialPowerUpCount,
      },
      records: [],
      lastAnswerCorrect: null,
      lastPointsEarned: 0,
    },
  };
}

export function extendClip(session: SingleSession): SingleSession {
  if (session.phase !== 'playing') return session;
  const nextSec = getNextClipDuration(session.currentClipDurationSec);
  if (nextSec === null) return session;
  return {
    ...session,
    extensionStep: session.extensionStep + 1,
    extensionsUsed: session.extensionsUsed + 1,
    currentClipDurationSec: nextSec,
    scoringClipDurationSec: nextSec,
  };
}

export function usePowerUp(
  session: SingleSession,
  type: PowerUpType,
  cooldownState?: CooldownState
): SingleSession {
  if (session.phase !== 'playing' || session.powerUps[type] <= 0) return session;
  const round = session.rounds[session.currentIndex];
  if (!round) return session;

  if (type === 'free_extend') {
    const nextSec = getNextClipDuration(session.currentClipDurationSec);
    if (nextSec === null) return session;
    return {
      ...session,
      extensionStep: session.extensionStep + 1,
      currentClipDurationSec: nextSec,
      powerUps: { ...session.powerUps, free_extend: session.powerUps.free_extend - 1 },
    };
  }

  if (type === 'fifty_fifty') {
    if (session.settings.answerMode === 'typing') {
      const title = round.song.titleJa;
      const firstChar = Array.from(title)[0] ?? '';
      const masked = `${firstChar}${'＿'.repeat(Math.max(1, Array.from(title).length - 1))}`;
      const zhHint = round.song.titleZh ? ` / 中文：${round.song.titleZh}` : '';
      return {
        ...session,
        typingHintText: `提示：${masked}（共 ${Array.from(title).length} 字 · 歌手：${round.song.artistJa}${zhHint}）`,
        powerUps: { ...session.powerUps, fifty_fifty: session.powerUps.fifty_fifty - 1 },
      };
    }

    const correctValue =
      session.settings.answerMode === 'work'
        ? round.song.workTitleZh ?? round.song.titleJa
        : round.song.id;
    const wrongChoices = round.choices
      .filter((c) => c.value !== correctValue && !session.eliminatedChoices.includes(c.value))
      .map((c) => c.value);
    const removeCount = Math.max(1, Math.floor(round.choices.length / 2));
    const toEliminate = wrongChoices.slice(0, removeCount);
    return {
      ...session,
      eliminatedChoices: [...session.eliminatedChoices, ...toEliminate],
      powerUps: { ...session.powerUps, fifty_fifty: session.powerUps.fifty_fifty - 1 },
    };
  }

  if (type === 'swap_song') {
    const usedIds = new Set(session.rounds.map((r) => r.song.id));
    const replacement = pickReplacementWithCooldown(
      session.pool,
      usedIds,
      cooldownState ?? createCooldownState(),
      Math.random,
      session.weightsById
    );
    if (!replacement) return session;
    const allowSameArtist =
      session.settings.scopeType === 'artist' &&
      session.settings.artistDistractorMode === 'artist_only';
    const newRound: SingleRound = {
      song: replacement,
      startOffset: pickSmartStartOffset(
        session.settings.clipPosition,
        session.settings.clipDurationSec,
        Math.random,
        true
      ),
      choices: generateChoices(
        replacement,
        session.distractorPool,
        session.settings.optionCount,
        session.settings.answerMode,
        Math.random,
        session.settings.smartDistractors,
        allowSameArtist
      ),
    };
    const nextRounds = [...session.rounds];
    nextRounds[session.currentIndex] = newRound;
    return {
      ...session,
      rounds: nextRounds,
      currentClipDurationSec: session.settings.clipDurationSec,
      scoringClipDurationSec: session.settings.clipDurationSec,
      extensionStep: 0,
      extensionsUsed: 0,
      eliminatedChoices: [],
      typingHintText: null,
      powerUps: { ...session.powerUps, swap_song: session.powerUps.swap_song - 1 },
    };
  }

  return session;
}

export function submitSingleAnswer(
  session: SingleSession,
  selectedValue: string | null,
  elapsedMs: number
): SingleSession {
  if (session.phase !== 'playing') return session;
  const round = session.rounds[session.currentIndex];
  if (!round) return session;

  const expectedValue =
    session.settings.answerMode === 'work'
      ? round.song.workTitleZh ?? round.song.titleJa
      : round.song.id;
  const skipped = selectedValue === null;
  const correct = !skipped && selectedValue === expectedValue;

  const nextCombo = correct ? session.combo + 1 : 0;
  const pointsEarned = correct
    ? calculateSingleScore({
        answerMode: session.settings.answerMode,
        optionCount: session.settings.optionCount,
        extensionsUsed: session.extensionsUsed,
        effectiveClipSec: session.scoringClipDurationSec,
        elapsedMs,
        combo: nextCombo,
        songDifficultyIndex: computeSongIntrinsicDifficulty(round.song),
      })
    : 0;

  return {
    ...session,
    phase: 'reveal',
    score: session.score + pointsEarned,
    combo: nextCombo,
    maxCombo: Math.max(session.maxCombo, nextCombo),
    lastAnswerCorrect: correct,
    lastPointsEarned: pointsEarned,
    records: [
      ...session.records,
      {
        song: round.song,
        correct,
        skipped,
        elapsedMs,
        pointsEarned,
      },
    ],
  };
}

export function advanceRound(session: SingleSession): SingleSession {
  if (session.phase !== 'reveal') return session;
  const nextIndex = session.currentIndex + 1;
  if (nextIndex >= session.rounds.length) {
    return {
      ...session,
      phase: 'finished',
    };
  }
  return {
    ...session,
    currentIndex: nextIndex,
    phase: 'playing',
    currentClipDurationSec: session.settings.clipDurationSec,
    scoringClipDurationSec: session.settings.clipDurationSec,
    extensionStep: 0,
    extensionsUsed: 0,
    eliminatedChoices: [],
    typingHintText: null,
    lastAnswerCorrect: null,
    lastPointsEarned: 0,
  };
}

export function buildDailyShareText(session: SingleSession, dateKey: string): string {
  const emojiBar = session.records
    .map((r) => (r.correct ? '🟩' : r.skipped ? '⬛' : '🟥'))
    .join('');
  const correctCount = session.records.filter((r) => r.correct).length;
  return [
    `🎧 音感日和 · 每日日語挑戰 (${dateKey})`,
    `${emojiBar} ${correctCount}/${session.rounds.length} · ${session.score} 分`,
    `來挑戰同一組日語金曲吧！`,
  ].join('\n');
}
