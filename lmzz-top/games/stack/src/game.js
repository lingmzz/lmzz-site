import * as THREE from 'three';
import { createLoop, damp, easeOutCubic, watchReducedMotion } from '../../../src/shared/core.js';
import { createGalleryStage } from '../../../src/shared/three-kit.js';
import {
  SERVICE_CATALOG,
  createRackBaseMaterials,
  createBladeMaterialSet,
  createSliceMaterials,
} from './textures.js';
import { EffectsSystem } from './particles.js';

export const BASE_W = 3.2;
export const BASE_D = 3.2;
export const BLADE_H = 0.42;
export const PLINTH_H = 1.68;
export const PERFECT_TOLERANCE = 0.12;
export const GROW_EVERY = 5;
export const GROW_AMOUNT = 0.18;
export const ONLINE_MILESTONE_FLOOR = 15;

const disposeMaterials = (mats) => {
  const uniq = new Set(Array.isArray(mats) ? mats : [mats]);
  uniq.forEach((m) => m?.dispose());
};

export class ServerStackGame {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.reducedMotion = watchReducedMotion((v) => {
      this.reducedMotion = v;
      this.effects?.setReducedMotion(v);
    });
    this.contextLost = false;
    this.phase = 'idle';

    this.floor = 0;
    this.perfectStreak = 0;
    this.maxPerfectStreak = 0;
    this.onlineReached = false;
    this.topState = { x: 0, z: 0, w: BASE_W, d: BASE_D, yTop: PLINTH_H };

    this.stackedBlades = [];
    this.fallingSlices = [];
    this.blinkingLeds = [];
    this.baseLeds = [];
    this.activeBlade = null;

    this.camLookY = PLINTH_H + 0.3;
    this.camTargetY = PLINTH_H + 0.3;
    this.camZoom = 1;
    this.camTargetZoom = 1;
    this.camShake = 0;
    this.entranceProgress = 1;
    this.clockTime = 0;

    this._initScene();
    this._initRackBase();
    this.effects = new EffectsSystem(this.scene);
    this.effects.setReducedMotion(this.reducedMotion);

    this.loop = createLoop(
      (dt) => {
        this.update(dt);
        this.renderer.render(this.scene, this.camera);
      },
      {
        onVisible: () => {
          if (this.phase !== 'idle' && !this.contextLost) this.loop.start();
        },
      }
    );

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
  }

  _initScene() {
    const stage = createGalleryStage(this.canvas, {
      floorAxis: 'y',
      shadowOpacity: 0.14,
      shadowBound: 10,
      lightPos: [10, 18, 7],
      onContextLost: () => { this.contextLost = true; this.loop.stop(); },
      onContextRestored: () => { this.contextLost = false; if (this.phase !== 'idle') this.loop.start(); },
    });
    this.stage = stage;
    this.renderer = stage.renderer;
    this.scene = stage.scene;
    this.keyLight = stage.keyLight;
    this.keyLight.intensity = 1.05;
    this.keyLight.shadow.camera.far = 48;
    this.scene.add(this.keyLight.target);

    this.camera = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 140);
    this.cameraOffset = new THREE.Vector3(14, 12.6, 14);

    // Faint architectural registration crosshairs on gallery floor
    const verts = [];
    for (let i = -6.4; i <= 6.41; i += 1.6) {
      verts.push(i, 0.002, -6.4, i, 0.002, 6.4, -6.4, 0.002, i, 6.4, 0.002, i);
    }
    const gridGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.scene.add(new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0xe5e7eb, transparent: true, opacity: 0.72 })));
  }

  _initRackBase() {
    this.towerRoot = new THREE.Group();
    this.scene.add(this.towerRoot);

    const { materials } = createRackBaseMaterials();
    const plinthGeo = new THREE.BoxGeometry(BASE_W, PLINTH_H, BASE_D);
    const plinth = new THREE.Mesh(plinthGeo, materials);
    plinth.position.y = PLINTH_H / 2;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    plinth.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(plinthGeo),
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.22 })
    ));
    this.towerRoot.add(plinth);

    const ledGeo = new THREE.BoxGeometry(0.11, 0.06, 0.025);
    this.baseLeds = [-1.18, -0.98].map((lx, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: i === 0 ? 0xd97706 : 0x2563eb });
      const mesh = new THREE.Mesh(ledGeo, mat);
      mesh.position.set(lx, PLINTH_H - 0.14, BASE_D / 2 + 0.012);
      this.towerRoot.add(mesh);
      return { mesh, mat, phase: i * 1.9 };
    });
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.updateCameraFrustum();
  }

  updateCameraFrustum() {
    const aspect = (window.innerWidth || 1280) / (window.innerHeight || 800);
    const fh = Math.max(10.6, 9.5 / aspect) * this.camZoom;
    const fw = fh * aspect;
    Object.assign(this.camera, { left: -fw / 2, right: fw / 2, top: fh / 2, bottom: -fh / 2 });
    this.camera.updateProjectionMatrix();
  }

  startLoop() {
    if (!this.contextLost) this.loop.start();
  }

  stopLoop() {
    this.phase = 'idle';
    this.loop.stop();
  }

  startRun(withEntrance = false) {
    this.clearTower();
    this.phase = 'playing';
    this.floor = 0;
    this.perfectStreak = 0;
    this.maxPerfectStreak = 0;
    this.onlineReached = false;
    this.topState = { x: 0, z: 0, w: BASE_W, d: BASE_D, yTop: PLINTH_H };
    this.baseLeds[0]?.mat.color.set(0xd97706);

    this.camTargetY = this.camLookY = PLINTH_H + 0.55;
    this.camTargetZoom = this.camZoom = 1;
    this.camShake = 0;
    this.entranceProgress = withEntrance && !this.reducedMotion ? 0 : 1;
    this.towerRoot.position.y = this.entranceProgress < 1 ? -1.8 : 0;

    this.updateCameraFrustum();
    this.spawnNextBlade();
    this.startLoop();

    this.callbacks.onStateChange?.({
      floor: this.floor,
      perfectStreak: this.perfectStreak,
      maxPerfectStreak: this.maxPerfectStreak,
      onlineReached: this.onlineReached,
      activeRole: this.activeBlade?.role || null,
    });
  }

  clearTower() {
    if (this.activeBlade) { this.disposeBladeObject(this.activeBlade); this.activeBlade = null; }
    this.stackedBlades.forEach((b) => this.disposeBladeObject(b));
    this.stackedBlades.length = 0;
    this.fallingSlices.forEach((s) => this._disposeSlice(s));
    this.fallingSlices.length = 0;
    this.blinkingLeds.length = 0;
    this.effects.clear();
  }

  _disposeSlice(s) {
    this.scene.remove(s.mesh);
    s.mesh.geometry.dispose();
    s.edgeGeo?.dispose();
    s.edgeMat?.dispose();
    disposeMaterials(s.mesh.material);
  }

  disposeBladeObject(blade) {
    if (!blade) return;
    this.towerRoot.remove(blade.group);
    blade.geometry?.dispose();
    blade.edgeGeometry?.dispose();
    blade.edgeMaterial?.dispose();
    disposeMaterials(blade.materials);
    blade.ownedTextures?.forEach((t) => t.dispose());
    if (blade.leds?.length) {
      const dead = new Set(blade.leds);
      this.blinkingLeds = this.blinkingLeds.filter((item) => !dead.has(item));
      blade.leds[0].geo.dispose();
      blade.leds.forEach((l) => l.mat.dispose());
    }
  }

  createBladeObject(role, floorNum, w, d) {
    const group = new THREE.Group();
    const geometry = new THREE.BoxGeometry(w, BLADE_H, d);
    const { materials, ownedTextures } = createBladeMaterialSet(role, floorNum);
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);

    const edgeGeometry = new THREE.EdgesGeometry(geometry);
    const edgeMaterial = new THREE.LineBasicMaterial({
      color: role.dark ? 0xffffff : 0x111111,
      transparent: true,
      opacity: role.dark ? 0.14 : 0.18,
    });
    group.add(new THREE.LineSegments(edgeGeometry, edgeMaterial));

    const leds = [];
    if (w >= 0.72) {
      const ledGeo = new THREE.BoxGeometry(0.065, 0.048, 0.018);
      const count = w >= 1.45 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const hex = i === 0 ? role.accent : '#059669';
        const mat = new THREE.MeshBasicMaterial({ color: hex });
        const ledMesh = new THREE.Mesh(ledGeo, mat);
        ledMesh.position.set(w / 2 - 0.18 - i * 0.14, 0, d / 2 + 0.01);
        group.add(ledMesh);
        const led = {
          geo: ledGeo, mat, baseColor: new THREE.Color(hex),
          dimColor: new THREE.Color(role.dark ? '#1e242e' : '#cbd5e1'),
          phase: Math.random() * Math.PI * 2, rate: 2.2 + Math.random() * 3.4,
        };
        leds.push(led);
        this.blinkingLeds.push(led);
      }
    }

    return { group, geometry, edgeGeometry, edgeMaterial, materials, ownedTextures, leds, role, floorNum, w, d, settleTimer: 0, growAnim: null };
  }

  spawnNextBlade() {
    const nextFloor = this.floor + 1;
    const role = SERVICE_CATALOG[(nextFloor - 1) % SERVICE_CATALOG.length];
    const axis = nextFloor % 2 === 1 ? 'x' : 'z';
    const { x, z, w, d, yTop } = this.topState;
    const blade = this.createBladeObject(role, nextFloor, w, d);

    const span = Math.max(3.35, (axis === 'x' ? w : d) * 0.92 + 1.55);
    const dir = nextFloor % 4 <= 2 ? 1 : -1;
    const offset = -dir * span;
    const yPos = yTop + BLADE_H / 2;

    blade.group.position.set(axis === 'x' ? x + offset : x, yPos, axis === 'z' ? z + offset : z);
    this.towerRoot.add(blade.group);

    this.activeBlade = {
      ...blade, axis, span, dir, offset, anchorX: x, anchorZ: z, yPos,
      speed: Math.min(6.7, 3.35 + (nextFloor - 1) * 0.12),
    };
    this.camTargetY = Math.max(PLINTH_H + 0.55, yTop - 0.35);
  }

  dropBlade() {
    if (this.phase !== 'playing' || !this.activeBlade) return null;
    const active = this.activeBlade;
    const prev = this.topState;
    const axis = active.axis;
    const currPos = axis === 'x' ? active.group.position.x : active.group.position.z;
    const prevPos = axis === 'x' ? prev.x : prev.z;
    const size = axis === 'x' ? prev.w : prev.d;
    const delta = currPos - prevPos;
    const absDelta = Math.abs(delta);

    if (absDelta >= size) {
      this._handleMiss(active, axis, delta);
      return { outcome: 'miss' };
    }

    this.activeBlade = null;
    this.floor += 1;

    let outcome = 'slice', grew = false, overlapRatio = 1;
    let newW = prev.w, newD = prev.d, newX = prev.x, newZ = prev.z;

    if (absDelta <= PERFECT_TOLERANCE) {
      outcome = 'perfect';
      this.perfectStreak += 1;
      this.maxPerfectStreak = Math.max(this.maxPerfectStreak, this.perfectStreak);

      if (this.perfectStreak % GROW_EVERY === 0 && (prev.w < BASE_W - 0.001 || prev.d < BASE_D - 0.001)) {
        newW = Math.min(BASE_W, prev.w + GROW_AMOUNT);
        newD = Math.min(BASE_D, prev.d + GROW_AMOUNT);
        newX *= 0.92;
        newZ *= 0.92;
        grew = true;
      }

      let placed = active;
      if (grew) {
        const oldW = active.w, oldD = active.d;
        this.disposeBladeObject(active);
        placed = this.createBladeObject(active.role, this.floor, newW, newD);
        placed.group.position.set(newX, active.yPos, newZ);
        placed.group.scale.set(oldW / newW, 1, oldD / newD);
        placed.growAnim = { age: 0, duration: this.reducedMotion ? 0.01 : 0.24, fromSx: oldW / newW, fromSz: oldD / newD };
        this.towerRoot.add(placed.group);
      } else {
        placed.group.position.set(newX, active.yPos, newZ);
      }

      placed.settleTimer = this.reducedMotion ? 0 : 0.13;
      this.stackedBlades.push(placed);
      const ringColor = grew || this.floor >= ONLINE_MILESTONE_FLOOR ? '#059669' : '#2563eb';
      this.effects.emitPerfectBurst(newX, active.yPos - BLADE_H / 2, newZ, newW, newD, ringColor, grew);
      if (!this.reducedMotion) this.camShake = grew ? 0.09 : 0.045;
    } else {
      this.perfectStreak = 0;
      const overlap = size - absDelta;
      overlapRatio = overlap / size;
      const sign = Math.sign(delta);
      const placedCenter = prevPos + delta / 2;
      const cutCenter = placedCenter + sign * (overlap / 2 + absDelta / 2);

      if (axis === 'x') { newW = overlap; newX = placedCenter; }
      else { newD = overlap; newZ = placedCenter; }

      this.disposeBladeObject(active);
      const placed = this.createBladeObject(active.role, this.floor, newW, newD);
      placed.group.position.set(newX, active.yPos, newZ);
      placed.settleTimer = this.reducedMotion ? 0 : 0.11;
      this.towerRoot.add(placed.group);
      this.stackedBlades.push(placed);

      this.spawnFallingSlice({
        role: active.role,
        w: axis === 'x' ? absDelta : newW,
        d: axis === 'z' ? absDelta : newD,
        x: axis === 'x' ? cutCenter : newX,
        y: active.yPos,
        z: axis === 'z' ? cutCenter : newZ,
        axis, sign,
      });

      this.effects.emitSliceSparks(
        axis === 'x' ? placedCenter + sign * (overlap / 2) : newX,
        active.yPos,
        axis === 'z' ? placedCenter + sign * (overlap / 2) : newZ,
        axis,
        axis === 'x' ? newD : newW,
        active.role.accent
      );
      if (!this.reducedMotion) this.camShake = 0.055;
    }

    this.topState = { x: newX, z: newZ, w: newW, d: newD, yTop: active.yPos + BLADE_H / 2 };

    let justHitOnline = false;
    if (!this.onlineReached && this.floor >= ONLINE_MILESTONE_FLOOR) {
      this.onlineReached = true;
      justHitOnline = true;
      this.baseLeds[0]?.mat.color.set(0x059669);
      this.effects.emitMilestoneBurst(newX, this.topState.yTop, newZ, newW, newD);
    }

    this.spawnNextBlade();
    const payload = {
      outcome, grew, overlapRatio, floor: this.floor,
      perfectStreak: this.perfectStreak, maxPerfectStreak: this.maxPerfectStreak,
      onlineReached: this.onlineReached, justHitOnline,
      activeRole: this.activeBlade?.role || null,
    };
    this.callbacks.onDrop?.(payload);
    return payload;
  }

  _handleMiss(active, axis, delta) {
    this.phase = 'gameover';
    this.activeBlade = null;
    const { x, y, z } = active.group.position;
    this.disposeBladeObject(active);
    this.spawnFallingSlice({
      role: active.role, w: active.w, d: active.d, x, y, z, axis,
      sign: Math.sign(delta) || active.dir || 1, fullMiss: true,
    });
    if (!this.reducedMotion) this.camShake = 0.14;

    this.camTargetY = Math.max(PLINTH_H, this.topState.yTop * 0.56);
    this.camTargetZoom = Math.min(1.62, 1.08 + this.floor * 0.022);
    this.callbacks.onGameOver?.({
      floor: this.floor,
      maxPerfectStreak: this.maxPerfectStreak,
      onlineReached: this.onlineReached,
    });
  }

  spawnFallingSlice({ role, w, d, x, y, z, axis, sign, fullMiss = false }) {
    const geo = new THREE.BoxGeometry(w, BLADE_H, d);
    const mesh = new THREE.Mesh(geo, createSliceMaterials(role));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;

    const edgeGeo = new THREE.EdgesGeometry(geo);
    const edgeMat = new THREE.LineBasicMaterial({ color: role.dark ? 0xffffff : 0x111111, transparent: true, opacity: 0.18 });
    mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));
    this.scene.add(mesh);

    const outVel = (fullMiss ? 2.1 : 1.35) * sign;
    const spin = (fullMiss ? 3.8 : 4.8) * sign;
    this.fallingSlices.push({
      mesh, edgeGeo, edgeMat,
      vx: axis === 'x' ? outVel : (Math.random() - 0.5) * 0.4,
      vy: fullMiss ? -0.4 : 0.65,
      vz: axis === 'z' ? outVel : (Math.random() - 0.5) * 0.4,
      vrx: axis === 'z' ? spin : (Math.random() - 0.5) * 0.8,
      vry: (Math.random() - 0.5) * 1.1,
      vrz: axis === 'x' ? -spin : (Math.random() - 0.5) * 0.8,
    });
  }

  update(dt) {
    this.clockTime += dt;

    if (this.entranceProgress < 1) {
      this.entranceProgress = Math.min(1, this.entranceProgress + dt / 0.42);
      this.towerRoot.position.y = -1.8 * (1 - easeOutCubic(this.entranceProgress));
    }

    if (this.phase === 'playing' && this.activeBlade) {
      const b = this.activeBlade;
      b.offset += b.dir * b.speed * dt;
      if (b.offset > b.span) { b.offset = b.span; b.dir = -1; }
      else if (b.offset < -b.span) { b.offset = -b.span; b.dir = 1; }
      if (b.axis === 'x') b.group.position.x = b.anchorX + b.offset;
      else b.group.position.z = b.anchorZ + b.offset;
    }

    for (let i = Math.max(0, this.stackedBlades.length - 4); i < this.stackedBlades.length; i++) {
      const b = this.stackedBlades[i];
      if (b.settleTimer > 0) {
        b.settleTimer = Math.max(0, b.settleTimer - dt);
        b.group.scale.y = 1 - Math.sin((b.settleTimer / 0.13) * Math.PI) * 0.14;
      } else if (b.group.scale.y !== 1) b.group.scale.y = 1;

      if (b.growAnim) {
        b.growAnim.age += dt;
        const t = Math.min(1, b.growAnim.age / b.growAnim.duration);
        const c1 = 1.70158, ease = 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
        b.group.scale.x = t >= 1 ? 1 : b.growAnim.fromSx + (1 - b.growAnim.fromSx) * ease;
        b.group.scale.z = t >= 1 ? 1 : b.growAnim.fromSz + (1 - b.growAnim.fromSz) * ease;
        if (t >= 1) b.growAnim = null;
      }
    }

    const cullY = this.camLookY - 22;
    for (let i = this.fallingSlices.length - 1; i >= 0; i--) {
      const s = this.fallingSlices[i];
      s.vy -= 24 * dt;
      s.mesh.position.x += s.vx * dt; s.mesh.position.y += s.vy * dt; s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.vrx * dt; s.mesh.rotation.y += s.vry * dt; s.mesh.rotation.z += s.vrz * dt;
      if (s.mesh.position.y < cullY) { this._disposeSlice(s); this.fallingSlices.splice(i, 1); }
    }

    if (!this.reducedMotion) {
      for (const led of this.blinkingLeds) {
        led.mat.color.copy(Math.sin(this.clockTime * led.rate + led.phase) > -0.35 ? led.baseColor : led.dimColor);
      }
      for (const bl of this.baseLeds) {
        bl.mesh.scale.setScalar(0.92 + (0.72 + 0.28 * Math.sin(this.clockTime * 3.2 + bl.phase)) * 0.1);
      }
    }

    this.camLookY = damp(this.camLookY, this.camTargetY, 6.2, dt);
    if (Math.abs(this.camTargetZoom - this.camZoom) > 0.0008) {
      this.camZoom = damp(this.camZoom, this.camTargetZoom, 3.4, dt);
      this.updateCameraFrustum();
    }

    const sx = this.camShake > 0.001 ? (Math.random() - 0.5) * this.camShake : 0;
    const sy = this.camShake > 0.001 ? (Math.random() - 0.5) * this.camShake : 0;
    this.camShake = this.camShake > 0.001 ? this.camShake * Math.exp(-16 * dt) : 0;

    this.camera.position.set(this.cameraOffset.x + sx, this.camLookY + this.cameraOffset.y + sy, this.cameraOffset.z);
    this.camera.lookAt(sx * 0.35, this.camLookY + sy * 0.35, 0);
    this.keyLight.position.set(10, this.camLookY + 14, 7);
    this.keyLight.target.position.set(0, this.camLookY, 0);
    this.effects.update(dt);
  }

  dispose() {
    this.loop.dispose();
    window.removeEventListener('resize', this._onResize);
    this.clearTower();
    this.stage.dispose();
  }
}

export { ServerStackGame as StackGame };
