import { SoundBase } from '../../../src/shared/core.js';

export class SoundEngine extends SoundBase {
  tap() { this.tone({ type: 'triangle', freq: 520, endFreq: 210, duration: 0.06, gain: 0.1, attack: 0.006 }); }
  snark() { this.tone({ type: 'triangle', freq: 310, endFreq: 240, duration: 0.09, gain: 0.09, attack: 0.006 }); }

  extrude() {
    this.tone({ type: 'sine', freq: 130, endFreq: 390, duration: 0.34, gain: 0.13, attack: 0.006 });
    this.tone({ type: 'triangle', freq: 260, endFreq: 520, duration: 0.28, gain: 0.07, delay: 0.05, attack: 0.006 });
  }

  periodHit(hitIndex) {
    const freqs = [587.33, 739.99, 987.77];
    const f = freqs[Math.min(hitIndex, freqs.length - 1)];
    this.tone({ type: 'sine', freq: f, endFreq: f * 1.06, duration: 0.18, gain: 0.14, attack: 0.006 });
    this.tone({ type: 'triangle', freq: f * 2, endFreq: f * 1.5, duration: 0.08, gain: 0.06, attack: 0.006 });
  }

  shatter() {
    this.noise({ duration: 0.22, gain: 0.16, cutoff: 2200, q: 0.8 });
    this.tone({ type: 'square', freq: 420, endFreq: 90, duration: 0.14, gain: 0.08, attack: 0.006 });
    this.tone({ type: 'triangle', freq: 920, endFreq: 480, duration: 0.09, gain: 0.06, delay: 0.03, attack: 0.006 });
    this.tone({ type: 'triangle', freq: 1240, endFreq: 660, duration: 0.07, gain: 0.05, delay: 0.06, attack: 0.006 });
  }

  slingshotTick(tension = 0.5) {
    const f = 220 + tension * 260;
    this.tone({ type: 'sine', freq: f, endFreq: f * 0.85, duration: 0.035, gain: 0.045, attack: 0.004 });
  }

  slingshotLaunch() {
    this.tone({ type: 'sine', freq: 180, endFreq: 540, duration: 0.16, gain: 0.13, attack: 0.006 });
    this.noise({ duration: 0.1, gain: 0.07, cutoff: 1400, q: 1.4 });
  }

  bounce() { this.tone({ type: 'triangle', freq: 440, endFreq: 220, duration: 0.05, gain: 0.09, attack: 0.005 }); }

  hitButton() {
    this.tone({ type: 'square', freq: 240, endFreq: 95, duration: 0.11, gain: 0.1, attack: 0.006 });
    this.noise({ duration: 0.09, gain: 0.11, cutoff: 1100, q: 1.0 });
  }

  keyholeUnlock() { this.chord([523.25, 659.25, 783.99], { stepDelay: 0.08, duration: 0.2, gain: 0.125 }); }

  deny() {
    this.tone({ type: 'sawtooth', freq: 175, endFreq: 145, duration: 0.09, gain: 0.07, attack: 0.006 });
    this.tone({ type: 'sawtooth', freq: 145, endFreq: 118, duration: 0.11, gain: 0.07, delay: 0.09, attack: 0.006 });
  }

  flipWhoosh() {
    this.noise({ duration: 0.18, gain: 0.08, cutoff: 900, q: 1.8 });
    this.tone({ type: 'sine', freq: 340, endFreq: 680, duration: 0.18, gain: 0.08, attack: 0.006 });
  }

  screwTurn() {
    for (let i = 0; i < 4; i++) {
      this.tone({ type: 'triangle', freq: 780 + i * 95, endFreq: 520 + i * 60, duration: 0.032, gain: 0.07, delay: i * 0.038, attack: 0.004 });
    }
    this.tone({ type: 'sine', freq: 1180, endFreq: 880, duration: 0.08, gain: 0.08, delay: 0.16, attack: 0.005 });
  }

  cardDrop() {
    this.tone({ type: 'sine', freq: 180, endFreq: 58, duration: 0.25, gain: 0.16, attack: 0.006 });
    this.noise({ duration: 0.22, gain: 0.14, cutoff: 800, q: 0.9, delay: 0.14 });
  }

  switchClick() {
    this.tone({ type: 'triangle', freq: 660, endFreq: 990, duration: 0.1, gain: 0.12, attack: 0.006 });
    this.tone({ type: 'sine', freq: 880, duration: 0.18, gain: 0.11, delay: 0.06, attack: 0.006 });
  }

  pickup() { this.tone({ type: 'sine', freq: 360, endFreq: 540, duration: 0.06, gain: 0.08, attack: 0.005 }); }
  drop() { this.tone({ type: 'triangle', freq: 240, endFreq: 130, duration: 0.06, gain: 0.08, attack: 0.005 }); }

  snapNote(index) {
    const f = this.pentatonic(index % 5);
    this.tone({ type: 'sine', freq: f, duration: 0.28, gain: 0.14, attack: 0.006 });
    this.tone({ type: 'triangle', freq: f * 2, duration: 0.12, gain: 0.05, attack: 0.006 });
  }

  victory() { this.chord([523.25, 659.25, 783.99, 1046.5], { stepDelay: 0.08, duration: 0.55, gain: 0.11 }); }
}
