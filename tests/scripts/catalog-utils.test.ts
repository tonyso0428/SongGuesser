import { describe, it, expect } from 'vitest';
import type { Song } from '../../shared/types';
import {
  isExcludedVersion,
  normalizeTrackKey,
  parseReleaseYear,
  validateCatalog,
} from '../../scripts/catalog-utils';

describe('scripts/catalog-utils', () => {
  it('parses release year and rejects pre-1990', () => {
    expect(parseReleaseYear('1989-12-31T08:00:00Z')).toBe(1989);
    expect(parseReleaseYear('1990-01-01T08:00:00Z')).toBe(1990);
    expect(parseReleaseYear('invalid')).toBeNull();
  });

  it('excludes instrumental, karaoke, off vocal, live, and remix variants', () => {
    expect(isExcludedVersion('夜に駆ける (Instrumental)')).toBe(true);
    expect(isExcludedVersion('紅蓮華 -Off Vocal-')).toBe(true);
    expect(isExcludedVersion('Lemon (Karaoke)')).toBe(true);
    expect(isExcludedVersion('アイドル [Live at Budokan]')).toBe(true);
    expect(isExcludedVersion('夜に駆ける')).toBe(false);
    expect(isExcludedVersion('Pretender')).toBe(false);
  });

  it('normalizes track dedupe key consistently', () => {
    expect(normalizeTrackKey('夜に駆ける', 'YOASOBI')).toBe(
      normalizeTrackKey('夜に駆ける - Single', 'yoasobi')
    );
    expect(normalizeTrackKey('Bohemian Rhapsody - Remastered 2011', 'Queen')).toBe(
      normalizeTrackKey('Bohemian Rhapsody', 'Queen')
    );
    expect(normalizeTrackKey("Love Story (Taylor's Version)", 'Taylor Swift')).toBe(
      normalizeTrackKey('Love Story', 'Taylor Swift')
    );
    expect(normalizeTrackKey('Hotel California (2013 Remaster)', 'Eagles')).toBe(
      normalizeTrackKey('Hotel California', 'Eagles')
    );
    expect(normalizeTrackKey('Baby (feat. Ludacris)', 'Justin Bieber')).toBe(
      normalizeTrackKey('Baby', 'Justin Bieber')
    );
    expect(normalizeTrackKey('Moves Like Jagger (feat. Christina Aguilera)', 'Maroon 5')).toBe(
      normalizeTrackKey('Moves Like Jagger', 'Maroon 5')
    );
  });

  it('excludes English noise versions like sped up, slowed, lullaby, commentary, DJ Mixed, and key-shifted tracks', () => {
    expect(isExcludedVersion('Cruel Summer (Sped Up)')).toBe(true);
    expect(isExcludedVersion('Blinding Lights (Slowed + Reverb)')).toBe(true);
    expect(isExcludedVersion('Shape of You (Acoustic)')).toBe(true);
    expect(isExcludedVersion('Bohemian Rhapsody (Lullaby Version)')).toBe(true);
    expect(isExcludedVersion('Anti-Hero (Commentary)')).toBe(true);
    expect(isExcludedVersion('Bad Guy (Acapella)')).toBe(true);
    expect(isExcludedVersion('Levitating (Mixed)')).toBe(true);
    expect(isExcludedVersion('Sugar Daddy / Sugar [Mixed]')).toBe(true);
    expect(isExcludedVersion('アイデン貞貞メルトダウン -3Key(原曲歌手:えなこ)')).toBe(true);
    expect(isExcludedVersion('晴天 (+2Key)')).toBe(true);
    expect(isExcludedVersion('Cheerleader (Felix Jaehn Remix)')).toBe(true);
    expect(isExcludedVersion('Cheerleader (Felix Jaehn Remix)', { allowRemix: true })).toBe(false);
    expect(isExcludedVersion('Blinding Lights')).toBe(false);
    expect(isExcludedVersion('Live Forever')).toBe(false);
  });

  it('validates catalog constraints including year >= 1990 and all 7 categories', () => {
    const makeSong = (id: string, year: number, cat: Song['categories'][0]): Song => ({
      id,
      itunesTrackId: Number(id.replace(/\D/g, '')) || 1,
      titleJa: `Title ${id}`,
      titleZh: null,
      titleRomaji: `title ${id}`,
      aliases: [],
      artistJa: 'Artist',
      artistZh: null,
      artistRomaji: 'artist',
      year,
      categories: [cat],
      workTitleZh: null,
      workTitleJa: null,
      workType: null,
      previewUrl: 'https://audio-ssl.itunes.apple.com/test.m4a',
      artworkUrl: 'https://is1-ssl.mzstatic.com/test.jpg',
      appleMusicUrl: 'https://music.apple.com/jp/song/1',
      difficulty: 1,
    });

    const bad = validateCatalog([makeSong('1', 1989, 'jpop')]);
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('1990'))).toBe(true);

    const good = validateCatalog([
      makeSong('1', 1995, 'jpop'),
      makeSong('2', 1999, 'anime'),
      makeSong('3', 2005, 'drama'),
      makeSong('4', 2010, 'band'),
      makeSong('5', 2012, 'vocaloid'),
      makeSong('6', 2022, 'vtuber_utaite'),
      makeSong('7', 2021, 'citypop'),
    ]);
    expect(good.ok).toBe(true);
  });
});
