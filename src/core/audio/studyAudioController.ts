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

  setPlaybackRate(rate: number): void {
    this.playbackRate = Math.max(0.5, Math.min(2.0, rate));
    if (this.audio) {
      this.audio.playbackRate = this.playbackRate;
    }
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio = null;
    }
  }

  async playUrl(rawUrl?: string | null, maxWaitMs?: number): Promise<boolean> {
    const url = normalizeMediaUrl(rawUrl);
    if (!url || typeof Audio === "undefined") {
      return false;
    }
    this.stop();
    const el = new Audio(url);
    el.playbackRate = this.playbackRate;
    this.audio = el;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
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
}
