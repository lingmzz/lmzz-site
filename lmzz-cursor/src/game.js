import * as THREE from 'three';
import {
  COLORS,
  createArenaRails,
  createButtonMesh,
  createHandMesh,
  createMarqueeMesh,
  createModalMesh,
  createPlayerCursorMesh,
  createWarningMesh
} from './meshes.js';
import { createFloorPlateTexture, getButtonLabel, getModalTitle } from './textures.js';
import { EffectsManager } from './particles.js';

const BEST_SCORE_KEY = 'lmzz_cursor_best_v1';

const WAVE_ANNOUNCEMENTS = {
  1: 'WAVE 1 · 黑手靠近中 — 诱导它们互撞！',
  2: 'WAVE 2 · 冲锋假按钮 [ 确定 ] 来袭',
  3: 'WAVE 3 · 桌面拖拽选框陷阱启动',
  4: 'WAVE 4 · ⚠ 吸附磁铁弹窗上线'
};

const CAPTURE_REASONS = {
  hand: '光标被「黑手追踪者」直接拎走了。',
  button: '光标被失控的「冲锋假按钮」精准撞飞。',
  modal: '光标被「⚠ 吸附弹窗」强行吸进了条款里。',
  marquee: '光标被「桌面拖拽选框」框选并按下了 Delete。'
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

export class CursorGame {
  constructor({ canvas, ui, sound }) {
    this.canvas = canvas;
    this.ui = ui;
    this.sound = sound;

    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = this.reducedMotionQuery.matches;

    this.phase = 'blank'; // 'blank' | 'awakening' | 'playing' | 'paused' | 'dying' | 'gameover'
    this.time = 0;
    this.survivalTime = 0;
    this.score = 0;
    this.bestScore = this._loadBestScore();
    this.wave = 1;
    this.hp = 3;
    this.maxHp = 3;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.huntersWrecked = 0;
    this.lastHitSource = 'hand';

    // Awakening animation state
    this.blankClicks = 0;
    this.awakenClicksRequired = 6;
    this.awakenProgress = 0;
    this.cameraTilt = 0;
    this.targetTilt = this.reducedMotion ? THREE.MathUtils.degToRad(8) : THREE.MathUtils.degToRad(16);
    this.camDist = 18;
    this.shakeAmount = 0;
    this.hitStopTimer = 0;
    this.deathTimer = 0;

    // Arena dimensions on Z = 0 plane (computed dynamically per viewport)
    this.arenaHalfW = 9.5;
    this.arenaHalfH = 5.6;
    this.arenaScale = 1;

    // Pointer & Raycaster
    this.raycaster = new THREE.Raycaster();
    this.arenaPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.pointerNDC = new THREE.Vector2(0, 0);
    this.pointerHasMoved = false;
    this.pointerType = 'mouse';
    this.pointerTarget = new THREE.Vector2(0, 0);
    this._hitPoint = new THREE.Vector3();
    this._projVec = new THREE.Vector3();

    // Touch gesture tracking for tap-to-dash vs drag
    this.activeTouchId = null;
    this.touchStartX = 0;
    this.touchStartY = 0;
    this.touchStartTime = 0;
    this.touchMoved = false;

    // Player state
    this.player = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      headingX: 0,
      headingY: 1,
      radius: 0.34,
      dashCooldown: 1.8,
      dashReadyIn: 0,
      dashDuration: 0.22,
      dashTimer: 0,
      dashVx: 0,
      dashVy: 0,
      dashGhostAccum: 0,
      invulnTimer: 0
    };

    // Entity collections
    this.hunters = [];
    this.warnings = [];
    this.marquees = [];
    this.spawnTimer = 0.7;
    this.marqueeTimer = 4.0;
    this.buttonLabelIdx = 0;
    this.modalTitleIdx = 0;
    this.nextEntityId = 1;

    // Hint dismissal tracking
    this.hintDismissed = false;
    this.hintTimer = 0;

    this._initScene();
    this._bindEvents();
    this._handleResize();
    this._syncHUD(true);

    this.lastFrameTime = performance.now();
    this._loop = this._loop.bind(this);
    this.rafId = requestAnimationFrame(this._loop);
  }

  _loadBestScore() {
    try {
      const raw = Number(localStorage.getItem(BEST_SCORE_KEY));
      return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
    } catch {
      return 0;
    }
  }

  _saveBestScore(val) {
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(Math.floor(val)));
    } catch {
      // ignore
    }
  }

  _initScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0xffffff, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 120);
    this.camera.position.set(0, 0, this.camDist);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);

    // Architectural gallery lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xeaeaea, 0.45);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
    keyLight.position.set(5.5, 8.5, 17);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.radius = 2.6;
    this.scene.add(keyLight);
    this.keyLight = keyLight;

    // Pure white paper shadow receiver at Z = 0
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.ShadowMaterial({ color: 0x111111, opacity: 0.16 })
    );
    shadowPlane.receiveShadow = true;
    shadowPlane.position.z = 0;
    this.scene.add(shadowPlane);

    // Subtle etched floor plate (fades in after Phase 0 awakening)
    this.floorPlateMat = new THREE.MeshBasicMaterial({
      map: createFloorPlateTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    this.floorPlate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.floorPlateMat);
    this.floorPlate.position.z = 0.005;
    this.scene.add(this.floorPlate);

    // Architectural perimeter rails (rise from below paper on awakening)
    this.rails = createArenaRails();
    this.rails.position.z = -0.35;
    this.rails.visible = false;
    this.scene.add(this.rails);

    // Sculptural 3D Black Cursor Arrow
    this.playerMesh = createPlayerCursorMesh();
    this.playerMesh.visible = false;
    this.scene.add(this.playerMesh);

    // InstancedMesh debris + shockwave rings + dash ghosts
    this.effects = new EffectsManager(this.scene, this.reducedMotion);
  }

  _bindEvents() {
    this._onResize = () => this._handleResize();
    window.addEventListener('resize', this._onResize);

    this._onReducedMotionChange = (e) => {
      this.reducedMotion = e.matches;
      this.targetTilt = this.reducedMotion
        ? THREE.MathUtils.degToRad(8)
        : THREE.MathUtils.degToRad(16);
      this.effects.setReducedMotion(this.reducedMotion);
    };
    if (this.reducedMotionQuery.addEventListener) {
      this.reducedMotionQuery.addEventListener('change', this._onReducedMotionChange);
    }

    // Pointer tracking on canvas
    this._onPointerMove = (e) => {
      this.pointerType = e.pointerType || 'mouse';
      this._updatePointerFromClient(e.clientX, e.clientY);

      if (e.pointerType === 'touch' && this.activeTouchId === e.pointerId) {
        const dx = e.clientX - this.touchStartX;
        const dy = e.clientY - this.touchStartY;
        if (dx * dx + dy * dy > 18 * 18) {
          this.touchMoved = true;
        }
      }
    };

    this._onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      this.sound.unlock();
      this.pointerType = e.pointerType || 'mouse';
      this._updatePointerFromClient(e.clientX, e.clientY);

      if (this.phase === 'blank') {
        this._handleBlankPoke();
        return;
      }

      if (this.phase === 'playing' || this.phase === 'awakening') {
        if (e.pointerType === 'touch') {
          this.activeTouchId = e.pointerId;
          this.touchStartX = e.clientX;
          this.touchStartY = e.clientY;
          this.touchStartTime = performance.now();
          this.touchMoved = false;
        } else {
          this.triggerDash();
        }
      }
    };

    this._onPointerUp = (e) => {
      if (e.pointerType === 'touch' && this.activeTouchId === e.pointerId) {
        const elapsed = performance.now() - this.touchStartTime;
        if (!this.touchMoved && elapsed < 240 && (this.phase === 'playing' || this.phase === 'awakening')) {
          this.triggerDash();
        }
        this.activeTouchId = null;
      }
    };

    this.canvas.addEventListener('pointermove', this._onPointerMove, { passive: true });
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp, { passive: true });

    // Keyboard controls
    this._onKeyDown = (e) => {
      const code = e.code;

      if (code === 'Space') {
        if (this.phase === 'blank') {
          e.preventDefault();
          this.sound.unlock();
          this._handleBlankPoke();
        } else if (this.phase === 'playing' || this.phase === 'awakening') {
          e.preventDefault();
          this.sound.unlock();
          this.triggerDash();
        }
      } else if (code === 'KeyP' || code === 'Escape') {
        if (this.phase === 'playing' || this.phase === 'awakening') {
          e.preventDefault();
          this.pause();
        } else if (this.phase === 'paused') {
          e.preventDefault();
          this.resume();
        }
      } else if (code === 'KeyR') {
        if (this.phase !== 'blank') {
          e.preventDefault();
          this.restartActive();
        }
      } else if (code === 'KeyM') {
        e.preventDefault();
        const muted = this.sound.toggleMute();
        this.ui.setMuted(muted);
      } else if (code === 'Enter' && this.phase === 'gameover') {
        e.preventDefault();
        this.restartActive();
      }
    };
    window.addEventListener('keydown', this._onKeyDown);

    // Pause automatically if tab hidden during active play
    this._onVisibilityChange = () => {
      if (document.hidden && (this.phase === 'playing' || this.phase === 'awakening')) {
        this.pause();
      }
    };
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  _handleResize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const aspect = w / h;

    this.renderer.setSize(w, h, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Pick camera distance so tabletop arena feels spacious on both 1280x800 and 390x844
    this.camDist = aspect < 0.85 ? 24.5 : 17.8;
    this._updateCameraTransform();

    // Measure visible frustum at Z = 0 to fit architectural rails cleanly inside viewport
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visibleH = 2 * Math.tan(vFovRad * 0.5) * this.camDist;
    const visibleW = visibleH * aspect;

    const isPortrait = aspect < 0.85;
    const marginX = isPortrait ? 0.84 : 0.86;
    const marginY = isPortrait ? 0.78 : 0.79;

    this.arenaHalfW = clamp((visibleW * 0.5) * marginX, 4.4, 11.4);
    this.arenaHalfH = clamp((visibleH * 0.5) * marginY, 4.4, 8.6);
    this.arenaScale = clamp(Math.min(this.arenaHalfW, this.arenaHalfH) / 5.8, 0.78, 1.15);

    this.rails.userData.resize(this.arenaHalfW, this.arenaHalfH);
    this.floorPlate.scale.set(this.arenaHalfW * 2, this.arenaHalfH * 2, 1);

    // Keep shadow frustum fitted tightly for ultra-crisp gallery shadows
    const shadowBound = Math.max(this.arenaHalfW, this.arenaHalfH) + 3.5;
    this.keyLight.shadow.camera.left = -shadowBound;
    this.keyLight.shadow.camera.right = shadowBound;
    this.keyLight.shadow.camera.top = shadowBound;
    this.keyLight.shadow.camera.bottom = -shadowBound;
    this.keyLight.shadow.camera.updateProjectionMatrix();

    if (this.pointerHasMoved) {
      this._raycastPointer();
    }
  }

  _updatePointerFromClient(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.pointerNDC.set(clamp(nx, -1.1, 1.1), clamp(ny, -1.1, 1.1));
    this.pointerHasMoved = true;
    this._raycastPointer();
  }

  _raycastPointer() {
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.arenaPlane, this._hitPoint);
    if (!hit) return;

    // Slight upward offset on touch devices so thumb never occludes the 3D cursor
    const touchOffsetY = this.pointerType === 'touch' ? 1.25 : 0;
    const pad = 0.44;
    this.pointerTarget.x = clamp(hit.x, -this.arenaHalfW + pad, this.arenaHalfW - pad);
    this.pointerTarget.y = clamp(hit.y + touchOffsetY, -this.arenaHalfH + pad, this.arenaHalfH - pad);
  }

  _updateCameraTransform() {
    const tilt = this.cameraTilt;
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeAmount > 0.002 && !this.reducedMotion) {
      shakeX = (Math.random() - 0.5) * this.shakeAmount;
      shakeY = (Math.random() - 0.5) * this.shakeAmount;
    }

    // Shift look-at slightly upward to visually balance the top HUD strip
    const yBias = -0.35 * (tilt / Math.max(0.01, this.targetTilt));
    const camY = -Math.sin(tilt) * this.camDist + yBias;
    const camZ = Math.cos(tilt) * this.camDist;

    this.camera.position.set(shakeX, camY + shakeY, camZ);
    this.camera.lookAt(0, yBias, 0);
  }

  // ==================== Lifecycle Transitions ====================

  _handleBlankPoke() {
    if (this.phase !== 'blank') return;
    this.blankClicks += 1;

    if (this.pointerHasMoved) {
      this._raycastPointer();
    } else {
      this.pointerTarget.set(0, 0);
    }
    const px = this.pointerTarget.x;
    const py = this.pointerTarget.y;

    if (this.blankClicks < this.awakenClicksRequired) {
      this.sound.playBlankPing(this.blankClicks);
      const radius = 0.9 + this.blankClicks * 0.25;
      const opacity = 0.22 + this.blankClicks * 0.08;
      this.effects.spawnRing(px, py, this.blankClicks >= 4 ? COLORS.VERMILION : COLORS.INK, 0.14, radius, 0.45, opacity);

      if (this.blankClicks >= 2) {
        this.effects.spawnDebris(px, py, 0.08, 3 + this.blankClicks, [COLORS.INK, 0x94a3b8], 2.2, [0.05, 0.09]);
      }

      // Edges start reacting on clicks 3-5 as unseen hands stir outside the screen!
      if (this.blankClicks === 3) {
        this.shakeAmount = 0.06;
        this.effects.spawnRing(-this.arenaHalfW * 0.96, py * 0.5, COLORS.VERMILION, 0.12, 1.35, 0.5, 0.5);
      } else if (this.blankClicks === 4) {
        this.shakeAmount = 0.11;
        this.effects.spawnRing(this.arenaHalfW * 0.96, -py * 0.4, COLORS.VERMILION, 0.15, 1.6, 0.5, 0.6);
        this.effects.spawnRing(-this.arenaHalfW * 0.96, py * 0.6, COLORS.INK, 0.15, 1.4, 0.5, 0.45);
      } else if (this.blankClicks === 5) {
        this.shakeAmount = 0.18;
        this.effects.spawnRing(px, py, COLORS.COBALT, 0.18, 2.2, 0.55, 0.65);
        this.effects.spawnRing(0, this.arenaHalfH * 0.95, COLORS.VERMILION, 0.18, 1.9, 0.5, 0.68);
        this.effects.spawnRing(-this.arenaHalfW * 0.96, 0, COLORS.VERMILION, 0.18, 1.9, 0.5, 0.68);
        this.effects.spawnRing(this.arenaHalfW * 0.96, 0, COLORS.VERMILION, 0.18, 1.9, 0.5, 0.68);
        this.ui.showWaveBanner('……别再点了。');
      }
      return;
    }

    this.blankClicks = 0;
    this.awaken(true);
  }

  awaken(immediateClick = false) {
    if (this.phase !== 'blank') return;
    this.sound.unlock();
    this.sound.playAwaken();

    this.phase = 'awakening';
    this.awakenProgress = 0;
    this._resetRunState();

    // Place the sculptural 3D cursor at the exact location of the user's real pointer!
    if (this.pointerHasMoved) {
      this._raycastPointer();
      this.player.x = this.pointerTarget.x;
      this.player.y = this.pointerTarget.y;
    } else {
      this.player.x = 0;
      this.player.y = 0;
      this.pointerTarget.set(0, 0);
    }

    this.playerMesh.visible = true;
    this.playerMesh.position.set(this.player.x, this.player.y, 0.28);
    this.playerMesh.scale.set(0.2, 0.2, 0.2);
    this.rails.visible = true;

    this.effects.spawnRing(this.player.x, this.player.y, COLORS.INK, 0.2, 1.9, 0.48, 0.55);

    this.ui.setPhase('awakening');
    this.ui.setCursorHidden(true);
    this.ui.showWaveBanner(WAVE_ANNOUNCEMENTS[1]);
    this.ui.showHint(
      this.pointerType === 'touch'
        ? '拖动躲避 · 轻点闪现 · 诱导失控 UI 互相撞碎！'
        : '移动躲避 · 点击 / Space 闪现 · 诱导它们互撞得分！'
    );
    this.hintDismissed = false;
    this.hintTimer = 5.2;

    // First hunter creeps in right after the camera tilts!
    this.spawnTimer = immediateClick ? 0.55 : 0.65;
    this._syncHUD(true);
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
      this.player.x = 0;
      this.player.y = 0;
    }

    this.playerMesh.visible = true;
    this.playerMesh.scale.set(1, 1, 1);
    this.playerMesh.position.set(this.player.x, this.player.y, 0.28);
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.COBALT, 0.25, 2.1, 0.4, 0.7);
    this.sound.playAwaken();

    this.ui.setPhase('playing');
    this.ui.setCursorHidden(true);
    this.ui.showWaveBanner(WAVE_ANNOUNCEMENTS[1]);
    this.spawnTimer = 0.45;
    this._syncHUD(true);
  }

  returnToBlank() {
    this.ui.closeGameOver();
    this.ui.setPauseVisible(false);
    this.ui.hideHint();
    this.ui.clearCallouts();

    this._clearEntities();
    this._resetRunState();

    this.phase = 'blank';
    this.blankClicks = 0;
    this.awakenProgress = 0;
    this.cameraTilt = 0;
    this.shakeAmount = 0;
    this.floorPlateMat.opacity = 0;
    this.rails.visible = false;
    this.rails.position.z = -0.35;
    this.playerMesh.visible = false;
    this._updateCameraTransform();

    this.ui.setPhase('blank');
    this.ui.setCursorHidden(false);
  }

  pause() {
    if (this.phase !== 'playing' && this.phase !== 'awakening') return;
    this._phaseBeforePause = this.phase;
    this.phase = 'paused';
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
    this.lastFrameTime = performance.now();
  }

  _resetRunState() {
    this.survivalTime = 0;
    this.score = 0;
    this.wave = 1;
    this.hp = this.maxHp;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.huntersWrecked = 0;
    this.hitStopTimer = 0;
    this.deathTimer = 0;
    this.shakeAmount = 0;
    this.lastHitSource = 'hand';

    this.player.vx = 0;
    this.player.vy = 0;
    this.player.dashReadyIn = 0;
    this.player.dashTimer = 0;
    this.player.dashVx = 0;
    this.player.dashVy = 0;
    this.player.invulnTimer = 0;

    this.spawnTimer = 0.65;
    this.marqueeTimer = 3.2;
  }

  _clearEntities() {
    for (const h of this.hunters) {
      this.scene.remove(h.mesh);
      if (h.laser) this.scene.remove(h.laser);
    }
    this.hunters = [];

    for (const w of this.warnings) {
      this.scene.remove(w.mesh);
    }
    this.warnings = [];

    for (const m of this.marquees) {
      this.scene.remove(m.mesh);
    }
    this.marquees = [];

    this.effects.clear();
  }

  // ==================== Player Actions ====================

  triggerDash() {
    if (this.phase !== 'playing' && this.phase !== 'awakening') return;
    if (this.player.dashReadyIn > 0 || this.player.dashTimer > 0) return;

    // Dismiss tutorial hint on first dash
    if (!this.hintDismissed) {
      this.hintDismissed = true;
      this.ui.hideHint();
    }

    // Choose dash direction: pointer vector if meaningfully away, else movement heading
    let dx = this.pointerTarget.x - this.player.x;
    let dy = this.pointerTarget.y - this.player.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.25) {
      dx /= dist;
      dy /= dist;
    } else {
      const speed = Math.hypot(this.player.vx, this.player.vy);
      if (speed > 0.4) {
        dx = this.player.vx / speed;
        dy = this.player.vy / speed;
      } else {
        dx = this.player.headingX;
        dy = this.player.headingY;
      }
    }

    const dashSpeed = 20.5 * this.arenaScale;
    this.player.dashVx = dx * dashSpeed;
    this.player.dashVy = dy * dashSpeed;
    this.player.dashTimer = this.player.dashDuration;
    this.player.dashReadyIn = this.player.dashCooldown;
    this.player.dashGhostAccum = 0;
    this.player.headingX = dx;
    this.player.headingY = dy;

    this.sound.playDash();
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.COBALT, 0.3, 2.5, 0.38, 0.85);
    this.effects.spawnDebris(this.player.x, this.player.y, 0.2, 8, [COLORS.COBALT, COLORS.INK, COLORS.WHITE], 3.5, [0.06, 0.11]);
    this.shakeAmount = Math.max(this.shakeAmount, 0.08);
  }

  // ==================== Spawning & Waves ====================

  _pickSpawnEdge() {
    // 0: left, 1: right, 2: top, 3: bottom
    const side = Math.floor(Math.random() * 4);
    const marginW = this.arenaHalfW * 0.82;
    const marginH = this.arenaHalfH * 0.82;

    let x = 0;
    let y = 0;
    let inX = 0;
    let inY = 0;

    if (side === 0) {
      x = -this.arenaHalfW;
      y = (Math.random() * 2 - 1) * marginH;
      inX = 1;
    } else if (side === 1) {
      x = this.arenaHalfW;
      y = (Math.random() * 2 - 1) * marginH;
      inX = -1;
    } else if (side === 2) {
      x = (Math.random() * 2 - 1) * marginW;
      y = this.arenaHalfH;
      inY = -1;
    } else {
      x = (Math.random() * 2 - 1) * marginW;
      y = -this.arenaHalfH;
      inY = 1;
    }

    // Avoid spawning immediately on top of the player
    if (Math.hypot(x - this.player.x, y - this.player.y) < 3.2) {
      x = -x;
      y = -y;
      inX = -inX;
      inY = -inY;
    }

    return { x, y, inX, inY };
  }

  _queueHunterSpawn(type) {
    const edge = this._pickSpawnEdge();
    const warnMesh = createWarningMesh();
    warnMesh.position.set(edge.x, edge.y, 0.06);
    warnMesh.rotation.z = Math.atan2(edge.inY, edge.inX);
    this.scene.add(warnMesh);

    this.warnings.push({
      type,
      edge,
      mesh: warnMesh,
      age: 0,
      duration: 0.6
    });
  }

  _spawnHunter(type, edge) {
    const id = this.nextEntityId++;
    const startX = edge.x - edge.inX * 0.9;
    const startY = edge.y - edge.inY * 0.9;
    const angleToPlayer = Math.atan2(this.player.y - startY, this.player.x - startX);

    if (type === 'hand') {
      const mesh = createHandMesh();
      mesh.position.set(startX, startY, 0);
      mesh.rotation.z = angleToPlayer;
      this.scene.add(mesh);

      const speed = (3.45 + Math.min(1.5, (this.wave - 1) * 0.25)) * this.arenaScale;
      this.hunters.push({
        id,
        type: 'hand',
        mesh,
        x: startX,
        y: startY,
        vx: edge.inX * speed,
        vy: edge.inY * speed,
        speed,
        radius: 0.56,
        enterGrace: 0.4,
        age: 0,
        basePoints: 100
      });
    } else if (type === 'button') {
      const label = getButtonLabel(this.buttonLabelIdx++);
      const mesh = createButtonMesh(label);
      mesh.position.set(startX, startY, 0);
      this.scene.add(mesh);

      const laser = mesh.userData.laser;
      this.scene.add(laser);

      this.hunters.push({
        id,
        type: 'button',
        label,
        mesh,
        laser,
        x: startX,
        y: startY,
        vx: edge.inX * 3.8,
        vy: edge.inY * 3.8,
        radius: 0.66,
        enterGrace: 0.35,
        age: 0,
        state: 'entering', // 'entering' | 'locking' | 'lunging' | 'recovering'
        stateTimer: 0.45,
        aimX: edge.inX,
        aimY: edge.inY,
        lungeSpeed: (15.2 + Math.min(3.5, (this.wave - 2) * 0.65)) * this.arenaScale,
        lungesLeft: 2,
        chainKills: 0,
        basePoints: 150
      });
    } else if (type === 'modal') {
      const title = getModalTitle(this.modalTitleIdx++);
      const pullRadius = 3.8 * this.arenaScale;
      const mesh = createModalMesh(title, pullRadius);
      mesh.position.set(startX, startY, 0);
      this.scene.add(mesh);

      this.hunters.push({
        id,
        type: 'modal',
        title,
        mesh,
        x: startX,
        y: startY,
        vx: edge.inX * 1.9,
        vy: edge.inY * 1.9,
        speed: 1.5 * this.arenaScale,
        radius: 0.86,
        pullRadius,
        enterGrace: 0.45,
        age: 0,
        basePoints: 150
      });
    }
  }

  _spawnMarqueeTrap() {
    const mesh = createMarqueeMesh();
    const targetW = (3.2 + Math.random() * 0.9) * this.arenaScale;
    const targetH = (2.2 + Math.random() * 0.8) * this.arenaScale;

    // Aim slightly ahead of player's current motion so it creates exciting spatial tension
    const leadX = this.player.x + clamp(this.player.vx * 0.25, -1.6, 1.6);
    const leadY = this.player.y + clamp(this.player.vy * 0.25, -1.6, 1.6);

    const cx = clamp(leadX, -this.arenaHalfW + targetW * 0.55, this.arenaHalfW - targetW * 0.55);
    const cy = clamp(leadY, -this.arenaHalfH + targetH * 0.55, this.arenaHalfH - targetH * 0.55);

    // Drag expands smoothly from a random corner anchor just like dragging on a desktop!
    const anchorSignX = Math.random() < 0.5 ? -1 : 1;
    const anchorSignY = Math.random() < 0.5 ? -1 : 1;
    const anchorX = cx + anchorSignX * targetW * 0.5;
    const anchorY = cy + anchorSignY * targetH * 0.5;

    mesh.position.set(anchorX, anchorY, 0);
    mesh.userData.updateRect(0.1, 0.1);
    this.scene.add(mesh);

    this.marquees.push({
      mesh,
      anchorX,
      anchorY,
      anchorSignX,
      anchorSignY,
      targetW,
      targetH,
      cx: anchorX,
      cy: anchorY,
      curW: 0.1,
      curH: 0.1,
      age: 0,
      duration: 1.2,
      snapped: false,
      fadeAge: 0,
      fadeDuration: 0.32,
      lastTickIdx: -1
    });
  }

  _pickNextHunterType() {
    const modalCount = this.hunters.filter((h) => h.type === 'modal').length +
      this.warnings.filter((w) => w.type === 'modal').length;
    const buttonCount = this.hunters.filter((h) => h.type === 'button').length +
      this.warnings.filter((w) => w.type === 'button').length;

    if (this.wave === 1) return 'hand';
    if (this.wave === 2) {
      if (buttonCount === 0 && Math.random() < 0.45) return 'button';
      return Math.random() < 0.34 ? 'button' : 'hand';
    }
    if (this.wave === 3) {
      const r = Math.random();
      if (r < 0.36 && buttonCount < 2) return 'button';
      return 'hand';
    }
    // Wave 4+: all types!
    const r = Math.random();
    if (r < 0.24 && modalCount < 2) return 'modal';
    if (r < 0.56 && buttonCount < 2) return 'button';
    return 'hand';
  }

  // ==================== World-to-Screen Callout Helper ====================

  _spawnCallout(worldX, worldY, text, variant = 'smash') {
    this._projVec.set(worldX, worldY, 0.5).project(this.camera);
    const sx = (this._projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-this._projVec.y * 0.5 + 0.5) * window.innerHeight;
    this.ui.spawnCallout(sx, sy, text, variant);
  }

  // ==================== Scoring & Damage ====================

  _awardSmash(x, y, basePoints, labelPrefix = 'SMASH!', variant = 'smash', countWrecked = 1) {
    if (this.comboTimer > 0) {
      this.combo = Math.min(8, this.combo + 1);
    } else {
      this.combo = 1;
    }
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 4.2;

    const gained = Math.round(basePoints * this.combo);
    this.score += gained;
    this.huntersWrecked += countWrecked;

    const text = this.combo > 1 ? `${labelPrefix} +${gained} ×${this.combo}` : `${labelPrefix} +${gained}`;
    this._spawnCallout(x, y, text, this.combo >= 3 ? 'multi' : variant);
    this.sound.playSmash(this.combo);
    this.hitStopTimer = this.reducedMotion ? 0 : 0.042;
    this.shakeAmount = Math.max(this.shakeAmount, 0.2 + Math.min(0.18, this.combo * 0.03));
  }

  _destroyHunter(hunter, palette = null) {
    this.scene.remove(hunter.mesh);
    if (hunter.laser) this.scene.remove(hunter.laser);

    const colors =
      palette ||
      (hunter.type === 'modal'
        ? [COLORS.COBALT, COLORS.WHITE, COLORS.INK]
        : hunter.type === 'button'
        ? [COLORS.VERMILION, COLORS.WHITE, COLORS.INK]
        : [COLORS.INK, COLORS.INK, COLORS.WHITE, COLORS.VERMILION]);

    this.effects.spawnDebris(hunter.x, hunter.y, 0.25, 18, colors, 6.2, [0.1, 0.22]);
    this.effects.spawnRing(
      hunter.x,
      hunter.y,
      hunter.type === 'modal' ? COLORS.COBALT : COLORS.INK,
      0.32,
      2.3,
      0.42,
      0.78
    );
  }

  _damagePlayer(sourceType) {
    if (this.player.invulnTimer > 0 || this.player.dashTimer > 0) return;
    if (this.phase !== 'playing' && this.phase !== 'awakening') return;

    this.hp = Math.max(0, this.hp - 1);
    this.lastHitSource = sourceType;
    this.combo = 1;
    this.comboTimer = 0;

    this.ui.flashHpLoss(this.hp);
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.VERMILION, 0.3, 3.2, 0.45, 0.9);

    if (this.hp <= 0) {
      this._triggerDeath();
      return;
    }

    this.player.invulnTimer = 1.05;
    this.sound.playHit();
    this.hitStopTimer = this.reducedMotion ? 0 : 0.055;
    this.shakeAmount = Math.max(this.shakeAmount, 0.34);
    this._spawnCallout(this.player.x, this.player.y, 'SHIELD HIT!', 'hit');

    // Protective radial knockback so player never gets unfairly stacked
    for (const h of this.hunters) {
      const dx = h.x - this.player.x;
      const dy = h.y - this.player.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 3.8) {
        const push = (1 - d / 3.8) * 11.5;
        h.vx += (dx / d) * push;
        h.vy += (dy / d) * push;
        if (h.type === 'button' && h.state === 'lunging') {
          h.state = 'recovering';
          h.stateTimer = 0.7;
          h.vx *= 0.35;
          h.vy *= 0.35;
        }
      }
    }
  }

  _triggerDeath() {
    this.phase = 'dying';
    this.deathTimer = 0.85;
    this.playerMesh.visible = false;
    this.sound.playGameOver();
    this.shakeAmount = 0.42;

    this.effects.spawnDebris(
      this.player.x,
      this.player.y,
      0.28,
      36,
      [COLORS.INK, COLORS.INK, COLORS.COBALT, COLORS.VERMILION, COLORS.WHITE],
      7.2,
      [0.09, 0.2]
    );
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.VERMILION, 0.25, 3.6, 0.65, 0.92);
    this.effects.spawnRing(this.player.x, this.player.y, COLORS.INK, 0.15, 2.5, 0.55, 0.75);

    this.ui.setCursorHidden(false);
    this.ui.hideHint();
  }

  _finishGameOver() {
    this.phase = 'gameover';
    const finalScore = Math.floor(this.score);
    const isNewBest = finalScore > this.bestScore;
    if (isNewBest) {
      this.bestScore = finalScore;
      this._saveBestScore(this.bestScore);
    }

    this.ui.setPhase('gameover');
    this.ui.openGameOver({
      time: this.survivalTime,
      score: finalScore,
      bestScore: this.bestScore,
      isNewBest,
      wrecked: this.huntersWrecked,
      wave: this.wave,
      maxCombo: this.maxCombo,
      reason: CAPTURE_REASONS[this.lastHitSource] || CAPTURE_REASONS.hand
    });
  }

  // ==================== Frame Update ====================

  _loop(now) {
    this.rafId = requestAnimationFrame(this._loop);

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.phase === 'paused') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.time += rawDt;

    // Hit-stop micro-freeze for tactile impact
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.shakeAmount = Math.max(0, this.shakeAmount - rawDt * 1.6);
      this._updateCameraTransform();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    let dt = rawDt;
    if (this.phase === 'dying') {
      // Dramatic slow-motion shatter
      dt = rawDt * 0.26;
      this.deathTimer -= rawDt;
      this.effects.update(dt);
      this.shakeAmount = Math.max(0, this.shakeAmount - rawDt * 0.9);
      this._updateCameraTransform();
      this.renderer.render(this.scene, this.camera);
      if (this.deathTimer <= 0) {
        this._finishGameOver();
      }
      return;
    }

    if (this.phase === 'awakening') {
      this.awakenProgress = Math.min(1, this.awakenProgress + dt / 0.85);
      const eased = easeOutCubic(this.awakenProgress);
      this.cameraTilt = lerp(0, this.targetTilt, eased);
      this.rails.position.z = lerp(-0.35, 0, eased);
      this.floorPlateMat.opacity = eased;

      const s = lerp(0.25, 1, easeOutCubic(Math.min(1, this.awakenProgress * 1.8)));
      this.playerMesh.scale.set(s, s, s);

      this._updateCameraTransform();
      if (this.pointerHasMoved) {
        this._raycastPointer();
      }

      if (this.awakenProgress >= 1) {
        this.phase = 'playing';
        this.ui.setPhase('playing');
      }
    }

    if (this.phase === 'awakening' || this.phase === 'playing') {
      this._updateGameplay(dt);
    } else if (this.phase === 'blank') {
      this.effects.update(dt);
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.2);
      this._updateCameraTransform();
    } else if (this.phase === 'gameover') {
      this.effects.update(dt);
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.4);
      this._updateCameraTransform();
    }

    this.renderer.render(this.scene, this.camera);
  }

  _updateGameplay(dt) {
    // Survival timer & passive score
    this.survivalTime += dt;
    this.score += 10 * dt;

    // Auto-hide first-run hint after a few seconds
    if (!this.hintDismissed && this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) {
        this.hintDismissed = true;
        this.ui.hideHint();
      }
    }

    // Wave progression every 12 seconds
    const nextWave = 1 + Math.floor(this.survivalTime / 12);
    if (nextWave > this.wave) {
      this.wave = nextWave;
      this.sound.playWaveUp();
      const msg = WAVE_ANNOUNCEMENTS[this.wave] || `WAVE ${this.wave} · 围捕加速！`;
      this.ui.showWaveBanner(msg);
    }

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) {
        this.combo = 1;
      }
    }

    // Update Player movement, Magnet Modal pull & Blink Dash
    this._updatePlayer(dt);

    // Update Spawners, Edge Warnings, Hunters & Marquee Traps
    this._updateSpawners(dt);
    this._updateWarnings(dt);
    this._updateHunters(dt);
    this._updateMarquees(dt);
    this._resolveCollisions();

    // Update Particles & Camera
    this.effects.update(dt);
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.5);
    this._updateCameraTransform();

    this._syncHUD(false);
  }

  _updatePlayer(dt) {
    const p = this.player;
    p.dashReadyIn = Math.max(0, p.dashReadyIn - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);

    const prevX = p.x;
    const prevY = p.y;

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      const t = p.dashTimer / p.dashDuration;
      const factor = 0.45 + 0.55 * t;
      p.x += p.dashVx * factor * dt;
      p.y += p.dashVy * factor * dt;

      // Sync target with dash landing so Spacebar / mobile tap-dash never snaps backward
      const pad = 0.42;
      this.pointerTarget.x = clamp(p.x, -this.arenaHalfW + pad, this.arenaHalfW - pad);
      this.pointerTarget.y = clamp(p.y, -this.arenaHalfH + pad, this.arenaHalfH - pad);

      p.dashGhostAccum += dt;
      if (p.dashGhostAccum >= 0.032) {
        p.dashGhostAccum = 0;
        this.effects.spawnGhost(p.x, p.y, 0.24, this.playerMesh.rotation.z);
      }
    } else {
      // High-responsiveness 1-to-1 follow on Z = 0
      const followRate = 1 - Math.exp(-32 * dt);
      p.x = lerp(p.x, this.pointerTarget.x, followRate);
      p.y = lerp(p.y, this.pointerTarget.y, followRate);

      // Apply gentle magnetic pull from nearby Magnet Modals
      for (const h of this.hunters) {
        if (h.type !== 'modal') continue;
        const dx = h.x - p.x;
        const dy = h.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.2 && dist < h.pullRadius) {
          const proximity = 1 - dist / h.pullRadius;
          const pullStrength = (2.1 + proximity * 5.2) * this.arenaScale;
          p.x += (dx / dist) * pullStrength * dt;
          p.y += (dy / dist) * pullStrength * dt;
        }
      }
    }

    // Clamp cleanly inside architectural rails
    const pad = 0.42;
    p.x = clamp(p.x, -this.arenaHalfW + pad, this.arenaHalfW - pad);
    p.y = clamp(p.y, -this.arenaHalfH + pad, this.arenaHalfH - pad);

    p.vx = (p.x - prevX) / Math.max(0.001, dt);
    p.vy = (p.y - prevY) / Math.max(0.001, dt);
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 0.5) {
      p.headingX = p.vx / speed;
      p.headingY = p.vy / speed;
    }

    // Animate sculptural 3D cursor mesh
    const hoverZ = 0.28 + Math.sin(this.time * 4.5) * (this.reducedMotion ? 0 : 0.035) + (p.dashTimer > 0 ? 0.14 : 0);
    this.playerMesh.position.set(p.x, p.y, hoverZ);

    // Subtle tactile 3D tilt/bank while sweeping across paper
    if (!this.reducedMotion) {
      this.playerMesh.rotation.x = clamp(-p.vy * 0.022, -0.32, 0.32);
      this.playerMesh.rotation.y = clamp(p.vx * 0.022, -0.32, 0.32);
    } else {
      this.playerMesh.rotation.set(0, 0, 0);
    }

    // Readiness cobalt halo + gem glow
    const ud = this.playerMesh.userData;
    const isDashReady = p.dashReadyIn <= 0;
    if (isDashReady) {
      ud.readyRingMat.opacity = 0.36 + 0.16 * Math.sin(this.time * 5.2);
      ud.readyRing.scale.setScalar(1 + 0.06 * Math.sin(this.time * 5.2));
      ud.gemMat.color.setHex(COLORS.COBALT);
    } else {
      const charge = 1 - p.dashReadyIn / p.dashCooldown;
      ud.readyRingMat.opacity = 0.08 + charge * 0.12;
      ud.readyRing.scale.setScalar(0.75 + charge * 0.25);
      ud.gemMat.color.setHex(0x888888);
    }

    // Invulnerability / dash visual feedback
    if (p.dashTimer > 0) {
      ud.shieldRingMat.color.setHex(COLORS.COBALT);
      ud.shieldRingMat.opacity = 0.78;
      ud.shieldRing.scale.setScalar(1.15);
      ud.bodyMat.color.setHex(COLORS.COBALT);
    } else if (p.invulnTimer > 0) {
      const blink = Math.sin(this.time * 38) > 0;
      ud.shieldRingMat.color.setHex(COLORS.VERMILION);
      ud.shieldRingMat.opacity = blink ? 0.65 : 0.12;
      ud.shieldRing.scale.setScalar(1.05);
      ud.bodyMat.color.setHex(blink ? COLORS.VERMILION : COLORS.INK);
    } else {
      ud.shieldRingMat.opacity = 0;
      ud.bodyMat.color.setHex(COLORS.INK);
    }
  }

  _updateSpawners(dt) {
    // Max simultaneous physical hunters scales gently with wave
    const maxHunters = Math.min(7, 2 + this.wave);
    const activeTotal = this.hunters.length + this.warnings.length;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && activeTotal < maxHunters) {
      const type = this._pickNextHunterType();
      this._queueHunterSpawn(type);

      // Faster onboarding for first 2 hands so player can test Smash immediately!
      if (this.survivalTime < 4.5 && activeTotal < 2) {
        this.spawnTimer = 1.6;
      } else {
        const baseInterval = Math.max(1.25, 2.85 - (this.wave - 1) * 0.28);
        this.spawnTimer = baseInterval * (0.85 + Math.random() * 0.3);
      }
    }

    // Marquee Trap spawner (active from Wave 3+)
    if (this.wave >= 3) {
      this.marqueeTimer -= dt;
      if (this.marqueeTimer <= 0 && this.marquees.length < 2) {
        this._spawnMarqueeTrap();
        this.marqueeTimer = Math.max(2.9, 5.2 - (this.wave - 3) * 0.45);
      }
    }
  }

  _updateWarnings(dt) {
    for (let i = this.warnings.length - 1; i >= 0; i--) {
      const w = this.warnings[i];
      w.age += dt;

      const pulse = 1 + 0.25 * Math.sin(w.age * 28);
      w.mesh.scale.setScalar(pulse);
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
        this._updateHand(h, dt);
      } else if (h.type === 'button') {
        const alive = this._updateButton(h, dt);
        if (!alive) {
          this.scene.remove(h.mesh);
          if (h.laser) this.scene.remove(h.laser);
          this.hunters.splice(i, 1);
          continue;
        }
      } else if (h.type === 'modal') {
        this._updateModal(h, dt);
      }
    }
  }

  _updateHand(h, dt) {
    const dx = this.player.x - h.x;
    const dy = this.player.y - h.y;
    const dist = Math.hypot(dx, dy) || 1;
    const desiredVx = (dx / dist) * h.speed;
    const desiredVy = (dy / dist) * h.speed;

    // Deliberate steering inertia makes baiting hands into each other feel super crisp!
    const steer = 1 - Math.exp(-3.1 * dt);
    h.vx = lerp(h.vx, desiredVx, steer);
    h.vy = lerp(h.vy, desiredVy, steer);

    h.x += h.vx * dt;
    h.y += h.vy * dt;

    // Keep inside rails once entered
    if (h.enterGrace <= 0) {
      const pad = 0.48;
      h.x = clamp(h.x, -this.arenaHalfW + pad, this.arenaHalfW - pad);
      h.y = clamp(h.y, -this.arenaHalfH + pad, this.arenaHalfH - pad);
    }

    h.mesh.position.set(h.x, h.y, 0.04 + Math.abs(Math.sin(h.age * 6)) * 0.05);
    h.mesh.rotation.z = Math.atan2(h.vy, h.vx);

    // Grabbing finger animation
    const grab = Math.sin(h.age * 9.5);
    for (const f of h.mesh.userData.fingers) {
      f.pivot.rotation.y = 0.14 + grab * 0.18 + f.idx * 0.03;
    }
    h.mesh.userData.thumbPivot.rotation.z = grab * 0.18;
  }

  _updateButton(h, dt) {
    const ud = h.mesh.userData;
    const padX = 0.96;
    const padY = 0.56;

    if (h.state === 'entering') {
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.stateTimer -= dt;
      h.mesh.position.set(h.x, h.y, 0);

      if (h.stateTimer <= 0) {
        h.state = 'locking';
        h.stateTimer = 0.65;
        h.vx = 0;
        h.vy = 0;
        const dx = this.player.x - h.x;
        const dy = this.player.y - h.y;
        const d = Math.hypot(dx, dy) || 1;
        h.aimX = dx / d;
        h.aimY = dy / d;
        this.sound.playLungeLock();
      }
    } else if (h.state === 'locking') {
      h.stateTimer -= dt;

      // Track player softly for the first 0.24s, then lock straight so player can dodge!
      if (h.stateTimer > 0.41) {
        const dx = this.player.x - h.x;
        const dy = this.player.y - h.y;
        const d = Math.hypot(dx, dy) || 1;
        h.aimX = lerp(h.aimX, dx / d, 1 - Math.exp(-10 * dt));
        h.aimY = lerp(h.aimY, dy / d, 1 - Math.exp(-10 * dt));
        const n = Math.hypot(h.aimX, h.aimY) || 1;
        h.aimX /= n;
        h.aimY /= n;
      }

      const progress = 1 - h.stateTimer / 0.65;
      const shake = this.reducedMotion ? 0 : Math.sin(this.time * 62) * 0.055 * progress;
      h.mesh.position.set(h.x + shake, h.y - shake * 0.6, 0.12 * progress);
      ud.baseMat.emissiveIntensity = 0.15 + progress * 0.75;

      // Update dotted crimson laser sightline, clipped precisely to the arena rail
      h.laser.visible = true;
      h.laser.position.set(h.x, h.y, 0.05);
      h.laser.rotation.z = Math.atan2(h.aimY, h.aimX);
      let maxDist = 24;
      if (Math.abs(h.aimX) > 0.001) {
        const edgeX = h.aimX > 0 ? this.arenaHalfW : -this.arenaHalfW;
        maxDist = Math.min(maxDist, Math.max(0.5, (edgeX - h.x) / h.aimX));
      }
      if (Math.abs(h.aimY) > 0.001) {
        const edgeY = h.aimY > 0 ? this.arenaHalfH : -this.arenaHalfH;
        maxDist = Math.min(maxDist, Math.max(0.5, (edgeY - h.y) / h.aimY));
      }
      const laserPos = h.laser.geometry.attributes.position.array;
      laserPos[3] = maxDist;
      h.laser.geometry.attributes.position.needsUpdate = true;
      h.laser.computeLineDistances();
      ud.laserMat.opacity = 0.45 + 0.5 * Math.sin(this.time * 36) * 0.5 + progress * 0.35;

      if (h.stateTimer <= 0) {
        h.state = 'lunging';
        h.stateTimer = 1.4;
        h.vx = h.aimX * h.lungeSpeed;
        h.vy = h.aimY * h.lungeSpeed;
        h.chainKills = 0;
        h.laser.visible = false;
        ud.baseMat.emissiveIntensity = 0.55;
        this.sound.playLungeFire();
        this.effects.spawnRing(h.x, h.y, COLORS.VERMILION, 0.3, 1.4, 0.28, 0.65);
      }
    } else if (h.state === 'lunging') {
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.stateTimer -= dt;
      h.mesh.position.set(h.x, h.y, 0.08);

      // Stop cleanly at opposite arena rail
      const hitWall =
        h.x < -this.arenaHalfW + padX ||
        h.x > this.arenaHalfW - padX ||
        h.y < -this.arenaHalfH + padY ||
        h.y > this.arenaHalfH - padY;

      if (hitWall || h.stateTimer <= 0) {
        h.x = clamp(h.x, -this.arenaHalfW + padX, this.arenaHalfW - padX);
        h.y = clamp(h.y, -this.arenaHalfH + padY, this.arenaHalfH - padY);
        h.vx = 0;
        h.vy = 0;
        h.lungesLeft -= 1;
        h.state = 'recovering';
        h.stateTimer = 0.75;
        ud.baseMat.emissiveIntensity = 0.12;
        this.effects.spawnDebris(h.x, h.y, 0.16, 6, [COLORS.VERMILION, COLORS.INK], 3.2, [0.07, 0.12]);
      }
    } else if (h.state === 'recovering') {
      h.stateTimer -= dt;
      h.mesh.position.set(h.x, h.y, 0);
      if (h.stateTimer <= 0) {
        if (h.lungesLeft <= 0) {
          // Dissolve cleanly after its lunges if not smashed
          this.effects.spawnDebris(h.x, h.y, 0.18, 8, [COLORS.WHITE, COLORS.INK], 2.5, [0.08, 0.13]);
          return false;
        }
        h.state = 'locking';
        h.stateTimer = 0.65;
        const dx = this.player.x - h.x;
        const dy = this.player.y - h.y;
        const d = Math.hypot(dx, dy) || 1;
        h.aimX = dx / d;
        h.aimY = dy / d;
        this.sound.playLungeLock();
      }
    }

    return true;
  }

  _updateModal(h, dt) {
    const dx = this.player.x - h.x;
    const dy = this.player.y - h.y;
    const dist = Math.hypot(dx, dy) || 1;

    const desiredVx = (dx / dist) * h.speed;
    const desiredVy = (dy / dist) * h.speed;
    const steer = 1 - Math.exp(-1.5 * dt);
    h.vx = lerp(h.vx, desiredVx, steer);
    h.vy = lerp(h.vy, desiredVy, steer);

    h.x += h.vx * dt;
    h.y += h.vy * dt;

    if (h.enterGrace <= 0) {
      const padX = 1.05;
      const padY = 0.85;
      h.x = clamp(h.x, -this.arenaHalfW + padX, this.arenaHalfW - padX);
      h.y = clamp(h.y, -this.arenaHalfH + padY, this.arenaHalfH - padY);
    }

    const bob = this.reducedMotion ? 0 : Math.sin(h.age * 3.1) * 0.04;
    h.mesh.position.set(h.x, h.y, bob);

    // Animate inward-pulling cobalt magnetic rings
    const ud = h.mesh.userData;
    for (const pr of ud.pulseRings) {
      const cycle = (this.time * 0.72 + pr.phase) % 1;
      const r = lerp(ud.pullRadius, 0.75, cycle);
      pr.mesh.scale.set(r, r, 1);
      pr.mat.opacity = Math.sin(cycle * Math.PI) * 0.34;
    }
  }

  _updateMarquees(dt) {
    for (let i = this.marquees.length - 1; i >= 0; i--) {
      const m = this.marquees[i];
      const ud = m.mesh.userData;

      if (!m.snapped) {
        m.age += dt;
        const t = clamp(m.age / m.duration, 0, 1);
        const eased = easeOutCubic(Math.min(1, t * 1.18));

        m.curW = Math.max(0.14, m.targetW * eased);
        m.curH = Math.max(0.14, m.targetH * eased);
        m.cx = m.anchorX - m.anchorSignX * m.curW * 0.5;
        m.cy = m.anchorY - m.anchorSignY * m.curH * 0.5;

        m.mesh.position.set(m.cx, m.cy, 0);
        ud.updateRect(m.curW, m.curH);

        // Telegraph ticks & color shift during the final 0.36s before snap
        const remaining = m.duration - m.age;
        if (remaining < 0.36) {
          const flash = Math.floor(m.age * 16) % 2 === 0;
          ud.setColor(flash ? COLORS.VERMILION : COLORS.AMBER, flash ? 0.2 : 0.12);
          const tickIdx = Math.floor((0.36 - remaining) / 0.12);
          if (tickIdx !== m.lastTickIdx) {
            m.lastTickIdx = tickIdx;
            this.sound.playTrapTick(true);
          }
        } else {
          ud.setColor(COLORS.COBALT, 0.11 + eased * 0.06);
          const tickIdx = Math.floor(m.age / 0.42);
          if (tickIdx !== m.lastTickIdx) {
            m.lastTickIdx = tickIdx;
            this.sound.playTrapTick(false);
          }
        }

        if (m.age >= m.duration) {
          this._snapMarquee(m);
        }
      } else {
        m.fadeAge += dt;
        const f = clamp(m.fadeAge / m.fadeDuration, 0, 1);
        ud.snapMat.opacity = 0.52 * (1 - f);
        ud.borderMat.opacity = 0.9 * (1 - f);
        ud.fillMat.opacity = 0.12 * (1 - f);
        ud.handleMat.opacity = 1 - f;
        if (m.fadeAge >= m.fadeDuration) {
          this.scene.remove(m.mesh);
          this.marquees.splice(i, 1);
        }
      }
    }
  }

  _snapMarquee(m) {
    m.snapped = true;
    m.fadeAge = 0;
    const ud = m.mesh.userData;
    ud.setColor(COLORS.VERMILION, 0.24);
    ud.snapMat.opacity = 0.52;
    this.sound.playTrapSnap();

    const halfW = m.curW * 0.5;
    const halfH = m.curH * 0.5;

    // Crisp corner snap sparks on the paper floor
    this.effects.spawnDebris(m.cx - halfW, m.cy - halfH, 0.08, 3, [COLORS.VERMILION, COLORS.INK], 2.6, [0.06, 0.1]);
    this.effects.spawnDebris(m.cx + halfW, m.cy + halfH, 0.08, 3, [COLORS.VERMILION, COLORS.INK], 2.6, [0.06, 0.1]);

    // Check if player cursor is trapped inside the snapped selection rectangle!
    const px = this.player.x;
    const py = this.player.y;
    if (Math.abs(px - m.cx) <= halfW && Math.abs(py - m.cy) <= halfH) {
      this._damagePlayer('marquee');
    }

    // Clever bonus: hunters caught inside the snapped selection box get Selected & Deleted!
    for (let j = this.hunters.length - 1; j >= 0; j--) {
      const h = this.hunters[j];
      if (Math.abs(h.x - m.cx) <= halfW + 0.15 && Math.abs(h.y - m.cy) <= halfH + 0.15) {
        this._destroyHunter(h, [COLORS.EMERALD, COLORS.INK, COLORS.WHITE]);
        this.hunters.splice(j, 1);
        this._awardSmash(h.x, h.y, 120, 'DEL!', 'delete', 1);
      }
    }
  }

  _resolveCollisions() {
    // 1. Signature Hunter-vs-Hunter SMASH mechanic!
    const toRemove = new Set();

    for (let i = 0; i < this.hunters.length; i++) {
      const a = this.hunters[i];
      if (toRemove.has(a.id) || a.enterGrace > 0) continue;

      for (let j = i + 1; j < this.hunters.length; j++) {
        const b = this.hunters[j];
        if (toRemove.has(b.id) || b.enterGrace > 0) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;

        if (dx * dx + dy * dy <= minDist * minDist) {
          const midX = (a.x + b.x) * 0.5;
          const midY = (a.y + b.y) * 0.5;

          // Bowling-ball Lunge Button plows straight through Grabby Hands!
          const aLunging = a.type === 'button' && a.state === 'lunging';
          const bLunging = b.type === 'button' && b.state === 'lunging';

          if (aLunging && b.type === 'hand') {
            toRemove.add(b.id);
            a.chainKills += 1;
            const label = a.chainKills >= 2 ? 'MULTI-PLOW!' : 'PLOWED!';
            this._awardSmash(b.x, b.y, 130, label, 'multi', 1);
          } else if (bLunging && a.type === 'hand') {
            toRemove.add(a.id);
            b.chainKills += 1;
            const label = b.chainKills >= 2 ? 'MULTI-PLOW!' : 'PLOWED!';
            this._awardSmash(a.x, a.y, 130, label, 'multi', 1);
          } else {
            // Classic mutual SMASH & SHATTER!
            toRemove.add(a.id);
            toRemove.add(b.id);
            const pts = Math.round((a.basePoints + b.basePoints) * 0.55);
            this._awardSmash(midX, midY, pts, 'SMASH!', 'smash', 2);
            this.effects.spawnRing(midX, midY, COLORS.AMBER, 0.35, 2.9, 0.45, 0.72);
            break;
          }
        }
      }
    }

    if (toRemove.size > 0) {
      for (let i = this.hunters.length - 1; i >= 0; i--) {
        const h = this.hunters[i];
        if (toRemove.has(h.id)) {
          this._destroyHunter(h);
          this.hunters.splice(i, 1);
        }
      }
    }

    // 2. Hunter-vs-Player collision
    if (this.player.invulnTimer <= 0 && this.player.dashTimer <= 0) {
      for (const h of this.hunters) {
        const dx = this.player.x - h.x;
        const dy = this.player.y - h.y;
        // Slightly generous hitbox for crisp fair dodging
        const hitDist = this.player.radius + h.radius * 0.86;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          this._damagePlayer(h.type);
          break;
        }
      }
    }
  }

  _syncHUD(force) {
    const dashRatio = this.player.dashReadyIn <= 0
      ? 1
      : clamp(1 - this.player.dashReadyIn / this.player.dashCooldown, 0, 1);

    this.ui.updateHUD({
      time: this.survivalTime,
      score: Math.floor(this.score),
      wave: this.wave,
      hp: this.hp,
      combo: this.combo,
      comboActive: this.combo > 1 && this.comboTimer > 0,
      dashRatio,
      dashReady: this.player.dashReadyIn <= 0,
      force
    });
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.renderer.dispose();
  }
}
