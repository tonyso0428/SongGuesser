import { useCallback, useEffect, useRef, useState } from 'react';
import type { SearchIndexEntry } from '../../shared/search';
import type { CooldownState } from '../../shared/cooldown';
import type { Song } from '../../shared/types';
import { sharedAudioController } from '../lib/audio';
import {
  advanceRound,
  extendClip,
  getNextClipDuration,
  getNextClipLabel,
  submitSingleAnswer,
  usePowerUp,
  type PowerUpType,
  type SingleSession,
} from '../lib/singlePlayer';
import { VinylPlayer } from './VinylPlayer';
import { AutocompleteInput } from './AutocompleteInput';

interface SingleGameViewProps {
  session: SingleSession;
  searchIndex: SearchIndexEntry[];
  cooldownState?: CooldownState;
  onUpdateSession: (next: SingleSession) => void;
  onExit: () => void;
}

export function SingleGameView({
  session,
  searchIndex,
  cooldownState,
  onUpdateSession,
  onExit,
}: SingleGameViewProps) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [typingFeedback, setTypingFeedback] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(session.settings.timeLimitSec);
  const roundOpenedAtRef = useRef<number>(Date.now());

  const round = session.rounds[session.currentIndex];
  const isRevealed = session.phase === 'reveal';

  const playCurrent = useCallback(
    (durationOverride?: number) => {
      if (!round) return;
      setAudioError(null);
      setPlaying(true);
      setProgress(0);
      const dur = durationOverride ?? session.currentClipDurationSec;
      void sharedAudioController.playClip({
        previewUrl: round.song.previewUrl,
        itunesTrackId: round.song.itunesTrackId,
        startOffset: round.startOffset,
        durationSec: dur,
        onProgress: setProgress,
        onEnded: () => setPlaying(false),
        onError: (msg) => {
          setPlaying(false);
          setAudioError(msg);
        },
      });
    },
    [round, session.currentClipDurationSec]
  );

  // Auto-play on new round, and auto-play an 8s chorus snippet on reveal!
  useEffect(() => {
    if (session.phase === 'playing' && round) {
      roundOpenedAtRef.current = Date.now();
      setTypingFeedback(null);
      setRemainingSec(session.settings.timeLimitSec);
      playCurrent(session.currentClipDurationSec);
    } else if (session.phase === 'reveal' && round) {
      setAudioError(null);
      setPlaying(true);
      setProgress(0);
      void sharedAudioController.playClip({
        previewUrl: round.song.previewUrl,
        itunesTrackId: round.song.itunesTrackId,
        startOffset: 8,
        durationSec: 8,
        onProgress: setProgress,
        onEnded: () => setPlaying(false),
        onError: () => setPlaying(false),
      });
    }
    return () => {
      sharedAudioController.stop();
    };
  }, [session.currentIndex, round?.song.id, session.phase]);

  // Countdown timer when timeLimitSec > 0
  useEffect(() => {
    if (session.phase !== 'playing' || session.settings.timeLimitSec <= 0) return;
    const deadline = roundOpenedAtRef.current + session.settings.timeLimitSec * 1000;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        clearInterval(timer);
        sharedAudioController.stop();
        setPlaying(false);
        onUpdateSession(
          submitSingleAnswer(session, null, session.settings.timeLimitSec * 1000)
        );
      }
    }, 250);
    return () => clearInterval(timer);
  }, [session.phase, session.currentIndex, session.settings.timeLimitSec, session, onUpdateSession]);

  // Keyboard shortcuts (Space replay, E extend, 1-9 choices, Enter next)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (!playing) playCurrent();
      } else if (e.key.toLowerCase() === 'e' && session.phase === 'playing') {
        if (getNextClipDuration(session.currentClipDurationSec) !== null && !playing) {
          const next = extendClip(session);
          onUpdateSession(next);
          playCurrent(next.currentClipDurationSec);
        }
      } else if (e.key === 'Enter' && session.phase === 'reveal') {
        onUpdateSession(advanceRound(session));
      } else if (session.phase === 'playing' && session.settings.answerMode !== 'typing') {
        const num = Number(e.key);
        if (num >= 1 && num <= round.choices.length) {
          const choice = round.choices[num - 1];
          if (choice && !session.eliminatedChoices.includes(choice.value)) {
            sharedAudioController.stop();
            setPlaying(false);
            onUpdateSession(
              submitSingleAnswer(session, choice.value, Date.now() - roundOpenedAtRef.current)
            );
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playing, playCurrent, round, session, onUpdateSession]);

  if (!round) return null;

  const handleExtend = () => {
    const next = extendClip(session);
    onUpdateSession(next);
    playCurrent(next.currentClipDurationSec);
  };

  const handlePowerUp = (type: PowerUpType) => {
    const next = usePowerUp(session, type, cooldownState);
    onUpdateSession(next);
    if (type === 'free_extend') {
      playCurrent(next.currentClipDurationSec);
    }
  };

  const handleChoiceClick = (value: string) => {
    if (session.phase !== 'playing') return;
    sharedAudioController.stop();
    setPlaying(false);
    onUpdateSession(submitSingleAnswer(session, value, Date.now() - roundOpenedAtRef.current));
  };

  const handleTypingSubmit = (song: Song) => {
    if (session.phase !== 'playing') return;
    if (song.id === round.song.id) {
      sharedAudioController.stop();
      setPlaying(false);
      onUpdateSession(submitSingleAnswer(session, song.id, Date.now() - roundOpenedAtRef.current));
    } else {
      setTypingFeedback(`「${song.titleJa}」不對，再聽看看！`);
    }
  };

  const handleGiveUp = () => {
    sharedAudioController.stop();
    setPlaying(false);
    onUpdateSession(submitSingleAnswer(session, null, Date.now() - roundOpenedAtRef.current));
  };

  const correctChoiceValue =
    session.settings.answerMode === 'work'
      ? round.song.workTitleZh ?? round.song.titleJa
      : round.song.id;

  const progressPct = ((session.currentIndex + (isRevealed ? 1 : 0)) / Math.max(1, session.rounds.length)) * 100;

  return (
    <div className="game-container">
      <div className="focus-stage">
        <div className="game-topbar">
          <button type="button" className="btn-secondary" onClick={onExit}>
            ← 返回首頁
          </button>
          <div className="game-progress">
            第 <strong>{session.currentIndex + 1}</strong> / {session.rounds.length} 題
            {session.mode === 'daily' && <span className="tag-daily">每日挑戰</span>}
          </div>
          <div className="game-score-box">
            {!isRevealed && session.settings.timeLimitSec > 0 && (
              <span className={`timer-pill ${remainingSec <= 5 ? 'urgent' : ''}`}>
                ⏱ {remainingSec}s
              </span>
            )}
            <span className="score-num">{session.score.toLocaleString()} 分</span>
            {session.combo > 1 && <span className="combo-badge">🔥 {session.combo} 連擊</span>}
          </div>
        </div>

        <div className="stage-progress-track" aria-hidden="true">
          <div className="stage-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        {/* Centered Vinyl Stage Card */}
        <div className="card player-stage-card">
          {isRevealed && round.song.artworkUrl && (
            <div
              className="reveal-ambient-bg"
              style={{ backgroundImage: `url(${round.song.artworkUrl})` }}
              aria-hidden="true"
            />
          )}

          <VinylPlayer
            playing={playing}
            progress={progress}
            durationSec={isRevealed ? 8 : session.currentClipDurationSec}
            revealed={isRevealed}
            artworkUrl={round.song.artworkUrl}
            canExtend={getNextClipDuration(session.currentClipDurationSec) !== null}
            nextExtendLabel={getNextClipLabel(session.currentClipDurationSec) ?? undefined}
            onPlayReplay={() => playCurrent(isRevealed ? 8 : session.currentClipDurationSec)}
            onExtend={!isRevealed ? handleExtend : undefined}
            audioError={audioError}
          />

          {!isRevealed && session.mode === 'classic' && (
            <div className="powerup-row">
              <button
                type="button"
                className="powerup-btn"
                disabled={session.powerUps.fifty_fifty <= 0}
                onClick={() => handlePowerUp('fifty_fifty')}
              >
                {session.settings.answerMode === 'typing' ? '💡 提示字' : '✂ 刪去一半'} (
                {session.powerUps.fifty_fifty})
              </button>
              <button
                type="button"
                className="powerup-btn"
                disabled={
                  session.powerUps.free_extend <= 0 ||
                  getNextClipDuration(session.currentClipDurationSec) === null
                }
                onClick={() => handlePowerUp('free_extend')}
              >
                ⏩ 免費延長 ({session.powerUps.free_extend})
              </button>
              <button
                type="button"
                className="powerup-btn"
                disabled={session.powerUps.swap_song <= 0}
                onClick={() => handlePowerUp('swap_song')}
              >
                ↻ 換一首 ({session.powerUps.swap_song})
              </button>
            </div>
          )}

          {isRevealed && (
            <div className="reveal-card">
              <div className={`reveal-banner ${session.lastAnswerCorrect ? 'ok' : 'miss'}`}>
                {session.lastAnswerCorrect
                  ? `🎉 答對了！ +${session.lastPointsEarned} 分`
                  : '😅 差一點！這首歌是：'}
              </div>

              <div className="reveal-song-row">
                {round.song.artworkUrl && (
                  <img src={round.song.artworkUrl} alt="" className="reveal-art" />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="reveal-song-title">{round.song.titleJa}</div>
                  {round.song.titleZh && round.song.titleZh !== round.song.titleJa && (
                    <div className="reveal-song-sub">{round.song.titleZh}</div>
                  )}
                  <div className="reveal-song-sub">
                    {round.song.artistJa}
                    {round.song.artistZh && round.song.artistZh !== round.song.artistJa
                      ? `（${round.song.artistZh}）`
                      : ''}{' '}
                    · {round.song.year}
                    {round.song.workTitleZh ? ` · 🎬 《${round.song.workTitleZh}》` : ''}
                  </div>
                  <a
                    href={round.song.appleMusicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="apple-link"
                  >
                    在 Apple Music 聽完整版 ↗
                  </a>
                </div>
              </div>

              <button
                type="button"
                className="btn-primary full-width"
                onClick={() => onUpdateSession(advanceRound(session))}
              >
                {session.currentIndex + 1 >= session.rounds.length ? '查看總結算 →' : '下一首 (Enter) →'}
              </button>
            </div>
          )}
        </div>

        {/* Centered Answer Section */}
        {!isRevealed && (
          <div className="card">
            {session.settings.answerMode === 'typing' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h3 className="section-label" style={{ marginBottom: 0 }}>
                  輸入歌名（支援中／英／日／羅馬音）
                </h3>
                {session.typingHintText && (
                  <div className="typing-hint-box">{session.typingHintText}</div>
                )}
                <AutocompleteInput
                  searchIndex={searchIndex}
                  feedback={typingFeedback}
                  onSubmitSong={handleTypingSubmit}
                  onGiveUp={handleGiveUp}
                />
              </div>
            ) : (
              <div>
                <div className="section-head-row" style={{ marginBottom: 12 }}>
                  <h3 className="section-label" style={{ marginBottom: 0 }}>
                    {session.settings.answerMode === 'work'
                      ? '🎬 這首歌出自哪部動漫、影集或電影？'
                      : '選出正確歌名（鍵盤 1–9 快速作答）'}
                  </h3>
                  <button type="button" className="btn-secondary mini-btn" onClick={handleGiveUp}>
                    跳過看答案
                  </button>
                </div>
                <div className={`choices-grid ${session.settings.optionCount === 9 ? 'cols-3' : ''}`}>
                  {round.choices.map((choice, idx) => {
                    const eliminated = session.eliminatedChoices.includes(choice.value);
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        className={`choice-card ${eliminated ? 'eliminated' : ''} ${
                          isRevealed && choice.value === correctChoiceValue ? 'correct' : ''
                        }`}
                        disabled={eliminated}
                        onClick={() => handleChoiceClick(choice.value)}
                      >
                        <span className="choice-num">{idx + 1}</span>
                        <div className="choice-text">
                          <div className="choice-title">{choice.label}</div>
                          {choice.sublabel && <div className="choice-sub">{choice.sublabel}</div>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
