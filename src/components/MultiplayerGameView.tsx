import { useEffect, useState } from 'react';
import type { RoomPublicState, Song } from '../../shared/types';
import type { SearchIndexEntry } from '../../shared/search';
import { sharedAudioController } from '../lib/audio';
import { VinylPlayer } from './VinylPlayer';
import { AutocompleteInput } from './AutocompleteInput';

interface MultiplayerGameViewProps {
  room: RoomPublicState;
  playerId: string;
  searchIndex: SearchIndexEntry[];
  clockOffsetMs: number;
  feedback: { correct: boolean; locked: boolean; pointsEarned: number; message?: string } | null;
  onSubmitAnswer: (value: string) => void;
  onNextRound: () => void;
  onReturnToLobby: () => void;
  onLeave: () => void;
}

export function MultiplayerGameView({
  room,
  playerId,
  searchIndex,
  clockOffsetMs,
  feedback,
  onSubmitAnswer,
  onNextRound,
  onReturnToLobby,
  onLeave,
}: MultiplayerGameViewProps) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [replaySongId, setReplaySongId] = useState<string | null>(null);

  const isHost = room.hostId === playerId;
  const me = room.players.find((p) => p.id === playerId);
  const round = room.currentRound;

  // Ensure audio stops cleanly if user leaves multiplayer view
  useEffect(() => {
    return () => {
      sharedAudioController.stop();
    };
  }, []);

  // Preload audio during LOADING, play synchronized on PLAYING
  useEffect(() => {
    if (room.phase === 'LOADING' && round) {
      sharedAudioController.stop();
      setPlaying(false);
      setProgress(0);
      sharedAudioController.preload(round.previewUrl);
    } else if (room.phase === 'PLAYING' && round) {
      setAudioError(null);
      setPlaying(true);
      void sharedAudioController.playClip({
        previewUrl: round.previewUrl,
        itunesTrackId: round.itunesTrackId,
        startOffset: round.startOffset,
        durationSec: round.clipDurationSec,
        onProgress: setProgress,
        onEnded: () => setPlaying(false),
        onError: (msg) => {
          setPlaying(false);
          setAudioError(msg);
        },
      });
    } else if (room.phase === 'REVEAL' && room.reveal) {
      setPlaying(true);
      void sharedAudioController.playClip({
        previewUrl: room.reveal.song.previewUrl,
        itunesTrackId: room.reveal.song.itunesTrackId,
        startOffset: 8,
        durationSec: 6,
        onProgress: setProgress,
        onEnded: () => setPlaying(false),
      });
    } else if (room.phase === 'FINISHED') {
      sharedAudioController.stop();
      setPlaying(false);
    }
  }, [room.phase, round?.roundIndex]);

  // Countdown ticker
  useEffect(() => {
    if (room.phase !== 'PLAYING' || !round) return;
    const tick = () => {
      const serverNow = Date.now() + clockOffsetMs;
      const left = Math.max(0, Math.ceil((round.roundEndAt - serverNow) / 1000));
      setRemainingSec(left);
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [room.phase, round?.roundEndAt, clockOffsetMs]);

  if (room.phase === 'FINISHED') {
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    const top3 = sorted.slice(0, 3);
    const medals = ['🥇', '🥈', '🥉'];

    return (
      <div className="summary-container">
        <div className="card summary-hero">
          <h2 className="serif-title" style={{ marginTop: 0 }}>
            🏆 線上對戰最終排行（房號 {room.code}）
          </h2>

          <div className="podium-row">
            {top3.map((p, idx) => (
              <div key={p.id} className={`podium-card rank-${idx + 1}`}>
                <div className="podium-medal">{medals[idx]}</div>
                <div className="podium-name">{p.nickname}</div>
                <div className="podium-score">{p.score.toLocaleString()} 分</div>
              </div>
            ))}
          </div>

          <div className="leaderboard-list">
            {sorted.map((p, idx) => (
              <div key={p.id} className="lb-row">
                <span>
                  #{idx + 1} {p.nickname} {p.id === playerId ? '(你)' : ''}
                </span>
                <strong>{p.score.toLocaleString()} 分</strong>
              </div>
            ))}
          </div>

          <div className="summary-actions">
            {isHost && (
              <button type="button" className="btn-primary" onClick={onReturnToLobby}>
                ↻ 回到大廳再玩一局
              </button>
            )}
            <button type="button" className="btn-secondary" onClick={onLeave}>
              離開房間
            </button>
          </div>
        </div>

        <div className="card review-list-card">
          <h3 className="section-label">本局歌單復盤（{room.history.length} 首）</h3>
          <div className="review-list">
            {room.history.map((song, idx) => (
              <div key={`${song.id}-${idx}`} className="review-row">
                <span className="review-badge ok">{idx + 1}</span>
                {song.artworkUrl && <img src={song.artworkUrl} alt="" className="review-art" />}
                <div className="review-meta">
                  <div className="review-title">
                    {song.titleJa}
                    {song.titleZh && song.titleZh !== song.titleJa && (
                      <span className="ac-zh">（{song.titleZh}）</span>
                    )}
                  </div>
                  <div className="review-sub">
                    {song.artistJa} · {song.year}
                    {song.workTitleZh ? ` · 《${song.workTitleZh}》` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary mini-btn"
                  onClick={() => {
                    if (replaySongId === song.id) {
                      sharedAudioController.stop();
                      setReplaySongId(null);
                    } else {
                      setReplaySongId(song.id);
                      void sharedAudioController.playClip({
                        previewUrl: song.previewUrl,
                        itunesTrackId: song.itunesTrackId,
                        startOffset: 6,
                        durationSec: 12,
                        onEnded: () => setReplaySongId(null),
                        onError: () => setReplaySongId(null),
                      });
                    }
                  }}
                >
                  {replaySongId === song.id ? '⏹' : '▶'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const activePlayers = room.players.filter((p) => p.connected && p.status === 'active');
  const answeredCount = activePlayers.filter((p) =>
    room.settings.answerMode === 'typing' ? p.correctCurrentRound : p.answeredCurrentRound
  ).length;
  const isSpectating = me?.status === 'spectating';
  const isLocked =
    isSpectating ||
    Boolean(feedback?.locked) ||
    (room.settings.answerMode === 'typing'
      ? Boolean(me?.correctCurrentRound)
      : Boolean(me?.answeredCurrentRound));

  const currentNum = (round?.roundIndex ?? room.reveal?.roundIndex ?? 0) + 1;
  const totalNum = round?.totalRounds ?? room.settings.questionCount;
  const progressPct = (currentNum / Math.max(1, totalNum)) * 100;

  return (
    <div className="game-container">
      <div className="mp-focus-layout">
        <div className="mp-main-col">
          <div className="game-topbar">
            <button type="button" className="btn-secondary" onClick={onLeave}>
              ← 離開
            </button>
            <div className="game-progress">
              房號 <strong>{room.code}</strong> · 第 <strong>{currentNum}</strong> / {totalNum} 題
            </div>
            <div className="game-score-box">
              {room.phase === 'PLAYING' && (
                <span className={`timer-pill ${remainingSec <= 5 ? 'urgent' : ''}`}>
                  ⏱ {remainingSec}s
                </span>
              )}
              <span className="stat-pill">
                已答 {answeredCount}/{activePlayers.length}
              </span>
            </div>
          </div>

          <div className="stage-progress-track" aria-hidden="true">
            <div className="stage-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          {room.phase === 'LOADING' ? (
            <div className="card loading-stage" style={{ margin: '12px 0' }}>
              <h2 className="serif-title">🎧 準備聽歌…</h2>
              <p className="muted-sm">正在同步全體玩家音訊緩衝，馬上開播！</p>
            </div>
          ) : room.phase === 'REVEAL' && room.reveal ? (
            <>
              <div className="card player-stage-card">
                {room.reveal.song.artworkUrl && (
                  <div
                    className="reveal-ambient-bg"
                    style={{ backgroundImage: `url(${room.reveal.song.artworkUrl})` }}
                    aria-hidden="true"
                  />
                )}
                <VinylPlayer
                  playing={playing}
                  progress={progress}
                  durationSec={6}
                  revealed
                  artworkUrl={room.reveal.song.artworkUrl}
                  onPlayReplay={() => {
                    setPlaying(true);
                    void sharedAudioController.playClip({
                      previewUrl: room.reveal!.song.previewUrl,
                      itunesTrackId: room.reveal!.song.itunesTrackId,
                      startOffset: 8,
                      durationSec: 6,
                      onProgress: setProgress,
                      onEnded: () => setPlaying(false),
                      onError: (msg) => {
                        setPlaying(false);
                        setAudioError(msg);
                      },
                    });
                  }}
                />

                <div className="reveal-card">
                  {(() => {
                    const myResult = room.reveal.playerResults.find((r) => r.playerId === playerId);
                    if (!myResult) return null;
                    return (
                      <div className={`reveal-banner ${myResult.correct ? 'ok' : 'miss'}`}>
                        {myResult.correct
                          ? `🎉 你答對了！ +${myResult.pointsEarned} 分${myResult.isFirstCorrect ? '（⚡ 搶答第一！）' : ''}`
                          : '😅 這題沒答對，下一題加油！'}
                      </div>
                    );
                  })()}

                  <div className="reveal-song-row">
                    {room.reveal.song.artworkUrl && (
                      <img src={room.reveal.song.artworkUrl} alt="" className="reveal-art" />
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="reveal-song-title">{room.reveal.song.titleJa}</div>
                      {room.reveal.song.titleZh &&
                        room.reveal.song.titleZh !== room.reveal.song.titleJa && (
                          <div className="reveal-song-sub">{room.reveal.song.titleZh}</div>
                        )}
                      <div className="reveal-song-sub">
                        {room.reveal.song.artistJa} · {room.reveal.song.year}
                        {room.reveal.song.workTitleZh ? ` · 🎬 《${room.reveal.song.workTitleZh}》` : ''}
                      </div>
                    </div>
                  </div>

                  {isHost && (
                    <button
                      type="button"
                      className="btn-primary full-width"
                      onClick={onNextRound}
                    >
                      下一題 →
                    </button>
                  )}
                </div>
              </div>

              <div className="card">
                <h3 className="section-label">本題戰報</h3>
                <div className="leaderboard-list">
                  {room.reveal.playerResults.map((r) => (
                    <div key={r.playerId} className={`lb-row ${r.playerId === playerId ? 'me' : ''}`}>
                      <span>
                        {r.correct ? '✅' : '❌'} {r.nickname}{' '}
                        {r.isFirstCorrect && <span className="tag-daily">⚡ 搶答第一</span>}
                      </span>
                      <span>
                        {r.correct && r.answerMs !== null ? `${(r.answerMs / 1000).toFixed(1)}s · ` : ''}
                        <strong style={{ color: 'var(--gold-bright)' }}>+{r.pointsEarned}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            round && (
              <>
                <div className="card player-stage-card">
                  <VinylPlayer
                    playing={playing}
                    progress={progress}
                    durationSec={round.clipDurationSec}
                    revealed={false}
                    audioError={audioError}
                    onPlayReplay={() => {
                      setPlaying(true);
                      void sharedAudioController.playClip({
                        previewUrl: round.previewUrl,
                        itunesTrackId: round.itunesTrackId,
                        startOffset: round.startOffset,
                        durationSec: round.clipDurationSec,
                        onProgress: setProgress,
                        onEnded: () => setPlaying(false),
                      });
                    }}
                  />
                </div>

                <div className="card">
                  {isSpectating ? (
                    <div className="typing-hint-box" style={{ textAlign: 'center' }}>
                      👀 你在對局中途加入，本題觀戰中，下一題將自動加入搶答計分！
                    </div>
                  ) : isLocked ? (
                    <div className="typing-hint-box" style={{ textAlign: 'center', padding: '16px' }}>
                      🔒 已鎖定作答，等待全員完成或倒數結束後統一揭曉對錯與得分…
                    </div>
                  ) : round.answerMode === 'typing' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <h3 className="section-label" style={{ marginBottom: 0 }}>
                        輸入歌名搶答（支援中／英／日／羅馬音）
                      </h3>
                      <AutocompleteInput
                        searchIndex={searchIndex}
                        feedback={feedback?.message ?? null}
                        onSubmitSong={(song: Song) => onSubmitAnswer(song.id)}
                      />
                    </div>
                  ) : (
                    <div>
                      <h3 className="section-label">
                        {round.answerMode === 'work'
                          ? '🎬 快選出這首歌的動漫、影集或電影作品！'
                          : '越快答對越高分！選出正確歌名：'}
                      </h3>
                      <div className="choices-grid">
                        {round.options.map((opt, idx) => (
                          <button
                            key={opt.value}
                            type="button"
                            className="choice-card"
                            onClick={() => onSubmitAnswer(opt.value)}
                          >
                            <span className="choice-num">{idx + 1}</span>
                            <div className="choice-text">
                              <div className="choice-title">{opt.label}</div>
                              {opt.sublabel && <div className="choice-sub">{opt.sublabel}</div>}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )
          )}
        </div>

        {/* Sleek Right Sidebar Live Leaderboard */}
        <aside className="card mp-sidebar-lb" aria-label="即時積分榜">
          <h3 className="section-label" style={{ fontSize: '0.88rem', marginBottom: 10 }}>
            🏆 即時積分榜
          </h3>
          <div className="leaderboard-list">
            {room.players.map((p, idx) => (
              <div key={p.id} className={`lb-row ${p.id === playerId ? 'me' : ''}`}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <strong style={{ color: 'var(--ink-muted)' }}>#{idx + 1}</strong>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.nickname}
                  </span>
                  {room.phase === 'PLAYING' && p.answeredCurrentRound && (
                    <span title="已鎖定作答">🔒</span>
                  )}
                </span>
                <strong style={{ color: 'var(--gold-bright)', flexShrink: 0 }}>
                  {p.score.toLocaleString()}
                </strong>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
