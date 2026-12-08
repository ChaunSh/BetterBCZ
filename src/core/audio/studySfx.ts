/**
 * Clean-room Web Audio API Sound Effects Synthesizer for BetterBCZ (PART 2.4).
 * Independently synthesizes tactile study SFX without bundling or copying original APK audio files:
 * - Correct answer: crisp bright two-tone rising chime (subtly pitches up during combo streaks)
 * - Combo milestone (5/10/30/50/100): celebratory ascending arpeggio sparkle
 * - Wrong answer: soft low muted double-thud
 * - Kill / Slash: crisp upward sweep + glass ding
 * - Settlement: warm major-7th victory chord
 */

class StudySfxEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.8;

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  getVolume(): number {
    return this.volume;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0.001 || typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    startOffsetSec: number,
    durationSec: number,
    type: OscillatorType = "sine",
    gainPeak = 0.16
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffsetSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    const scaledPeak = Math.max(0.0002, gainPeak * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(scaledPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playCorrect(comboCount = 1): void {
    // Escalate semitone gently on consecutive streaks (capped at +7 semitones)
    const step = Math.min(7, Math.max(0, comboCount - 1));
    const ratio = Math.pow(2, step / 12);
    const base = 587.33 * ratio; // D5 -> rises cleanly with combo
    this.playTone(base, 0, 0.13, "triangle", 0.17);
    this.playTone(base * 1.25, 0.075, 0.2, "sine", 0.19);
  }

  playComboMilestone(comboCount: number): void {
    // Bright celebratory arpeggio at 5 / 10 / 30 / 50 / 100
    const notes =
      comboCount >= 30
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, idx * 0.055, 0.24, "triangle", 0.16);
    });
  }

  playWrong(): void {
    // Soft muted descending double-tone
    this.playTone(235, 0, 0.14, "sawtooth", 0.08);
    this.playTone(175, 0.11, 0.2, "triangle", 0.12);
  }

  playKill(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.18 * this.volume), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);

    this.playTone(1046.5, 0.11, 0.22, "sine", 0.14);
  }

  playSettlement(): void {
    const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
    chord.forEach((f, idx) => {
      this.playTone(f, idx * 0.06, 0.42, "sine", 0.12);
    });
  }
}

export const studySfx = new StudySfxEngine();
