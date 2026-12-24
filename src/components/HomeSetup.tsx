import { useMemo, useState } from 'react';
import {
  type CatalogIndex,
  type SingleGameSettings,
  type Song,
  type SongCategory,
} from '../../shared/types';
import {
  buildBaseScopePool,
  DIFFICULTY_PRESETS,
  filterAndWeightPool,
  HARD_VARIANT_ORDER,
  MAIN_DIFFICULTY_ORDER,
  resolveDifficulty,
  type NamedDifficultyPreset,
} from '../../shared/difficulty';
import type { ArtistPack } from '../hooks/useCatalog';
import { getTaipeiDateKey } from '../../shared/prng';
import { getDailyCompletion, getPersonalBest } from '../lib/storage';
import { QuickPlayPresets, type QuickPlayPreset } from './QuickPlayPresets';
import { CustomRulesDrawer, type SharedRuleValues } from './CustomRulesDrawer';

interface HomeSetupProps {
  catalogIndex: CatalogIndex | null;
  loadingShard: boolean;
  songs: Song[];
  categoryCounts: Record<SongCategory, number>;
  artistPacks: ArtistPack[];
  allArtists: ArtistPack[];
  settings: SingleGameSettings;
  onChangeSettings: (next: SingleGameSettings) => void;
  onStartClassic: () => void;
  onStartDaily: () => void;
  onCreateRoom: (nickname: string) => void;
  onJoinRoom: (code: string, nickname: string) => void;
  onOpenAudioTest: () => void;
  initialNickname: string;
  errorMessage?: string | null;
}

export function HomeSetup({
  catalogIndex,
  loadingShard,
  songs,
  settings,
  onChangeSettings,
  onStartClassic,
  onStartDaily,
  onCreateRoom,
  onJoinRoom,
  initialNickname,
  errorMessage,
}: HomeSetupProps) {
  const [selectedTab, setSelectedTab] = useState<'classic' | 'daily' | 'multi'>('classic');
  const [activePresetId, setActivePresetId] = useState<string | null>('all_mix');
  const [nickname, setNickname] = useState(initialNickname);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [showHowTo, setShowHowTo] = useState(false);

  const baseScopeSongs = useMemo(
    () => buildBaseScopePool(songs, settings),
    [
      songs,
      settings.languages,
      settings.scopeType,
      settings.categories,
      settings.artists,
      settings.yearMin,
      settings.yearMax,
      settings.answerMode,
    ]
  );

  const poolStats = useMemo(
    () => filterAndWeightPool(baseScopeSongs, settings, songs),
    [
      baseScopeSongs,
      songs,
      settings.languages,
      settings.scopeType,
      settings.artistDistractorMode,
      settings.yearMin,
      settings.yearMax,
      settings.answerMode,
      settings.optionCount,
      settings.difficultyPreset,
      settings.breadth,
      settings.depth,
      settings.difficultyFilter,
    ]
  );

  const eligibleCount = poolStats.eligible.length;
  const distinctWorkCount = useMemo(
    () => new Set(poolStats.eligible.map((s) => s.workTitleZh).filter(Boolean)).size,
    [poolStats.eligible]
  );
  const distinctDistractorWorkCount = useMemo(
    () => new Set(poolStats.distractorPool.map((s) => s.workTitleZh).filter(Boolean)).size,
    [poolStats.distractorPool]
  );

  const resolvedDiff = useMemo(() => resolveDifficulty(settings), [
    settings.difficultyPreset,
    settings.breadth,
    settings.depth,
    settings.difficultyFilter,
  ]);
  const isHardFamily =
    resolvedDiff.preset === 'hard' ||
    resolvedDiff.preset === 'hard_breadth' ||
    resolvedDiff.preset === 'hard_depth';

  const canStartClassic =
    eligibleCount >= 1 &&
    (settings.answerMode === 'work'
      ? distinctDistractorWorkCount >= Math.min(4, settings.optionCount)
      : settings.answerMode === 'typing'
        ? true
        : poolStats.distractorPool.length >= Math.min(4, settings.optionCount));

  const applyDifficultyPreset = (presetKey: NamedDifficultyPreset) => {
    const p = DIFFICULTY_PRESETS[presetKey];
    onChangeSettings({
      ...settings,
      difficultyPreset: p.id,
      breadth: p.breadth,
      depth: p.depth,
    });
  };

  const todayKey = getTaipeiDateKey();
  const dailyDone = getDailyCompletion(todayKey);
  const personalBest = getPersonalBest();

  const handleSelectPreset = (preset: QuickPlayPreset) => {
    setActivePresetId(preset.id);
    onChangeSettings({
      ...settings,
      languages: preset.patch.languages,
      scopeType: preset.patch.scopeType,
      categories: preset.patch.categories,
      artists: preset.patch.artists,
      yearMin: preset.patch.yearMin,
      yearMax: preset.patch.yearMax,
      answerMode: preset.patch.answerMode,
      clipDurationSec: preset.patch.clipDurationSec,
      timeLimitSec:
        preset.patch.timeLimitSec !== undefined
          ? (preset.patch.timeLimitSec as SingleGameSettings['timeLimitSec'])
          : settings.timeLimitSec,
    });
  };

  const handleRulePatch = (patch: Partial<SharedRuleValues>) => {
    const touchesScope =
      patch.languages !== undefined ||
      patch.scopeType !== undefined ||
      patch.categories !== undefined ||
      patch.artists !== undefined ||
      patch.yearMin !== undefined ||
      patch.yearMax !== undefined ||
      patch.answerMode !== undefined;
    if (touchesScope) {
      setActivePresetId(null);
    }
    onChangeSettings({
      ...settings,
      ...(patch as Partial<SingleGameSettings>),
    });
  };

  return (
    <div className="home-container">
      {/* Mode Switcher */}
      <nav className="mode-tabs" role="tablist" aria-label="遊戲模式">
        <button
          type="button"
          role="tab"
          aria-selected={selectedTab === 'classic'}
          className={`mode-tab ${selectedTab === 'classic' ? 'active' : ''}`}
          onClick={() => setSelectedTab('classic')}
        >
          🎧 單人挑戰
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={selectedTab === 'daily'}
          className={`mode-tab ${selectedTab === 'daily' ? 'active' : ''}`}
          onClick={() => setSelectedTab('daily')}
        >
          📅 每日挑戰
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={selectedTab === 'multi'}
          className={`mode-tab ${selectedTab === 'multi' ? 'active' : ''}`}
          onClick={() => setSelectedTab('multi')}
        >
          ⚡ 線上對戰
        </button>
      </nav>

      {errorMessage && <div className="banner-error">{errorMessage}</div>}

      {/* CLASSIC TAB */}
      {selectedTab === 'classic' && (
        <>
          <section className="card">
            <div className="section-head-row" style={{ marginBottom: 14 }}>
              <div>
                <h2 className="section-label" style={{ marginBottom: 2 }}>
                  🔥 快速主題選單
                </h2>
                <p className="muted-sm" style={{ margin: 0 }}>
                  點選下方主題立即套用設定，確認後按底部「開始遊戲」即可開玩
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary mini-btn"
                onClick={() => setShowHowTo(true)}
              >
                ? 玩法說明
              </button>
            </div>

            <QuickPlayPresets
              activePresetId={activePresetId}
              onSelectPreset={handleSelectPreset}
            />

            <div
              className="difficulty-bar-wrap"
              style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border)' }}
            >
              <div className="section-head-row">
                <span className="field-label" style={{ margin: 0 }}>
                  🎚️ 題庫難度（闊度 × 深度）
                </span>
                <div className="segmented-row" role="radiogroup" aria-label="題庫難度等級">
                  {MAIN_DIFFICULTY_ORDER.map((id) => {
                    const p = DIFFICULTY_PRESETS[id];
                    const active = id === 'hard' ? isHardFamily : resolvedDiff.preset === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`seg-btn ${active ? 'active' : ''}`}
                        onClick={() => applyDifficultyPreset(id)}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                  {resolvedDiff.preset === 'custom' && (
                    <span className="summary-pill accent">
                      🎛️ 自訂 ({resolvedDiff.breadth}/{resolvedDiff.depth})
                    </span>
                  )}
                </div>
              </div>

              {isHardFamily && (
                <div className="hard-subvariant-row" role="radiogroup" aria-label="困難模式流派">
                  <span className="muted-sm">困難流派：</span>
                  {HARD_VARIANT_ORDER.map((vid) => {
                    const vp = DIFFICULTY_PRESETS[vid];
                    const label =
                      vid === 'hard'
                        ? `⚖️ 均衡困難（闊${vp.breadth} · 深${vp.depth}）`
                        : vid === 'hard_breadth'
                          ? `🌐 廣度困難：多歌手代表作（闊${vp.breadth} · 深${vp.depth}）`
                          : `💿 深度困難：巨星全專輯冷門曲（闊${vp.breadth} · 深${vp.depth}）`;
                    return (
                      <button
                        key={vid}
                        type="button"
                        className={`chip ${resolvedDiff.preset === vid ? 'active' : ''}`}
                        onClick={() => applyDifficultyPreset(vid)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              <p className="muted-sm" style={{ margin: '6px 0 0' }}>
                常態分佈題池：已解鎖 {poolStats.unlockedArtistCount.toLocaleString()} /{' '}
                {poolStats.totalScopeArtistCount.toLocaleString()} 位歌手 · 共{' '}
                {eligibleCount.toLocaleString()} 首歌（展開下方「自訂題庫與難度」可獨立微調 0–100 闊度與深度）
              </p>
            </div>
          </section>

          <CustomRulesDrawer
            mode="single"
            settings={settings}
            songs={songs}
            catalogIndex={catalogIndex}
            eligibleCount={eligibleCount}
            unlockedArtistCount={poolStats.unlockedArtistCount}
            totalScopeArtistCount={poolStats.totalScopeArtistCount}
            onPatch={handleRulePatch}
          />

          <div className="start-cta-bar">
            <div className="start-cta-meta">
              <strong>
                {loadingShard
                  ? '正在載入語系曲庫…'
                  : settings.answerMode === 'work'
                    ? `題庫就緒：${eligibleCount.toLocaleString()} 首（${distinctWorkCount} 部作品）`
                    : `題庫就緒：符合條件 ${eligibleCount.toLocaleString()} 首`}
              </strong>
              <span className="muted-sm">
                {settings.questionCount} 題 · 初始 {settings.clipDurationSec} 秒
                {personalBest > 0 ? ` · 個人最高 ${personalBest.toLocaleString()} 分` : ''}
              </span>
            </div>
            <button
              type="button"
              className="btn-primary"
              style={{ minWidth: 210 }}
              disabled={!canStartClassic || loadingShard}
              onClick={onStartClassic}
            >
              ▶ 開始單人挑戰
            </button>
          </div>
        </>
      )}

      {/* DAILY TAB */}
      {selectedTab === 'daily' && (
        <section className="card daily-hero-card">
          <h2 className="serif-title" style={{ marginTop: 0, marginBottom: 8 }}>
            📅 每日同步挑戰（{todayKey}）
          </h2>
          <p className="muted-sm" style={{ marginTop: 0 }}>
            全球玩家今天抽到完全相同的 5 首金曲（每題 3 秒起跳、無道具），快來測測你的歌神實力並分享戰績！
          </p>

          {dailyDone && (
            <div className="stats-pill-row">
              <span className="stat-pill">
                今日已完成：{dailyDone.correct} / {dailyDone.total} 題
              </span>
              <span className="stat-pill">得分：{dailyDone.score.toLocaleString()} 分</span>
            </div>
          )}

          <div style={{ marginTop: 20 }}>
            <button
              type="button"
              className="btn-primary full-width"
              disabled={loadingShard}
              onClick={onStartDaily}
            >
              {dailyDone ? '↻ 再挑戰一次今日題目' : '▶ 開始今日挑戰'}
            </button>
          </div>
        </section>
      )}

      {/* MULTIPLAYER TAB */}
      {selectedTab === 'multi' && (
        <div className="multi-entry-grid">
          <section className="card">
            <h2 className="section-label">👑 建立對戰房間</h2>
            <p className="muted-sm" style={{ marginTop: 0 }}>
              開房後產生 4 碼房號與邀請連結，朋友點連結即可免註冊加入，最多 12 人同時搶答！
            </p>
            <div className="field-group" style={{ marginTop: 12 }}>
              <label className="field-label" htmlFor="create-nick">
                你的暱稱
              </label>
              <input
                id="create-nick"
                type="text"
                className="text-input"
                maxLength={16}
                placeholder="輸入暱稱（例如：歌神小明）"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn-primary full-width"
              style={{ marginTop: 16 }}
              onClick={() => onCreateRoom(nickname.trim() || '房主')}
            >
              ⚡ 建立房間
            </button>
          </section>

          <section className="card">
            <h2 className="section-label">🚪 加入朋友房間</h2>
            <p className="muted-sm" style={{ marginTop: 0 }}>
              輸入房主給你的 4 位英數房號，支援中途加入觀戰並於下一題自動參戰。
            </p>
            <div className="field-group" style={{ marginTop: 12 }}>
              <label className="field-label" htmlFor="join-nick">
                你的暱稱
              </label>
              <input
                id="join-nick"
                type="text"
                className="text-input"
                maxLength={16}
                placeholder="輸入暱稱"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
            </div>
            <div className="field-group" style={{ marginTop: 10 }}>
              <label className="field-label" htmlFor="room-code">
                4 碼房號
              </label>
              <input
                id="room-code"
                type="text"
                className="text-input"
                maxLength={4}
                placeholder="例如：K7M2"
                style={{ textTransform: 'uppercase', letterSpacing: '0.16em', fontWeight: 700 }}
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              />
            </div>
            <button
              type="button"
              className="btn-secondary full-width"
              style={{ marginTop: 16 }}
              disabled={roomCodeInput.trim().length !== 4}
              onClick={() => onJoinRoom(roomCodeInput.trim().toUpperCase(), nickname.trim() || '玩家')}
            >
              進入房間 →
            </button>
          </section>
        </div>
      )}

      {/* How-To Modal */}
      {showHowTo && (
        <div className="modal-backdrop" onClick={() => setShowHowTo(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="serif-title" style={{ marginTop: 0 }}>
              🎧 音感日和 · 玩法與計分說明
            </h3>
            <ul className="muted-sm" style={{ paddingLeft: 18, margin: '8px 0 18px' }}>
              <li>支援 <strong>日語 / 粵語 / 華語 / 英文</strong> 四大曲庫共 18,000+ 首金曲自由混抽。</li>
              <li><strong>極限倍率</strong>：0.5 秒地獄模式答對享 <strong>×2 雙倍積分</strong>，1 秒享 <strong>×1.5</strong>！</li>
              <li><strong>智慧防重複</strong>：同房／同裝置動態冷卻已播曲目，切換主題絕不重置冷卻。</li>
              <li><strong>鍵盤快捷鍵</strong>：<code>Space</code> 重播、<code>1–9</code> 選答案、<code>E</code> 延長片段、<code>M</code> 靜音、<code>Enter</code> 下一題。</li>
            </ul>
            <button
              type="button"
              className="btn-primary full-width"
              onClick={() => setShowHowTo(false)}
            >
              知道了，開玩！
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
