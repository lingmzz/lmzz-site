import { SoundBase } from '../../../src/shared/core.js';

export class SoundEngine extends SoundBase {
  playDisguiseClick(step) {
    this.unlock();
    const base = 290 + step * 95;
    this.tone({ type: step >= 4 ? 'sawtooth' : 'triangle', freq: base, endFreq: base * 1.38, duration: 0.11, gain: 0.11 + step * 0.012 });
    this.noise({ duration: 0.055, cutoff: 1600 + step * 260, gain: 0.035, q: 1.4 });
  }

  playAwaken() {
    this.unlock();
    this.noise({ duration: 0.34, cutoff: 1600, gain: 0.09, q: 1.2 });
    this.tone({ freq: 160, endFreq: 58, duration: 0.36, gain: 0.22, attack: 0.02 });
    [440, 554.37, 659.25, 880].forEach((freq, i) =>
      this.tone({ type: 'triangle', freq, duration: 0.24, gain: 0.09, delay: 0.06 + i * 0.055, attack: 0.012 })
    );
  }

  playJump() {
    this.tone({ freq: 240, endFreq: 620, duration: 0.16, gain: 0.14, attack: 0.012 });
  }

  playLand() {
    this.tone({ type: 'triangle', freq: 135, endFreq: 52, duration: 0.085, gain: 0.1, attack: 0.006 });
  }

  playSmash(combo = 1) {
    const root = this.pentatonic(Math.min(6, Math.max(0, combo - 1)));
    this.noise({ duration: 0.14, cutoff: 3200, gain: 0.09, q: 1.4 });
    this.tone({ type: 'triangle', freq: root, endFreq: root * 1.03, duration: 0.26, gain: 0.14, attack: 0.01 });
    this.tone({ freq: root * 1.5, endFreq: root * 1.545, duration: 0.26, gain: 0.1, delay: 0.032, attack: 0.01 });
  }

  playPassGate() {
    this.noise({ duration: 0.2, cutoff: 3200, gain: 0.08, q: 1.4 });
    this.chord([523.25, 659.25, 783.99, 987.77, 1174.66], {
      type: 'triangle',
      stepDelay: 0.045,
      duration: 0.58,
      gain: 0.11
    });
  }

  playCrash() {
    this.noise({ duration: 0.28, cutoff: 800, gain: 0.16, q: 1.4 });
    this.tone({ type: 'sawtooth', freq: 170, endFreq: 42, duration: 0.38, gain: 0.18, attack: 0.012 });
  }
}
