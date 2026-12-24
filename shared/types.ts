export type SongLanguage = 'ja' | 'yue' | 'zh' | 'en';

export const ALL_LANGUAGES: SongLanguage[] = ['ja', 'yue', 'zh', 'en'];

export const LANGUAGE_LABELS: Record<SongLanguage, string> = {
  ja: '日語',
  yue: '粵語',
  zh: '華語',
  en: '英文',
};

export const LANGUAGE_YEAR_FLOOR: Record<SongLanguage, number> = {
  ja: 1990,
  yue: 1975,
  zh: 1980,
  en: 1970,
};

export type SongCategory =
  // Japanese
  | 'jpop'
  | 'anime'
  | 'drama'
  | 'band'
  | 'vocaloid'
  | 'vtuber_utaite'
  | 'citypop'
  // Cantonese
  | 'canto_classic'
  | 'canto_ktv'
  | 'canto_band'
  | 'canto_ost'
  | 'canto_new'
  // Mandarin
  | 'mando_classic'
  | 'mando_ktv'
  | 'mando_band'
  | 'mando_ost'
  | 'mando_new'
  // English
  | 'en_classic'
  | 'en_pop'
  | 'en_rock'
  | 'en_rnb_hiphop'
  | 'en_edm'
  | 'en_ost';

export const CATEGORY_LABELS: Record<SongCategory, string> = {
  // Japanese
  jpop: 'J-Pop 熱門流行',
  anime: '動畫 OP / ED',
  drama: '日劇・日影主題曲',
  band: '日本樂團 / 搖滾',
  vocaloid: 'Vocaloid / ボカロ',
  vtuber_utaite: 'VTuber / 唱見',
  citypop: 'City Pop (1990+)',
  // Cantonese
  canto_classic: '80–90s 粵語殿堂',
  canto_ktv: '千禧粵語 K 歌',
  canto_band: '香港樂隊 / 組合',
  canto_ost: '港劇・港片 OST',
  canto_new: '新生代粵語 (2020+)',
  // Mandarin
  mando_classic: '經典華語 (80–90s)',
  mando_ktv: '千禧華語 K 歌',
  mando_band: '華語樂團 / 獨立',
  mando_ost: '偶像劇・電影 OST',
  mando_new: '華語串流新世代',
  // English
  en_classic: '70–90s 西洋經典',
  en_pop: '千禧＆當代流行',
  en_rock: '搖滾 / 樂團 / 另類',
  en_rnb_hiphop: 'R&B / 嘻哈 / 饒舌',
  en_edm: '電音 / 舞曲 / 夜店',
  en_ost: '好萊塢・迪士尼 OST',
};

export const CATEGORIES_BY_LANGUAGE: Record<SongLanguage, SongCategory[]> = {
  ja: ['jpop', 'anime', 'drama', 'band', 'vocaloid', 'vtuber_utaite', 'citypop'],
  yue: ['canto_classic', 'canto_ktv', 'canto_band', 'canto_ost', 'canto_new'],
  zh: ['mando_classic', 'mando_ktv', 'mando_band', 'mando_ost', 'mando_new'],
  en: ['en_classic', 'en_pop', 'en_rock', 'en_rnb_hiphop', 'en_edm', 'en_ost'],
};

export const ALL_CATEGORIES: SongCategory[] = [
  ...CATEGORIES_BY_LANGUAGE.ja,
  ...CATEGORIES_BY_LANGUAGE.yue,
  ...CATEGORIES_BY_LANGUAGE.zh,
  ...CATEGORIES_BY_LANGUAGE.en,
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
  language?: SongLanguage;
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
  workOnly?: boolean; // Exclusive to 'work' (猜作品名) mode; excluded from normal song guessing
  workTitleZh: string | null;
  workTitleJa: string | null;
  workType: WorkType;
  previewUrl: string;
  artworkUrl: string;
  appleMusicUrl: string;
  difficulty: 1 | 2 | 3;
  artistRank?: number;
  songRank?: number;
  leadArtists?: string[];
}

export interface CatalogLanguageSummary {
  language: SongLanguage;
  file: string;
  totalSongs: number;
  artistCount: number;
  yearMin: number;
  yearMax: number;
  categoryCounts: Partial<Record<SongCategory, number>>;
}

export interface CatalogIndex {
  generatedAt: string;
  totalSongs: number;
  languages: CatalogLanguageSummary[];
}

export type AnswerMode = 'choice' | 'typing' | 'work';
export type ClipPosition = 'random' | 'chorus';
export type OptionCount = 4 | 6 | 9;
export type ArtistDistractorMode = 'artist_only' | 'normal';
export type DifficultyFilter = 'all' | 'easy' | 'normal' | 'hard';
export type DifficultyPreset =
  | 'easy'
  | 'normal'
  | 'hard'
  | 'hard_breadth'
  | 'hard_depth'
  | 'extreme'
  | 'hell'
  | 'custom';

export function matchesDifficultyFilter(song: Song, filter?: DifficultyFilter): boolean {
  if (!filter || filter === 'all') return true;
  if (filter === 'easy') return song.difficulty === 1;
  if (filter === 'normal') return song.difficulty <= 2;
  if (filter === 'hard') return song.difficulty === 3;
  return true;
}

export interface SingleGameSettings {
  languages: SongLanguage[];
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
  difficultyFilter?: DifficultyFilter;
  difficultyPreset?: DifficultyPreset;
  breadth?: number;
  depth?: number;
}

export interface RoomSettings {
  languages: SongLanguage[];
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
  difficultyFilter?: DifficultyFilter;
  difficultyPreset?: DifficultyPreset;
  breadth?: number;
  depth?: number;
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
  roomPlayedCount?: number;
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
