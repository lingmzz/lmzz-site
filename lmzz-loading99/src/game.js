import * as THREE from 'three';
import { createTexturePack } from './textures.js';

const GRAVITY = -42;
const JUMP1_VEL = 14.4;
const JUMP2_VEL = 13.2;
const SLAM_VEL = -30;
const RUNNER_SIZE = 0.92;
const RUNNER_HALF = RUNNER_SIZE * 0.5;
const COYOTE_TIME = 0.095;
const JUMP_BUFFER_TIME = 0.13;
const MAX_PARTICLES = 280;

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

export class RunnerGame {
  constructor(canvas, audio, callbacks) {
    this.canvas = canvas;
    this.audio = audio;
    this.callbacks = callbacks;

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.state = 'disguise'; // 'disguise' | 'transition' | 'running' | 'paused' | 'gameover'

    // Run metrics
    this.progress = 99.0;
    this.overload = false;
    this.gateSpawned = false;
    this.obstaclesCleared = 0;
    this.packetsCollected = 0;
    this.packetCombo = 0;
    this.hasShield = false;
    this.invulnTimer = 0;
    this.speedBoostTimer = 0;
    this.hitStopTimer = 0;

    // Track & spawning
    this.baseSpeed = 14.6;
    this.currentSpeed = 14.6;
    this.scrollDistance = 0;
    this.spawnTimer = 0;
    this.lastPattern = -1;
    this.elapsedRun = 0;
    this.hasJumpedOnce = false;

    // Runner physics
    this.runnerY = RUNNER_HALF;
    this.runnerVy = 0;
    this.grounded = true;
    this.jumpsUsed = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.isSlamming = false;
    this.flipProgress = 0;
    this.isFlipping = false;
    this.squashX = 1;
    this.squashY = 1;

    // Camera transition & shake
    this.transitionT = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.cameraPos = new THREE.Vector3(0, 0.35, 11.5);
    this.cameraLook = new THREE.Vector3(0, 0.35, 0);

    // Dynamic entity lists
    this.obstacles = [];
    this.packets = [];
    this.gate = null;
    this.shockwaves = [];
    this.trailHistory = [];

    this._initRenderer();
    this._initSharedAssets();
    this._initScene();
    this._initTrack();
    this._initRunner();
    this._initParticles();
    this._initTrail();

    this.resize();
    this._lastTime = performance.now();
    this._rafId = 0;
    this._loop = this._loop.bind(this);
    this._rafId = requestAnimationFrame(this._loop);
  }

  _initRenderer() {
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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.textures = createTexturePack(this.renderer.capabilities.getMaxAnisotropy());
  }

  _initSharedAssets() {
    const t = this.textures;

    const redMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.35,
      metalness: 0.08
    });
    const cap502Mat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.35,
      metalness: 0.15
    });
    const face404 = new THREE.MeshStandardMaterial({
      map: t.obstacle404,
      roughness: 0.42,
      metalness: 0.05
    });
    const face502 = new THREE.MeshStandardMaterial({
      map: t.obstacle502,
      roughness: 0.38,
      metalness: 0.1
    });
    const faceTimeout = new THREE.MeshStandardMaterial({
      map: t.obstacleTimeout,
      roughness: 0.38,
      metalness: 0.06
    });
    const faceCors = new THREE.MeshStandardMaterial({
      map: t.obstacleCors,
      roughness: 0.32,
      metalness: 0.14
    });

    this.shared = {
      geo404: new THREE.BoxGeometry(1.05, 1.48, 1.16),
      mats404: [face404, face404, redMat, redMat, face404, face404],

      geo502: new THREE.BoxGeometry(1.18, 2.68, 1.24),
      mats502: [face502, face502, cap502Mat, cap502Mat, face502, face502],

      geoTimeout: new THREE.BoxGeometry(2.35, 0.8, 1.48),
      matsTimeout: [redMat, redMat, redMat, redMat, faceTimeout, faceTimeout],
      geoTimeoutLeg: new THREE.BoxGeometry(0.05, 1.38, 0.05),
      matTimeoutLeg: new THREE.MeshBasicMaterial({
        color: 0xdc2626,
        transparent: true,
        opacity: 0.32
      }),

      geoCors: new THREE.BoxGeometry(1.06, 1.06, 1.06),
      matCors: faceCors,

      geoPacketGem: new THREE.OctahedronGeometry(0.32, 0),
      matPacketPct: new THREE.MeshStandardMaterial({
        color: 0xd97706,
        emissive: 0xd97706,
        emissiveIntensity: 0.25,
        roughness: 0.2,
        metalness: 0.65
      }),
      matPacketKb: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.25,
        roughness: 0.2,
        metalness: 0.65
      }),
      geoPacketRing: new THREE.TorusGeometry(0.46, 0.025, 8, 20),
      matRingPct: new THREE.MeshBasicMaterial({
        color: 0xd97706,
        transparent: true,
        opacity: 0.65
      }),
      matRingKb: new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        transparent: true,
        opacity: 0.65
      }),
      spriteMatPct: new THREE.SpriteMaterial({
        map: t.packetLabelPct,
        transparent: true,
        depthWrite: false
      }),
      spriteMatKb: new THREE.SpriteMaterial({
        map: t.packetLabelKb,
        transparent: true,
        depthWrite: false
      })
    };
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);
    this.scene.fog = new THREE.Fog(0xffffff, 24, 62);

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 110);
    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);

    // Bright studio gallery lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.3);
    hemi.position.set(0, 20, 0);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(-7, 22, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 34;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.bias = -0.0006;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.5);
    rimLight.position.set(16, 8, -12);
    this.scene.add(rimLight);

    // Pure white gallery paper floor receiving crisp ShadowMaterial shadows
    const floorGeo = new THREE.PlaneGeometry(160, 160);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.11 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(18, -0.37, 0);
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  _initTrack() {
    this.trackGroup = new THREE.Group();
    this.scene.add(this.trackGroup);

    const trackLength = 96;
    const trackHeight = 0.36;
    const trackDepth = 2.5;

    const topMat = new THREE.MeshStandardMaterial({
      map: this.textures.trackTop,
      roughness: 0.72,
      metalness: 0.04
    });
    const sideMat = new THREE.MeshStandardMaterial({
      map: this.textures.trackSide,
      roughness: 0.55,
      metalness: 0.08
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      roughness: 0.4,
      metalness: 0.2
    });

    const beamGeo = new THREE.BoxGeometry(trackLength, trackHeight, trackDepth);
    const beamMaterials = [
      darkMat, // +x
      darkMat, // -x
      topMat,  // +y (top surface)
      darkMat, // -y
      sideMat, // +z (camera-facing side)
      sideMat  // -z
    ];
    this.trackBeam = new THREE.Mesh(beamGeo, beamMaterials);
    this.trackBeam.position.set(24, -trackHeight / 2, 0);
    this.trackBeam.receiveShadow = true;
    this.trackBeam.castShadow = true;
    this.trackGroup.add(this.trackBeam);

    // Sleek glowing cobalt progress energy strip along the front edge
    const stripGeo = new THREE.BoxGeometry(trackLength, 0.055, 0.05);
    this.energyStripMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });
    this.energyStrip = new THREE.Mesh(stripGeo, this.energyStripMat);
    this.energyStrip.position.set(24, -0.22, trackDepth / 2 + 0.015);
    this.trackGroup.add(this.energyStrip);

    // Floating architectural ruler tick posts along background rail
    this.tickPosts = [];
    const postCount = 24;
    const spacing = 3.2;
    const minorMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
    const majorMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const capMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });

    for (let i = 0; i < postCount; i++) {
      const isMajor = i % 4 === 0;
      const g = new THREE.Group();
      const h = isMajor ? 1.55 : 0.72;
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(isMajor ? 0.055 : 0.032, h, 0.04),
        isMajor ? majorMat : minorMat
      );
      post.position.y = h / 2 - 0.1;
      g.add(post);

      if (isMajor) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.07), capMat);
        cap.position.y = h - 0.05;
        g.add(cap);
      }

      g.position.set(-14 + i * spacing, 0, -1.78);
      this.trackGroup.add(g);
      this.tickPosts.push({ group: g, span: postCount * spacing });
    }
  }

  _initRunner() {
    this.runnerGroup = new THREE.Group();
    this.runnerGroup.position.set(0, RUNNER_HALF, 0);
    this.scene.add(this.runnerGroup);

    const faceMat = new THREE.MeshStandardMaterial({
      map: this.textures.runner99,
      roughness: 0.24,
      metalness: 0.18
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      roughness: 0.22,
      metalness: 0.35
    });

    this.runnerFaceMat = faceMat;

    const cubeGeo = new THREE.BoxGeometry(RUNNER_SIZE, RUNNER_SIZE, RUNNER_SIZE);
    this.runnerMesh = new THREE.Mesh(cubeGeo, [
      faceMat,
      faceMat,
      capMat,
      capMat,
      faceMat,
      faceMat
    ]);
    this.runnerMesh.castShadow = true;
    this.runnerMesh.receiveShadow = true;
    this.runnerGroup.add(this.runnerMesh);

    // Crisp cobalt edge frame around runner
    const edges = new THREE.EdgesGeometry(cubeGeo);
    this.runnerEdgeMat = new THREE.LineBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.9
    });
    const wireframe = new THREE.LineSegments(edges, this.runnerEdgeMat);
    wireframe.scale.setScalar(1.015);
    this.runnerMesh.add(wireframe);

    // Shield aura ring (visible when player has 1-hit buffer shield)
    const shieldGeo = new THREE.TorusGeometry(0.76, 0.04, 10, 28);
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: 0x059669,
      transparent: true,
      opacity: 0.85
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, this.shieldMat);
    this.shieldMesh.visible = false;
    this.runnerGroup.add(this.shieldMesh);

    // Speed-thrill cobalt-gold aura wireframe (brief flash on packet collect)
    const auraGeo = new THREE.BoxGeometry(RUNNER_SIZE * 1.24, RUNNER_SIZE * 1.24, RUNNER_SIZE * 1.24);
    const auraEdges = new THREE.EdgesGeometry(auraGeo);
    this.auraMat = new THREE.LineBasicMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0
    });
    this.auraMesh = new THREE.LineSegments(auraEdges, this.auraMat);
    this.runnerGroup.add(this.auraMesh);
  }

  _initParticles() {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.12
    });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.castShadow = true;
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    this.particles = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        size: 0.1,
        life: 0,
        maxLife: 1,
        gravity: -28
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _tmpColor.setHex(0x111111));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    this._particleCursor = 0;
  }

  _initTrail() {
    this.trailCount = 14;
    this.trailMeshes = [];
    const geo = new THREE.BoxGeometry(0.46, RUNNER_SIZE * 0.72, RUNNER_SIZE * 0.62);

    for (let i = 0; i < this.trailCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.trailMeshes.push(m);
    }
    this.trailSampleTimer = 0;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;

    this.aspect = w / h;
    this.renderer.setSize(w, h, false);
    this._updateCamera(0);
  }

  setReducedMotion(flag) {
    this.reducedMotion = flag;
  }

  // =========================================================
  // Public Lifecycle Controls
  // =========================================================

  emitDisguiseSparks(stage) {
    // Emit crisp ink + cobalt sparks near the right edge of the centered bar
    const count = stage === 1 ? 16 : stage === 2 ? 28 : 44;
    const colors = stage === 3 ? [0x2563eb, 0x111111, 0xd97706] : [0x111111, 0x2563eb];
    for (let i = 0; i < count; i++) {
      const color = colors[i % colors.length];
      this._spawnParticle({
        x: 0.4 + (Math.random() - 0.5) * 0.6,
        y: 0.45 + (Math.random() - 0.5) * 0.4,
        z: 0.3 + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.35) * (stage === 3 ? 12 : 7),
        vy: 2.5 + Math.random() * (stage === 3 ? 10 : 6),
        vz: (Math.random() - 0.5) * 7,
        size: 0.08 + Math.random() * 0.11,
        life: 0.45 + Math.random() * 0.45,
        color,
        gravity: -24
      });
    }
    this._triggerShake(stage === 3 ? 0.35 : 0.16, stage === 3 ? 0.25 : 0.1);
  }

  startFromDisguise() {
    this._resetRunState();
    this.state = 'transition';
    this.transitionT = this.reducedMotion ? 1 : 0;

    // Launch hop as runner pops free from the bar
    this.runnerY = RUNNER_HALF;
    this.runnerVy = 9.2;
    this.grounded = false;
    this.jumpsUsed = 0;

    this.emitDisguiseSparks(3);
    this.callbacks.onStateChange('transition');
    this.callbacks.onHudUpdate(this._getHudSnapshot());
  }

  restartRun() {
    this._resetRunState();
    this.state = 'running';
    this.transitionT = 1;
    this.spawnTimer = 0.85;
    this._updateCamera(0);
    this.callbacks.onStateChange('running');
    this.callbacks.onHudUpdate(this._getHudSnapshot());
  }

  returnToDisguise() {
    this._resetRunState();
    this.state = 'disguise';
    this.transitionT = 0;
    this._updateCamera(0);
    this.callbacks.onStateChange('disguise');
  }

  togglePause() {
    if (this.state === 'running') {
      this.state = 'paused';
      this.callbacks.onStateChange('paused', this._getHudSnapshot());
      return true;
    }
    if (this.state === 'paused') {
      this.state = 'running';
      this._lastTime = performance.now();
      this.callbacks.onStateChange('running', this._getHudSnapshot());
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
    if (this.state !== 'running') return;
    if (!this.grounded && !this.isSlamming) {
      this.isSlamming = true;
      this.runnerVy = Math.min(this.runnerVy, SLAM_VEL);
      this.audio.playSlamWhoosh();
    }
  }

  _consumeJumpBuffer() {
    if (this.jumpBufferTimer <= 0) return;

    // Jump 1 (grounded or within coyote grace)
    if (this.grounded || this.coyoteTimer > 0) {
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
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
      return;
    }

    // Jump 2 (Double Jump with 3D front-flip!)
    if (this.jumpsUsed < 2) {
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

    this.progress = 99.0;
    this.overload = false;
    this.gateSpawned = false;
    this.obstaclesCleared = 0;
    this.packetsCollected = 0;
    this.packetCombo = 0;
    this.hasShield = false;
    this.invulnTimer = 0;
    this.speedBoostTimer = 0;
    this.hitStopTimer = 0;

    this.baseSpeed = 14.6;
    this.currentSpeed = 14.6;
    this.scrollDistance = 0;
    this.spawnTimer = 1.35;
    this.lastPattern = -1;
    this.elapsedRun = 0;
    this.hasJumpedOnce = false;

    this.runnerY = RUNNER_HALF;
    this.runnerVy = 0;
    this.grounded = true;
    this.jumpsUsed = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.isSlamming = false;
    this.isFlipping = false;
    this.flipProgress = 0;
    this.squashX = 1;
    this.squashY = 1;

    this.runnerGroup.visible = true;
    this.runnerGroup.position.set(0, RUNNER_HALF, 0);
    this.runnerMesh.rotation.set(0, 0, 0);
    this.runnerMesh.scale.set(1, 1, 1);
    this.runnerFaceMat.map = this.textures.runner99;
    this.runnerFaceMat.needsUpdate = true;
    this.runnerEdgeMat.color.setHex(0x2563eb);
    this.energyStripMat.color.setHex(0x2563eb);
    this.shieldMesh.visible = false;
    this.auraMat.opacity = 0;

    this.trailHistory.length = 0;
    for (const m of this.trailMeshes) {
      m.visible = false;
    }
  }

  _clearEntities() {
    for (const obs of this.obstacles) {
      this.scene.remove(obs.group);
    }
    this.obstacles.length = 0;

    for (const pkt of this.packets) {
      this.scene.remove(pkt.group);
    }
    this.packets.length = 0;

    if (this.gate) {
      this.scene.remove(this.gate.group);
      this.gate = null;
    }

    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      sw.mesh.material.dispose();
    }
    this.shockwaves.length = 0;
  }

  // =========================================================
  // Spawning: Obstacles, Golden Packet Arcs & 100% Glass Gate
  // =========================================================

  _spawnObstacle(kind, xOffset = 0) {
    const x = 36 + xOffset;
    const group = new THREE.Group();
    const s = this.shared;
    let collider;

    if (kind === '404') {
      const w = 1.05;
      const h = 1.48;
      const mesh = new THREE.Mesh(s.geo404, s.mats404);
      mesh.position.y = h / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      collider = { minX: -w * 0.43, maxX: w * 0.43, minY: 0, maxY: h * 0.92 };
    } else if (kind === '502') {
      const w = 1.18;
      const h = 2.68;
      const mesh = new THREE.Mesh(s.geo502, s.mats502);
      mesh.position.y = h / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      collider = { minX: -w * 0.42, maxX: w * 0.42, minY: 0, maxY: h * 0.93 };
    } else if (kind === 'timeout') {
      // Floating elevated red bar — stay on ground to pass underneath, or double-jump over!
      const w = 2.35;
      const h = 0.8;
      const bottomY = 1.38;
      const centerY = bottomY + h / 2;

      const bar = new THREE.Mesh(s.geoTimeout, s.matsTimeout);
      bar.position.y = centerY;
      bar.castShadow = true;
      bar.receiveShadow = true;
      group.add(bar);

      // Subtle architectural side guide posts outside runner lane (purely visual depth cues)
      [-1.08, 1.08].forEach((lz) => {
        const legL = new THREE.Mesh(s.geoTimeoutLeg, s.matTimeoutLeg);
        legL.position.set(-w * 0.44, bottomY / 2, lz);
        const legR = new THREE.Mesh(s.geoTimeoutLeg, s.matTimeoutLeg);
        legR.position.set(w * 0.44, bottomY / 2, lz);
        group.add(legL, legR);
      });

      collider = {
        minX: -w * 0.44,
        maxX: w * 0.44,
        minY: bottomY + 0.06,
        maxY: bottomY + h - 0.04
      };
    } else {
      // 'cors' — rotating amber-vermilion cube hazard
      const size = 1.06;
      const baseY = 0.92;
      const mesh = new THREE.Mesh(s.geoCors, s.matCors);
      mesh.position.y = baseY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      collider = {
        minX: -size * 0.44,
        maxX: size * 0.44,
        minY: baseY - size * 0.42,
        maxY: baseY + size * 0.42
      };
      group.userData.spinMesh = mesh;
      group.userData.baseY = baseY;
      group.userData.phase = Math.random() * Math.PI * 2;
    }

    group.position.set(x, 0, 0);
    this.scene.add(group);

    this.obstacles.push({
      kind,
      group,
      x,
      collider,
      cleared: false
    });
  }

  _spawnPacket(x, y, isKb = false) {
    const s = this.shared;
    const group = new THREE.Group();
    group.position.set(x, y, 0);

    const gem = new THREE.Mesh(s.geoPacketGem, isKb ? s.matPacketKb : s.matPacketPct);
    gem.castShadow = true;
    group.add(gem);

    // Crisp floating halo ring
    const ring = new THREE.Mesh(s.geoPacketRing, isKb ? s.matRingKb : s.matRingPct);
    group.add(ring);

    // Floating +1% or KB badge sprite
    const sprite = new THREE.Sprite(isKb ? s.spriteMatKb : s.spriteMatPct);
    sprite.scale.set(0.9, 0.45, 1);
    sprite.position.set(0, 0.68, 0);
    group.add(sprite);

    this.scene.add(group);
    this.packets.push({
      group,
      gem,
      ring,
      x,
      baseY: y,
      phase: Math.random() * Math.PI * 2,
      isKb,
      collected: false
    });
  }

  _spawnPattern() {
    // Choose varied, rhythmic, fair obstacle + packet patterns
    const pool = this.overload
      ? [0, 1, 2, 3, 4, 5, 6]
      : this.elapsedRun < 4.5
        ? [0, 2, 0, 3]
        : [0, 1, 2, 3, 4, 5];

    let pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick === this.lastPattern) {
      pick = pool[(pool.indexOf(pick) + 1) % pool.length];
    }
    this.lastPattern = pick;

    if (pick === 0) {
      // Classic 404 + inviting single-jump golden packet arc
      this._spawnObstacle('404', 0);
      this._spawnPacket(36 - 1.5, 1.85, false);
      this._spawnPacket(36, 2.45, true);
      this._spawnPacket(36 + 1.5, 1.85, false);
      return 1.38;
    }

    if (pick === 1) {
      // Tall 502 server tower + high double-jump golden bonus
      this._spawnObstacle('502', 0);
      this._spawnPacket(36, 3.65, false);
      return 1.52;
    }

    if (pick === 2) {
      // Floating Timeout bar — ground packets reward staying low to run under!
      this._spawnObstacle('timeout', 0);
      this._spawnPacket(36 - 1.0, 0.56, true);
      this._spawnPacket(36 + 1.0, 0.56, false);
      return 1.44;
    }

    if (pick === 3) {
      // Rotating CORS cube hazard + cresting packet
      this._spawnObstacle('cors', 0);
      this._spawnPacket(36, 2.55, false);
      return 1.38;
    }

    if (pick === 4) {
      // Rhythmic combo: 404 followed by Timeout (encourages Fast-Drop Slam!)
      this._spawnObstacle('404', 0);
      this._spawnPacket(36, 2.4, false);
      this._spawnObstacle('timeout', 8.8);
      this._spawnPacket(36 + 8.8, 0.56, true);
      return 2.05;
    }

    if (pick === 5) {
      // Twin 404 hop rhythm
      this._spawnObstacle('404', 0);
      this._spawnObstacle('cors', 8.6);
      this._spawnPacket(36 + 4.3, 1.65, true);
      return 2.05;
    }

    // Overload exclusive pattern 6: 502 + rapid Timeout slam-under
    this._spawnObstacle('502', 0);
    this._spawnPacket(36, 3.7, false);
    this._spawnObstacle('timeout', 9.6);
    this._spawnPacket(36 + 9.6, 0.56, true);
    return 2.15;
  }

  _spawnGlassGate() {
    this.gateSpawned = true;
    const x = 38;
    const group = new THREE.Group();
    group.position.set(x, 0, 0);

    // Translucent 100% glass pane spanning the entire track
    const paneGeo = new THREE.BoxGeometry(0.18, 4.4, 2.55);
    const paneMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.gate100,
      transparent: true,
      opacity: 0.88,
      roughness: 0.1,
      metalness: 0.1,
      transmission: 0.25,
      side: THREE.DoubleSide
    });
    const pane = new THREE.Mesh(paneGeo, paneMat);
    pane.position.y = 2.2;
    pane.castShadow = true;
    group.add(pane);

    // Monumental cobalt-and-gold architectural gate pillars
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      roughness: 0.25,
      metalness: 0.4
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0xd97706,
      emissiveIntensity: 0.2,
      roughness: 0.25,
      metalness: 0.7
    });
    const pillarGeo = new THREE.BoxGeometry(0.32, 4.9, 0.32);

    [-1.4, 1.4].forEach((z) => {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(0, 2.45, z);
      p.castShadow = true;
      group.add(p);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.42), goldMat);
      cap.position.set(0, 4.95, z);
      group.add(cap);
    });

    // Top lintel beam
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 3.2), goldMat);
    lintel.position.set(0, 4.55, 0);
    group.add(lintel);

    this.scene.add(group);
    this.gate = { group, pane, x, shattered: false };
  }

  _shatterGlassGate() {
    if (!this.gate || this.gate.shattered) return;
    this.gate.shattered = true;
    this.gate.pane.visible = false;

    this.overload = true;
    this.progress = 100.0;
    this.hitStopTimer = this.reducedMotion ? 0 : 0.095;

    // Visual upgrade for Overload Mode
    this.runnerFaceMat.map = this.textures.runnerOverload;
    this.runnerFaceMat.needsUpdate = true;
    this.runnerEdgeMat.color.setHex(0x059669);
    this.energyStripMat.color.setHex(0x059669);

    this.audio.playBreakthrough();
    this._triggerShake(0.45, 0.36);
    this._spawnShockwave(0x2563eb, 4.2);

    // 96 dramatic cobalt, gold, and frosted-white glass shards exploding forward!
    const palette = [0x2563eb, 0x60a5fa, 0xd97706, 0xfbbf24, 0xf8fafc, 0x059669];
    for (let i = 0; i < 96; i++) {
      this._spawnParticle({
        x: (Math.random() - 0.3) * 0.8,
        y: 0.35 + Math.random() * 3.8,
        z: (Math.random() - 0.5) * 2.4,
        vx: 4 + Math.random() * 14,
        vy: 1.5 + Math.random() * 9.5,
        vz: (Math.random() - 0.5) * 9,
        size: 0.1 + Math.random() * 0.24,
        life: 0.8 + Math.random() * 0.75,
        color: palette[i % palette.length],
        gravity: -22
      });
    }

    this.callbacks.onBreakthrough();
  }

  _spawnShockwave(colorHex = 0x2563eb, maxScale = 2.6) {
    const geo = new THREE.RingGeometry(0.42, 0.58, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.025, 0);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, age: 0, duration: 0.38, maxScale });
  }

  _spawnParticle({ x, y, z, vx, vy, vz, size, life, color, gravity = -28 }) {
    const idx = this._particleCursor;
    this._particleCursor = (this._particleCursor + 1) % MAX_PARTICLES;
    const p = this.particles[idx];
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = Math.random() * Math.PI;
    p.ry = Math.random() * Math.PI;
    p.rz = Math.random() * Math.PI;
    p.vrx = (Math.random() - 0.5) * 14;
    p.vry = (Math.random() - 0.5) * 14;
    p.vrz = (Math.random() - 0.5) * 14;
    p.size = size;
    p.life = life;
    p.maxLife = life;
    p.gravity = gravity;

    this.particleMesh.setColorAt(idx, _tmpColor.setHex(color));
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  _emitJumpDust(count, colorHex) {
    for (let i = 0; i < count; i++) {
      this._spawnParticle({
        x: -0.2 + (Math.random() - 0.5) * 0.5,
        y: Math.max(0.08, this.runnerY - RUNNER_HALF + 0.08),
        z: (Math.random() - 0.5) * 0.65,
        vx: -4 - Math.random() * 5,
        vy: 0.8 + Math.random() * 3.2,
        vz: (Math.random() - 0.5) * 3.5,
        size: 0.07 + Math.random() * 0.08,
        life: 0.28 + Math.random() * 0.22,
        color: i % 3 === 0 ? 0x111111 : colorHex,
        gravity: -16
      });
    }
  }

  _emitCrashShatter() {
    this.runnerGroup.visible = false;
    const palette = [0x111111, 0x111111, 0x2563eb, 0xdc2626, 0x334155];
    for (let i = 0; i < 56; i++) {
      this._spawnParticle({
        x: (Math.random() - 0.5) * 0.75,
        y: this.runnerY + (Math.random() - 0.5) * 0.75,
        z: (Math.random() - 0.5) * 0.75,
        vx: (Math.random() - 0.55) * 11,
        vy: 3.5 + Math.random() * 9.5,
        vz: (Math.random() - 0.5) * 10,
        size: 0.1 + Math.random() * 0.14,
        life: 0.95 + Math.random() * 0.65,
        color: palette[i % palette.length],
        gravity: -28
      });
    }
  }

  _emitObstacleShatter(obs) {
    const palette = [0xdc2626, 0x111111, 0xffffff, 0x059669];
    for (let i = 0; i < 30; i++) {
      this._spawnParticle({
        x: obs.x + (Math.random() - 0.5) * 0.9,
        y: 0.5 + Math.random() * 1.4,
        z: (Math.random() - 0.5) * 0.9,
        vx: 2 + Math.random() * 9,
        vy: 2 + Math.random() * 8,
        vz: (Math.random() - 0.5) * 8,
        size: 0.1 + Math.random() * 0.14,
        life: 0.65 + Math.random() * 0.45,
        color: palette[i % palette.length],
        gravity: -26
      });
    }
  }

  _triggerShake(duration, intensity) {
    if (this.reducedMotion) return;
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  // =========================================================
  // Main Animation Loop
  // =========================================================

  _loop(now) {
    this._rafId = requestAnimationFrame(this._loop);

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this._lastTime) / 1000));
    this._lastTime = now;

    if (this.state === 'paused') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Brief cinematic hit-stop on 100% glass smash
    let dt = rawDt;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      dt = rawDt * 0.22;
    }

    if (this.state === 'disguise') {
      this._updateParticles(dt);
      this._updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
      return;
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

    this._updateParticles(dt);
    this._updateShockwaves(dt);
    this._updateCamera(dt);

    this.renderer.render(this.scene, this.camera);
  }

  _updateRun(dt) {
    this.elapsedRun += dt;

    // Progressive track speed
    if (!this.overload) {
      const t99 = Math.max(0, Math.min(1, this.progress - 99.0));
      this.baseSpeed = 14.6 + t99 * 2.0;
    } else {
      const over = Math.min(180, this.progress - 100.0);
      this.baseSpeed = 16.8 + over * 0.048;
    }

    if (this.speedBoostTimer > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    }
    const boostAdd = this.speedBoostTimer > 0 ? 1.8 : 0;
    this.currentSpeed = Math.min(26.5, this.baseSpeed + boostAdd);

    // Passive percentage progress
    if (!this.overload) {
      const maxPreGate = this.gateSpawned ? 99.9 : 99.85;
      this.progress = Math.min(maxPreGate, this.progress + dt * 0.044);
      if (this.progress >= 99.8 && !this.gateSpawned) {
        this._spawnGlassGate();
      }
    } else {
      this.progress += dt * 0.95;
    }

    // Scroll track UV & floating architectural tick posts
    const dx = this.currentSpeed * dt;
    this.scrollDistance += dx;
    this.textures.trackTop.offset.x = (this.scrollDistance * 0.25) % 1;
    this.textures.trackSide.offset.x = (this.scrollDistance * 0.28) % 1;

    for (const post of this.tickPosts) {
      post.group.position.x -= dx;
      if (post.group.position.x < -16) {
        post.group.position.x += post.span;
      }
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
        this.isSlamming = false;
        this.isFlipping = false;
        this.runnerMesh.rotation.z = 0;

        if (wasSlam) {
          this.squashX = 1.32;
          this.squashY = 0.68;
          this.audio.playSlamImpact();
          this._spawnShockwave(this.overload ? 0x059669 : 0x2563eb, 2.8);
          this._triggerShake(0.18, 0.16);
          this._emitJumpDust(16, 0x111111);
        } else {
          this.squashX = 1.16;
          this.squashY = 0.85;
        }
        this._consumeJumpBuffer();
      }
    } else {
      this.coyoteTimer = COYOTE_TIME;
      this._consumeJumpBuffer();
    }

    // Smooth squash & stretch recovery
    const relax = 1 - Math.exp(-16 * dt);
    this.squashX += (1 - this.squashX) * relax;
    this.squashY += (1 - this.squashY) * relax;

    this.runnerGroup.position.y = this.runnerY - RUNNER_HALF * (1 - this.squashY);
    this.runnerMesh.scale.set(this.squashX, this.squashY, 1 + (1 - this.squashY) * 0.4);

    // Runner rotation: double-jump front flip or subtle jump tilt
    if (this.isFlipping) {
      this.flipProgress += dt * 3.1;
      if (this.flipProgress >= 1) {
        this.isFlipping = false;
        this.runnerMesh.rotation.z = 0;
      } else {
        this.runnerMesh.rotation.z = -this.flipProgress * Math.PI * 2;
      }
    } else if (!this.grounded) {
      const tilt = THREE.MathUtils.clamp(this.runnerVy * 0.025, -0.32, 0.28);
      this.runnerMesh.rotation.z = tilt;
    } else {
      this.runnerMesh.rotation.z *= 0.8;
    }

    // Invulnerability blink & shield/aura visuals
    if (this.invulnTimer > 0) {
      this.runnerMesh.visible = Math.floor(this.invulnTimer * 22) % 2 === 0;
    } else {
      this.runnerMesh.visible = true;
    }

    this.shieldMesh.visible = this.hasShield;
    if (this.hasShield) {
      this.shieldMesh.rotation.y += dt * 3.4;
      this.shieldMesh.rotation.x = Math.sin(this.elapsedRun * 4) * 0.35;
    }

    if (this.speedBoostTimer > 0) {
      this.auraMat.opacity = Math.min(0.85, this.speedBoostTimer * 0.7);
      this.auraMesh.rotation.y -= dt * 4.5;
    } else {
      this.auraMat.opacity = 0;
    }

    // Update cobalt motion trail
    this._updateTrail(dt, dx);

    // Spawning obstacles (pause briefly while 100% Glass Gate is approaching)
    const gateApproaching = this.gate && !this.gate.shattered;
    if (this.state === 'running' && !gateApproaching) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const baseInterval = this._spawnPattern();
        const speedFactor = 14.6 / this.currentSpeed;
        this.spawnTimer = Math.max(0.82, baseInterval * speedFactor);
      }
    }

    // Update 100% Glass Gate
    if (this.gate) {
      this.gate.x -= dx;
      this.gate.group.position.x = this.gate.x;
      if (!this.gate.shattered && this.gate.x <= 0.45) {
        this._shatterGlassGate();
      }
      if (this.gate.x < -14) {
        this.scene.remove(this.gate.group);
        this.gate = null;
      }
    }

    // Update & collide Obstacles
    const rMinX = -RUNNER_HALF * 0.78;
    const rMaxX = RUNNER_HALF * 0.78;
    const rMinY = this.runnerY - RUNNER_HALF * 0.84;
    const rMaxY = this.runnerY + RUNNER_HALF * 0.84;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.x -= dx;
      obs.group.position.x = obs.x;

      if (obs.kind === 'cors') {
        const m = obs.group.userData.spinMesh;
        const t = this.elapsedRun * 2.8 + obs.group.userData.phase;
        if (!this.reducedMotion) {
          m.rotation.x = t * 0.9;
          m.rotation.y = t * 1.1;
        }
        const yOff = Math.sin(t * 1.3) * 0.14;
        m.position.y = obs.group.userData.baseY + yOff;
        obs.collider.minY = m.position.y - 0.45;
        obs.collider.maxY = m.position.y + 0.45;
      }

      // Mark obstacle cleared once behind runner
      if (!obs.cleared && obs.x + obs.collider.maxX < -RUNNER_HALF) {
        obs.cleared = true;
        this.obstaclesCleared += 1;
        if (!this.overload) {
          const cap = this.gateSpawned ? 99.9 : 99.84;
          this.progress = Math.min(cap, this.progress + 0.036);
        } else {
          this.progress += 1.2;
        }
      }

      // Collision test
      const c = obs.collider;
      const hitX = obs.x + c.minX < rMaxX && obs.x + c.maxX > rMinX;
      const hitY = c.minY < rMaxY && c.maxY > rMinY;

      if (hitX && hitY && this.invulnTimer <= 0) {
        if (this.hasShield) {
          // Shield absorbs the crash!
          this.hasShield = false;
          this.invulnTimer = 0.65;
          this.audio.playShieldBreak();
          this._triggerShake(0.24, 0.2);
          this._emitObstacleShatter(obs);
          this.scene.remove(obs.group);
          this.obstacles.splice(i, 1);
          this.callbacks.onShieldAbsorb();
          continue;
        } else {
          this._handleGameOver(obs.kind);
          return;
        }
      }

      if (obs.x < -14) {
        this.scene.remove(obs.group);
        this.obstacles.splice(i, 1);
      }
    }

    // Update & collect Golden Packets
    for (let i = this.packets.length - 1; i >= 0; i--) {
      const pkt = this.packets[i];
      pkt.x -= dx;
      pkt.group.position.x = pkt.x;
      const bob = Math.sin(this.elapsedRun * 4.5 + pkt.phase) * 0.12;
      pkt.group.position.y = pkt.baseY + bob;

      if (!this.reducedMotion) {
        pkt.gem.rotation.y += dt * 3.4;
        pkt.gem.rotation.x += dt * 1.4;
        pkt.ring.rotation.x += dt * 2.2;
        pkt.ring.rotation.y -= dt * 1.8;
      }

      const distX = Math.abs(pkt.x);
      const distY = Math.abs(pkt.group.position.y - this.runnerY);
      if (distX < 0.88 && distY < 0.92) {
        this._collectPacket(pkt);
        this.scene.remove(pkt.group);
        this.packets.splice(i, 1);
        continue;
      }

      if (pkt.x < -14) {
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

    if (!this.overload) {
      const cap = this.gateSpawned ? 99.9 : 99.85;
      this.progress = Math.min(cap, this.progress + 0.088);
    } else {
      this.progress += 2.4;
    }

    this.audio.playCollect(this.packetCombo);

    // Golden sparkle burst
    const colors = [0xd97706, 0xfbbf24, 0x2563eb];
    for (let i = 0; i < 14; i++) {
      this._spawnParticle({
        x: pkt.x,
        y: pkt.group.position.y,
        z: 0,
        vx: (Math.random() - 0.5) * 6,
        vy: 1.5 + Math.random() * 5,
        vz: (Math.random() - 0.5) * 5,
        size: 0.08 + Math.random() * 0.08,
        life: 0.38 + Math.random() * 0.24,
        color: colors[i % colors.length],
        gravity: -14
      });
    }

    let grantedShield = false;
    if (this.packetCombo > 0 && this.packetCombo % 3 === 0 && !this.hasShield) {
      this.hasShield = true;
      grantedShield = true;
    }

    this.callbacks.onPacketCollect({
      combo: this.packetCombo,
      isKb: pkt.isKb,
      grantedShield,
      overload: this.overload
    });
  }

  _handleGameOver(hitKind) {
    this.state = 'gameover';
    this.audio.playCrash();
    this._triggerShake(0.42, 0.34);
    this._emitCrashShatter();

    for (const m of this.trailMeshes) {
      m.visible = false;
    }

    this.callbacks.onGameOver({
      finalProgress: this.progress,
      overload: this.overload,
      obstaclesCleared: this.obstaclesCleared,
      packetsCollected: this.packetsCollected,
      hitKind
    });
  }

  _updateTrail(dt, dx) {
    // Shift existing history backward with track motion
    for (let i = 0; i < this.trailHistory.length; i++) {
      this.trailHistory[i].x -= dx;
    }

    this.trailSampleTimer += dt;
    if (this.trailSampleTimer >= 0.024) {
      this.trailSampleTimer = 0;
      this.trailHistory.unshift({ x: -0.25, y: this.runnerY });
      if (this.trailHistory.length > this.trailCount) {
        this.trailHistory.pop();
      }
    }

    const trailColor = this.overload ? 0x059669 : 0x2563eb;
    for (let i = 0; i < this.trailCount; i++) {
      const m = this.trailMeshes[i];
      const sample = this.trailHistory[i];
      if (!sample || !this.runnerGroup.visible) {
        m.visible = false;
        continue;
      }
      const frac = 1 - i / this.trailCount;
      m.visible = true;
      m.position.set(sample.x, sample.y, 0);
      m.scale.set(0.75 * frac, 0.85 * frac, 0.85 * frac);
      m.material.color.setHex(trailColor);
      m.material.opacity = frac * 0.34;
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
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      // Bounce off track surface
      if (p.y < p.size * 0.5 && Math.abs(p.z) < 1.35) {
        p.y = p.size * 0.5;
        p.vy = -p.vy * 0.45;
        p.vx *= 0.8;
        p.vz *= 0.8;
      }

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      const s = p.size * Math.min(1, (p.life / p.maxLife) * 1.4);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }

    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _updateShockwaves(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const t = sw.age / sw.duration;
      if (t >= 1) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const scale = 0.6 + ease * sw.maxScale;
      sw.mesh.scale.set(scale, scale, 1);
      sw.mesh.material.opacity = (1 - t) * 0.8;
    }
  }

  _updateCamera(dt) {
    const aspect = this.aspect || 1.6;
    // Smoothly blend desktop wide framing and mobile portrait 3/4 framing
    const tPortrait = THREE.MathUtils.clamp((1.15 - aspect) / 0.68, 0, 1);

    const runFov = THREE.MathUtils.lerp(46, 56, tPortrait);
    const runPosX = THREE.MathUtils.lerp(-5.6, -9.2, tPortrait);
    const runPosY = THREE.MathUtils.lerp(3.6, 4.7, tPortrait);
    const runPosZ = THREE.MathUtils.lerp(11.4, 13.6, tPortrait);

    const runLookX = THREE.MathUtils.lerp(5.2, 4.1, tPortrait);
    const runLookY = THREE.MathUtils.lerp(1.35, 1.35, tPortrait);
    const runLookZ = THREE.MathUtils.lerp(-0.15, 0.0, tPortrait);

    // Cubic ease-out for Dimensional Awakening swing
    const ease = 1 - Math.pow(1 - this.transitionT, 3);

    const targetFov = THREE.MathUtils.lerp(36, runFov, ease);
    if (Math.abs(this.camera.fov - targetFov) > 0.05 || Math.abs(this.camera.aspect - aspect) > 0.001) {
      this.camera.fov = targetFov;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    // Slight vertical follow during high double-jumps
    const jumpFollowY = this.state === 'running' ? Math.max(0, (this.runnerY - 1.2) * 0.22) : 0;

    let camX = THREE.MathUtils.lerp(0, runPosX, ease);
    let camY = THREE.MathUtils.lerp(0.35, runPosY + jumpFollowY, ease);
    let camZ = THREE.MathUtils.lerp(11.5, runPosZ, ease);

    const lookX = THREE.MathUtils.lerp(0, runLookX, ease);
    const lookY = THREE.MathUtils.lerp(0.35, runLookY + jumpFollowY * 0.45, ease);
    const lookZ = THREE.MathUtils.lerp(0, runLookZ, ease);

    // Screen shake decay
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const mag = this.shakeIntensity * (this.shakeTime / 0.35);
      camX += (Math.random() - 0.5) * mag;
      camY += (Math.random() - 0.5) * mag;
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(lookX, lookY, lookZ);
  }

  _getHudSnapshot() {
    return {
      progress: this.progress,
      overload: this.overload,
      speedMultiplier: this.currentSpeed / 14.6,
      hasShield: this.hasShield,
      obstaclesCleared: this.obstaclesCleared
    };
  }
}
