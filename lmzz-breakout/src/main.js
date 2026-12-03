import './style.css';
import { STAGES, renderDisguiseStage } from './stages.js';
import { SoundEngine } from './audio.js';

const BEST_SCORE_KEY = 'lmzz_breakout_best_v1';
const MUTED_KEY = 'lmzz_breakout_muted_v1';
const AWAKEN_CLICKS = 6;
const IS_COARSE_POINTER = window.matchMedia('(pointer: coarse)').matches;
const SERVE_TEXT = IS_COARSE_POINTER ? '轻触屏幕发球' : '点击或按空格发球';
const PAUSE_TEXT = IS_COARSE_POINTER ? '已暂停 · 轻触继续' : '已暂停 · 点击或按空格继续';

// DOM references
const canvas = document.getElementById('game-canvas');
const disguisePage = document.getElementById('disguise-page');
const idleHint = document.getElementById('idle-hint');
const hud = document.getElementById('hud');
const hudStage = document.getElementById('hud-stage');
const hudProgress = document.getElementById('hud-progress');
const hudScore = document.getElementById('hud-score');
const hudCombo = document.getElementById('hud-combo');
const hudLives = document.getElementById('hud-lives');
const btnMute = document.getElementById('btn-mute');
const btnReset = document.getElementById('btn-reset');
const powerupStrip = document.getElementById('powerup-strip');
const serveHint = document.getElementById('serve-hint');
const stageBanner = document.getElementById('stage-banner');
const stageBannerCode = document.getElementById('stage-banner-code');
const stageBannerNext = document.getElementById('stage-banner-next');

const resultDialog = document.getElementById('result-dialog');
const resultTitle = document.getElementById('result-title');
const resultSubtitle = document.getElementById('result-subtitle');
const stageSegmented = document.getElementById('stage-segmented');
const statScore = document.getElementById('stat-score');
const statBest = document.getElementById('stat-best');
const statBricks = document.getElementById('stat-bricks');
const statCombo = document.getElementById('stat-combo');
const btnPlayAgain = document.getElementById('btn-play-again');
const btnBackDisguise = document.getElementById('btn-back-disguise');

function populateStagePicker() {
  stageSegmented.innerHTML = '';
  STAGES.forEach((stage, idx) => {
    const label = document.createElement('label');
    if (idx === STAGES.length - 1 && STAGES.length % 4 === 3) {
      label.className = 'span-2';
    }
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
}

populateStagePicker();

// Core systems. The 3D engine (three.js, ~500 kB) is loaded lazily so the
// lightweight 2D disguise page paints instantly without waiting for it.
const sound = new SoundEngine();
let sceneManager = null;
let debris = null;
let engine = null;
let gamePromise = null;
let pendingAwaken = false;

let currentStageIdx = 0;
let currentDomLayout = null;
let appState = 'disguise'; // 'disguise' | 'playing' | 'transition' | 'ended'
let disguiseClicks = 0;
let idleTimer = null;
let transitionTimers = [];
let paused = false;

function readMuted() {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

function applyMuted(muted) {
  sound.setMuted(muted);
  btnMute.classList.toggle('muted', muted);
  btnMute.setAttribute('aria-pressed', String(muted));
  try {
    localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors in private browsing
  }
}

function setPaused(next) {
  if (paused === next) return;
  if (next && appState !== 'playing') return;
  paused = next;
  if (paused) {
    engine.setKey('left', false);
    engine.setKey('right', false);
    serveHint.textContent = PAUSE_TEXT;
    serveHint.hidden = false;
  } else {
    serveHint.textContent = SERVE_TEXT;
    serveHint.hidden = !engine.waitingToServe;
    lastTime = performance.now();
  }
}

function getBestScore() {
  try {
    return parseInt(localStorage.getItem(BEST_SCORE_KEY) || '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score) {
  const best = Math.max(getBestScore(), score);
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(best));
  } catch {
    // Ignore storage quota errors in private browsing
  }
  return best;
}

function clearTransitionTimers() {
  for (const id of transitionTimers) clearTimeout(id);
  transitionTimers = [];
}

function updateLivesUi(lives) {
  hudLives.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const dot = document.createElement('span');
    dot.className = `life-dot${i >= lives ? ' lost' : ''}`;
    hudLives.appendChild(dot);
  }
}

function updateHudUi({ score, combo, lives }) {
  hudScore.textContent = String(score).padStart(5, '0');
  if (combo >= 2) {
    hudCombo.hidden = false;
    hudCombo.textContent = `×${combo}`;
  } else {
    hudCombo.hidden = true;
  }
  updateLivesUi(lives);
}

function updatePowerupUi(items) {
  powerupStrip.innerHTML = '';
  for (const item of items) {
    const span = document.createElement('span');
    span.className = `powerup-item ${item.id}`;
    span.textContent = item.text;
    powerupStrip.appendChild(span);
  }
}

function setStageHeader(stageIdx) {
  const stage = STAGES[stageIdx];
  hudStage.textContent = stage.shortLabel;
  hudProgress.textContent = `${stageIdx + 1} / ${STAGES.length}`;
}

const engineCallbacks = {
  onHudUpdate: updateHudUi,
  onPowerupUpdate: updatePowerupUi,
  onServeChange: (waiting) => {
    if (paused) return;
    serveHint.textContent = SERVE_TEXT;
    serveHint.hidden = !waiting;
  },
  onStageClear: (stats) => {
    handleStageClear(stats);
  },
  onGameOver: (stats) => {
    openResultModal(false, stats);
  }
};

function loadGame() {
  if (!gamePromise) {
    gamePromise = Promise.all([
      import('./game/SceneManager.js'),
      import('./game/DebrisSystem.js'),
      import('./game/GameEngine.js')
    ])
      .then(([{ SceneManager }, { DebrisSystem }, { GameEngine }]) => {
        sceneManager = new SceneManager(canvas);
        debris = new DebrisSystem(sceneManager.scene);
        engine = new GameEngine(sceneManager, debris, sound, engineCallbacks);
      })
      .catch((err) => {
        gamePromise = null; // allow a retry on the next click
        throw err;
      });
  }
  return gamePromise;
}

/**
 * Show authentic 2D server error page (initial disguise state).
 */
function enterDisguiseState(stageIdx = 0) {
  clearTransitionTimers();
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

  canvas.classList.remove('active');
  hud.classList.remove('visible');
  hud.hidden = true;
  serveHint.hidden = true;
  stageBanner.hidden = true;
  powerupStrip.innerHTML = '';

  disguisePage.classList.remove('hidden-layer', 'tremor-1', 'tremor-2', 'tremor-3');
  currentDomLayout = renderDisguiseStage(disguisePage, stage);

  // Keep the 404 disguise pure; only whisper a tiny cue if visitor lingers a long time
  idleHint.classList.remove('visible');
  idleHint.textContent = '...';
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (appState === 'disguise' && disguiseClicks === 0) {
      idleHint.classList.add('visible');
    }
  }, 6500);
}

function resetDisguiseTeaseTransforms() {
  if (!currentDomLayout) return;
  for (const t of currentDomLayout.tokens) {
    t.el.style.transform = '';
  }
  if (currentDomLayout.hrEl) {
    currentDomLayout.hrEl.style.transform = '';
    currentDomLayout.hrEl.style.backgroundColor = '';
  }
  if (currentDomLayout.launchDotEl) {
    currentDomLayout.launchDotEl.style.transform = '';
    currentDomLayout.launchDotEl.style.color = '';
  }
}

function handleDisguiseClick(clientX, clientY) {
  if (appState !== 'disguise') return;
  sound.unlock();
  // Silently preload Three.js on the first poke so click 6 awakens with zero delay
  loadGame().catch(() => {});

  disguiseClicks += 1;
  if (idleTimer) clearTimeout(idleTimer);
  idleHint.classList.remove('visible');

  if (disguiseClicks < AWAKEN_CLICKS) {
    const inner = disguisePage.querySelector('.disguise-inner');
    if (inner) {
      inner.classList.remove('disguise-jolt-soft', 'disguise-jolt-hard');
      void inner.offsetWidth;
      inner.classList.add(disguiseClicks >= 4 ? 'disguise-jolt-hard' : 'disguise-jolt-soft');
    }

    if (disguiseClicks === 1) {
      sound.playWallHit();
    } else if (disguiseClicks === 2) {
      sound.playWallHit();
      if (currentDomLayout?.hrEl) {
        currentDomLayout.hrEl.style.transform = 'translateY(2px)';
      }
    } else if (disguiseClicks === 3) {
      sound.playArmorHit();
      currentDomLayout?.tokens.forEach((t, idx) => {
        if (idx % 4 === 0) {
          t.el.style.transform = `rotate(${idx % 8 === 0 ? -3 : 3}deg) translateY(1px)`;
        }
      });
      if (currentDomLayout?.hrEl) {
        currentDomLayout.hrEl.style.transform = 'translateY(5px) rotate(-0.35deg)';
      }
    } else if (disguiseClicks === 4) {
      sound.playArmorHit();
      currentDomLayout?.tokens.forEach((t, idx) => {
        if (idx % 2 === 0) {
          const deg = ((idx % 5) - 2) * 2.2;
          t.el.style.transform = `rotate(${deg}deg) translateY(${idx % 3}px)`;
        }
      });
      if (currentDomLayout?.hrEl) {
        currentDomLayout.hrEl.style.transform = 'translateY(9px) rotate(0.5deg)';
        currentDomLayout.hrEl.style.backgroundColor = '#444444';
      }
      if (currentDomLayout?.launchDotEl) {
        currentDomLayout.launchDotEl.style.transform = 'translateY(-4px) scale(1.25)';
      }
    } else if (disguiseClicks === 5) {
      sound.playShieldHit();
      currentDomLayout?.tokens.forEach((t, idx) => {
        const deg = ((idx % 7) - 3) * 2.4;
        t.el.style.transform = `rotate(${deg}deg) translateY(${(idx % 4) - 1}px)`;
      });
      if (currentDomLayout?.hrEl) {
        currentDomLayout.hrEl.style.transform = 'translateY(14px) rotate(-0.7deg)';
        currentDomLayout.hrEl.style.backgroundColor = '#111111';
      }
      if (currentDomLayout?.launchDotEl) {
        currentDomLayout.launchDotEl.style.transform = 'translateY(-7px) scale(1.5)';
        currentDomLayout.launchDotEl.style.color = '#2563eb';
      }
    }
    return;
  }

  // Click 6: snap transforms cleanly for exact 1:1 DOM -> 3D extrusion and awaken!
  resetDisguiseTeaseTransforms();
  awakenCurrentStage(clientX, clientY, true);
}

/**
 * Seamless 2D -> 3D awakening from current DOM layout.
 */
function awakenCurrentStage(clientX, clientY, isFreshRun = true) {
  sound.unlock();

  // Clicked before the 3D engine finished downloading: awaken as soon as it's ready
  if (!engine) {
    if (pendingAwaken) return;
    pendingAwaken = true;
    loadGame()
      .then(() => {
        if (appState === 'disguise') awakenCurrentStage(clientX, clientY, isFreshRun);
      })
      .catch((err) => console.error('Failed to load 3D engine', err))
      .finally(() => {
        pendingAwaken = false;
      });
    return;
  }

  if (idleTimer) clearTimeout(idleTimer);
  idleHint.classList.remove('visible');

  if (isFreshRun) {
    engine.resetRunStats();
  }

  const stage = STAGES[currentStageIdx];
  document.title = `lmzz.top · ${stage.shortLabel}`;
  setStageHeader(currentStageIdx);

  // Measure DOM while visible and camera flat at tilt = 0
  sceneManager.snapTilt(0);
  const clickWorld =
    typeof clientX === 'number' && typeof clientY === 'number'
      ? sceneManager.screenToWorld(clientX, clientY)
      : { x: 0, y: 0 };

  engine.loadAndAwakenStage(currentDomLayout, stage, clickWorld);

  // Swap layers in exact same frame for zero visual jump
  sceneManager.render();
  canvas.classList.add('active');
  disguisePage.classList.add('hidden-layer');

  hud.hidden = false;
  requestAnimationFrame(() => {
    hud.classList.add('visible');
  });

  appState = 'playing';
}

function handleStageClear(stats) {
  appState = 'transition';
  serveHint.hidden = true;
  powerupStrip.innerHTML = '';

  const clearedStage = STAGES[currentStageIdx];
  const nextIdx = currentStageIdx + 1;

  if (nextIdx >= STAGES.length) {
    // All 3 stages cleared!
    stageBannerCode.textContent = clearedStage.clearText;
    stageBannerNext.textContent = '200 OK · 全部页面已击碎';
    stageBanner.hidden = false;

    const t1 = setTimeout(() => {
      stageBanner.hidden = true;
      openResultModal(true, stats);
    }, 1100);
    transitionTimers.push(t1);
    return;
  }

  const nextStage = STAGES[nextIdx];
  stageBannerCode.textContent = clearedStage.clearText;
  stageBannerNext.textContent = `正在加载 ${nextStage.shortLabel}...`;
  stageBanner.hidden = false;

  // Brief beat to admire shattered debris, then flash the next authentic 2D page before extruding!
  const t1 = setTimeout(() => {
    stageBanner.hidden = true;
    currentStageIdx = nextIdx;
    document.title = nextStage.title;

    engine.clearStageEntities();
    sceneManager.snapTilt(0);
    canvas.classList.remove('active');
    disguisePage.classList.remove('hidden-layer');
    currentDomLayout = renderDisguiseStage(disguisePage, nextStage);

    const t2 = setTimeout(() => {
      awakenCurrentStage(window.innerWidth / 2, window.innerHeight * 0.4, false);
    }, 680);
    transitionTimers.push(t2);
  }, 1150);
  transitionTimers.push(t1);
}

function openResultModal(isVictory, stats) {
  appState = 'ended';
  serveHint.hidden = true;
  powerupStrip.innerHTML = '';

  const best = saveBestScore(stats.score);
  document.title = isVictory ? '200 OK · lmzz.top' : '410 Gone · lmzz.top';

  resultTitle.textContent = isVictory ? '200 OK' : '410 Gone';
  resultSubtitle.textContent = isVictory
    ? `全部 ${STAGES.length} 张默认页已击碎，lmzz.top 已恢复响应`
    : `止步于第 ${currentStageIdx + 1} 关 · ${STAGES[currentStageIdx].shortLabel}`;

  statScore.textContent = String(stats.score);
  statBest.textContent = String(best);
  statBricks.textContent = String(stats.bricksBroken);
  statCombo.textContent = `×${stats.maxCombo}`;

  // Pre-select current stage (or stage 0 on full victory)
  const defaultPick = isVictory ? '0' : String(currentStageIdx);
  const radio = resultDialog.querySelector(`input[name="start-stage"][value="${defaultPick}"]`);
  if (radio) radio.checked = true;

  if (!resultDialog.open) {
    resultDialog.showModal();
  }
}

// --- Event Listeners ---

// Progressive clicking on the disguise page cracks it open and triggers 3D awakening!
disguisePage.addEventListener('pointerdown', (e) => {
  if (appState !== 'disguise') return;
  handleDisguiseClick(e.clientX, e.clientY);
});

// Pointer steering & serve during gameplay
window.addEventListener('pointermove', (e) => {
  if (appState !== 'playing' || paused) return;
  const worldPos = sceneManager.screenToWorld(e.clientX, e.clientY);
  engine.setPointerWorldX(worldPos.x);
});

canvas.addEventListener('pointerdown', (e) => {
  if (appState !== 'playing') return;
  sound.unlock();
  if (paused) {
    setPaused(false);
    return;
  }
  const worldPos = sceneManager.screenToWorld(e.clientX, e.clientY);
  engine.setPointerWorldX(worldPos.x);
  if (engine.waitingToServe) {
    engine.serveBall();
  }
});

// Auto-pause when the tab is hidden or the window loses focus
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
});
window.addEventListener('blur', () => setPaused(true));

// Keyboard support
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
    if (!paused) engine?.setKey('left', true);
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    if (!paused) engine?.setKey('right', true);
  } else if (e.key === ' ' || e.key === 'Enter') {
    if (appState === 'disguise') {
      e.preventDefault();
      handleDisguiseClick(window.innerWidth / 2, window.innerHeight * 0.42);
    } else if (appState === 'playing' && paused) {
      e.preventDefault();
      setPaused(false);
    } else if (appState === 'playing' && engine.waitingToServe) {
      e.preventDefault();
      engine.serveBall();
    }
  } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    if (appState === 'playing') {
      e.preventDefault();
      setPaused(!paused);
    }
  } else if (e.key === 'r' || e.key === 'R') {
    if (appState === 'playing' || appState === 'transition') {
      restartFromStage(currentStageIdx);
    }
  } else if (e.key === 'm' || e.key === 'M') {
    sound.unlock();
    applyMuted(!sound.muted);
  } else if (e.key >= '1' && e.key <= String(STAGES.length)) {
    const idx = parseInt(e.key, 10) - 1;
    if (appState === 'disguise') {
      enterDisguiseState(idx);
    } else if (appState === 'playing' || appState === 'transition') {
      restartFromStage(idx);
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
    engine?.setKey('left', false);
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    engine?.setKey('right', false);
  }
});

// HUD controls
btnMute.addEventListener('click', () => {
  btnMute.blur();
  sound.unlock();
  applyMuted(!sound.muted);
});

btnReset.addEventListener('click', () => {
  btnReset.blur(); // don't let a later Space press re-trigger the focused button
  restartFromStage(0);
});

function restartFromStage(stageIdx) {
  clearTransitionTimers();
  if (resultDialog.open) resultDialog.close();
  enterDisguiseState(stageIdx);
  // Immediately awaken after DOM paints cleanly
  requestAnimationFrame(() => {
    awakenCurrentStage(window.innerWidth / 2, window.innerHeight * 0.42, true);
  });
}

// Modal controls
btnPlayAgain.addEventListener('click', () => {
  const checked = resultDialog.querySelector('input[name="start-stage"]:checked');
  const stageIdx = checked ? parseInt(checked.value, 10) : 0;
  restartFromStage(stageIdx);
});

btnBackDisguise.addEventListener('click', () => {
  enterDisguiseState(0);
});

// Esc on the result dialog would otherwise close it and strand the player
// on a frozen 3D scene; treat it as "restore the disguise page" (boss key).
resultDialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  enterDisguiseState(0);
});

// Resize handling
window.addEventListener('resize', () => {
  if (!engine) return;
  sceneManager.resize();
  engine.handleResize();
  // Resizing clears the canvas; repaint immediately so a paused frame doesn't go blank
  if (appState !== 'disguise') sceneManager.render();
});

// Main animation loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.033, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  if (engine && appState !== 'disguise' && !paused) {
    sceneManager.update(dt);
    engine.update(dt);
    debris.update(dt, sceneManager.arena);
    sceneManager.render();
  }
}

// Boot into authentic 404 Not Found disguise
applyMuted(readMuted());
serveHint.textContent = SERVE_TEXT;
enterDisguiseState(0);
requestAnimationFrame(animate);
// Warm up the 3D engine in the background right after the disguise page paints
loadGame().catch((err) => console.error('Failed to preload 3D engine', err));
