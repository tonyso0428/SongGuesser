import {
  ALL_LANGUAGES,
  CATEGORIES_BY_LANGUAGE,
  type AnswerMode,
  type SongCategory,
  type SongLanguage,
} from '../../shared/types';
import { LangFlag } from './LangFlag';

export interface PresetRulePatch {
  languages: SongLanguage[];
  scopeType: 'categories' | 'artist';
  categories: SongCategory[];
  artists: string[];
  yearMin: number;
  yearMax: number;
  answerMode: AnswerMode;
  clipDurationSec: 0.5 | 1 | 3 | 5;
  timeLimitSec?: number;
}

export interface QuickPlayPreset {
  id: string;
  emoji?: string;
  flagLang?: SongLanguage;
  title: string;
  desc: string;
  tag: string;
  patch: PresetRulePatch;
}

const ALL_CATS: SongCategory[] = [
  ...CATEGORIES_BY_LANGUAGE.ja,
  ...CATEGORIES_BY_LANGUAGE.yue,
  ...CATEGORIES_BY_LANGUAGE.zh,
  ...CATEGORIES_BY_LANGUAGE.en,
];

export const QUICK_PLAY_PRESETS: QuickPlayPreset[] = [
  {
    id: 'all_mix',
    emoji: '🌍',
    title: '四語金曲大亂鬥',
    desc: '日・粵・華・英平衡混抽',
    tag: '人氣首選',
    patch: {
      languages: [...ALL_LANGUAGES],
      scopeType: 'categories',
      categories: [...ALL_CATS],
      artists: [],
      yearMin: 1970,
      yearMax: 2026,
      answerMode: 'choice',
      clipDurationSec: 3,
    },
  },
  {
    id: 'ja_hits',
    flagLang: 'ja',
    title: '日語金曲精選',
    desc: 'J-Pop・動漫・樂團・ボカロ',
    tag: '1990+',
    patch: {
      languages: ['ja'],
      scopeType: 'categories',
      categories: [...CATEGORIES_BY_LANGUAGE.ja],
      artists: [],
      yearMin: 1990,
      yearMax: 2026,
      answerMode: 'choice',
      clipDurationSec: 3,
    },
  },
  {
    id: 'yue_ktv',
    flagLang: 'yue',
    title: '粵語殿堂 K 歌',
    desc: '80s 經典到新生代香港樂壇',
    tag: '1975+',
    patch: {
      languages: ['yue'],
      scopeType: 'categories',
      categories: [...CATEGORIES_BY_LANGUAGE.yue],
      artists: [],
      yearMin: 1975,
      yearMax: 2026,
      answerMode: 'choice',
      clipDurationSec: 3,
    },
  },
  {
    id: 'zh_hits',
    flagLang: 'zh',
    title: '華語必唱金曲',
    desc: '經典華語・千禧 K 歌・樂團',
    tag: '1980+',
    patch: {
      languages: ['zh'],
      scopeType: 'categories',
      categories: [...CATEGORIES_BY_LANGUAGE.zh],
      artists: [],
      yearMin: 1980,
      yearMax: 2026,
      answerMode: 'choice',
      clipDurationSec: 3,
    },
  },
  {
    id: 'en_pop',
    flagLang: 'en',
    title: '西洋流行＆經典',
    desc: '70s 殿堂・歐美流行・搖滾・電音',
    tag: '1970+',
    patch: {
      languages: ['en'],
      scopeType: 'categories',
      categories: [...CATEGORIES_BY_LANGUAGE.en],
      artists: [],
      yearMin: 1970,
      yearMax: 2026,
      answerMode: 'choice',
      clipDurationSec: 3,
    },
  },
  {
    id: 'ost_work',
    emoji: '🎬',
    title: '猜動漫／劇名／電影',
    desc: '聽主題曲與經典配樂猜作品名',
    tag: '含專屬配樂',
    patch: {
      languages: [...ALL_LANGUAGES],
      scopeType: 'categories',
      categories: [...ALL_CATS],
      artists: [],
      yearMin: 1970,
      yearMax: 2026,
      answerMode: 'work',
      clipDurationSec: 3,
    },
  },
  {
    id: 'hell_mode',
    emoji: '🔥',
    title: '0.5 秒地獄挑戰',
    desc: '極限前奏搶答 · 答對雙倍積分',
    tag: '×2 積分',
    patch: {
      languages: [...ALL_LANGUAGES],
      scopeType: 'categories',
      categories: [...ALL_CATS],
      artists: [],
      yearMin: 1970,
      yearMax: 2026,
      answerMode: 'choice',
      clipDurationSec: 0.5,
      timeLimitSec: 15,
    },
  },
];

interface QuickPlayPresetsProps {
  activePresetId: string | null;
  disabled?: boolean;
  onSelectPreset: (preset: QuickPlayPreset) => void;
}

export function QuickPlayPresets({
  activePresetId,
  disabled,
  onSelectPreset,
}: QuickPlayPresetsProps) {
  return (
    <div className="preset-grid" role="list" aria-label="快速開局主題">
      {QUICK_PLAY_PRESETS.map((preset) => {
        const isActive = activePresetId === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            disabled={disabled}
            className={`preset-card ${isActive ? 'active' : ''}`}
            onClick={() => onSelectPreset(preset)}
          >
            <div className="preset-top">
              <span className="preset-emoji" aria-hidden="true">
                {preset.flagLang ? <LangFlag lang={preset.flagLang} size="lg" /> : preset.emoji}
              </span>
              <span className="preset-tag">{isActive ? '已套用' : preset.tag}</span>
            </div>
            <div className="preset-title">{preset.title}</div>
            <div className="preset-desc">{preset.desc}</div>
          </button>
        );
      })}
    </div>
  );
}
