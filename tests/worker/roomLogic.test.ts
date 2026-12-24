import { describe, it, expect } from 'vitest';
import type { Song } from '../../shared/types';
import { generateRoomCode, RoomEngine } from '../../worker/roomLogic';

const mockCatalog: Song[] = Array.from({ length: 20 }, (_, i) => ({
  id: `jp-${i + 1}`,
  itunesTrackId: 1000 + i,
  titleJa: `曲名${i + 1}`,
  titleZh: `中文曲名${i + 1}`,
  titleRomaji: `kyokumei ${i + 1}`,
  aliases: [],
  artistJa: `歌手${(i % 5) + 1}`,
  artistZh: null,
  artistRomaji: `kashu ${(i % 5) + 1}`,
  year: 2015 + (i % 10),
  categories: ['jpop', 'anime'],
  workTitleZh: `作品${i + 1}`,
  workTitleJa: `作品JA${i + 1}`,
  workType: 'anime',
  previewUrl: `https://audio-ssl.itunes.apple.com/${i + 1}.m4a`,
  artworkUrl: `https://is1-ssl.mzstatic.com/${i + 1}.jpg`,
  appleMusicUrl: `https://music.apple.com/${i + 1}`,
  difficulty: 1,
}));

describe('worker/roomLogic', () => {
  it('generates 4-char room codes without ambiguous 0/O/1/I chars', () => {
    for (let i = 0; i < 100; i++) {
      expect(generateRoomCode()).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
    }
  });

  it('scores faster player higher with first-correct bonus while later player still scores', () => {
    const engine = new RoomEngine('ABCD');
    engine.joinPlayer('p1', '小紅', 1000);
    engine.joinPlayer('p2', '小白', 1000);
    engine.joinPlayer('p3', '小藍', 1000);
    engine.updateSettings('p1', { questionCount: 5, timeLimitSec: 20, answerMode: 'choice' });

    const start = engine.startGame('p1', mockCatalog, 1000);
    expect(start.ok).toBe(true);
    expect(engine.getPhase()).toBe('LOADING');

    // Advance from LOADING (2s) -> PLAYING at t=3000
    engine.onAlarm(3000);
    expect(engine.getPhase()).toBe('PLAYING');

    const correctId = engine.getCurrentAnswerValue()!;
    const wrongId = mockCatalog.find((s) => s.id !== correctId)!.id;

    // p1 answers correctly at t=5000 (2s elapsed) -> first correct!
    const fb1 = engine.submitAnswer('p1', correctId, 5000);
    expect(fb1.correct).toBe(true);
    expect(fb1.pointsEarned).toBeGreaterThan(1000);

    // p2 answers correctly at t=13000 (10s elapsed) -> later correct still scores above 500 floor
    const fb2 = engine.submitAnswer('p2', correctId, 13000);
    expect(fb2.correct).toBe(true);
    expect(fb2.pointsEarned).toBeGreaterThan(500);
    expect(fb2.pointsEarned).toBeLessThan(1000);
    expect(fb1.pointsEarned).toBeGreaterThan(fb2.pointsEarned);

    // p3 answers wrong
    const fb3 = engine.submitAnswer('p3', wrongId, 14000);
    expect(fb3.correct).toBe(false);
    expect(fb3.pointsEarned).toBe(0);
  });

  it('lets late joiner spectate current round without blocking early reveal and activates next round', () => {
    const engine = new RoomEngine('EFGH');
    engine.joinPlayer('p1', '房主', 1000);
    engine.joinPlayer('p2', '隊友', 1000);
    engine.updateSettings('p1', { questionCount: 5, timeLimitSec: 20, answerMode: 'choice' });
    engine.startGame('p1', mockCatalog, 1000);
    engine.onAlarm(3000); // PLAYING

    // p3 joins mid-round -> spectating
    const join3 = engine.joinPlayer('p3', '遲到朋友', 4000);
    expect(join3.ok).toBe(true);
    const snapMid = engine.getPublicSnapshot(4000);
    expect(snapMid.players.find((p) => p.id === 'p3')?.status).toBe('spectating');

    // p1 and p2 both answer -> triggers early reveal (1s grace) without waiting for p3
    const correctId = engine.getCurrentAnswerValue()!;
    engine.submitAnswer('p1', correctId, 5000);
    const res2 = engine.submitAnswer('p2', correctId, 6000);
    expect(res2.earlyRevealAt).toBe(7000);

    // Alarm at 7000 -> REVEAL
    engine.onAlarm(7000);
    expect(engine.getPhase()).toBe('REVEAL');

    // Host advances to next round -> LOADING -> p3 becomes active!
    engine.hostNextRound('p1', 8000);
    expect(engine.getPhase()).toBe('LOADING');
    const snapNext = engine.getPublicSnapshot(8000);
    expect(snapNext.players.find((p) => p.id === 'p3')?.status).toBe('active');
  });

  it('transfers host automatically on disconnect and preserves score on reconnect', () => {
    const engine = new RoomEngine('JKLM');
    engine.joinPlayer('p1', '房主', 1000);
    engine.joinPlayer('p2', '二號', 1000);
    engine.startGame('p1', mockCatalog, 1000);
    engine.onAlarm(3000);

    const correctId = engine.getCurrentAnswerValue()!;
    engine.submitAnswer('p1', correctId, 4000);

    // Host disconnects mid-round
    engine.disconnectPlayer('p1', 5000);
    expect(engine.getPublicSnapshot(5000).hostId).toBe('p2');

    // During PLAYING, score/correctness of current round stays hidden until REVEAL
    engine.joinPlayer('p1', '房主', 6000);
    expect(engine.getPublicSnapshot(6000).players.find((p) => p.id === 'p1')?.score).toBe(0);

    // After REVEAL, p1's earned score is revealed and preserved!
    engine.onAlarm(23000);
    expect(engine.getPublicSnapshot(23000).players.find((p) => p.id === 'p1')?.score).toBeGreaterThan(500);
  });

  it('enforces max 12 players and allows unlimited retries in typing mode', () => {
    const engine = new RoomEngine('NPQR');
    for (let i = 1; i <= 12; i++) {
      expect(engine.joinPlayer(`p${i}`, `玩家${i}`, 1000).ok).toBe(true);
    }
    expect(engine.joinPlayer('p13', '第十三人', 1000).ok).toBe(false);

    engine.updateSettings('p1', { answerMode: 'typing', questionCount: 5, timeLimitSec: 20 });
    engine.startGame('p1', mockCatalog, 1000);
    engine.onAlarm(3000);

    const correctId = engine.getCurrentAnswerValue()!;
    const wrongId = mockCatalog.find((s) => s.id !== correctId)!.id;

    // First wrong guess in typing mode does NOT lock out the player
    const fbWrong = engine.submitAnswer('p1', wrongId, 4000);
    expect(fbWrong.correct).toBe(false);
    expect(fbWrong.locked).toBe(false);

    // Second guess succeeds!
    const fbRight = engine.submitAnswer('p1', correctId, 6000);
    expect(fbRight.correct).toBe(true);
    expect(fbRight.locked).toBe(true);
  });

  it('prunes disconnected players while in LOBBY so seats are freed', () => {
    const engine = new RoomEngine('PRUN');
    engine.joinPlayer('p1', '房主', 1000);
    engine.joinPlayer('p2', '暫離者', 1000);
    expect(engine.getPublicSnapshot(1000).players).toHaveLength(2);

    engine.disconnectPlayer('p2', 2000);
    expect(engine.getPublicSnapshot(2000).players).toHaveLength(1);
    expect(engine.getPublicSnapshot(2000).players[0].id).toBe('p1');
  });

  it('avoids repeating played songs across consecutive games in the same room', () => {
    const bigCatalog: Song[] = Array.from({ length: 30 }, (_, i) => ({
      ...mockCatalog[0],
      id: `bg-${i + 1}`,
      itunesTrackId: 2000 + i,
      titleJa: `大庫曲${i + 1}`,
      categories: ['jpop'],
    }));

    const playFullGame = (engine: RoomEngine, startNow: number): string[] => {
      const res = engine.startGame('p1', bigCatalog, startNow);
      expect(res.ok).toBe(true);
      const played: string[] = [];
      let t = startNow;
      while (engine.getPhase() !== 'FINISHED') {
        t += 2000;
        engine.onAlarm(t); // LOADING -> PLAYING
        const ans = engine.getCurrentAnswerValue();
        if (ans) played.push(ans);
        t += 20000;
        engine.onAlarm(t); // PLAYING -> REVEAL
        t += 6000;
        engine.onAlarm(t); // REVEAL -> LOADING or FINISHED
      }
      return played;
    };

    const engine = new RoomEngine('COOL', 'seed-room-1');
    engine.joinPlayer('p1', '房主', 1000);
    engine.updateSettings('p1', { questionCount: 10, categories: ['jpop'] });

    const game1 = playFullGame(engine, 1000);
    expect(game1).toHaveLength(10);
    expect(engine.getPublicSnapshot(500000).roomPlayedCount).toBe(10);

    engine.returnToLobby('p1');
    const game2 = playFullGame(engine, 600000);
    expect(game2).toHaveLength(10);
    expect(engine.getPublicSnapshot(1200000).roomPlayedCount).toBe(20);

    const game1Set = new Set(game1);
    for (const id of game2) {
      expect(game1Set.has(id)).toBe(false);
    }
  });

  it('preserves room cooldown history when switching topics/artists between games', () => {
    const mixedCatalog: Song[] = [
      ...Array.from({ length: 30 }, (_, i) => ({
        ...mockCatalog[0],
        id: `jp-pool-${i + 1}`,
        itunesTrackId: 3000 + i,
        titleJa: `流行${i + 1}`,
        artistJa: `PopArtist${i % 6}`,
        categories: ['jpop'] as Song['categories'],
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        ...mockCatalog[0],
        id: `artist-pool-${i + 1}`,
        itunesTrackId: 4000 + i,
        titleJa: `專屬${i + 1}`,
        artistJa: 'YOASOBI',
        categories: ['anime'] as Song['categories'],
      })),
    ];

    const playGame = (engine: RoomEngine, startNow: number): string[] => {
      const res = engine.startGame('p1', mixedCatalog, startNow);
      expect(res.ok).toBe(true);
      const played: string[] = [];
      let t = startNow;
      while (engine.getPhase() !== 'FINISHED') {
        t += 2000;
        engine.onAlarm(t);
        const ans = engine.getCurrentAnswerValue();
        if (ans) played.push(ans);
        t += 20000;
        engine.onAlarm(t);
        t += 6000;
        engine.onAlarm(t);
      }
      return played;
    };

    const engine = new RoomEngine('SWCH', 'seed-switch');
    engine.joinPlayer('p1', '房主', 1000);

    // Game 1: J-Pop (30 songs, 10 rounds)
    engine.updateSettings('p1', {
      scopeType: 'categories',
      categories: ['jpop'],
      questionCount: 10,
    });
    const game1 = playGame(engine, 1000);
    engine.returnToLobby('p1');

    // Game 2: Switch to small YOASOBI artist pool (8 songs, 5 rounds)
    engine.updateSettings('p1', {
      scopeType: 'artist',
      artists: ['YOASOBI'],
      questionCount: 5,
    });
    const game2 = playGame(engine, 500000);
    expect(game2).toHaveLength(5);
    engine.returnToLobby('p1');

    // Game 3: Switch BACK to J-Pop (30 songs, 10 rounds) -> Game 1 songs MUST still be cooled down!
    engine.updateSettings('p1', {
      scopeType: 'categories',
      categories: ['jpop'],
      questionCount: 10,
    });
    const game3 = playGame(engine, 1000000);
    expect(game3).toHaveLength(10);

    const game1Set = new Set(game1);
    for (const id of game3) {
      expect(game1Set.has(id)).toBe(false);
    }
  });

  it('preserves cooldown state across exportCooldownState and loadCooldownState', () => {
    const bigCatalog: Song[] = Array.from({ length: 24 }, (_, i) => ({
      ...mockCatalog[0],
      id: `pers-${i + 1}`,
      itunesTrackId: 5000 + i,
      titleJa: `持久曲${i + 1}`,
      categories: ['jpop'],
    }));

    const engine1 = new RoomEngine('PERS', 'seed-p1');
    engine1.joinPlayer('p1', '房主', 1000);
    engine1.updateSettings('p1', { questionCount: 10, categories: ['jpop'] });
    engine1.startGame('p1', bigCatalog, 1000);

    const game1: string[] = [];
    let t = 1000;
    while (engine1.getPhase() !== 'FINISHED') {
      t += 2000;
      engine1.onAlarm(t);
      const ans = engine1.getCurrentAnswerValue();
      if (ans) game1.push(ans);
      t += 20000;
      engine1.onAlarm(t);
      t += 6000;
      engine1.onAlarm(t);
    }

    const exported = engine1.exportCooldownState();

    // Simulate Durable Object restart
    const engine2 = new RoomEngine('PERS', 'seed-p2');
    engine2.loadCooldownState(exported);
    engine2.joinPlayer('p1', '房主', 500000);
    engine2.updateSettings('p1', { questionCount: 10, categories: ['jpop'] });
    engine2.startGame('p1', bigCatalog, 500000);

    const game2: string[] = [];
    t = 500000;
    while (engine2.getPhase() !== 'FINISHED') {
      t += 2000;
      engine2.onAlarm(t);
      const ans = engine2.getCurrentAnswerValue();
      if (ans) game2.push(ans);
      t += 20000;
      engine2.onAlarm(t);
      t += 6000;
      engine2.onAlarm(t);
    }

    const game1Set = new Set(game1);
    for (const id of game2) {
      expect(game1Set.has(id)).toBe(false);
    }
  });

  it('supports updating breadth/depth settings and starts cleanly at B=0, D=0 with 4 choices', () => {
    const rankedCatalog: Song[] = [];
    for (let a = 1; a <= 10; a++) {
      for (let s = 1; s <= 6; s++) {
        rankedCatalog.push({
          ...mockCatalog[0],
          id: `mp-a${a}-s${s}`,
          itunesTrackId: 7000 + a * 100 + s,
          titleJa: `MP曲_${a}_${s}`,
          artistJa: `MP歌手_${a}`,
          categories: ['jpop'],
          artistRank: a,
          songRank: s,
        });
      }
    }

    const engine = new RoomEngine('BD00', 'seed-bd00');
    engine.joinPlayer('p1', '房主', 1000);
    engine.updateSettings('p1', {
      categories: ['jpop'],
      questionCount: 10,
      optionCount: 4,
      breadth: 0,
      depth: 0,
    });

    const snapLobby = engine.getPublicSnapshot(1000);
    expect(snapLobby.settings.breadth).toBe(0);
    expect(snapLobby.settings.depth).toBe(0);
    expect(snapLobby.settings.difficultyPreset).toBe('custom');

    const start = engine.startGame('p1', rankedCatalog, 1000);
    expect(start.ok).toBe(true);
    engine.onAlarm(3000);
    const snapPlaying = engine.getPublicSnapshot(3500);
    expect(snapPlaying.currentRound?.totalRounds).toBe(1);
    expect(snapPlaying.currentRound?.options).toHaveLength(4);
    expect(engine.getCurrentAnswerValue()).toBe('mp-a1-s1');
  });
});
