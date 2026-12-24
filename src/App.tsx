import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORIES_BY_LANGUAGE,
  type SingleGameSettings,
  type SongLanguage,
} from '../shared/types';
import { getTaipeiDateKey } from '../shared/prng';
import { recordPlayedSongs, type CooldownState } from '../shared/cooldown';
import { useCatalog } from './hooks/useCatalog';
import { useMultiplayerRoom } from './hooks/useMultiplayerRoom';
import { createSingleSession, type SingleSession } from './lib/singlePlayer';
import {
  getSavedNickname,
  getSavedTheme,
  getSingleCooldownState,
  saveDailyCompletion,
  saveNickname,
  savePersonalBest,
  saveSingleCooldownState,
  saveTheme,
  type ThemeMode,
} from './lib/storage';
import { sharedAudioController } from './lib/audio';
import { HomeSetup } from './components/HomeSetup';
import { SingleGameView } from './components/SingleGameView';
import { SingleSummaryView } from './components/SingleSummaryView';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { MultiplayerGameView } from './components/MultiplayerGameView';
import { AudioTestModal } from './components/AudioTestModal';
import { GlobalVolumeBar } from './components/GlobalVolumeBar';

const DEFAULT_SETTINGS: SingleGameSettings = {
  languages: ['ja', 'yue', 'zh', 'en'],
  scopeType: 'categories',
  categories: [
    ...CATEGORIES_BY_LANGUAGE.ja,
    ...CATEGORIES_BY_LANGUAGE.yue,
    ...CATEGORIES_BY_LANGUAGE.zh,
    ...CATEGORIES_BY_LANGUAGE.en,
  ],
  artists: [],
  artistDistractorMode: 'artist_only',
  yearMin: 1970,
  yearMax: 2026,
  questionCount: 10,
  answerMode: 'choice',
  clipPosition: 'random',
  clipDurationSec: 3,
  optionCount: 4,
  timeLimitSec: 0,
  smartDistractors: true,
  difficultyFilter: 'normal',
  difficultyPreset: 'normal',
  breadth: 45,
  depth: 38,
};

export function App() {
  const mp = useMultiplayerRoom();

  const [settings, setSettings] = useState<SingleGameSettings>(DEFAULT_SETTINGS);
  const activeLanguages: SongLanguage[] = useMemo(
    () => (mp.roomState ? mp.roomState.settings.languages : settings.languages),
    [mp.roomState?.settings.languages, settings.languages]
  );
  const [singleSession, setSingleSession] = useState<SingleSession | null>(null);
  const needSearchIndex = Boolean(
    (singleSession && singleSession.phase !== 'finished' && singleSession.settings.answerMode === 'typing') ||
      (mp.roomState && mp.roomState.phase !== 'LOBBY' && mp.roomState.settings.answerMode === 'typing')
  );
  const catalog = useCatalog(activeLanguages, needSearchIndex);
  const singleCooldownRef = useRef<CooldownState>(getSingleCooldownState());
  const lastRecordedRoundKeyRef = useRef<string | null>(null);
  const [isNewBest, setIsNewBest] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [showAudioTest, setShowAudioTest] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  // Invite URL detection: /?room=XXXX
  const [inviteCode, setInviteCode] = useState<string | null>(() => {
    const code = new URLSearchParams(window.location.search).get('room');
    return code && /^[A-Za-z0-9]{4}$/.test(code) ? code.toUpperCase() : null;
  });
  const [inviteNickname, setInviteNickname] = useState(() => getSavedNickname());

  useEffect(() => {
    if (singleSession?.phase === 'finished') {
      if (singleSession.mode === 'classic') {
        setIsNewBest(savePersonalBest(singleSession.score));
      } else if (singleSession.mode === 'daily' && singleSession.dateKey) {
        saveDailyCompletion({
          dateKey: singleSession.dateKey,
          score: singleSession.score,
          correct: singleSession.records.filter((r) => r.correct).length,
          total: singleSession.rounds.length,
        });
      }
    }
  }, [singleSession?.phase]);

  // Record each actually-played classic song into persistent cooldown (never reset on settings change)
  const currentClassicSongId =
    singleSession?.mode === 'classic'
      ? singleSession.rounds[singleSession.currentIndex]?.song.id ?? null
      : null;
  const currentClassicRoundKey =
    singleSession?.mode === 'classic' && currentClassicSongId
      ? `${singleSession.currentIndex}:${currentClassicSongId}`
      : null;

  useEffect(() => {
    if (!currentClassicSongId || !currentClassicRoundKey) {
      lastRecordedRoundKeyRef.current = null;
      return;
    }
    if (lastRecordedRoundKeyRef.current === currentClassicRoundKey) return;
    lastRecordedRoundKeyRef.current = currentClassicRoundKey;
    singleCooldownRef.current = recordPlayedSongs(singleCooldownRef.current, [
      currentClassicSongId,
    ]);
    saveSingleCooldownState(singleCooldownRef.current);
  }, [currentClassicSongId, currentClassicRoundKey]);

  const startSingle = async (mode: 'classic' | 'daily') => {
    setHomeError(null);
    await sharedAudioController.unlock();
    const res = createSingleSession(
      catalog.songs,
      settings,
      mode,
      mode === 'daily' ? getTaipeiDateKey() : undefined,
      mode === 'classic' ? singleCooldownRef.current : undefined
    );
    if (!res.ok) {
      setHomeError(res.error);
      return;
    }
    setIsNewBest(false);
    setSingleSession(res.session);
  };

  if (catalog.loading) {
    return (
      <main className="app-shell">
        <div className="card loading-stage">
          <h1 className="serif-title">音感日和 · 日語金曲猜歌站</h1>
          <p className="muted-sm">正在載入 1990 至今的日語曲庫…</p>
        </div>
      </main>
    );
  }

  if (catalog.error) {
    return (
      <main className="app-shell">
        <div className="card loading-stage">
          <h1 className="serif-title">音感日和</h1>
          <p className="audio-error">{catalog.error}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="top-navbar">
        <div className="nav-brand">
          <div className="brand-disc" aria-hidden="true">
            <span>●</span>
          </div>
          <div>
            <h1 className="serif-title brand-title">
              <span>音感</span>
              <span className="brand-accent">日和</span>
            </h1>
            <div className="brand-badge">
              {catalog.index
                ? `${catalog.index.totalSongs.toLocaleString()} 首 · ${catalog.index.languages.length} 語系曲庫`
                : '多語金曲猜歌站'}
            </div>
          </div>
        </div>
        <div className="nav-controls">
          <GlobalVolumeBar />
          <button
            type="button"
            className="icon-pill-btn"
            onClick={() => setShowAudioTest(true)}
            title="測試音訊播放"
          >
            🎧 音效測試
          </button>
          <button
            type="button"
            className="icon-pill-btn"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? '切換至淺色模式' : '切換至暗色模式'}
          >
            {theme === 'dark' ? '☀️ 淺色' : '🌙 暗色'}
          </button>
        </div>
      </header>
      {mp.roomState ? (
        mp.roomState.phase === 'LOBBY' ? (
          <MultiplayerLobby
            room={mp.roomState}
            playerId={mp.playerId}
            songs={catalog.songs}
            catalogIndex={catalog.index}
            error={mp.error}
            onSetReady={mp.setReady}
            onUpdateSettings={mp.updateSettings}
            onStartGame={mp.startGame}
            onLeave={() => {
              sharedAudioController.stop();
              mp.leaveRoom();
            }}
          />
        ) : (
          <MultiplayerGameView
            room={mp.roomState}
            playerId={mp.playerId}
            searchIndex={catalog.searchIndex}
            clockOffsetMs={mp.clockOffsetMs}
            feedback={mp.feedback}
            onSubmitAnswer={mp.submitAnswer}
            onNextRound={mp.nextRound}
            onReturnToLobby={mp.returnToLobby}
            onLeave={() => {
              sharedAudioController.stop();
              mp.leaveRoom();
            }}
          />
        )
      ) : inviteCode ? (
        <div className="card invite-card">
          <h2 className="serif-title" style={{ marginTop: 0 }}>
            ⚡ 加入朋友的對戰房間（{inviteCode}）
          </h2>
          <p className="muted-sm">輸入暱稱即可直接連線進入房間，免註冊！</p>
          <input
            type="text"
            className="text-input"
            maxLength={16}
            placeholder="輸入你的暱稱"
            value={inviteNickname}
            onChange={(e) => setInviteNickname(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setInviteCode(null);
                const url = new URL(window.location.href);
                url.searchParams.delete('room');
                window.history.replaceState({}, '', url.toString());
              }}
            >
              取消
            </button>
            <button
              type="button"
              className="btn-primary"
              style={{ flex: 1 }}
              onClick={async () => {
                const name = inviteNickname.trim() || '玩家';
                saveNickname(name);
                await sharedAudioController.unlock();
                mp.joinRoom(inviteCode, name);
                setInviteCode(null);
              }}
            >
              加入房間 {inviteCode} →
            </button>
          </div>
        </div>
      ) : singleSession ? (
        singleSession.phase === 'finished' ? (
          <SingleSummaryView
            session={singleSession}
            isNewBest={isNewBest}
            onPlayAgain={() => startSingle(singleSession.mode)}
            onBackHome={() => {
              sharedAudioController.stop();
              setSingleSession(null);
            }}
          />
        ) : (
          <SingleGameView
            session={singleSession}
            searchIndex={catalog.searchIndex}
            cooldownState={singleCooldownRef.current}
            onUpdateSession={setSingleSession}
            onExit={() => {
              sharedAudioController.stop();
              setSingleSession(null);
            }}
          />
        )
      ) : (
        <HomeSetup
          catalogIndex={catalog.index}
          loadingShard={catalog.loadingShard}
          songs={catalog.songs}
          categoryCounts={catalog.categoryCounts}
          artistPacks={catalog.artistPacks}
          allArtists={catalog.allArtists}
          settings={settings}
          onChangeSettings={setSettings}
          onStartClassic={() => startSingle('classic')}
          onStartDaily={() => startSingle('daily')}
          onCreateRoom={async (name) => {
            saveNickname(name);
            await sharedAudioController.unlock();
            await mp.createRoom(name);
          }}
          onJoinRoom={async (code, name) => {
            saveNickname(name);
            await sharedAudioController.unlock();
            mp.joinRoom(code, name);
          }}
          onOpenAudioTest={() => setShowAudioTest(true)}
          initialNickname={getSavedNickname()}
          errorMessage={homeError ?? mp.error}
        />
      )}

      {showAudioTest && (
        <AudioTestModal
          sampleSong={catalog.songs[0]}
          onClose={() => {
            sharedAudioController.stop();
            setShowAudioTest(false);
          }}
        />
      )}
    </main>
  );
}
