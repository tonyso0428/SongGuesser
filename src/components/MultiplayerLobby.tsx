import { useMemo, useState } from 'react';
import {
  LANGUAGE_YEAR_FLOOR,
  matchesDifficultyFilter,
  type CatalogIndex,
  type DifficultyFilter,
  type RoomPublicState,
  type RoomSettings,
  type Song,
  type SongLanguage,
} from '../../shared/types';
import { sharedAudioController } from '../lib/audio';
import { computeCooldownWindow } from '../../shared/cooldown';
import { QuickPlayPresets, type QuickPlayPreset } from './QuickPlayPresets';
import { CustomRulesDrawer, type SharedRuleValues } from './CustomRulesDrawer';

interface MultiplayerLobbyProps {
  room: RoomPublicState;
  playerId: string;
  songs: Song[];
  catalogIndex: CatalogIndex | null;
  error?: string | null;
  onSetReady: (ready: boolean) => void;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onStartGame: () => void;
  onLeave: () => void;
}

export function MultiplayerLobby({
  room,
  playerId,
  songs,
  catalogIndex,
  error,
  onSetReady,
  onUpdateSettings,
  onStartGame,
  onLeave,
}: MultiplayerLobbyProps) {
  const [copied, setCopied] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const isHost = room.hostId === playerId;
  const me = room.players.find((p) => p.id === playerId);
  const inviteUrl = `${window.location.origin}/?room=${room.code}`;

  const activeLangs: SongLanguage[] = room.settings.languages?.length
    ? room.settings.languages
    : ['ja'];

  const minYearFloor = useMemo(
    () => Math.min(...activeLangs.map((l) => LANGUAGE_YEAR_FLOOR[l] ?? 1990)),
    [activeLangs]
  );

  const eligibleCount = useMemo(() => {
    const effectiveMin = Math.max(minYearFloor, room.settings.yearMin);
    return songs.filter((s) => {
      if (!activeLangs.includes(s.language ?? 'ja')) return false;
      if (s.year < effectiveMin || s.year > room.settings.yearMax) return false;
      if (room.settings.answerMode === 'work') {
        if (!s.workTitleZh) return false;
      } else if (s.workOnly) {
        return false;
      }
      if (!matchesDifficultyFilter(s, room.settings.difficultyFilter)) {
        return false;
      }
      if (room.settings.scopeType === 'artist') {
        return room.settings.artists.includes(s.artistJa);
      }
      return s.categories.some((c) => room.settings.categories.includes(c));
    }).length;
  }, [songs, activeLangs, minYearFloor, room.settings]);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleToggleReady = async () => {
    await sharedAudioController.unlock();
    onSetReady(!me?.ready);
  };

  const handleSelectPreset = (preset: QuickPlayPreset) => {
    if (!isHost) return;
    setActivePresetId(preset.id);
    onUpdateSettings({
      languages: preset.patch.languages,
      scopeType: preset.patch.scopeType,
      categories: preset.patch.categories,
      artists: preset.patch.artists,
      yearMin: preset.patch.yearMin,
      yearMax: preset.patch.yearMax,
      answerMode: preset.patch.answerMode,
      clipDurationSec: preset.patch.clipDurationSec,
      ...(preset.patch.timeLimitSec
        ? { timeLimitSec: preset.patch.timeLimitSec as RoomSettings['timeLimitSec'] }
        : {}),
    });
  };

  const handleRulePatch = (patch: Partial<SharedRuleValues>) => {
    if (!isHost) return;
    setActivePresetId(null);
    onUpdateSettings(patch as Partial<RoomSettings>);
  };

  return (
    <div className="lobby-container">
      <div className="game-topbar">
        <button type="button" className="btn-secondary" onClick={onLeave}>
          ← 離開房間
        </button>
        <div className="room-code-banner">
          房號：<strong>{room.code}</strong>
        </div>
        <button type="button" className="btn-secondary" onClick={handleCopyInvite}>
          {copied ? '✅ 已複製邀請連結' : '🔗 複製邀請連結'}
        </button>
      </div>

      {error && <div className="banner-error">{error}</div>}

      <div className="lobby-grid">
        {/* Left 35%: Players & Ready */}
        <section className="card">
          <h2 className="section-label">房間玩家（{room.players.length} / 12）</h2>
          <div className="player-list">
            {room.players.map((p) => (
              <div key={p.id} className={`player-row ${!p.connected ? 'offline' : ''}`}>
                <div className="player-name">
                  {room.hostId === p.id && <span aria-label="房主">👑</span>}
                  <span>{p.nickname}</span>
                  {p.id === playerId && <span className="tag-me">你</span>}
                </div>
                <span className={`ready-pill ${p.ready ? 'ready' : ''}`}>
                  {!p.connected ? '已離線' : p.ready ? '✓ 已就緒' : '等待中'}
                </span>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              className={me?.ready ? 'btn-secondary full-width' : 'btn-primary full-width'}
              onClick={handleToggleReady}
            >
              {me?.ready ? '取消準備' : '🔊 準備完成（並解鎖音效）'}
            </button>
            <p className="muted-sm" style={{ margin: 0, textAlign: 'center' }}>
              手機瀏覽器請先點「準備完成」解鎖播歌；作答後統一於揭曉畫面公布對錯與積分。
            </p>
          </div>
        </section>

        {/* Right 65%: Shared Quick-Play Presets + Collapsible Custom Rules */}
        <div className="lobby-right-stack">
          <section className="card">
            <div className="section-head-row" style={{ marginBottom: 10 }}>
              <h2 className="section-label" style={{ marginBottom: 0 }}>
                🔥 快速主題選單 {!isHost && <span className="muted-sm">（由房主切換）</span>}
              </h2>
              <span className={`pool-badge ${eligibleCount < 4 ? 'warn' : ''}`}>
                符合條件：{eligibleCount.toLocaleString()} 首
              </span>
            </div>
            <p className="muted-sm" style={{ margin: '0 0 12px' }}>
              🎲 智慧防重複：本房已播 {room.roomPlayedCount ?? 0} 首 · 目前歌池冷卻{' '}
              {computeCooldownWindow(eligibleCount)} 首（切換主題不重置）
            </p>

            <QuickPlayPresets
              activePresetId={activePresetId}
              disabled={!isHost}
              onSelectPreset={handleSelectPreset}
            />

            <div
              className="section-head-row"
              style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}
            >
              <span className="field-label" style={{ margin: 0 }}>
                🎚️ 曲目熱門度（難度）
              </span>
              <div className="segmented-row" role="radiogroup" aria-label="曲目熱門度難度">
                {(
                  [
                    { id: 'easy', label: '🌟 簡單 · 超熱門' },
                    { id: 'normal', label: '🎯 中等 · 熱門為主' },
                    { id: 'hard', label: '🔥 困難 · 偏冷門' },
                    { id: 'all', label: '🎲 全部混合' },
                  ] as Array<{ id: DifficultyFilter; label: string }>
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={!isHost}
                    className={`seg-btn ${(room.settings.difficultyFilter ?? 'all') === d.id ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ difficultyFilter: d.id })}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <CustomRulesDrawer
            mode="multi"
            settings={room.settings}
            songs={songs}
            catalogIndex={catalogIndex}
            eligibleCount={eligibleCount}
            disabled={!isHost}
            onPatch={handleRulePatch}
          />

          <div className="start-cta-bar">
            <div className="start-cta-meta">
              <strong>
                {isHost ? '你是房主，隨時可以開始對戰' : '等待房主按下開始對戰…'}
              </strong>
              <span className="muted-sm">
                {room.settings.questionCount} 題 · {room.settings.clipDurationSec} 秒 · 限時{' '}
                {room.settings.timeLimitSec} 秒
              </span>
            </div>
            {isHost && (
              <button
                type="button"
                className="btn-primary"
                style={{ minWidth: 190 }}
                disabled={eligibleCount < 1}
                onClick={async () => {
                  await sharedAudioController.unlock();
                  onStartGame();
                }}
              >
                🚀 開始線上對戰
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
