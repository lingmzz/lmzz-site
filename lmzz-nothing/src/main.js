import * as THREE from 'three';
import { SoundEngine } from './audio.js';
import { VfxSystem } from './vfx.js';
import { damp } from './utils.js';
import { Chapter1 } from './chapters/chapter1.js';
import { Chapter2 } from './chapters/chapter2.js';
import { Chapter3 } from './chapters/chapter3.js';
import { Chapter4 } from './chapters/chapter4.js';
import { Chapter5Cables } from './chapters/chapter5_cables.js';
import { Chapter6Slider } from './chapters/chapter6_slider.js';
import { Chapter7Seesaw } from './chapters/chapter7_seesaw.js';
import { Chapter5 as Chapter8Domain } from './chapters/chapter5.js';

const CHAPTER_META = [
  { id: 1, title: '01 · 别碰字', Ctor: Chapter1 },
  { id: 2, title: '02 · 弹射句号', Ctor: Chapter2 },
  { id: 3, title: '03 · 翻到网页背面', Ctor: Chapter3 },
  { id: 4, title: '04 · 拆掉假弹窗', Ctor: Chapter4 },
  { id: 5, title: '05 · 拔掉报错电缆', Ctor: Chapter5Cables },
  { id: 6, title: '06 · 放大微观按钮', Ctor: Chapter6Slider },
  { id: 7, title: '07 · 压垮拒绝访问', Ctor: Chapter7Seesaw },
  { id: 8, title: '08 · 拼回 lmzz.top', Ctor: Chapter8Domain },
];

class NothingGame {
  constructor() {
    // DOM elements
    this.stageEl = document.getElementById('stage');
    this.introLayer = document.getElementById('intro-layer');
    this.introButton = document.getElementById('intro-line');
    this.hudEl = document.getElementById('hud');
    this.muteBtn = document.getElementById('mute-btn');
    this.narratorToast = document.getElementById('narrator-toast');
    this.finaleDialog = document.getElementById('finale-dialog');
    this.finaleRankEl = document.getElementById('finale-rank');
    this.statTimeEl = document.getElementById('stat-time');
    this.statClicksEl = document.getElementById('stat-clicks');
    this.statStagesEl = document.getElementById('stat-stages');
    this.restartBtn = document.getElementById('restart-btn');

    // Reduced motion media query
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = this.reducedMotionQuery.matches;
    if (this.reducedMotionQuery.addEventListener) {
      this.reducedMotionQuery.addEventListener('change', (e) => {
        this.reducedMotion = e.matches;
      });
    }

    // Core systems
    this.sound = new SoundEngine();
    this.completedChapters = new Set();
    this.currentChapterId = 1;
    this.activeChapter = null;

    // Run stats
    this.runStartTime = null;
    this.totalClicks = 0;

    // Camera smooth state
    this.camTargetPos = new THREE.Vector3(0, 12, 0.01);
    this.camTargetLook = new THREE.Vector3(0, 0, 0);
    this.camCurrentLook = new THREE.Vector3(0, 0, 0);
    this.shakeIntensity = 0;

    // Narrator auto-hide timer
    this._narratorTimer = null;

    this._initThree();
    this._initEvents();

    // Support optional URL preview parameters (?ch=5..8 or ?finale=1) without exposing UI clutter
    const params = new URLSearchParams(window.location.search);
    const reqCh = Number(params.get('ch'));
    if (params.get('finale') === '1') {
      this.loadChapter(CHAPTER_META.length, { skipIntro: true });
      this.runStartTime = performance.now() - 84200;
      this.totalClicks = 52;
      this._openFinale();
    } else if (reqCh >= 1 && reqCh <= CHAPTER_META.length) {
      this.loadChapter(reqCh, { skipIntro: true });
    } else {
      // Start at Chapter 1 authentic 2D disguise
      this.loadChapter(1, { skipIntro: false });
    }

    // Start loop
    this._clock = new THREE.Clock();
    this._tick = this._tick.bind(this);
    requestAnimationFrame(this._tick);
  }

  _initThree() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);

    this.camera = new THREE.PerspectiveCamera(42, w / Math.max(h, 1), 0.1, 100);
    this.camera.position.copy(this.camTargetPos);
    this.camera.lookAt(this.camCurrentLook);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.stageEl.appendChild(this.renderer.domElement);

    // Gallery-white architectural lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xf3f4f6, 1.35);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(5.5, 13.5, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 35;
    const shadowBound = 8.5;
    keyLight.shadow.camera.left = -shadowBound;
    keyLight.shadow.camera.right = shadowBound;
    keyLight.shadow.camera.top = shadowBound;
    keyLight.shadow.camera.bottom = -shadowBound;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xeef2ff, 0.45);
    fillLight.position.set(-7, 6, -4);
    this.scene.add(fillLight);

    // Pure white architectural shadow-catching floor
    const floorGeo = new THREE.PlaneGeometry(40, 40);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.ShadowMaterial({
      color: 0x111111,
      opacity: 0.13,
    });
    this.shadowFloor = new THREE.Mesh(floorGeo, floorMat);
    this.shadowFloor.position.y = 0;
    this.shadowFloor.receiveShadow = true;
    this.scene.add(this.shadowFloor);

    // Root containers
    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);
    this.vfx = new VfxSystem(this.scene);
  }

  _initEvents() {
    const canvas = this.renderer.domElement;

    const toNdc = (ev) => {
      const rect = canvas.getBoundingClientRect();
      return new THREE.Vector2(
        ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1,
        -((ev.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1
      );
    };

    canvas.addEventListener('pointerdown', (ev) => {
      this.sound.unlock();
      if (canvas.setPointerCapture) {
        try {
          canvas.setPointerCapture(ev.pointerId);
        } catch {
          // Ignore capture failures on synthetic events
        }
      }
      if (this.activeChapter && this.activeChapter.onPointerDown) {
        this.activeChapter.onPointerDown(ev, toNdc(ev));
      }
    });

    canvas.addEventListener('pointermove', (ev) => {
      if (this.activeChapter && this.activeChapter.onPointerMove) {
        this.activeChapter.onPointerMove(ev, toNdc(ev));
      }
    });

    const handleUp = (ev) => {
      if (canvas.releasePointerCapture) {
        try {
          canvas.releasePointerCapture(ev.pointerId);
        } catch {
          // Ignore if not captured
        }
      }
      if (this.activeChapter && this.activeChapter.onPointerUp) {
        this.activeChapter.onPointerUp(ev, toNdc(ev));
      }
    };
    canvas.addEventListener('pointerup', handleUp);
    canvas.addEventListener('pointercancel', handleUp);

    // Resize
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = Math.max(window.innerHeight, 1);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.activeChapter && this.activeChapter.onResize) {
        this.activeChapter.onResize(this.camera.aspect);
      }
    });

    // Mute toggle
    this.muteBtn.addEventListener('click', () => {
      const muted = this.sound.toggleMute();
      this.muteBtn.setAttribute('aria-pressed', String(muted));
      this.muteBtn.textContent = muted ? '静' : '声';
    });

    // Keyboard mute shortcut only (no distracting chapter jump buttons)
    window.addEventListener('keydown', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === 'm' || ev.key === 'M') {
        const muted = this.sound.toggleMute();
        this.muteBtn.setAttribute('aria-pressed', String(muted));
        this.muteBtn.textContent = muted ? '静' : '声';
      }
    });

    // Primary CTA: "重新开始"
    this.restartBtn.addEventListener('click', () => {
      if (this.finaleDialog.open) this.finaleDialog.close();
      this.sound.unlock();
      this.sound.tap();
      this.runStartTime = performance.now();
      this.totalClicks = 0;
      this.completedChapters.clear();
      this.loadChapter(1, { skipIntro: true });
    });

    // Backdrop click closes finale dialog cleanly
    this.finaleDialog.addEventListener('click', (ev) => {
      if (ev.target === this.finaleDialog) {
        this.finaleDialog.close();
      }
    });
  }

  _buildChapterContext() {
    const self = this;
    return {
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      rootGroup: this.rootGroup,
      vfx: this.vfx,
      sound: this.sound,
      introLayer: this.introLayer,
      introButton: this.introButton,
      get aspect() {
        return self.camera.aspect;
      },
      get reducedMotion() {
        return self.reducedMotion;
      },
      showIntroLayer: () => {
        this.introLayer.classList.remove('is-gone');
      },
      hideIntroLayer: (instant = false) => {
        if (instant) {
          this.introLayer.style.transition = 'none';
          this.introLayer.classList.add('is-gone');
          void this.introLayer.offsetWidth;
          this.introLayer.style.transition = '';
        } else {
          this.introLayer.classList.add('is-gone');
        }
      },
      showHud: () => {
        this.hudEl.classList.remove('hidden');
      },
      hideHud: () => {
        this.hudEl.classList.add('hidden');
      },
      narrate: (text, duration = 0) => this.narrate(text, duration),
      hideNarrator: () => this.hideNarrator(),
      showHint: (text) => this.showHint(text),
      hideHint: () => this.hideHint(),
      setCameraTarget: (pos, lookAt, instant = false) => {
        this.camTargetPos.copy(pos);
        this.camTargetLook.copy(lookAt);
        if (instant || this.reducedMotion) {
          this.camera.position.copy(pos);
          this.camCurrentLook.copy(lookAt);
          this.camera.lookAt(this.camCurrentLook);
        }
      },
      addShake: (amount) => {
        if (!this.reducedMotion) {
          this.shakeIntensity = Math.min(0.4, this.shakeIntensity + amount);
        }
      },
      setCursor: (cursor) => {
        this.renderer.domElement.style.cursor = cursor;
      },
      recordClick: () => {
        if (this.runStartTime === null) {
          this.runStartTime = performance.now();
        }
        this.totalClicks += 1;
      },
      completeChapter: () => this._onChapterComplete(),
    };
  }

  loadChapter(chapterId, options = {}) {
    if (this.activeChapter) {
      this.activeChapter.dispose();
      this.activeChapter = null;
    }
    this.vfx.clear();
    this.hideHint();

    const meta = CHAPTER_META.find((m) => m.id === chapterId) || CHAPTER_META[0];
    this.currentChapterId = meta.id;

    if (options.skipIntro) {
      this.introLayer.classList.add('is-gone');
      this.hudEl.classList.remove('hidden');
      if (this.runStartTime === null) {
        this.runStartTime = performance.now();
      }
    }

    this.activeChapter = new meta.Ctor(this._buildChapterContext());
    this.activeChapter.enter(options);
  }

  _onChapterComplete() {
    this.completedChapters.add(this.currentChapterId);

    if (this.currentChapterId < CHAPTER_META.length) {
      this.loadChapter(this.currentChapterId + 1, { skipIntro: true });
    } else {
      this._openFinale();
    }
  }

  narrate(text, duration = 0) {
    if (this._narratorTimer) {
      clearTimeout(this._narratorTimer);
      this._narratorTimer = null;
    }
    this.narratorToast.textContent = text;
    this.narratorToast.classList.remove('hidden', 'is-pop');
    void this.narratorToast.offsetWidth;
    this.narratorToast.classList.add('is-pop');
    if (duration > 0) {
      this._narratorTimer = setTimeout(() => {
        this.narratorToast.classList.add('hidden');
      }, duration);
    }
  }

  hideNarrator() {
    if (this._narratorTimer) {
      clearTimeout(this._narratorTimer);
      this._narratorTimer = null;
    }
    this.narratorToast.classList.add('hidden');
  }

  showHint() {
    // Hints intentionally disabled for pure discovery
  }

  hideHint() {}

  _formatTime(ms) {
    const totalSec = Math.max(0, ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const tenths = Math.floor((totalSec - Math.floor(totalSec)) * 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }

  _pickRankTitle(elapsedMs, clicks) {
    const sec = elapsedMs / 1000;
    if (sec > 0 && sec < 65) return '「空白页速通大师」';
    if (clicks >= 85) return '「铁头功拆迁王」';
    if (clicks > 0 && clicks <= 45) return '「冷静的优雅破壁者」';
    return '「空白页拆迁办主任」';
  }

  _openFinale() {
    const elapsedMs = this.runStartTime ? performance.now() - this.runStartTime : 0;
    this.statTimeEl.textContent = this._formatTime(elapsedMs);
    this.statClicksEl.textContent = `${this.totalClicks} 次`;
    this.statStagesEl.textContent = `${CHAPTER_META.length} / ${CHAPTER_META.length}`;
    this.finaleRankEl.textContent = this._pickRankTitle(elapsedMs, this.totalClicks);

    if (!this.finaleDialog.open) {
      if (typeof this.finaleDialog.showModal === 'function') {
        this.finaleDialog.showModal();
      } else {
        this.finaleDialog.setAttribute('open', '');
      }
    }
  }

  _tick() {
    requestAnimationFrame(this._tick);
    const dt = Math.min(this._clock.getDelta(), 0.05);
    const elapsed = this._clock.elapsedTime;

    if (this.activeChapter && this.activeChapter.update) {
      this.activeChapter.update(dt, elapsed);
    }

    this.vfx.update(dt);

    // Smooth camera interpolation + micro-shake
    const camLambda = this.reducedMotion ? 30 : 6.5;
    this.camera.position.x = damp(this.camera.position.x, this.camTargetPos.x, camLambda, dt);
    this.camera.position.y = damp(this.camera.position.y, this.camTargetPos.y, camLambda, dt);
    this.camera.position.z = damp(this.camera.position.z, this.camTargetPos.z, camLambda, dt);

    this.camCurrentLook.x = damp(this.camCurrentLook.x, this.camTargetLook.x, camLambda, dt);
    this.camCurrentLook.y = damp(this.camCurrentLook.y, this.camTargetLook.y, camLambda, dt);
    this.camCurrentLook.z = damp(this.camCurrentLook.z, this.camTargetLook.z, camLambda, dt);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.001 && !this.reducedMotion) {
      shakeX = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity = damp(this.shakeIntensity, 0, 14, dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY;
    this.camera.lookAt(this.camCurrentLook);
    this.renderer.render(this.scene, this.camera);
    this.camera.position.x -= shakeX;
    this.camera.position.y -= shakeY;
  }
}

new NothingGame();
