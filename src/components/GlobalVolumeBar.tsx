import { useCallback, useEffect, useState } from 'react';
import { sharedAudioController } from '../lib/audio';

export function GlobalVolumeBar() {
  const [volume, setVolume] = useState(() => Math.round(sharedAudioController.getVolume() * 100));
  const [muted, setMuted] = useState(() => sharedAudioController.isMuted());

  const handleVolumeChange = (nextPct: number) => {
    setVolume(nextPct);
    sharedAudioController.setVolume(nextPct / 100);
    setMuted(sharedAudioController.isMuted());
  };

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      sharedAudioController.setMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleMute]);

  const icon = muted || volume === 0 ? '🔇' : volume < 45 ? '🔉' : '🔊';

  return (
    <div className="global-volume-bar" role="region" aria-label="全局音量控制">
      <button
        type="button"
        className="volume-mute-btn"
        onClick={handleToggleMute}
        title={muted ? '取消靜音 (M)' : '靜音 (M)'}
      >
        {icon}
      </button>
      <input
        type="range"
        className="volume-slider"
        min={0}
        max={100}
        step={1}
        value={muted ? 0 : volume}
        aria-label="全局音量"
        onChange={(e) => handleVolumeChange(Number(e.target.value))}
      />
      <span className="volume-pct">{muted ? '靜音' : `${volume}%`}</span>
    </div>
  );
}
