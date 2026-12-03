const MUTE_KEY = 'lmzz_loading99_muted';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;

    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this._createNoiseBuffer(this.ctx);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
    if (!this.muted) {
      this.unlock();
      this.playTick(560, 0.04);
    }
    return this.muted;
  }

  _canPlay() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  _createNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  playTick(freq = 420, gainVal = 0.035) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.035);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  playRattle(stage) {
    this.unlock();
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const baseFreq = stage === 1 ? 310 : 440;

    // Tension metallic knock
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.38, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, now + 0.14);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(baseFreq * 2.4, now);
    filter.Q.setValueAtTime(3.0, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    // Crisp hairline crack transient
    this._playNoiseBurst(0.055, 2800, 0.075, 'highpass');
  }

  playSnap() {
    this.unlock();
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;

    // Crisp snap crack
    this._playNoiseBurst(0.11, 2200, 0.14, 'bandpass');

    // Dimensional awakening resonant chord sweep (C5 - G5 - D6)
    const freqs = [523.25, 783.99, 1174.66];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      const t0 = now + idx * 0.032;
      osc.frequency.setValueAtTime(f * 0.72, t0);
      osc.frequency.exponentialRampToValueAtTime(f, t0 + 0.09);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.085 - idx * 0.015, t0 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  }

  playJump(isDouble = false) {
    this.unlock();
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isDouble ? 'sine' : 'triangle';

    const startFreq = isDouble ? 420 : 250;
    const endFreq = isDouble ? 860 : 520;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.11);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(isDouble ? 0.09 : 0.1, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);

    if (isDouble) {
      // Bright harmonic shimmer on flip
      const over = this.ctx.createOscillator();
      const overGain = this.ctx.createGain();
      over.type = 'triangle';
      over.frequency.setValueAtTime(987.77, now + 0.02);
      over.frequency.exponentialRampToValueAtTime(1318.51, now + 0.12);
      overGain.gain.setValueAtTime(0.0001, now + 0.02);
      overGain.gain.linearRampToValueAtTime(0.045, now + 0.03);
      overGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      over.connect(overGain);
      overGain.connect(this.ctx.destination);
      over.start(now + 0.02);
      over.stop(now + 0.16);
    }
  }

  playSlamWhoosh() {
    this.unlock();
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playSlamImpact() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    this._playNoiseBurst(0.06, 650, 0.06, 'lowpass');
  }

  playCollect(combo = 1) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    // Pentatonic rising bell chime
    const scale = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];
    const f = scale[Math.min(Math.max(0, combo - 1), scale.length - 1)];

    [1, 1.5].forEach((mult, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      const t0 = now + i * 0.035;
      osc.frequency.setValueAtTime(f * mult, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.095 : 0.05, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

  playShieldBreak() {
    if (!this._canPlay()) return;
    this._playNoiseBurst(0.16, 2600, 0.12, 'highpass');
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playBreakthrough() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;

    // Glass shatter sparkle bursts
    this._playNoiseBurst(0.24, 3400, 0.15, 'highpass');
    this._playNoiseBurst(0.18, 1600, 0.11, 'bandpass');

    // Celebratory Major 9th fanfare chord (C5, E5, G5, B5, D6, G6)
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      const t0 = now + i * 0.038;
      osc.frequency.setValueAtTime(freq, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.085, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.68);
    });
  }

  playCrash() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;

    // Low impact crunch
    this._playNoiseBurst(0.28, 720, 0.2, 'lowpass');

    // Descending error buzz
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.26);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.26);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.29);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  _playNoiseBurst(duration, freq, volume, filterType) {
    if (!this.noiseBuffer || !this._canPlay()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }
}
