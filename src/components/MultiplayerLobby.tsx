import { useMemo, useState } from 'react';
import {
  type CatalogIndex,
  type RoomPublicState,
  type RoomSettings,
  type Song,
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

  const baseScopeSongs = useMemo(
    () => buildBaseScopePool(songs, room.settings),
    [
      songs,
      room.settings.languages,
      room.settings.scopeType,
      room.settings.categories,
      room.settings.artists,
      room.settings.yearMin,
      room.settings.yearMax,
      room.settings.answerMode,
    ]
  );

  const poolStats = useMemo(
    () => filterAndWeightPool(baseScopeSongs, room.settings, songs),
    [
      baseScopeSongs,
      songs,
      room.settings.languages,
      room.settings.scopeType,
      room.settings.artistDistractorMode,
      room.settings.yearMin,
      room.settings.yearMax,
      room.settings.answerMode,
      room.settings.optionCount,
      room.settings.difficultyPreset,
      room.settings.breadth,
      room.settings.depth,
      room.settings.difficultyFilter,
    ]
  );

  const eligibleCount = poolStats.eligible.length;
  const distinctDistractorWorkCount = useMemo(
    () => new Set(poolStats.distractorPool.map((s) => s.workTitleZh).filter(Boolean)).size,
    [poolStats.distractorPool]
  );
  const canStartMulti =
    eligibleCount >= 1 &&
    (room.settings.answerMode === 'work'
      ? distinctDistractorWorkCount >= room.settings.optionCount
      : room.settings.answerMode === 'typing'
        ? true
        : poolStats.distractorPool.length >= room.settings.optionCount);

  const resolvedDiff = useMemo(() => resolveDifficulty(room.settings), [
    room.settings.difficultyPreset,
    room.settings.breadth,
    room.settings.depth,
    room.settings.difficultyFilter,
  ]);
  const isHardFamily =
    resolvedDiff.preset === 'hard' ||
    resolvedDiff.preset === 'hard_breadth' ||
    resolvedDiff.preset === 'hard_depth';

  const applyDifficultyPreset = (presetKey: NamedDifficultyPreset) => {
    if (!isHost) return;
    const p = DIFFICULTY_PRESETS[presetKey];
    onUpdateSettings({
      difficultyPreset: p.id,
      breadth: p.breadth,
      depth: p.depth,
    });
  };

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
              className="difficulty-bar-wrap"
              style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}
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
                        disabled={!isHost}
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
                        disabled={!isHost}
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
                {eligibleCount.toLocaleString()} 首歌（進階自訂可微調 0–100 闊度與深度）
              </p>
            </div>
          </section>

          <CustomRulesDrawer
            mode="multi"
            settings={room.settings}
            songs={songs}
            catalogIndex={catalogIndex}
            eligibleCount={eligibleCount}
            unlockedArtistCount={poolStats.unlockedArtistCount}
            totalScopeArtistCount={poolStats.totalScopeArtistCount}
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
                disabled={!canStartMulti}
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
