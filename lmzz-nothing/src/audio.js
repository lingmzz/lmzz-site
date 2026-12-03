// Procedural Web Audio API sound engine — zero external assets

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (!this.muted) this.unlock();
    return this.muted;
  }

  _ready() {
    if (this.muted) return null;
    this.unlock();
    return this.ctx;
  }

  _tone({
    type = 'sine',
    freq = 440,
    endFreq = null,
    duration = 0.12,
    gain = 0.12,
    delay = 0,
    attack = 0.006,
  }) {
    const ctx = this._ready();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise({ duration = 0.12, gain = 0.09, filterFreq = 1600, q = 1.2, delay = 0 }) {
    const ctx = this._ready();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  tap() {
    this._tone({ type: 'triangle', freq: 520, endFreq: 210, duration: 0.06, gain: 0.1 });
  }

  snark() {
    this._tone({ type: 'triangle', freq: 310, endFreq: 240, duration: 0.09, gain: 0.09 });
  }

  extrude() {
    this._tone({ type: 'sine', freq: 130, endFreq: 390, duration: 0.34, gain: 0.13 });
    this._tone({ type: 'triangle', freq: 260, endFreq: 520, duration: 0.28, gain: 0.07, delay: 0.05 });
  }

  periodHit(hitIndex) {
    const freqs = [587.33, 739.99, 987.77];
    const f = freqs[Math.min(hitIndex, freqs.length - 1)];
    this._tone({ type: 'sine', freq: f, endFreq: f * 1.06, duration: 0.18, gain: 0.14 });
    this._tone({ type: 'triangle', freq: f * 2, endFreq: f * 1.5, duration: 0.08, gain: 0.06 });
  }

  shatter() {
    this._noise({ duration: 0.22, gain: 0.16, filterFreq: 2200, q: 0.8 });
    this._tone({ type: 'square', freq: 420, endFreq: 90, duration: 0.14, gain: 0.08 });
    this._tone({ type: 'triangle', freq: 920, endFreq: 480, duration: 0.09, gain: 0.06, delay: 0.03 });
    this._tone({ type: 'triangle', freq: 1240, endFreq: 660, duration: 0.07, gain: 0.05, delay: 0.06 });
  }

  slingshotTick(tension = 0.5) {
    const f = 220 + tension * 260;
    this._tone({ type: 'sine', freq: f, endFreq: f * 0.85, duration: 0.035, gain: 0.045 });
  }

  slingshotLaunch() {
    this._tone({ type: 'sine', freq: 180, endFreq: 540, duration: 0.16, gain: 0.13 });
    this._noise({ duration: 0.1, gain: 0.07, filterFreq: 1400, q: 1.4 });
  }

  bounce() {
    this._tone({ type: 'triangle', freq: 440, endFreq: 220, duration: 0.05, gain: 0.09 });
  }

  hitButton() {
    this._tone({ type: 'square', freq: 240, endFreq: 95, duration: 0.11, gain: 0.1 });
    this._noise({ duration: 0.09, gain: 0.11, filterFreq: 1100, q: 1.0 });
  }

  keyholeUnlock() {
    this._tone({ type: 'sine', freq: 523.25, duration: 0.14, gain: 0.12 });
    this._tone({ type: 'sine', freq: 659.25, duration: 0.16, gain: 0.12, delay: 0.08 });
    this._tone({ type: 'sine', freq: 783.99, duration: 0.24, gain: 0.13, delay: 0.16 });
  }

  deny() {
    this._tone({ type: 'sawtooth', freq: 175, endFreq: 145, duration: 0.09, gain: 0.07 });
    this._tone({ type: 'sawtooth', freq: 145, endFreq: 118, duration: 0.11, gain: 0.07, delay: 0.09 });
  }

  flipWhoosh() {
    this._noise({ duration: 0.18, gain: 0.08, filterFreq: 900, q: 1.8 });
    this._tone({ type: 'sine', freq: 340, endFreq: 680, duration: 0.18, gain: 0.08 });
  }

  screwTurn() {
    for (let i = 0; i < 4; i++) {
      this._tone({
        type: 'triangle',
        freq: 780 + i * 95,
        endFreq: 520 + i * 60,
        duration: 0.032,
        gain: 0.07,
        delay: i * 0.038,
      });
    }
    this._tone({ type: 'sine', freq: 1180, endFreq: 880, duration: 0.08, gain: 0.08, delay: 0.16 });
  }

  cardDrop() {
    this._tone({ type: 'sine', freq: 180, endFreq: 58, duration: 0.25, gain: 0.16 });
    this._noise({ duration: 0.22, gain: 0.14, filterFreq: 800, q: 0.9, delay: 0.14 });
  }

  switchClick() {
    this._tone({ type: 'triangle', freq: 660, endFreq: 990, duration: 0.1, gain: 0.12 });
    this._tone({ type: 'sine', freq: 880, duration: 0.18, gain: 0.11, delay: 0.06 });
  }

  pickup() {
    this._tone({ type: 'sine', freq: 360, endFreq: 540, duration: 0.06, gain: 0.08 });
  }

  drop() {
    this._tone({ type: 'triangle', freq: 240, endFreq: 130, duration: 0.06, gain: 0.08 });
  }

  snapNote(index) {
    // Pentatonic C5, D5, E5, G5, A5
    const notes = [523.25, 587.33, 659.25, 783.99, 880.0];
    const f = notes[index % notes.length];
    this._tone({ type: 'sine', freq: f, duration: 0.28, gain: 0.14 });
    this._tone({ type: 'triangle', freq: f * 2, duration: 0.12, gain: 0.05 });
  }

  victory() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => {
      this._tone({
        type: 'sine',
        freq: f,
        duration: 0.55,
        gain: 0.11,
        delay: idx * 0.08,
      });
    });
  }
}
