import './styles.css';
import { AudioEngine } from './audio.js';
import { RunnerGame } from './game.js';

const BEST_STORAGE_KEY = 'lmzz_loading99_best_pct';

function loadBestProgress() {
  try {
    const raw = parseFloat(localStorage.getItem(BEST_STORAGE_KEY) || '99.0');
    return Number.isFinite(raw) && raw >= 99.0 ? raw : 99.0;
  } catch {
    return 99.0;
  }
}

function saveBestProgress(value) {
  try {
    localStorage.setItem(BEST_STORAGE_KEY, value.toFixed(1));
  } catch {
    // Ignore storage failures
  }
}

function formatPct(value) {
  return `${value.toFixed(1)}%`;
}

// DOM References
const canvas = document.getElementById('game-canvas');
const disguiseLayer = document.getElementById('disguise-layer');
const loadingTrackWrap = document.getElementById('loading-track-wrap');
const loadingTrack = document.getElementById('loading-track');
const loadingFill = document.getElementById('loading-fill');
const loadingReadout = document.getElementById('loading-readout');
const loadingPrefix = document.getElementById('loading-prefix');
const loadingPct = document.getElementById('loading-pct');
const stuckHint = document.getElementById('stuck-hint');

const hud = document.getElementById('hud');
const hudPct = document.getElementById('hud-pct');
const hudBadge = document.getElementById('hud-badge');
const hudBest = document.getElementById('hud-best');
const hudSpeed = document.getElementById('hud-speed');
const hudShield = document.getElementById('hud-shield');
const miniLeftLabel = document.getElementById('mini-left-label');
const miniRightLabel = document.getElementById('mini-right-label');
const miniProgressFill = document.getElementById('mini-progress-fill');

const btnMute = document.getElementById('btn-mute');
const btnMuteLabel = document.getElementById('btn-mute-label');
const btnPause = document.getElementById('btn-pause');
const btnPauseLabel = document.getElementById('btn-pause-label');
const btnRestart = document.getElementById('btn-restart');

const toastBanner = document.getElementById('toast-banner');
const controlsHint = document.getElementById('controls-hint');

const pauseOverlay = document.getElementById('pause-overlay');
const pauseSub = document.getElementById('pause-sub');
const btnResume = document.getElementById('btn-resume');
const btnPauseRestart = document.getElementById('btn-pause-restart');
const btnPauseDisguise = document.getElementById('btn-pause-disguise');

const gameoverDialog = document.getElementById('gameover-dialog');
const gameoverCode = document.getElementById('gameover-code');
const gameoverMilestone = document.getElementById('gameover-milestone');
const gameoverTitle = document.getElementById('gameover-title');
const gameoverSubtitle = document.getElementById('gameover-subtitle');
const statFinal = document.getElementById('stat-final');
const statBest = document.getElementById('stat-best');
const statNewRecord = document.getElementById('stat-new-record');
const statCleared = document.getElementById('stat-cleared');
const btnRetry = document.getElementById('btn-retry');
const btnBackDisguise = document.getElementById('btn-back-disguise');

// App State
const audio = new AudioEngine();
let bestProgress = loadBestProgress();
let toastTimer = 0;
let gameOverLockUntil = 0;

// Disguise Phase State
let disguiseStage = 'filling'; // 'filling' | 'stalled' | 'broken'
let disguiseClicks = 0;
let disguiseRaf = 0;
let hintTimeout = 0;
let jitterInterval = 0;

function updateMuteUi() {
  const muted = audio.isMuted();
  btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  btnMuteLabel.textContent = muted ? 'MUTED' : 'SFX';
}

function showToast(message, tone = '', durationMs = 2000) {
  window.clearTimeout(toastTimer);
  toastBanner.textContent = message;
  toastBanner.className = `toast-banner is-visible${tone ? ` tone-${tone}` : ''}`;
  toastTimer = window.setTimeout(() => {
    toastBanner.classList.remove('is-visible');
  }, durationMs);
}

function updateHud(snap) {
  hudPct.textContent = formatPct(snap.progress);
  hudPct.classList.toggle('is-overload', snap.overload);

  hudBadge.textContent = snap.overload ? 'OVERLOAD' : 'STUCK 99%';
  hudBadge.classList.toggle('is-overload', snap.overload);

  const displayBest = Math.max(bestProgress, snap.progress);
  hudBest.textContent = `BEST ${formatPct(displayBest)}`;
  hudSpeed.textContent = `${snap.speedMultiplier.toFixed(1)}×`;
  hudShield.hidden = !snap.hasShield;

  if (!snap.overload) {
    const ratio = Math.max(0, Math.min(1, snap.progress - 99.0));
    miniLeftLabel.textContent = '99%';
    miniRightLabel.textContent = '100%';
    miniProgressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    miniProgressFill.classList.remove('is-overload');
  } else {
    const bucket = Math.floor(snap.progress / 50) * 50;
    const nextBucket = bucket + 50;
    const ratio = (snap.progress - bucket) / 50;
    miniLeftLabel.textContent = `${bucket}%`;
    miniRightLabel.textContent = `${nextBucket}%`;
    miniProgressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    miniProgressFill.classList.add('is-overload');
  }
}

const OBSTACLE_EXPLANATIONS = {
  '404': '撞上了 404 NOT FOUND 错误块。单段跳即可轻松越过。',
  '502': '撞上了 502 BAD GATEWAY 高塔。用二段翻滚跳越过它！',
  timeout: '撞上了悬空的 TIMEOUT 横条。贴地奔跑可直接从下方穿过！',
  cors: '被旋转的 CORS 跨域方块拦截。找准时机跳跃避开。'
};

const game = new RunnerGame(canvas, audio, {
  onStateChange(newState, snap) {
    if (newState === 'disguise') {
      hud.classList.remove('is-visible');
      hud.setAttribute('aria-hidden', 'true');
      controlsHint.classList.remove('is-visible');
      pauseOverlay.hidden = true;
      if (gameoverDialog.open) gameoverDialog.close();
      document.title = 'Loading lmzz.top...';
      return;
    }

    if (newState === 'transition' || newState === 'running') {
      hud.classList.add('is-visible');
      hud.setAttribute('aria-hidden', 'false');
      pauseOverlay.hidden = true;
      btnPauseLabel.textContent = 'PAUSE';
      if (gameoverDialog.open) gameoverDialog.close();
      if (!game.hasJumpedOnce) {
        controlsHint.classList.add('is-visible');
      }
      document.title = game.overload ? '100%+ OVERLOAD · lmzz.top' : '99% · lmzz.top';
      return;
    }

    if (newState === 'paused') {
      pauseSub.textContent = `当前进度 ${formatPct(snap.progress)}`;
      pauseOverlay.hidden = false;
      btnPauseLabel.textContent = 'RESUME';
    }
  },

  onHudUpdate(snap) {
    updateHud(snap);
  },

  onFirstJump() {
    controlsHint.classList.remove('is-visible');
  },

  onPacketCollect({ combo, isKb, grantedShield, overload }) {
    if (grantedShield) {
      showToast('BUFFER SHIELD READY · 抵挡一次碰撞', 'shield', 2200);
    } else if (combo >= 2) {
      const bonus = overload ? '+2.4%' : '+0.1%';
      showToast(`${isKb ? 'KB' : '+1%'} PACKET ${bonus} · COMBO ×${combo}`, 'packet', 1200);
    }
  },

  onShieldAbsorb() {
    showToast('SHIELD ABSORBED · 继续狂奔！', 'shield', 1700);
  },

  onBreakthrough() {
    document.title = '100%+ OVERLOAD · lmzz.top';
    showToast('100% BREAKTHROUGH · OVERLOAD MODE!', 'breakthrough', 2900);
  },

  onGameOver({ finalProgress, overload, obstaclesCleared, hitKind }) {
    controlsHint.classList.remove('is-visible');
    const finalRounded = Math.round(finalProgress * 10) / 10;
    const isNewRecord = finalRounded > bestProgress;
    if (isNewRecord) {
      bestProgress = finalRounded;
      saveBestProgress(bestProgress);
    }

    gameoverCode.textContent = overload ? 'ERR_OVERLOAD_ABORTED' : 'ERR_ABORTED';
    gameoverMilestone.hidden = !overload;
    gameoverTitle.textContent = `ERR_ABORTED · 卡死在 ${formatPct(finalRounded)}`;
    gameoverSubtitle.textContent =
      OBSTACLE_EXPLANATIONS[hitKind] || '在突破前撞上了服务器错误块。';

    statFinal.textContent = formatPct(finalRounded);
    statBest.textContent = formatPct(bestProgress);
    statNewRecord.hidden = !isNewRecord;
    statCleared.textContent = String(obstaclesCleared);

    gameOverLockUntil = performance.now() + 450;

    // Slight pause so the player enjoys the voxel shatter burst before the modal opens
    window.setTimeout(() => {
      if (game.state === 'gameover' && !gameoverDialog.open) {
        gameoverDialog.showModal();
        btnRetry.focus();
      }
    }, 340);
  }
});

// =========================================================
// Phase 0: Authentic 0% → 99% Stuck Loading Disguise
// =========================================================

function clearDisguiseTimers() {
  cancelAnimationFrame(disguiseRaf);
  window.clearTimeout(hintTimeout);
  window.clearInterval(jitterInterval);
}

function startDisguiseSequence() {
  clearDisguiseTimers();
  disguiseStage = 'filling';
  disguiseClicks = 0;

  document.title = 'Loading lmzz.top...';
  disguiseLayer.classList.remove('is-dismissed', 'is-cracking');
  loadingTrack.classList.remove('is-nudged', 'crack-stage-1', 'crack-stage-2', 'rattle-1', 'rattle-2', 'is-jittering');
  loadingTrack.style.transform = '';
  loadingReadout.classList.remove('is-cracking');
  loadingPrefix.textContent = 'Loading...';
  loadingPct.textContent = '0%';
  loadingFill.style.width = '0%';
  stuckHint.textContent = '卡住了？多点几下试试';
  stuckHint.classList.remove('is-visible');
  stuckHint.setAttribute('aria-hidden', 'true');

  const duration = 1600;
  const startTime = performance.now();

  function tickFill(now) {
    if (disguiseStage !== 'filling') return;
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / duration);
    // Authentic loading curve: quick start, decelerates right into 99%
    const eased = 1 - Math.pow(1 - t, 2.7);
    const pct = Math.min(99, Math.floor(eased * 99));

    loadingFill.style.width = `${pct}%`;
    loadingPct.textContent = `${pct}%`;

    if (t < 1) {
      disguiseRaf = requestAnimationFrame(tickFill);
    } else {
      enterStalledAt99();
    }
  }

  disguiseRaf = requestAnimationFrame(tickFill);
}

function enterStalledAt99() {
  disguiseStage = 'stalled';
  loadingFill.style.width = '99%';
  loadingPct.textContent = '99%';

  // Occasional impatient micro-jitter while stalled at 99%
  jitterInterval = window.setInterval(() => {
    if (disguiseStage !== 'stalled' || disguiseClicks > 0) return;
    loadingTrack.classList.remove('is-jittering');
    void loadingTrack.offsetWidth;
    loadingTrack.classList.add('is-jittering');
  }, 2400);

  // Faint hint fades in only after lingering ~4.5s stuck at 99%
  hintTimeout = window.setTimeout(() => {
    if (disguiseStage === 'stalled' && disguiseClicks === 0) {
      stuckHint.classList.add('is-visible');
      stuckHint.setAttribute('aria-hidden', 'false');
    }
  }, 4500);
}

const DISGUISE_STEPS = [
  { pct: '99.1%', width: '99.1%', tilt: '', crack: 0, rattle: 1, hint: null },
  { pct: '99.2%', width: '99.2%', tilt: 'rotate(-0.35deg)', crack: 0, rattle: 1, hint: null },
  { pct: '99.4%', width: '99.4%', tilt: 'rotate(0.55deg)', crack: 1, rattle: 1, hint: '咦？好像松动了一点……' },
  { pct: '99.6%', width: '99.6%', tilt: 'rotate(-0.9deg) translateY(1px)', crack: 1, rattle: 1, hint: '别停，再多点几下！' },
  { pct: '99.8%', width: '99.8%', tilt: 'rotate(1.3deg) translateY(2px)', crack: 2, rattle: 2, hint: '进度条快撑不住了……' },
  { pct: '99.9%', width: '99.9%', tilt: 'rotate(-1.8deg) translateY(3px)', crack: 2, rattle: 2, hint: '只差最后一下！砸断它！' }
];

function handleDisguiseNudge() {
  if (disguiseStage === 'broken') return;
  audio.unlock();

  // If user clicks impatiently during the initial 0→99% fill, fast-forward to stalled 99% first
  if (disguiseStage === 'filling') {
    cancelAnimationFrame(disguiseRaf);
    enterStalledAt99();
    return;
  }

  disguiseClicks += 1;

  if (disguiseClicks <= DISGUISE_STEPS.length) {
    const step = DISGUISE_STEPS[disguiseClicks - 1];
    loadingTrack.classList.add('is-nudged');
    loadingTrack.classList.remove('rattle-1', 'rattle-2', 'is-jittering');
    void loadingTrack.offsetWidth;
    loadingTrack.classList.add(step.rattle === 2 ? 'rattle-2' : 'rattle-1');
    loadingTrack.style.transform = step.tilt;

    if (step.crack >= 1) {
      loadingTrack.classList.add('crack-stage-1');
      loadingReadout.classList.add('is-cracking');
    }
    if (step.crack >= 2) {
      disguiseLayer.classList.add('is-cracking');
      loadingTrack.classList.add('crack-stage-2');
    }

    loadingPct.textContent = step.pct;
    loadingFill.style.width = step.width;

    if (step.hint) {
      stuckHint.textContent = step.hint;
      stuckHint.classList.add('is-visible');
      stuckHint.setAttribute('aria-hidden', 'false');
    }

    audio.playRattle(step.rattle);
    game.emitDisguiseSparks(step.rattle);
    return;
  }

  // Click 7 — SNAP! Dimensional Awakening into 3D!
  disguiseStage = 'broken';
  clearDisguiseTimers();
  loadingTrack.style.transform = '';
  loadingPrefix.textContent = 'SNAP!';
  loadingPct.textContent = '99.9% →';
  loadingFill.style.width = '100%';

  audio.playSnap();
  disguiseLayer.classList.add('is-dismissed');
  game.startFromDisguise();
}

// =========================================================
// Event Listeners (Mouse, Touch Swipe, Keyboard, Buttons)
// =========================================================

disguiseLayer.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  handleDisguiseNudge();
});

loadingTrackWrap.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    e.stopPropagation();
    handleDisguiseNudge();
  }
});

// Touch & Mouse on 3D Canvas (instant jump on pointerdown, swipe-down for fast-drop slam)
let activePointerId = null;
let pointerStartY = 0;
let pointerStartTime = 0;
let pointerSwipedDown = false;

canvas.addEventListener('pointerdown', (e) => {
  if (game.state === 'disguise') {
    handleDisguiseNudge();
    return;
  }
  if (game.state !== 'running' && game.state !== 'transition') return;

  e.preventDefault();
  audio.unlock();
  activePointerId = e.pointerId;
  pointerStartY = e.clientY;
  pointerStartTime = performance.now();
  pointerSwipedDown = false;

  game.triggerJump();
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePointerId || pointerSwipedDown) return;
  if (game.state !== 'running') return;

  const dy = e.clientY - pointerStartY;
  const elapsed = performance.now() - pointerStartTime;
  if (dy > 38 && elapsed < 260) {
    pointerSwipedDown = true;
    game.triggerSlam();
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId === activePointerId) activePointerId = null;
});
canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerId === activePointerId) activePointerId = null;
});

// Global Keyboard Controls
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  const key = e.key;
  const code = e.code;

  if (key === 'm' || key === 'M') {
    audio.toggleMute();
    updateMuteUi();
    return;
  }

  if (game.state === 'disguise') {
    if (code === 'Space' || key === 'Enter') {
      e.preventDefault();
      handleDisguiseNudge();
    }
    return;
  }

  if (key === 'r' || key === 'R') {
    e.preventDefault();
    audio.unlock();
    if (gameoverDialog.open) gameoverDialog.close();
    game.restartRun();
    return;
  }

  if (key === 'p' || key === 'P' || key === 'Escape') {
    if (game.state === 'running' || game.state === 'paused') {
      e.preventDefault();
      game.togglePause();
    }
    return;
  }

  if (game.state === 'gameover') {
    if ((code === 'Space' || key === 'Enter') && performance.now() > gameOverLockUntil) {
      e.preventDefault();
      audio.unlock();
      if (gameoverDialog.open) gameoverDialog.close();
      game.restartRun();
    }
    return;
  }

  if (game.state === 'running' || game.state === 'transition') {
    if (code === 'Space' || key === 'ArrowUp' || key === 'w' || key === 'W') {
      e.preventDefault();
      audio.unlock();
      game.triggerJump();
    } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
      e.preventDefault();
      audio.unlock();
      game.triggerSlam();
    }
  }
});

// HUD & Overlay Buttons
btnMute.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.toggleMute();
  updateMuteUi();
});

btnPause.addEventListener('click', (e) => {
  e.stopPropagation();
  game.togglePause();
});

btnRestart.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  game.restartRun();
});

btnResume.addEventListener('click', () => {
  game.togglePause();
});

btnPauseRestart.addEventListener('click', () => {
  audio.unlock();
  game.restartRun();
});

btnPauseDisguise.addEventListener('click', () => {
  game.returnToDisguise();
  startDisguiseSequence();
});

// Native <dialog> Game Over Modal Handlers
gameoverDialog.addEventListener('cancel', (e) => {
  // Keep user from stranding themselves on an empty canvas via Esc
  e.preventDefault();
});

btnRetry.addEventListener('click', () => {
  audio.unlock();
  if (gameoverDialog.open) gameoverDialog.close();
  game.restartRun();
});

btnBackDisguise.addEventListener('click', () => {
  if (gameoverDialog.open) gameoverDialog.close();
  game.returnToDisguise();
  startDisguiseSequence();
});

// Resize & Reduced Motion Reactivity
window.addEventListener('resize', () => game.resize());

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
if (reducedMotionQuery.addEventListener) {
  reducedMotionQuery.addEventListener('change', (e) => {
    game.setReducedMotion(e.matches);
  });
}

// Auto-pause if browser tab loses visibility during an active run
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'running') {
    game.togglePause();
  }
});

// Boot!
updateMuteUi();
startDisguiseSequence();
