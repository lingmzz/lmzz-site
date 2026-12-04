import '../../../src/shared/base.css';
import './style.css';
import { store, createHubNotifier, createLazyLoader, createLoop } from '../../../src/shared/core.js';
import { SoundEngine } from './audio.js';

const BEST_SCORE_KEY = 'lmzz_pinball_best_v1';
const TOTAL_BALLS = 3;
const CLEAR_SCORE_THRESHOLD = 3000;

const DISGUISE_STEPS = [
  { msg: '找不到任何结果。', tone: '', tilt: '-0.4deg', chars: 0 },
  { msg: '真的什么都搜不到。', tone: '', tilt: '-1.4deg', chars: 0 },
  { msg: '别再搜了，这里什么也没有。', tone: 'warn', tilt: '2.2deg', chars: 2 },
  { msg: '搜索框底部好像裂开了…', tone: 'warn', tilt: '-3.5deg', chars: 5 },
  { msg: '字符正在往下掉…', tone: 'critical', tilt: '4.8deg', chars: 9 },
  { msg: '200 OK · 弹珠台已展开', tone: 'warn', tilt: '0deg', chars: 12 }
];

const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas'), disguisePage = $('disguise-page'), searchShell = $('search-shell');
const searchForm = $('search-form'), searchInput = $('search-input'), searchStatus = $('search-status');
const fallingCharsEl = $('falling-chars'), idleHint = $('idle-hint');
const hud = $('hud'), hudScore = $('hud-score'), hudBest = $('hud-best'), hudBalls = $('hud-balls');
const hudMultiball = $('hud-multiball'), btnMute = $('btn-mute'), btnRestart = $('btn-restart');
const eventBanner = $('event-banner'), eventBannerTitle = $('event-banner-title'), eventBannerSub = $('event-banner-sub');
const launchHint = $('launch-hint'), controlsHint = $('controls-hint');
const resultDialog = $('result-dialog'), resultNote = $('result-note'), btnPlayAgain = $('btn-play-again');
const statScore = $('stat-score'), statBest = $('stat-best'), statMultiballs = $('stat-multiballs');
const targetPills = Array.from(document.querySelectorAll('.target-pill'));

const ballDots = Array.from({ length: TOTAL_BALLS }, () => {
  const dot = document.createElement('span');
  dot.className = 'ball-dot';
  hudBalls.appendChild(dot);
  return dot;
});

const audio = new SoundEngine();
btnMute.classList.toggle('muted', audio.isMuted());

const notifyHub = createHubNotifier('pinball');
const loadEngines = createLazyLoader(() => Promise.all([import('./scene.js'), import('./physics.js')]));

let scene = null, physics = null, targetsSpec = [], awakening = false, awakenTimer = 0, contextLost = false;

const state = {
  phase: 'disguise', disguiseClicks: 0, score: 0,
  bestScore: Math.floor(store.getNum(BEST_SCORE_KEY, 0)),
  ballsRemaining: TOTAL_BALLS, multiballsTriggered: 0,
  bumperCombo: 0, comboTimer: 0, flipperUseCount: 0, bannerTimer: 0
};

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA', 'KeyZ']);
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD', 'Slash']);
const activeKeys = new Set();
const activePointers = new Map();
const activePointerSides = new Set();

function syncFlippers() {
  if (!physics) return;
  const hasAny = (set) => [...set].some((k) => activeKeys.has(k));
  physics.setFlipperInput('left', hasAny(LEFT_KEYS) || activePointerSides.has('left'));
  physics.setFlipperInput('right', hasAny(RIGHT_KEYS) || activePointerSides.has('right'));
}

function recomputePointerSides() {
  activePointerSides.clear();
  for (const side of activePointers.values()) activePointerSides.add(side);
  syncFlippers();
}

function clearInputs() {
  activeKeys.clear();
  activePointers.clear();
  recomputePointerSides();
}

function addScore(points) {
  state.score += points;
  if (state.score > state.bestScore) {
    state.bestScore = state.score;
    store.set(BEST_SCORE_KEY, Math.floor(state.bestScore));
  }
  if (state.score >= CLEAR_SCORE_THRESHOLD) notifyHub('clear');
  updateHud();
}

function showBanner(title, sub = '', emerald = false, duration = 2.0) {
  eventBannerTitle.textContent = title;
  eventBannerSub.textContent = sub;
  eventBanner.classList.toggle('emerald', emerald);
  eventBanner.hidden = false;
  state.bannerTimer = duration;
}

function updateHud() {
  hudScore.textContent = String(state.score).padStart(6, '0');
  hudBest.textContent = String(state.bestScore).padStart(6, '0');
  ballDots.forEach((dot, i) => dot.classList.toggle('spent', i >= state.ballsRemaining));
  targetPills.forEach((pill, i) => pill.classList.toggle('lit', Boolean(physics?.targetsLit[i])));

  const activeBalls = physics ? physics.balls.length : 0;
  hudMultiball.hidden = activeBalls <= 1;
  if (activeBalls > 1) hudMultiball.textContent = `MULTIBALL ×${activeBalls}`;
  launchHint.hidden = !(state.phase === 'playing' && physics?.hasBallWaitingInChute());
}

const toggleMute = () => btnMute.classList.toggle('muted', audio.toggleMute());

function createPhysicsEngine(PinballPhysics) {
  return new PinballPhysics({
    onFlipperToggle(_side, pressed) {
      if (state.phase !== 'playing') return;
      audio.playFlipper(pressed);
      if (pressed && ++state.flipperUseCount >= 4) controlsHint.classList.add('faded');
    },
    onFlipperHit(_side, x, z) { scene?.emitSparks(x, z, '#111111', 6); },
    onWallHit(speed, x, z) { audio.playWall(speed); if (speed > 8) scene?.emitSparks(x, z, '#595959', 4); },
    onBumperHit(index, bumper, x, z) {
      state.bumperCombo = Math.min(state.bumperCombo + 1, 8);
      state.comboTimer = 2.4;
      addScore(bumper.points + (state.bumperCombo > 2 ? 50 : 0));
      audio.playBumper(index, state.bumperCombo);
      scene?.emitShockwave(bumper.x, bumper.z, bumper.color, 1.05, 3.25);
      scene?.emitSparks(x, z, bumper.color, 14);
      scene?.triggerShake(0.09);
    },
    onSlingshotHit(_index, sling, x, z) {
      addScore(sling.points);
      audio.playSlingshot();
      scene?.emitSparks(x, z, sling.color, 10);
      scene?.emitShockwave(x, z, sling.color, 0.45, 1.8);
      scene?.triggerShake(0.06);
    },
    onTargetHit(index, target, newlyLit, allLit, x, z) {
      scene?.triggerTargetHitAnim(index);
      addScore(newlyLit ? target.points : 100);
      audio.playTarget(index);
      scene?.emitSparks(x, z, '#059669', 14);
      scene?.emitShockwave(target.x, target.z, '#059669', 0.65, 2.5);
      if (allLit && newlyLit) {
        state.multiballsTriggered++;
        addScore(1000);
        audio.playMultiball();
        physics.spawnMultiballExtras(2);
        scene?.triggerShake(0.18);
        targetsSpec.forEach((t) => scene?.emitShockwave(t.x, t.z, '#059669', 0.7, 3.4));
        showBanner('200 OK · MULTIBALL!', '+1000 JACKPOT · L M Z Z COMPLETE', true, 2.8);
        notifyHub('clear');
      }
      updateHud();
    },
    onTargetsReset: updateHud,
    onBallDrained(_id, remainingActive) {
      if (state.phase !== 'playing') return;
      audio.playDrain();
      if (remainingActive > 0) { updateHud(); return; }
      state.ballsRemaining = Math.max(0, state.ballsRemaining - 1);
      state.bumperCombo = 0;
      if (state.ballsRemaining > 0) {
        physics.spawnBallInChute();
        showBanner(`BALL ${TOTAL_BALLS - state.ballsRemaining + 1} / ${TOTAL_BALLS}`, '准备发射下一颗弹珠', false, 1.4);
        updateHud();
      } else triggerGameOver();
    }
  });
}

// Zero rAF during disguise; halts cleanly when hidden & resumes when visible
const loop = createLoop(
  (dt) => {
    if (state.comboTimer > 0 && (state.comboTimer -= dt) <= 0) state.bumperCombo = 0;
    if (state.bannerTimer > 0 && (state.bannerTimer -= dt) <= 0) eventBanner.hidden = true;
    if (physics && (state.phase === 'playing' || state.phase === 'awakening')) physics.step(dt);
    if (scene && physics && state.phase !== 'disguise') scene.syncAndRender(physics, dt);
  },
  {
    onHidden: clearInputs,
    onVisible() { if (state.phase !== 'disguise' && !contextLost && scene && physics) loop.start(); }
  }
);

const idleHintTimer = window.setTimeout(() => {
  if (state.phase === 'disguise' && state.disguiseClicks === 0) idleHint.classList.add('visible');
}, 2600);

function spawnFallingCharacters(count) {
  const rect = searchShell.getBoundingClientRect();
  const pool = (searchInput.value || '').trim() + 'lmzz.top404502200找不到结果？';
  for (let i = 0; i < count; i++) {
    const span = document.createElement('span');
    span.className = 'falling-char';
    span.textContent = pool[Math.floor(Math.random() * pool.length)];
    span.style.left = `${rect.left + rect.width * (0.18 + Math.random() * 0.64)}px`;
    span.style.top = `${rect.bottom - 8 + Math.random() * 10}px`;
    span.style.setProperty('--dx', `${((Math.random() - 0.5) * 140).toFixed(0)}px`);
    span.style.setProperty('--dy', `${(180 + Math.random() * 240).toFixed(0)}px`);
    span.style.setProperty('--rot', `${((Math.random() - 0.5) * 320).toFixed(0)}deg`);
    span.style.animationDelay = `${(i * 0.045).toFixed(3)}s`;
    fallingCharsEl.appendChild(span);
    window.setTimeout(() => span.remove(), 1400);
  }
}

function advanceDisguise() {
  if (state.phase !== 'disguise' || awakening) return;
  window.clearTimeout(idleHintTimer);
  idleHint.classList.remove('visible');

  state.disguiseClicks = Math.min(6, state.disguiseClicks + 1);
  if (state.disguiseClicks === 1) loadEngines().catch(() => {});

  const cfg = DISGUISE_STEPS[state.disguiseClicks - 1];
  searchStatus.textContent = cfg.msg;
  searchStatus.className = 'search-status' + (cfg.tone ? ` ${cfg.tone}` : '');

  searchShell.classList.remove('stage-1', 'stage-2', 'stage-3', 'stage-4', 'stage-5', 'stage-6', 'shake');
  searchShell.style.setProperty('--tilt', cfg.tilt);
  void searchShell.offsetWidth;
  searchShell.classList.add(`stage-${state.disguiseClicks}`, 'shake');

  if (cfg.chars > 0) spawnFallingCharacters(cfg.chars);
  if (state.disguiseClicks < 6) audio.playSearchClick(state.disguiseClicks);
  else awakenPinball();
}

async function awakenPinball() {
  if (state.phase !== 'disguise' || awakening) return;
  awakening = true;
  state.phase = 'awakening';
  searchInput.blur();
  audio.playAwaken();

  try {
    const [{ PinballScene }, { PinballPhysics, TARGETS_SPEC }] = await loadEngines();
    targetsSpec = TARGETS_SPEC;
    if (!physics) physics = createPhysicsEngine(PinballPhysics);
    if (!scene) {
      scene = new PinballScene(canvas, {
        onContextLost() { contextLost = true; loop.stop(); clearInputs(); },
        onContextRestored() { contextLost = false; if (state.phase !== 'disguise' && !document.hidden) loop.start(); }
      });
    }
  } catch {
    awakening = false;
    state.phase = 'disguise';
    state.disguiseClicks = 5;
    searchStatus.textContent = '3D 弹珠台加载失败，请重试。';
    searchStatus.className = 'search-status critical';
    return;
  }

  notifyHub('discover');
  canvas.classList.add('active');
  scene.startAwakenTransition();
  disguisePage.classList.add('splitting');
  startNewRun(true);
  loop.start();

  window.clearTimeout(awakenTimer);
  awakenTimer = window.setTimeout(() => {
    disguisePage.classList.add('hidden-layer');
    if (state.phase === 'awakening') state.phase = 'playing';
    hud.hidden = controlsHint.hidden = false;
    updateHud();
  }, 520);
}

function startNewRun(isInitial = false) {
  if (!physics) return;
  if (resultDialog.open) resultDialog.close();
  physics.reset();
  Object.assign(state, { score: 0, ballsRemaining: TOTAL_BALLS, multiballsTriggered: 0, bumperCombo: 0, comboTimer: 0, bannerTimer: 0 });
  eventBanner.hidden = true;
  physics.spawnBallInChute();
  if (!isInitial) state.phase = 'playing';
  updateHud();
}

function tryLaunchBall() {
  if (state.phase !== 'playing' || !physics?.hasBallWaitingInChute()) return false;
  if (!physics.launchChuteBall()) return false;
  audio.playLaunch();
  scene?.emitSparks(2.96, 4.95, '#111111', 8);
  updateHud();
  return true;
}

function triggerGameOver() {
  state.phase = 'gameover';
  audio.playGameOver();
  clearInputs();
  launchHint.hidden = true;
  updateHud();
  statScore.textContent = state.score.toLocaleString();
  statBest.textContent = state.bestScore.toLocaleString();
  statMultiballs.textContent = String(state.multiballsTriggered);
  resultNote.textContent =
    state.score >= CLEAR_SCORE_THRESHOLD || state.multiballsTriggered > 0
      ? '200 OK — 搜索框里的隐藏弹珠已被彻底唤醒。'
      : '搜索框已清空，所有弹珠均已落回虚空。';
  if (!resultDialog.open) resultDialog.showModal();
}

searchForm.addEventListener('submit', (e) => { e.preventDefault(); advanceDisguise(); });
disguisePage.addEventListener('click', (e) => { if (state.phase === 'disguise' && !e.target.closest('#search-btn')) advanceDisguise(); });

window.addEventListener('keydown', (e) => {
  if (state.phase === 'disguise') {
    if (e.key === 'Enter' && document.activeElement !== searchInput) { e.preventDefault(); advanceDisguise(); }
    return;
  }
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (e.code === 'KeyR' && (state.phase === 'playing' || state.phase === 'gameover')) { e.preventDefault(); startNewRun(false); return; }
  if (state.phase !== 'playing') return;
  if (e.code === 'Space' || e.code === 'ArrowDown') { e.preventDefault(); tryLaunchBall(); return; }
  if (LEFT_KEYS.has(e.code) || RIGHT_KEYS.has(e.code)) { e.preventDefault(); activeKeys.add(e.code); syncFlippers(); }
});

window.addEventListener('keyup', (e) => { if (activeKeys.delete(e.code)) syncFlippers(); });
window.addEventListener('blur', clearInputs);

canvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'playing') return;
  e.preventDefault();
  audio.unlock();
  if (physics?.hasBallWaitingInChute()) { tryLaunchBall(); return; }
  activePointers.set(e.pointerId, e.clientX < window.innerWidth * 0.5 ? 'left' : 'right');
  try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
  recomputePointerSides();
});

const releasePointer = (e) => { if (activePointers.delete(e.pointerId)) recomputePointerSides(); };
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);
canvas.addEventListener('lostpointercapture', releasePointer);

btnMute.addEventListener('click', (e) => { e.stopPropagation(); toggleMute(); });
btnRestart.addEventListener('click', (e) => { e.stopPropagation(); startNewRun(false); });
btnPlayAgain.addEventListener('click', () => startNewRun(false));
resultDialog.addEventListener('cancel', (e) => { e.preventDefault(); startNewRun(false); });
window.addEventListener('resize', () => scene?.resize(window.innerWidth, window.innerHeight));

updateHud();
