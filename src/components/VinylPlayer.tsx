interface VinylPlayerProps {
  playing: boolean;
  progress: number; // 0..1
  durationSec: number;
  revealed: boolean;
  artworkUrl?: string;
  canExtend?: boolean;
  nextExtendLabel?: string;
  onPlayReplay: () => void;
  onExtend?: () => void;
  audioError?: string | null;
}

export function VinylPlayer({
  playing,
  progress,
  durationSec,
  revealed,
  artworkUrl,
  canExtend,
  nextExtendLabel,
  onPlayReplay,
  onExtend,
  audioError,
}: VinylPlayerProps) {
  const radius = 92;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(1, progress)));

  return (
    <div className="vinyl-wrapper">
      <button
        type="button"
        className="vinyl-button"
        onClick={onPlayReplay}
        aria-label={playing ? '播放中' : '點擊播放或重播片段'}
      >
        <svg viewBox="0 0 210 210" className="vinyl-ring-svg">
          <circle
            cx="105"
            cy="105"
            r={radius}
            fill="none"
            stroke="rgba(244,239,230,0.12)"
            strokeWidth="6"
          />
          <circle
            cx="105"
            cy="105"
            r={radius}
            fill="none"
            stroke="var(--gold)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 105 105)"
          />
        </svg>

        <div className={`vinyl-disc ${playing ? 'vinyl-spinning' : ''}`}>
          <div className="vinyl-grooves" />
          <div className="vinyl-label">
            {revealed && artworkUrl ? (
              <img src={artworkUrl} alt="專輯封面" className="vinyl-art" />
            ) : (
              <span className="vinyl-qmark">{playing ? '♫' : '?'}</span>
            )}
          </div>
        </div>
      </button>

      <div className="vinyl-status">
        {playing ? (
          <span className="status-playing">
            <span className="eq-bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            播放中 · {durationSec} 秒
          </span>
        ) : (
          <span className="status-idle">點擊唱片或按 Space 重播（{durationSec} 秒）</span>
        )}
      </div>

      {audioError && <p className="audio-error">{audioError}</p>}

      {!revealed && (
        <div className="vinyl-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={onPlayReplay}
            disabled={playing}
          >
            ↺ 重播
          </button>
          {onExtend && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onExtend}
              disabled={playing || !canExtend}
            >
              {canExtend ? `＋ 聽長一點（${nextExtendLabel}）` : '已聽最長片段 (12s)'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
