/**
 * Official Baicizhan Study Audio Controller.
 * Matches Android `Lya/d` & `Lya/e` accent fallback, speed control, and post-answer gate cap (1000ms).
 */

export type AccentPreference = "us" | "uk";

export interface AudioSources {
  wordUs?: string;
  wordUk?: string;
  sentence?: string;
}

export const CDN_PRIMARY_PREFIX = "https://7n.bczcdn.com";

export function normalizeMediaUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return trimmed.startsWith("/") ? `${CDN_PRIMARY_PREFIX}${trimmed}` : `${CDN_PRIMARY_PREFIX}/${trimmed}`;
}

/** Resolves word audio respecting US/UK preference with official fallback to the other accent. */
export function selectWordAudioUrl(sources: AudioSources, accent: AccentPreference): string | null {
  const primary = accent === "uk" ? sources.wordUk : sources.wordUs;
  const fallback = accent === "uk" ? sources.wordUs : sources.wordUk;
  return normalizeMediaUrl(primary) ?? normalizeMediaUrl(fallback);
}

export class StudyAudioController {
  private audio: HTMLAudioElement | null = null;
  private playbackRate = 1.0;
  private volume = 1.0;
  private playToken = 0;

  setPlaybackRate(rate: number): void {
    this.playbackRate = Math.max(0.5, Math.min(2.0, rate));
    if (this.audio) {
      this.audio.playbackRate = this.playbackRate;
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.audio) {
      this.audio.volume = this.volume;
    }
  }

  getVolume(): number {
    return this.volume;
  }

  stop(): void {
    this.playToken += 1;
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio = null;
    }
  }

  private playSingleInternal(
    rawUrl: string | null | undefined,
    token: number,
    maxWaitMs?: number
  ): Promise<boolean> {
    const url = normalizeMediaUrl(rawUrl);
    if (!url || typeof Audio === "undefined" || this.volume <= 0.001) {
      return Promise.resolve(false);
    }
    if (token !== this.playToken) {
      return Promise.resolve(false);
    }

    if (this.audio) {
      this.audio.pause();
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio = null;
    }

    const el = new Audio(url);
    el.playbackRate = this.playbackRate;
    el.volume = this.volume;
    this.audio = el;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (this.audio === el) {
          el.onended = null;
          el.onerror = null;
        }
        resolve(ok);
      };

      const timer =
        maxWaitMs && maxWaitMs > 0
          ? setTimeout(() => {
              done(true);
            }, maxWaitMs)
          : null;

      el.onended = () => done(true);
      el.onerror = () => done(false);
      el.play().catch(() => done(false));
    });
  }

  async playUrl(rawUrl?: string | null, maxWaitMs?: number): Promise<boolean> {
    this.stop();
    const token = this.playToken;
    return this.playSingleInternal(rawUrl, token, maxWaitMs);
  }

  /**
   * Plays an ordered list of audio URLs back-to-back (e.g. Word -> Example Sentence
   * on Stage 1 of New Word learning). Immediately aborts if `stop()` or another play starts.
   */
  async playSequence(
    rawUrls: Array<string | null | undefined>,
    pauseBetweenMs = 240
  ): Promise<void> {
    this.stop();
    const token = this.playToken;
    const valid = rawUrls.map((u) => normalizeMediaUrl(u)).filter((u): u is string => Boolean(u));
    if (valid.length === 0 || this.volume <= 0.001) return;

    for (let i = 0; i < valid.length; i++) {
      if (token !== this.playToken) return;
      await this.playSingleInternal(valid[i], token);
      if (token !== this.playToken) return;
      if (i < valid.length - 1 && pauseBetweenMs > 0) {
        await new Promise<void>((r) => setTimeout(r, pauseBetweenMs));
      }
    }
  }
}
