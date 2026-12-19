import { createCooldownState, type CooldownState } from '../../shared/cooldown';

const KEYS = {
  nickname: 'jp_song_guesser_nickname',
  bestScore: 'jp_song_guesser_best_score',
  dailyPrefix: 'jp_song_guesser_daily_',
  playerId: 'jp_song_guesser_player_id',
  cooldown: 'jp_song_guesser_cooldown_v1',
  theme: 'jp_song_guesser_theme_v1',
};

export interface DailyCompletionRecord {
  dateKey: string;
  score: number;
  correct: number;
  total: number;
}

export function getSavedNickname(): string {
  try {
    return localStorage.getItem(KEYS.nickname) ?? '';
  } catch {
    return '';
  }
}

export function saveNickname(name: string): void {
  try {
    localStorage.setItem(KEYS.nickname, name.trim());
  } catch {
    // ignore storage errors
  }
}

export function getPersonalBest(): number {
  try {
    const raw = localStorage.getItem(KEYS.bestScore);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

export function savePersonalBest(score: number): boolean {
  const prev = getPersonalBest();
  if (score > prev) {
    try {
      localStorage.setItem(KEYS.bestScore, String(score));
    } catch {
      // ignore
    }
    return true;
  }
  return false;
}

export function getDailyCompletion(dateKey: string): DailyCompletionRecord | null {
  try {
    const raw = localStorage.getItem(KEYS.dailyPrefix + dateKey);
    return raw ? (JSON.parse(raw) as DailyCompletionRecord) : null;
  } catch {
    return null;
  }
}

export function saveDailyCompletion(record: DailyCompletionRecord): void {
  try {
    localStorage.setItem(KEYS.dailyPrefix + record.dateKey, JSON.stringify(record));
  } catch {
    // ignore
  }
}

export function getOrCreateSessionPlayerId(): string {
  try {
    const existing = sessionStorage.getItem(KEYS.playerId);
    if (existing) return existing;
    const generated = `p-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    sessionStorage.setItem(KEYS.playerId, generated);
    return generated;
  } catch {
    return `p-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getSingleCooldownState(): CooldownState {
  try {
    const raw = localStorage.getItem(KEYS.cooldown);
    if (!raw) return createCooldownState();
    const parsed = JSON.parse(raw) as Partial<CooldownState>;
    if (typeof parsed.seq === 'number' && parsed.lastPlayedSeq && typeof parsed.lastPlayedSeq === 'object') {
      return {
        seq: parsed.seq,
        lastPlayedSeq: { ...parsed.lastPlayedSeq },
      };
    }
    return createCooldownState();
  } catch {
    return createCooldownState();
  }
}

export function saveSingleCooldownState(state: CooldownState): void {
  try {
    localStorage.setItem(KEYS.cooldown, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export type ThemeMode = 'dark' | 'light';

export function getSavedTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(KEYS.theme);
    return raw === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // ignore
  }
}
