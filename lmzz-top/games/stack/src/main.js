import './style.css';
import { store, createHubNotifier, createLazyLoader, watchReducedMotion } from '../../../src/shared/core.js';
import { SoundEngine } from './audio.js';

const STORAGE_BEST_KEY = 'lmzz_stack_best_floor';
const AWAKEN_CLICKS = 6;
const SPARK_COLORS = ['#2563eb', '#d97706', '#dc2626', '#111111'];

const DISGUISE_STEPS = [
  ['正在重启机柜…', 'RACK-00 // RETRYING POWER RAIL [1/5]', ''],
  ['机柜指示灯异常闪烁，请勿频繁点击。', 'RACK-00 // BUS VOLTAGE SPIKE +12.4V [2/5]', ''],
  ['警告：机架松动…', 'WARN // CHASSIS LATCH DISENGAGED [3/5]', 'warn-amber'],
  ['警告：刀片阵列即将脱轨！', 'ALERT // BLADE ALIGNMENT DRIFT DETECTED [4/5]', 'warn-amber'],
  ['临界状态：503 维护遮罩正在坍塌…', 'CRITICAL // OVERRIDING MAINTENANCE LOCK [5/5]', 'warn-vermilion'],
];

const $ = (id) => document.getElementById(id);
const fmtFloor = (n) => `${String(Math.max(0, n)).padStart(2, '0')}F`;
const notifyHub = createHubNotifier('stack');
const loadGameModule = createLazyLoader(() => import('./game.js'));

const el = {
  canvas: $('game-canvas'), disguise: $('disguise-page'), inner: $('disguise-inner'),
  heading: $('disguise-heading'), rule: $('disguise-rule'), status: $('disguise-status'),
  telemetry: $('disguise-telemetry'), sparks: $('disguise-sparks'), idleHint: $('idle-hint'),
  hud: $('hud'), service: $('hud-service'), serverState: $('hud-server-state'),
  floor: $('hud-floor'), streak: $('hud-streak'), best: $('hud-best'),
  btnMute: $('btn-mute'), btnRestart: $('btn-restart'), callouts: $('callout-layer'),
  milestone: $('milestone-toast'), dropHint: $('drop-hint'), dialog: $('result-dialog'),
  onlinePill: $('result-online-pill'), subtitle: $('result-subtitle'),
  statFloors: $('stat-floors'), statBest: $('stat-best'), statStreak: $('stat-streak'),
  btnPlayAgain: $('btn-play-again'), btnBack: $('btn-back-disguise'),
};

const sound = new SoundEngine();
let reducedMotion = watchReducedMotion((v) => { reducedMotion = v; });
let appState = 'disguise'; // 'disguise' | 'awakening' | 'playing' | 'gameover'
let game = null;
let disguiseClicks = 0;
let bestFloor = store.getNum(STORAGE_BEST_KEY, 0);
let idleTimer = 0, milestoneTimer = 0, gameOverTimer = 0;

// Wrap each character of "503 Service Unavailable" for progressive tilting
const headingChars = [...'503 Service Unavailable'].map((ch) => {
  const span = document.createElement('span');
  span.className = ch === ' ' ? 'disguise-char is-space' : 'disguise-char';
  span.textContent = ch === ' ' ? '\u00A0' : ch;
  return span;
});
el.heading.replaceChildren(...headingChars);

function scheduleIdleHint() {
  clearTimeout(idleTimer);
  el.idleHint.classList.remove('visible');
  idleTimer = setTimeout(() => {
    if (appState === 'disguise' && disguiseClicks === 0) el.idleHint.classList.add('visible');
  }, 5500);
}

function resetDisguiseVisuals() {
  disguiseClicks = 0;
  el.status.textContent = 'lmzz.top 服务器正在维护，请稍后再试。';
  el.status.className = 'disguise-p';
  el.telemetry.textContent = '';
  el.telemetry.classList.remove('visible');
  el.rule.style.transform = el.rule.style.borderColor = '';
  headingChars.forEach((s) => {
    s.style.transform = '';
    s.classList.remove('accent-cobalt', 'accent-amber', 'accent-vermilion');
  });
  el.disguise.classList.remove('collapsing', 'hidden-layer');
  document.title = '503 Service Unavailable';
  scheduleIdleHint();
}

function spawnDomSparks(x, y, step) {
  if (reducedMotion) return;
  const count = 6 + step * 3;
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span');
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const d = 28 + Math.random() * (42 + step * 16);
    s.className = 'dom-spark';
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.style.backgroundColor = SPARK_COLORS[(i + step) % SPARK_COLORS.length];
    s.style.setProperty('--tx', `${(Math.cos(a) * d).toFixed(1)}px`);
    s.style.setProperty('--ty', `${(Math.sin(a) * d - 12).toFixed(1)}px`);
    s.style.setProperty('--rot', `${((Math.random() - 0.5) * 260).toFixed(0)}deg`);
    el.sparks.appendChild(s);
    setTimeout(() => s.remove(), 520);
  }
}

function applyDisguiseRattle(step, cx, cy) {
  const [status, telemetry, warnClass] = DISGUISE_STEPS[step - 1];
  el.status.textContent = status;
  el.status.className = warnClass ? `disguise-p ${warnClass}` : 'disguise-p';
  el.telemetry.textContent = telemetry;
  el.telemetry.classList.add('visible');

  sound.playDisguiseRattle(step);
  spawnDomSparks(cx, cy, step);
  if (reducedMotion) return;

  const k = 2.5 + step * 2.1;
  el.inner.style.setProperty('--jx', `${(Math.random() > 0.5 ? 1 : -1) * k}px`);
  el.inner.style.setProperty('--jy', `${-k * 0.45}px`);
  el.inner.style.setProperty('--jr', `${(Math.random() - 0.5) * (0.4 + step * 0.35)}deg`);
  el.inner.classList.remove('jolting');
  void el.inner.offsetWidth;
  el.inner.classList.add('jolting');

  const accent = step >= 5 ? 'accent-vermilion' : step >= 3 ? 'accent-amber' : 'accent-cobalt';
  headingChars.forEach((span, idx) => {
    if (span.classList.contains('is-space') || (idx * 7 + step * 3) % 5 >= step) return;
    const deg = (Math.random() - 0.5) * (5 + step * 5.5);
    const dy = (Math.random() - 0.3) * (step * 3.2);
    span.style.transform = `translateY(${dy.toFixed(1)}px) rotate(${deg.toFixed(1)}deg)`;
    if (idx < 3 || Math.random() < step * 0.12) {
      span.classList.remove('accent-cobalt', 'accent-amber', 'accent-vermilion');
      span.classList.add(accent);
    }
  });

  const ruleDeg = (step % 2 === 0 ? 1 : -1) * (step * 0.55);
  el.rule.style.transform = `rotate(${ruleDeg.toFixed(2)}deg) translateY(${step * 1.4}px)`;
  if (step >= 4) el.rule.style.borderColor = '#dc2626';
}

function showCallout(text, variant = 'perfect') {
  while (el.callouts.children.length >= 2) el.callouts.firstElementChild.remove();
  const badge = document.createElement('div');
  badge.className = `callout-badge${variant === 'growth' ? ' is-growth' : variant === 'slice' ? ' is-slice' : ''}`;
  badge.textContent = text;
  el.callouts.appendChild(badge);
  setTimeout(() => badge.remove(), reducedMotion ? 450 : 860);
}

function showMilestoneToast() {
  clearTimeout(milestoneTimer);
  el.milestone.hidden = false;
  requestAnimationFrame(() => el.milestone.classList.add('visible'));
  milestoneTimer = setTimeout(() => {
    el.milestone.classList.remove('visible');
    setTimeout(() => { el.milestone.hidden = true; }, 340);
  }, 3400);
}

function saveBest(floor) {
  if (floor > bestFloor) {
    bestFloor = floor;
    store.set(STORAGE_BEST_KEY, bestFloor);
  }
  el.best.textContent = `BEST ${fmtFloor(bestFloor)}`;
}

function updateHud({ floor, perfectStreak, onlineReached, activeRole }) {
  el.floor.textContent = fmtFloor(floor);
  saveBest(floor);

  if (floor > 0 && !reducedMotion) {
    el.floor.classList.remove('pop');
    void el.floor.offsetWidth;
    el.floor.classList.add('pop');
    setTimeout(() => el.floor.classList.remove('pop'), 160);
  }

  el.streak.hidden = perfectStreak <= 0;
  if (perfectStreak > 0) {
    el.streak.textContent = `PERFECT ×${perfectStreak}`;
    el.streak.classList.toggle('is-growth', perfectStreak % 5 === 0);
  }

  el.service.textContent = activeRole ? `${String(floor + 1).padStart(2, '0')}U · ${activeRole.code}` : 'RACK 00';
  el.serverState.textContent = onlineReached ? '200 OK ONLINE' : '503 MAINT';
  el.serverState.classList.toggle('is-online', onlineReached);
  document.title = `${onlineReached ? '200 OK' : '503 RACK'} · ${fmtFloor(floor)} — lmzz.top`;
  el.dropHint.hidden = floor > 0 || appState !== 'playing';
}

function createGameCallbacks() {
  return {
    onStateChange: updateHud,
    onDrop(ev) {
      updateHud(ev);
      if (ev.outcome === 'perfect') {
        sound.playPerfect(ev.perfectStreak, ev.grew);
        showCallout(ev.grew ? `PERFECT ×${ev.perfectStreak} · +EXPAND` : `PERFECT ×${ev.perfectStreak}`, ev.grew ? 'growth' : 'perfect');
      } else if (ev.outcome === 'slice') {
        sound.playSlice(ev.overlapRatio);
      }
      if (ev.justHitOnline) {
        sound.playMilestone();
        showMilestoneToast();
        notifyHub('clear');
      }
    },
    onGameOver({ floor, maxPerfectStreak, onlineReached }) {
      appState = 'gameover';
      el.dropHint.hidden = true;
      sound.playCrash();
      saveBest(floor);

      clearTimeout(gameOverTimer);
      gameOverTimer = setTimeout(() => {
        if (appState !== 'gameover') return;
        el.subtitle.textContent = `机柜在第 ${String(floor).padStart(2, '0')} 层倒塌`;
        el.statFloors.textContent = fmtFloor(floor);
        el.statBest.textContent = fmtFloor(bestFloor);
        el.statStreak.textContent = `×${maxPerfectStreak}`;
        el.onlinePill.hidden = !onlineReached;
        if (!el.dialog.open) { el.dialog.showModal(); el.btnPlayAgain.focus(); }
      }, reducedMotion ? 160 : 620);
    },
  };
}

async function awakenGame(cx, cy) {
  if (appState !== 'disguise') return;
  appState = 'awakening';
  clearTimeout(idleTimer);
  el.idleHint.classList.remove('visible');

  spawnDomSparks(cx, cy, 6);
  sound.playAwaken();
  notifyHub('discover');
  el.disguise.classList.add('collapsing');

  try {
    const { ServerStackGame } = await loadGameModule();
    if (!game) game = new ServerStackGame(el.canvas, createGameCallbacks());
    el.canvas.classList.add('active');
    appState = 'playing';
    game.startRun(true);
    el.hud.hidden = false;
    requestAnimationFrame(() => el.hud.classList.add('visible'));
    setTimeout(() => el.disguise.classList.add('hidden-layer'), reducedMotion ? 20 : 480);
  } catch {
    appState = 'disguise';
    disguiseClicks = AWAKEN_CLICKS - 1;
    el.disguise.classList.remove('collapsing');
  }
}

function handleDisguiseTap(cx, cy) {
  if (appState !== 'disguise') return;
  clearTimeout(idleTimer);
  el.idleHint.classList.remove('visible');
  disguiseClicks += 1;
  // Silently preload Three.js & ServerStackGame on Click 1 (0 WebGL / 0 rAF on initial load)
  if (disguiseClicks === 1) loadGameModule().catch(() => {});
  if (disguiseClicks < AWAKEN_CLICKS) applyDisguiseRattle(disguiseClicks, cx, cy);
  else awakenGame(cx, cy);
}

function restartGame() {
  if (!game) return;
  clearTimeout(gameOverTimer);
  if (el.dialog.open) el.dialog.close();
  el.milestone.classList.remove('visible');
  el.milestone.hidden = true;
  appState = 'playing';
  game.startRun(false);
}

function returnToDisguise() {
  clearTimeout(gameOverTimer);
  if (el.dialog.open) el.dialog.close();
  appState = 'disguise';
  el.hud.classList.remove('visible');
  el.hud.hidden = el.dropHint.hidden = el.milestone.hidden = true;
  el.milestone.classList.remove('visible');
  el.canvas.classList.remove('active');
  game?.stopLoop();
  game?.clearTower();
  resetDisguiseVisuals();
}

function syncMuteUI(muted) {
  el.btnMute.classList.toggle('is-muted', muted);
  el.btnMute.setAttribute('aria-pressed', String(muted));
}

// Event wiring
el.disguise.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  handleDisguiseTap(e.clientX || window.innerWidth / 2, e.clientY || window.innerHeight * 0.32);
});

el.canvas.addEventListener('pointerdown', (e) => {
  if (appState !== 'playing' || (e.button !== undefined && e.button !== 0)) return;
  e.preventDefault();
  game?.dropBlade();
});

el.btnMute.addEventListener('click', (e) => { e.stopPropagation(); syncMuteUI(sound.toggleMute()); el.btnMute.blur(); });
el.btnRestart.addEventListener('click', (e) => { e.stopPropagation(); restartGame(); el.btnRestart.blur(); });
el.btnPlayAgain.addEventListener('click', restartGame);
el.btnBack.addEventListener('click', returnToDisguise);
el.dialog.addEventListener('cancel', (e) => { e.preventDefault(); restartGame(); });

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'm' && appState !== 'disguise') { syncMuteUI(sound.toggleMute()); return; }
  if (k === 'r' && (appState === 'playing' || appState === 'gameover')) { restartGame(); return; }
  if (e.code === 'Space' || e.key === ' ') {
    if (appState === 'playing') { e.preventDefault(); game?.dropBlade(); }
    else if (appState === 'gameover' && el.dialog.open) { e.preventDefault(); restartGame(); }
    else if (appState === 'disguise') { e.preventDefault(); handleDisguiseTap(window.innerWidth / 2, window.innerHeight * 0.3); }
  }
});

// Boot minimalist 503 disguise page (zero WebGL, zero rAF)
syncMuteUI(sound.isMuted());
el.best.textContent = `BEST ${fmtFloor(bestFloor)}`;
scheduleIdleHint();
