export interface PlayClipOptions {
  previewUrl: string;
  itunesTrackId: number;
  startOffset: number;
  durationSec: number;
  onProgress?: (progress: number) => void;
  onEnded?: () => void;
  onError?: (message: string) => void;
}

export interface AudioControllerDeps {
  createAudio?: () => HTMLAudioElement;
  fetchFn?: typeof fetch;
}

// 44-byte minimal silent WAV data URI for unlocking mobile browser audio on user gesture
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const VOLUME_STORAGE_KEY = 'jp_song_guesser_volume';
const MUTED_STORAGE_KEY = 'jp_song_guesser_muted';
const DEFAULT_VOLUME = 0.7;

export class AudioController {
  private audio: HTMLAudioElement | null = null;
  private createAudio: () => HTMLAudioElement;
  private fetchFn: typeof fetch;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private progressTimer: ReturnType<typeof setInterval> | null = null;
  private refreshedUrls = new Map<number, string>();
  private muted = false;
  private volume = DEFAULT_VOLUME;
  private playToken = 0;

  constructor(deps: AudioControllerDeps = {}) {
    this.createAudio = deps.createAudio ?? (() => new Audio());
    this.fetchFn = deps.fetchFn ?? ((input, init) => fetch(input, init));
    this.loadSavedAudioPrefs();
  }

  private loadSavedAudioPrefs() {
    try {
      if (typeof localStorage === 'undefined') return;
      const savedVol = localStorage.getItem(VOLUME_STORAGE_KEY);
      if (savedVol !== null) {
        const parsed = Number(savedVol);
        if (Number.isFinite(parsed)) {
          this.volume = Math.max(0, Math.min(1, parsed));
        }
      }
      const savedMuted = localStorage.getItem(MUTED_STORAGE_KEY);
      if (savedMuted === '1') {
        this.muted = true;
      }
    } catch {
      // ignore storage errors
    }
  }

  private getAudio(): HTMLAudioElement {
    if (!this.audio) {
      this.audio = this.createAudio();
      this.audio.muted = this.muted;
      this.audio.volume = this.volume;
    }
    return this.audio;
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(nextVolume: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(nextVolume) ? nextVolume : DEFAULT_VOLUME));
    this.volume = clamped;
    if (clamped > 0 && this.muted) {
      this.muted = false;
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(MUTED_STORAGE_KEY, '0');
      } catch {
        // ignore
      }
    }
    if (this.audio) {
      this.audio.volume = this.volume;
      this.audio.muted = this.muted;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(VOLUME_STORAGE_KEY, String(this.volume));
      }
    } catch {
      // ignore
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.audio) {
      this.audio.muted = muted;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MUTED_STORAGE_KEY, muted ? '1' : '0');
      }
    } catch {
      // ignore
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  async unlock(): Promise<boolean> {
    try {
      const el = this.getAudio();
      el.src = SILENT_WAV_DATA_URI;
      await el.play();
      el.pause();
      return true;
    } catch {
      return false;
    }
  }

  preload(previewUrl: string) {
    try {
      const el = this.getAudio();
      if (el.src !== previewUrl) {
        el.src = previewUrl;
        el.load();
      }
    } catch {
      // Ignore preload errors; playClip handles refresh fallback
    }
  }

  stop() {
    this.playToken += 1;
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    if (this.progressTimer) {
      clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
    if (this.audio) {
      try {
        this.audio.pause();
      } catch {
        // Ignore pause errors
      }
    }
  }

  private async tryStart(el: HTMLAudioElement, url: string, startOffset: number): Promise<void> {
    if (el.src !== url) {
      el.src = url;
      el.load();
    }
    try {
      el.currentTime = startOffset;
    } catch {
      // Some browsers reject setting currentTime before metadata loads; retry after play starts
    }
    await el.play();
    try {
      if (Math.abs(el.currentTime - startOffset) > 1.2) {
        el.currentTime = startOffset;
      }
    } catch {
      // Ignore seek restriction
    }
  }

  async playClip(options: PlayClipOptions): Promise<void> {
    this.stop();
    const token = ++this.playToken;
    const el = this.getAudio();
    el.muted = this.muted;
    el.volume = this.volume;

    const initialUrl = this.refreshedUrls.get(options.itunesTrackId) ?? options.previewUrl;

    try {
      await this.tryStart(el, initialUrl, options.startOffset);
      if (token !== this.playToken) {
        el.pause();
        return;
      }
    } catch {
      if (token !== this.playToken) return;
      // Attempt one-time preview refresh via Worker proxy
      try {
        const res = await this.fetchFn(`/api/preview/${options.itunesTrackId}`);
        if (token !== this.playToken) return;
        if (!res.ok) {
          options.onError?.('音訊載入失敗，請檢查網路或點擊「測試聲音」');
          return;
        }
        const data = (await res.json()) as { previewUrl?: string };
        if (token !== this.playToken) return;
        if (!data.previewUrl) {
          options.onError?.('無法取得試聽音訊');
          return;
        }
        this.refreshedUrls.set(options.itunesTrackId, data.previewUrl);
        await this.tryStart(el, data.previewUrl, options.startOffset);
        if (token !== this.playToken) {
          el.pause();
          return;
        }
      } catch {
        if (token !== this.playToken) return;
        options.onError?.('音訊播放被瀏覽器阻擋或連線失敗，請點擊唱片重試');
        return;
      }
    }

    if (token !== this.playToken) return;

    const startTime = Date.now();
    const totalMs = Math.max(500, Math.round(options.durationSec * 1000));

    if (options.onProgress) {
      options.onProgress(0);
      this.progressTimer = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const pct = Math.min(1, elapsed / totalMs);
        options.onProgress?.(pct);
      }, 50);
    }

    this.stopTimer = setTimeout(() => {
      this.stop();
      options.onProgress?.(1);
      options.onEnded?.();
    }, totalMs);
  }
}

export const sharedAudioController = new AudioController();
