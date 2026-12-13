import { useState } from 'react';
import type { Song } from '../../shared/types';
import { sharedAudioController } from '../lib/audio';

interface AudioTestModalProps {
  sampleSong?: Song;
  onClose: () => void;
}

export function AudioTestModal({ sampleSong, onClose }: AudioTestModalProps) {
  const [status, setStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [message, setMessage] = useState('點擊下方按鈕測試瀏覽器音訊與 Apple Music 試聽連線。');

  const runTest = async () => {
    setStatus('testing');
    setMessage('正在解鎖音訊並播放 3 秒測試片段…');
    await sharedAudioController.unlock();

    if (!sampleSong) {
      setStatus('error');
      setMessage('曲庫尚未載入完成，請稍後再試。');
      return;
    }

    await sharedAudioController.playClip({
      previewUrl: sampleSong.previewUrl,
      itunesTrackId: sampleSong.itunesTrackId,
      startOffset: 8,
      durationSec: 3,
      onEnded: () => {
        setStatus('ok');
        setMessage(`✅ 測試成功！已順利播放《${sampleSong.titleJa}》— ${sampleSong.artistJa}`);
      },
      onError: (err) => {
        setStatus('error');
        setMessage(`❌ ${err}`);
      },
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card card" onClick={(e) => e.stopPropagation()}>
        <h3 className="serif-title" style={{ marginTop: 0 }}>
          🔊 音訊與試聽來源檢查
        </h3>
        <p style={{ color: 'var(--text-muted)', lineHeight: 1.6 }}>{message}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button type="button" className="btn-secondary" onClick={onClose}>
            關閉
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={runTest}
            disabled={status === 'testing'}
          >
            {status === 'testing' ? '測試中…' : '▶ 播放測試片段'}
          </button>
        </div>
      </div>
    </div>
  );
}
