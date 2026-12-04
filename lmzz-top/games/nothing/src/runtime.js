import * as THREE from 'three';
import { createLoop, damp, watchReducedMotion } from '../../../src/shared/core.js';
import { guardWebGLContext, isMobileViewport } from '../../../src/shared/three-kit.js';
import { VfxSystem } from './vfx.js';
import { Chapter1 } from './chapters/chapter1.js';
import { Chapter2 } from './chapters/chapter2.js';
import { Chapter3 } from './chapters/chapter3.js';
import { Chapter4 } from './chapters/chapter4.js';
import { Chapter5Cables } from './chapters/chapter5_cables.js';
import { Chapter6Slider } from './chapters/chapter6_slider.js';
import { Chapter7Seesaw } from './chapters/chapter7_seesaw.js';
import { Chapter5 as Chapter8Domain } from './chapters/chapter5.js';

const CHAPTERS = [
  Chapter1, Chapter2, Chapter3, Chapter4,
  Chapter5Cables, Chapter6Slider, Chapter7Seesaw, Chapter8Domain
];

class NothingRuntime {
  constructor(opts) {
    this.sound = opts.sound;
    this.notifyHub = opts.notifyHub;
    this.narrate = opts.narrate;
    this.hideNarrator = opts.hideNarrator;

    const $ = (id) => document.getElementById(id);
    this.stageEl = $('stage');
    this.introLayer = $('intro-layer');
    this.hudEl = $('hud');
    this.finaleDialog = $('finale-dialog');
    this.finaleRankEl = $('finale-rank');
    this.statTimeEl = $('stat-time');
    this.statClicksEl = $('stat-clicks');
    this.statStagesEl = $('stat-stages');
    this.restartBtn = $('restart-btn');

    this.reducedMotion = watchReducedMotion((v) => { this.reducedMotion = v; });
    this.currentChapterId = 1;
    this.activeChapter = null;
    this.runStartTime = opts.runStartTime ?? null;
    this.totalClicks = opts.totalClicks ?? 0;

    this.camTargetPos = new THREE.Vector3(0, 12, 0.01);
    this.camTargetLook = new THREE.Vector3(0, 0, 0);
    this.camCurrentLook = new THREE.Vector3(0, 0, 0);
    this._ndc = new THREE.Vector2();
    this.shakeIntensity = 0;

    this._initThree();
    this._initEvents();

    this.loop = createLoop(
      (dt, elapsed) => this._tick(dt, elapsed),
      { onVisible: () => { if (!this.finaleDialog.open) this.loop.start(); } }
    );

    if (opts.finale) {
      this.loadChapter(CHAPTERS.length, { skipIntro: true });
      this.runStartTime = performance.now() - 84200;
      this.totalClicks = 52;
      this._openFinale();
    } else {
      this.loadChapter(opts.startChapter || 1, { skipIntro: Boolean(opts.skipIntro), extrude: Boolean(opts.extrude) });
      this.loop.start();
    }
  }

  _initThree() {
    const w = window.innerWidth, h = Math.max(window.innerHeight, 1);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    this.camera.position.copy(this.camTargetPos);
    this.camera.lookAt(this.camCurrentLook);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.75 : 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.stageEl.appendChild(this.renderer.domElement);

    guardWebGLContext(
      this.renderer.domElement,
      () => this.loop?.stop(),
      () => { if (!this.finaleDialog.open) this.loop?.start(); }
    );

    const mapRes = isMobileViewport() ? 1024 : 1536;
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(5.5, 13.5, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(mapRes, mapRes);
    Object.assign(keyLight.shadow.camera, { near: 2, far: 35, left: -8.5, right: 8.5, top: 8.5, bottom: -8.5 });
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;

    const fill = new THREE.DirectionalLight(0xeef2ff, 0.45);
    fill.position.set(-7, 6, -4);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xf3f4f6, 1.35), keyLight, fill);

    const floorGeo = new THREE.PlaneGeometry(40, 40);
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ color: 0x111111, opacity: 0.13 }));
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);
    this.vfx = new VfxSystem(this.scene);
  }

  _initEvents() {
    const canvas = this.renderer.domElement;
    const toNdc = (ev) => {
      const r = canvas.getBoundingClientRect();
      return this._ndc.set(
        ((ev.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1,
        -((ev.clientY - r.top) / Math.max(r.height, 1)) * 2 + 1
      );
    };

    canvas.addEventListener('pointerdown', (ev) => {
      this.sound.unlock();
      try { canvas.setPointerCapture?.(ev.pointerId); } catch {}
      this.activeChapter?.onPointerDown?.(ev, toNdc(ev));
    });
    canvas.addEventListener('pointermove', (ev) => this.activeChapter?.onPointerMove?.(ev, toNdc(ev)));
    const onUp = (ev) => {
      try { canvas.releasePointerCapture?.(ev.pointerId); } catch {}
      this.activeChapter?.onPointerUp?.(ev, toNdc(ev));
    };
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    window.addEventListener('resize', () => {
      const w = window.innerWidth, h = Math.max(window.innerHeight, 1);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.activeChapter?.onResize?.(this.camera.aspect);
      this.renderer.render(this.scene, this.camera);
    });

    this.restartBtn.addEventListener('click', () => {
      if (this.finaleDialog.open) this.finaleDialog.close();
      this.sound.unlock();
      this.sound.tap();
      this.runStartTime = performance.now();
      this.totalClicks = 0;
      this.loadChapter(1, { skipIntro: true });
      this.loop.start();
    });

    this.finaleDialog.addEventListener('click', (ev) => {
      if (ev.target === this.finaleDialog) this.finaleDialog.close();
    });
    this.finaleDialog.addEventListener('close', () => this.loop.start());
  }

  _buildContext() {
    const self = this;
    return {
      scene: this.scene, camera: this.camera, renderer: this.renderer,
      rootGroup: this.rootGroup, vfx: this.vfx, sound: this.sound,
      get aspect() { return self.camera.aspect; },
      get reducedMotion() { return self.reducedMotion; },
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
      showHud: () => { this.hudEl.classList.remove('hidden'); this.notifyHub('discover'); },
      narrate: this.narrate,
      hideNarrator: this.hideNarrator,
      showHint: () => {},
      hideHint: () => {},
      setCameraTarget: (pos, lookAt, instant = false) => {
        this.camTargetPos.copy(pos);
        this.camTargetLook.copy(lookAt);
        if (instant || this.reducedMotion) {
          this.camera.position.copy(pos);
          this.camCurrentLook.copy(lookAt);
          this.camera.lookAt(this.camCurrentLook);
        }
      },
      addShake: (amt) => { if (!this.reducedMotion) this.shakeIntensity = Math.min(0.4, this.shakeIntensity + amt); },
      setCursor: (c) => { this.renderer.domElement.style.cursor = c; },
      recordClick: () => { if (this.runStartTime === null) this.runStartTime = performance.now(); this.totalClicks += 1; },
      completeChapter: () => {
        if (this.currentChapterId < CHAPTERS.length) this.loadChapter(this.currentChapterId + 1, { skipIntro: true });
        else this._openFinale();
      }
    };
  }

  loadChapter(chapterId, options = {}) {
    if (this.activeChapter) { this.activeChapter.dispose(); this.activeChapter = null; }
    this.vfx.clear();
    const idx = Math.max(0, Math.min(CHAPTERS.length - 1, chapterId - 1));
    this.currentChapterId = idx + 1;

    if (options.skipIntro) {
      this.introLayer.classList.add('is-gone');
      this.hudEl.classList.remove('hidden');
      this.notifyHub('discover');
      if (this.runStartTime === null) this.runStartTime = performance.now();
    }
    this.activeChapter = new CHAPTERS[idx](this._buildContext());
    this.activeChapter.enter(options);
  }

  _openFinale() {
    this.notifyHub('clear');
    const ms = this.runStartTime ? performance.now() - this.runStartTime : 0;
    const totalSec = Math.max(0, ms / 1000);
    const mins = Math.floor(totalSec / 60), secs = Math.floor(totalSec % 60);
    const tenths = Math.floor((totalSec - Math.floor(totalSec)) * 10);
    this.statTimeEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
    this.statClicksEl.textContent = `${this.totalClicks} 次`;
    this.statStagesEl.textContent = `${CHAPTERS.length} / ${CHAPTERS.length}`;
    this.finaleRankEl.textContent =
      totalSec > 0 && totalSec < 65 ? '「空白页速通大师」'
        : this.totalClicks >= 85 ? '「铁头功拆迁王」'
          : this.totalClicks > 0 && this.totalClicks <= 45 ? '「冷静的优雅破壁者」'
            : '「空白页拆迁办主任」';

    this.renderer.render(this.scene, this.camera);
    this.loop.stop();
    if (!this.finaleDialog.open) {
      this.finaleDialog.showModal ? this.finaleDialog.showModal() : this.finaleDialog.setAttribute('open', '');
    }
  }

  _tick(dt, elapsed) {
    this.activeChapter?.update?.(dt, elapsed);
    this.vfx.update(dt);

    const lam = this.reducedMotion ? 30 : 6.5;
    this.camera.position.x = damp(this.camera.position.x, this.camTargetPos.x, lam, dt);
    this.camera.position.y = damp(this.camera.position.y, this.camTargetPos.y, lam, dt);
    this.camera.position.z = damp(this.camera.position.z, this.camTargetPos.z, lam, dt);
    this.camCurrentLook.x = damp(this.camCurrentLook.x, this.camTargetLook.x, lam, dt);
    this.camCurrentLook.y = damp(this.camCurrentLook.y, this.camTargetLook.y, lam, dt);
    this.camCurrentLook.z = damp(this.camCurrentLook.z, this.camTargetLook.z, lam, dt);

    let sx = 0, sy = 0;
    if (this.shakeIntensity > 0.001 && !this.reducedMotion) {
      sx = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      sy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity = damp(this.shakeIntensity, 0, 14, dt);
    } else this.shakeIntensity = 0;

    this.camera.position.x += sx;
    this.camera.position.y += sy;
    this.camera.lookAt(this.camCurrentLook);
    this.renderer.render(this.scene, this.camera);
    this.camera.position.x -= sx;
    this.camera.position.y -= sy;
  }
}

export function mountNothingRuntime(opts) {
  return new NothingRuntime(opts);
}
