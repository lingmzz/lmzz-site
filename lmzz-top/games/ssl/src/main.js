import { createHubNotifier, createLazyLoader, watchReducedMotion } from '../../../src/shared/core.js';
import { LEVELS } from './levels.js';
import { sound } from './audio.js';

const CRACK_CLICKS = 6;
const GLITCH_LABELS = ['NET::ERR_CERT_AUTHORITY_INVALID', 'ERR_SSL_PINNED_KEY_NOT_IN_CERT_CHAIN', 'TLS_HANDSHAKE_RETRY'];
const notifyHub = createHubNotifier('ssl');
const loadSceneModule = createLazyLoader(() => import('./scene.js'));
const $ = (id) => document.getElementById(id);

function formatDuration(ms) {
  const s = Math.max(0, ms / 1000);
  const pad = (n) => String(Math.floor(n)).padStart(2, '0');
  return `${pad(s / 60)}:${pad(s % 60)}.${Math.floor((s * 10) % 10)}`;
}

class SSLOpticGame {
  constructor() {
    this.el = {
      stage: $('stage'), disguise: $('ssl-disguise'), card: $('ssl-card'),
      padlock: $('padlock-wrap'), codeWrap: $('ssl-code-wrap'), code: $('ssl-code'),
      sparks: $('code-sparks'), hud: $('hud'), stageNum: $('hud-stage'),
      title: $('hud-title'), locks: $('hud-locks'), moves: $('hud-moves'),
      reset: $('reset-btn'), mute: $('mute-btn'), toast: $('stage-toast'),
      dialog: $('finale-dialog'), statMoves: $('stat-moves'),
      statTime: $('stat-time'), replay: $('replay-btn'),
    };

    this.reducedMotion = watchReducedMotion((v) => { this.reducedMotion = v; });
    this.crackCount = 0;
    this.crackDecayTimer = 0;
    this.awakening = false;
    this.awakened = false;
    this.scene3d = null;
    this.stageIndex = 0;
    this.pieceStates = {};
    this.totalMoves = 0;
    this.isTransitioning = false;
    this.clearTimer = 0;
    this.startTime = 0;

    this.el.mute.setAttribute('aria-pressed', String(sound.isMuted()));
    this._bindEvents();
  }

  _bindEvents() {
    const trigger = () => { if (!this.awakened && !this.awakening) this.handleDisguiseClick(); };
    // Strictly require clicking the broken padlock or error code (not warning text)
    this.el.padlock.addEventListener('click', trigger);
    this.el.codeWrap.addEventListener('click', trigger);
    this.el.reset.addEventListener('click', () => this.resetCurrentStage());
    this.el.mute.addEventListener('click', () => this.toggleMute());
    this.el.replay.addEventListener('click', () => this.restartChallenge());

    window.addEventListener('keydown', (e) => {
      if (!this.awakened || this.el.dialog.open || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'r') { e.preventDefault(); this.resetCurrentStage(); }
      else if (k === 'm') { e.preventDefault(); this.toggleMute(); }
    });
  }

  handleDisguiseClick() {
    this.crackCount += 1;
    clearTimeout(this.crackDecayTimer);
    // Silently preload Three.js & OpticalScene on Click 1 (zero WebGL/rAF on initial load)
    if (this.crackCount === 1) loadSceneModule().catch(() => {});

    if (this.crackCount < CRACK_CLICKS) {
      this.crackDecayTimer = setTimeout(() => {
        if (!this.awakened && !this.awakening) {
          this.crackCount = 0;
          delete this.el.card.dataset.crack;
          this.el.code.textContent = 'NET::ERR_CERT_DATE_INVALID';
          this.el.codeWrap.classList.remove('is-flash');
        }
      }, 6000);

      // Click 1 stays completely silent & static
      if (this.crackCount === 1) return;

      sound.playCrack(this.crackCount);
      this.el.card.dataset.crack = String(this.crackCount);
      this.el.padlock.classList.remove('is-shudder');
      void this.el.padlock.offsetWidth;
      this.el.padlock.classList.add('is-shudder');
      if (this.crackCount >= 3) {
        this._spawnCodeSparks(4 + this.crackCount * 2);
        this.el.codeWrap.classList.add('is-flash');
        this.el.code.textContent = GLITCH_LABELS[this.crackCount - 3] || 'NET::ERR_CERT_DATE_INVALID';
        setTimeout(() => {
          if (!this.awakened && !this.awakening) {
            this.el.code.textContent = 'NET::ERR_CERT_DATE_INVALID';
            this.el.codeWrap.classList.remove('is-flash');
          }
        }, 260);
      }
      return;
    }

    this._awaken();
  }

  async _awaken() {
    if (this.awakening || this.awakened) return;
    this.awakening = true;
    sound.playAwaken();
    notifyHub('discover');
    this._spawnCodeSparks(18);
    this.el.disguise.classList.add('is-unfolding');

    try {
      const { OpticalScene } = await loadSceneModule();
      if (!this.scene3d) {
        this.scene3d = new OpticalScene(this.el.stage, {
          onPieceClick: (id) => this.handlePieceClick(id),
        });
      }
      this.awakened = true;
      this.startTime = performance.now();
      this.loadStage(0, false);
      this.scene3d.awaken();
      setTimeout(() => {
        this.el.hud.classList.remove('hidden');
        this.el.toast.classList.remove('hidden');
      }, this.reducedMotion ? 0 : 220);
    } catch {
      this.awakening = false;
      this.crackCount = CRACK_CLICKS - 1;
      this.el.disguise.classList.remove('is-unfolding');
    }
  }

  _spawnCodeSparks(count) {
    if (this.reducedMotion) return;
    const { width: w = 210, height: h = 26 } = this.el.code.getBoundingClientRect();
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('span');
      const a = Math.random() * Math.PI * 2, d = 18 + Math.random() * 44;
      dot.className = 'spark-dot';
      dot.style.left = `${Math.random() * w}px`;
      dot.style.top = `${Math.random() * h}px`;
      dot.style.setProperty('--tx', `${Math.cos(a) * d}px`);
      dot.style.setProperty('--ty', `${Math.sin(a) * d}px`);
      this.el.sparks.appendChild(dot);
      setTimeout(() => dot.remove(), 520);
    }
  }

  loadStage(index, showToast = true) {
    clearTimeout(this.clearTimer);
    this.stageIndex = index;
    this.isTransitioning = false;
    const level = LEVELS[index];
    this.pieceStates = Object.fromEntries(level.pieces.map((p) => [p.id, p.initial]));

    const trace = this.scene3d.loadLevel(level, this.pieceStates);
    this._renderHUD(level, trace);
    this.el.toast.classList.remove('is-clear');
    this.el.toast.textContent = level.hint;
    if (showToast) this.el.toast.classList.remove('hidden');
  }

  handlePieceClick(pieceId) {
    if (!this.awakened || this.isTransitioning) return;
    const level = LEVELS[this.stageIndex];
    const piece = level.pieces.find((p) => p.id === pieceId);
    if (!piece) return;

    const next = this.pieceStates[pieceId] === 0 ? 1 : 0;
    this.pieceStates[pieceId] = next;
    this.totalMoves += 1;

    sound.playRotate(piece.type === 'splitter');
    this.scene3d.rotatePieceVisual(pieceId, next);
    const trace = this.scene3d.updateBeams(this.pieceStates, true);
    this._renderHUD(level, trace);

    if (trace.solved) this._handleStageSolved(level);
    else if (trace.newlyLit > 0) sound.playLockEngage();
  }

  _handleStageSolved(level) {
    this.isTransitioning = true;
    const isFinal = this.stageIndex === LEVELS.length - 1;
    this.el.toast.classList.add('is-clear');

    if (isFinal) {
      sound.playFinale();
      notifyHub('clear');
      this.el.toast.textContent = 'HTTPS 200 OK · 根证书四锁全部验证通过';
      const elapsed = performance.now() - this.startTime;
      this.clearTimer = setTimeout(() => {
        this.el.statMoves.textContent = `${this.totalMoves} 步`;
        this.el.statTime.textContent = formatDuration(elapsed);
        if (typeof this.el.dialog.showModal === 'function') {
          if (!this.el.dialog.open) this.el.dialog.showModal();
        } else {
          this.el.dialog.setAttribute('open', '');
        }
      }, this.reducedMotion ? 250 : 1150);
    } else {
      sound.playStageClear();
      this.el.toast.textContent = `${level.code} ${level.title} · 光路验证通过`;
      this.clearTimer = setTimeout(
        () => this.loadStage(this.stageIndex + 1, true),
        this.reducedMotion ? 320 : 1050
      );
    }
  }

  resetCurrentStage() {
    if (!this.awakened || this.isTransitioning) return;
    const level = LEVELS[this.stageIndex];
    level.pieces.forEach((p) => { this.pieceStates[p.id] = p.initial; });
    sound.playReset();
    this.scene3d.syncPieceOrientations(this.pieceStates);
    this._renderHUD(level, this.scene3d.updateBeams(this.pieceStates, false));
  }

  toggleMute() {
    this.el.mute.setAttribute('aria-pressed', String(sound.toggleMute()));
  }

  _renderHUD(level, trace) {
    this.el.stageNum.textContent = `${level.id} / ${LEVELS.length}`;
    this.el.title.textContent = level.title;
    this.el.moves.textContent = String(this.totalMoves);
    this.el.locks.replaceChildren(...level.receivers.map((_, i) => {
      const pip = document.createElement('span');
      const lit = Boolean(trace?.litReceivers.has(i));
      pip.className = lit ? 'lock-pip is-lit' : 'lock-pip';
      pip.title = lit ? 'HTTPS 安全锁已点亮' : '未连接';
      return pip;
    }));
  }

  restartChallenge() {
    if (this.el.dialog.open) this.el.dialog.close();
    this.totalMoves = 0;
    this.startTime = performance.now();
    sound.playAwaken();
    this.loadStage(0, true);
  }
}

window.addEventListener('DOMContentLoaded', () => new SSLOpticGame());
