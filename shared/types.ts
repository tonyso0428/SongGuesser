export type SongCategory =
  | 'jpop'
  | 'anime'
  | 'drama'
  | 'band'
  | 'vocaloid'
  | 'vtuber_utaite'
  | 'citypop';

export const CATEGORY_LABELS: Record<SongCategory, string> = {
  jpop: 'J-Pop 熱門流行',
  anime: '動畫 OP / ED',
  drama: '日劇・日影主題曲',
  band: '日本樂團 / 搖滾',
  vocaloid: 'Vocaloid / ボカロ',
  vtuber_utaite: 'VTuber / 唱見',
  citypop: 'City Pop (1990+)',
};

export const ALL_CATEGORIES: SongCategory[] = [
  'jpop',
  'anime',
  'drama',
  'band',
  'vocaloid',
  'vtuber_utaite',
  'citypop',
];

export type WorkType = 'anime' | 'drama' | 'movie' | null;

export type VocalType =
  | 'female_solo'
  | 'male_solo'
  | 'band_female'
  | 'band_male'
  | 'duo_group'
  | 'vocaloid'
  | 'vtuber_utaite';

export interface Song {
  id: string;
  itunesTrackId: number;
  titleJa: string;
  titleZh: string | null;
  titleRomaji: string;
  aliases: string[];
  artistJa: string;
  artistZh: string | null;
  artistRomaji: string;
  year: number;
  categories: SongCategory[];
  vocalType?: VocalType;
  workTitleZh: string | null;
  workTitleJa: string | null;
  workType: WorkType;
  previewUrl: string;
  artworkUrl: string;
  appleMusicUrl: string;
  difficulty: 1 | 2 | 3;
}

export type AnswerMode = 'choice' | 'typing' | 'work';
export type ClipPosition = 'random' | 'chorus';
export type OptionCount = 4 | 6 | 9;
export type ArtistDistractorMode = 'artist_only' | 'normal';

export interface SingleGameSettings {
  scopeType: 'categories' | 'artist';
  categories: SongCategory[];
  artists: string[];
  artistDistractorMode: ArtistDistractorMode;
  yearMin: number;
  yearMax: number;
  questionCount: 10 | 20 | 25 | 30;
  answerMode: AnswerMode;
  clipPosition: ClipPosition;
  clipDurationSec: 5 | 3 | 1 | 0.5;
  optionCount: OptionCount;
  timeLimitSec: 0 | 10 | 15 | 20 | 30;
  smartDistractors: boolean;
}

export interface RoomSettings {
  scopeType: 'categories' | 'artist';
  categories: SongCategory[];
  artists: string[];
  artistDistractorMode: ArtistDistractorMode;
  yearMin: number;
  yearMax: number;
  questionCount: 5 | 10 | 15 | 20 | 25 | 30;
  answerMode: AnswerMode;
  optionCount: 4 | 6;
  clipPosition: ClipPosition;
  clipDurationSec: 0.5 | 1 | 3 | 5 | 8;
  timeLimitSec: 15 | 20 | 30;
  smartDistractors: boolean;
}

export type RoundPhase = 'LOBBY' | 'LOADING' | 'PLAYING' | 'REVEAL' | 'FINISHED';
export type PlayerStatus = 'active' | 'spectating';

export interface RoomPlayer {
  id: string;
  nickname: string;
  connected: boolean;
  ready: boolean;
  status: PlayerStatus;
  score: number;
  answeredCurrentRound: boolean;
  correctCurrentRound: boolean;
  lastAnswerMs: number | null;
  lastPointsEarned: number;
  isFirstCorrect: boolean;
}

export interface ChoiceOption {
  value: string; // song.id for choice mode, workTitleZh for work mode
  label: string;
  sublabel?: string;
}

export interface PublicRoundPrompt {
  roundIndex: number;
  totalRounds: number;
  previewUrl: string;
  itunesTrackId: number;
  startOffset: number;
  clipDurationSec: number;
  answerMode: AnswerMode;
  options: ChoiceOption[];
  roundStartAt: number;
  roundEndAt: number;
}

export interface RoundRevealData {
  roundIndex: number;
  song: Song;
  playerResults: Array<{
    playerId: string;
    nickname: string;
    correct: boolean;
    answerMs: number | null;
    pointsEarned: number;
    isFirstCorrect: boolean;
  }>;
}

export interface RoomPublicState {
  code: string;
  phase: RoundPhase;
  hostId: string | null;
  settings: RoomSettings;
  players: RoomPlayer[];
  currentRound: PublicRoundPrompt | null;
  reveal: RoundRevealData | null;
  history: Song[];
  serverNow: number;
}

export type ClientMessage =
  | { type: 'join'; playerId: string; nickname: string }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'update_settings'; settings: Partial<RoomSettings> }
  | { type: 'start_game' }
  | { type: 'submit_answer'; value: string }
  | { type: 'next_round' }
  | { type: 'return_to_lobby' }
  | { type: 'ping'; clientTime: number };

export type ServerMessage =
  | { type: 'state'; state: RoomPublicState }
  | { type: 'answer_feedback'; correct: boolean; locked: boolean; pointsEarned: number; message?: string }
  | { type: 'error'; message: string }
  | { type: 'pong'; clientTime: number; serverTime: number };
