import '../../../src/shared/base.css';
import './style.css';
import { createHubNotifier, createLazyLoader } from '../../../src/shared/core.js';
import { SoundEngine } from './audio.js';

const DISGUISE_MESSAGES = [
  ['请完整阅读上述条款后再确认。', ''],
  ['检测到阅读时长不足，请重新确认。', 'is-warning'],
  ['条款校验未通过（第 42 条未审阅）。', 'is-warning'],
  ['签名队列拥堵，请稍候重试。', 'is-cobalt'],
  ['文档结构校验异常…', 'is-cobalt']
];

const loadRunner = createLazyLoader(() => import('./game.js'));
const $ = (id) => document.getElementById(id);
const formatClause = (n) => (n >= 1000 ? `附则 #${n}` : `第 ${String(Math.max(1, n)).padStart(3, '0')} 条`);

function boot() {
  const appEl = $('app');
  const canvas = $('game-canvas');
  const legalSheet = $('legal-sheet');
  const agreeBtn = $('agree-btn');
  const agreeFeedback = $('agree-feedback');
  const clickCounter = $('click-counter');
  const fakeScrollThumb = $('fake-scroll-thumb');

  const hudEl = $('hud');
  const hudClause = $('hud-clause');
  const hudBadge = $('hud-badge');
  const hudBest = $('hud-best');
  const hudSmashed = $('hud-smashed');
  const hudSpeed = $('hud-speed');
  const miniLeft = $('mini-left-label');
  const miniRight = $('mini-right-label');
  const miniFill = $('mini-progress-fill');

  const btnMute = $('btn-mute');
  const btnMuteLabel = $('btn-mute-label');
  const btnPause = $('btn-pause');
  const btnPauseLabel = $('btn-pause-label');
  const btnRestart = $('btn-restart');
  const toastBanner = $('toast-banner');
  const controlsHint = $('controls-hint');

  const pauseOverlay = $('pause-overlay');
  const pauseSub = $('pause-sub');
  const btnResume = $('btn-resume');
  const btnPauseRestart = $('btn-pause-restart');
  const btnPauseDisguise = $('btn-pause-disguise');

  const gameoverDialog = $('gameover-dialog');
  const gameoverCode = $('gameover-code');
  const gameoverMilestone = $('gameover-milestone');
  const gameoverTitle = $('gameover-title');
  const gameoverSubtitle = $('gameover-subtitle');
  const statClause = $('stat-clause');
  const statBest = $('stat-best');
  const statNewRecord = $('stat-new-record');
  const statSmashed = $('stat-smashed');
  const btnRetry = $('btn-retry');

  const sound = new SoundEngine();
  const notifyHub = createHubNotifier('tos');

  let game = null;
  let awakening = false;
  let awakenSeq = 0;
  let disguiseClicks = 0;
  let toastTimer = 0;
  let hintTimer = 0;
  let lastClause = -1;
  let lastBest = -1;
  let lastSmashed = -1;
  let lastCleared = false;

  const getState = () => (game ? game.state : 'disguise');

  const syncMuteUi = () => {
    btnMute.setAttribute('aria-pressed', String(sound.muted));
    btnMuteLabel.textContent = sound.muted ? 'MUTED' : 'SFX';
  };
  syncMuteUi();

  const showToast = (msg, tone = 'cobalt') => {
    toastBanner.textContent = msg;
    toastBanner.className = `toast-banner tone-${tone} is-visible`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBanner.classList.remove('is-visible'), 2200);
  };

  const showControlsHint = () => {
    controlsHint.classList.add('is-visible');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => controlsHint.classList.remove('is-visible'), 6500);
  };

  const hideControlsHint = () => {
    controlsHint.classList.remove('is-visible');
    clearTimeout(hintTimer);
  };

  const updateHud = ({ clause, bestClause, smashed, speedMult, cleared999 }) => {
    if (clause !== lastClause || cleared999 !== lastCleared) {
      lastClause = clause;
      hudClause.textContent = formatClause(clause);
      hudClause.classList.toggle('is-addendum', clause >= 1000);
      if (cleared999 !== lastCleared) {
        hudBadge.textContent = cleared999 ? '已同意 · 200 OK' : '阅读中';
        hudBadge.classList.toggle('is-cleared', cleared999);
        miniLeft.textContent = cleared999 ? '999' : '001';
        miniRight.textContent = cleared999 ? '∞' : '999';
        miniFill.classList.toggle('is-cleared', cleared999);
        lastCleared = cleared999;
      }
      const pct = cleared999
        ? Math.max(8, Math.min(100, ((clause - 999) % 500) / 5))
        : Math.max(0, Math.min(100, ((clause - 1) / 998) * 100));
      miniFill.style.width = `${pct.toFixed(1)}%`;
    }
    if (bestClause !== lastBest) {
      lastBest = bestClause;
      hudBest.textContent = `最佳 ${formatClause(bestClause)}`;
    }
    if (smashed !== lastSmashed) {
      lastSmashed = smashed;
      hudSmashed.textContent = `击碎 ${smashed}`;
    }
    hudSpeed.textContent = `${speedMult.toFixed(1)}×`;
  };

  const openGameOver = ({ clause, bestClause, isNewRecord, smashed, cleared999, reason }) => {
    hideControlsHint();
    gameoverCode.textContent = cleared999 ? 'ADDENDUM_END · 200 OK' : 'ERR_DISAGREE · 403';
    gameoverMilestone.hidden = !cleared999;
    gameoverTitle.textContent = `不同意 · 止步于${formatClause(clause)}`;
    gameoverSubtitle.textContent = reason === 'hurdle'
      ? '未能跃过最终解释权红色警戒线。'
      : '在滑向签字终点前撞上了免责声明高墙。';
    statClause.textContent = formatClause(clause);
    statBest.textContent = formatClause(bestClause);
    statNewRecord.hidden = !isNewRecord;
    statSmashed.textContent = String(smashed);
    if (!gameoverDialog.open) gameoverDialog.showModal();
    btnRetry.focus();
  };

  const setStageClass = (stage) => {
    for (let s = 1; s <= 6; s++) {
      legalSheet.classList.toggle(`stage-${s}`, s === stage);
      fakeScrollThumb.classList.toggle(`stage-${s}`, s === stage);
    }
  };

  async function triggerDisguiseClick() {
    if (awakening || getState() !== 'disguise') return;
    disguiseClicks = Math.min(6, disguiseClicks + 1);

    if (disguiseClicks === 1) loadRunner().catch(() => {});

    if (disguiseClicks < 6) {
      const [text, tone] = DISGUISE_MESSAGES[disguiseClicks - 1];
      agreeFeedback.textContent = text;
      agreeFeedback.className = tone ? `agree-feedback ${tone}` : 'agree-feedback';
      clickCounter.textContent = '';

      // Click 1 stays visually authentic (no tilt, no shudder, no audio)
      if (disguiseClicks === 1) return;

      setStageClass(disguiseClicks);
      sound.playDisguiseClick(disguiseClicks);
      legalSheet.classList.remove('is-shuddering');
      void legalSheet.offsetWidth;
      legalSheet.classList.add('is-shuddering');
      const nudgeX = disguiseClicks === 2 ? -10 : disguiseClicks === 3 ? 12 : disguiseClicks === 4 ? -8 : 0;
      agreeBtn.style.transform = nudgeX ? `translateX(${nudgeX}px)` : '';
      return;
    }

    // Click 6: Lazy-init Three.js runner (guarded against double-init) + ~70° forward pitch
    setStageClass(6);
    awakening = true;
    const seq = ++awakenSeq;
    sound.playAwaken();
    notifyHub('discover');
    agreeBtn.style.transform = '';
    agreeFeedback.textContent = '';
    agreeFeedback.className = 'agree-feedback';
    clickCounter.textContent = '';
    appEl.classList.add('is-awakening');

    try {
      const { TosRunnerGame } = await loadRunner();
      if (seq !== awakenSeq) return;
      if (!game) {
        game = new TosRunnerGame(canvas, sound, {
          onHudUpdate: updateHud,
          onToast: showToast,
          onControlsLearned: hideControlsHint,
          onGameOver: openGameOver,
          onClear: () => notifyHub('clear')
        });
      }
      game.awakenFromDisguise();
      setTimeout(() => {
        if (seq !== awakenSeq) return;
        appEl.classList.remove('is-awakening');
        appEl.classList.add('is-playing');
        hudEl.setAttribute('aria-hidden', 'false');
        showControlsHint();
      }, 520);
    } finally {
      awakening = false;
    }
  }

  // Strictly require clicking the agree button itself (not reading/clicking the legal text)
  agreeBtn.addEventListener('click', (e) => { e.stopPropagation(); triggerDisguiseClick(); });

  const togglePause = () => {
    if (!game) return;
    if (game.state === 'playing') {
      game.pause();
      pauseSub.textContent = `当前进度 ${formatClause(game.clauseInt)}`;
      pauseOverlay.hidden = false;
      btnPauseLabel.textContent = 'RESUME';
      btnResume.focus();
    } else if (game.state === 'paused') {
      pauseOverlay.hidden = true;
      btnPauseLabel.textContent = 'PAUSE';
      game.resume();
    }
  };

  const restartRun = () => {
    if (!game) return;
    if (gameoverDialog.open) gameoverDialog.close();
    pauseOverlay.hidden = true;
    btnPauseLabel.textContent = 'PAUSE';
    lastClause = -1;
    lastSmashed = -1;
    lastCleared = false;
    hudBadge.textContent = '阅读中';
    hudBadge.classList.remove('is-cleared');
    miniLeft.textContent = '001';
    miniRight.textContent = '999';
    miniFill.classList.remove('is-cleared');
    miniFill.style.width = '0%';
    game.startFreshRun();
    showControlsHint();
  };

  const backToDisguise = () => {
    awakenSeq++;
    if (gameoverDialog.open) gameoverDialog.close();
    pauseOverlay.hidden = true;
    hideControlsHint();
    btnPauseLabel.textContent = 'PAUSE';
    disguiseClicks = 0;
    setStageClass(0);
    legalSheet.classList.remove('is-shuddering');
    agreeBtn.style.transform = '';
    agreeFeedback.textContent = '提示：请完整阅读上述条款后再点击确认。';
    agreeFeedback.className = 'agree-feedback';
    clickCounter.textContent = '';
    appEl.classList.remove('is-playing', 'is-awakening');
    hudEl.setAttribute('aria-hidden', 'true');
    game?.returnToDisguise();
  };

  btnMute.addEventListener('click', () => { sound.toggleMute(); syncMuteUi(); btnMute.blur(); });
  btnPause.addEventListener('click', () => { togglePause(); btnPause.blur(); });
  btnRestart.addEventListener('click', () => {
    if (game && ['playing', 'paused', 'gameover'].includes(game.state)) restartRun();
    btnRestart.blur();
  });
  btnResume.addEventListener('click', togglePause);
  btnPauseRestart.addEventListener('click', restartRun);
  btnPauseDisguise.addEventListener('click', backToDisguise);
  btnRetry.addEventListener('click', restartRun);
  gameoverDialog.addEventListener('cancel', (e) => { e.preventDefault(); restartRun(); });

  window.addEventListener('keydown', (e) => {
    const st = getState();
    if (st === 'disguise') return;
    if (e.code === 'KeyM') { sound.toggleMute(); syncMuteUi(); return; }
    if ((e.code === 'KeyP' || e.code === 'Escape') && (st === 'playing' || st === 'paused')) {
      e.preventDefault();
      togglePause();
    } else if (e.code === 'KeyR' && (st === 'playing' || st === 'paused' || st === 'gameover')) {
      e.preventDefault();
      restartRun();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game?.state === 'playing') togglePause();
  });
}

boot();
