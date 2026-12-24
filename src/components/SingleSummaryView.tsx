import { useState } from 'react';
import { getRankTitle } from '../../shared/scoring';
import { sharedAudioController } from '../lib/audio';
import { buildDailyShareText, type SingleSession } from '../lib/singlePlayer';

interface SingleSummaryViewProps {
  session: SingleSession;
  isNewBest: boolean;
  onPlayAgain: () => void;
  onBackHome: () => void;
}

export function SingleSummaryView({
  session,
  isNewBest,
  onPlayAgain,
  onBackHome,
}: SingleSummaryViewProps) {
  const [copied, setCopied] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [onlyWrong, setOnlyWrong] = useState(false);

  const correctCount = session.records.filter((r) => r.correct).length;
  const rank = getRankTitle(correctCount, session.rounds.length, session.settings.languages);
  const avgSec =
    correctCount > 0
      ? (
          session.records
            .filter((r) => r.correct)
            .reduce((acc, r) => acc + r.elapsedMs, 0) /
          correctCount /
          1000
        ).toFixed(1)
      : '—';

  const emojiList = session.records.map((r) => (r.correct ? '🟩' : r.skipped ? '⬛' : '🟥'));
  const emojiRows: string[] = [];
  for (let i = 0; i < emojiList.length; i += 10) {
    emojiRows.push(emojiList.slice(i, i + 10).join(''));
  }
  const emojiBar = emojiRows.join('\n');
  const visibleRecords = onlyWrong
    ? session.records.filter((r) => !r.correct)
    : session.records;

  const handleCopyShare = async () => {
    const text =
      session.mode === 'daily' && session.dateKey
        ? buildDailyShareText(session, session.dateKey)
        : `🎧 音感日和 · 猜歌戰績\n${emojiBar} ${correctCount}/${session.rounds.length} · ${session.score} 分\n段位：${rank.title}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const togglePreview = (songId: string, previewUrl: string, trackId: number) => {
    if (playingId === songId) {
      sharedAudioController.stop();
      setPlayingId(null);
      return;
    }
    setPlayingId(songId);
    void sharedAudioController.playClip({
      previewUrl,
      itunesTrackId: trackId,
      startOffset: 6,
      durationSec: 12,
      onEnded: () => setPlayingId(null),
      onError: () => setPlayingId(null),
    });
  };

  return (
    <div className="summary-container">
      <div className="card summary-hero">
        <div className="summary-rank serif-title">{rank.title}</div>
        <p className="summary-subtitle">{rank.subtitle}</p>
        <div className="summary-score">
          {session.score.toLocaleString()} <span className="score-unit">分</span>
          {isNewBest && <span className="badge-newbest">新紀錄！</span>}
        </div>
        <div className="emoji-bar-grid">
          {emojiRows.map((row, idx) => (
            <div key={idx} className="emoji-bar">
              {row}
            </div>
          ))}
        </div>

        <div className="summary-metrics">
          <div>
            <strong>
              {correctCount}/{session.rounds.length}
            </strong>
            <span>答對題數</span>
          </div>
          <div>
            <strong>{session.maxCombo}</strong>
            <span>最高連擊</span>
          </div>
          <div>
            <strong>{avgSec}s</strong>
            <span>平均答對秒數</span>
          </div>
        </div>

        <div className="summary-actions">
          <button type="button" className="btn-secondary" onClick={handleCopyShare}>
            {copied ? '✅ 已複製戰績文字' : '📋 複製戰績分享'}
          </button>
          <button type="button" className="btn-primary" onClick={onPlayAgain}>
            ↻ 再玩一局
          </button>
          <button type="button" className="btn-secondary" onClick={onBackHome}>
            返回首頁
          </button>
        </div>
      </div>

      <div className="card review-list-card">
        <div className="section-head-row">
          <h3 className="section-label" style={{ marginBottom: 0 }}>
            本局歌單復盤（{visibleRecords.length} 首）
          </h3>
          <div className="review-filter-row">
            <button
              type="button"
              className={`chip ${!onlyWrong ? 'active' : ''}`}
              onClick={() => setOnlyWrong(false)}
            >
              全部 ({session.records.length})
            </button>
            <button
              type="button"
              className={`chip ${onlyWrong ? 'active' : ''}`}
              onClick={() => setOnlyWrong(true)}
            >
              只看答錯 ({session.records.length - correctCount})
            </button>
          </div>
        </div>
        <div className="review-list" style={{ marginTop: 12 }}>
          {visibleRecords.map((rec, idx) => (
            <div key={`${rec.song.id}-${idx}`} className="review-row">
              <span className={`review-badge ${rec.correct ? 'ok' : 'miss'}`}>
                {idx + 1}
              </span>
              {rec.song.artworkUrl && (
                <img src={rec.song.artworkUrl} alt="" className="review-art" />
              )}
              <div className="review-meta">
                <div className="review-title">
                  {rec.song.titleJa}
                  {rec.song.titleZh && rec.song.titleZh !== rec.song.titleJa && (
                    <span className="ac-zh">（{rec.song.titleZh}）</span>
                  )}
                </div>
                <div className="review-sub">
                  {rec.song.artistJa} · {rec.song.year}
                  {rec.song.workTitleZh ? ` · 《${rec.song.workTitleZh}》` : ''}
                </div>
              </div>
              <div className="review-controls">
                <button
                  type="button"
                  className="btn-secondary mini-btn"
                  onClick={() =>
                    togglePreview(rec.song.id, rec.song.previewUrl, rec.song.itunesTrackId)
                  }
                >
                  {playingId === rec.song.id ? '⏹' : '▶'}
                </button>
                <a
                  href={rec.song.appleMusicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary mini-btn"
                >
                  ↗
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
