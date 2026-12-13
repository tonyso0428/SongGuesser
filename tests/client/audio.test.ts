import { describe, it, expect, vi } from 'vitest';
import { AudioController } from '../../src/lib/audio';

class FakeAudioElement {
  src = '';
  currentTime = 0;
  muted = false;
  paused = true;
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(event: string, cb: () => void) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
  }

  removeEventListener(event: string, cb: () => void) {
    this.listeners.get(event)?.delete(cb);
  }

  emit(event: string) {
    for (const cb of this.listeners.get(event) ?? []) cb();
  }

  load() {}

  async play() {
    if (this.src.includes('stale')) {
      this.emit('error');
      throw new Error('Media load failed');
    }
    this.paused = false;
  }

  pause() {
    this.paused = true;
  }
}

describe('src/lib/audio', () => {
  it('refreshes stale previewUrl via /api/preview/:id once and retries without unhandled rejection', async () => {
    const fakeEl = new FakeAudioElement();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          previewUrl: 'https://audio-ssl.itunes.apple.com/fresh.m4a',
          artworkUrl: 'https://is1-ssl.mzstatic.com/300x300bb.jpg',
        }),
        { status: 200 }
      )
    );

    const controller = new AudioController({
      createAudio: () => fakeEl as unknown as HTMLAudioElement,
      fetchFn: fetchMock,
    });

    const onError = vi.fn();
    await controller.playClip({
      previewUrl: 'https://audio-ssl.itunes.apple.com/stale.m4a',
      itunesTrackId: 555123,
      startOffset: 5,
      durationSec: 3,
      onError,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/preview/555123');
    expect(fakeEl.src).toBe('https://audio-ssl.itunes.apple.com/fresh.m4a');
    expect(fakeEl.paused).toBe(false);
    expect(onError).not.toHaveBeenCalled();
    controller.stop();
  });

  it('stops playback automatically when clip duration elapses', async () => {
    vi.useFakeTimers();
    const fakeEl = new FakeAudioElement();
    const controller = new AudioController({
      createAudio: () => fakeEl as unknown as HTMLAudioElement,
    });

    const onEnded = vi.fn();
    await controller.playClip({
      previewUrl: 'https://audio-ssl.itunes.apple.com/ok.m4a',
      itunesTrackId: 1001,
      startOffset: 4,
      durationSec: 3,
      onEnded,
    });

    expect(fakeEl.paused).toBe(false);
    vi.advanceTimersByTime(3050);
    expect(fakeEl.paused).toBe(true);
    expect(onEnded).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
