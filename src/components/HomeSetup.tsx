import { useMemo, useState } from 'react';
import {
  ALL_CATEGORIES,
  CATEGORY_LABELS,
  type SingleGameSettings,
  type Song,
  type SongCategory,
} from '../../shared/types';
import type { ArtistPack } from '../hooks/useCatalog';
import { filterSongsForSettings } from '../lib/singlePlayer';
import { getTaipeiDateKey } from '../../shared/prng';
import { getDailyCompletion, getPersonalBest } from '../lib/storage';

interface HomeSetupProps {
  songs: Song[];
  categoryCounts: Record<SongCategory, number>;
  artistPacks: ArtistPack[];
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
  songs,
  categoryCounts,
  artistPacks,
  settings,
  onChangeSettings,
  onStartClassic,
  onStartDaily,
  onCreateRoom,
  onJoinRoom,
  onOpenAudioTest,
  initialNickname,
  errorMessage,
}: HomeSetupProps) {
  const [selectedTab, setSelectedTab] = useState<'classic' | 'daily' | 'multi'>('classic');
  const [artistQuery, setArtistQuery] = useState('');
  const [nickname, setNickname] = useState(initialNickname);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [showHowTo, setShowHowTo] = useState(false);

  const eligibleSongs = useMemo(
    () => filterSongsForSettings(songs, settings),
    [songs, settings]
  );
  const eligibleCount = eligibleSongs.length;
  const distinctWorkCount = useMemo(
    () => new Set(eligibleSongs.map((s) => s.workTitleZh).filter(Boolean)).size,
    [eligibleSongs]
  );
  const canStartClassic =
    settings.answerMode === 'work' ? distinctWorkCount >= 4 : eligibleCount >= 4;

  const filteredArtists = useMemo(() => {
    const q = artistQuery.trim().toLowerCase();
    if (!q) return artistPacks;
    return artistPacks.filter(
      (a) =>
        a.artistJa.toLowerCase().includes(q) ||
        (a.artistZh?.toLowerCase().includes(q) ?? false)
    );
  }, [artistPacks, artistQuery]);

  const todayKey = getTaipeiDateKey();
  const dailyDone = getDailyCompletion(todayKey);
  const personalBest = getPersonalBest();

  const toggleCategory = (cat: SongCategory) => {
    const exists = settings.categories.includes(cat);
    const next = exists
      ? settings.categories.filter((c) => c !== cat)
      : [...settings.categories, cat];
    onChangeSettings({ ...settings, scopeType: 'categories', categories: next });
  };

  return (
    <div className="home-container">
      <header className="home-header">
        <div className="brand-block">
          <div className="brand-disc" aria-hidden="true">
            <span>●</span>
          </div>
          <div>
            <h1 className="serif-title brand-title">
              <span>音感</span>
              <span className="brand-accent">日和</span>
            </h1>
            <p className="brand-sub">聽一小段旋律，猜出是哪首日語金曲（1990 至今）</p>
          </div>
        </div>
        <div className="header-stats">
          <span className="stat-pill">收錄 {songs.length.toLocaleString()} 首</span>
          <span className="stat-pill">{artistPacks.length} 位歌手專場</span>
          {personalBest > 0 && <span className="stat-pill gold">最佳 {personalBest} 分</span>}
        </div>
      </header>

      {errorMessage && <div className="banner-error">{errorMessage}</div>}

      <div className="home-grid">
        {/* Left column: Mode + How to Play */}
        <section className="card panel-col">
          <h2 className="section-label">1. 選擇玩法</h2>
          <div className="mode-list">
            <button
              type="button"
              className={`mode-card ${selectedTab === 'classic' ? 'selected' : ''}`}
              onClick={() => setSelectedTab('classic')}
            >
              <div className="mode-title">🎵 經典十題（單人）</div>
              <div className="mode-desc">自訂曲庫與難度，10 首拼速度、連擊與道具策略</div>
            </button>

            <button
              type="button"
              className={`mode-card ${selectedTab === 'daily' ? 'selected' : ''}`}
              onClick={() => setSelectedTab('daily')}
            >
              <div className="mode-title">
                📅 每日挑戰（{todayKey}）
                {dailyDone && <span className="badge-done">已完成 {dailyDone.correct}/{dailyDone.total}</span>}
              </div>
              <div className="mode-desc">每日固定 5 首日語金曲，無道具純實力對決並可分享戰報</div>
            </button>

            <button
              type="button"
              className={`mode-card ${selectedTab === 'multi' ? 'selected' : ''}`}
              onClick={() => setSelectedTab('multi')}
            >
              <div className="mode-title">⚡ 線上對戰（多人聯機）</div>
              <div className="mode-desc">建立 4 碼房間邀請朋友，同步聽歌搶答，越快越高分！</div>
            </button>
          </div>

          <div className="howto-box">
            <button
              type="button"
              className="howto-toggle"
              onClick={() => setShowHowTo((v) => !v)}
            >
              <span>怎麼玩與計分規則</span>
              <span>{showHowTo ? '▲' : '▼'}</span>
            </button>
            {showHowTo && (
              <ul className="howto-list">
                <li>單人模式支援 3s → 6s → 12s 延長片段，以及「刪去一半／提示字」、「免費延長」、「換一首」三項道具。</li>
                <li>打字模式支援<strong>日文原名、假名、羅馬音、繁中譯名與歌手名</strong>模糊自動補全，免日文輸入法即可暢玩。</li>
                <li>線上對戰大家同步聽歌搶答，限時內答對保底 500 分，依速度最高 +500 分，首答額外 +100 分。</li>
              </ul>
            )}
          </div>

          <div className="left-footer-actions">
            <button type="button" className="btn-secondary" onClick={onOpenAudioTest}>
              🔊 測試聲音
            </button>
          </div>
        </section>

        {/* Right column: Mode-specific setup */}
        <section className="card panel-col">
          {selectedTab === 'multi' ? (
            <div className="multi-entry">
              <h2 className="section-label">2. 多人線上對戰</h2>
              <label className="field-label">
                你的暱稱
                <input
                  type="text"
                  className="text-input"
                  maxLength={16}
                  placeholder="輸入暱稱（例如：小紅）"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                />
              </label>

              <div className="multi-split">
                <div className="multi-box">
                  <h3>開新房間</h3>
                  <p className="muted-sm">取得 4 碼房號與邀請連結，由房主設定題庫與作答方式。</p>
                  <button
                    type="button"
                    className="btn-primary full-width"
                    onClick={() => onCreateRoom(nickname.trim() || '房主')}
                  >
                    ＋ 建立新房間
                  </button>
                </div>

                <div className="multi-box">
                  <h3>加入朋友房間</h3>
                  <input
                    type="text"
                    className="text-input code-input"
                    maxLength={4}
                    placeholder="輸入 4 碼房號"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  />
                  <button
                    type="button"
                    className="btn-secondary full-width"
                    disabled={roomCodeInput.trim().length !== 4}
                    onClick={() => onJoinRoom(roomCodeInput.trim(), nickname.trim() || '玩家')}
                  >
                    加入房間 →
                  </button>
                </div>
              </div>
            </div>
          ) : selectedTab === 'daily' ? (
            <div className="daily-panel">
              <h2 className="section-label">2. 每日挑戰設定</h2>
              <p className="muted-sm">
                全體玩家今天（{todayKey}）都會遇到完全相同的 5 首日語歌曲（1990 至今），禁用道具。
              </p>
              <div className="segmented-row" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className={`seg-btn ${settings.answerMode !== 'typing' ? 'active' : ''}`}
                  onClick={() => onChangeSettings({ ...settings, answerMode: 'choice' })}
                >
                  選擇題（4 選 1）
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.answerMode === 'typing' ? 'active' : ''}`}
                  onClick={() => onChangeSettings({ ...settings, answerMode: 'typing' })}
                >
                  智能補全打字（×1.5 分）
                </button>
              </div>
              <button
                type="button"
                className="btn-primary full-width start-btn"
                onClick={onStartDaily}
                disabled={songs.length < 5}
              >
                ▶ 開始今日挑戰
              </button>
            </div>
          ) : (
            <>
              <div className="section-head-row">
                <h2 className="section-label">2. 出題範圍</h2>
                <span className={`pool-badge ${!canStartClassic ? 'warn' : ''}`}>
                  符合條件：{eligibleCount} 首
                  {settings.answerMode === 'work' ? `（${distinctWorkCount} 部作品）` : ''}
                </span>
              </div>

              <div className="segmented-row">
                <button
                  type="button"
                  className={`seg-btn ${settings.scopeType === 'categories' ? 'active' : ''}`}
                  onClick={() => onChangeSettings({ ...settings, scopeType: 'categories' })}
                >
                  依分類複選
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.scopeType === 'artist' ? 'active' : ''}`}
                  onClick={() =>
                    onChangeSettings({
                      ...settings,
                      scopeType: 'artist',
                      artistJa: settings.artistJa ?? artistPacks[0]?.artistJa ?? null,
                    })
                  }
                >
                  依歌手專場（{artistPacks.length}）
                </button>
              </div>

              {settings.scopeType === 'categories' ? (
                <div className="chip-grid">
                  {ALL_CATEGORIES.map((cat) => {
                    const checked = settings.categories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        className={`chip ${checked ? 'active' : ''}`}
                        onClick={() => toggleCategory(cat)}
                      >
                        <span>{CATEGORY_LABELS[cat]}</span>
                        <span className="chip-count">{categoryCounts[cat]}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="artist-picker">
                  <input
                    type="text"
                    className="text-input"
                    placeholder="搜尋歌手（例如：YOASOBI、米津、Ado、宇多田…）"
                    value={artistQuery}
                    onChange={(e) => setArtistQuery(e.target.value)}
                  />
                  <div className="artist-scroll">
                    {filteredArtists.map((a) => (
                      <button
                        key={a.artistJa}
                        type="button"
                        className={`chip ${settings.artistJa === a.artistJa ? 'active' : ''}`}
                        onClick={() =>
                          onChangeSettings({
                            ...settings,
                            scopeType: 'artist',
                            artistJa: a.artistJa,
                          })
                        }
                      >
                        <span>
                          {a.artistJa}
                          {a.artistZh && a.artistZh !== a.artistJa ? ` (${a.artistZh})` : ''}
                        </span>
                        <span className="chip-count">{a.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <h2 className="section-label" style={{ marginTop: 18 }}>
                3. 作答方式與難度
              </h2>
              <div className="segmented-row">
                <button
                  type="button"
                  className={`seg-btn ${settings.answerMode === 'choice' ? 'active' : ''}`}
                  onClick={() => onChangeSettings({ ...settings, answerMode: 'choice' })}
                >
                  選擇題
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.answerMode === 'typing' ? 'active' : ''}`}
                  onClick={() => onChangeSettings({ ...settings, answerMode: 'typing' })}
                >
                  智能補全打字 ×1.5
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.answerMode === 'work' ? 'active' : ''}`}
                  onClick={() => onChangeSettings({ ...settings, answerMode: 'work' })}
                >
                  猜動畫／日劇名
                </button>
              </div>

              <div className="difficulty-grid">
                <div>
                  <span className="mini-label">
                    年代範圍：{settings.yearMin} – {settings.yearMax}
                  </span>
                  <div className="year-inputs">
                    <input
                      type="range"
                      min={1990}
                      max={2026}
                      value={settings.yearMin}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        onChangeSettings({
                          ...settings,
                          yearMin: Math.min(v, settings.yearMax),
                        });
                      }}
                    />
                    <input
                      type="range"
                      min={1990}
                      max={2026}
                      value={settings.yearMax}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        onChangeSettings({
                          ...settings,
                          yearMax: Math.max(v, settings.yearMin),
                        });
                      }}
                    />
                  </div>
                </div>

                <div>
                  <span className="mini-label">初始片段秒數</span>
                  <div className="segmented-row compact">
                    {([5, 3, 1.5] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`seg-btn ${settings.clipDurationSec === sec ? 'active' : ''}`}
                        onClick={() => onChangeSettings({ ...settings, clipDurationSec: sec })}
                      >
                        {sec === 5 ? '輕鬆 5s' : sec === 3 ? '普通 3s' : '地獄 1.5s'}
                      </button>
                    ))}
                  </div>
                </div>

                {settings.answerMode !== 'typing' && (
                  <div>
                    <span className="mini-label">選項數量</span>
                    <div className="segmented-row compact">
                      {([4, 6, 9] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          className={`seg-btn ${settings.optionCount === cnt ? 'active' : ''}`}
                          onClick={() => onChangeSettings({ ...settings, optionCount: cnt })}
                        >
                          {cnt} 選 1
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn-primary full-width start-btn"
                disabled={!canStartClassic}
                onClick={onStartClassic}
              >
                ▶ 開始經典十題
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
