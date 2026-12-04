import { SoundBase, clamp } from '../../../src/shared/core.js';

const TARGET_HZ = [587.33, 698.46, 880.0, 1174.66];

export class SoundEngine extends SoundBase {
  constructor() {
    super();
    this.lastWallTime = 0;
  }

  ensureContext() { this.unlock(); }

  playSearchClick(step) {
    this.unlock();
    this.tone({ type: 'triangle', freq: 260 + step * 35, endFreq: 95, duration: 0.06, gain: 0.11, attack: 0.002 });
    if (step >= 2) {
      this.noise({ duration: 0.04 + step * 0.014, gain: Math.min(0.18, 0.045 * step), cutoff: 1600 + step * 350, type: 'bandpass', q: 2.5 });
    }
  }

  playAwaken() {
    this.unlock();
    this.noise({ duration: 0.12, gain: 0.16, cutoff: 1200, type: 'highpass', q: 1 });
    this.chord([261.63, 329.63, 392.0, 523.25, 659.25], { type: 'sine', stepDelay: 0.055, duration: 0.42, gain: 0.085 });
  }

  playLaunch() {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.22);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(lp).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playFlipper(up = true) {
    this.tone({ type: 'triangle', freq: up ? 230 : 145, endFreq: up ? 78 : 56, duration: 0.055, gain: up ? 0.15 : 0.065, attack: 0.002 });
    if (up) this.noise({ duration: 0.025, gain: 0.08, cutoff: 2100, type: 'bandpass', q: 1.8 });
  }

  playBumper(bumperIndex = 0, combo = 1) {
    const freq = this.pentatonic((bumperIndex * 2 + Math.min(combo, 6)) % 7);
    this.tone({ type: 'sine', freq, duration: 0.28, gain: 0.14, attack: 0.002 });
    this.tone({ type: 'triangle', freq: freq * 2, duration: 0.12, gain: 0.05, attack: 0.002 });
    this.tone({ type: 'sine', freq: 185, endFreq: 62, duration: 0.065, gain: 0.14, attack: 0.002 });
  }

  playSlingshot() {
    this.tone({ type: 'triangle', freq: 340, endFreq: 140, duration: 0.1, gain: 0.13, attack: 0.002 });
  }

  playTarget(idx = 0) {
    const freq = TARGET_HZ[idx % TARGET_HZ.length];
    this.tone({ type: 'sine', freq, endFreq: freq * 1.005, duration: 0.32, gain: 0.14, attack: 0.002 });
  }

  playMultiball() {
    this.chord([523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98], { type: 'triangle', stepDelay: 0.055, duration: 0.55, gain: 0.12 });
  }

  playWall(speed = 5) {
    const ctx = this.ready();
    if (!ctx || ctx.currentTime - this.lastWallTime < 0.045) return;
    this.lastWallTime = ctx.currentTime;
    const intensity = clamp(speed / 18, 0.15, 1);
    this.tone({ type: 'sine', freq: 220 + intensity * 140, endFreq: 90, duration: 0.035, gain: 0.045 * intensity, attack: 0.002 });
  }

  playDrain() {
    this.tone({ type: 'sine', freq: 320, endFreq: 115, duration: 0.36, gain: 0.11, attack: 0.002 });
  }

  playGameOver() {
    this.chord([392.0, 329.63, 261.63], { type: 'sine', stepDelay: 0.14, duration: 0.42, gain: 0.09 });
  }
}
