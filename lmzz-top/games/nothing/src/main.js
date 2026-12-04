import '../../../src/shared/base.css';
import './style.css';
import { createHubNotifier, createLazyLoader } from '../../../src/shared/core.js';
import { SoundEngine } from './audio.js';

/**
 * Zero-Three.js entry shell for games/nothing.
 * Paints the authentic 2D disguise instantly with 0% idle rAF,
 * silently preloads ./runtime.js on Click 1, and awakens 3D on Click 7
 * (or immediately if ?ch=1..8 or ?finale=1 is present in the URL).
 */
const introLayer = document.getElementById('intro-layer');
const introBtn = document.getElementById('intro-line');
const muteBtn = document.getElementById('mute-btn');
const narratorToast = document.getElementById('narrator-toast');

const sound = new SoundEngine();
const notifyHub = createHubNotifier('nothing');
const loadRuntime = createLazyLoader(() => import('./runtime.js'));

let narratorTimer = null;
let runtimeMounted = false;
let introClicks = 0;
let runStartTime = null;

function syncMuteUi() {
  const m = sound.isMuted();
  muteBtn.setAttribute('aria-pressed', String(m));
  muteBtn.textContent = m ? '静' : '声';
}
syncMuteUi();

const toggleMute = () => { sound.toggleMute(); syncMuteUi(); };
muteBtn.addEventListener('click', toggleMute);
window.addEventListener('keydown', (e) => {
  if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'm' || e.key === 'M')) toggleMute();
});

function narrate(text, duration = 0) {
  clearTimeout(narratorTimer);
  narratorTimer = null;
  narratorToast.textContent = text;
  narratorToast.classList.remove('hidden', 'is-pop');
  void narratorToast.offsetWidth;
  narratorToast.classList.add('is-pop');
  if (duration > 0) narratorTimer = setTimeout(() => narratorToast.classList.add('hidden'), duration);
}

function hideNarrator() {
  clearTimeout(narratorTimer);
  narratorTimer = null;
  narratorToast.classList.add('hidden');
}

function mount3D(opts) {
  if (runtimeMounted) return;
  runtimeMounted = true;
  loadRuntime()
    .then(({ mountNothingRuntime }) => {
      mountNothingRuntime({ sound, notifyHub, narrate, hideNarrator, ...opts });
    })
    .catch((err) => {
      runtimeMounted = false;
      console.error('Failed to load 3D runtime', err);
    });
}

// 7-click gaslighting script for the pure 2D intro
const INTRO_STEPS = [
  ['shake-1', '', ''],
  ['shake-1', '', '这里真的什么都没有。'],
  ['shake-1', 'translateX(-10px)', '请不要再点了，谢谢。'],
  ['shake-2', 'translateX(12px) rotate(0.6deg)', '你不会以为这里藏了小游戏吧？'],
  ['shake-2', 'translate(-8px, -6px) rotate(-1.2deg)', '……真没有。快把标签页关掉。'],
  ['shake-2', 'translate(10px, 5px) rotate(1.6deg)', '警告：再点最后一下我就要把字搬走了！']
];

function onIntroClick() {
  if (runtimeMounted) return;
  sound.unlock();
  if (runStartTime === null) runStartTime = performance.now();
  // Silently preload Three.js runtime on Click 1 so Click 7 awakens seamlessly!
  loadRuntime().catch(() => {});

  introClicks += 1;
  introBtn.classList.remove('shake-1', 'shake-2');
  void introBtn.offsetWidth;

  if (introClicks <= INTRO_STEPS.length) {
    const [shake, transform, line] = INTRO_STEPS[introClicks - 1];
    introClicks === 1 ? sound.tap() : sound.snark();
    introBtn.classList.add(shake);
    if (transform) introBtn.style.transform = transform;
    if (line) narrate(line);
    return;
  }

  // Click 7: awaken 3D engine and extrude the sentence block!
  introBtn.style.transform = '';
  introLayer.removeEventListener('click', onIntroClick);
  sound.extrude();
  narrate('行！你逼我的，我把字搬走！');
  mount3D({ startChapter: 1, extrude: true, runStartTime, totalClicks: introClicks });
}

// URL preview parameters (?ch=1..8 or ?finale=1) skip intro immediately
const params = new URLSearchParams(window.location.search);
const reqCh = Number(params.get('ch'));
if (params.get('finale') === '1') {
  introLayer.classList.add('is-gone');
  mount3D({ finale: true });
} else if (reqCh >= 1 && reqCh <= 8) {
  introLayer.classList.add('is-gone');
  mount3D({ startChapter: reqCh, skipIntro: true });
} else {
  introLayer.addEventListener('click', onIntroClick);
}
