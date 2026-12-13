import { useState } from 'react';
import {
  ALL_CATEGORIES,
  CATEGORY_LABELS,
  type RoomPublicState,
  type RoomSettings,
  type SongCategory,
} from '../../shared/types';
import type { ArtistPack } from '../hooks/useCatalog';
import { sharedAudioController } from '../lib/audio';

interface MultiplayerLobbyProps {
  room: RoomPublicState;
  playerId: string;
  artistPacks: ArtistPack[];
  error?: string | null;
  onSetReady: (ready: boolean) => void;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onStartGame: () => void;
  onLeave: () => void;
}

export function MultiplayerLobby({
  room,
  playerId,
  artistPacks,
  error,
  onSetReady,
  onUpdateSettings,
  onStartGame,
  onLeave,
}: MultiplayerLobbyProps) {
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === playerId;
  const me = room.players.find((p) => p.id === playerId);
  const inviteUrl = `${window.location.origin}/?room=${room.code}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleToggleReady = async () => {
    await sharedAudioController.unlock();
    onSetReady(!me?.ready);
  };

  const toggleCategory = (cat: SongCategory) => {
    if (!isHost) return;
    const exists = room.settings.categories.includes(cat);
    const next = exists
      ? room.settings.categories.filter((c) => c !== cat)
      : [...room.settings.categories, cat];
    onUpdateSettings({ scopeType: 'categories', categories: next });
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

      <div className="home-grid">
        <section className="card panel-col">
          <h2 className="section-label">房間玩家（{room.players.length} / 12）</h2>
          <div className="player-list">
            {room.players.map((p) => (
              <div key={p.id} className={`player-row ${!p.connected ? 'offline' : ''}`}>
                <div className="player-name">
                  {room.hostId === p.id && <span className="crown">👑</span>}
                  <span>{p.nickname}</span>
                  {p.id === playerId && <span className="tag-me">你</span>}
                </div>
                <span className={`ready-pill ${p.ready ? 'ready' : ''}`}>
                  {!p.connected ? '已離線' : p.ready ? '✓ 已就緒' : '等待中'}
                </span>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              className={me?.ready ? 'btn-secondary full-width' : 'btn-primary full-width'}
              onClick={handleToggleReady}
            >
              {me?.ready ? '取消準備' : '🔊 準備完成（並解鎖音效）'}
            </button>
            <p className="muted-sm" style={{ margin: 0, textAlign: 'center' }}>
              手機瀏覽器請務必點擊「準備完成」解鎖自動播歌權限。
            </p>
          </div>
        </section>

        <section className="card panel-col">
          <h2 className="section-label">
            對戰規則設定 {!isHost && <span className="muted-sm">（由房主調整）</span>}
          </h2>

          <div className="segmented-row">
            <button
              type="button"
              disabled={!isHost}
              className={`seg-btn ${room.settings.scopeType === 'categories' ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ scopeType: 'categories' })}
            >
              依分類
            </button>
            <button
              type="button"
              disabled={!isHost}
              className={`seg-btn ${room.settings.scopeType === 'artist' ? 'active' : ''}`}
              onClick={() =>
                onUpdateSettings({
                  scopeType: 'artist',
                  artistJa: room.settings.artistJa ?? artistPacks[0]?.artistJa ?? null,
                })
              }
            >
              依歌手專場
            </button>
          </div>

          {room.settings.scopeType === 'categories' ? (
            <div className="chip-grid">
              {ALL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  disabled={!isHost}
                  className={`chip ${room.settings.categories.includes(cat) ? 'active' : ''}`}
                  onClick={() => toggleCategory(cat)}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          ) : (
            <select
              className="text-input"
              disabled={!isHost}
              value={room.settings.artistJa ?? ''}
              onChange={(e) =>
                onUpdateSettings({ scopeType: 'artist', artistJa: e.target.value || null })
              }
            >
              {artistPacks.map((a) => (
                <option key={a.artistJa} value={a.artistJa}>
                  {a.artistJa} ({a.count} 首)
                </option>
              ))}
            </select>
          )}

          <div className="difficulty-grid" style={{ marginTop: 14 }}>
            <div>
              <span className="mini-label">作答方式</span>
              <div className="segmented-row compact">
                {(['choice', 'typing', 'work'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={!isHost}
                    className={`seg-btn ${room.settings.answerMode === m ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ answerMode: m })}
                  >
                    {m === 'choice' ? '選擇題' : m === 'typing' ? '智能打字' : '猜動畫／日劇'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mini-label">題數</span>
              <div className="segmented-row compact">
                {([5, 10, 15] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={!isHost}
                    className={`seg-btn ${room.settings.questionCount === q ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ questionCount: q })}
                  >
                    {q} 題
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mini-label">片段秒數 / 每題限時</span>
              <div className="segmented-row compact">
                {([3, 5, 8] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={!isHost}
                    className={`seg-btn ${room.settings.clipDurationSec === s ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ clipDurationSec: s })}
                  >
                    聽 {s}s
                  </button>
                ))}
                {([15, 20, 30] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={!isHost}
                    className={`seg-btn ${room.settings.timeLimitSec === t ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ timeLimitSec: t })}
                  >
                    限 {t}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isHost ? (
            <button
              type="button"
              className="btn-primary full-width start-btn"
              onClick={async () => {
                await sharedAudioController.unlock();
                onStartGame();
              }}
            >
              ▶ 開始多人對戰
            </button>
          ) : (
            <div className="waiting-host-note">等待房主開始遊戲…</div>
          )}
        </section>
      </div>
    </div>
  );
}
