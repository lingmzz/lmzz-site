import { SoundBase, clamp } from '../../../src/shared/core.js';

export class SoundEngine extends SoundBase {
  playDisguiseRattle(step) {
    this.unlock();
    const f = 220 + step * 82;
    this.tone({ type: 'triangle', freq: f, endFreq: f * 0.72, duration: 0.18, gain: 0.11 + step * 0.015 });
    this.noise({ duration: 0.055, gain: 0.06 + step * 0.012, cutoff: 1600 + step * 450, type: 'bandpass', q: 2.4 });
  }

  playAwaken() {
    this.unlock();
    this.tone({ type: 'sine', freq: 140, endFreq: 52, duration: 0.28, gain: 0.24, attack: 0.005 });
    [523.25, 783.99, 1046.5].forEach((freq, i) =>
      this.tone({ type: 'sine', freq, duration: 0.42, gain: 0.095, delay: 0.05 + i * 0.055, attack: 0.015 })
    );
  }

  playSlice(overlapRatio = 0.7) {
    this.unlock();
    const r = clamp(overlapRatio, 0.15, 1);
    this.tone({ type: 'triangle', freq: 135 + (1 - r) * 75, endFreq: 64, duration: 0.13, gain: 0.18, attack: 0.004 });
    this.noise({ duration: 0.075, gain: 0.075, cutoff: 1900, type: 'highpass', q: 0.9 });
    this.tone({ type: 'sine', freq: 380 + r * 160, endFreq: 240, duration: 0.09, gain: 0.055, delay: 0.01, attack: 0.004 });
  }

  playPerfect(streak, grew = false) {
    this.unlock();
    const idx = Math.max(0, streak - 1);
    const root = idx >= 10 ? 2093 : this.pentatonic(idx);
    this.tone({ type: 'sine', freq: 190, endFreq: 88, duration: 0.075, gain: 0.14, attack: 0.004 });
    const freqs = grew ? [root, root * 1.25, root * 1.5, root * 2] : [root, root * 1.5];
    freqs.forEach((freq, i) =>
      this.tone({
        type: i === 0 ? 'triangle' : 'sine',
        freq,
        duration: grew ? 0.52 : 0.34,
        gain: i === 0 ? 0.135 : 0.068,
        delay: i * (grew ? 0.032 : 0.014),
        attack: 0.01,
      })
    );
  }

  playMilestone() {
    this.unlock();
    this.chord([523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51], {
      type: 'triangle',
      stepDelay: 0.055,
      duration: 0.48,
      gain: 0.11,
    });
  }

  playCrash() {
    this.unlock();
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(56, now + 0.42);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(880, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.42);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.48);
    this.noise({ duration: 0.24, gain: 0.12, cutoff: 620, type: 'bandpass', q: 1.5 });
  }
}
