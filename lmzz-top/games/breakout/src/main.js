import '../../../src/shared/base.css';
import './style.css';
import { createHubNotifier, createLazyLoader, createLoop, store } from '../../../src/shared/core.js';
import { STAGES, renderDisguiseStage } from './stages.js';
import { SoundEngine } from './audio.js';

const BEST_SCORE_KEY = 'lmzz_breakout_best_v1';
const AWAKEN_CLICKS = 6;
const IS_COARSE = window.matchMedia('(pointer: coarse)').matches;
const SERVE_TEXT = IS_COARSE ? '轻触屏幕发球' : '点击或按空格发球';
const PAUSE_TEXT = IS_COARSE ? '已暂停 · 轻触继续' : '已暂停 · 点击或按空格继续';
const notifyHub = createHubNotifier('breakout');

const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const disguisePage = $('disguise-page');
const idleHint = $('idle-hint');
const hud = $('hud');
const hudStage = $('hud-stage');
const hudProgress = $('hud-progress');
const hudScore = $('hud-score');
const hudCombo = $('hud-combo');
const hudLives = $('hud-lives');
const btnMute = $('btn-mute');
const btnReset = $('btn-reset');
const powerupStrip = $('powerup-strip');
const serveHint = $('serve-hint');
const stageBanner = $('stage-banner');
const stageBannerCode = $('stage-banner-code');
const stageBannerNext = $('stage-banner-next');
const resultDialog = $('result-dialog');
const resultTitle = $('result-title');
const resultSubtitle = $('result-subtitle');
const stageSegmented = $('stage-segmented');
const statScore = $('stat-score');
const statBest = $('stat-best');
const statBricks = $('stat-bricks');
const statCombo = $('stat-combo');

// Populate 7-stage picker
STAGES.forEach((stage, idx) => {
  const label = document.createElement('label');
  if (idx === STAGES.length - 1 && STAGES.length % 4 === 3) label.className = 'span-2';
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'start-stage';
  input.value = String(idx);
  if (idx === 0) input.checked = true;
  const span = document.createElement('span');
  span.textContent = stage.pickerLabel || stage.id;
  label.append(input, span);
  stageSegmented.appendChild(label);
});

const sound = new SoundEngine();
let sceneManager = null, debris = null, engine = null;
let pendingAwaken = false;
let currentStageIdx = 0, currentDomLayout = null;
let appState = 'disguise'; // 'disguise' | 'playing' | 'transition' | 'ended'
let disguiseClicks = 0, disguiseDecayTimer = 0, transitionTimers = [], paused = false;

const isLoopActive = () => Boolean(engine) && (appState === 'transition' || (appState === 'playing' && !paused));

const loop = createLoop(
  (dt) => {
    if (!isLoopActive()) { loop.stop(); return; }
    const step = Math.min(0.033, dt);
    sceneManager.update(step);
    engine.update(step);
    debris.update(step, sceneManager.arena);
    sceneManager.render();
  },
  {
    onHidden: () => setPaused(true),
    onVisible: () => { if (isLoopActive()) loop.start(); }
  }
);

const syncLoop = () => (isLoopActive() ? loop.start() : loop.stop());

const loadGame = createLazyLoader(async () => {
  const [{ SceneManager }, { DebrisSystem }, { GameEngine }] = await Promise.all([
    import('./game/SceneManager.js'),
    import('./game/DebrisSystem.js'),
    import('./game/GameEngine.js')
  ]);
  sceneManager = new SceneManager(canvas, {
    onContextLost: () => loop.stop(),
    onContextRestored: () => { if (isLoopActive()) { sceneManager.render(); loop.start(); } }
  });
  debris = new DebrisSystem(sceneManager.scene);
  engine = new GameEngine(sceneManager, debris, sound, {
    onHudUpdate: ({ score, combo, lives }) => {
      hudScore.textContent = String(score).padStart(5, '0');
      hudCombo.hidden = combo < 2;
      if (combo >= 2) hudCombo.textContent = `×${combo}`;
      hudLives.innerHTML = '';
      for (let i = 0; i < 3; i++) {
        const dot = document.createElement('span');
        dot.className = `life-dot${i >= lives ? ' lost' : ''}`;
        hudLives.appendChild(dot);
      }
    },
    onPowerupUpdate: (items) => {
      powerupStrip.innerHTML = '';
      for (const item of items) {
        const span = document.createElement('span');
        span.className = `powerup-item ${item.id}`;
        span.textContent = item.text;
        powerupStrip.appendChild(span);
      }
    },
    onServeChange: (waiting) => {
      if (paused) return;
      serveHint.textContent = SERVE_TEXT;
      serveHint.hidden = !waiting;
    },
    onStageClear: handleStageClear,
    onGameOver: (stats) => openResultModal(false, stats)
  });
});

function applyMuted(muted) {
  sound.setMuted(muted);
  btnMute.classList.toggle('muted', muted);
  btnMute.setAttribute('aria-pressed', String(muted));
}

function setPaused(next) {
  if (paused === next || (next && appState !== 'playing')) return;
  paused = next;
  if (paused) {
    engine?.setKey('left', false);
    engine?.setKey('right', false);
    serveHint.textContent = PAUSE_TEXT;
    serveHint.hidden = false;
  } else {
    serveHint.textContent = SERVE_TEXT;
    serveHint.hidden = !engine?.waitingToServe;
  }
  syncLoop();
}

function clearTransitionTimers() {
  transitionTimers.forEach(clearTimeout);
  transitionTimers = [];
}

function resetDisguiseTransforms() {
  const L = currentDomLayout;
  if (!L) return;
  for (const t of L.tokens) t.el.style.transform = '';
  if (L.hrEl) { L.hrEl.style.transform = ''; L.hrEl.style.backgroundColor = ''; }
  if (L.launchDotEl) { L.launchDotEl.style.transform = ''; L.launchDotEl.style.color = ''; }
}

function enterDisguiseState(stageIdx = 0) {
  clearTransitionTimers();
  clearTimeout(disguiseDecayTimer);
  if (resultDialog.open) resultDialog.close();
  paused = false;
  appState = 'disguise';
  disguiseClicks = 0;
  currentStageIdx = stageIdx;
  const stage = STAGES[stageIdx];
  document.title = stage.title;

  if (engine) {
    engine.running = false;
    engine.clearStageEntities();
    sceneManager.snapTilt(0);
  }
  loop.stop();

  canvas.classList.remove('active');
  hud.classList.remove('visible');
  hud.hidden = serveHint.hidden = stageBanner.hidden = true;
  powerupStrip.innerHTML = '';
  disguisePage.classList.remove('hidden-layer');
  currentDomLayout = renderDisguiseStage(disguisePage, stage);
  idleHint.classList.remove('visible');
}

function handleDisguiseClick(clientX, clientY) {
  if (appState !== 'disguise') return;
  sound.unlock();
  // Silently preload Three.js on click 1 so click 6 awakens with zero delay
  loadGame().catch(() => {});

  disguiseClicks += 1;
  clearTimeout(disguiseDecayTimer);

  const L = currentDomLayout;
  if (disguiseClicks < AWAKEN_CLICKS) {
    disguiseDecayTimer = setTimeout(() => {
      if (appState === 'disguise') {
        disguiseClicks = 0;
        resetDisguiseTransforms();
      }
    }, 5500);

    // Click 1 stays completely silent & static for authentic 404 disguise
    if (disguiseClicks === 1) return;

    const inner = disguisePage.querySelector('.disguise-inner');
    if (inner) {
      inner.classList.remove('disguise-jolt-soft', 'disguise-jolt-hard');
      void inner.offsetWidth;
      inner.classList.add(disguiseClicks >= 4 ? 'disguise-jolt-hard' : 'disguise-jolt-soft');
    }

    if (disguiseClicks === 2) {
      sound.playWallHit();
      if (L?.hrEl) L.hrEl.style.transform = 'translateY(2px)';
    } else if (disguiseClicks === 3) {
      sound.playArmorHit();
      L?.tokens.forEach((t, i) => { if (i % 4 === 0) t.el.style.transform = `rotate(${i % 8 === 0 ? -3 : 3}deg) translateY(1px)`; });
      if (L?.hrEl) L.hrEl.style.transform = 'translateY(5px) rotate(-0.35deg)';
    } else if (disguiseClicks === 4) {
      sound.playArmorHit();
      L?.tokens.forEach((t, i) => { if (i % 2 === 0) t.el.style.transform = `rotate(${((i % 5) - 2) * 2.2}deg) translateY(${i % 3}px)`; });
      if (L?.hrEl) { L.hrEl.style.transform = 'translateY(9px) rotate(0.5deg)'; L.hrEl.style.backgroundColor = '#444444'; }
      if (L?.launchDotEl) L.launchDotEl.style.transform = 'translateY(-4px) scale(1.25)';
    } else {
      sound.playShieldHit();
      L?.tokens.forEach((t, i) => { t.el.style.transform = `rotate(${((i % 7) - 3) * 2.4}deg) translateY(${(i % 4) - 1}px)`; });
      if (L?.hrEl) { L.hrEl.style.transform = 'translateY(14px) rotate(-0.7deg)'; L.hrEl.style.backgroundColor = '#111111'; }
      if (L?.launchDotEl) { L.launchDotEl.style.transform = 'translateY(-7px) scale(1.5)'; L.launchDotEl.style.color = '#2563eb'; }
    }
    return;
  }

  // Click 6: snap transforms cleanly for exact 1:1 DOM -> 3D extrusion
  resetDisguiseTransforms();
  awakenCurrentStage(clientX, clientY, true);
}

function awakenCurrentStage(clientX, clientY, isFreshRun = true) {
  sound.unlock();
  if (!engine) {
    if (pendingAwaken) return;
    pendingAwaken = true;
    loadGame()
      .then(() => { if (appState === 'disguise') awakenCurrentStage(clientX, clientY, isFreshRun); })
      .catch((err) => console.error('Failed to load 3D engine', err))
      .finally(() => { pendingAwaken = false; });
    return;
  }

  clearTimeout(disguiseDecayTimer);
  idleHint.classList.remove('visible');
  if (isFreshRun) engine.resetRunStats();

  const stage = STAGES[currentStageIdx];
  document.title = `lmzz.top · ${stage.shortLabel}`;
  hudStage.textContent = stage.shortLabel;
  hudProgress.textContent = `${currentStageIdx + 1} / ${STAGES.length}`;

  sceneManager.snapTilt(0);
  const clickWorld = typeof clientX === 'number' && typeof clientY === 'number'
    ? sceneManager.screenToWorld(clientX, clientY)
    : { x: 0, y: 0 };

  engine.loadAndAwakenStage(currentDomLayout, stage, clickWorld);
  sceneManager.render();
  canvas.classList.add('active');
  disguisePage.classList.add('hidden-layer');

  hud.hidden = false;
  requestAnimationFrame(() => hud.classList.add('visible'));
  appState = 'playing';
  syncLoop();
  notifyHub('discover');
}

function handleStageClear(stats) {
  appState = 'transition';
  serveHint.hidden = true;
  powerupStrip.innerHTML = '';

  const cleared = STAGES[currentStageIdx];
  const nextIdx = currentStageIdx + 1;
  stageBannerCode.textContent = cleared.clearText;

  if (nextIdx >= STAGES.length) {
    stageBannerNext.textContent = '200 OK · 全部页面已击碎';
    stageBanner.hidden = false;
    transitionTimers.push(setTimeout(() => {
      stageBanner.hidden = true;
      openResultModal(true, stats);
    }, 1100));
    return;
  }

  const next = STAGES[nextIdx];
  stageBannerNext.textContent = `正在加载 ${next.shortLabel}...`;
  stageBanner.hidden = false;

  transitionTimers.push(setTimeout(() => {
    stageBanner.hidden = true;
    currentStageIdx = nextIdx;
    document.title = next.title;
    engine.clearStageEntities();
    sceneManager.snapTilt(0);
    canvas.classList.remove('active');
    disguisePage.classList.remove('hidden-layer');
    currentDomLayout = renderDisguiseStage(disguisePage, next);
    loop.stop();
    transitionTimers.push(setTimeout(() => {
      awakenCurrentStage(window.innerWidth / 2, window.innerHeight * 0.4, false);
    }, 680));
  }, 1150));
}

function openResultModal(isVictory, stats) {
  appState = 'ended';
  loop.stop();
  serveHint.hidden = true;
  powerupStrip.innerHTML = '';

  const best = Math.max(store.getNum(BEST_SCORE_KEY, 0), stats.score);
  store.set(BEST_SCORE_KEY, best);
  if (isVictory) notifyHub('clear');

  document.title = isVictory ? '200 OK · lmzz.top' : '410 Gone · lmzz.top';
  resultTitle.textContent = isVictory ? '200 OK' : '410 Gone';
  resultSubtitle.textContent = isVictory
    ? `全部 ${STAGES.length} 张默认页已击碎，lmzz.top 已恢复响应`
    : `止步于第 ${currentStageIdx + 1} 关 · ${STAGES[currentStageIdx].shortLabel}`;

  statScore.textContent = String(stats.score);
  statBest.textContent = String(best);
  statBricks.textContent = String(stats.bricksBroken);
  statCombo.textContent = `×${stats.maxCombo}`;

  const radio = resultDialog.querySelector(`input[name="start-stage"][value="${isVictory ? 0 : currentStageIdx}"]`);
  if (radio) radio.checked = true;
  if (!resultDialog.open) resultDialog.showModal();
}

function restartFromStage(stageIdx) {
  clearTransitionTimers();
  if (resultDialog.open) resultDialog.close();
  enterDisguiseState(stageIdx);
  requestAnimationFrame(() => awakenCurrentStage(window.innerWidth / 2, window.innerHeight * 0.42, true));
}

// Events: strictly require clicking the 404 error block itself (not empty margins)
disguisePage.addEventListener('pointerdown', (e) => {
  if (appState !== 'disguise') return;
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  if (!e.target.closest('.disguise-inner')) return;
  handleDisguiseClick(e.clientX, e.clientY);
});

window.addEventListener('pointermove', (e) => {
  if (appState === 'playing' && !paused && engine) {
    engine.setPointerWorldX(sceneManager.screenToWorld(e.clientX, e.clientY).x);
  }
});

canvas.addEventListener('pointerdown', (e) => {
  if (appState !== 'playing') return;
  sound.unlock();
  if (paused) { setPaused(false); return; }
  engine.setPointerWorldX(sceneManager.screenToWorld(e.clientX, e.clientY).x);
  if (engine.waitingToServe) engine.serveBall();
});

window.addEventListener('blur', () => setPaused(true));

window.addEventListener('keydown', (e) => {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { if (!paused) engine?.setKey('left', true); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { if (!paused) engine?.setKey('right', true); }
  else if (k === ' ' || k === 'Enter') {
    if (appState === 'playing' && paused) { e.preventDefault(); setPaused(false); }
    else if (appState === 'playing' && engine?.waitingToServe) { e.preventDefault(); engine.serveBall(); }
  } else if (k === 'Escape' || k === 'p' || k === 'P') {
    if (appState === 'playing') { e.preventDefault(); setPaused(!paused); }
  } else if (k === 'r' || k === 'R') {
    if (appState === 'playing' || appState === 'transition') restartFromStage(currentStageIdx);
  } else if (k === 'm' || k === 'M') {
    if (appState !== 'disguise') {
      sound.unlock();
      applyMuted(!sound.isMuted());
    }
  } else if (k >= '1' && k <= String(STAGES.length)) {
    const idx = parseInt(k, 10) - 1;
    if (appState === 'playing' || appState === 'transition') restartFromStage(idx);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') engine?.setKey('left', false);
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') engine?.setKey('right', false);
});

btnMute.addEventListener('click', () => { btnMute.blur(); sound.unlock(); applyMuted(!sound.isMuted()); });
btnReset.addEventListener('click', () => { btnReset.blur(); restartFromStage(0); });
$('btn-play-again').addEventListener('click', () => {
  const checked = resultDialog.querySelector('input[name="start-stage"]:checked');
  restartFromStage(checked ? parseInt(checked.value, 10) : 0);
});
$('btn-back-disguise').addEventListener('click', () => enterDisguiseState(0));
resultDialog.addEventListener('cancel', (e) => { e.preventDefault(); enterDisguiseState(0); });

window.addEventListener('resize', () => {
  if (!engine) return;
  sceneManager.resize();
  engine.handleResize();
  if (appState !== 'disguise') sceneManager.render();
});

// Boot into authentic 404 Not Found disguise (ZERO eager Three.js, ZERO idle rAF!)
applyMuted(sound.isMuted());
serveHint.textContent = SERVE_TEXT;
enterDisguiseState(0);
