import '../../../src/shared/base.css';
import './style.css';
import { createLazyLoader } from '../../../src/shared/core.js';
import { SoundEngine } from './audio.js';

const $ = (id) => document.getElementById(id);
const fmtTime = (s) => `${s.toFixed(1).padStart(4, '0')}s`;
const loadGameModule = createLazyLoader(() => import('./game.js'));

function createUI() {
  const stage = $('app'), hud = $('hud'), hudHp = $('hud-hp'), hpDots = [...hudHp.querySelectorAll('.hp-dot')];
  const hudWave = $('hud-wave'), hudTime = $('hud-time'), hudScore = $('hud-score'), hudCombo = $('hud-combo');
  const btnDash = $('btn-dash'), dashBar = $('dash-bar'), btnMute = $('btn-mute'), muteLabel = $('mute-label');
  const waveBanner = $('wave-banner'), hintBar = $('hint-bar'), calloutLayer = $('callout-layer');
  const pauseOverlay = $('pause-overlay'), gameoverDialog = $('gameover-dialog'), btnReclaim = $('btn-reclaim');

  let bannerTimer = 0, lastWave = -1, lastHp = -1, lastCombo = -1, lastComboOn = false;

  return {
    stage, gameoverDialog,
    setPhase(p) { stage.dataset.phase = p; hud.setAttribute('aria-hidden', p === 'blank' ? 'true' : 'false'); },
    setCursorHidden(h) { stage.classList.toggle('cursor-hidden', Boolean(h)); },
    setMuted(m) { btnMute.setAttribute('aria-pressed', m ? 'true' : 'false'); muteLabel.textContent = m ? 'MUTE' : 'SFX'; },
    setPauseVisible(v) { pauseOverlay.hidden = !v; },
    showWaveBanner(text) {
      waveBanner.textContent = text;
      waveBanner.classList.add('is-visible');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => waveBanner.classList.remove('is-visible'), 2600);
    },
    showHint(text) { hintBar.textContent = text; hintBar.setAttribute('aria-hidden', 'false'); hintBar.classList.add('is-visible'); },
    hideHint() { hintBar.classList.remove('is-visible'); hintBar.setAttribute('aria-hidden', 'true'); },
    spawnCallout(x, y, text, variant = 'smash') {
      const el = document.createElement('div');
      el.className = `callout is-${variant}`;
      el.textContent = text;
      el.style.left = `${Math.max(48, Math.min(window.innerWidth - 48, x))}px`;
      el.style.top = `${Math.max(76, Math.min(window.innerHeight - 40, y))}px`;
      calloutLayer.appendChild(el);
      setTimeout(() => el.remove(), 960);
    },
    clearCallouts() { calloutLayer.textContent = ''; },
    flashHpLoss(rem) {
      const dot = hpDots[rem];
      if (dot) { dot.classList.add('is-hurt'); setTimeout(() => dot.classList.remove('is-hurt'), 360); }
    },
    updateHUD({ time, score, wave, hp, combo, comboActive, dashRatio, dashReady, force }) {
      hudTime.textContent = fmtTime(time);
      hudScore.textContent = String(score);
      dashBar.style.transform = `scaleX(${dashRatio.toFixed(3)})`;
      btnDash.classList.toggle('is-ready', dashReady);
      if (force || wave !== lastWave) { lastWave = wave; hudWave.textContent = `Wave ${wave}`; }
      if (force || hp !== lastHp) {
        lastHp = hp;
        hudHp.setAttribute('aria-label', `剩余护盾 ${hp} / ${hpDots.length}`);
        hpDots.forEach((d, i) => d.classList.toggle('is-active', i < hp));
      }
      if (force || combo !== lastCombo || comboActive !== lastComboOn) {
        lastCombo = combo; lastComboOn = comboActive;
        hudCombo.hidden = !comboActive;
        if (comboActive) { hudCombo.textContent = `×${combo}`; hudCombo.classList.toggle('is-hot', combo >= 4); }
      }
    },
    openGameOver({ time, score, bestScore, isNewBest, wrecked, wave, maxCombo, reason }) {
      $('gameover-reason').textContent = reason;
      $('stat-time').textContent = fmtTime(time);
      $('stat-score').textContent = String(score);
      $('stat-best').textContent = String(bestScore);
      $('stat-best-badge').hidden = !isNewBest;
      $('stat-wrecked').textContent = String(wrecked);
      $('stat-wave').textContent = `Wave ${wave}`;
      $('stat-max-combo').textContent = `Max Combo ×${maxCombo}`;
      if (!gameoverDialog.open) gameoverDialog.showModal ? gameoverDialog.showModal() : gameoverDialog.setAttribute('open', '');
      btnReclaim.focus();
    },
    closeGameOver() { if (gameoverDialog.open) gameoverDialog.close(); }
  };
}

// ==================== Pure-2D Phase 0 Blank Sequence (Zero Three.js!) ====================

const canvas = $('game-canvas');
const sound = new SoundEngine();
const ui = createUI();
ui.setMuted(sound.muted);

let game = null, blankClicks = 0, blankDecayTimer = 0, pendingAwaken = false;
let lastPtr = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5, pointerType: 'mouse' };

function spawnBlankRing(x, y, size = 140, tone = '', opacity = 0.45) {
  const el = document.createElement('span');
  el.className = `blank-ring${tone ? ` is-${tone}` : ''}`;
  el.style.cssText = `--rx:${x}px;--ry:${y}px;--rs:${size}px;--ro:${opacity}`;
  ui.stage.appendChild(el);
  setTimeout(() => el.remove(), 560);
}

function shakeStage() {
  ui.stage.classList.remove('is-shaking');
  void ui.stage.offsetWidth;
  ui.stage.classList.add('is-shaking');
}

async function handleBlankPoke(x, y, pointerType = 'mouse') {
  if (pendingAwaken || (game && game.phase !== 'blank')) return;
  sound.unlock();
  blankClicks += 1;
  clearTimeout(blankDecayTimer);

  // Silently preload Three.js & 3D game on Click 1 (zero upfront bundle!)
  if (blankClicks === 1) loadGameModule().catch(() => {});

  const w = window.innerWidth, h = window.innerHeight;
  if (blankClicks < 7) {
    blankDecayTimer = setTimeout(() => {
      if (!game || game.phase === 'blank') blankClicks = 0;
    }, 4500);

    // Clicks 1 & 2 stay completely silent and visually pure blank
    if (blankClicks <= 2) return;

    const step = blankClicks - 2; // 1..4
    sound.playBlankPing(step);
    spawnBlankRing(x, y, 96 + step * 34, step >= 3 ? 'vermilion' : '', 0.22 + step * 0.1);

    if (step === 2) {
      shakeStage();
      spawnBlankRing(14, y * 0.7 + h * 0.15, 160, 'vermilion', 0.52);
    } else if (step === 3) {
      shakeStage();
      spawnBlankRing(w - 14, h - y * 0.7 - h * 0.15, 190, 'vermilion', 0.6);
      spawnBlankRing(14, y * 0.8 + h * 0.1, 165, '', 0.45);
    } else if (step === 4) {
      shakeStage();
      spawnBlankRing(x, y, 240, 'cobalt', 0.68);
      spawnBlankRing(w * 0.5, 14, 210, 'vermilion', 0.68);
      spawnBlankRing(14, h * 0.5, 210, 'vermilion', 0.68);
      spawnBlankRing(w - 14, h * 0.5, 210, 'vermilion', 0.68);
    }
    return;
  }

  // Click 7 — Awaken into 3D at exact pointer coordinates!
  pendingAwaken = true;
  blankClicks = 0;
  try {
    const { CursorGame } = await loadGameModule();
    if (!game) {
      game = new CursorGame({ canvas, ui, sound, onReturnToBlank: () => { blankClicks = 0; } });
    }
    game.awaken(true, { x, y, pointerType });
  } catch {
    blankClicks = 6;
  } finally {
    pendingAwaken = false;
  }
}

// Passively record pointer coordinates (NO mouse-move auto-trigger!)
canvas.addEventListener('pointermove', (e) => {
  if (!game || game.phase === 'blank') {
    lastPtr = { x: e.clientX, y: e.clientY, pointerType: e.pointerType || 'mouse' };
  }
}, { passive: true });

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  if (!game || game.phase === 'blank') {
    lastPtr = { x: e.clientX, y: e.clientY, pointerType: e.pointerType || 'mouse' };
    handleBlankPoke(e.clientX, e.clientY, lastPtr.pointerType);
  }
});

window.addEventListener('keydown', (e) => {
  if (!game || game.phase === 'blank') return;
  if (e.code === 'KeyM') {
    e.preventDefault();
    ui.setMuted(sound.toggleMute());
  }
});

// HUD & Dialog Buttons
$('btn-dash').addEventListener('click', (e) => { e.stopPropagation(); sound.unlock(); game?.triggerDash(); });
$('btn-mute').addEventListener('click', (e) => { e.stopPropagation(); ui.setMuted(sound.toggleMute()); });
$('btn-pause').addEventListener('click', (e) => { e.stopPropagation(); if (game) game.phase === 'paused' ? game.resume() : game.pause(); });
$('btn-reset').addEventListener('click', (e) => { e.stopPropagation(); game?.restartActive(); });
$('btn-resume').addEventListener('click', () => game?.resume());
$('btn-pause-restart').addEventListener('click', () => game?.restartActive());
$('btn-pause-blank').addEventListener('click', () => game?.returnToBlank());
$('btn-reclaim').addEventListener('click', () => game?.restartActive());
$('btn-return-blank').addEventListener('click', () => game?.returnToBlank());
ui.gameoverDialog.addEventListener('cancel', (e) => { e.preventDefault(); game?.returnToBlank(); });
