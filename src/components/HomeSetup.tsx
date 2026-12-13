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
  songs,
  categoryCounts,
  artistPacks,
  allArtists,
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
    settings.answerMode === 'work'
      ? distinctWorkCount >= 4 ||
        (settings.scopeType === 'artist' &&
          settings.artistDistractorMode === 'normal' &&
          eligibleCount >= 1)
      : settings.scopeType === 'artist' && settings.artistDistractorMode === 'normal'
        ? eligibleCount >= 1
        : eligibleCount >= 4;

  // Dynamic artist list & exact song counts under current year/work filters (shows ALL artists, never hides any!)
  const dynamicArtists = useMemo(() => {
    const map = new Map<string, ArtistPack>();
    for (const s of songs) {
      if (s.year < Math.max(1990, settings.yearMin) || s.year > settings.yearMax) continue;
      if (settings.answerMode === 'work' && !s.workTitleZh) continue;
      const cur = map.get(s.artistJa) ?? {
        artistJa: s.artistJa,
        artistZh: s.artistZh,
        count: 0,
      };
      cur.count += 1;
      map.set(s.artistJa, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.artistJa.localeCompare(b.artistJa));
  }, [songs, settings.yearMin, settings.yearMax, settings.answerMode]);

  const filteredArtists = useMemo(() => {
    const q = artistQuery.trim().toLowerCase();
    if (!q) return dynamicArtists;
    return dynamicArtists.filter(
      (a) =>
        a.artistJa.toLowerCase().includes(q) ||
        (a.artistZh?.toLowerCase().includes(q) ?? false)
    );
  }, [dynamicArtists, artistQuery]);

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

  const toggleArtist = (artistJa: string) => {
    const exists = settings.artists.includes(artistJa);
    const next = exists
      ? settings.artists.filter((a) => a !== artistJa)
      : [...settings.artists, artistJa];
    onChangeSettings({ ...settings, scopeType: 'artist', artists: next });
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
          <span className="stat-pill">{allArtists.length} 位歌手</span>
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
              <div className="mode-title">🎵 經典挑戰（單人 · 10～30 題）</div>
              <div className="mode-desc">自訂多選歌手／曲風、題數與同聲線高難度干擾項</div>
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
              <span>怎麼玩與快捷鍵</span>
              <span>{showHowTo ? '▲' : '▼'}</span>
            </button>
            {showHowTo && (
              <ul className="howto-list">
                <li><strong>智能同類型干擾</strong>：自動從相同聲線（女獨唱／男獨唱／女主唱樂團／男主唱樂團／Vocaloid／虛擬唱見等）與相同曲風抽出混淆選項。</li>
                <li>打字模式支援<strong>日文原名、假名、羅馬音、繁中譯名與歌手名</strong>模糊自動補全。</li>
                <li>快捷鍵：<code>Space</code> 重播、<code>E</code> 延長片段、<code>1–9</code> 選選項、<code>Enter</code> 下一首、<code>M</code> 全局靜音。</li>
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
                  onClick={() => onChangeSettings({ ...settings, scopeType: 'artist' })}
                >
                  依歌手多選（{dynamicArtists.length} 位）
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
                  <div className="artist-toolbar">
                    <input
                      type="text"
                      className="text-input"
                      placeholder={`搜尋全部 ${dynamicArtists.length} 位歌手（可多選，如 Vaundy、ZUTOMAYO、LiSA…）`}
                      value={artistQuery}
                      onChange={(e) => setArtistQuery(e.target.value)}
                    />
                    {settings.artists.length > 0 && (
                      <button
                        type="button"
                        className="btn-secondary mini-btn"
                        onClick={() => onChangeSettings({ ...settings, artists: [] })}
                      >
                        清空 ({settings.artists.length})
                      </button>
                    )}
                  </div>
                  {settings.answerMode !== 'typing' && (
                    <div style={{ marginTop: 4 }}>
                      <span className="mini-label">選歌手出題選項模式</span>
                      <div className="segmented-row compact" style={{ marginBottom: 4 }}>
                        <button
                          type="button"
                          className={`seg-btn ${settings.artistDistractorMode === 'artist_only' ? 'active' : ''}`}
                          onClick={() =>
                            onChangeSettings({ ...settings, artistDistractorMode: 'artist_only' })
                          }
                        >
                          只出所選歌手的歌
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${settings.artistDistractorMode === 'normal' ? 'active' : ''}`}
                          onClick={() =>
                            onChangeSettings({ ...settings, artistDistractorMode: 'normal' })
                          }
                        >
                          正常模式（跨歌手干擾）
                        </button>
                      </div>
                    </div>
                  )}
                  {settings.artists.length > 0 && (
                    <div className="selected-artists-row">
                      {settings.artists.map((name) => (
                        <button
                          key={name}
                          type="button"
                          className="chip active"
                          onClick={() => toggleArtist(name)}
                        >
                          {name} ×
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="artist-scroll">
                    {filteredArtists.map((a) => {
                      const selected = settings.artists.includes(a.artistJa);
                      return (
                        <button
                          key={a.artistJa}
                          type="button"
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
                  </div>
                </div>
              )}

              <h2 className="section-label" style={{ marginTop: 18 }}>
                3. 作答方式、題數與難度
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
                  <span className="mini-label">每局題數（20 題以上道具 ×2）</span>
                  <div className="segmented-row compact">
                    {([10, 20, 25, 30] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        className={`seg-btn ${settings.questionCount === cnt ? 'active' : ''}`}
                        onClick={() => onChangeSettings({ ...settings, questionCount: cnt })}
                      >
                        {cnt} 題
                      </button>
                    ))}
                  </div>
                </div>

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

                <div className="two-col-mini">
                  <div>
                    <span className="mini-label">初始片段秒數（越短越高倍分）</span>
                    <div className="segmented-row compact">
                      {([0.5, 1, 3, 5] as const).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          className={`seg-btn ${settings.clipDurationSec === sec ? 'active' : ''}`}
                          onClick={() => onChangeSettings({ ...settings, clipDurationSec: sec })}
                        >
                          {sec === 0.5
                            ? '0.5s ×2'
                            : sec === 1
                              ? '1s ×1.5'
                              : sec === 3
                                ? '3s 普通'
                                : '5s 輕鬆'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="mini-label">片段位置</span>
                    <div className="segmented-row compact">
                      <button
                        type="button"
                        className={`seg-btn ${settings.clipPosition === 'random' ? 'active' : ''}`}
                        onClick={() => onChangeSettings({ ...settings, clipPosition: 'random' })}
                      >
                        隨機片段
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${settings.clipPosition === 'chorus' ? 'active' : ''}`}
                        onClick={() => onChangeSettings({ ...settings, clipPosition: 'chorus' })}
                      >
                        副歌中段
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <span className="mini-label">每題作答限時</span>
                  <div className="segmented-row compact">
                    {([0, 10, 15, 20, 30] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`seg-btn ${settings.timeLimitSec === sec ? 'active' : ''}`}
                        onClick={() => onChangeSettings({ ...settings, timeLimitSec: sec })}
                      >
                        {sec === 0 ? '不限' : `${sec}s`}
                      </button>
                    ))}
                  </div>
                </div>

                {settings.answerMode !== 'typing' && (
                  <div className="two-col-mini">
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
                    <div>
                      <span className="mini-label">干擾選項難度</span>
                      <div className="segmented-row compact">
                        <button
                          type="button"
                          className={`seg-btn ${settings.smartDistractors ? 'active' : ''}`}
                          onClick={() => onChangeSettings({ ...settings, smartDistractors: true })}
                        >
                          同類型高難度
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${!settings.smartDistractors ? 'active' : ''}`}
                          onClick={() => onChangeSettings({ ...settings, smartDistractors: false })}
                        >
                          完全隨機
                        </button>
                      </div>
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
                ▶ 開始 {Math.min(settings.questionCount, eligibleCount)} 題挑戰
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
