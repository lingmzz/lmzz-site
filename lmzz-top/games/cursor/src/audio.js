import { SoundBase } from '../../../src/shared/core.js';

export class SoundEngine extends SoundBase {
  playBlankPing(step = 1) {
    const base = 290 + step * 68;
    this.tone({ type: 'sine', freq: base, endFreq: base * 0.92, duration: 0.14, gain: 0.055 + step * 0.01 });
    if (step >= 3) {
      this.tone({ type: 'triangle', freq: 110 + step * 18, endFreq: 75, duration: 0.18, gain: 0.05, delay: 0.03 });
    }
  }

  playAwaken() {
    this.noise({ duration: 0.16, gain: 0.05, cutoff: 1400, type: 'highpass' });
    this.tone({ type: 'triangle', freq: 293.66, endFreq: 440, duration: 0.22, gain: 0.08, delay: 0.02 });
    this.tone({ type: 'sine', freq: 587.33, endFreq: 659.25, duration: 0.26, gain: 0.07, delay: 0.14 });
  }

  playDash() {
    this.noise({ duration: 0.1, gain: 0.06, cutoff: 2600, type: 'bandpass' });
    this.tone({ type: 'sine', freq: 520, endFreq: 1080, duration: 0.13, gain: 0.09 });
    this.tone({ type: 'triangle', freq: 260, endFreq: 520, duration: 0.11, gain: 0.05 });
  }

  playSmash(combo = 1) {
    const root = 330 * Math.pow(2, Math.min(14, (combo - 1) * 2) / 12);
    this.noise({ duration: 0.09, gain: 0.095, cutoff: 1600, type: 'bandpass' });
    this.tone({ type: 'square', freq: root * 0.5, endFreq: root * 0.28, duration: 0.09, gain: 0.055 });
    this.tone({ type: 'triangle', freq: root, endFreq: root * 1.48, duration: 0.18, gain: 0.1 });
    this.tone({ type: 'sine', freq: root * 1.5, endFreq: root * 2.0, duration: 0.2, gain: 0.07, delay: 0.04 });
  }

  playLungeLock() {
    this.tone({ type: 'square', freq: 920, endFreq: 860, duration: 0.055, gain: 0.035 });
    this.tone({ type: 'square', freq: 1180, endFreq: 1120, duration: 0.055, gain: 0.035, delay: 0.08 });
  }

  playLungeFire() {
    this.noise({ duration: 0.12, gain: 0.06, cutoff: 2200, type: 'bandpass' });
    this.tone({ type: 'sawtooth', freq: 480, endFreq: 160, duration: 0.18, gain: 0.055 });
  }

  playTrapTick(urgent = false) {
    this.tone({ type: 'sine', freq: urgent ? 1040 : 720, endFreq: urgent ? 980 : 680, duration: 0.04, gain: urgent ? 0.045 : 0.025 });
  }

  playTrapSnap() {
    this.noise({ duration: 0.07, gain: 0.09, cutoff: 3400, type: 'highpass' });
    this.tone({ type: 'square', freq: 620, endFreq: 190, duration: 0.09, gain: 0.065 });
  }

  playHit() {
    this.noise({ duration: 0.14, gain: 0.11, cutoff: 700, type: 'lowpass' });
    this.tone({ type: 'sawtooth', freq: 210, endFreq: 72, duration: 0.24, gain: 0.095 });
    this.tone({ type: 'triangle', freq: 165, endFreq: 88, duration: 0.22, gain: 0.07, delay: 0.04 });
  }

  playWaveUp() {
    this.chord([440, 554.37, 659.25], { type: 'triangle', stepDelay: 0.085, duration: 0.14, gain: 0.07 });
  }

  playGameOver() {
    this.noise({ duration: 0.28, gain: 0.11, cutoff: 1200, type: 'bandpass' });
    this.tone({ type: 'sawtooth', freq: 280, endFreq: 110, duration: 0.34, gain: 0.085 });
    this.tone({ type: 'triangle', freq: 210, endFreq: 68, duration: 0.45, gain: 0.08, delay: 0.16 });
  }
}
