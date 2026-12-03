import './style.css';
import { SoundEngine } from './audio.js';
import { CursorGame } from './game.js';

function createUIController() {
  const stage = document.getElementById('app');
  const hud = document.getElementById('hud');
  const hudWave = document.getElementById('hud-wave');
  const hudHp = document.getElementById('hud-hp');
  const hpDots = Array.from(hudHp.querySelectorAll('.hp-dot'));
  const hudTime = document.getElementById('hud-time');
  const hudScore = document.getElementById('hud-score');
  const hudCombo = document.getElementById('hud-combo');
  const btnDash = document.getElementById('btn-dash');
  const dashBar = document.getElementById('dash-bar');
  const btnMute = document.getElementById('btn-mute');
  const muteLabel = document.getElementById('mute-label');
  const btnPause = document.getElementById('btn-pause');
  const btnReset = document.getElementById('btn-reset');

  const waveBanner = document.getElementById('wave-banner');
  const hintBar = document.getElementById('hint-bar');
  const calloutLayer = document.getElementById('callout-layer');

  const pauseOverlay = document.getElementById('pause-overlay');
  const btnResume = document.getElementById('btn-resume');
  const btnPauseRestart = document.getElementById('btn-pause-restart');
  const btnPauseBlank = document.getElementById('btn-pause-blank');

  const gameoverDialog = document.getElementById('gameover-dialog');
  const gameoverReason = document.getElementById('gameover-reason');
  const statTime = document.getElementById('stat-time');
  const statScore = document.getElementById('stat-score');
  const statBest = document.getElementById('stat-best');
  const statBestBadge = document.getElementById('stat-best-badge');
  const statWrecked = document.getElementById('stat-wrecked');
  const statWave = document.getElementById('stat-wave');
  const statMaxCombo = document.getElementById('stat-max-combo');
  const btnReclaim = document.getElementById('btn-reclaim');
  const btnReturnBlank = document.getElementById('btn-return-blank');

  let waveBannerTimer = null;
  let lastRenderedWave = -1;
  let lastRenderedHp = -1;
  let lastRenderedCombo = -1;
  let lastRenderedComboActive = false;

  const formatTime = (sec) => `${sec.toFixed(1).padStart(4, '0')}s`;

  return {
    elements: {
      btnDash,
      btnMute,
      btnPause,
      btnReset,
      btnResume,
      btnPauseRestart,
      btnPauseBlank,
      btnReclaim,
      btnReturnBlank,
      gameoverDialog
    },

    setPhase(phase) {
      stage.dataset.phase = phase;
      hud.setAttribute('aria-hidden', phase === 'blank' ? 'true' : 'false');
    },

    setCursorHidden(hidden) {
      stage.classList.toggle('cursor-hidden', Boolean(hidden));
    },

    setMuted(muted) {
      btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
      muteLabel.textContent = muted ? 'MUTE' : 'SFX';
    },

    setPauseVisible(visible) {
      pauseOverlay.hidden = !visible;
    },

    showWaveBanner(text) {
      waveBanner.textContent = text;
      waveBanner.classList.add('is-visible');
      clearTimeout(waveBannerTimer);
      waveBannerTimer = setTimeout(() => {
        waveBanner.classList.remove('is-visible');
      }, 2600);
    },

    showHint(text) {
      hintBar.textContent = text;
      hintBar.setAttribute('aria-hidden', 'false');
      hintBar.classList.add('is-visible');
    },

    hideHint() {
      hintBar.classList.remove('is-visible');
      hintBar.setAttribute('aria-hidden', 'true');
    },

    spawnCallout(x, y, text, variant = 'smash') {
      const el = document.createElement('div');
      el.className = `callout is-${variant}`;
      el.textContent = text;
      el.style.left = `${Math.max(48, Math.min(window.innerWidth - 48, x))}px`;
      el.style.top = `${Math.max(76, Math.min(window.innerHeight - 40, y))}px`;
      calloutLayer.appendChild(el);
      setTimeout(() => el.remove(), 960);
    },

    clearCallouts() {
      calloutLayer.textContent = '';
    },

    flashHpLoss(remainingHp) {
      const lostDot = hpDots[remainingHp];
      if (lostDot) {
        lostDot.classList.add('is-hurt');
        setTimeout(() => lostDot.classList.remove('is-hurt'), 360);
      }
    },

    updateHUD({ time, score, wave, hp, combo, comboActive, dashRatio, dashReady, force }) {
      hudTime.textContent = formatTime(time);
      hudScore.textContent = String(score);
      dashBar.style.transform = `scaleX(${dashRatio.toFixed(3)})`;
      btnDash.classList.toggle('is-ready', dashReady);

      if (force || wave !== lastRenderedWave) {
        lastRenderedWave = wave;
        hudWave.textContent = `Wave ${wave}`;
      }

      if (force || hp !== lastRenderedHp) {
        lastRenderedHp = hp;
        hudHp.setAttribute('aria-label', `剩余护盾 ${hp} / ${hpDots.length}`);
        hpDots.forEach((dot, idx) => {
          dot.classList.toggle('is-active', idx < hp);
        });
      }

      if (force || combo !== lastRenderedCombo || comboActive !== lastRenderedComboActive) {
        lastRenderedCombo = combo;
        lastRenderedComboActive = comboActive;
        if (comboActive) {
          hudCombo.hidden = false;
          hudCombo.textContent = `×${combo}`;
          hudCombo.classList.toggle('is-hot', combo >= 4);
        } else {
          hudCombo.hidden = true;
        }
      }
    },

    openGameOver({ time, score, bestScore, isNewBest, wrecked, wave, maxCombo, reason }) {
      gameoverReason.textContent = reason;
      statTime.textContent = formatTime(time);
      statScore.textContent = String(score);
      statBest.textContent = String(bestScore);
      statBestBadge.hidden = !isNewBest;
      statWrecked.textContent = String(wrecked);
      statWave.textContent = `Wave ${wave}`;
      statMaxCombo.textContent = `Max Combo ×${maxCombo}`;

      if (!gameoverDialog.open) {
        if (typeof gameoverDialog.showModal === 'function') {
          gameoverDialog.showModal();
        } else {
          gameoverDialog.setAttribute('open', '');
        }
      }
      btnReclaim.focus();
    },

    closeGameOver() {
      if (gameoverDialog.open) {
        gameoverDialog.close();
      }
    }
  };
}

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const sound = new SoundEngine();
  const ui = createUIController();
  ui.setMuted(sound.muted);

  const game = new CursorGame({ canvas, ui, sound });

  const {
    btnDash,
    btnMute,
    btnPause,
    btnReset,
    btnResume,
    btnPauseRestart,
    btnPauseBlank,
    btnReclaim,
    btnReturnBlank,
    gameoverDialog
  } = ui.elements;

  btnDash.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.unlock();
    game.triggerDash();
  });

  btnMute.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.setMuted(sound.toggleMute());
  });

  btnPause.addEventListener('click', (e) => {
    e.stopPropagation();
    if (game.phase === 'paused') {
      game.resume();
    } else {
      game.pause();
    }
  });

  btnReset.addEventListener('click', (e) => {
    e.stopPropagation();
    game.restartActive();
  });

  btnResume.addEventListener('click', () => game.resume());
  btnPauseRestart.addEventListener('click', () => game.restartActive());
  btnPauseBlank.addEventListener('click', () => game.returnToBlank());

  btnReclaim.addEventListener('click', () => game.restartActive());
  btnReturnBlank.addEventListener('click', () => game.returnToBlank());

  // Prevent Esc from dismissing Game Over dialog into a stuck state
  gameoverDialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    game.returnToBlank();
  });
}

bootstrap();
