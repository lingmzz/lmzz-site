import '../../../src/shared/base.css';
import './styles.css';
import { store, createHubNotifier, createLazyLoader } from '../../../src/shared/core.js';
import { AudioEngine } from './audio.js';

const BEST_KEY = 'lmzz_loading99_best_pct';
const $ = (id) => document.getElementById(id);
const fmtPct = (v) => `${v.toFixed(1)}%`;
const notifyHub = createHubNotifier('loading99');
const loadGameModule = createLazyLoader(() => import('./game.js'));

const OBSTACLE_MSG = {
  '404': '撞上了 404 NOT FOUND 错误块。单段跳即可轻松越过。',
  '502': '撞上了 502 BAD GATEWAY 高塔。用二段翻滚跳越过它！',
  timeout: '撞上了悬空的 TIMEOUT 横条。贴地奔跑可直接从下方穿过！',
  cors: '被旋转的 CORS 跨域方块拦截。找准时机跳跃避开。'
};

const DISGUISE_STEPS = [
  { pct: '99.1%', w: '99.1%', tilt: '', crack: 0, rattle: 1, hint: null },
  { pct: '99.2%', w: '99.2%', tilt: 'rotate(-0.35deg)', crack: 0, rattle: 1, hint: null },
  { pct: '99.4%', w: '99.4%', tilt: 'rotate(0.55deg)', crack: 1, rattle: 1, hint: '咦？好像松动了一点……' },
  { pct: '99.6%', w: '99.6%', tilt: 'rotate(-0.9deg) translateY(1px)', crack: 1, rattle: 1, hint: '别停，再多点几下！' },
  { pct: '99.8%', w: '99.8%', tilt: 'rotate(1.3deg) translateY(2px)', crack: 2, rattle: 2, hint: '进度条快撑不住了……' },
  { pct: '99.9%', w: '99.9%', tilt: 'rotate(-1.8deg) translateY(3px)', crack: 2, rattle: 2, hint: '只差最后一下！砸断它！' }
];

const canvas = $('game-canvas');
const disguiseLayer = $('disguise-layer'), loadingTrack = $('loading-track');
const loadingFill = $('loading-fill'), loadingReadout = $('loading-readout');
const loadingPrefix = $('loading-prefix'), loadingPct = $('loading-pct'), stuckHint = $('stuck-hint');
const hud = $('hud'), hudPct = $('hud-pct'), hudBadge = $('hud-badge'), hudBest = $('hud-best');
const hudSpeed = $('hud-speed'), hudShield = $('hud-shield');
const miniLeft = $('mini-left-label'), miniRight = $('mini-right-label'), miniFill = $('mini-progress-fill');
const btnMute = $('btn-mute'), btnMuteLabel = $('btn-mute-label'), btnPauseLabel = $('btn-pause-label');
const toastBanner = $('toast-banner'), controlsHint = $('controls-hint');
const pauseOverlay = $('pause-overlay'), pauseSub = $('pause-sub');
const gameoverDialog = $('gameover-dialog'), btnRetry = $('btn-retry');

const audio = new AudioEngine();
let game = null, pendingAwaken = false;
let bestProgress = Math.max(99.0, store.getNum(BEST_KEY, 99.0));
let toastTimer = 0, gameOverLockUntil = 0;
let disguiseStage = 'filling', disguiseClicks = 0, disguiseRaf = 0, hintTimeout = 0, jitterInterval = 0;

function updateMuteUi() {
  const m = audio.isMuted();
  btnMute.setAttribute('aria-pressed', m ? 'true' : 'false');
  btnMuteLabel.textContent = m ? 'MUTED' : 'SFX';
}

function showToast(msg, tone = '', ms = 2000) {
  clearTimeout(toastTimer);
  toastBanner.textContent = msg;
  toastBanner.className = `toast-banner is-visible${tone ? ` tone-${tone}` : ''}`;
  toastTimer = setTimeout(() => toastBanner.classList.remove('is-visible'), ms);
}

function updateHud(s) {
  hudPct.textContent = fmtPct(s.progress);
  hudPct.classList.toggle('is-overload', s.overload);
  hudBadge.textContent = s.overload ? 'OVERLOAD' : 'STUCK 99%';
  hudBadge.classList.toggle('is-overload', s.overload);
  hudBest.textContent = `BEST ${fmtPct(Math.max(bestProgress, s.progress))}`;
  hudSpeed.textContent = `${s.speedMultiplier.toFixed(1)}×`;
  hudShield.hidden = !s.hasShield;

  const bucket = s.overload ? Math.floor(s.progress / 50) * 50 : 99;
  const ratio = s.overload ? (s.progress - bucket) / 50 : Math.max(0, Math.min(1, s.progress - 99.0));
  miniLeft.textContent = `${bucket}%`;
  miniRight.textContent = `${s.overload ? bucket + 50 : 100}%`;
  miniFill.style.width = `${(ratio * 100).toFixed(1)}%`;
  miniFill.classList.toggle('is-overload', s.overload);
}

const gameCallbacks = {
  onStateChange(st, snap) {
    if (st === 'disguise') {
      hud.classList.remove('is-visible');
      hud.setAttribute('aria-hidden', 'true');
      controlsHint.classList.remove('is-visible');
      pauseOverlay.hidden = true;
      if (gameoverDialog.open) gameoverDialog.close();
      document.title = 'Loading lmzz.top...';
    } else if (st === 'transition' || st === 'running') {
      hud.classList.add('is-visible');
      hud.setAttribute('aria-hidden', 'false');
      pauseOverlay.hidden = true;
      btnPauseLabel.textContent = 'PAUSE';
      if (gameoverDialog.open) gameoverDialog.close();
      if (game && !game.hasJumpedOnce) controlsHint.classList.add('is-visible');
      document.title = game?.overload ? '100%+ OVERLOAD · lmzz.top' : '99% · lmzz.top';
    } else if (st === 'paused') {
      pauseSub.textContent = `当前进度 ${fmtPct(snap.progress)}`;
      pauseOverlay.hidden = false;
      btnPauseLabel.textContent = 'RESUME';
    }
  },
  onHudUpdate: updateHud,
  onFirstJump: () => controlsHint.classList.remove('is-visible'),
  onPacketCollect({ combo, isKb, grantedShield, overload }) {
    if (grantedShield) showToast('BUFFER SHIELD READY · 抵挡一次碰撞', 'shield', 2200);
    else if (combo >= 2) showToast(`${isKb ? 'KB' : '+1%'} PACKET ${overload ? '+2.4%' : '+0.1%'} · COMBO ×${combo}`, 'packet', 1200);
  },
  onShieldAbsorb: () => showToast('SHIELD ABSORBED · 继续狂奔！', 'shield', 1700),
  onBreakthrough() {
    document.title = '100%+ OVERLOAD · lmzz.top';
    showToast('100% BREAKTHROUGH · OVERLOAD MODE!', 'breakthrough', 2900);
    notifyHub('clear');
  },
  onGameOver({ finalProgress, overload, obstaclesCleared, hitKind }) {
    controlsHint.classList.remove('is-visible');
    const finalRounded = Math.round(finalProgress * 10) / 10;
    const isNew = finalRounded > bestProgress;
    if (isNew) {
      bestProgress = finalRounded;
      store.set(BEST_KEY, bestProgress.toFixed(1));
    }
    $('gameover-code').textContent = overload ? 'ERR_OVERLOAD_ABORTED' : 'ERR_ABORTED';
    $('gameover-milestone').hidden = !overload;
    $('gameover-title').textContent = `ERR_ABORTED · 卡死在 ${fmtPct(finalRounded)}`;
    $('gameover-subtitle').textContent = OBSTACLE_MSG[hitKind] || '在突破前撞上了服务器错误块。';
    $('stat-final').textContent = fmtPct(finalRounded);
    $('stat-best').textContent = fmtPct(bestProgress);
    $('stat-new-record').hidden = !isNew;
    $('stat-cleared').textContent = String(obstaclesCleared);
    gameOverLockUntil = performance.now() + 450;

    setTimeout(() => {
      if (game?.state === 'gameover' && !gameoverDialog.open) {
        gameoverDialog.showModal();
        btnRetry.focus();
      }
    }, 340);
  }
};

// ==================== Phase 0: Zero-WebGL 0% → 99% Disguise ====================

function clearDisguiseTimers() {
  cancelAnimationFrame(disguiseRaf);
  clearTimeout(hintTimeout);
  clearInterval(jitterInterval);
}

function emitDomSparks(stage) {
  const count = stage === 1 ? 8 : stage === 2 ? 14 : 20;
  const colors = stage === 3 ? ['#2563eb', '#111111', '#d97706'] : ['#111111', '#2563eb'];
  const spread = stage === 3 ? 110 : stage === 2 ? 72 : 48;
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    const sz = 3 + Math.random() * (stage === 3 ? 5 : 3.5);
    const angle = (-Math.PI * 0.85) + Math.random() * Math.PI * 1.45;
    const dist = spread * (0.4 + Math.random() * 0.85);
    el.className = 'dom-spark';
    el.style.cssText = `width:${sz}px;height:${sz}px;background:${colors[i % colors.length]};--tx:${(Math.cos(angle) * dist).toFixed(1)}px;--ty:${(Math.sin(angle) * dist).toFixed(1)}px;--rot:${((Math.random() - 0.5) * 320).toFixed(0)}deg;--dur:${(360 + Math.random() * 240).toFixed(0)}ms`;
    loadingTrack.appendChild(el);
    setTimeout(() => el.remove(), 650);
  }
}

function enterStalledAt99() {
  disguiseStage = 'stalled';
  loadingFill.style.width = '99%';
  loadingPct.textContent = '99%';
  jitterInterval = setInterval(() => {
    if (document.hidden || disguiseStage !== 'stalled' || disguiseClicks > 0) return;
    loadingTrack.classList.remove('is-jittering');
    void loadingTrack.offsetWidth;
    loadingTrack.classList.add('is-jittering');
  }, 2400);
  hintTimeout = setTimeout(() => {
    if (disguiseStage === 'stalled' && disguiseClicks === 0) {
      stuckHint.classList.add('is-visible');
      stuckHint.setAttribute('aria-hidden', 'false');
    }
  }, 4500);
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

  const start = performance.now();
  const tick = (now) => {
    if (disguiseStage !== 'filling') return;
    const t = Math.min(1, (now - start) / 1600);
    const pct = Math.min(99, Math.floor((1 - Math.pow(1 - t, 2.7)) * 99));
    loadingFill.style.width = `${pct}%`;
    loadingPct.textContent = `${pct}%`;
    if (t < 1) disguiseRaf = requestAnimationFrame(tick);
    else enterStalledAt99();
  };
  disguiseRaf = requestAnimationFrame(tick);
}

async function handleDisguiseNudge() {
  if (disguiseStage === 'broken' || pendingAwaken) return;
  audio.unlock();
  if (disguiseStage === 'filling') {
    cancelAnimationFrame(disguiseRaf);
    enterStalledAt99();
    return;
  }

  disguiseClicks += 1;
  // Silently preload Three.js & 3D runner on Click 1 (zero upfront bundle!)
  if (disguiseClicks === 1) loadGameModule().catch(() => {});

  if (disguiseClicks <= DISGUISE_STEPS.length) {
    const step = DISGUISE_STEPS[disguiseClicks - 1];
    loadingTrack.classList.add('is-nudged');
    loadingTrack.classList.remove('rattle-1', 'rattle-2', 'is-jittering');
    void loadingTrack.offsetWidth;
    loadingTrack.classList.add(step.rattle === 2 ? 'rattle-2' : 'rattle-1');
    loadingTrack.style.transform = step.tilt;
    if (step.crack >= 1) { loadingTrack.classList.add('crack-stage-1'); loadingReadout.classList.add('is-cracking'); }
    if (step.crack >= 2) { disguiseLayer.classList.add('is-cracking'); loadingTrack.classList.add('crack-stage-2'); }
    loadingPct.textContent = step.pct;
    loadingFill.style.width = step.w;
    if (step.hint) {
      stuckHint.textContent = step.hint;
      stuckHint.classList.add('is-visible');
      stuckHint.setAttribute('aria-hidden', 'false');
    }
    audio.playRattle(step.rattle);
    emitDomSparks(step.rattle);
    return;
  }

  // Click 7 — SNAP! Dimensional Awakening into 3D (guarded by pendingAwaken lock)
  pendingAwaken = true;
  disguiseStage = 'broken';
  clearDisguiseTimers();
  loadingTrack.style.transform = '';
  loadingPrefix.textContent = 'SNAP!';
  loadingPct.textContent = '99.9% →';
  loadingFill.style.width = '100%';
  audio.playSnap();
  emitDomSparks(3);

  try {
    const { RunnerGame } = await loadGameModule();
    if (!game) game = new RunnerGame(canvas, audio, gameCallbacks);
    disguiseLayer.classList.add('is-dismissed');
    game.startFromDisguise();
    notifyHub('discover');
  } catch {
    disguiseStage = 'stalled';
    disguiseClicks = DISGUISE_STEPS.length;
    loadingPrefix.textContent = 'Loading...';
    stuckHint.textContent = '网络波动，再点一次试试！';
    stuckHint.classList.add('is-visible');
  } finally {
    pendingAwaken = false;
  }
}

// ==================== Controls & Event Listeners ====================

disguiseLayer.addEventListener('pointerdown', (e) => { e.preventDefault(); handleDisguiseNudge(); });
$('loading-track-wrap').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); handleDisguiseNudge(); }
});

let ptrId = null, ptrY = 0, ptrT = 0, swiped = false;
canvas.addEventListener('pointerdown', (e) => {
  if (!game || game.state === 'disguise') { handleDisguiseNudge(); return; }
  if (game.state !== 'running' && game.state !== 'transition') return;
  e.preventDefault();
  audio.unlock();
  ptrId = e.pointerId; ptrY = e.clientY; ptrT = performance.now(); swiped = false;
  game.triggerJump();
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== ptrId || swiped || game?.state !== 'running') return;
  if (e.clientY - ptrY > 38 && performance.now() - ptrT < 260) { swiped = true; game.triggerSlam(); }
});
const endPtr = (e) => { if (e.pointerId === ptrId) ptrId = null; };
canvas.addEventListener('pointerup', endPtr);
canvas.addEventListener('pointercancel', endPtr);

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key, c = e.code;
  if (k === 'm' || k === 'M') { audio.toggleMute(); updateMuteUi(); return; }
  if (!game || game.state === 'disguise') {
    if (c === 'Space' || k === 'Enter') { e.preventDefault(); handleDisguiseNudge(); }
    return;
  }
  if (k === 'r' || k === 'R') { e.preventDefault(); audio.unlock(); if (gameoverDialog.open) gameoverDialog.close(); game.restartRun(); return; }
  if (k === 'p' || k === 'P' || k === 'Escape') {
    if (game.state === 'running' || game.state === 'paused' || game.state === 'transition') { e.preventDefault(); game.togglePause(); }
    return;
  }
  if (game.state === 'gameover') {
    if ((c === 'Space' || k === 'Enter') && performance.now() > gameOverLockUntil) {
      e.preventDefault(); audio.unlock(); if (gameoverDialog.open) gameoverDialog.close(); game.restartRun();
    }
    return;
  }
  if (game.state === 'running' || game.state === 'transition') {
    if (c === 'Space' || k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); audio.unlock(); game.triggerJump(); }
    else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); audio.unlock(); game.triggerSlam(); }
  }
});

btnMute.addEventListener('click', (e) => { e.stopPropagation(); audio.toggleMute(); updateMuteUi(); });
$('btn-pause').addEventListener('click', (e) => { e.stopPropagation(); game?.togglePause(); });
$('btn-restart').addEventListener('click', (e) => { e.stopPropagation(); audio.unlock(); game?.restartRun(); });
$('btn-resume').addEventListener('click', () => game?.togglePause());
$('btn-pause-restart').addEventListener('click', () => { audio.unlock(); game?.restartRun(); });
$('btn-pause-disguise').addEventListener('click', () => { game?.returnToDisguise(); startDisguiseSequence(); });
gameoverDialog.addEventListener('cancel', (e) => e.preventDefault());
btnRetry.addEventListener('click', () => { audio.unlock(); if (gameoverDialog.open) gameoverDialog.close(); game?.restartRun(); });
$('btn-back-disguise').addEventListener('click', () => { if (gameoverDialog.open) gameoverDialog.close(); game?.returnToDisguise(); startDisguiseSequence(); });
window.addEventListener('resize', () => game?.resize());

updateMuteUi();
startDisguiseSequence();
