/**
 * Zero-Three.js lightweight shared core (<2 KB) for all 9 lmzz.top games.
 * Handles safe storage, Hub postMessage bridge, unified Web Audio synthesis,
 * power-saving rAF lifecycle, reduced-motion, and deduplicated lazy module loading.
 */

const MUTE_KEY = 'lmzz_muted_v1';
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

export const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

/** Safe localStorage wrapper (never throws in private mode or sandboxed iframes). */
export const store = {
  get(key, fallback = '') {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch {
      return fallback;
    }
  },
  set(key, val) {
    try {
      localStorage.setItem(key, String(val));
    } catch {
      // ignore quota/security errors
    }
  },
  getNum(key, fallback = 0) {
    const n = Number(store.get(key, ''));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  },
  getJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  setJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore
    }
  }
};

/** Deduplicated parent-Hub discovery/clear notifier. */
export function createHubNotifier(gameId) {
  const sent = new Set();
  return (eventType) => {
    if (sent.has(eventType)) return;
    sent.add(eventType);
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: `lmzz:${eventType}`, gameId }, '*');
      }
    } catch {
      // standalone mode
    }
  };
}

// Lightweight edge-proximity bridge so the parent Hub can reveal its tucked edge index
// when the pointer approaches the bottom-left edge of an embedded game iframe.
if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
  let nearEdge = false;
  const postEdge = (next) => {
    if (next === nearEdge) return;
    nearEdge = next;
    try {
      window.parent.postMessage({ type: 'lmzz:edge', near: next }, '*');
    } catch {
      // ignore
    }
  };
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      const fromBottom = window.innerHeight - e.clientY;
      if (!nearEdge) {
        if (e.clientX <= 76 && fromBottom <= 108) postEdge(true);
      } else if (e.clientX > 152 || fromBottom > 156) {
        postEdge(false);
      }
    },
    { passive: true }
  );
  window.addEventListener('blur', () => postEdge(false));
}

/** Deduplicated lazy ES module loader with automatic retry on network failure. */
export function createLazyLoader(importer) {
  let promise = null;
  return () => {
    if (!promise) {
      promise = importer().catch((err) => {
        promise = null;
        throw err;
      });
    }
    return promise;
  };
}

/** Reduced-motion media query helper. */
export function watchReducedMotion(onChange) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (onChange && mq.addEventListener) {
    mq.addEventListener('change', (e) => onChange(e.matches));
  }
  return mq.matches;
}

/**
 * Power-saving rAF loop: completely halts rAF when stopped or tab is hidden (0% idle CPU/GPU),
 * clamps dt <= 0.05s to prevent physics tunneling after pauses/tab switches.
 */
export function createLoop(onTick, { onHidden, onVisible } = {}) {
  let rafId = 0;
  let running = false;
  let last = 0;

  const frame = (now) => {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    onTick(dt, now * 0.001);
  };

  const api = {
    get running() {
      return running;
    },
    start() {
      if (running || document.hidden) return;
      running = true;
      last = performance.now();
      rafId = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
  };

  const handleVis = () => {
    if (document.hidden) {
      if (running) api.stop();
      onHidden?.();
    } else {
      onVisible?.();
    }
  };
  document.addEventListener('visibilitychange', handleVis);
  api.dispose = () => {
    api.stop();
    document.removeEventListener('visibilitychange', handleVis);
  };
  return api;
}

/**
 * Unified zero-asset procedural Web Audio synthesizer shared across all games.
 * Syncs mute state site-wide via localStorage.
 */
export class SoundBase {
  constructor(muteKey = MUTE_KEY) {
    this.ctx = null;
    this.muteKey = muteKey;
    this.muted = store.get(muteKey, '0') === '1';
  }

  isMuted() {
    return this.muted;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(next) {
    this.muted = Boolean(next);
    store.set(this.muteKey, this.muted ? '1' : '0');
    if (!this.muted) this.unlock();
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  ready() {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    return this.ctx && this.ctx.state === 'running' ? this.ctx : null;
  }

  tone({ type = 'sine', freq = 440, endFreq = null, duration = 0.12, gain = 0.1, delay = 0, attack = 0.008 }) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + Math.min(attack, duration * 0.3));
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  noise({ duration = 0.1, gain = 0.08, cutoff = 1600, type = 'bandpass', q = 1.1, delay = 0 }) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const n = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(cutoff, t);
    filter.Q.setValueAtTime(q, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  pentatonic(step = 0) {
    return PENTATONIC[clamp(step, 0, PENTATONIC.length - 1)];
  }

  chord(freqs, { type = 'sine', stepDelay = 0.06, duration = 0.28, gain = 0.09 } = {}) {
    freqs.forEach((freq, i) => this.tone({ type, freq, duration, gain, delay: i * stepDelay }));
  }
}
