import '../../../src/shared/base.css';
import './style.css';
import {
  clamp,
  createHubNotifier,
  createLazyLoader,
  createLoop,
  store,
  watchReducedMotion
} from '../../../src/shared/core.js';
import {
  BOX,
  CLEAR_SCORE_THRESHOLD,
  COOKIE_TIERS,
  DROP_COOLDOWN_SECONDS,
  MAX_TIER,
  OVERFLOW_LIMIT_SECONDS,
  rollDropTier
} from './tiers.js';
import { SoundEngine } from './audio.js';
import { CookiePhysics } from './physics.js';
import { CookieBannerDisguise } from './disguise.js';

const BEST_KEY = 'lmzz_cookie_best_v1';
const loadScene = createLazyLoader(() => import('./scene.js'));
const $ = (id) => document.getElementById(id);

class CookieMergeGame {
  constructor() {
    this.reducedMotion = watchReducedMotion((m) => {
      this.reducedMotion = m;
      this.scene?.setReducedMotion(m);
      this.disguise.setReducedMotion(m);
    });

    this.canvas = $('game-canvas');
    this.fxLayer = $('fx-layer');
    this.hud = $('hud');
    this.hudScore = $('hud-score');
    this.hudBest = $('hud-best');
    this.hudCombo = $('hud-combo');
    this.hudLargest = $('hud-largest');
    this.hudClearedBadge = $('hud-cleared-badge');
    this.nextCanvas = $('next-cookie-canvas');
    this.nextTierLabel = $('next-tier-label');
    this.btnMute = $('btn-mute');
    this.btnRestart = $('btn-restart');
    this.overflowBar = $('overflow-bar');
    this.overflowFill = $('overflow-fill');
    this.milestoneToast = $('milestone-toast');
    this.milestoneTag = $('milestone-tag');
    this.milestoneText = $('milestone-text');
    this.controlHint = $('control-hint');
    this.tierStrip = $('tier-strip');
    this.gameoverDialog = $('gameover-dialog');
    this.statScore = $('stat-score');
    this.statBest = $('stat-best');
    this.statLargest = $('stat-largest');
    this.btnClearCache = $('btn-clear-cache');

    this.notifyHub = createHubNotifier('cookie');
    this.audio = new SoundEngine();
    this.scene = null;
    this.contextLost = false;
    this.awakening = false;
    this.awakened = false;

    this.physics = new CookiePhysics({
      onBodyAdded: (b) => this.scene?.addCookieBody(b),
      onBodyRemoved: (b) => this.scene?.removeCookieBody(b),
      onMerge: (evt) => this._handleMerge(evt),
      onImpact: (speed, tier) => this.audio.playImpact(speed, tier),
      onGameOver: () => this._handleGameOver()
    });

    this.score = 0;
    this.bestScore = store.getNum(BEST_KEY, 0);
    this.largestTier = 0;
    this.hasCleared = false;
    this.hasDroppedOnce = false;
    this.currentTier = 0;
    this.nextTier = 1;
    this.aimX = 0;
    this.dropCooldown = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.toastTimer = 0;
    this.elapsed = 0;
    this.keys = { left: false, right: false };
    this.activeTouchPointerId = null;

    // Power-saving rAF loop: never starts until Click 6, halts automatically when tab hidden
    this.loop = createLoop((dt) => this._tick(dt), {
      onVisible: () => {
        if (this.awakened && !this.contextLost) this.loop.start();
      }
    });

    this._buildTierStrip();
    this._syncMuteUi();
    this._bindEvents();

    this.disguise = new CookieBannerDisguise({
      reducedMotion: this.reducedMotion,
      onResist: (step) => {
        if (step === 1) {
          loadScene().catch(() => {});
          return;
        }
        this.audio.playBannerResist(step);
      },
      onShatter: () => this._awakenGame()
    });
  }

  async _awakenGame() {
    if (this.awakening || this.awakened) return;
    this.awakening = true;

    document.title = '同意所有 Cookie · lmzz.top';
    this.notifyHub('discover');
    this.audio.playBannerShatter();

    try {
      const { CookieScene } = await loadScene();
      if (this.awakened) return;
      this.scene = new CookieScene(this.canvas, this.reducedMotion, {
        onContextLost: () => {
          this.contextLost = true;
          this.loop.stop();
        },
        onContextRestored: () => {
          this.contextLost = false;
          this.scene?.resize();
          if (this.awakened) this.loop.start();
        }
      });
      this.awakened = true;
      this.scene.effects.emitBannerShatter(1.65);
      this.scene.addShake(0.65);
      this.scene.revealBox();

      this.canvas.classList.add('active');
      this.hud.hidden = false;
      this.tierStrip.hidden = false;
      this.controlHint.hidden = false;

      this._startFreshRun();
      this.loop.start();
    } finally {
      this.awakening = false;
    }
  }

  _startFreshRun() {
    this.physics.reset();
    this.score = 0;
    this.largestTier = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.dropCooldown = 0.25;
    this.aimX = 0;
    this.currentTier = rollDropTier(0);
    this.nextTier = rollDropTier(0);

    if (this.gameoverDialog.open) this.gameoverDialog.close();
    this.overflowBar.hidden = true;
    this.overflowFill.style.width = '0%';
    this.hudCombo.hidden = true;
    this.scene?.setOverflowVisual(0, 0);

    this._updateHud();
    this._updateNextPreview();
    this._updateTierStrip();
  }

  _buildTierStrip() {
    this.tierChips = [];
    this.tierStrip.innerHTML = '';
    COOKIE_TIERS.forEach((def, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'tier-sep';
        sep.textContent = '›';
        sep.setAttribute('aria-hidden', 'true');
        this.tierStrip.appendChild(sep);
      }
      const chip = document.createElement('span');
      chip.className = 'tier-chip';
      const dot = document.createElement('span');
      dot.className = 'tier-chip-dot';
      dot.style.backgroundColor = def.doughMid;
      const text = document.createElement('span');
      text.textContent = def.label;
      chip.append(dot, text);
      this.tierStrip.appendChild(chip);
      this.tierChips.push(chip);
    });
  }

  _updateTierStrip() {
    this.tierChips.forEach((chip, idx) => {
      chip.classList.toggle('unlocked', idx <= this.largestTier);
      chip.classList.toggle('latest', idx === this.largestTier);
    });
  }

  _updateHud() {
    this.hudScore.textContent = String(this.score);
    this.hudBest.textContent = String(this.bestScore);
    this.hudLargest.textContent = COOKIE_TIERS[this.largestTier].label;
    this.hudClearedBadge.hidden = !this.hasCleared;
  }

  _updateNextPreview() {
    this.scene?.assets.drawMiniPreview(this.nextCanvas, this.nextTier);
    this.nextTierLabel.textContent = COOKIE_TIERS[this.nextTier].label;
  }

  _syncMuteUi() {
    this.btnMute.classList.toggle('muted', this.audio.muted);
    this.btnMute.setAttribute('aria-pressed', String(this.audio.muted));
  }

  _clampAimX(x) {
    const r = COOKIE_TIERS[this.currentTier].radius;
    const hw = BOX.width * 0.5;
    return clamp(x, -hw + r, hw - r);
  }

  _dropCurrentCookie() {
    if (!this.awakened || this.physics.gameOver || this.gameoverDialog.open || this.dropCooldown > 0) return;

    this.physics.spawnCookie(this.currentTier, this._clampAimX(this.aimX), BOX.spawnY, { vy: -1.1 });
    this.audio.playDrop(this.currentTier);

    if (this.currentTier > this.largestTier) {
      this.largestTier = this.currentTier;
      this._updateTierStrip();
    }

    if (!this.hasDroppedOnce) {
      this.hasDroppedOnce = true;
      this.controlHint.classList.add('faded');
      setTimeout(() => { this.controlHint.hidden = true; }, 450);
    }

    this.currentTier = this.nextTier;
    this.nextTier = rollDropTier(this.largestTier);
    this.aimX = this._clampAimX(this.aimX);
    this.dropCooldown = DROP_COOLDOWN_SECONDS;

    this._updateHud();
    this._updateNextPreview();
  }

  _handleMerge({ tier, supernova, x, y }) {
    this.comboCount = this.comboTimer > 0 ? this.comboCount + 1 : 1;
    this.comboTimer = 1.2;

    const base = supernova ? 1024 : COOKIE_TIERS[tier].score;
    const gained = Math.round(base * (1 + (this.comboCount - 1) * 0.5));
    this.score += gained;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      store.set(BEST_KEY, this.bestScore);
    }
    if (tier > this.largestTier) {
      this.largestTier = tier;
      this._updateTierStrip();
    }

    this.scene?.effects.emitMergeBurst(x, y, tier, { supernova, combo: this.comboCount });
    this.audio.playMerge(tier, this.comboCount);

    if (supernova || tier >= 7) {
      this.scene?.addShake(supernova ? 0.85 : 0.45);
      this.audio.playCelebration();
    } else if (tier >= 4) {
      this.scene?.addShake(0.14 + (tier - 4) * 0.06);
    }

    const text = supernova ? `1GB SUPERNOVA +${gained}` : this.comboCount >= 2 ? `+${gained} ×${this.comboCount}` : `+${gained}`;
    this._spawnScorePopup(x, y, text, supernova || tier >= 7 ? 'milestone' : this.comboCount >= 2 ? 'combo' : '');

    if (this.comboCount >= 2) {
      this.hudCombo.textContent = `×${this.comboCount}`;
      this.hudCombo.hidden = false;
    }

    if (supernova) {
      this._showToast('1GB × 2', '超级曲奇坍缩！继续畅玩', true);
    } else if (tier === MAX_TIER) {
      this._markCleared('1GB SUPER COOKIE', '已烘焙出 1GB 黄金巨型曲奇！继续冲刺高分', true);
    } else if (tier === 7) {
      this._markCleared('1MB CLEAR', '已合成 1MB Cookie · 关卡达成', false);
    } else if (!this.hasCleared && this.score >= CLEAR_SCORE_THRESHOLD) {
      this._markCleared('SCORE CLEAR', `已突破 ${CLEAR_SCORE_THRESHOLD} 分 · 关卡达成`, false);
    }
    this._updateHud();
  }

  _markCleared(tag, message, isGold = false) {
    if (!this.hasCleared) {
      this.hasCleared = true;
      this.notifyHub('clear');
      this.hudClearedBadge.hidden = false;
      this.audio.playCelebration();
    }
    this._showToast(tag, message, isGold);
  }

  _showToast(tag, text, isGold = false) {
    this.milestoneTag.textContent = tag;
    this.milestoneTag.classList.toggle('gold', isGold);
    this.milestoneText.textContent = text;
    this.milestoneToast.hidden = false;
    this.toastTimer = 3.2;
  }

  _spawnScorePopup(wx, wy, text, variant = '') {
    if (this.reducedMotion || !this.scene) return;
    const pos = this.scene.worldToScreen(wx, wy);
    const el = document.createElement('span');
    el.className = variant ? `score-pop ${variant}` : 'score-pop';
    el.textContent = text;
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    this.fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 860);
  }

  _handleGameOver() {
    this.audio.playGameOver();
    this.overflowBar.hidden = true;
    this.scene?.setOverflowVisual(1, this.elapsed);

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      store.set(BEST_KEY, this.bestScore);
    }
    this.statScore.textContent = String(this.score);
    this.statBest.textContent = String(this.bestScore);
    this.statLargest.textContent = COOKIE_TIERS[this.largestTier].label;
    if (!this.gameoverDialog.open) this.gameoverDialog.showModal();
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.scene?.resize());

    const active = () => this.awakened && this.scene && !this.physics.gameOver && !this.gameoverDialog.open;

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!active()) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      this.audio.unlock();
      this.aimX = this._clampAimX(this.scene.screenToWorldX(e.clientX, e.clientY));
      if (e.pointerType === 'mouse') {
        this._dropCurrentCookie();
      } else {
        this.activeTouchPointerId = e.pointerId;
        try { this.canvas.setPointerCapture(e.pointerId); } catch {}
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!active()) return;
      if (e.pointerType !== 'mouse' && e.pointerId !== this.activeTouchPointerId) return;
      this.aimX = this._clampAimX(this.scene.screenToWorldX(e.clientX, e.clientY));
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.activeTouchPointerId) return;
      this.activeTouchPointerId = null;
      if (!active()) return;
      this.aimX = this._clampAimX(this.scene.screenToWorldX(e.clientX, e.clientY));
      this._dropCurrentCookie();
    });
    this.canvas.addEventListener('pointercancel', () => { this.activeTouchPointerId = null; });

    const toggleMute = () => { this.audio.toggleMute(); this._syncMuteUi(); };

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'm') return toggleMute();
      if (!this.awakened) return;
      if (k === 'r') return this._startFreshRun();
      if (this.gameoverDialog.open) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this._startFreshRun();
        }
        return;
      }
      if (e.key === 'ArrowLeft' || k === 'a') this.keys.left = true;
      else if (e.key === 'ArrowRight' || k === 'd') this.keys.right = true;
      else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        this.audio.unlock();
        this._dropCurrentCookie();
      }
    });

    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') this.keys.left = false;
      else if (e.key === 'ArrowRight' || k === 'd') this.keys.right = false;
    });

    this.btnMute.addEventListener('click', toggleMute);
    this.btnRestart.addEventListener('click', () => { if (this.awakened) this._startFreshRun(); });
    this.btnClearCache.addEventListener('click', () => this._startFreshRun());
    this.gameoverDialog.addEventListener('cancel', (e) => { e.preventDefault(); this._startFreshRun(); });
  }

  _tick(dt) {
    if (!this.scene || this.contextLost) return;
    this.elapsed += dt;

    if (!this.physics.gameOver) {
      const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
      if (dir) this.aimX = this._clampAimX(this.aimX + dir * 7.8 * dt);
      if (this.dropCooldown > 0) this.dropCooldown = Math.max(0, this.dropCooldown - dt);

      if (this.comboTimer > 0 && (this.comboTimer = Math.max(0, this.comboTimer - dt)) === 0) {
        this.comboCount = 0;
        this.hudCombo.hidden = true;
      }
      if (this.toastTimer > 0 && (this.toastTimer = Math.max(0, this.toastTimer - dt)) === 0) {
        this.milestoneToast.hidden = true;
      }

      this.physics.step(dt);
      this.scene.syncBodies(this.physics.bodies);
      this.scene.setPreviewCookie(this.currentTier, this.aimX, this.dropCooldown <= 0.02);

      const ratio = Math.min(1, this.physics.overflowTimer / OVERFLOW_LIMIT_SECONDS);
      this.scene.setOverflowVisual(ratio, this.elapsed);
      if (ratio > 0.08) {
        this.overflowBar.hidden = false;
        this.overflowFill.style.width = `${(ratio * 100).toFixed(1)}%`;
        if (ratio > 0.35) this.audio.playOverflowTick(ratio);
      } else {
        this.overflowBar.hidden = true;
      }
    } else {
      this.scene.setPreviewCookie(this.currentTier, this.aimX, false);
    }

    this.scene.render(dt);
  }
}

new CookieMergeGame();
