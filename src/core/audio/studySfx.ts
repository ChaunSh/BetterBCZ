/**
 * Clean-room Web Audio API Sound Effects Synthesizer for BetterBCZ (PART 2.4).
 * Uses a DynamicsCompressorNode master bus + harmonic layering for crisp, loud,
 * clip-free tactile audio on both desktop speakers and mobile devices.
 */

class StudySfxEngine {
  private ctx: AudioContext | null = null;
  private bus: DynamicsCompressorNode | null = null;
  private enabled = true;
  private volume = 0.85;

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

  private getAudioBus(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.enabled || this.volume <= 0.001 || typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;
      comp.connect(this.ctx.destination);
      this.bus = comp;
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, out: this.bus ?? this.ctx.destination };
  }

  private playTone(
    freq: number,
    startOffsetSec: number,
    durationSec: number,
    type: OscillatorType = "triangle",
    gainPeak = 0.56
  ): void {
    const audio = this.getAudioBus();
    if (!audio) return;
    const { ctx, out } = audio;

    const now = ctx.currentTime + startOffsetSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    // Perceptual volume curve so 100% is genuinely loud and clear on phone/desktop speakers
    const scaledPeak = Math.max(0.0004, gainPeak * Math.pow(this.volume, 1.15));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(scaledPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + durationSec + 0.025);
  }

  playCorrect(comboCount = 1): void {
    const step = Math.min(7, Math.max(0, comboCount - 1));
    const ratio = Math.pow(2, step / 12);
    const base = 587.33 * ratio;
    this.playTone(base, 0, 0.14, "triangle", 0.58);
    this.playTone(base * 2, 0, 0.09, "sine", 0.24);
    this.playTone(base * 1.25, 0.07, 0.22, "triangle", 0.66);
    this.playTone(base * 2.5, 0.07, 0.14, "sine", 0.26);
  }

  playComboMilestone(comboCount: number): void {
    const notes =
      comboCount >= 30
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, idx * 0.055, 0.25, "triangle", 0.56);
      this.playTone(n * 2, idx * 0.055, 0.15, "sine", 0.2);
    });
  }

  playWrong(): void {
    this.playTone(220, 0, 0.16, "sawtooth", 0.34);
    this.playTone(165, 0.11, 0.24, "triangle", 0.52);
  }

  playKill(): void {
    const audio = this.getAudioBus();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0004, 0.62 * Math.pow(this.volume, 1.15)),
      now + 0.015
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.21);

    this.playTone(1046.5, 0.1, 0.24, "triangle", 0.52);
  }

  playSettlement(): void {
    const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
    chord.forEach((f, idx) => {
      this.playTone(f, idx * 0.06, 0.45, "triangle", 0.42);
    });
  }
}

export const studySfx = new StudySfxEngine();
