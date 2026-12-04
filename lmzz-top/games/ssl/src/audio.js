import { SoundBase, clamp } from '../../../src/shared/core.js';

const CRACK_SCALE = [329.63, 392.0, 440.0, 523.25, 659.25];

class SSLSound extends SoundBase {
  playCrack(step) {
    this.unlock();
    const freq = CRACK_SCALE[clamp(step - 1, 0, CRACK_SCALE.length - 1)];
    this.tone({ type: 'triangle', freq: freq * 2.2, endFreq: freq * 0.7, duration: 0.065, gain: 0.14, attack: 0.005 });
    this.tone({ type: 'sine', freq, endFreq: freq * 1.015, duration: 0.26, gain: 0.09 + step * 0.012, attack: 0.01 });
  }

  playAwaken() {
    this.unlock();
    [261.63, 392.0, 493.88, 587.33, 659.25].forEach((freq, i) =>
      this.tone({ type: i ? 'sine' : 'triangle', freq, duration: 0.85, gain: i ? 0.065 : 0.11, delay: i * 0.045, attack: 0.03 })
    );
  }

  playRotate(isSplitter = false) {
    this.unlock();
    this.noise({ duration: 0.032, gain: 0.16, cutoff: isSplitter ? 2800 : 1900, type: 'bandpass', q: 2.6 });
    const base = isSplitter ? 880 : 620;
    this.tone({ type: 'sine', freq: base, endFreq: base * 1.18, duration: 0.08, gain: 0.065, attack: 0.006 });
  }

  playLockEngage() {
    this.unlock();
    this.chord([587.33, 880.0], { stepDelay: 0.05, duration: 0.28, gain: 0.075 });
  }

  playStageClear() {
    this.unlock();
    this.chord([523.25, 659.25, 783.99, 987.77, 1174.66], { stepDelay: 0.055, duration: 0.55, gain: 0.085 });
  }

  playFinale() {
    this.unlock();
    [261.63, 329.63, 392.0, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
      this.tone({ type: i < 2 ? 'triangle' : 'sine', freq, duration: 1.35, gain: i < 2 ? 0.09 : 0.065, delay: i * 0.055, attack: 0.03 })
    );
  }

  playReset() {
    this.unlock();
    this.tone({ type: 'triangle', freq: 420, endFreq: 240, duration: 0.12, gain: 0.075, attack: 0.01 });
  }
}

export const sound = new SSLSound();
