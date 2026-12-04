import { SoundBase } from '../../../src/shared/core.js';

const COLLECT_SCALE = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98];

export class AudioEngine extends SoundBase {
  toggleMute() {
    const muted = super.toggleMute();
    if (!muted) this.playTick(560, 0.04);
    return muted;
  }

  playTick(freq = 420, gain = 0.035) {
    this.tone({ type: 'triangle', freq, endFreq: freq * 0.65, duration: 0.04, gain, attack: 0.004 });
  }

  playRattle(stage) {
    this.unlock();
    const base = stage === 1 ? 310 : 440;
    this.tone({ type: 'sawtooth', freq: base, endFreq: base * 1.38, duration: 0.06, gain: 0.09, attack: 0.006 });
    this.tone({ type: 'sawtooth', freq: base * 1.32, endFreq: base * 0.85, duration: 0.09, gain: 0.075, delay: 0.055 });
    this.noise({ duration: 0.055, cutoff: 2800, gain: 0.075, type: 'highpass' });
  }

  playSnap() {
    this.unlock();
    this.noise({ duration: 0.11, cutoff: 2200, gain: 0.14, type: 'bandpass' });
    [523.25, 783.99, 1174.66].forEach((f, i) =>
      this.tone({ type: i === 0 ? 'triangle' : 'sine', freq: f * 0.72, endFreq: f, duration: 0.42, gain: 0.085 - i * 0.015, delay: i * 0.032, attack: 0.018 })
    );
  }

  playJump(isDouble = false) {
    this.unlock();
    this.tone({
      type: isDouble ? 'sine' : 'triangle',
      freq: isDouble ? 420 : 250,
      endFreq: isDouble ? 860 : 520,
      duration: 0.14,
      gain: isDouble ? 0.09 : 0.1
    });
    if (isDouble) {
      this.tone({ type: 'triangle', freq: 987.77, endFreq: 1318.51, duration: 0.13, gain: 0.045, delay: 0.02 });
    }
  }

  playSlamWhoosh() {
    this.unlock();
    this.tone({ type: 'sine', freq: 420, endFreq: 110, duration: 0.1, gain: 0.07 });
  }

  playSlamImpact() {
    this.tone({ type: 'sine', freq: 145, endFreq: 42, duration: 0.16, gain: 0.16, attack: 0.006 });
    this.noise({ duration: 0.06, cutoff: 650, gain: 0.06, type: 'lowpass' });
  }

  playCollect(combo = 1) {
    const f = COLLECT_SCALE[Math.min(Math.max(0, combo - 1), COLLECT_SCALE.length - 1)];
    this.tone({ type: 'sine', freq: f, duration: 0.22, gain: 0.095 });
    this.tone({ type: 'triangle', freq: f * 1.5, duration: 0.22, gain: 0.05, delay: 0.035 });
  }

  playShieldBreak() {
    this.noise({ duration: 0.16, cutoff: 2600, gain: 0.12, type: 'highpass' });
    this.tone({ type: 'triangle', freq: 620, endFreq: 220, duration: 0.2, gain: 0.09, attack: 0.005 });
  }

  playBreakthrough() {
    this.noise({ duration: 0.24, cutoff: 3400, gain: 0.15, type: 'highpass' });
    this.noise({ duration: 0.18, cutoff: 1600, gain: 0.11, type: 'bandpass' });
    [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((freq, i) =>
      this.tone({ type: i % 2 === 0 ? 'triangle' : 'sine', freq, duration: 0.65, gain: 0.085, delay: i * 0.038, attack: 0.015 })
    );
  }

  playCrash() {
    this.noise({ duration: 0.28, cutoff: 720, gain: 0.2, type: 'lowpass' });
    this.tone({ type: 'sawtooth', freq: 190, endFreq: 48, duration: 0.28, gain: 0.14, attack: 0.01 });
  }
}
