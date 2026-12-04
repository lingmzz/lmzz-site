import * as THREE from 'three';
import { clamp, lerp, easeOutCubic, createLoop, watchReducedMotion } from '../../../src/shared/core.js';
import { isMobileViewport, guardWebGLContext, disposeTree } from '../../../src/shared/three-kit.js';
import { createTexturePack } from './textures.js';

const GRAVITY = -42, JUMP1_VEL = 14.4, JUMP2_VEL = 13.2, SLAM_VEL = -30;
const RUNNER_SIZE = 0.92, RUNNER_HALF = RUNNER_SIZE * 0.5;
const COYOTE_TIME = 0.095, JUMP_BUFFER_TIME = 0.13, MAX_PARTICLES = 280;
const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

export class RunnerGame {
  constructor(canvas, audio, callbacks) {
    this.canvas = canvas;
    this.audio = audio;
    this.callbacks = callbacks;
    this.reducedMotion = watchReducedMotion((m) => { this.reducedMotion = m; });
    this.state = 'disguise';
    this._stateBeforePause = 'running';

    this.obstacles = [];
    this.packets = [];
    this.gate = null;
    this.shockwaves = [];
    this.trailHistory = [];
    this.transitionT = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;

    this._initStage();
    this._initSharedAssets();
    this._initTrack();
    this._initRunner();
    this._initParticles();
    this._initTrail();
    this._resetRunState();
    this.resize();

    this.loop = createLoop((dt) => this._tick(dt), {
      onHidden: () => {
        if (this.state === 'running' || this.state === 'transition') this.togglePause();
      }
    });
    this._unguardContext = guardWebGLContext(
      canvas,
      () => {
        this.loop.stop();
        if (this.state === 'running' || this.state === 'transition') this.togglePause();
      },
      () => {
        this.resize();
        if (this.state === 'running' || this.state === 'transition') this.loop.start();
        else if (this.state !== 'disguise') this.renderer.render(this.scene, this.camera);
      }
    );
  }

  _initStage() {
    const mobile = isMobileViewport();
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2));
    this.renderer.setClearColor(0xffffff, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.textures = createTexturePack(this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);
    this.scene.fog = new THREE.Fog(0xffffff, 24, 62);
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 110);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.3);
    hemi.position.set(0, 20, 0);
    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(-7, 22, 14);
    key.castShadow = true;
    const mapRes = mobile ? 1024 : 1536;
    key.shadow.mapSize.set(mapRes, mapRes);
    Object.assign(key.shadow.camera, { near: 2, far: 65, left: -14, right: 34, top: 14, bottom: -10 });
    key.shadow.bias = -0.0006;
    const rim = new THREE.DirectionalLight(0xdbeafe, 0.5);
    rim.position.set(16, 8, -12);
    this.scene.add(hemi, key, rim);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.ShadowMaterial({ opacity: 0.11 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(18, -0.37, 0);
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  _initSharedAssets() {
    const t = this.textures;
    const std = (p) => new THREE.MeshStandardMaterial(p);
    const bas = (p) => new THREE.MeshBasicMaterial(p);
    const redMat = std({ color: 0xdc2626, roughness: 0.35, metalness: 0.08 });
    const cap502 = std({ color: 0x991b1b, roughness: 0.35, metalness: 0.15 });
    const f404 = std({ map: t.obstacle404, roughness: 0.42, metalness: 0.05 });
    const f502 = std({ map: t.obstacle502, roughness: 0.38, metalness: 0.1 });
    const fTo = std({ map: t.obstacleTimeout, roughness: 0.38, metalness: 0.06 });
    const fCors = std({ map: t.obstacleCors, roughness: 0.32, metalness: 0.14 });

    this.shared = {
      geo404: new THREE.BoxGeometry(1.05, 1.48, 1.16),
      mats404: [f404, f404, redMat, redMat, f404, f404],
      geo502: new THREE.BoxGeometry(1.18, 2.68, 1.24),
      mats502: [f502, f502, cap502, cap502, f502, f502],
      geoTimeout: new THREE.BoxGeometry(2.35, 0.8, 1.48),
      matsTimeout: [redMat, redMat, redMat, redMat, fTo, fTo],
      geoTimeoutLeg: new THREE.BoxGeometry(0.05, 1.38, 0.05),
      matTimeoutLeg: bas({ color: 0xdc2626, transparent: true, opacity: 0.32 }),
      geoCors: new THREE.BoxGeometry(1.06, 1.06, 1.06),
      matCors: fCors,
      geoPacketGem: new THREE.OctahedronGeometry(0.32, 0),
      matPacketPct: std({ color: 0xd97706, emissive: 0xd97706, emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.65 }),
      matPacketKb: std({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.65 }),
      geoPacketRing: new THREE.TorusGeometry(0.46, 0.025, 8, 20),
      matRingPct: bas({ color: 0xd97706, transparent: true, opacity: 0.65 }),
      matRingKb: bas({ color: 0x2563eb, transparent: true, opacity: 0.65 }),
      spriteMatPct: new THREE.SpriteMaterial({ map: t.packetLabelPct, transparent: true, depthWrite: false }),
      spriteMatKb: new THREE.SpriteMaterial({ map: t.packetLabelKb, transparent: true, depthWrite: false }),
      geoShockwave: new THREE.RingGeometry(0.42, 0.58, 28)
    };
  }

  _initTrack() {
    this.trackGroup = new THREE.Group();
    this.scene.add(this.trackGroup);
    const L = 96, H = 0.36, D = 2.5;
    const topMat = new THREE.MeshStandardMaterial({ map: this.textures.trackTop, roughness: 0.72, metalness: 0.04 });
    const sideMat = new THREE.MeshStandardMaterial({ map: this.textures.trackSide, roughness: 0.55, metalness: 0.08 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.2 });

    const beam = new THREE.Mesh(new THREE.BoxGeometry(L, H, D), [darkMat, darkMat, topMat, darkMat, sideMat, sideMat]);
    beam.position.set(24, -H / 2, 0);
    beam.receiveShadow = beam.castShadow = true;
    this.trackGroup.add(beam);

    this.energyStripMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(L, 0.055, 0.05), this.energyStripMat);
    strip.position.set(24, -0.22, D / 2 + 0.015);
    this.trackGroup.add(strip);

    this.tickPosts = [];
    const count = 24, spacing = 3.2;
    const minorGeo = new THREE.BoxGeometry(0.032, 0.72, 0.04);
    const majorGeo = new THREE.BoxGeometry(0.055, 1.55, 0.04);
    const capGeo = new THREE.BoxGeometry(0.11, 0.11, 0.07);
    const minorMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
    const majorMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const capMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });

    for (let i = 0; i < count; i++) {
      const major = i % 4 === 0, h = major ? 1.55 : 0.72;
      const g = new THREE.Group();
      const post = new THREE.Mesh(major ? majorGeo : minorGeo, major ? majorMat : minorMat);
      post.position.y = h / 2 - 0.1;
      g.add(post);
      if (major) {
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.y = h - 0.05;
        g.add(cap);
      }
      g.position.set(-14 + i * spacing, 0, -1.78);
      this.trackGroup.add(g);
      this.tickPosts.push({ group: g, span: count * spacing });
    }
  }

  _initRunner() {
    this.runnerGroup = new THREE.Group();
    this.runnerGroup.position.set(0, RUNNER_HALF, 0);
    this.scene.add(this.runnerGroup);

    this.runnerFaceMat = new THREE.MeshStandardMaterial({ map: this.textures.runner99, roughness: 0.24, metalness: 0.18 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.22, metalness: 0.35 });
    const cubeGeo = new THREE.BoxGeometry(RUNNER_SIZE, RUNNER_SIZE, RUNNER_SIZE);

    this.runnerMesh = new THREE.Mesh(cubeGeo, [this.runnerFaceMat, this.runnerFaceMat, capMat, capMat, this.runnerFaceMat, this.runnerFaceMat]);
    this.runnerMesh.castShadow = this.runnerMesh.receiveShadow = true;
    this.runnerGroup.add(this.runnerMesh);

    this.runnerEdgeMat = new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.9 });
    const wire = new THREE.LineSegments(new THREE.EdgesGeometry(cubeGeo), this.runnerEdgeMat);
    wire.scale.setScalar(1.015);
    this.runnerMesh.add(wire);

    this.shieldMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.04, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0x059669, transparent: true, opacity: 0.85 })
    );
    this.shieldMesh.visible = false;
    this.runnerGroup.add(this.shieldMesh);

    const auraGeo = new THREE.BoxGeometry(RUNNER_SIZE * 1.24, RUNNER_SIZE * 1.24, RUNNER_SIZE * 1.24);
    this.auraMat = new THREE.LineBasicMaterial({ color: 0xd97706, transparent: true, opacity: 0 });
    this.auraMesh = new THREE.LineSegments(new THREE.EdgesGeometry(auraGeo), this.auraMat);
    this.runnerGroup.add(this.auraMesh);
  }

  _initParticles() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.12 });
    this.particleMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.castShadow = true;
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    this.particles = [];
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, size: 0.1, life: 0, maxLife: 1, gravity: -28 });
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _tmpColor.setHex(0x111111));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this._particleCursor = 0;
  }

  _initTrail() {
    this.trailCount = 14;
    this.trailMeshes = [];
    this.trailSampleTimer = 0;
    const geo = new THREE.BoxGeometry(0.46, RUNNER_SIZE * 0.72, RUNNER_SIZE * 0.62);
    for (let i = 0; i < this.trailCount; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      this.scene.add(m);
      this.trailMeshes.push(m);
    }
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.aspect = w / h;
    this.renderer.setSize(w, h, false);
    this._updateCamera(0);
    if (this.state === 'paused' || this.state === 'gameover') {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // ==================== Public Lifecycle ====================

  emitDisguiseSparks(stage) {
    const count = stage === 1 ? 16 : stage === 2 ? 28 : 44;
    const colors = stage === 3 ? [0x2563eb, 0x111111, 0xd97706] : [0x111111, 0x2563eb];
    for (let i = 0; i < count; i++) {
      this._spawnParticle({
        x: 0.4 + (Math.random() - 0.5) * 0.6,
        y: 0.45 + (Math.random() - 0.5) * 0.4,
        z: 0.3 + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.35) * (stage === 3 ? 12 : 7),
        vy: 2.5 + Math.random() * (stage === 3 ? 10 : 6),
        vz: (Math.random() - 0.5) * 7,
        size: 0.08 + Math.random() * 0.11,
        life: 0.45 + Math.random() * 0.45,
        color: colors[i % colors.length],
        gravity: -24
      });
    }
    this._triggerShake(stage === 3 ? 0.35 : 0.16, stage === 3 ? 0.25 : 0.1);
  }

  startFromDisguise() {
    this._resetRunState();
    this.state = 'transition';
    this.transitionT = this.reducedMotion ? 1 : 0;
    this.runnerY = RUNNER_HALF;
    this.runnerVy = 9.2;
    this.grounded = false;
    this.emitDisguiseSparks(3);
    this.callbacks.onStateChange('transition');
    this.callbacks.onHudUpdate(this._getHudSnapshot());
    this.loop.start();
  }

  restartRun() {
    this._resetRunState();
    this.state = 'running';
    this.transitionT = 1;
    this.spawnTimer = 0.85;
    this._updateCamera(0);
    this.callbacks.onStateChange('running');
    this.callbacks.onHudUpdate(this._getHudSnapshot());
    this.loop.start();
  }

  returnToDisguise() {
    this.loop.stop();
    this._resetRunState();
    this.state = 'disguise';
    this.transitionT = 0;
    this._updateCamera(0);
    this.callbacks.onStateChange('disguise');
  }

  togglePause() {
    if (this.state === 'running' || this.state === 'transition') {
      this._stateBeforePause = this.state;
      this.state = 'paused';
      this.loop.stop();
      this.renderer.render(this.scene, this.camera);
      this.callbacks.onStateChange('paused', this._getHudSnapshot());
      return true;
    }
    if (this.state === 'paused') {
      this.state = this._stateBeforePause || 'running';
      this.callbacks.onStateChange(this.state, this._getHudSnapshot());
      this.loop.start();
      return false;
    }
    return false;
  }

  triggerJump() {
    if (this.state !== 'running' && this.state !== 'transition') return;
    this.jumpBufferTimer = JUMP_BUFFER_TIME;
    this._consumeJumpBuffer();
  }

  triggerSlam() {
    if (this.state !== 'running' || this.grounded || this.isSlamming) return;
    this.isSlamming = true;
    this.runnerVy = Math.min(this.runnerVy, SLAM_VEL);
    this.audio.playSlamWhoosh();
  }

  _consumeJumpBuffer() {
    if (this.jumpBufferTimer <= 0) return;
    if (this.grounded || this.coyoteTimer > 0) {
      this.grounded = false;
      this.coyoteTimer = this.jumpBufferTimer = 0;
      this.jumpsUsed = 1;
      this.isSlamming = false;
      this.runnerVy = JUMP1_VEL;
      this.squashX = 0.84;
      this.squashY = 1.24;
      this.audio.playJump(false);
      this._emitJumpDust(8, 0x2563eb);
      if (!this.hasJumpedOnce) {
        this.hasJumpedOnce = true;
        this.callbacks.onFirstJump();
      }
    } else if (this.jumpsUsed < 2) {
      this.jumpsUsed = 2;
      this.jumpBufferTimer = 0;
      this.isSlamming = false;
      this.runnerVy = JUMP2_VEL;
      this.isFlipping = !this.reducedMotion;
      this.flipProgress = 0;
      this.squashX = 0.88;
      this.squashY = 1.18;
      this.audio.playJump(true);
      this._emitJumpDust(14, this.overload ? 0x059669 : 0x2563eb);
    }
  }

  _resetRunState() {
    this._clearEntities();
    Object.assign(this, {
      progress: 99.0, overload: false, gateSpawned: false, obstaclesCleared: 0,
      packetsCollected: 0, packetCombo: 0, hasShield: false, invulnTimer: 0,
      speedBoostTimer: 0, hitStopTimer: 0, baseSpeed: 14.6, currentSpeed: 14.6,
      scrollDistance: 0, spawnTimer: 1.35, lastPattern: -1, elapsedRun: 0,
      hasJumpedOnce: false, runnerY: RUNNER_HALF, runnerVy: 0, grounded: true,
      jumpsUsed: 0, coyoteTimer: 0, jumpBufferTimer: 0, isSlamming: false,
      isFlipping: false, flipProgress: 0, squashX: 1, squashY: 1,
      shakeTime: 0, shakeIntensity: 0
    });
    this.runnerGroup.visible = true;
    this.runnerGroup.position.set(0, RUNNER_HALF, 0);
    this.runnerMesh.rotation.set(0, 0, 0);
    this.runnerMesh.scale.set(1, 1, 1);
    this.runnerMesh.visible = true;
    this.runnerFaceMat.map = this.textures.runner99;
    this.runnerFaceMat.needsUpdate = true;
    this.runnerEdgeMat.color.setHex(0x2563eb);
    this.energyStripMat.color.setHex(0x2563eb);
    this.shieldMesh.visible = false;
    this.auraMat.opacity = 0;
    this.trailHistory.length = 0;
    for (const m of this.trailMeshes) m.visible = false;
  }

  _clearEntities() {
    for (const o of this.obstacles) this.scene.remove(o.group);
    this.obstacles.length = 0;
    for (const p of this.packets) this.scene.remove(p.group);
    this.packets.length = 0;
    if (this.gate) {
      this.scene.remove(this.gate.group);
      this.gate = null;
    }
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.material.dispose();
    }
    this.shockwaves.length = 0;
  }

  // ==================== Spawning ====================

  _spawnObstacle(kind, xOffset = 0) {
    const x = 36 + xOffset, group = new THREE.Group(), s = this.shared;
    let collider;
    const addBox = (geo, mat, y) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.y = y;
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      return m;
    };

    if (kind === '404') {
      addBox(s.geo404, s.mats404, 0.74);
      collider = { minX: -0.4515, maxX: 0.4515, minY: 0, maxY: 1.3616 };
    } else if (kind === '502') {
      addBox(s.geo502, s.mats502, 1.34);
      collider = { minX: -0.4956, maxX: 0.4956, minY: 0, maxY: 2.4924 };
    } else if (kind === 'timeout') {
      addBox(s.geoTimeout, s.matsTimeout, 1.78);
      for (const lz of [-1.08, 1.08]) {
        for (const lx of [-1.034, 1.034]) {
          const leg = new THREE.Mesh(s.geoTimeoutLeg, s.matTimeoutLeg);
          leg.position.set(lx, 0.69, lz);
          group.add(leg);
        }
      }
      collider = { minX: -1.034, maxX: 1.034, minY: 1.44, maxY: 2.14 };
    } else {
      const m = addBox(s.geoCors, s.matCors, 0.92);
      collider = { minX: -0.4664, maxX: 0.4664, minY: 0.4748, maxY: 1.3652 };
      group.userData = { spinMesh: m, baseY: 0.92, phase: Math.random() * Math.PI * 2 };
    }

    group.position.set(x, 0, 0);
    this.scene.add(group);
    this.obstacles.push({ kind, group, x, collider, cleared: false });
  }

  _spawnPacket(x, y, isKb = false) {
    const s = this.shared, group = new THREE.Group();
    group.position.set(x, y, 0);
    const gem = new THREE.Mesh(s.geoPacketGem, isKb ? s.matPacketKb : s.matPacketPct);
    gem.castShadow = true;
    const ring = new THREE.Mesh(s.geoPacketRing, isKb ? s.matRingKb : s.matRingPct);
    const sprite = new THREE.Sprite(isKb ? s.spriteMatKb : s.spriteMatPct);
    sprite.scale.set(0.9, 0.45, 1);
    sprite.position.set(0, 0.68, 0);
    group.add(gem, ring, sprite);
    this.scene.add(group);
    this.packets.push({ group, gem, ring, x, baseY: y, phase: Math.random() * Math.PI * 2, isKb });
  }

  _spawnPattern() {
    const pool = this.overload ? [0, 1, 2, 3, 4, 5, 6] : this.elapsedRun < 4.5 ? [0, 2, 0, 3] : [0, 1, 2, 3, 4, 5];
    let pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick === this.lastPattern) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
    this.lastPattern = pick;

    const patterns = [
      () => { this._spawnObstacle('404', 0); this._spawnPacket(34.5, 1.85, false); this._spawnPacket(36, 2.45, true); this._spawnPacket(37.5, 1.85, false); return 1.38; },
      () => { this._spawnObstacle('502', 0); this._spawnPacket(36, 3.65, false); return 1.52; },
      () => { this._spawnObstacle('timeout', 0); this._spawnPacket(35, 0.56, true); this._spawnPacket(37, 0.56, false); return 1.44; },
      () => { this._spawnObstacle('cors', 0); this._spawnPacket(36, 2.55, false); return 1.38; },
      () => { this._spawnObstacle('404', 0); this._spawnPacket(36, 2.4, false); this._spawnObstacle('timeout', 8.8); this._spawnPacket(44.8, 0.56, true); return 2.05; },
      () => { this._spawnObstacle('404', 0); this._spawnObstacle('cors', 8.6); this._spawnPacket(40.3, 1.65, true); return 2.05; },
      () => { this._spawnObstacle('502', 0); this._spawnPacket(36, 3.7, false); this._spawnObstacle('timeout', 9.6); this._spawnPacket(45.6, 0.56, true); return 2.15; }
    ];
    return patterns[pick]();
  }

  _spawnGlassGate() {
    this.gateSpawned = true;
    const group = new THREE.Group();
    group.position.set(38, 0, 0);

    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 4.4, 2.55),
      new THREE.MeshPhysicalMaterial({ map: this.textures.gate100, transparent: true, opacity: 0.88, roughness: 0.1, metalness: 0.1, transmission: 0.25, side: THREE.DoubleSide })
    );
    pane.position.y = 2.2;
    pane.castShadow = true;
    group.add(pane);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.25, metalness: 0.4 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xd97706, emissiveIntensity: 0.2, roughness: 0.25, metalness: 0.7 });
    const pillarGeo = new THREE.BoxGeometry(0.32, 4.9, 0.32);
    const capGeo = new THREE.BoxGeometry(0.42, 0.22, 0.42);
    for (const z of [-1.4, 1.4]) {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(0, 2.45, z);
      p.castShadow = true;
      const cap = new THREE.Mesh(capGeo, goldMat);
      cap.position.set(0, 4.95, z);
      group.add(p, cap);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 3.2), goldMat);
    lintel.position.set(0, 4.55, 0);
    group.add(lintel);

    this.scene.add(group);
    this.gate = { group, pane, x: 38, shattered: false };
  }

  _shatterGlassGate() {
    if (!this.gate || this.gate.shattered) return;
    this.gate.shattered = true;
    this.gate.pane.visible = false;
    this.overload = true;
    this.progress = 100.0;
    this.hitStopTimer = this.reducedMotion ? 0 : 0.095;

    this.runnerFaceMat.map = this.textures.runnerOverload;
    this.runnerFaceMat.needsUpdate = true;
    this.runnerEdgeMat.color.setHex(0x059669);
    this.energyStripMat.color.setHex(0x059669);

    this.audio.playBreakthrough();
    this._triggerShake(0.45, 0.36);
    this._spawnShockwave(0x2563eb, 4.2);

    const palette = [0x2563eb, 0x60a5fa, 0xd97706, 0xfbbf24, 0xf8fafc, 0x059669];
    for (let i = 0; i < 96; i++) {
      this._spawnParticle({
        x: (Math.random() - 0.3) * 0.8, y: 0.35 + Math.random() * 3.8, z: (Math.random() - 0.5) * 2.4,
        vx: 4 + Math.random() * 14, vy: 1.5 + Math.random() * 9.5, vz: (Math.random() - 0.5) * 9,
        size: 0.1 + Math.random() * 0.24, life: 0.8 + Math.random() * 0.75, color: palette[i % palette.length], gravity: -22
      });
    }
    this.callbacks.onBreakthrough();
  }

  _spawnShockwave(color = 0x2563eb, maxScale = 2.6) {
    const mesh = new THREE.Mesh(
      this.shared.geoShockwave,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.025, 0);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, age: 0, duration: 0.38, maxScale });
  }

  _spawnParticle({ x, y, z, vx, vy, vz, size, life, color, gravity = -28 }) {
    const idx = this._particleCursor;
    this._particleCursor = (idx + 1) % MAX_PARTICLES;
    Object.assign(this.particles[idx], {
      active: true, x, y, z, vx, vy, vz,
      rx: Math.random() * Math.PI, ry: Math.random() * Math.PI, rz: Math.random() * Math.PI,
      vrx: (Math.random() - 0.5) * 14, vry: (Math.random() - 0.5) * 14, vrz: (Math.random() - 0.5) * 14,
      size, life, maxLife: life, gravity
    });
    this.particleMesh.setColorAt(idx, _tmpColor.setHex(color));
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  _emitBurst(count, palette, cfg) {
    for (let i = 0; i < count; i++) {
      this._spawnParticle({ ...cfg(i), color: palette[i % palette.length] });
    }
  }

  _emitJumpDust(count, colorHex) {
    this._emitBurst(count, [0x111111, colorHex, colorHex], () => ({
      x: -0.2 + (Math.random() - 0.5) * 0.5,
      y: Math.max(0.08, this.runnerY - RUNNER_HALF + 0.08),
      z: (Math.random() - 0.5) * 0.65,
      vx: -4 - Math.random() * 5, vy: 0.8 + Math.random() * 3.2, vz: (Math.random() - 0.5) * 3.5,
      size: 0.07 + Math.random() * 0.08, life: 0.28 + Math.random() * 0.22, gravity: -16
    }));
  }

  _triggerShake(duration, intensity) {
    if (this.reducedMotion) return;
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  // ==================== Main Loop ====================

  _tick(rawDt) {
    if (this.state === 'disguise' || this.state === 'paused') {
      this.loop.stop();
      return;
    }

    let dt = rawDt;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      dt = rawDt * 0.22;
    }

    if (this.state === 'transition') {
      this.transitionT = Math.min(1, this.transitionT + dt / 0.82);
      if (this.transitionT >= 1) {
        this.state = 'running';
        this.callbacks.onStateChange('running');
      }
    }

    if (this.state === 'transition' || this.state === 'running') {
      this._updateRun(dt);
    }

    const activeParticles = this._updateParticles(dt);
    this._updateShockwaves(dt);
    this._updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    // Halt rAF completely once Game Over shatter settles (0% idle GPU!)
    if (this.state === 'gameover' && !activeParticles && this.shockwaves.length === 0 && this.shakeTime <= 0) {
      this.loop.stop();
    }
  }

  _updateRun(dt) {
    this.elapsedRun += dt;
    this.baseSpeed = this.overload
      ? 16.8 + Math.min(180, this.progress - 100.0) * 0.048
      : 14.6 + clamp(this.progress - 99.0, 0, 1) * 2.0;

    if (this.speedBoostTimer > 0) this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    this.currentSpeed = Math.min(26.5, this.baseSpeed + (this.speedBoostTimer > 0 ? 1.8 : 0));

    if (!this.overload) {
      this.progress = Math.min(this.gateSpawned ? 99.9 : 99.85, this.progress + dt * 0.044);
      if (this.progress >= 99.8 && !this.gateSpawned) this._spawnGlassGate();
    } else {
      this.progress += dt * 0.95;
    }

    const dx = this.currentSpeed * dt;
    this.scrollDistance += dx;
    this.textures.trackTop.offset.x = (this.scrollDistance * 0.25) % 1;
    this.textures.trackSide.offset.x = (this.scrollDistance * 0.28) % 1;
    for (const post of this.tickPosts) {
      post.group.position.x -= dx;
      if (post.group.position.x < -16) post.group.position.x += post.span;
    }

    // Runner physics
    if (this.coyoteTimer > 0) this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    if (!this.grounded) {
      this.runnerVy += GRAVITY * dt;
      this.runnerY += this.runnerVy * dt;
      if (this.runnerY <= RUNNER_HALF) {
        const wasSlam = this.isSlamming;
        this.runnerY = RUNNER_HALF;
        this.runnerVy = 0;
        this.grounded = true;
        this.jumpsUsed = 0;
        this.isSlamming = this.isFlipping = false;
        this.runnerMesh.rotation.z = 0;
        if (wasSlam) {
          this.squashX = 1.32; this.squashY = 0.68;
          this.audio.playSlamImpact();
          this._spawnShockwave(this.overload ? 0x059669 : 0x2563eb, 2.8);
          this._triggerShake(0.18, 0.16);
          this._emitJumpDust(16, 0x111111);
        } else {
          this.squashX = 1.16; this.squashY = 0.85;
        }
        this._consumeJumpBuffer();
      }
    } else {
      this.coyoteTimer = COYOTE_TIME;
      this._consumeJumpBuffer();
    }

    const relax = 1 - Math.exp(-16 * dt);
    this.squashX += (1 - this.squashX) * relax;
    this.squashY += (1 - this.squashY) * relax;
    this.runnerGroup.position.y = this.runnerY - RUNNER_HALF * (1 - this.squashY);
    this.runnerMesh.scale.set(this.squashX, this.squashY, 1 + (1 - this.squashY) * 0.4);

    if (this.isFlipping) {
      this.flipProgress += dt * 3.1;
      if (this.flipProgress >= 1) { this.isFlipping = false; this.runnerMesh.rotation.z = 0; }
      else this.runnerMesh.rotation.z = -this.flipProgress * Math.PI * 2;
    } else if (!this.grounded) {
      this.runnerMesh.rotation.z = clamp(this.runnerVy * 0.025, -0.32, 0.28);
    } else {
      this.runnerMesh.rotation.z *= 0.8;
    }

    this.runnerMesh.visible = this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 22) % 2 === 0;
    this.shieldMesh.visible = this.hasShield;
    if (this.hasShield) {
      this.shieldMesh.rotation.y += dt * 3.4;
      this.shieldMesh.rotation.x = Math.sin(this.elapsedRun * 4) * 0.35;
    }
    this.auraMat.opacity = this.speedBoostTimer > 0 ? Math.min(0.85, this.speedBoostTimer * 0.7) : 0;
    if (this.speedBoostTimer > 0) this.auraMesh.rotation.y -= dt * 4.5;

    this._updateTrail(dt, dx);

    // Spawn obstacles
    if (this.state === 'running' && !(this.gate && !this.gate.shattered)) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = Math.max(0.82, this._spawnPattern() * (14.6 / this.currentSpeed));
      }
    }

    // 100% Glass Gate
    if (this.gate) {
      this.gate.x -= dx;
      this.gate.group.position.x = this.gate.x;
      if (!this.gate.shattered && this.gate.x <= 0.45) this._shatterGlassGate();
      if (this.gate.x < -14) { this.scene.remove(this.gate.group); this.gate = null; }
    }

    // Obstacles & collisions
    const rMinX = -RUNNER_HALF * 0.78, rMaxX = RUNNER_HALF * 0.78;
    const rMinY = this.runnerY - RUNNER_HALF * 0.84, rMaxY = this.runnerY + RUNNER_HALF * 0.84;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.x -= dx;
      obs.group.position.x = obs.x;

      if (obs.kind === 'cors') {
        const { spinMesh: m, baseY, phase } = obs.group.userData;
        const t = this.elapsedRun * 2.8 + phase;
        if (!this.reducedMotion) { m.rotation.x = t * 0.9; m.rotation.y = t * 1.1; }
        m.position.y = baseY + Math.sin(t * 1.3) * 0.14;
        obs.collider.minY = m.position.y - 0.45;
        obs.collider.maxY = m.position.y + 0.45;
      }

      if (!obs.cleared && obs.x + obs.collider.maxX < -RUNNER_HALF) {
        obs.cleared = true;
        this.obstaclesCleared += 1;
        this.progress = this.overload
          ? this.progress + 1.2
          : Math.min(this.gateSpawned ? 99.9 : 99.84, this.progress + 0.036);
      }

      const c = obs.collider;
      if (obs.x + c.minX < rMaxX && obs.x + c.maxX > rMinX && c.minY < rMaxY && c.maxY > rMinY && this.invulnTimer <= 0) {
        if (this.hasShield) {
          this.hasShield = false;
          this.invulnTimer = 0.65;
          this.audio.playShieldBreak();
          this._triggerShake(0.24, 0.2);
          this._emitBurst(30, [0xdc2626, 0x111111, 0xffffff, 0x059669], () => ({
            x: obs.x + (Math.random() - 0.5) * 0.9, y: 0.5 + Math.random() * 1.4, z: (Math.random() - 0.5) * 0.9,
            vx: 2 + Math.random() * 9, vy: 2 + Math.random() * 8, vz: (Math.random() - 0.5) * 8,
            size: 0.1 + Math.random() * 0.14, life: 0.65 + Math.random() * 0.45, gravity: -26
          }));
          this.scene.remove(obs.group);
          this.obstacles.splice(i, 1);
          this.callbacks.onShieldAbsorb();
          continue;
        }
        this._handleGameOver(obs.kind);
        return;
      }

      if (obs.x < -14) { this.scene.remove(obs.group); this.obstacles.splice(i, 1); }
    }

    // Golden packets
    for (let i = this.packets.length - 1; i >= 0; i--) {
      const pkt = this.packets[i];
      pkt.x -= dx;
      pkt.group.position.set(pkt.x, pkt.baseY + Math.sin(this.elapsedRun * 4.5 + pkt.phase) * 0.12, 0);
      if (!this.reducedMotion) {
        pkt.gem.rotation.y += dt * 3.4; pkt.gem.rotation.x += dt * 1.4;
        pkt.ring.rotation.x += dt * 2.2; pkt.ring.rotation.y -= dt * 1.8;
      }
      if (Math.abs(pkt.x) < 0.88 && Math.abs(pkt.group.position.y - this.runnerY) < 0.92) {
        this._collectPacket(pkt);
        this.scene.remove(pkt.group);
        this.packets.splice(i, 1);
      } else if (pkt.x < -14) {
        this.packetCombo = 0;
        this.scene.remove(pkt.group);
        this.packets.splice(i, 1);
      }
    }

    this.callbacks.onHudUpdate(this._getHudSnapshot());
  }

  _collectPacket(pkt) {
    this.packetsCollected += 1;
    this.packetCombo += 1;
    this.speedBoostTimer = 1.4;
    this.progress = this.overload
      ? this.progress + 2.4
      : Math.min(this.gateSpawned ? 99.9 : 99.85, this.progress + 0.088);

    this.audio.playCollect(this.packetCombo);
    this._emitBurst(14, [0xd97706, 0xfbbf24, 0x2563eb], () => ({
      x: pkt.x, y: pkt.group.position.y, z: 0,
      vx: (Math.random() - 0.5) * 6, vy: 1.5 + Math.random() * 5, vz: (Math.random() - 0.5) * 5,
      size: 0.08 + Math.random() * 0.08, life: 0.38 + Math.random() * 0.24, gravity: -14
    }));

    let grantedShield = false;
    if (this.packetCombo % 3 === 0 && !this.hasShield) {
      this.hasShield = true;
      grantedShield = true;
    }
    this.callbacks.onPacketCollect({ combo: this.packetCombo, isKb: pkt.isKb, grantedShield, overload: this.overload });
  }

  _handleGameOver(hitKind) {
    this.state = 'gameover';
    this.audio.playCrash();
    this._triggerShake(0.42, 0.34);
    this.runnerGroup.visible = false;
    this._emitBurst(56, [0x111111, 0x111111, 0x2563eb, 0xdc2626, 0x334155], () => ({
      x: (Math.random() - 0.5) * 0.75, y: this.runnerY + (Math.random() - 0.5) * 0.75, z: (Math.random() - 0.5) * 0.75,
      vx: (Math.random() - 0.55) * 11, vy: 3.5 + Math.random() * 9.5, vz: (Math.random() - 0.5) * 10,
      size: 0.1 + Math.random() * 0.14, life: 0.95 + Math.random() * 0.65, gravity: -28
    }));
    for (const m of this.trailMeshes) m.visible = false;
    this.callbacks.onGameOver({
      finalProgress: this.progress, overload: this.overload,
      obstaclesCleared: this.obstaclesCleared, packetsCollected: this.packetsCollected, hitKind
    });
  }

  _updateTrail(dt, dx) {
    for (const h of this.trailHistory) h.x -= dx;
    this.trailSampleTimer += dt;
    if (this.trailSampleTimer >= 0.024) {
      this.trailSampleTimer = 0;
      this.trailHistory.unshift({ x: -0.25, y: this.runnerY });
      if (this.trailHistory.length > this.trailCount) this.trailHistory.pop();
    }
    const color = this.overload ? 0x059669 : 0x2563eb;
    for (let i = 0; i < this.trailCount; i++) {
      const m = this.trailMeshes[i], s = this.trailHistory[i];
      if (!s || !this.runnerGroup.visible) { m.visible = false; continue; }
      const f = 1 - i / this.trailCount;
      m.visible = true;
      m.position.set(s.x, s.y, 0);
      m.scale.set(0.75 * f, 0.85 * f, 0.85 * f);
      m.material.color.setHex(color);
      m.material.opacity = f * 0.34;
    }
  }

  _updateParticles(dt) {
    let anyActive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyActive = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < p.size * 0.5 && Math.abs(p.z) < 1.35) {
        p.y = p.size * 0.5; p.vy = -p.vy * 0.45; p.vx *= 0.8; p.vz *= 0.8;
      }
      p.rx += p.vrx * dt; p.ry += p.vry * dt; p.rz += p.vrz * dt;
      const s = p.size * Math.min(1, (p.life / p.maxLife) * 1.4);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (anyActive) this.particleMesh.instanceMatrix.needsUpdate = true;
    return anyActive;
  }

  _updateShockwaves(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const t = sw.age / sw.duration;
      if (t >= 1) {
        this.scene.remove(sw.mesh);
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const scale = 0.6 + easeOutCubic(t) * sw.maxScale;
      sw.mesh.scale.set(scale, scale, 1);
      sw.mesh.material.opacity = (1 - t) * 0.8;
    }
  }

  _updateCamera(dt) {
    const aspect = this.aspect || 1.6;
    const tPortrait = clamp((1.15 - aspect) / 0.68, 0, 1);
    const ease = easeOutCubic(this.transitionT);
    const targetFov = lerp(36, lerp(46, 56, tPortrait), ease);
    if (Math.abs(this.camera.fov - targetFov) > 0.05 || Math.abs(this.camera.aspect - aspect) > 0.001) {
      this.camera.fov = targetFov;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    const jumpFollowY = this.state === 'running' ? Math.max(0, (this.runnerY - 1.2) * 0.22) : 0;
    let camX = lerp(0, lerp(-5.6, -9.2, tPortrait), ease);
    let camY = lerp(0.35, lerp(3.6, 4.7, tPortrait) + jumpFollowY, ease);
    const camZ = lerp(11.5, lerp(11.4, 13.6, tPortrait), ease);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const mag = this.shakeIntensity * (this.shakeTime / 0.35);
      camX += (Math.random() - 0.5) * mag;
      camY += (Math.random() - 0.5) * mag;
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(lerp(0, lerp(5.2, 4.1, tPortrait), ease), lerp(0.35, 1.35 + jumpFollowY * 0.45, ease), lerp(0, lerp(-0.15, 0, tPortrait), ease));
  }

  _getHudSnapshot() {
    return {
      progress: this.progress, overload: this.overload,
      speedMultiplier: this.currentSpeed / 14.6, hasShield: this.hasShield,
      obstaclesCleared: this.obstaclesCleared
    };
  }

  dispose() {
    this.loop.dispose();
    this._unguardContext?.();
    disposeTree(this.scene);
    this.renderer.dispose();
  }
}
