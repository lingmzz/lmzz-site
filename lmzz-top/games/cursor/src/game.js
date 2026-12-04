import * as THREE from 'three';
import { clamp, lerp, easeOutCubic, store, createHubNotifier, watchReducedMotion, createLoop } from '../../../src/shared/core.js';
import { isMobileViewport, guardWebGLContext, disposeTree } from '../../../src/shared/three-kit.js';
import {
  COLORS, createArenaRails, createButtonMesh, createHandMesh,
  createMarqueeMesh, createModalMesh, createPlayerCursorMesh, createWarningMesh
} from './meshes.js';
import { createFloorPlateTexture, getButtonLabel, getModalTitle } from './textures.js';
import { EffectsManager } from './particles.js';

const BEST_SCORE_KEY = 'lmzz_cursor_best_v1';
const notifyHub = createHubNotifier('cursor');

const WAVE_MSG = {
  1: 'WAVE 1 · 黑手靠近中 — 诱导它们互撞！',
  2: 'WAVE 2 · 冲锋假按钮 [ 确定 ] 来袭',
  3: 'WAVE 3 · 桌面拖拽选框陷阱启动',
  4: 'WAVE 4 · ⚠ 吸附磁铁弹窗上线'
};

const CAPTURE_MSG = {
  hand: '光标被「黑手追踪者」直接拎走了。',
  button: '光标被失控的「冲锋假按钮」精准撞飞。',
  modal: '光标被「⚠ 吸附弹窗」强行吸进了条款里。',
  marquee: '光标被「桌面拖拽选框」框选并按下了 Delete。'
};

export class CursorGame {
  constructor({ canvas, ui, sound, onReturnToBlank }) {
    this.canvas = canvas;
    this.ui = ui;
    this.sound = sound;
    this.onReturnToBlank = onReturnToBlank;

    this.reducedMotion = watchReducedMotion((m) => {
      this.reducedMotion = m;
      this.targetTilt = THREE.MathUtils.degToRad(m ? 8 : 16);
      this.effects.setReducedMotion(m);
    });

    this.phase = 'blank';
    this.time = 0;
    this.bestScore = Math.floor(store.getNum(BEST_SCORE_KEY, 0));
    this.maxHp = 3;
    this.awakenProgress = 0;
    this.cameraTilt = 0;
    this.targetTilt = THREE.MathUtils.degToRad(this.reducedMotion ? 8 : 16);
    this.camDist = 18;
    this.arenaHalfW = 9.5;
    this.arenaHalfH = 5.6;
    this.arenaScale = 1;

    this.raycaster = new THREE.Raycaster();
    this.arenaPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.pointerNDC = new THREE.Vector2();
    this.pointerHasMoved = false;
    this.pointerType = 'mouse';
    this.pointerTarget = new THREE.Vector2();
    this._hitPoint = new THREE.Vector3();
    this._projVec = new THREE.Vector3();

    this.activeTouchId = null;
    this.touchStartX = this.touchStartY = this.touchStartTime = 0;
    this.touchMoved = false;

    this.player = {
      x: 0, y: 0, vx: 0, vy: 0, headingX: 0, headingY: 1, radius: 0.34,
      dashCooldown: 1.8, dashReadyIn: 0, dashDuration: 0.22, dashTimer: 0,
      dashVx: 0, dashVy: 0, dashGhostAccum: 0, invulnTimer: 0
    };

    this.hunters = [];
    this.warnings = [];
    this.marquees = [];
    this.buttonLabelIdx = 0;
    this.modalTitleIdx = 0;
    this.nextEntityId = 1;
    this.hintDismissed = false;
    this.hintTimer = 0;

    this._resetRunState();
    this._initScene();
    this._bindEvents();
    this._handleResize();
    this._syncHUD(true);

    // Zero idle rAF: loop only runs when awakened/playing/dying/settling
    this.loop = createLoop((dt) => this._tick(dt), {
      onHidden: () => {
        if (this.phase === 'playing' || this.phase === 'awakening') this.pause();
      }
    });
    this._unguardContext = guardWebGLContext(
      canvas,
      () => {
        this.loop.stop();
        if (this.phase === 'playing' || this.phase === 'awakening') this.pause();
      },
      () => {
        this._handleResize();
        if (this.phase === 'playing' || this.phase === 'awakening' || this.phase === 'dying') this.loop.start();
        else if (this.phase !== 'blank') this.renderer.render(this.scene, this.camera);
      }
    );
  }

  _initScene() {
    const mobile = isMobileViewport();
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2));
    this.renderer.setClearColor(0xffffff, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 120);
    this.camera.position.set(0, 0, this.camDist);
    this.camera.lookAt(0, 0, 0);

    const mapRes = mobile ? 1024 : 1536;
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
    keyLight.position.set(5.5, 8.5, 17);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(mapRes, mapRes);
    Object.assign(keyLight.shadow.camera, { near: 2, far: 42, left: -16, right: 16, top: 16, bottom: -16 });
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.radius = 2.6;
    this.keyLight = keyLight;
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.85), new THREE.HemisphereLight(0xffffff, 0xeaeaea, 0.45), keyLight);

    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: 0x111111, opacity: 0.16 }));
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);

    this.floorPlateMat = new THREE.MeshBasicMaterial({ map: createFloorPlateTexture(), transparent: true, opacity: 0, depthWrite: false });
    this.floorPlate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.floorPlateMat);
    this.floorPlate.position.z = 0.005;
    this.scene.add(this.floorPlate);

    this.rails = createArenaRails();
    this.rails.position.z = -0.35;
    this.rails.visible = false;
    this.scene.add(this.rails);

    this.playerMesh = createPlayerCursorMesh();
    this.playerMesh.visible = false;
    this.scene.add(this.playerMesh);

    this.effects = new EffectsManager(this.scene, this.reducedMotion);
  }

  _bindEvents() {
    this._onResize = () => this._handleResize();
    window.addEventListener('resize', this._onResize);

    this._onPointerMove = (e) => {
      if (this.phase === 'blank') return;
      this.pointerType = e.pointerType || 'mouse';
      this._updatePointerFromClient(e.clientX, e.clientY);
      if (e.pointerType === 'touch' && this.activeTouchId === e.pointerId) {
        if ((e.clientX - this.touchStartX) ** 2 + (e.clientY - this.touchStartY) ** 2 > 324) this.touchMoved = true;
      }
    };

    this._onPointerDown = (e) => {
      if (this.phase !== 'playing' && this.phase !== 'awakening') return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      this.sound.unlock();
      this.pointerType = e.pointerType || 'mouse';
      this._updatePointerFromClient(e.clientX, e.clientY);
      if (e.pointerType === 'touch') {
        this.activeTouchId = e.pointerId;
        this.touchStartX = e.clientX; this.touchStartY = e.clientY;
        this.touchStartTime = performance.now(); this.touchMoved = false;
      } else {
        this.triggerDash();
      }
    };

    this._onPointerUp = (e) => {
      if (e.pointerType === 'touch' && this.activeTouchId === e.pointerId) {
        if (!this.touchMoved && performance.now() - this.touchStartTime < 240 && (this.phase === 'playing' || this.phase === 'awakening')) {
          this.triggerDash();
        }
        this.activeTouchId = null;
      }
    };

    this._onKeyDown = (e) => {
      if (this.phase === 'blank') return;
      const c = e.code;
      if (c === 'Space' && (this.phase === 'playing' || this.phase === 'awakening')) {
        e.preventDefault(); this.sound.unlock(); this.triggerDash();
      } else if (c === 'KeyP' || c === 'Escape') {
        if (this.phase === 'playing' || this.phase === 'awakening') { e.preventDefault(); this.pause(); }
        else if (this.phase === 'paused') { e.preventDefault(); this.resume(); }
      } else if (c === 'KeyR' || (c === 'Enter' && this.phase === 'gameover')) {
        e.preventDefault(); this.restartActive();
      }
    };

    this.canvas.addEventListener('pointermove', this._onPointerMove, { passive: true });
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp, { passive: true });
    window.addEventListener('keydown', this._onKeyDown);
  }

  _handleResize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), aspect = w / h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const isPortrait = aspect < 0.85;
    this.camDist = isPortrait ? 24.5 : 17.8;
    this._updateCameraTransform();

    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5) * this.camDist;
    const visW = visH * aspect;
    this.arenaHalfW = clamp(visW * 0.5 * (isPortrait ? 0.84 : 0.86), 4.4, 11.4);
    this.arenaHalfH = clamp(visH * 0.5 * (isPortrait ? 0.78 : 0.79), 4.4, 8.6);
    this.arenaScale = clamp(Math.min(this.arenaHalfW, this.arenaHalfH) / 5.8, 0.78, 1.15);

    this.rails.userData.resize(this.arenaHalfW, this.arenaHalfH);
    this.floorPlate.scale.set(this.arenaHalfW * 2, this.arenaHalfH * 2, 1);

    const sb = Math.max(this.arenaHalfW, this.arenaHalfH) + 3.5;
    Object.assign(this.keyLight.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb });
    this.keyLight.shadow.camera.updateProjectionMatrix();

    if (this.pointerHasMoved) this._raycastPointer();
    if (this.phase === 'paused' || this.phase === 'gameover') this.renderer.render(this.scene, this.camera);
  }

  _updatePointerFromClient(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.set(
      clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -1.1, 1.1),
      clamp(-((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1, -1.1, 1.1)
    );
    this.pointerHasMoved = true;
    this._raycastPointer();
  }

  _raycastPointer() {
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.arenaPlane, this._hitPoint)) return;
    const touchOff = this.pointerType === 'touch' ? 1.25 : 0;
    this.pointerTarget.set(
      clamp(this._hitPoint.x, -this.arenaHalfW + 0.44, this.arenaHalfW - 0.44),
      clamp(this._hitPoint.y + touchOff, -this.arenaHalfH + 0.44, this.arenaHalfH - 0.44)
    );
  }

  _updateCameraTransform() {
    const tilt = this.cameraTilt;
    let sx = 0, sy = 0;
    if (this.shakeAmount > 0.002 && !this.reducedMotion) {
      sx = (Math.random() - 0.5) * this.shakeAmount;
      sy = (Math.random() - 0.5) * this.shakeAmount;
    }
    const yBias = -0.35 * (tilt / Math.max(0.01, this.targetTilt));
    this.camera.position.set(sx, -Math.sin(tilt) * this.camDist + yBias + sy, Math.cos(tilt) * this.camDist);
    this.camera.lookAt(0, yBias, 0);
  }

  // ==================== Lifecycle ====================

  awaken(immediateClick = false, startClient = null) {
    if (this.phase !== 'blank') return;
    this.sound.unlock();
    this.sound.playAwaken();
    this.phase = 'awakening';
    this.awakenProgress = 0;
    this.cameraTilt = 0;
    this._updateCameraTransform();
    this._resetRunState();
    notifyHub('discover');

    if (startClient) {
      this.pointerType = startClient.pointerType || 'mouse';
      this._updatePointerFromClient(startClient.x, startClient.y);
      this.player.x = this.pointerTarget.x;
      this.player.y = this.pointerTarget.y;
    } else if (this.pointerHasMoved) {
      this._raycastPointer();
      this.player.x = this.pointerTarget.x;
      this.player.y = this.pointerTarget.y;
    } else {
      this.player.x = this.player.y = 0;
      this.pointerTarget.set(0, 0);
    }

    this.playerMesh.visible = true;
    this.playerMesh.position.set(this.player.x, this.player.y, 0.28);
    this.playerMesh.scale.set(0.2, 0.2, 0.2);
    this.rails.visible = true;
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.INK, 0.2, 1.9, 0.48, 0.55);

    this.ui.setPhase('awakening');
    this.ui.setCursorHidden(true);
    this.ui.showWaveBanner(WAVE_MSG[1]);
    this.ui.showHint(this.pointerType === 'touch' ? '拖动躲避 · 轻点闪现 · 诱导失控 UI 互相撞碎！' : '移动躲避 · 点击 / Space 闪现 · 诱导它们互撞得分！');
    this.hintDismissed = false;
    this.hintTimer = 5.2;
    this.spawnTimer = immediateClick ? 0.55 : 0.65;
    this._syncHUD(true);
    this.loop.start();
  }

  restartActive() {
    this.sound.unlock();
    this.ui.closeGameOver();
    this.ui.setPauseVisible(false);
    this._clearEntities();
    this._resetRunState();

    this.phase = 'playing';
    this.awakenProgress = 1;
    this.cameraTilt = this.targetTilt;
    this.floorPlateMat.opacity = 1;
    this.rails.visible = true;
    this.rails.position.z = 0;
    this._updateCameraTransform();

    if (this.pointerHasMoved) {
      this._raycastPointer();
      this.player.x = this.pointerTarget.x;
      this.player.y = this.pointerTarget.y;
    } else {
      this.player.x = this.player.y = 0;
    }

    this.playerMesh.visible = true;
    this.playerMesh.scale.set(1, 1, 1);
    this.playerMesh.position.set(this.player.x, this.player.y, 0.28);
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.COBALT, 0.25, 2.1, 0.4, 0.7);
    this.sound.playAwaken();

    this.ui.setPhase('playing');
    this.ui.setCursorHidden(true);
    this.ui.showWaveBanner(WAVE_MSG[1]);
    this.spawnTimer = 0.45;
    this._syncHUD(true);
    this.loop.start();
  }

  returnToBlank() {
    this.loop.stop();
    this.ui.closeGameOver();
    this.ui.setPauseVisible(false);
    this.ui.hideHint();
    this.ui.clearCallouts();
    this._clearEntities();
    this._resetRunState();

    this.phase = 'blank';
    this.awakenProgress = this.cameraTilt = this.shakeAmount = this.floorPlateMat.opacity = 0;
    this.rails.visible = false;
    this.rails.position.z = -0.35;
    this.playerMesh.visible = false;
    this._updateCameraTransform();
    this.renderer.render(this.scene, this.camera);

    this.ui.setPhase('blank');
    this.ui.setCursorHidden(false);
    this.onReturnToBlank?.();
  }

  pause() {
    if (this.phase !== 'playing' && this.phase !== 'awakening') return;
    this._phaseBeforePause = this.phase;
    this.phase = 'paused';
    this.loop.stop();
    this.renderer.render(this.scene, this.camera);
    this.ui.setPhase('paused');
    this.ui.setCursorHidden(false);
    this.ui.setPauseVisible(true);
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.phase = this._phaseBeforePause || 'playing';
    this.ui.setPhase(this.phase);
    this.ui.setCursorHidden(true);
    this.ui.setPauseVisible(false);
    this.loop.start();
  }

  _resetRunState() {
    Object.assign(this, {
      survivalTime: 0, score: 0, wave: 1, hp: this.maxHp, combo: 1, maxCombo: 1,
      comboTimer: 0, huntersWrecked: 0, hitStopTimer: 0, deathTimer: 0, shakeAmount: 0,
      lastHitSource: 'hand', spawnTimer: 0.65, marqueeTimer: 3.2
    });
    Object.assign(this.player, { vx: 0, vy: 0, dashReadyIn: 0, dashTimer: 0, dashVx: 0, dashVy: 0, invulnTimer: 0 });
  }

  _clearEntities() {
    for (const h of this.hunters) { this.scene.remove(h.mesh); if (h.laser) this.scene.remove(h.laser); }
    for (const w of this.warnings) this.scene.remove(w.mesh);
    for (const m of this.marquees) this.scene.remove(m.mesh);
    this.hunters.length = this.warnings.length = this.marquees.length = 0;
    this.effects.clear();
  }

  // ==================== Player Actions & Spawning ====================

  triggerDash() {
    if ((this.phase !== 'playing' && this.phase !== 'awakening') || this.player.dashReadyIn > 0 || this.player.dashTimer > 0) return;
    if (!this.hintDismissed) { this.hintDismissed = true; this.ui.hideHint(); }

    let dx = this.pointerTarget.x - this.player.x, dy = this.pointerTarget.y - this.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.25) { dx /= dist; dy /= dist; }
    else {
      const sp = Math.hypot(this.player.vx, this.player.vy);
      if (sp > 0.4) { dx = this.player.vx / sp; dy = this.player.vy / sp; }
      else { dx = this.player.headingX; dy = this.player.headingY; }
    }

    const dashSpeed = 20.5 * this.arenaScale;
    Object.assign(this.player, {
      dashVx: dx * dashSpeed, dashVy: dy * dashSpeed, dashTimer: this.player.dashDuration,
      dashReadyIn: this.player.dashCooldown, dashGhostAccum: 0, headingX: dx, headingY: dy
    });
    this.sound.playDash();
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.COBALT, 0.3, 2.5, 0.38, 0.85);
    this.effects.spawnDebris(this.player.x, this.player.y, 0.2, 8, [COLORS.COBALT, COLORS.INK, COLORS.WHITE], 3.5, [0.06, 0.11]);
    this.shakeAmount = Math.max(this.shakeAmount, 0.08);
  }

  _queueHunterSpawn(type) {
    const side = Math.floor(Math.random() * 4);
    const mw = this.arenaHalfW * 0.82, mh = this.arenaHalfH * 0.82;
    let [x, y, inX, inY] =
      side === 0 ? [-this.arenaHalfW, (Math.random() * 2 - 1) * mh, 1, 0] :
      side === 1 ? [this.arenaHalfW, (Math.random() * 2 - 1) * mh, -1, 0] :
      side === 2 ? [(Math.random() * 2 - 1) * mw, this.arenaHalfH, 0, -1] :
                   [(Math.random() * 2 - 1) * mw, -this.arenaHalfH, 0, 1];
    if (Math.hypot(x - this.player.x, y - this.player.y) < 3.2) { x = -x; y = -y; inX = -inX; inY = -inY; }

    const mesh = createWarningMesh();
    mesh.position.set(x, y, 0.06);
    mesh.rotation.z = Math.atan2(inY, inX);
    this.scene.add(mesh);
    this.warnings.push({ type, edge: { x, y, inX, inY }, mesh, age: 0, duration: 0.6 });
  }

  _spawnHunter(type, e) {
    const id = this.nextEntityId++, sx = e.x - e.inX * 0.9, sy = e.y - e.inY * 0.9;
    if (type === 'hand') {
      const mesh = createHandMesh();
      mesh.position.set(sx, sy, 0);
      mesh.rotation.z = Math.atan2(this.player.y - sy, this.player.x - sx);
      this.scene.add(mesh);
      const speed = (3.45 + Math.min(1.5, (this.wave - 1) * 0.25)) * this.arenaScale;
      this.hunters.push({ id, type, mesh, x: sx, y: sy, vx: e.inX * speed, vy: e.inY * speed, speed, radius: 0.56, enterGrace: 0.4, age: 0, basePoints: 100 });
    } else if (type === 'button') {
      const mesh = createButtonMesh(getButtonLabel(this.buttonLabelIdx++));
      mesh.position.set(sx, sy, 0);
      this.scene.add(mesh, mesh.userData.laser);
      this.hunters.push({
        id, type, mesh, laser: mesh.userData.laser, x: sx, y: sy, vx: e.inX * 3.8, vy: e.inY * 3.8,
        radius: 0.66, enterGrace: 0.35, age: 0, state: 'entering', stateTimer: 0.45,
        aimX: e.inX, aimY: e.inY, lungeSpeed: (15.2 + Math.min(3.5, (this.wave - 2) * 0.65)) * this.arenaScale,
        lungesLeft: 2, chainKills: 0, basePoints: 150
      });
    } else {
      const pullRadius = 3.8 * this.arenaScale;
      const mesh = createModalMesh(getModalTitle(this.modalTitleIdx++), pullRadius);
      mesh.position.set(sx, sy, 0);
      this.scene.add(mesh);
      this.hunters.push({ id, type, mesh, x: sx, y: sy, vx: e.inX * 1.9, vy: e.inY * 1.9, speed: 1.5 * this.arenaScale, radius: 0.86, pullRadius, enterGrace: 0.45, age: 0, basePoints: 150 });
    }
  }

  _spawnMarqueeTrap() {
    const mesh = createMarqueeMesh();
    const targetW = (3.2 + Math.random() * 0.9) * this.arenaScale;
    const targetH = (2.2 + Math.random() * 0.8) * this.arenaScale;
    const cx = clamp(this.player.x + clamp(this.player.vx * 0.25, -1.6, 1.6), -this.arenaHalfW + targetW * 0.55, this.arenaHalfW - targetW * 0.55);
    const cy = clamp(this.player.y + clamp(this.player.vy * 0.25, -1.6, 1.6), -this.arenaHalfH + targetH * 0.55, this.arenaHalfH - targetH * 0.55);
    const anchorSignX = Math.random() < 0.5 ? -1 : 1, anchorSignY = Math.random() < 0.5 ? -1 : 1;
    const anchorX = cx + anchorSignX * targetW * 0.5, anchorY = cy + anchorSignY * targetH * 0.5;
    mesh.position.set(anchorX, anchorY, 0);
    mesh.userData.updateRect(0.1, 0.1);
    this.scene.add(mesh);
    this.marquees.push({ mesh, anchorX, anchorY, anchorSignX, anchorSignY, targetW, targetH, cx: anchorX, cy: anchorY, curW: 0.1, curH: 0.1, age: 0, duration: 1.2, snapped: false, fadeAge: 0, fadeDuration: 0.32, lastTickIdx: -1 });
  }

  _pickNextHunterType() {
    const countType = (t) => this.hunters.filter((h) => h.type === t).length + this.warnings.filter((w) => w.type === t).length;
    if (this.wave === 1) return 'hand';
    const buttons = countType('button');
    if (this.wave === 2) return (buttons === 0 && Math.random() < 0.45) || Math.random() < 0.34 ? 'button' : 'hand';
    if (this.wave === 3) return Math.random() < 0.36 && buttons < 2 ? 'button' : 'hand';
    const r = Math.random();
    if (r < 0.24 && countType('modal') < 2) return 'modal';
    if (r < 0.56 && buttons < 2) return 'button';
    return 'hand';
  }

  _spawnCallout(wx, wy, text, variant = 'smash') {
    this._projVec.set(wx, wy, 0.5).project(this.camera);
    this.ui.spawnCallout((this._projVec.x * 0.5 + 0.5) * window.innerWidth, (-this._projVec.y * 0.5 + 0.5) * window.innerHeight, text, variant);
  }

  _awardSmash(x, y, basePts, prefix = 'SMASH!', variant = 'smash', wrecked = 1) {
    this.combo = this.comboTimer > 0 ? Math.min(8, this.combo + 1) : 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 4.2;
    const gained = Math.round(basePts * this.combo);
    this.score += gained;
    this.huntersWrecked += wrecked;
    this._spawnCallout(x, y, this.combo > 1 ? `${prefix} +${gained} ×${this.combo}` : `${prefix} +${gained}`, this.combo >= 3 ? 'multi' : variant);
    this.sound.playSmash(this.combo);
    this.hitStopTimer = this.reducedMotion ? 0 : 0.042;
    this.shakeAmount = Math.max(this.shakeAmount, 0.2 + Math.min(0.18, this.combo * 0.03));
  }

  _destroyHunter(h, palette = null) {
    this.scene.remove(h.mesh);
    if (h.laser) this.scene.remove(h.laser);
    const colors = palette || (h.type === 'modal' ? [COLORS.COBALT, COLORS.WHITE, COLORS.INK] : h.type === 'button' ? [COLORS.VERMILION, COLORS.WHITE, COLORS.INK] : [COLORS.INK, COLORS.INK, COLORS.WHITE, COLORS.VERMILION]);
    this.effects.spawnDebris(h.x, h.y, 0.25, 18, colors, 6.2, [0.1, 0.22]);
    this.effects.spawnRing(h.x, h.y, h.type === 'modal' ? COLORS.COBALT : COLORS.INK, 0.32, 2.3, 0.42, 0.78);
  }

  _damagePlayer(sourceType) {
    if (this.player.invulnTimer > 0 || this.player.dashTimer > 0 || (this.phase !== 'playing' && this.phase !== 'awakening')) return;
    this.hp = Math.max(0, this.hp - 1);
    this.lastHitSource = sourceType;
    this.combo = 1;
    this.comboTimer = 0;
    this.ui.flashHpLoss(this.hp);
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.VERMILION, 0.3, 3.2, 0.45, 0.9);

    if (this.hp <= 0) {
      this.phase = 'dying';
      this.deathTimer = 0.85;
      this.playerMesh.visible = false;
      this.sound.playGameOver();
      this.shakeAmount = 0.42;
      this.effects.spawnDebris(this.player.x, this.player.y, 0.28, 36, [COLORS.INK, COLORS.INK, COLORS.COBALT, COLORS.VERMILION, COLORS.WHITE], 7.2, [0.09, 0.2]);
      this.effects.spawnRing(this.player.x, this.player.y, COLORS.VERMILION, 0.25, 3.6, 0.65, 0.92);
      this.effects.spawnRing(this.player.x, this.player.y, COLORS.INK, 0.15, 2.5, 0.55, 0.75);
      this.ui.setCursorHidden(false);
      this.ui.hideHint();
      return;
    }

    this.player.invulnTimer = 1.05;
    this.sound.playHit();
    this.hitStopTimer = this.reducedMotion ? 0 : 0.055;
    this.shakeAmount = Math.max(this.shakeAmount, 0.34);
    this._spawnCallout(this.player.x, this.player.y, 'SHIELD HIT!', 'hit');

    for (const h of this.hunters) {
      const dx = h.x - this.player.x, dy = h.y - this.player.y, d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 3.8) {
        const push = (1 - d / 3.8) * 11.5;
        h.vx += (dx / d) * push; h.vy += (dy / d) * push;
        if (h.type === 'button' && h.state === 'lunging') {
          h.state = 'recovering'; h.stateTimer = 0.7; h.vx *= 0.35; h.vy *= 0.35;
        }
      }
    }
  }

  // ==================== Frame Loop ====================

  _tick(rawDt) {
    if (this.phase === 'blank' || this.phase === 'paused') { this.loop.stop(); return; }
    this.time += rawDt;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.shakeAmount = Math.max(0, this.shakeAmount - rawDt * 1.6);
      this._updateCameraTransform();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.phase === 'dying') {
      this.deathTimer -= rawDt;
      this.effects.update(rawDt * 0.26);
      this.shakeAmount = Math.max(0, this.shakeAmount - rawDt * 0.9);
      this._updateCameraTransform();
      this.renderer.render(this.scene, this.camera);
      if (this.deathTimer <= 0) {
        this.phase = 'gameover';
        const finalScore = Math.floor(this.score);
        const isNewBest = finalScore > this.bestScore;
        if (isNewBest) { this.bestScore = finalScore; store.set(BEST_SCORE_KEY, finalScore); }
        this.ui.setPhase('gameover');
        this.ui.openGameOver({
          time: this.survivalTime, score: finalScore, bestScore: this.bestScore, isNewBest,
          wrecked: this.huntersWrecked, wave: this.wave, maxCombo: this.maxCombo,
          reason: CAPTURE_MSG[this.lastHitSource] || CAPTURE_MSG.hand
        });
      }
      return;
    }

    if (this.phase === 'awakening') {
      this.awakenProgress = Math.min(1, this.awakenProgress + rawDt / 0.85);
      const eased = easeOutCubic(this.awakenProgress);
      this.cameraTilt = lerp(0, this.targetTilt, eased);
      this.rails.position.z = lerp(-0.35, 0, eased);
      this.floorPlateMat.opacity = eased;
      const s = lerp(0.25, 1, easeOutCubic(Math.min(1, this.awakenProgress * 1.8)));
      this.playerMesh.scale.set(s, s, s);
      this._updateCameraTransform();
      if (this.pointerHasMoved) this._raycastPointer();
      if (this.awakenProgress >= 1) { this.phase = 'playing'; this.ui.setPhase('playing'); }
    }

    if (this.phase === 'awakening' || this.phase === 'playing') {
      this._updateGameplay(rawDt);
    } else if (this.phase === 'gameover') {
      const fxActive = this.effects.update(rawDt);
      this.shakeAmount = Math.max(0, this.shakeAmount - rawDt * 1.4);
      this._updateCameraTransform();
      this.renderer.render(this.scene, this.camera);
      if (!fxActive && this.shakeAmount <= 0.002) this.loop.stop();
      return;
    }

    this.renderer.render(this.scene, this.camera);
  }

  _updateGameplay(dt) {
    this.survivalTime += dt;
    this.score += 10 * dt;
    if (!this.hintDismissed && (this.hintTimer -= dt) <= 0) { this.hintDismissed = true; this.ui.hideHint(); }

    const nextWave = 1 + Math.floor(this.survivalTime / 12);
    if (nextWave > this.wave) {
      this.wave = nextWave;
      this.sound.playWaveUp();
      this.ui.showWaveBanner(WAVE_MSG[this.wave] || `WAVE ${this.wave} · 围捕加速！`);
      if (this.wave >= 3) notifyHub('clear');
    }
    if (this.comboTimer > 0 && (this.comboTimer = Math.max(0, this.comboTimer - dt)) === 0) this.combo = 1;

    this._updatePlayer(dt);
    this._updateSpawners(dt);
    this._updateWarnings(dt);
    this._updateHunters(dt);
    this._updateMarquees(dt);
    this._resolveCollisions();

    this.effects.update(dt);
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.5);
    this._updateCameraTransform();
    this._syncHUD(false);
  }

  _updatePlayer(dt) {
    const p = this.player, pad = 0.42;
    p.dashReadyIn = Math.max(0, p.dashReadyIn - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    const prevX = p.x, prevY = p.y;

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      const factor = 0.45 + 0.55 * (p.dashTimer / p.dashDuration);
      p.x += p.dashVx * factor * dt; p.y += p.dashVy * factor * dt;
      this.pointerTarget.set(clamp(p.x, -this.arenaHalfW + pad, this.arenaHalfW - pad), clamp(p.y, -this.arenaHalfH + pad, this.arenaHalfH - pad));
      if ((p.dashGhostAccum += dt) >= 0.032) { p.dashGhostAccum = 0; this.effects.spawnGhost(p.x, p.y, 0.24, this.playerMesh.rotation.z); }
    } else {
      const rate = 1 - Math.exp(-32 * dt);
      p.x = lerp(p.x, this.pointerTarget.x, rate);
      p.y = lerp(p.y, this.pointerTarget.y, rate);
      for (const h of this.hunters) {
        if (h.type !== 'modal') continue;
        const dx = h.x - p.x, dy = h.y - p.y, dist = Math.hypot(dx, dy);
        if (dist > 0.2 && dist < h.pullRadius) {
          const pull = (2.1 + (1 - dist / h.pullRadius) * 5.2) * this.arenaScale;
          p.x += (dx / dist) * pull * dt; p.y += (dy / dist) * pull * dt;
        }
      }
    }

    p.x = clamp(p.x, -this.arenaHalfW + pad, this.arenaHalfW - pad);
    p.y = clamp(p.y, -this.arenaHalfH + pad, this.arenaHalfH - pad);
    p.vx = (p.x - prevX) / Math.max(0.001, dt);
    p.vy = (p.y - prevY) / Math.max(0.001, dt);
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 0.5) { p.headingX = p.vx / sp; p.headingY = p.vy / sp; }

    this.playerMesh.position.set(p.x, p.y, 0.28 + Math.sin(this.time * 4.5) * (this.reducedMotion ? 0 : 0.035) + (p.dashTimer > 0 ? 0.14 : 0));
    if (!this.reducedMotion) {
      this.playerMesh.rotation.x = clamp(-p.vy * 0.022, -0.32, 0.32);
      this.playerMesh.rotation.y = clamp(p.vx * 0.022, -0.32, 0.32);
    } else this.playerMesh.rotation.set(0, 0, 0);

    const ud = this.playerMesh.userData;
    if (p.dashReadyIn <= 0) {
      const s = Math.sin(this.time * 5.2);
      ud.readyRingMat.opacity = 0.36 + 0.16 * s;
      ud.readyRing.scale.setScalar(1 + 0.06 * s);
      ud.gemMat.color.setHex(COLORS.COBALT);
    } else {
      const ch = 1 - p.dashReadyIn / p.dashCooldown;
      ud.readyRingMat.opacity = 0.08 + ch * 0.12;
      ud.readyRing.scale.setScalar(0.75 + ch * 0.25);
      ud.gemMat.color.setHex(0x888888);
    }

    if (p.dashTimer > 0) {
      ud.shieldRingMat.color.setHex(COLORS.COBALT); ud.shieldRingMat.opacity = 0.78;
      ud.shieldRing.scale.setScalar(1.15); ud.bodyMat.color.setHex(COLORS.COBALT);
    } else if (p.invulnTimer > 0) {
      const blink = Math.sin(this.time * 38) > 0;
      ud.shieldRingMat.color.setHex(COLORS.VERMILION); ud.shieldRingMat.opacity = blink ? 0.65 : 0.12;
      ud.shieldRing.scale.setScalar(1.05); ud.bodyMat.color.setHex(blink ? COLORS.VERMILION : COLORS.INK);
    } else {
      ud.shieldRingMat.opacity = 0; ud.bodyMat.color.setHex(COLORS.INK);
    }
  }

  _updateSpawners(dt) {
    const active = this.hunters.length + this.warnings.length;
    if ((this.spawnTimer -= dt) <= 0 && active < Math.min(7, 2 + this.wave)) {
      this._queueHunterSpawn(this._pickNextHunterType());
      this.spawnTimer = this.survivalTime < 4.5 && active < 2
        ? 1.6
        : Math.max(1.25, 2.85 - (this.wave - 1) * 0.28) * (0.85 + Math.random() * 0.3);
    }
    if (this.wave >= 3 && (this.marqueeTimer -= dt) <= 0 && this.marquees.length < 2) {
      this._spawnMarqueeTrap();
      this.marqueeTimer = Math.max(2.9, 5.2 - (this.wave - 3) * 0.45);
    }
  }

  _updateWarnings(dt) {
    for (let i = this.warnings.length - 1; i >= 0; i--) {
      const w = this.warnings[i];
      w.age += dt;
      w.mesh.scale.setScalar(1 + 0.25 * Math.sin(w.age * 28));
      w.mesh.userData.ring.scale.setScalar(1 + (w.age / w.duration) * 0.85);
      w.mesh.userData.ringMat.opacity = 0.55 * (1 - w.age / w.duration);
      if (w.age >= w.duration) {
        this.scene.remove(w.mesh);
        this.warnings.splice(i, 1);
        this._spawnHunter(w.type, w.edge);
      }
    }
  }

  _updateHunters(dt) {
    for (let i = this.hunters.length - 1; i >= 0; i--) {
      const h = this.hunters[i];
      h.age += dt;
      h.enterGrace = Math.max(0, h.enterGrace - dt);
      if (h.type === 'hand') {
        const dx = this.player.x - h.x, dy = this.player.y - h.y, d = Math.hypot(dx, dy) || 1;
        const steer = 1 - Math.exp(-3.1 * dt);
        h.vx = lerp(h.vx, (dx / d) * h.speed, steer); h.vy = lerp(h.vy, (dy / d) * h.speed, steer);
        h.x += h.vx * dt; h.y += h.vy * dt;
        if (h.enterGrace <= 0) { h.x = clamp(h.x, -this.arenaHalfW + 0.48, this.arenaHalfW - 0.48); h.y = clamp(h.y, -this.arenaHalfH + 0.48, this.arenaHalfH - 0.48); }
        h.mesh.position.set(h.x, h.y, 0.04 + Math.abs(Math.sin(h.age * 6)) * 0.05);
        h.mesh.rotation.z = Math.atan2(h.vy, h.vx);
        const grab = Math.sin(h.age * 9.5);
        for (const f of h.mesh.userData.fingers) f.pivot.rotation.y = 0.14 + grab * 0.18 + f.idx * 0.03;
        h.mesh.userData.thumbPivot.rotation.z = grab * 0.18;
      } else if (h.type === 'button') {
        if (!this._updateButton(h, dt)) {
          this.scene.remove(h.mesh); if (h.laser) this.scene.remove(h.laser);
          this.hunters.splice(i, 1);
        }
      } else {
        const dx = this.player.x - h.x, dy = this.player.y - h.y, d = Math.hypot(dx, dy) || 1;
        const steer = 1 - Math.exp(-1.5 * dt);
        h.vx = lerp(h.vx, (dx / d) * h.speed, steer); h.vy = lerp(h.vy, (dy / d) * h.speed, steer);
        h.x += h.vx * dt; h.y += h.vy * dt;
        if (h.enterGrace <= 0) { h.x = clamp(h.x, -this.arenaHalfW + 1.05, this.arenaHalfW - 1.05); h.y = clamp(h.y, -this.arenaHalfH + 0.85, this.arenaHalfH - 0.85); }
        h.mesh.position.set(h.x, h.y, this.reducedMotion ? 0 : Math.sin(h.age * 3.1) * 0.04);
        const ud = h.mesh.userData;
        for (const pr of ud.pulseRings) {
          const cy = (this.time * 0.72 + pr.phase) % 1;
          const r = lerp(ud.pullRadius, 0.75, cy);
          pr.mesh.scale.set(r, r, 1);
          pr.mat.opacity = Math.sin(cy * Math.PI) * 0.34;
        }
      }
    }
  }

  _updateButton(h, dt) {
    const ud = h.mesh.userData, padX = 0.96, padY = 0.56;
    const aimAtPlayer = () => {
      const dx = this.player.x - h.x, dy = this.player.y - h.y, d = Math.hypot(dx, dy) || 1;
      h.aimX = dx / d; h.aimY = dy / d;
    };

    if (h.state === 'entering') {
      h.x += h.vx * dt; h.y += h.vy * dt;
      h.mesh.position.set(h.x, h.y, 0);
      if ((h.stateTimer -= dt) <= 0) {
        h.state = 'locking'; h.stateTimer = 0.65; h.vx = h.vy = 0;
        aimAtPlayer(); this.sound.playLungeLock();
      }
    } else if (h.state === 'locking') {
      h.stateTimer -= dt;
      if (h.stateTimer > 0.41) {
        const dx = this.player.x - h.x, dy = this.player.y - h.y, d = Math.hypot(dx, dy) || 1;
        const k = 1 - Math.exp(-10 * dt);
        h.aimX = lerp(h.aimX, dx / d, k); h.aimY = lerp(h.aimY, dy / d, k);
        const n = Math.hypot(h.aimX, h.aimY) || 1; h.aimX /= n; h.aimY /= n;
      }
      const prog = 1 - h.stateTimer / 0.65;
      const sh = this.reducedMotion ? 0 : Math.sin(this.time * 62) * 0.055 * prog;
      h.mesh.position.set(h.x + sh, h.y - sh * 0.6, 0.12 * prog);
      ud.baseMat.emissiveIntensity = 0.15 + prog * 0.75;

      h.laser.visible = true;
      h.laser.position.set(h.x, h.y, 0.05);
      h.laser.rotation.z = Math.atan2(h.aimY, h.aimX);
      let maxD = 24;
      if (Math.abs(h.aimX) > 0.001) maxD = Math.min(maxD, Math.max(0.5, ((h.aimX > 0 ? this.arenaHalfW : -this.arenaHalfW) - h.x) / h.aimX));
      if (Math.abs(h.aimY) > 0.001) maxD = Math.min(maxD, Math.max(0.5, ((h.aimY > 0 ? this.arenaHalfH : -this.arenaHalfH) - h.y) / h.aimY));
      h.laser.geometry.attributes.position.array[3] = maxD;
      h.laser.geometry.attributes.position.needsUpdate = true;
      h.laser.computeLineDistances();
      ud.laserMat.opacity = 0.45 + 0.25 * Math.sin(this.time * 36) + prog * 0.35;

      if (h.stateTimer <= 0) {
        h.state = 'lunging'; h.stateTimer = 1.4;
        h.vx = h.aimX * h.lungeSpeed; h.vy = h.aimY * h.lungeSpeed;
        h.chainKills = 0; h.laser.visible = false; ud.baseMat.emissiveIntensity = 0.55;
        this.sound.playLungeFire();
        this.effects.spawnRing(h.x, h.y, COLORS.VERMILION, 0.3, 1.4, 0.28, 0.65);
      }
    } else if (h.state === 'lunging') {
      h.x += h.vx * dt; h.y += h.vy * dt; h.stateTimer -= dt;
      h.mesh.position.set(h.x, h.y, 0.08);
      if (Math.abs(h.x) > this.arenaHalfW - padX || Math.abs(h.y) > this.arenaHalfH - padY || h.stateTimer <= 0) {
        h.x = clamp(h.x, -this.arenaHalfW + padX, this.arenaHalfW - padX);
        h.y = clamp(h.y, -this.arenaHalfH + padY, this.arenaHalfH - padY);
        h.vx = h.vy = 0; h.lungesLeft -= 1; h.state = 'recovering'; h.stateTimer = 0.75;
        ud.baseMat.emissiveIntensity = 0.12;
        this.effects.spawnDebris(h.x, h.y, 0.16, 6, [COLORS.VERMILION, COLORS.INK], 3.2, [0.07, 0.12]);
      }
    } else {
      h.mesh.position.set(h.x, h.y, 0);
      if ((h.stateTimer -= dt) <= 0) {
        if (h.lungesLeft <= 0) {
          this.effects.spawnDebris(h.x, h.y, 0.18, 8, [COLORS.WHITE, COLORS.INK], 2.5, [0.08, 0.13]);
          return false;
        }
        h.state = 'locking'; h.stateTimer = 0.65; aimAtPlayer(); this.sound.playLungeLock();
      }
    }
    return true;
  }

  _updateMarquees(dt) {
    for (let i = this.marquees.length - 1; i >= 0; i--) {
      const m = this.marquees[i], ud = m.mesh.userData;
      if (!m.snapped) {
        m.age += dt;
        const eased = easeOutCubic(Math.min(1, clamp(m.age / m.duration, 0, 1) * 1.18));
        m.curW = Math.max(0.14, m.targetW * eased); m.curH = Math.max(0.14, m.targetH * eased);
        m.cx = m.anchorX - m.anchorSignX * m.curW * 0.5; m.cy = m.anchorY - m.anchorSignY * m.curH * 0.5;
        m.mesh.position.set(m.cx, m.cy, 0);
        ud.updateRect(m.curW, m.curH);

        const rem = m.duration - m.age;
        if (rem < 0.36) {
          const flash = Math.floor(m.age * 16) % 2 === 0;
          ud.setColor(flash ? COLORS.VERMILION : COLORS.AMBER, flash ? 0.2 : 0.12);
          const idx = Math.floor((0.36 - rem) / 0.12);
          if (idx !== m.lastTickIdx) { m.lastTickIdx = idx; this.sound.playTrapTick(true); }
        } else {
          ud.setColor(COLORS.COBALT, 0.11 + eased * 0.06);
          const idx = Math.floor(m.age / 0.42);
          if (idx !== m.lastTickIdx) { m.lastTickIdx = idx; this.sound.playTrapTick(false); }
        }

        if (m.age >= m.duration) {
          m.snapped = true; m.fadeAge = 0;
          ud.setColor(COLORS.VERMILION, 0.24); ud.snapMat.opacity = 0.52;
          this.sound.playTrapSnap();
          const hw = m.curW * 0.5, hh = m.curH * 0.5;
          this.effects.spawnDebris(m.cx - hw, m.cy - hh, 0.08, 3, [COLORS.VERMILION, COLORS.INK], 2.6, [0.06, 0.1]);
          this.effects.spawnDebris(m.cx + hw, m.cy + hh, 0.08, 3, [COLORS.VERMILION, COLORS.INK], 2.6, [0.06, 0.1]);
          if (Math.abs(this.player.x - m.cx) <= hw && Math.abs(this.player.y - m.cy) <= hh) this._damagePlayer('marquee');
          for (let j = this.hunters.length - 1; j >= 0; j--) {
            const h = this.hunters[j];
            if (Math.abs(h.x - m.cx) <= hw + 0.15 && Math.abs(h.y - m.cy) <= hh + 0.15) {
              this._destroyHunter(h, [COLORS.EMERALD, COLORS.INK, COLORS.WHITE]);
              this.hunters.splice(j, 1);
              this._awardSmash(h.x, h.y, 120, 'DEL!', 'delete', 1);
            }
          }
        }
      } else {
        m.fadeAge += dt;
        const f = clamp(m.fadeAge / m.fadeDuration, 0, 1);
        ud.snapMat.opacity = 0.52 * (1 - f); ud.borderMat.opacity = 0.9 * (1 - f);
        ud.fillMat.opacity = 0.12 * (1 - f); ud.handleMat.opacity = 1 - f;
        if (m.fadeAge >= m.fadeDuration) { this.scene.remove(m.mesh); this.marquees.splice(i, 1); }
      }
    }
  }

  _resolveCollisions() {
    const toRemove = new Set();
    for (let i = 0; i < this.hunters.length; i++) {
      const a = this.hunters[i];
      if (toRemove.has(a.id) || a.enterGrace > 0) continue;
      for (let j = i + 1; j < this.hunters.length; j++) {
        const b = this.hunters[j];
        if (toRemove.has(b.id) || b.enterGrace > 0) continue;
        const minD = a.radius + b.radius;
        if ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 <= minD * minD) {
          const aL = a.type === 'button' && a.state === 'lunging', bL = b.type === 'button' && b.state === 'lunging';
          if (aL && b.type === 'hand') {
            toRemove.add(b.id); a.chainKills += 1;
            this._awardSmash(b.x, b.y, 130, a.chainKills >= 2 ? 'MULTI-PLOW!' : 'PLOWED!', 'multi', 1);
          } else if (bL && a.type === 'hand') {
            toRemove.add(a.id); b.chainKills += 1;
            this._awardSmash(a.x, a.y, 130, b.chainKills >= 2 ? 'MULTI-PLOW!' : 'PLOWED!', 'multi', 1);
          } else {
            toRemove.add(a.id); toRemove.add(b.id);
            const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
            this._awardSmash(mx, my, Math.round((a.basePoints + b.basePoints) * 0.55), 'SMASH!', 'smash', 2);
            this.effects.spawnRing(mx, my, COLORS.AMBER, 0.35, 2.9, 0.45, 0.72);
            break;
          }
        }
      }
    }

    if (toRemove.size > 0) {
      for (let i = this.hunters.length - 1; i >= 0; i--) {
        if (toRemove.has(this.hunters[i].id)) { this._destroyHunter(this.hunters[i]); this.hunters.splice(i, 1); }
      }
    }

    if (this.player.invulnTimer <= 0 && this.player.dashTimer <= 0) {
      for (const h of this.hunters) {
        const hitD = this.player.radius + h.radius * 0.86;
        if ((this.player.x - h.x) ** 2 + (this.player.y - h.y) ** 2 <= hitD * hitD) { this._damagePlayer(h.type); break; }
      }
    }
  }

  _syncHUD(force) {
    this.ui.updateHUD({
      time: this.survivalTime, score: Math.floor(this.score), wave: this.wave, hp: this.hp,
      combo: this.combo, comboActive: this.combo > 1 && this.comboTimer > 0,
      dashRatio: this.player.dashReadyIn <= 0 ? 1 : clamp(1 - this.player.dashReadyIn / this.player.dashCooldown, 0, 1),
      dashReady: this.player.dashReadyIn <= 0, force
    });
  }

  destroy() {
    this.loop.dispose();
    this._unguardContext?.();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('keydown', this._onKeyDown);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    disposeTree(this.scene);
    this.renderer.dispose();
  }
}
