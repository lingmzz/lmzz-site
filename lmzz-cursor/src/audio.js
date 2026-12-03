const MUTE_KEY = 'lmzz_cursor_mute_v1';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(next) {
    this.muted = Boolean(next);
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (!this.muted) this.unlock();
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  _tone({ type = 'sine', freq = 440, endFreq = null, duration = 0.12, gain = 0.1, delay = 0 }) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + Math.min(0.014, duration * 0.25));
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  _noise({ duration = 0.08, gain = 0.07, cutoff = 1800, type = 'bandpass', delay = 0 }) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime + delay;
    const frameCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, frameCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(cutoff, now);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  playBlankPing(step = 1) {
    const base = 290 + step * 68;
    this._tone({ type: 'sine', freq: base, endFreq: base * 0.92, duration: 0.14, gain: 0.055 + step * 0.01 });
    if (step >= 3) {
      this._tone({ type: 'triangle', freq: 110 + step * 18, endFreq: 75, duration: 0.18, gain: 0.05, delay: 0.03 });
    }
  }

  playAwaken() {
    this._noise({ duration: 0.16, gain: 0.05, cutoff: 1400, type: 'highpass' });
    this._tone({ type: 'triangle', freq: 293.66, endFreq: 440, duration: 0.22, gain: 0.08, delay: 0.02 });
    this._tone({ type: 'sine', freq: 587.33, endFreq: 659.25, duration: 0.26, gain: 0.07, delay: 0.14 });
  }

  playDash() {
    this._noise({ duration: 0.1, gain: 0.06, cutoff: 2600, type: 'bandpass' });
    this._tone({ type: 'sine', freq: 520, endFreq: 1080, duration: 0.13, gain: 0.09 });
    this._tone({ type: 'triangle', freq: 260, endFreq: 520, duration: 0.11, gain: 0.05 });
  }

  playSmash(combo = 1) {
    const semitones = Math.min(14, (combo - 1) * 2);
    const root = 330 * Math.pow(2, semitones / 12);
    this._noise({ duration: 0.09, gain: 0.095, cutoff: 1600, type: 'bandpass' });
    this._tone({ type: 'square', freq: root * 0.5, endFreq: root * 0.28, duration: 0.09, gain: 0.055 });
    this._tone({ type: 'triangle', freq: root, endFreq: root * 1.48, duration: 0.18, gain: 0.1 });
    this._tone({ type: 'sine', freq: root * 1.5, endFreq: root * 2.0, duration: 0.2, gain: 0.07, delay: 0.04 });
  }

  playLungeLock() {
    this._tone({ type: 'square', freq: 920, endFreq: 860, duration: 0.055, gain: 0.035 });
    this._tone({ type: 'square', freq: 1180, endFreq: 1120, duration: 0.055, gain: 0.035, delay: 0.08 });
  }

  playLungeFire() {
    this._noise({ duration: 0.12, gain: 0.06, cutoff: 2200, type: 'bandpass' });
    this._tone({ type: 'sawtooth', freq: 480, endFreq: 160, duration: 0.18, gain: 0.055 });
  }

  playTrapTick(urgent = false) {
    this._tone({
      type: 'sine',
      freq: urgent ? 1040 : 720,
      endFreq: urgent ? 980 : 680,
      duration: 0.04,
      gain: urgent ? 0.045 : 0.025
    });
  }

  playTrapSnap() {
    this._noise({ duration: 0.07, gain: 0.09, cutoff: 3400, type: 'highpass' });
    this._tone({ type: 'square', freq: 620, endFreq: 190, duration: 0.09, gain: 0.065 });
  }

  playHit() {
    this._noise({ duration: 0.14, gain: 0.11, cutoff: 700, type: 'lowpass' });
    this._tone({ type: 'sawtooth', freq: 210, endFreq: 72, duration: 0.24, gain: 0.095 });
    this._tone({ type: 'triangle', freq: 165, endFreq: 88, duration: 0.22, gain: 0.07, delay: 0.04 });
  }

  playWaveUp() {
    this._tone({ type: 'triangle', freq: 440, duration: 0.11, gain: 0.065, delay: 0 });
    this._tone({ type: 'triangle', freq: 554.37, duration: 0.11, gain: 0.065, delay: 0.085 });
    this._tone({ type: 'triangle', freq: 659.25, duration: 0.2, gain: 0.075, delay: 0.17 });
  }

  playGameOver() {
    this._noise({ duration: 0.28, gain: 0.11, cutoff: 1200, type: 'bandpass' });
    this._tone({ type: 'sawtooth', freq: 280, endFreq: 110, duration: 0.34, gain: 0.085 });
    this._tone({ type: 'triangle', freq: 210, endFreq: 68, duration: 0.45, gain: 0.08, delay: 0.16 });
  }
}
