import * as THREE from 'three';
import { clamp, createLoop, lerp, store, watchReducedMotion } from '../../../src/shared/core.js';
import { guardWebGLContext, isMobileViewport } from '../../../src/shared/three-kit.js';
import {
  createGateBannerTexture,
  createHurdleTexture,
  createShardTexture,
  createSlopePaperTexture,
  createSphereTexture,
  createWallTexture
} from './textures.js';

const LANE_XS = [-3.35, 0, 3.35];
const HALF_PLAY_X = 4.65;
const BALL_R = 0.62;
const GRAVITY = 44.0;
const JUMP_VEL = 16.4;
const SLOPE_PITCH = -0.18;
const TRAIL_SEGS = 42;
const MAX_DEBRIS = 220;
const BEST_KEY = 'lmzz_tos_best_clause';

export class TosRunnerGame {
  constructor(canvas, sound, callbacks = {}) {
    this.canvas = canvas;
    this.sound = sound;
    this.cb = callbacks;
    this.state = 'disguise';
    this.contextLost = false;
    this.reducedMotion = watchReducedMotion((m) => { this.reducedMotion = m; });
    this.bestClause = Math.max(1, store.getNum(BEST_KEY, 1));

    this.keys = { left: false, right: false };
    this.pointer = { active: false, id: null, sx: 0, sy: 0, lx: 0, ly: 0, t0: 0, moved: 0, jumpUsed: false };
    this.hasSteered = false;
    this.hasJumped = false;
    this.entities = [];
    this.trailPts = [];
    this.debrisPool = [];
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();

    this._initScene();
    this._initSlope();
    this._initPlayer();
    this._initTrail();
    this._initDebris();
    this._initAssets();
    this._resetRunState();
    this._bindEvents();
    this._onResize();

    // Power-saving rAF loop: stays completely stopped while disguised, paused, hidden, or settled
    this.loop = createLoop((dt) => this._tick(dt), {
      onVisible: () => {
        if (!this.contextLost && (this.state === 'playing' || this.state === 'awakening')) this.loop.start();
      }
    });
  }

  _initScene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0xffffff, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.75 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this._unguardContext = guardWebGLContext(
      this.canvas,
      () => { this.contextLost = true; this.loop.stop(); },
      () => {
        this.contextLost = false;
        this._onResize();
        if (this.state === 'playing' || this.state === 'awakening') this.loop.start();
        else if (this.state !== 'disguise') this.renderer.render(this.scene, this.camera);
      }
    );

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);
    this.scene.fog = new THREE.Fog(0xffffff, 48, 126);

    this.camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.2, 220);
    this.camera.position.set(0, 5.4, 8.8);
    this.camera.lookAt(0, -1.8, -16);

    this.slopeGroup = new THREE.Group();
    this.slopeGroup.rotation.x = SLOPE_PITCH;
    this.scene.add(this.slopeGroup, new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.15));

    const mapRes = isMobileViewport() ? 1024 : 1536;
    const key = new THREE.DirectionalLight(0xffffff, 1.25);
    key.position.set(9, 26, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(mapRes, mapRes);
    Object.assign(key.shadow.camera, { near: 2, far: 90, left: -12, right: 12, top: 56, bottom: -16 });
    key.shadow.bias = -0.0008;

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rim.position.set(-10, 8, -14);
    this.slopeGroup.add(key, rim);
  }

  _initSlope() {
    this.paperTex = createSlopePaperTexture(this.renderer);

    const slope = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 160), new THREE.MeshBasicMaterial({ map: this.paperTex }));
    slope.rotation.x = -Math.PI / 2;
    slope.position.set(0, 0, -56);
    this.slopeGroup.add(slope);

    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(14, 160), new THREE.ShadowMaterial({ color: 0x0f172a, opacity: 0.16 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.015, -56);
    shadow.receiveShadow = true;
    this.slopeGroup.add(shadow);

    const addRails = (xs, w, h, y, color) => {
      const geo = new THREE.BoxGeometry(w, h, 160);
      const mat = new THREE.MeshBasicMaterial({ color });
      xs.forEach((x) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, -56);
        this.slopeGroup.add(m);
      });
    };
    addRails([-5.35, 5.35], 0.08, 0.04, 0.02, 0x111111);
    addRails([-5.85, 5.85], 0.04, 0.02, 0.01, 0xd4d4d8);

    this.marginMarkers = [];
    const mGeo = new THREE.BoxGeometry(0.5, 0.05, 0.12);
    const mMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    for (let i = 0; i < 14; i++) {
      for (const sx of [-5.65, 5.65]) {
        const tick = new THREE.Mesh(mGeo, mMat);
        tick.position.set(sx, 0.025, 8 - i * 11);
        this.slopeGroup.add(tick);
        this.marginMarkers.push(tick);
      }
    }
  }

  _initPlayer() {
    this.playerPivot = new THREE.Group();
    this.playerPivot.position.set(0, BALL_R, 0);
    this.slopeGroup.add(this.playerPivot);

    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 36, 28),
      new THREE.MeshPhysicalMaterial({
        map: createSphereTexture(this.renderer),
        color: 0xffffff,
        roughness: 0.14,
        metalness: 0.22,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        emissive: new THREE.Color(0x1d4ed8),
        emissiveIntensity: 0.2
      })
    );
    this.ballMesh.castShadow = true;
    this.playerPivot.add(this.ballMesh);

    this.haloMat = new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.35 });
    this.haloMesh = new THREE.Mesh(new THREE.TorusGeometry(BALL_R + 0.14, 0.028, 10, 36), this.haloMat);
    this.haloMesh.rotation.x = Math.PI / 2;
    this.playerPivot.add(this.haloMesh);
  }

  _initTrail() {
    this.trailPts = Array.from({ length: TRAIL_SEGS }, (_, i) => ({ x: 0, y: 0.08, z: i * 0.25 }));
    this.trailPos = new Float32Array(TRAIL_SEGS * 6);
    this.trailCol = new Float32Array(TRAIL_SEGS * 6);
    const idx = [];
    for (let i = 0; i < TRAIL_SEGS - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3));
    geo.setIndex(idx);
    this.trailMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
    this.trailMesh.frustumCulled = false;
    this.slopeGroup.add(this.trailMesh);
  }

  _initDebris() {
    this.debrisMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.1 }),
      MAX_DEBRIS
    );
    this.debrisMesh.castShadow = true;
    this.debrisMesh.frustumCulled = false;
    this._dummy.position.set(0, -100, 0);
    this._dummy.scale.setScalar(0);
    this._dummy.updateMatrix();
    this._color.setHex(0x111111);
    this.debrisPool = Array.from({ length: MAX_DEBRIS }, (_, i) => {
      this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
      this.debrisMesh.setColorAt(i, this._color);
      return { active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, life: 0, maxLife: 1, scale: 1 };
    });
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.slopeGroup.add(this.debrisMesh);
  }

  _initAssets() {
    const side = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.05 });
    const cap = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.55 });
    const nFace = new THREE.MeshStandardMaterial({ map: createWallTexture(this.renderer, false), roughness: 0.35 });
    const wFace = new THREE.MeshStandardMaterial({ map: createWallTexture(this.renderer, true), roughness: 0.35 });

    this.assets = {
      wallNarrowGeo: new THREE.BoxGeometry(3.05, 2.55, 1.05),
      wallWideGeo: new THREE.BoxGeometry(6.35, 2.55, 1.05),
      wallNarrowMat: [side, side, cap, cap, nFace, nFace],
      wallWideMat: [side, side, cap, cap, wFace, wFace],
      hurdleBarGeo: new THREE.BoxGeometry(10.5, 0.62, 0.34),
      hurdleBarMat: new THREE.MeshStandardMaterial({ map: createHurdleTexture(this.renderer), roughness: 0.32, emissive: new THREE.Color(0xdc2626), emissiveIntensity: 0.22 }),
      hurdleLaserGeo: new THREE.BoxGeometry(10.5, 0.08, 0.38),
      hurdleLaserMat: new THREE.MeshBasicMaterial({ color: 0xff2e2e }),
      hurdlePostGeo: new THREE.BoxGeometry(0.32, 1.2, 0.42),
      hurdlePostMat: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.45 }),
      shardGeo: new THREE.BoxGeometry(1.32, 1.32, 1.32),
      shardMat: new THREE.MeshStandardMaterial({ map: createShardTexture(this.renderer), roughness: 0.22, metalness: 0.18, emissive: new THREE.Color(0xd97706), emissiveIntensity: 0.18 }),
      shardCageGeo: new THREE.EdgesGeometry(new THREE.BoxGeometry(1.56, 1.56, 1.56)),
      shardCageMat: new THREE.LineBasicMaterial({ color: 0x111111 }),
      gatePillarGeo: new THREE.BoxGeometry(0.7, 5.4, 0.85),
      gatePillarMat: new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.3, metalness: 0.1 }),
      gateBannerGeo: new THREE.BoxGeometry(11.6, 1.65, 0.75),
      gateBannerMat: new THREE.MeshStandardMaterial({ map: createGateBannerTexture(this.renderer), roughness: 0.3, emissive: new THREE.Color(0x059669), emissiveIntensity: 0.18 }),
      gateGlassGeo: new THREE.PlaneGeometry(10.4, 4.2),
      gateGlassMat: new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
    };
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._onResize());
    const active = () => this.state === 'playing' || this.state === 'awakening';

    window.addEventListener('keydown', (e) => {
      if (!active()) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.keys.left = true;
        this.targetX = null;
        this._markLearned('steered');
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.keys.right = true;
        this.targetX = null;
        this._markLearned('steered');
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        this.requestJump();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = false;
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!active() || (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse')) return;
      Object.assign(this.pointer, { active: true, id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, t0: performance.now(), moved: 0, jumpUsed: false });
      this.targetX = this.playerX;
    });

    window.addEventListener('pointermove', (e) => {
      const p = this.pointer;
      if (!p.active || e.pointerId !== p.id || !active()) return;
      const dx = e.clientX - p.lx;
      const dy = e.clientY - p.ly;
      p.lx = e.clientX;
      p.ly = e.clientY;
      p.moved += Math.hypot(dx, dy);

      const vw = Math.max(320, window.innerWidth || 800);
      this.targetX = clamp((this.targetX ?? this.playerX) + (dx / vw) * (vw < 700 ? 15.5 : 13.5), -HALF_PLAY_X, HALF_PLAY_X);
      if (Math.abs(e.clientX - p.sx) > 10) this._markLearned('steered');

      const totalDy = e.clientY - p.sy;
      if (!p.jumpUsed && totalDy < -32 && Math.abs(totalDy) > Math.abs(e.clientX - p.sx) * 1.15) {
        p.jumpUsed = true;
        this.requestJump();
      }
    });

    const onUp = (e) => {
      const p = this.pointer;
      if (!p.active || e.pointerId !== p.id) return;
      const isTap = p.moved < 14 && performance.now() - p.t0 < 260;
      p.active = false;
      p.id = null;
      if (isTap && active()) this.requestJump();
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  _onResize() {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 800;
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.85 ? 64 : aspect < 1.15 ? 58 : 52;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.state !== 'disguise' && !this.contextLost) this.renderer.render(this.scene, this.camera);
  }

  _markLearned(kind) {
    if (kind === 'steered') this.hasSteered = true;
    else this.hasJumped = true;
    if (this.hasSteered && this.hasJumped) this.cb.onControlsLearned?.();
  }

  requestJump() {
    this.jumpBuffer = 0.14;
    this._markLearned('jumped');
  }

  awakenFromDisguise() {
    this._resetRunState();
    this.state = 'awakening';
    this.awakenTimer = 0.58;
    this.playerX = 2.6;
    this.playerY = 5.4;
    this.playerVy = -4.5;
    this.isGrounded = false;
    this.targetX = 0;
    this._resetTrail(this.playerX, this.playerY + BALL_R);
    this._spawnDebris(2.2, 3.2, -1.5, 22, [0x2563eb, 0x111111, 0x60a5fa]);
    this.loop.start();
  }

  startFreshRun() {
    this._resetRunState();
    this.state = 'playing';
    this._resetTrail(0, BALL_R);
    this._spawnDebris(0, 0.6, 0, 14, [0x2563eb, 0x111111]);
    this._emitHud();
    this.loop.start();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.keys.left = this.keys.right = this.pointer.active = false;
    this.loop.stop();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.loop.start();
  }

  returnToDisguise() {
    this.loop.stop();
    this._resetRunState();
    this.state = 'disguise';
  }

  _resetRunState() {
    for (const ent of this.entities) this.slopeGroup.remove(ent.mesh);
    this.entities.length = 0;
    Object.assign(this, {
      clauseFloat: 1, clauseInt: 1, smashedCount: 0, smashCombo: 0, comboTimer: 0,
      elapsedRunTime: 0, cleared999: false, clearPosted: false, gateSpawned: false, speed: 29,
      playerX: 0, playerVx: 0, playerY: 0, playerVy: 0, isGrounded: true, jumpBuffer: 0,
      squashY: 1, squashVel: 0, haloGlow: 0, shakeAmp: 0, targetX: null, nextSpawnZ: -48, patternIndex: 0
    });
    this.keys.left = this.keys.right = this.pointer.active = false;
    this.playerPivot.visible = true;
    this.trailMesh.visible = true;
    this.playerPivot.position.set(0, BALL_R, 0);
    this.playerPivot.scale.set(1, 1, 1);
    this.playerPivot.rotation.set(0, 0, 0);
  }

  _resetTrail(x, y) {
    this.trailPts.forEach((p, i) => { p.x = x; p.y = Math.max(0.08, y - BALL_R * 0.4); p.z = i * 0.2; });
    this._rebuildTrail();
  }

  _spawnDebris(x, y, z, count, colors, speedMul = 1) {
    let spawned = 0;
    for (let i = 0; i < MAX_DEBRIS && spawned < count; i++) {
      const p = this.debrisPool[i];
      if (p.active) continue;
      const a = Math.random() * 6.283;
      const rad = (2.2 + Math.random() * 6.8) * speedMul;
      const maxLife = 0.65 + Math.random() * 0.55;
      Object.assign(p, {
        active: true,
        x: x + (Math.random() - 0.5) * 0.8, y: Math.max(0.25, y + (Math.random() - 0.5) * 0.8), z: z + (Math.random() - 0.5) * 0.6,
        vx: Math.cos(a) * rad, vy: (4.2 + Math.random() * 8.2) * speedMul, vz: Math.sin(a) * rad * 0.6 + 2.5 + Math.random() * 7.5,
        rx: Math.random() * 3.14, ry: Math.random() * 3.14, rz: Math.random() * 3.14,
        vrx: (Math.random() - 0.5) * 14, vry: (Math.random() - 0.5) * 14, vrz: (Math.random() - 0.5) * 14,
        maxLife, life: maxLife, scale: 0.65 + Math.random() * 1.1
      });
      this.debrisMesh.setColorAt(i, this._color.setHex(colors[spawned++ % colors.length]));
    }
    if (spawned && this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  _spawnWall(z, lane, wide = false) {
    const a = this.assets;
    const mesh = new THREE.Mesh(wide ? a.wallWideGeo : a.wallNarrowGeo, wide ? a.wallWideMat : a.wallNarrowMat);
    mesh.castShadow = mesh.receiveShadow = true;
    const x = wide ? (lane === 0 ? -1.68 : 1.68) : LANE_XS[lane];
    mesh.position.set(x, 1.275, z);
    this.slopeGroup.add(mesh);
    this.entities.push({ kind: 'wall', mesh, x, z, halfW: wide ? 3.12 : 1.48, height: 2.52, halfD: 0.52, hit: false });
  }

  _spawnHurdle(z) {
    const a = this.assets;
    const g = new THREE.Group();
    g.position.set(0, 0, z);
    const bar = new THREE.Mesh(a.hurdleBarGeo, a.hurdleBarMat);
    bar.position.y = 0.44;
    bar.castShadow = true;
    const laser = new THREE.Mesh(a.hurdleLaserGeo, a.hurdleLaserMat);
    laser.position.y = 0.77;
    g.add(bar, laser);
    for (const px of [-5.35, 5.35]) {
      const post = new THREE.Mesh(a.hurdlePostGeo, a.hurdlePostMat);
      post.position.set(px, 0.6, 0);
      post.castShadow = true;
      g.add(post);
    }
    this.slopeGroup.add(g);
    this.entities.push({ kind: 'hurdle', mesh: g, x: 0, z, halfW: 5.35, height: 0.78, halfD: 0.24, hit: false });
  }

  _spawnShard(z, lane, elev = 1.12) {
    const a = this.assets;
    const g = new THREE.Group();
    const x = LANE_XS[lane];
    g.position.set(x, elev, z);
    const box = new THREE.Mesh(a.shardGeo, a.shardMat);
    box.castShadow = true;
    const cage = new THREE.LineSegments(a.shardCageGeo, a.shardCageMat);
    g.add(box, cage);
    this.slopeGroup.add(g);
    this.entities.push({ kind: 'shard', mesh: g, box, cage, x, baseY: elev, z, radius: 1.05, phase: Math.random() * 6.28, hit: false });
  }

  _spawnGate999(z) {
    const a = this.assets;
    const g = new THREE.Group();
    g.position.set(0, 0, z);
    for (const px of [-5.3, 5.3]) {
      const p = new THREE.Mesh(a.gatePillarGeo, a.gatePillarMat);
      p.position.set(px, 2.7, 0);
      p.castShadow = true;
      g.add(p);
    }
    const banner = new THREE.Mesh(a.gateBannerGeo, a.gateBannerMat);
    banner.position.y = 4.9;
    banner.castShadow = true;
    const glass = new THREE.Mesh(a.gateGlassGeo, a.gateGlassMat);
    glass.position.y = 2.1;
    g.add(banner, glass);
    this.slopeGroup.add(g);
    this.entities.push({ kind: 'gate999', mesh: g, glass, x: 0, z, hit: false });
  }

  _populateAhead() {
    if (!this.gateSpawned && this.clauseFloat >= 895) {
      this.gateSpawned = true;
      const gz = Math.min(this.nextSpawnZ - 14, -108);
      this._spawnGate999(gz);
      this.nextSpawnZ = gz - 32;
      return;
    }

    while (this.nextSpawnZ > -118) {
      const z = this.nextSpawnZ;
      const gap = lerp(24, 29, clamp((this.speed - 29) / 26, 0, 1));
      const p = this.patternIndex++;

      if (p === 0) {
        this._spawnWall(z, 1, false);
        this._spawnShard(z - 4, 2, 1.12);
        this.nextSpawnZ -= gap;
      } else if (p === 1) {
        this._spawnHurdle(z);
        this._spawnShard(z, 1, 2.15);
        this.nextSpawnZ -= gap + 2;
      } else if (p === 2) {
        const side = Math.random() < 0.5 ? 0 : 1;
        this._spawnWall(z, side, true);
        this._spawnShard(z - 2, side === 0 ? 2 : 0, 1.12);
        this.nextSpawnZ -= gap;
      } else {
        const r = Math.random();
        if (r < 0.28) {
          this._spawnHurdle(z);
          if (Math.random() < 0.65) this._spawnShard(z, Math.floor(Math.random() * 3), 2.15);
          this.nextSpawnZ -= gap * 0.96;
        } else if (r < 0.56) {
          const side = Math.random() < 0.5 ? 0 : 1;
          this._spawnWall(z, side, true);
          if (Math.random() < 0.72) this._spawnShard(z - 1.5, side === 0 ? 2 : 0, 1.12);
          this.nextSpawnZ -= gap * 0.92;
        } else if (r < 0.82) {
          const a = Math.floor(Math.random() * 3);
          const b = (a + 1 + Math.floor(Math.random() * 2)) % 3;
          this._spawnWall(z, a, false);
          this._spawnShard(z, b, 1.12);
          this._spawnWall(z - 15.5, b, false);
          this.nextSpawnZ -= gap + 15.5;
        } else {
          this._spawnWall(z, 0, false);
          this._spawnWall(z, 2, false);
          this._spawnShard(z - 1, 1, 1.15);
          this.nextSpawnZ -= gap * 0.95;
        }
      }
    }
  }

  _tick(dt) {
    if (this.contextLost) return;
    if (this.state === 'awakening') {
      this._updateAwakening(dt);
    } else if (this.state === 'playing') {
      this._updatePlaying(dt);
    } else if (this.state === 'gameover') {
      const debrisActive = this._updateDebris(dt);
      this._updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
      if (!debrisActive && this.shakeAmp === 0) this.loop.stop();
      return;
    } else {
      this.loop.stop();
      return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  _updateAwakening(dt) {
    this.awakenTimer -= dt;
    this._scrollSlope(dt, 24);
    this.playerX = lerp(this.playerX, 0, Math.min(1, dt * 6.5));
    this.playerVy -= GRAVITY * dt;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= 0) {
      this.playerY = 0;
      if (this.playerVy < -3) {
        this.playerVy = -this.playerVy * 0.28;
        this.squashY = 0.72;
        this.sound.playLand();
        this._spawnDebris(this.playerX, 0.2, 0, 12, [0x2563eb, 0x111111], 0.7);
      } else {
        this.playerVy = 0;
        this.isGrounded = true;
      }
    }
    this._updatePlayerVisuals(dt, 24);
    this._updateTrail(dt, 24);
    this._updateDebris(dt);
    this._updateCamera(dt);

    if (this.awakenTimer <= 0 && this.playerY <= 0.12) {
      this.playerY = this.playerVy = 0;
      this.isGrounded = true;
      this.state = 'playing';
      this._emitHud();
    }
  }

  _updatePlaying(dt) {
    this.elapsedRunTime += dt;
    this.speed = this.cleared999
      ? 44 + Math.min(16, (this.clauseFloat - 999) * 0.011)
      : lerp(29, 44, clamp(this.clauseFloat / 999, 0, 1));

    this.clauseFloat += (29 + (this.speed - 29) * 0.45) * dt;
    if (!this.cleared999 && this.clauseFloat > 998.9) this.clauseFloat = 998.9;
    this.clauseInt = Math.floor(this.clauseFloat);

    if (!this.clearPosted && this.elapsedRunTime >= 45) this._triggerClear();
    if (this.comboTimer > 0 && (this.comboTimer -= dt) <= 0) this.smashCombo = 0;

    // Horizontal carving
    const steer = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (steer) {
      this.playerVx = lerp(this.playerVx, steer * 16.5, Math.min(1, dt * 16));
      this.playerX += this.playerVx * dt;
    } else if (this.targetX !== null) {
      const prev = this.playerX;
      this.playerX = lerp(this.playerX, this.targetX, Math.min(1, dt * 18));
      this.playerVx = (this.playerX - prev) / dt;
    } else {
      this.playerVx = lerp(this.playerVx, 0, Math.min(1, dt * 14));
      this.playerX += this.playerVx * dt;
    }
    if (this.playerX < -HALF_PLAY_X) { this.playerX = -HALF_PLAY_X; this.playerVx = Math.max(0, this.playerVx); }
    else if (this.playerX > HALF_PLAY_X) { this.playerX = HALF_PLAY_X; this.playerVx = Math.min(0, this.playerVx); }

    // Buffered jump & gravity
    if (this.jumpBuffer > 0) {
      this.jumpBuffer -= dt;
      if (this.isGrounded) {
        this.playerVy = JUMP_VEL;
        this.isGrounded = false;
        this.jumpBuffer = 0;
        this.squashY = 1.24;
        this.haloGlow = 1;
        this.sound.playJump();
      }
    }
    if (!this.isGrounded) {
      this.playerVy -= GRAVITY * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= 0) {
        this.playerY = this.playerVy = 0;
        this.isGrounded = true;
        this.squashY = 0.78;
        this.sound.playLand();
      }
    }

    this._scrollSlope(dt, this.speed);
    this.nextSpawnZ += this.speed * dt;
    this._populateAhead();
    this._updateEntities(dt);
    this._updatePlayerVisuals(dt, this.speed);
    this._updateTrail(dt, this.speed);
    this._updateDebris(dt);
    this._updateCamera(dt);

    if (this.clauseInt > this.bestClause) this.bestClause = this.clauseInt;
    this._emitHud();
  }

  _scrollSlope(dt, speed) {
    this.paperTex.offset.y -= (speed * dt) / 21.333;
    for (const m of this.marginMarkers) {
      m.position.z += speed * dt;
      if (m.position.z > 14) m.position.z -= 154;
    }
  }

  _updateEntities(dt) {
    const ballBottom = this.playerY;
    const ballY = this.playerY + BALL_R;

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      e.z += this.speed * dt;
      e.mesh.position.z = e.z;

      if (e.kind === 'shard') {
        e.phase += dt * 3.1;
        e.mesh.position.y = e.baseY + Math.sin(e.phase) * 0.16;
        e.box.rotation.x += dt * 1.7;
        e.box.rotation.y += dt * 2.4;
        e.cage.rotation.y -= dt * 1.9;
        e.cage.rotation.z += dt * 1.2;
        if (!e.hit) {
          const dx = this.playerX - e.x;
          const dy = ballY - e.mesh.position.y;
          const r = BALL_R + e.radius;
          if (dx * dx + dy * dy + e.z * e.z <= r * r) {
            e.hit = true;
            this._smashShard(e, i);
            continue;
          }
        }
      } else if (e.kind === 'wall' && !e.hit) {
        if (Math.abs(e.z) < e.halfD + BALL_R * 0.78 && Math.abs(this.playerX - e.x) < e.halfW + BALL_R * 0.72 && ballBottom < e.height - 0.15) {
          e.hit = true;
          this._crash('wall');
          return;
        }
      } else if (e.kind === 'hurdle' && !e.hit) {
        if (Math.abs(e.z) < e.halfD + BALL_R * 0.76 && ballBottom < e.height - 0.08) {
          e.hit = true;
          this._crash('hurdle');
          return;
        }
      } else if (e.kind === 'gate999' && !e.hit && e.z >= -0.4) {
        e.hit = true;
        this._passGate999(e);
      }

      if (e.z > 18) {
        this.slopeGroup.remove(e.mesh);
        this.entities.splice(i, 1);
      }
    }
  }

  _smashShard(e, idx) {
    this.slopeGroup.remove(e.mesh);
    this.entities.splice(idx, 1);
    this.smashedCount++;
    this.smashCombo++;
    this.comboTimer = 3.2;
    this.clauseFloat = this.cleared999 ? this.clauseFloat + 25 : Math.min(998.9, this.clauseFloat + 25);
    this.clauseInt = Math.floor(this.clauseFloat);
    this.haloGlow = 1.25;
    this.squashY = 1.18;
    if (!this.reducedMotion) this.shakeAmp = Math.max(this.shakeAmp, 0.24);
    this.sound.playSmash(this.smashCombo);
    this._spawnDebris(e.x, e.mesh.position.y, e.z, 28, [0xf59e0b, 0xd97706, 0xfbbf24, 0x111111], 1.15);
    this.cb.onToast?.(`击碎霸王条款 +25 条${this.smashCombo >= 2 ? ` ×${this.smashCombo}` : ''}`, 'amber');
  }

  _passGate999(e) {
    if (e.glass) e.glass.visible = false;
    this.cleared999 = true;
    this.clauseFloat = Math.max(999, this.clauseFloat);
    this.clauseInt = Math.floor(this.clauseFloat);
    this.haloGlow = 1.5;
    if (!this.reducedMotion) this.shakeAmp = Math.max(this.shakeAmp, 0.38);
    this.sound.playPassGate();
    this._spawnDebris(0, 2, e.z, 54, [0x059669, 0x10b981, 0x34d399, 0x111111, 0xffffff], 1.45);
    this._triggerClear();
    this.cb.onToast?.('已同意 · 200 OK — 进入附则 #1000+ 无尽模式！', 'emerald');
  }

  _triggerClear() {
    if (this.clearPosted) return;
    this.clearPosted = true;
    this.cb.onClear?.();
  }

  _crash(reason) {
    this.state = 'gameover';
    this.keys.left = this.keys.right = this.pointer.active = false;
    const finalClause = Math.max(1, Math.floor(this.clauseFloat));
    const saved = Math.max(1, store.getNum(BEST_KEY, 1));
    const isNewRecord = finalClause > saved;
    this.bestClause = isNewRecord ? finalClause : saved;
    if (isNewRecord) store.set(BEST_KEY, finalClause);

    this.playerPivot.visible = false;
    this.sound.playCrash();
    if (!this.reducedMotion) this.shakeAmp = 0.55;
    this._spawnDebris(this.playerX, this.playerY + BALL_R, 0, 46, [0x090d16, 0x1e293b, 0x2563eb, 0x60a5fa, 0xdc2626], 1.3);
    this.cb.onGameOver?.({ clause: finalClause, bestClause: this.bestClause, isNewRecord, smashed: this.smashedCount, cleared999: this.cleared999, reason });
  }

  _updatePlayerVisuals(dt, speed) {
    this.squashVel = (this.squashVel + (1 - this.squashY) * 140 * dt) * Math.exp(-14 * dt);
    this.squashY += this.squashVel * dt;
    const invXZ = 1 / Math.sqrt(Math.max(0.55, this.squashY));

    this.playerPivot.position.set(this.playerX, BALL_R * this.squashY + this.playerY, 0);
    this.playerPivot.scale.set(invXZ, this.squashY, invXZ);
    this.playerPivot.rotation.z = lerp(this.playerPivot.rotation.z, clamp(-this.playerVx * 0.035, -0.42, 0.42), Math.min(1, dt * 14));

    this.ballMesh.rotation.x -= (speed * dt) / BALL_R;
    this.ballMesh.rotation.z = lerp(this.ballMesh.rotation.z, -this.playerVx * 0.02, Math.min(1, dt * 10));

    this.haloGlow = Math.max(0, this.haloGlow - dt * 2.4);
    this.haloMat.opacity = 0.25 + this.haloGlow * 0.55 + (!this.isGrounded ? 0.28 : 0);
    const hs = 1 + this.haloGlow * 0.26 + (!this.isGrounded ? 0.12 : 0);
    this.haloMesh.scale.set(hs, hs, 1);
  }

  _updateTrail(dt, speed) {
    for (let i = TRAIL_SEGS - 1; i > 0; i--) {
      const prev = this.trailPts[i - 1];
      const cur = this.trailPts[i];
      cur.x = prev.x;
      cur.y = prev.y;
      cur.z = prev.z + speed * dt * 0.85;
    }
    this.trailPts[0].x = this.playerX;
    this.trailPts[0].y = this.playerY + 0.14;
    this.trailPts[0].z = 0.35;
    this._rebuildTrail();
  }

  _rebuildTrail() {
    const pos = this.trailPos;
    const col = this.trailCol;
    for (let i = 0; i < TRAIL_SEGS; i++) {
      const pt = this.trailPts[i];
      const t = i / (TRAIL_SEGS - 1);
      const hw = lerp(0.36, 0.02, t);
      const idx = i * 6;
      pos[idx] = pt.x - hw; pos[idx + 1] = pt.y; pos[idx + 2] = pt.z;
      pos[idx + 3] = pt.x + hw; pos[idx + 4] = pt.y; pos[idx + 5] = pt.z;
      const r = lerp(0.145, 1, t);
      const g = lerp(0.388, 1, t);
      const b = lerp(0.922, 1, t);
      col[idx] = col[idx + 3] = r;
      col[idx + 1] = col[idx + 4] = g;
      col[idx + 2] = col[idx + 5] = b;
    }
    this.trailMesh.geometry.attributes.position.needsUpdate = true;
    this.trailMesh.geometry.attributes.color.needsUpdate = true;
  }

  _updateDebris(dt) {
    let anyActive = false;
    let dirty = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const p = this.debrisPool[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this._dummy.position.set(0, -100, 0);
        this._dummy.scale.setScalar(0);
      } else {
        anyActive = true;
        p.vy -= 28 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += (p.vz + this.speed * 0.45) * dt;
        if (p.y < 0.12) { p.y = 0.12; p.vy = Math.abs(p.vy) * 0.42; p.vx *= 0.85; }
        p.rx += p.vrx * dt; p.ry += p.vry * dt; p.rz += p.vrz * dt;
        this._dummy.position.set(p.x, p.y, p.z);
        this._dummy.rotation.set(p.rx, p.ry, p.rz);
        this._dummy.scale.setScalar(p.scale * clamp(p.life / p.maxLife, 0, 1));
      }
      this._dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (dirty) this.debrisMesh.instanceMatrix.needsUpdate = true;
    return anyActive;
  }

  _updateCamera(dt) {
    this.camera.position.x = lerp(this.camera.position.x, this.playerX * 0.44, Math.min(1, dt * 8));
    this.camera.position.y = lerp(this.camera.position.y, 5.3 + this.playerY * 0.22, Math.min(1, dt * 8));
    this.camera.position.z = 8.8;

    let sx = 0, sy = 0;
    if (this.shakeAmp > 0.002 && !this.reducedMotion) {
      sx = (Math.random() - 0.5) * 2 * this.shakeAmp;
      sy = (Math.random() - 0.5) * 2 * this.shakeAmp;
      this.shakeAmp *= Math.exp(-10 * dt);
    } else {
      this.shakeAmp = 0;
    }

    this.camera.lookAt(this.playerX * 0.28 + sx, -1.85 + this.playerY * 0.12 + sy, -16);
    if (!this.reducedMotion) {
      this.camera.rotation.z = lerp(this.camera.rotation.z, clamp(-this.playerVx * 0.0042, -0.055, 0.055), Math.min(1, dt * 7));
    }
  }

  _emitHud() {
    this.cb.onHudUpdate?.({
      clause: this.clauseInt,
      bestClause: this.bestClause,
      smashed: this.smashedCount,
      speedMult: this.speed / 29,
      cleared999: this.cleared999
    });
  }
}
