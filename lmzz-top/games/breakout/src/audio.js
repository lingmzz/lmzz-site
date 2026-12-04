import { SoundBase } from '../../../src/shared/core.js';

export class SoundEngine extends SoundBase {
  playAwaken() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const play = () => {
      this.tone({ type: 'triangle', freq: 110, endFreq: 220, duration: 0.55, gain: 0.18, attack: 0.05 });
      this.tone({ type: 'sine', freq: 659.25, endFreq: 880, duration: 0.4, gain: 0.08, delay: 0.08, attack: 0.06 });
    };
    if (this.ctx.state !== 'running') this.ctx.resume().then(play).catch(() => {});
    else play();
  }

  playBrickBreak(combo = 1) {
    const f = this.pentatonic(combo - 1);
    this.tone({ type: 'sine', freq: f, endFreq: f * 1.03, duration: 0.19, gain: 0.14, attack: 0.006 });
    this.tone({ type: 'triangle', freq: f * 2.2, duration: 0.032, gain: 0.055, attack: 0.002 });
  }

  playArmorHit() {
    this.tone({ type: 'square', freq: 290, endFreq: 160, duration: 0.09, gain: 0.075, attack: 0.003 });
  }

  playShieldHit() {
    this.tone({ type: 'triangle', freq: 640, endFreq: 360, duration: 0.11, gain: 0.11, attack: 0.003 });
  }

  playExplosion(big = false) {
    const d = big ? 0.55 : 0.3;
    this.tone({ type: 'sawtooth', freq: big ? 150 : 190, endFreq: 38, duration: d, gain: big ? 0.18 : 0.13, attack: 0.004 });
    this.tone({ type: 'triangle', freq: big ? 880 : 660, endFreq: 220, duration: d * 0.8, gain: 0.08, attack: 0.004 });
  }

  playPaddleHit() {
    this.tone({ type: 'triangle', freq: 240, endFreq: 140, duration: 0.075, gain: 0.14, attack: 0.003 });
  }

  playWallHit() {
    this.tone({ type: 'sine', freq: 420, duration: 0.04, gain: 0.045, attack: 0.002 });
  }

  playPowerup() {
    this.chord([587.33, 783.99, 1046.5], { type: 'sine', stepDelay: 0.055, duration: 0.22, gain: 0.11 });
  }

  playLifeLost() {
    this.tone({ type: 'sawtooth', freq: 220, endFreq: 85, duration: 0.36, gain: 0.085, attack: 0.004 });
  }

  playStageClear() {
    this.chord([523.25, 659.25, 783.99, 1046.5], { type: 'triangle', stepDelay: 0.07, duration: 0.46, gain: 0.11 });
  }
}
