import { describe, it, expect } from 'vitest';
import type { Song } from '../../shared/types';
import { getTaipeiDateKey, pickDailySongs } from '../../shared/prng';

const mockSongs: Song[] = Array.from({ length: 20 }, (_, i) => ({
  id: `s-${i}`,
  itunesTrackId: 100 + i,
  titleJa: `曲${i}`,
  titleZh: null,
  titleRomaji: `kyoku ${i}`,
  aliases: [],
  artistJa: `歌手${i}`,
  artistZh: null,
  artistRomaji: `kashu ${i}`,
  year: 2000 + i,
  categories: ['jpop'],
  workTitleZh: null,
  workTitleJa: null,
  workType: null,
  previewUrl: `https://example.com/${i}.m4a`,
  artworkUrl: `https://example.com/${i}.jpg`,
  appleMusicUrl: `https://example.com/${i}`,
  difficulty: 1,
}));

describe('shared/prng', () => {
  it('computes Taipei UTC+8 date key accurately', () => {
    const utcDate = new Date('2026-12-13T16:30:00Z');
    expect(getTaipeiDateKey(utcDate)).toBe('2026-12-14');
    const utcMorning = new Date('2026-12-13T05:00:00Z');
    expect(getTaipeiDateKey(utcMorning)).toBe('2026-12-13');
  });

  it('picks 5 deterministic unique songs for the same dateKey and differs across days', () => {
    const day1a = pickDailySongs(mockSongs, '2026-12-13', 5);
    const day1b = pickDailySongs(mockSongs, '2026-12-13', 5);
    const day2 = pickDailySongs(mockSongs, '2026-12-14', 5);

    expect(day1a.map((s) => s.id)).toEqual(day1b.map((s) => s.id));
    expect(new Set(day1a.map((s) => s.id)).size).toBe(5);
    expect(day1a.map((s) => s.id)).not.toEqual(day2.map((s) => s.id));
  });
});
