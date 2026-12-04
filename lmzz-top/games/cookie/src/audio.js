import { SoundBase } from '../../../src/shared/core.js';

export class SoundEngine extends SoundBase {
  constructor() {
    super();
    this.lastImpactAt = 0;
    this.lastWarnAt = 0;
  }

  ensureContext() {
    this.unlock();
    return this.ready();
  }

  playBannerResist(step) {
    this.unlock();
    const base = 210 + step * 75;
    this.tone({ type: 'triangle', freq: base * 1.25, endFreq: base * 0.72, duration: 0.13, gain: 0.14 + step * 0.015 });
    this.noise({ cutoff: 1100 + step * 320, gain: 0.055 + step * 0.012, duration: 0.08 + step * 0.012, q: 1.8 });
  }

  playBannerShatter() {
    this.unlock();
    this.noise({ cutoff: 1800, gain: 0.22, duration: 0.24, q: 1.8 });
    this.noise({ cutoff: 950, gain: 0.18, duration: 0.2, q: 1.8, delay: 0.035 });
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
      this.tone({ freq, duration: 0.55, gain: 0.09, delay: 0.04 + i * 0.045, attack: 0.014 })
    );
  }

  playDrop(tier) {
    const freq = Math.max(180, 420 - tier * 36);
    this.tone({ freq, endFreq: freq * 0.58, duration: 0.095, gain: 0.085 });
  }

  playImpact(speed, tier) {
    const ctx = this.ready();
    if (!ctx || speed < 1.6 || ctx.currentTime - this.lastImpactAt < 0.055) return;
    this.lastImpactAt = ctx.currentTime;
    const strength = Math.min(1, (speed - 1.4) / 14);
    const freq = Math.max(115, 290 - tier * 18) + (Math.random() - 0.5) * 24;
    this.tone({ type: 'triangle', freq, endFreq: freq * 0.65, duration: 0.055, gain: 0.055 * strength, attack: 0.005 });
  }

  playMerge(newTier, combo = 1) {
    const idx = Math.max(0, newTier - 1 + Math.min(3, combo - 1));
    const freq = this.pentatonic(idx);
    this.tone({ freq, duration: 0.38, gain: 0.14 });
    this.tone({ type: 'triangle', freq: freq * 2, duration: 0.14, gain: 0.045, attack: 0.006 });
    this.noise({ cutoff: 1500 + newTier * 140, gain: 0.065, duration: 0.075, q: 1.8 });
    if (combo >= 2 || newTier >= 6) {
      this.tone({ freq: this.pentatonic(idx + 2), duration: 0.48, gain: 0.075, delay: 0.04, attack: 0.015 });
    }
  }

  playCelebration() {
    this.chord([523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98], {
      stepDelay: 0.065,
      duration: 0.62,
      gain: 0.11
    });
  }

  playOverflowTick(ratio) {
    const ctx = this.ready();
    if (!ctx) return;
    const minInterval = Math.max(0.22, 0.58 - ratio * 0.34);
    if (ctx.currentTime - this.lastWarnAt < minInterval) return;
    this.lastWarnAt = ctx.currentTime;
    this.tone({ freq: 340 + ratio * 220, duration: 0.09, gain: 0.045 });
  }

  playGameOver() {
    this.chord([440, 392, 329.63, 261.63], { type: 'triangle', stepDelay: 0.11, duration: 0.38, gain: 0.09 });
  }
}
