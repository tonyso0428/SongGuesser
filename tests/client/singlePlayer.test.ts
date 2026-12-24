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
import { createCooldownState, recordPlayedSongs } from '../../shared/cooldown';
import { buildSearchIndex, searchSongs } from '../../shared/search';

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
  languages: ['ja'],
  scopeType: 'categories',
  categories: ['jpop', 'anime'],
  artists: [],
  artistDistractorMode: 'artist_only',
  yearMin: 1990,
  yearMax: 2026,
  questionCount: 10,
  answerMode: 'choice',
  clipPosition: 'random',
  clipDurationSec: 3,
  optionCount: 4,
  timeLimitSec: 0,
  smartDistractors: true,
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

  it('supports multi-artist selection and custom 25-question sessions with extra powerups', () => {
    const songs: Song[] = [
      ...Array.from({ length: 15 }, (_, i) => makeSong({ id: `a-${i}`, artistJa: 'Ado' })),
      ...Array.from({ length: 15 }, (_, i) => makeSong({ id: `y-${i}`, artistJa: 'YOASOBI' })),
      ...Array.from({ length: 10 }, (_, i) => makeSong({ id: `o-${i}`, artistJa: 'Other' })),
    ];
    const settings: SingleGameSettings = {
      ...defaultSettings,
      scopeType: 'artist',
      artists: ['Ado', 'YOASOBI'],
      questionCount: 25,
    };
    const filtered = filterSongsForSettings(songs, settings);
    expect(filtered).toHaveLength(30);
    expect(filtered.every((s) => s.artistJa === 'Ado' || s.artistJa === 'YOASOBI')).toBe(true);

    const res = createSingleSession(songs, settings, 'classic');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.session.rounds).toHaveLength(25);
    expect(res.session.powerUps).toEqual({ fifty_fifty: 2, free_extend: 2, swap_song: 2 });
  });

  it('picks smart distractors matching vocalType and category before falling back', () => {
    const answer = makeSong({
      id: 'jp-ans',
      artistJa: 'Ado',
      categories: ['jpop'],
      vocalType: 'female_solo',
    });
    const sameTypeSongs = [
      makeSong({ id: 'jp-f1', artistJa: 'Aimer', categories: ['jpop'], vocalType: 'female_solo' }),
      makeSong({ id: 'jp-f2', artistJa: 'LiSA', categories: ['jpop'], vocalType: 'female_solo' }),
      makeSong({ id: 'jp-f3', artistJa: 'milet', categories: ['jpop'], vocalType: 'female_solo' }),
    ];
    const vocaloidSongs = [
      makeSong({ id: 'voc-1', artistJa: 'DECO*27', categories: ['vocaloid'], vocalType: 'vocaloid' }),
      makeSong({ id: 'voc-2', artistJa: 'Kanaria', categories: ['vocaloid'], vocalType: 'vocaloid' }),
      makeSong({ id: 'voc-3', artistJa: 'ピノキオピー', categories: ['vocaloid'], vocalType: 'vocaloid' }),
    ];
    const pool = [answer, ...sameTypeSongs, ...vocaloidSongs];
    const choices = generateChoices(answer, pool, 4, 'choice', createSeededRng('smart'), true);
    const chosenIds = choices.map((c) => c.value);
    expect(chosenIds).toContain('jp-ans');
    expect(chosenIds).toContain('jp-f1');
    expect(chosenIds).toContain('jp-f2');
    expect(chosenIds).toContain('jp-f3');
    expect(chosenIds.some((id) => id.startsWith('voc-'))).toBe(false);
  });

  it('balances song picks across unevenly sized categories', () => {
    const songs: Song[] = [
      ...Array.from({ length: 100 }, (_, i) => makeSong({ id: `jp-${i}`, categories: ['jpop'] })),
      ...Array.from({ length: 10 }, (_, i) => makeSong({ id: `dr-${i}`, categories: ['drama'] })),
    ];
    const settings: SingleGameSettings = {
      ...defaultSettings,
      scopeType: 'categories',
      categories: ['jpop', 'drama'],
      questionCount: 10,
    };
    const res = createSingleSession(songs, settings, 'classic');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const dramaCount = res.session.rounds.filter((r) => r.song.categories.includes('drama')).length;
    const jpopCount = res.session.rounds.filter((r) => r.song.categories.includes('jpop')).length;
    expect(dramaCount).toBe(5);
    expect(jpopCount).toBe(5);
  });

  it('supports artist_only vs normal distractor modes in artist scope', () => {
    const songs: Song[] = [
      ...Array.from({ length: 5 }, (_, i) =>
        makeSong({ id: `v-${i}`, artistJa: 'Vaundy', vocalType: 'male_solo', categories: ['jpop'] })
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        makeSong({ id: `k-${i}`, artistJa: '米津玄師', vocalType: 'male_solo', categories: ['jpop'] })
      ),
    ];

    const onlyRes = createSingleSession(
      songs,
      { ...defaultSettings, scopeType: 'artist', artists: ['Vaundy'], artistDistractorMode: 'artist_only' },
      'classic'
    );
    expect(onlyRes.ok).toBe(true);
    if (onlyRes.ok) {
      expect(
        onlyRes.session.rounds[0].choices.every((c) => c.value.startsWith('v-'))
      ).toBe(true);
    }

    const normalRes = createSingleSession(
      songs,
      { ...defaultSettings, scopeType: 'artist', artists: ['Vaundy'], artistDistractorMode: 'normal' },
      'classic'
    );
    expect(normalRes.ok).toBe(true);
    if (normalRes.ok) {
      expect(
        normalRes.session.rounds[0].choices.some((c) => c.value.startsWith('k-'))
      ).toBe(true);
    }
  });

  it('balances multi-language mix (ja + yue) and isolates same-language distractors', () => {
    const songs: Song[] = [
      ...Array.from({ length: 40 }, (_, i) =>
        makeSong({
          id: `ja-${i}`,
          language: 'ja',
          categories: ['jpop'],
          vocalType: 'male_solo',
          year: 2020,
        })
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        makeSong({
          id: `yue-${i}`,
          language: 'yue',
          categories: ['canto_classic'],
          vocalType: 'male_solo',
          year: 1985,
        })
      ),
    ];

    const res = createSingleSession(
      songs,
      {
        ...defaultSettings,
        languages: ['ja', 'yue'],
        categories: ['jpop', 'canto_classic'],
        yearMin: 1975,
        questionCount: 10,
      },
      'classic'
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const jaCount = res.session.rounds.filter((r) => r.song.language === 'ja').length;
    const yueCount = res.session.rounds.filter((r) => r.song.language === 'yue').length;
    expect(jaCount).toBe(5);
    expect(yueCount).toBe(5);

    // Cantonese round choices must all be Cantonese (never mixed with Japanese!)
    const yueRound = res.session.rounds.find((r) => r.song.language === 'yue')!;
    expect(yueRound.choices.every((c) => c.value.startsWith('yue-'))).toBe(true);
  });

  it('excludes workOnly OST/BGM tracks from normal/daily modes but includes them in work mode', () => {
    const songs: Song[] = [
      ...Array.from({ length: 6 }, (_, i) =>
        makeSong({ id: `norm-${i}`, language: 'ja', categories: ['anime'], workTitleZh: null })
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        makeSong({
          id: `bgm-${i}`,
          language: 'ja',
          categories: ['anime'],
          workOnly: true,
          workTitleZh: `作品_${i}`,
          workType: 'anime',
        })
      ),
    ];

    const normalFiltered = filterSongsForSettings(songs, {
      ...defaultSettings,
      answerMode: 'choice',
      categories: ['anime'],
    });
    expect(normalFiltered.some((s) => s.workOnly)).toBe(false);

    const typingFiltered = filterSongsForSettings(songs, {
      ...defaultSettings,
      answerMode: 'typing',
      categories: ['anime'],
    });
    expect(typingFiltered.some((s) => s.workOnly)).toBe(false);

    const workFiltered = filterSongsForSettings(songs, {
      ...defaultSettings,
      answerMode: 'work',
      categories: ['anime'],
    });
    expect(workFiltered).toHaveLength(4);
    expect(workFiltered.every((s) => s.workOnly)).toBe(true);
  });

  it('avoids repeating cooled-down songs in classic mode while leaving daily mode deterministic', () => {
    const songs = Array.from({ length: 30 }, (_, i) =>
      makeSong({ id: `cd-${i + 1}`, categories: ['jpop'] })
    );
    const playedIds = songs.slice(0, 10).map((s) => s.id);
    const cooldownState = recordPlayedSongs(createCooldownState(), playedIds);
    const playedSet = new Set(playedIds);

    const classicRes = createSingleSession(
      songs,
      { ...defaultSettings, categories: ['jpop'], questionCount: 10 },
      'classic',
      undefined,
      cooldownState,
      'classic-seed-1'
    );
    expect(classicRes.ok).toBe(true);
    if (!classicRes.ok) return;
    for (const r of classicRes.session.rounds) {
      expect(playedSet.has(r.song.id)).toBe(false);
    }

    // Daily mode must ignore cooldownState completely
    const dailyNoCd = createSingleSession(songs, defaultSettings, 'daily', '2026-12-19');
    const dailyWithCd = createSingleSession(
      songs,
      defaultSettings,
      'daily',
      '2026-12-19',
      cooldownState
    );
    expect(dailyNoCd.ok && dailyWithCd.ok).toBe(true);
    if (!dailyNoCd.ok || !dailyWithCd.ok) return;
    expect(dailyWithCd.session.rounds.map((r) => r.song.id)).toEqual(
      dailyNoCd.session.rounds.map((r) => r.song.id)
    );
  });

  it('prefers non-cooldown songs when using swap_song power-up', () => {
    const songs = Array.from({ length: 15 }, (_, i) =>
      makeSong({ id: `sw-${i + 1}`, categories: ['jpop'] })
    );
    const res = createSingleSession(
      songs,
      { ...defaultSettings, categories: ['jpop'], questionCount: 10 },
      'classic',
      undefined,
      createCooldownState(),
      'swap-seed'
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const sessionIds = new Set(res.session.rounds.map((r) => r.song.id));
    const unused = songs.filter((s) => !sessionIds.has(s.id));
    expect(unused).toHaveLength(5);

    // Put 4 of the 5 unused songs into cooldown; leave only unused[4] fresh
    const cd = recordPlayedSongs(
      createCooldownState(),
      unused.slice(0, 4).map((s) => s.id)
    );
    const swapped = usePowerUp(res.session, 'swap_song', cd);
    expect(swapped.rounds[0].song.id).toBe(unused[4].id);
  });

  it('preserves classic cooldown across category switches', () => {
    const jpop = Array.from({ length: 30 }, (_, i) =>
      makeSong({ id: `jp-${i + 1}`, categories: ['jpop'] })
    );
    const anime = Array.from({ length: 12 }, (_, i) =>
      makeSong({ id: `an-${i + 1}`, categories: ['anime'] })
    );
    const catalog = [...jpop, ...anime];

    let cd = createCooldownState();
    const g1 = createSingleSession(
      catalog,
      { ...defaultSettings, categories: ['jpop'], questionCount: 10 },
      'classic',
      undefined,
      cd,
      'g1'
    );
    expect(g1.ok).toBe(true);
    if (!g1.ok) return;
    const g1Ids = g1.session.rounds.map((r) => r.song.id);
    cd = recordPlayedSongs(cd, g1Ids);

    // Switch to anime
    const g2 = createSingleSession(
      catalog,
      { ...defaultSettings, categories: ['anime'], questionCount: 10 },
      'classic',
      undefined,
      cd,
      'g2'
    );
    expect(g2.ok).toBe(true);
    if (!g2.ok) return;
    cd = recordPlayedSongs(
      cd,
      g2.session.rounds.map((r) => r.song.id)
    );

    // Switch back to jpop -> g1 songs must still be excluded
    const g3 = createSingleSession(
      catalog,
      { ...defaultSettings, categories: ['jpop'], questionCount: 10 },
      'classic',
      undefined,
      cd,
      'g3'
    );
    expect(g3.ok).toBe(true);
    if (!g3.ok) return;
    const g1Set = new Set(g1Ids);
    for (const r of g3.session.rounds) {
      expect(g1Set.has(r.song.id)).toBe(false);
    }
  });

  it('supports English shard filtering (1970+), ja+en balanced mix, same-language distractors, and Chinese alias search', () => {
    const jaSongs = Array.from({ length: 12 }, (_, i) =>
      makeSong({
        id: `ja-e-${i + 1}`,
        language: 'ja',
        artistJa: `日本歌手${i % 4}`,
        categories: ['jpop'],
        vocalType: 'female_solo',
        year: 2020,
      })
    );
    const enSongs = Array.from({ length: 12 }, (_, i) =>
      makeSong({
        id: `en-${i + 1}`,
        language: 'en',
        titleJa: i === 0 ? 'Bohemian Rhapsody' : `English Hit ${i + 1}`,
        titleZh: null,
        titleRomaji: '',
        artistJa: i === 0 ? 'Queen' : 'Taylor Swift',
        artistZh: i === 0 ? '皇后合唱團' : '泰勒絲',
        artistRomaji: i === 0 ? 'queen' : 'taylor swift',
        categories: i === 0 ? ['en_classic', 'en_rock'] : ['en_pop'],
        vocalType: i === 0 ? 'band_male' : 'female_solo',
        year: i === 0 ? 1975 : 2022,
      })
    );
    const all = [...jaSongs, ...enSongs];

    const res = createSingleSession(
      all,
      {
        ...defaultSettings,
        languages: ['ja', 'en'],
        categories: ['jpop', 'en_classic', 'en_pop'],
        yearMin: 1970,
        questionCount: 10,
      },
      'classic',
      undefined,
      createCooldownState(),
      'en-mix-seed'
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.session.rounds.filter((r) => r.song.language === 'ja')).toHaveLength(5);
    expect(res.session.rounds.filter((r) => r.song.language === 'en')).toHaveLength(5);

    const enRound = res.session.rounds.find((r) => r.song.language === 'en')!;
    expect(enRound.choices.every((c) => c.value.startsWith('en-'))).toBe(true);

    // Traditional Chinese artist alias search must find English songs
    const index = buildSearchIndex(enSongs);
    const hits = searchSongs(index, '泰勒絲');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].artistJa).toBe('Taylor Swift');
  });

  it('filters songs accurately by difficultyFilter (easy=Tier1, normal=Tier1+2, hard=Tier3, all=1+2+3)', () => {
    const songs: Song[] = [
      makeSong({ id: 'd1-a', difficulty: 1, categories: ['jpop'] }),
      makeSong({ id: 'd1-b', difficulty: 1, categories: ['jpop'] }),
      makeSong({ id: 'd2-a', difficulty: 2, categories: ['jpop'] }),
      makeSong({ id: 'd2-b', difficulty: 2, categories: ['jpop'] }),
      makeSong({ id: 'd3-a', difficulty: 3, categories: ['jpop'] }),
      makeSong({ id: 'd3-b', difficulty: 3, categories: ['jpop'] }),
    ];

    const easy = filterSongsForSettings(songs, { ...defaultSettings, difficultyFilter: 'easy' });
    expect(easy.map((s) => s.id)).toEqual(['d1-a', 'd1-b']);

    const normal = filterSongsForSettings(songs, { ...defaultSettings, difficultyFilter: 'normal' });
    expect(normal.map((s) => s.id)).toEqual(['d1-a', 'd1-b', 'd2-a', 'd2-b']);

    const hard = filterSongsForSettings(songs, { ...defaultSettings, difficultyFilter: 'hard' });
    expect(hard.map((s) => s.id)).toEqual(['d3-a', 'd3-b']);

    const all = filterSongsForSettings(songs, { ...defaultSettings, difficultyFilter: 'all' });
    expect(all).toHaveLength(6);
  });

  it('allows starting a 1-round 4-choice session at extreme B=0, D=0 by widening distractorPool', () => {
    const rankedCatalog: Song[] = [];
    for (let a = 1; a <= 10; a++) {
      for (let s = 1; s <= 6; s++) {
        rankedCatalog.push(
          makeSong({
            id: `rk-a${a}-s${s}`,
            artistJa: `Star_${a}`,
            titleJa: `Hit_${a}_${s}`,
            categories: ['jpop'],
            artistRank: a,
            songRank: s,
            difficulty: a <= 2 && s <= 2 ? 1 : 2,
          })
        );
      }
    }

    const res = createSingleSession(
      rankedCatalog,
      {
        ...defaultSettings,
        categories: ['jpop'],
        questionCount: 10,
        optionCount: 4,
        difficultyPreset: 'custom',
        breadth: 0,
        depth: 0,
      },
      'classic',
      undefined,
      createCooldownState(),
      'extreme-zero'
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.session.rounds).toHaveLength(1);
    expect(res.session.rounds[0].song.id).toBe('rk-a1-s1');
    expect(res.session.rounds[0].choices).toHaveLength(4);
    expect(res.session.rounds[0].choices.some((c) => c.value === 'rk-a1-s1')).toBe(true);
  });

  it('produces distinct pools for hard_breadth (85/20) vs hard_depth (20/85)', () => {
    const rankedCatalog: Song[] = [];
    for (let a = 1; a <= 20; a++) {
      for (let s = 1; s <= 20; s++) {
        rankedCatalog.push(
          makeSong({
            id: `bd-a${a}-s${s}`,
            artistJa: `Artist_${a}`,
            titleJa: `Track_${a}_${s}`,
            categories: ['jpop'],
            artistRank: a,
            songRank: s,
          })
        );
      }
    }

    const breadthPool = filterSongsForSettings(rankedCatalog, {
      ...defaultSettings,
      categories: ['jpop'],
      difficultyPreset: 'hard_breadth',
      breadth: 85,
      depth: 20,
    });
    const depthPool = filterSongsForSettings(rankedCatalog, {
      ...defaultSettings,
      categories: ['jpop'],
      difficultyPreset: 'hard_depth',
      breadth: 20,
      depth: 85,
    });

    const breadthArtists = new Set(breadthPool.map((s) => s.artistJa));
    const depthArtists = new Set(depthPool.map((s) => s.artistJa));
    const maxBreadthSongRank = Math.max(...breadthPool.map((s) => s.songRank ?? 0));
    const maxDepthSongRank = Math.max(...depthPool.map((s) => s.songRank ?? 0));

    expect(breadthArtists.size).toBeGreaterThan(depthArtists.size * 3);
    expect(maxDepthSongRank).toBeGreaterThan(maxBreadthSongRank * 3);
  });
});
