import {
  CATEGORIES_BY_LANGUAGE,
  LANGUAGE_YEAR_FLOOR,
  type ChoiceOption,
  type PublicRoundPrompt,
  type RoomPlayer,
  type RoomPublicState,
  type RoomSettings,
  type RoundPhase,
  type RoundRevealData,
  type Song,
  type SongLanguage,
} from '../shared/types';
import {
  buildBaseScopePool,
  DIFFICULTY_PRESETS,
  filterAndWeightPool,
  resolveDifficulty,
} from '../shared/difficulty';
import { calculateMultiplayerScore } from '../shared/scoring';
import { orderDistractorCandidates, sampleSmartDistractors } from '../shared/distractors';
import { pickSmartStartOffset } from '../shared/recommendation';
import { createSeededRng } from '../shared/prng';
import {
  createCooldownState,
  pickSongsWithCooldown,
  recordPlayedSongs,
  type CooldownState,
} from '../shared/cooldown';

const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_PLAYERS = 12;
const LOADING_MS = 2000;
const REVEAL_MS = 6000;
const EARLY_REVEAL_GRACE_MS = 1000;

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface InternalRound {
  song: Song;
  startOffset: number;
  options: ChoiceOption[];
}

export interface SubmitAnswerResult {
  correct: boolean;
  locked: boolean;
  pointsEarned: number;
  message?: string;
  earlyRevealAt?: number;
}

export class RoomEngine {
  private code: string;
  private phase: RoundPhase = 'LOBBY';
  private hostId: string | null = null;
  private settings: RoomSettings = {
    languages: ['ja'],
    scopeType: 'categories',
    categories: [...CATEGORIES_BY_LANGUAGE.ja],
    artists: [],
    artistDistractorMode: 'artist_only',
    yearMin: 1990,
    yearMax: 2026,
    questionCount: 10,
    answerMode: 'choice',
    optionCount: 4,
    clipPosition: 'random',
    clipDurationSec: 3,
    timeLimitSec: 20,
    smartDistractors: true,
    difficultyFilter: 'normal',
    difficultyPreset: 'normal',
    breadth: DIFFICULTY_PRESETS.normal.breadth,
    depth: DIFFICULTY_PRESETS.normal.depth,
  };

  private players = new Map<string, RoomPlayer>();
  private rounds: InternalRound[] = [];
  private currentRoundIndex = -1;
  private roundStartAt = 0;
  private roundEndAt = 0;
  private nextAlarmAt: number | null = null;
  private reveal: RoundRevealData | null = null;
  private history: Song[] = [];
  private firstCorrectClaimed = false;
  private rngSeed: string;
  private gameCounter = 0;
  private cooldownState: CooldownState = createCooldownState();

  constructor(code: string, rngSeed?: string) {
    this.code = code;
    this.rngSeed = rngSeed ?? `${code}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  loadCooldownState(state: CooldownState | null | undefined): void {
    if (!state || typeof state.seq !== 'number' || !state.lastPlayedSeq) return;
    this.cooldownState = {
      seq: state.seq,
      lastPlayedSeq: { ...state.lastPlayedSeq },
    };
  }

  exportCooldownState(): CooldownState {
    return {
      seq: this.cooldownState.seq,
      lastPlayedSeq: { ...this.cooldownState.lastPlayedSeq },
    };
  }

  getPhase(): RoundPhase {
    return this.phase;
  }

  getNextAlarmAt(): number | null {
    return this.nextAlarmAt;
  }

  getCurrentAnswerValue(): string | null {
    const round = this.rounds[this.currentRoundIndex];
    if (!round) return null;
    if (this.settings.answerMode === 'work') {
      return round.song.workTitleZh ?? round.song.titleJa;
    }
    return round.song.id;
  }

  joinPlayer(
    playerId: string,
    rawNickname: string,
    _now: number
  ): { ok: true } | { ok: false; error: string } {
    const nickname = rawNickname.trim().slice(0, 16) || '匿名玩家';
    const existing = this.players.get(playerId);
    if (existing) {
      existing.nickname = nickname;
      existing.connected = true;
      if (!this.hostId) {
        this.hostId = playerId;
      }
      return { ok: true };
    }

    if (this.players.size >= MAX_PLAYERS) {
      return { ok: false, error: '房間人數已滿（上限 12 人）' };
    }

    const isMidGame =
      this.phase === 'LOADING' || this.phase === 'PLAYING' || this.phase === 'REVEAL';

    this.players.set(playerId, {
      id: playerId,
      nickname,
      connected: true,
      ready: false,
      status: isMidGame ? 'spectating' : 'active',
      score: 0,
      answeredCurrentRound: false,
      correctCurrentRound: false,
      lastAnswerMs: null,
      lastPointsEarned: 0,
      isFirstCorrect: false,
    });

    if (!this.hostId) {
      this.hostId = playerId;
    }

    return { ok: true };
  }

  disconnectPlayer(playerId: string, now: number): { earlyRevealAt?: number } {
    const player = this.players.get(playerId);
    if (!player) return {};

    if (this.phase === 'LOBBY') {
      this.players.delete(playerId);
    } else {
      player.connected = false;
    }

    if (this.hostId === playerId) {
      const nextHost = Array.from(this.players.values()).find((p) => p.connected);
      this.hostId = nextHost?.id ?? null;
    }

    if (this.phase === 'PLAYING') {
      return this.checkEarlyReveal(now);
    }
    return {};
  }

  setReady(playerId: string, ready: boolean): void {
    const player = this.players.get(playerId);
    if (!player || this.phase !== 'LOBBY') return;
    player.ready = ready;
  }

  updateSettings(playerId: string, patch: Partial<RoomSettings>): void {
    if (playerId !== this.hostId || this.phase !== 'LOBBY') return;
    const nextLangs = patch.languages?.length ? patch.languages : this.settings.languages;
    const minFloor = Math.min(...nextLangs.map((l) => LANGUAGE_YEAR_FLOOR[l] ?? 1990));

    const touchedDifficulty =
      patch.difficultyPreset !== undefined ||
      patch.breadth !== undefined ||
      patch.depth !== undefined ||
      patch.difficultyFilter !== undefined;

    let diffPatch: Partial<RoomSettings> = {};
    if (touchedDifficulty) {
      const resolved = resolveDifficulty({
        difficultyPreset: patch.difficultyPreset,
        breadth:
          patch.breadth !== undefined
            ? patch.breadth
            : patch.depth !== undefined
              ? this.settings.breadth
              : undefined,
        depth:
          patch.depth !== undefined
            ? patch.depth
            : patch.breadth !== undefined
              ? this.settings.depth
              : undefined,
        difficultyFilter: patch.difficultyFilter,
      });
      diffPatch = {
        difficultyPreset: resolved.preset,
        breadth: resolved.breadth,
        depth: resolved.depth,
      };
    }

    this.settings = {
      ...this.settings,
      ...patch,
      ...diffPatch,
      languages: nextLangs,
      yearMin: Math.max(minFloor, patch.yearMin ?? this.settings.yearMin),
      yearMax: Math.min(2026, patch.yearMax ?? this.settings.yearMax),
    };
  }

  private buildChoices(answer: Song, pool: Song[], rng: () => number): ChoiceOption[] {
    if (this.settings.answerMode === 'typing') return [];
    const count = this.settings.optionCount;

    if (this.settings.answerMode === 'work') {
      const ordered = orderDistractorCandidates(answer, pool, this.settings.smartDistractors, rng);
      const ansWork = answer.workTitleZh ?? answer.titleJa;
      const seen = new Set<string>([ansWork]);
      const distractors: ChoiceOption[] = [];
      for (const c of ordered) {
        if (!c.workTitleZh || seen.has(c.workTitleZh)) continue;
        seen.add(c.workTitleZh);
        distractors.push({
          value: c.workTitleZh,
          label: c.workTitleZh,
          sublabel: c.workTitleJa ?? undefined,
        });
        if (distractors.length >= count - 1) break;
      }
      return shuffle(
        [
          { value: ansWork, label: ansWork, sublabel: answer.workTitleJa ?? undefined },
          ...distractors,
        ],
        rng
      );
    }

    const allowSameArtist =
      this.settings.scopeType === 'artist' && this.settings.artistDistractorMode === 'artist_only';
    const pickedDistractors = sampleSmartDistractors(
      answer,
      pool,
      count - 1,
      this.settings.smartDistractors,
      rng,
      { allowSameArtist }
    );
    const distractors: ChoiceOption[] = pickedDistractors.map((c) => ({
      value: c.id,
      label: c.titleJa,
      sublabel: c.titleZh ? `${c.titleZh} · ${c.artistJa}` : c.artistJa,
    }));
    return shuffle(
      [
        {
          value: answer.id,
          label: answer.titleJa,
          sublabel: answer.titleZh ? `${answer.titleZh} · ${answer.artistJa}` : answer.artistJa,
        },
        ...distractors,
      ],
      rng
    );
  }

  startGame(
    playerId: string,
    catalog: Song[],
    now: number
  ): { ok: true; nextAlarmAt: number } | { ok: false; error: string } {
    if (playerId !== this.hostId) {
      return { ok: false, error: '只有房主可以開始遊戲' };
    }
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: '遊戲已經開始' };
    }

    const activeLangs: SongLanguage[] = this.settings.languages?.length ? this.settings.languages : ['ja'];
    const baseScope = buildBaseScopePool(catalog, this.settings);
    const filtered = filterAndWeightPool(baseScope, this.settings, catalog);
    const eligible = filtered.eligible;
    const distractorPool = filtered.distractorPool;

    if (this.settings.answerMode === 'work') {
      const distinctWorks = new Set(distractorPool.map((s) => s.workTitleZh).filter(Boolean));
      if (distinctWorks.size < this.settings.optionCount) {
        return {
          ok: false,
          error: `目前題池僅有 ${distinctWorks.size} 部作品，不足以開始「猜作品名」`,
        };
      }
    }

    if (eligible.length < 1) {
      return {
        ok: false,
        error: '目前篩選條件沒有符合的歌曲，請放寬分類、年代或闊度／深度範圍',
      };
    }

    const minDistractors =
      this.settings.answerMode === 'typing' ? 1 : this.settings.optionCount;
    if (distractorPool.length < minDistractors) {
      return {
        ok: false,
        error: `目前篩選條件僅有 ${distractorPool.length} 首歌，請放寬分類或年代範圍`,
      };
    }

    const targetCount = Math.min(this.settings.questionCount, eligible.length);
    this.gameCounter += 1;
    const rng = createSeededRng(`${this.rngSeed}-g${this.gameCounter}`);
    const picked = pickSongsWithCooldown({
      eligible,
      targetCount,
      scopeType: this.settings.scopeType,
      activeLangs,
      categories: this.settings.categories,
      cooldownState: this.cooldownState,
      rng,
      weightsById: filtered.weightsById,
    });

    this.rounds = picked.map((song) => ({
      song,
      startOffset: pickSmartStartOffset(
        this.settings.clipPosition,
        this.settings.clipDurationSec,
        rng,
        false
      ),
      options: this.buildChoices(song, distractorPool, rng),
    }));

    this.history = [];
    this.reveal = null;
    for (const p of this.players.values()) {
      p.score = 0;
      p.status = 'active';
      p.answeredCurrentRound = false;
      p.correctCurrentRound = false;
      p.lastAnswerMs = null;
      p.lastPointsEarned = 0;
      p.isFirstCorrect = false;
    }

    this.currentRoundIndex = 0;
    this.enterLoading(now);
    return { ok: true, nextAlarmAt: this.nextAlarmAt! };
  }

  private enterLoading(now: number) {
    this.phase = 'LOADING';
    this.reveal = null;
    this.firstCorrectClaimed = false;
    const round = this.rounds[this.currentRoundIndex];
    if (round) {
      this.cooldownState = recordPlayedSongs(this.cooldownState, [round.song.id]);
    }
    for (const p of this.players.values()) {
      if (p.connected) {
        p.status = 'active';
      }
      p.answeredCurrentRound = false;
      p.correctCurrentRound = false;
      p.lastAnswerMs = null;
      p.lastPointsEarned = 0;
      p.isFirstCorrect = false;
    }
    this.roundStartAt = now + LOADING_MS;
    this.roundEndAt = this.roundStartAt + this.settings.timeLimitSec * 1000;
    this.nextAlarmAt = this.roundStartAt;
  }

  private enterPlaying(now: number) {
    this.phase = 'PLAYING';
    this.roundStartAt = now;
    this.roundEndAt = now + this.settings.timeLimitSec * 1000;
    this.nextAlarmAt = this.roundEndAt;
  }

  private enterReveal(now: number) {
    const round = this.rounds[this.currentRoundIndex];
    if (!round) return;
    this.phase = 'REVEAL';
    this.history.push(round.song);
    this.reveal = {
      roundIndex: this.currentRoundIndex,
      song: round.song,
      playerResults: Array.from(this.players.values())
        .filter((p) => p.status === 'active')
        .map((p) => ({
          playerId: p.id,
          nickname: p.nickname,
          correct: p.correctCurrentRound,
          answerMs: p.lastAnswerMs,
          pointsEarned: p.lastPointsEarned,
          isFirstCorrect: p.isFirstCorrect,
        }))
        .sort((a, b) => b.pointsEarned - a.pointsEarned),
    };
    this.nextAlarmAt = now + REVEAL_MS;
  }

  private checkEarlyReveal(now: number): { earlyRevealAt?: number } {
    const activeConnected = Array.from(this.players.values()).filter(
      (p) => p.connected && p.status === 'active'
    );
    if (activeConnected.length === 0) return {};

    const allDone = activeConnected.every((p) =>
      this.settings.answerMode === 'typing' ? p.correctCurrentRound : p.answeredCurrentRound
    );
    if (!allDone) return {};

    const earlyAt = Math.min(this.roundEndAt, now + EARLY_REVEAL_GRACE_MS);
    this.nextAlarmAt = earlyAt;
    return { earlyRevealAt: earlyAt };
  }

  submitAnswer(playerId: string, value: string, now: number): SubmitAnswerResult {
    if (this.phase !== 'PLAYING') {
      return { correct: false, locked: true, pointsEarned: 0, message: '目前非作答階段' };
    }
    const player = this.players.get(playerId);
    if (!player || player.status !== 'active') {
      return { correct: false, locked: true, pointsEarned: 0, message: '本題觀戰中，下一題將自動加入' };
    }
    if (player.answeredCurrentRound && this.settings.answerMode !== 'typing') {
      return { correct: player.correctCurrentRound, locked: true, pointsEarned: 0 };
    }
    if (player.correctCurrentRound) {
      return { correct: true, locked: true, pointsEarned: 0 };
    }

    const expected = this.getCurrentAnswerValue();
    const isCorrect = Boolean(expected && value === expected);
    const elapsedMs = Math.max(0, now - this.roundStartAt);
    const limitMs = this.settings.timeLimitSec * 1000;

    if (isCorrect) {
      const isFirst = !this.firstCorrectClaimed;
      this.firstCorrectClaimed = true;
      const pts = calculateMultiplayerScore(elapsedMs, limitMs, isFirst);
      player.answeredCurrentRound = true;
      player.correctCurrentRound = true;
      player.lastAnswerMs = elapsedMs;
      player.lastPointsEarned = pts;
      player.isFirstCorrect = isFirst;
      player.score += pts;

      const { earlyRevealAt } = this.checkEarlyReveal(now);
      return { correct: true, locked: true, pointsEarned: pts, earlyRevealAt };
    }

    if (this.settings.answerMode === 'typing') {
      return {
        correct: false,
        locked: false,
        pointsEarned: 0,
        message: '不對喔，再聽看看！',
      };
    }

    player.answeredCurrentRound = true;
    player.correctCurrentRound = false;
    player.lastAnswerMs = elapsedMs;
    player.lastPointsEarned = 0;

    const { earlyRevealAt } = this.checkEarlyReveal(now);
    return { correct: false, locked: true, pointsEarned: 0, earlyRevealAt };
  }

  hostNextRound(playerId: string, now: number): { nextAlarmAt: number | null } {
    if (playerId !== this.hostId || this.phase !== 'REVEAL') {
      return { nextAlarmAt: this.nextAlarmAt };
    }
    this.advanceFromReveal(now);
    return { nextAlarmAt: this.nextAlarmAt };
  }

  private advanceFromReveal(now: number) {
    if (this.currentRoundIndex + 1 >= this.rounds.length) {
      this.phase = 'FINISHED';
      this.nextAlarmAt = null;
      return;
    }
    this.currentRoundIndex += 1;
    this.enterLoading(now);
  }

  onAlarm(now: number): { nextAlarmAt: number | null } {
    if (this.phase === 'LOADING') {
      this.enterPlaying(now);
    } else if (this.phase === 'PLAYING') {
      this.enterReveal(now);
    } else if (this.phase === 'REVEAL') {
      this.advanceFromReveal(now);
    }
    return { nextAlarmAt: this.nextAlarmAt };
  }

  returnToLobby(playerId: string): void {
    if (playerId !== this.hostId || this.phase !== 'FINISHED') return;
    this.phase = 'LOBBY';
    this.rounds = [];
    this.currentRoundIndex = -1;
    this.reveal = null;
    this.nextAlarmAt = null;
    for (const p of this.players.values()) {
      p.ready = false;
      p.status = 'active';
      p.score = 0;
      p.answeredCurrentRound = false;
      p.correctCurrentRound = false;
      p.lastAnswerMs = null;
      p.lastPointsEarned = 0;
      p.isFirstCorrect = false;
    }
  }

  getPublicSnapshot(now: number): RoomPublicState {
    const round = this.rounds[this.currentRoundIndex];
    const currentRound: PublicRoundPrompt | null =
      round && (this.phase === 'LOADING' || this.phase === 'PLAYING')
        ? {
            roundIndex: this.currentRoundIndex,
            totalRounds: this.rounds.length,
            previewUrl: round.song.previewUrl,
            itunesTrackId: round.song.itunesTrackId,
            startOffset: round.startOffset,
            clipDurationSec: this.settings.clipDurationSec,
            answerMode: this.settings.answerMode,
            options: round.options,
            roundStartAt: this.roundStartAt,
            roundEndAt: this.roundEndAt,
          }
        : null;

    const hideScores = this.phase === 'PLAYING';
    const players = Array.from(this.players.values())
      .map((p) =>
        hideScores
          ? {
              ...p,
              score: p.score - p.lastPointsEarned,
              correctCurrentRound: false,
              lastPointsEarned: 0,
              isFirstCorrect: false,
            }
          : p
      )
      .sort((a, b) => b.score - a.score);

    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      settings: this.settings,
      players,
      currentRound,
      reveal: this.reveal,
      history: this.history,
      roomPlayedCount: Object.keys(this.cooldownState.lastPlayedSeq).length,
      serverNow: now,
    };
  }
}
