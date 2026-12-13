import { describe, it, expect } from 'vitest';
import type { SingleGameSettings, Song } from '../../shared/types';
import {
  advanceRound,
  buildDailyShareText,
  createSingleSession,
  extendClip,
  filterSongsForSettings,
  generateChoices,
  submitSingleAnswer,
  usePowerUp,
} from '../../src/lib/singlePlayer';
import { createSeededRng } from '../../shared/prng';

function makeSong(overrides: Partial<Song> & { id: string }): Song {
  return {
    itunesTrackId: Number(overrides.id.replace(/\D/g, '')) || 1,
    titleJa: `曲_${overrides.id}`,
    titleZh: `歌曲_${overrides.id}`,
    titleRomaji: `kyoku ${overrides.id}`,
    aliases: [],
    artistJa: 'YOASOBI',
    artistZh: 'YOASOBI',
    artistRomaji: 'yoasobi',
    year: 2020,
    categories: ['jpop'],
    workTitleZh: null,
    workTitleJa: null,
    workType: null,
    previewUrl: `https://audio-ssl.itunes.apple.com/${overrides.id}.m4a`,
    artworkUrl: `https://is1-ssl.mzstatic.com/${overrides.id}.jpg`,
    appleMusicUrl: `https://music.apple.com/${overrides.id}`,
    difficulty: 1,
    ...overrides,
  };
}

const defaultSettings: SingleGameSettings = {
  scopeType: 'categories',
  categories: ['jpop', 'anime'],
  artistJa: null,
  yearMin: 1990,
  yearMax: 2026,
  answerMode: 'choice',
  clipPosition: 'random',
  clipDurationSec: 3,
  optionCount: 4,
  timeLimitSec: 0,
};

describe('src/lib/singlePlayer', () => {
  it('filters only songs with workTitleZh in work mode and blocks insufficient pool', () => {
    const vocaloidOnly = Array.from({ length: 12 }, (_, i) =>
      makeSong({ id: `v-${i}`, categories: ['vocaloid'], workTitleZh: null })
    );
    const settings: SingleGameSettings = {
      ...defaultSettings,
      categories: ['vocaloid'],
      answerMode: 'work',
    };
    expect(filterSongsForSettings(vocaloidOnly, settings)).toHaveLength(0);
    const result = createSingleSession(vocaloidOnly, settings, 'classic');
    expect(result.ok).toBe(false);
  });

  it('never generates duplicate work titles as choices in work mode', () => {
    const songs: Song[] = [
      makeSong({ id: 'a1', categories: ['anime'], workTitleZh: '鬼滅之刃', workType: 'anime' }),
      makeSong({ id: 'a2', categories: ['anime'], workTitleZh: '鬼滅之刃', workType: 'anime' }),
      makeSong({ id: 'a3', categories: ['anime'], workTitleZh: '鬼滅之刃', workType: 'anime' }),
      makeSong({ id: 'a4', categories: ['anime'], workTitleZh: '葬送的芙莉蓮', workType: 'anime' }),
      makeSong({ id: 'a5', categories: ['anime'], workTitleZh: '咒術迴戰', workType: 'anime' }),
      makeSong({ id: 'a6', categories: ['anime'], workTitleZh: '進擊的巨人', workType: 'anime' }),
    ];
    const choices = generateChoices(songs[0], songs, 4, 'work', createSeededRng('test'));
    expect(choices).toHaveLength(4);
    const values = choices.map((c) => c.value);
    expect(new Set(values).size).toBe(4);
    expect(values).toContain('鬼滅之刃');
  });

  it('supports 3s -> 6s -> 12s extension progression and free_extend powerup', () => {
    const songs = Array.from({ length: 15 }, (_, i) => makeSong({ id: `s-${i}` }));
    const res = createSingleSession(songs, defaultSettings, 'classic');
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    let session = res.session;
    expect(session.currentClipDurationSec).toBe(3);

    // Paid extend 1: 3 -> 6
    session = extendClip(session);
    expect(session.currentClipDurationSec).toBe(6);
    expect(session.extensionsUsed).toBe(1);

    // Free extend: 6 -> 12 without incrementing penalty extensionsUsed
    session = usePowerUp(session, 'free_extend');
    expect(session.currentClipDurationSec).toBe(12);
    expect(session.extensionsUsed).toBe(1);
    expect(session.powerUps.free_extend).toBe(0);

    // Further extend does nothing past 12s
    const afterCap = extendClip(session);
    expect(afterCap.currentClipDurationSec).toBe(12);
  });

  it('supports fifty_fifty / typing hint and swap_song powerups', () => {
    const songs = Array.from({ length: 15 }, (_, i) => makeSong({ id: `s-${i}` }));
    const res = createSingleSession(songs, defaultSettings, 'classic');
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    let session = res.session;
    session = usePowerUp(session, 'fifty_fifty');
    expect(session.eliminatedChoices.length).toBe(2);
    expect(session.powerUps.fifty_fifty).toBe(0);

    const originalSongId = session.rounds[0].song.id;
    session = usePowerUp(session, 'swap_song');
    expect(session.rounds[0].song.id).not.toBe(originalSongId);
    expect(session.powerUps.swap_song).toBe(0);
  });

  it('creates 5-song deterministic daily challenge with powerups disabled and share text', () => {
    const songs = Array.from({ length: 15 }, (_, i) => makeSong({ id: `s-${i}` }));
    const res1 = createSingleSession(songs, defaultSettings, 'daily', '2026-12-13');
    const res2 = createSingleSession(songs, defaultSettings, 'daily', '2026-12-13');
    expect(res1.ok && res2.ok).toBe(true);
    if (!res1.ok || !res2.ok) return;

    expect(res1.session.rounds).toHaveLength(5);
    expect(res1.session.rounds.map((r) => r.song.id)).toEqual(
      res2.session.rounds.map((r) => r.song.id)
    );
    expect(res1.session.powerUps).toEqual({ fifty_fifty: 0, free_extend: 0, swap_song: 0 });

    let session = submitSingleAnswer(res1.session, res1.session.rounds[0].song.id, 2000);
    expect(session.records[0].correct).toBe(true);
    session = advanceRound(session);
    expect(session.currentIndex).toBe(1);

    const share = buildDailyShareText(session, '2026-12-13');
    expect(share).toContain('2026-12-13');
    expect(share).toContain('🟩');
  });
});
