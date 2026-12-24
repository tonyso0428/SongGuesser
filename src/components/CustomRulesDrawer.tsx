import { useEffect, useMemo, useState } from 'react';
import {
  ALL_LANGUAGES,
  CATEGORIES_BY_LANGUAGE,
  CATEGORY_LABELS,
  LANGUAGE_LABELS,
  LANGUAGE_YEAR_FLOOR,
  type AnswerMode,
  type ArtistDistractorMode,
  type CatalogIndex,
  type ClipPosition,
  type DifficultyFilter,
  type DifficultyPreset,
  type Song,
  type SongCategory,
  type SongLanguage,
} from '../../shared/types';
import {
  ALL_PRESET_ORDER,
  DIFFICULTY_PRESETS,
  resolveDifficulty,
} from '../../shared/difficulty';
import type { ArtistPack } from '../hooks/useCatalog';
import { LangFlag } from './LangFlag';

export interface SharedRuleValues {
  languages: SongLanguage[];
  scopeType: 'categories' | 'artist';
  categories: SongCategory[];
  artists: string[];
  artistDistractorMode: ArtistDistractorMode;
  yearMin: number;
  yearMax: number;
  questionCount: number;
  answerMode: AnswerMode;
  optionCount: number;
  clipPosition: ClipPosition;
  clipDurationSec: number;
  timeLimitSec: number;
  smartDistractors: boolean;
  difficultyFilter?: DifficultyFilter;
  difficultyPreset?: DifficultyPreset;
  breadth?: number;
  depth?: number;
}

interface CustomRulesDrawerProps {
  mode: 'single' | 'multi';
  settings: SharedRuleValues;
  songs: Song[];
  catalogIndex: CatalogIndex | null;
  eligibleCount: number;
  unlockedArtistCount: number;
  totalScopeArtistCount: number;
  disabled?: boolean;
  onPatch: (patch: Partial<SharedRuleValues>) => void;
}

const ANSWER_MODE_LABELS: Record<AnswerMode, string> = {
  choice: '選擇題',
  typing: '手打歌名',
  work: '猜作品名',
};

export function CustomRulesDrawer({
  mode,
  settings,
  songs,
  catalogIndex,
  eligibleCount,
  unlockedArtistCount,
  totalScopeArtistCount,
  disabled,
  onPatch,
}: CustomRulesDrawerProps) {
  const [open, setOpen] = useState(false);
  const [artistQuery, setArtistQuery] = useState('');
  const resolvedDiff = useMemo(() => resolveDifficulty(settings), [
    settings.difficultyPreset,
    settings.breadth,
    settings.depth,
    settings.difficultyFilter,
  ]);
  const difficultySummaryLabel =
    resolvedDiff.preset === 'custom'
      ? `🎛️ 自訂 闊${resolvedDiff.breadth}·深${resolvedDiff.depth}`
      : DIFFICULTY_PRESETS[resolvedDiff.preset].label;

  const patchBreadthDepth = (nextBreadth: number, nextDepth: number) => {
    if (disabled) return;
    const clampedB = Math.max(0, Math.min(100, Math.round(Number.isFinite(nextBreadth) ? nextBreadth : 0)));
    const clampedD = Math.max(0, Math.min(100, Math.round(Number.isFinite(nextDepth) ? nextDepth : 0)));
    const next = resolveDifficulty({ breadth: clampedB, depth: clampedD });
    onPatch({
      difficultyPreset: next.preset,
      breadth: next.breadth,
      depth: next.depth,
    });
  };

  const activeLangs: SongLanguage[] = settings.languages?.length ? settings.languages : ['ja'];
  const [activeCatLangTab, setActiveCatLangTab] = useState<SongLanguage>(activeLangs[0] ?? 'ja');

  useEffect(() => {
    if (!activeLangs.includes(activeCatLangTab)) {
      setActiveCatLangTab(activeLangs[0] ?? 'ja');
    }
  }, [activeLangs, activeCatLangTab]);

  const minYearFloor = useMemo(
    () => Math.min(...activeLangs.map((l) => LANGUAGE_YEAR_FLOOR[l] ?? 1990)),
    [activeLangs]
  );

  const dynamicArtists = useMemo(() => {
    if (!open || settings.scopeType !== 'artist') return [];
    const map = new Map<string, ArtistPack>();
    const effectiveMin = Math.max(minYearFloor, settings.yearMin);
    for (const s of songs) {
      if (!activeLangs.includes(s.language ?? 'ja')) continue;
      if (s.year < effectiveMin || s.year > settings.yearMax) continue;
      if (settings.answerMode === 'work') {
        if (!s.workTitleZh) continue;
      } else if (s.workOnly) {
        continue;
      }
      const cur = map.get(s.artistJa) ?? { artistJa: s.artistJa, artistZh: s.artistZh, count: 0 };
      cur.count += 1;
      map.set(s.artistJa, cur);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.artistJa.localeCompare(b.artistJa)
    );
  }, [open, settings.scopeType, songs, activeLangs, minYearFloor, settings.yearMin, settings.yearMax, settings.answerMode]);

  const filteredArtists = useMemo(() => {
    const q = artistQuery.trim().toLowerCase();
    if (!q) return dynamicArtists;
    return dynamicArtists.filter(
      (a) =>
        a.artistJa.toLowerCase().includes(q) ||
        (a.artistZh?.toLowerCase().includes(q) ?? false)
    );
  }, [dynamicArtists, artistQuery]);

  const toggleLanguage = (lang: SongLanguage) => {
    if (disabled) return;
    const exists = activeLangs.includes(lang);
    let nextLangs: SongLanguage[];
    let nextCats = [...settings.categories];

    if (exists) {
      if (activeLangs.length <= 1) return;
      nextLangs = activeLangs.filter((l) => l !== lang);
      const removed = new Set(CATEGORIES_BY_LANGUAGE[lang] ?? []);
      nextCats = nextCats.filter((c) => !removed.has(c));
    } else {
      nextLangs = [...activeLangs, lang];
      nextCats = Array.from(new Set([...nextCats, ...(CATEGORIES_BY_LANGUAGE[lang] ?? [])]));
      setActiveCatLangTab(lang);
    }

    const nextFloor = Math.min(...nextLangs.map((l) => LANGUAGE_YEAR_FLOOR[l] ?? 1990));
    onPatch({
      languages: nextLangs,
      categories: nextCats,
      yearMin: Math.max(nextFloor, Math.min(settings.yearMin, nextFloor)),
    });
  };

  const toggleCategory = (cat: SongCategory) => {
    if (disabled) return;
    const exists = settings.categories.includes(cat);
    const next = exists
      ? settings.categories.filter((c) => c !== cat)
      : [...settings.categories, cat];
    onPatch({ scopeType: 'categories', categories: next });
  };

  const toggleAllCatsInTab = (selectAll: boolean) => {
    if (disabled) return;
    const tabCats = CATEGORIES_BY_LANGUAGE[activeCatLangTab] ?? [];
    const next = selectAll
      ? Array.from(new Set([...settings.categories, ...tabCats]))
      : settings.categories.filter((c) => !tabCats.includes(c));
    onPatch({ scopeType: 'categories', categories: next });
  };

  const toggleArtist = (artistJa: string) => {
    if (disabled) return;
    const exists = settings.artists.includes(artistJa);
    const next = exists
      ? settings.artists.filter((a) => a !== artistJa)
      : [...settings.artists, artistJa];
    onPatch({ scopeType: 'artist', artists: next });
  };

  const questionOptions = mode === 'single' ? [10, 20, 25, 30] : [5, 10, 15, 20, 25, 30];
  const clipOptions = mode === 'single' ? [0.5, 1, 3, 5] : [0.5, 1, 3, 5, 8];
  const optionCountChoices = mode === 'single' ? [4, 6, 9] : [4, 6];
  const timeLimitChoices = mode === 'single' ? [0, 10, 15, 20, 30] : [15, 20, 30];

  const tabCategories = CATEGORIES_BY_LANGUAGE[activeCatLangTab] ?? [];

  return (
    <div className="card drawer-card">
      <button
        type="button"
        className="drawer-toggle"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <div className="drawer-summary-left">
          <span className="drawer-title">⚙️ 自訂題庫與難度</span>
          <div className="summary-pills">
            <span className="summary-pill accent">符合 {eligibleCount.toLocaleString()} 首</span>
            <span className="summary-pill">{difficultySummaryLabel}</span>
            <span className="summary-pill">{activeLangs.length} 語系</span>
            <span className="summary-pill">{ANSWER_MODE_LABELS[settings.answerMode]}</span>
            <span className="summary-pill">{settings.clipDurationSec} 秒</span>
            <span className="summary-pill">{settings.questionCount} 題</span>
          </div>
        </div>
        <span className="drawer-chevron">{open ? '收合 ▴' : '展開自訂 ▾'}</span>
      </button>

      {open && (
        <div className="drawer-body">
          {/* 1. Languages */}
          <div className="drawer-section">
            <span className="drawer-subhead">語系曲庫（可複選混抽，自動平衡權重）</span>
            <div className="lang-chip-row">
              {ALL_LANGUAGES.map((lang) => {
                const meta = catalogIndex?.languages.find((l) => l.language === lang);
                const available = Boolean(meta && meta.totalSongs > 0);
                return (
                  <button
                    key={lang}
                    type="button"
                    disabled={disabled || !available}
                    className={`chip ${activeLangs.includes(lang) ? 'active' : ''}`}
                    onClick={() => toggleLanguage(lang)}
                  >
                    <LangFlag lang={lang} />
                    <span>{LANGUAGE_LABELS[lang]}</span>
                    <span className="chip-count">
                      {available ? `${meta!.totalSongs.toLocaleString()} 首` : '尚未載入'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Scope: Categories (with Language Tabs!) or Artists */}
          <div className="drawer-section">
            <div className="section-head-row">
              <span className="drawer-subhead">選歌範圍</span>
              <div className="segmented-row">
                <button
                  type="button"
                  disabled={disabled}
                  className={`seg-btn ${settings.scopeType === 'categories' ? 'active' : ''}`}
                  onClick={() => onPatch({ scopeType: 'categories' })}
                >
                  依分類複選
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  className={`seg-btn ${settings.scopeType === 'artist' ? 'active' : ''}`}
                  onClick={() => onPatch({ scopeType: 'artist' })}
                >
                  指定歌手（可複選）
                </button>
              </div>
            </div>

            {settings.scopeType === 'categories' ? (
              <>
                <div className="cat-lang-tabs">
                  {activeLangs.map((lang) => {
                    const cats = CATEGORIES_BY_LANGUAGE[lang] ?? [];
                    const selectedInLang = cats.filter((c) => settings.categories.includes(c)).length;
                    return (
                      <button
                        key={lang}
                        type="button"
                        className={`cat-lang-tab ${activeCatLangTab === lang ? 'active' : ''}`}
                        onClick={() => setActiveCatLangTab(lang)}
                      >
                        <LangFlag lang={lang} />{' '}
                        {LANGUAGE_LABELS[lang]} ({selectedInLang}/{cats.length})
                      </button>
                    );
                  })}
                  {!disabled && (
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-secondary mini-btn"
                        onClick={() => toggleAllCatsInTab(true)}
                      >
                        全選本語系
                      </button>
                      <button
                        type="button"
                        className="btn-secondary mini-btn"
                        onClick={() => toggleAllCatsInTab(false)}
                      >
                        清空
                      </button>
                    </div>
                  )}
                </div>

                <div className="chip-grid">
                  {tabCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      disabled={disabled}
                      className={`chip ${settings.categories.includes(cat) ? 'active' : ''}`}
                      onClick={() => toggleCategory(cat)}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="drawer-section">
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="text-input"
                    style={{ flex: 1, minWidth: 180 }}
                    placeholder={`搜尋歌手（共 ${dynamicArtists.length} 位，支援中英日文）…`}
                    value={artistQuery}
                    onChange={(e) => setArtistQuery(e.target.value)}
                  />
                  {!disabled && settings.artists.length > 0 && (
                    <button
                      type="button"
                      className="btn-secondary mini-btn"
                      onClick={() => onPatch({ artists: [] })}
                    >
                      清空已選 ({settings.artists.length})
                    </button>
                  )}
                </div>

                <div className="segmented-row">
                  <button
                    type="button"
                    disabled={disabled}
                    className={`seg-btn ${settings.artistDistractorMode === 'artist_only' ? 'active' : ''}`}
                    onClick={() => onPatch({ artistDistractorMode: 'artist_only' })}
                  >
                    僅限該歌手選項（高難度）
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    className={`seg-btn ${settings.artistDistractorMode === 'normal' ? 'active' : ''}`}
                    onClick={() => onPatch({ artistDistractorMode: 'normal' })}
                  >
                    一般干擾選項（全庫）
                  </button>
                </div>

                <div className="artist-picker-list">
                  {filteredArtists.slice(0, 120).map((a) => {
                    const selected = settings.artists.includes(a.artistJa);
                    return (
                      <button
                        key={a.artistJa}
                        type="button"
                        disabled={disabled}
                        className={`chip ${selected ? 'active' : ''}`}
                        onClick={() => toggleArtist(a.artistJa)}
                      >
                        <span>
                          {a.artistJa}
                          {a.artistZh && a.artistZh !== a.artistJa ? ` (${a.artistZh})` : ''}
                        </span>
                        <span className="chip-count">{a.count}</span>
                      </button>
                    );
                  })}
                  {filteredArtists.length > 120 && (
                    <span className="muted-sm" style={{ padding: '4px 8px' }}>
                      還有 {filteredArtists.length - 120} 位歌手，請輸入關鍵字篩選…
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 3. 2D Breadth x Depth Gaussian Difficulty Controls */}
          <div className="drawer-section">
            <div className="section-head-row">
              <span className="drawer-subhead">🎚️ 雙維度難度函數（常態分佈模型 · 0–100）</span>
              <span className="summary-pill accent">
                闊 {resolvedDiff.breadth} · 深 {resolvedDiff.depth}
              </span>
            </div>

            <div className="chip-grid" style={{ marginBottom: 4 }}>
              {ALL_PRESET_ORDER.map((key) => {
                const p = DIFFICULTY_PRESETS[key];
                const isActive = resolvedDiff.preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={disabled}
                    className={`chip ${isActive ? 'active' : ''}`}
                    onClick={() => patchBreadthDepth(p.breadth, p.depth)}
                  >
                    <span>{p.label}</span>
                    <span className="chip-count">
                      {p.breadth}/{p.depth}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="difficulty-slider-grid">
              <div className={`difficulty-slider-box ${settings.scopeType === 'artist' ? 'is-locked' : ''}`}>
                <div className="section-head-row">
                  <span className="field-label" style={{ margin: 0 }}>
                    🌐 歌手闊度（Breadth）
                  </span>
                  <span className="summary-pill">
                    {settings.scopeType === 'artist'
                      ? '已鎖定指定歌手（豁免闊度）'
                      : `解鎖 ${unlockedArtistCount} / ${totalScopeArtistCount} 位知名歌手`}
                  </span>
                </div>
                <div className="year-row">
                  <span className="muted-sm">0</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    disabled={disabled || settings.scopeType === 'artist'}
                    value={resolvedDiff.breadth}
                    aria-label="歌手闊度"
                    onChange={(e) => patchBreadthDepth(Number(e.target.value), resolvedDiff.depth)}
                  />
                  <input
                    type="number"
                    className="num-badge-input"
                    min={0}
                    max={100}
                    disabled={disabled || settings.scopeType === 'artist'}
                    value={resolvedDiff.breadth}
                    aria-label="歌手闊度數值"
                    onChange={(e) => patchBreadthDepth(Number(e.target.value), resolvedDiff.depth)}
                  />
                </div>
                <span className="muted-sm">
                  {settings.scopeType === 'artist'
                    ? '指定歌手模式下固定保留所選歌手，僅套用右側「曲目深度」。'
                    : '0 = 僅最出名第 1 名巨星（常態分佈極度集中） → 100 = 解鎖全部歌手'}
                </span>
              </div>

              <div className="difficulty-slider-box">
                <div className="section-head-row">
                  <span className="field-label" style={{ margin: 0 }}>
                    💿 曲目深度（Depth）
                  </span>
                  <span className="summary-pill">
                    符合 {eligibleCount.toLocaleString()} 首歌
                  </span>
                </div>
                <div className="year-row">
                  <span className="muted-sm">0</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    disabled={disabled}
                    value={resolvedDiff.depth}
                    aria-label="曲目深度"
                    onChange={(e) => patchBreadthDepth(resolvedDiff.breadth, Number(e.target.value))}
                  />
                  <input
                    type="number"
                    className="num-badge-input"
                    min={0}
                    max={100}
                    disabled={disabled}
                    value={resolvedDiff.depth}
                    aria-label="曲目深度數值"
                    onChange={(e) => patchBreadthDepth(resolvedDiff.breadth, Number(e.target.value))}
                  />
                </div>
                <span className="muted-sm">
                  0 = 每位歌手僅 1 首最紅成名曲 → 100 = 解鎖全專輯冷門 B-side
                </span>
              </div>
            </div>
          </div>

          {/* 4. Year Range */}
          <div className="drawer-section">
            <div className="section-head-row">
              <span className="drawer-subhead">年代區間</span>
              <span className="summary-pill">
                {Math.max(minYearFloor, settings.yearMin)} – {settings.yearMax}
              </span>
            </div>
            <div className="year-row">
              <span className="muted-sm">{minYearFloor}</span>
              <input
                type="range"
                disabled={disabled}
                min={minYearFloor}
                max={2026}
                value={Math.max(minYearFloor, settings.yearMin)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onPatch({ yearMin: Math.min(v, settings.yearMax) });
                }}
              />
              <input
                type="range"
                disabled={disabled}
                min={minYearFloor}
                max={2026}
                value={settings.yearMax}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onPatch({ yearMax: Math.max(v, Math.max(minYearFloor, settings.yearMin)) });
                }}
              />
              <span className="muted-sm">2026</span>
            </div>
          </div>

          {/* 4. Game Rules 2-Column Grid */}
          <div className="rules-two-col">
            <div className="field-group">
              <span className="field-label">作答模式</span>
              <div className="segmented-row">
                <button
                  type="button"
                  disabled={disabled}
                  className={`seg-btn ${settings.answerMode === 'choice' ? 'active' : ''}`}
                  onClick={() => onPatch({ answerMode: 'choice' })}
                >
                  四選一
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  className={`seg-btn ${settings.answerMode === 'typing' ? 'active' : ''}`}
                  onClick={() => onPatch({ answerMode: 'typing' })}
                >
                  手打歌名
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  className={`seg-btn ${settings.answerMode === 'work' ? 'active' : ''}`}
                  onClick={() => onPatch({ answerMode: 'work' })}
                >
                  🎬 猜動漫／劇名／電影
                </button>
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">每局題數</span>
              <div className="segmented-row">
                {questionOptions.map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={disabled}
                    className={`seg-btn ${settings.questionCount === n ? 'active' : ''}`}
                    onClick={() => onPatch({ questionCount: n })}
                  >
                    {n} 題
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">初始播放秒數</span>
              <div className="segmented-row">
                {clipOptions.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={disabled}
                    className={`seg-btn ${settings.clipDurationSec === sec ? 'active' : ''}`}
                    onClick={() => onPatch({ clipDurationSec: sec })}
                  >
                    {sec === 0.5 ? '0.5s (×2)' : sec === 1 ? '1s (×1.5)' : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">片段位置</span>
              <div className="segmented-row">
                <button
                  type="button"
                  disabled={disabled}
                  className={`seg-btn ${settings.clipPosition === 'random' ? 'active' : ''}`}
                  onClick={() => onPatch({ clipPosition: 'random' })}
                >
                  隨機片段
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  className={`seg-btn ${settings.clipPosition === 'chorus' ? 'active' : ''}`}
                  onClick={() => onPatch({ clipPosition: 'chorus' })}
                >
                  偏副歌段
                </button>
              </div>
            </div>

            {settings.answerMode !== 'typing' && (
              <div className="field-group">
                <span className="field-label">選項數量</span>
                <div className="segmented-row">
                  {optionCountChoices.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={disabled}
                      className={`seg-btn ${settings.optionCount === cnt ? 'active' : ''}`}
                      onClick={() => onPatch({ optionCount: cnt })}
                    >
                      {cnt} 選 1
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="field-group">
              <span className="field-label">單題限時</span>
              <div className="segmented-row">
                {timeLimitChoices.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={disabled}
                    className={`seg-btn ${settings.timeLimitSec === sec ? 'active' : ''}`}
                    onClick={() => onPatch({ timeLimitSec: sec })}
                  >
                    {sec === 0 ? '不限時' : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="toggle-check">
            <input
              type="checkbox"
              disabled={disabled}
              checked={settings.smartDistractors}
              onChange={(e) => onPatch({ smartDistractors: e.target.checked })}
            />
            <span>智慧同語系・同聲線干擾選項（讓四選一更有挑戰性）</span>
          </label>
        </div>
      )}
    </div>
  );
}
