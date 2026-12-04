import * as THREE from 'three';
import { createLoop, damp, easeOutCubic, watchReducedMotion } from '../../../src/shared/core.js';
import { createGalleryStage } from '../../../src/shared/three-kit.js';
import { GRID_COLS, GRID_ROWS, DIR_VECTORS, traceLasers } from './levels.js';
import {
  createBoardTexture,
  createEmitterCapTexture,
  createMitmTexture,
  createTurntableTexture,
} from './textures.js';

const TILE_SIZE = 1.15;
const PAD = 0.42;
const BOARD_W = GRID_COLS * TILE_SIZE + PAD * 2;
const BOARD_D = GRID_ROWS * TILE_SIZE + PAD * 2;
const BOARD_H = 0.24;
const BEAM_Y = 0.44;

const C = {
  cobalt: 0x2563eb, cobaltBright: 0x60a5fa, cobaltCore: 0xeff6ff,
  emerald: 0x059669, emeraldBright: 0x34d399, emeraldCore: 0xecfdf5,
  vermilion: 0xdc2626, vermilionBright: 0xf87171,
  amber: 0xd97706, amberBright: 0xfbbf24, ink: 0x111111,
};

const COL_RED = new THREE.Color(C.vermilion);
const COL_GREEN = new THREE.Color(C.emerald);
const COL_RED_B = new THREE.Color(C.vermilionBright);
const COL_GREEN_B = new THREE.Color(C.emeraldBright);

const gridToWorld = (gx, gz) => ({
  x: (gx - (GRID_COLS - 1) / 2) * TILE_SIZE,
  z: (gz - (GRID_ROWS - 1) / 2) * TILE_SIZE,
});

const stdMat = (opts) => new THREE.MeshStandardMaterial(opts);
const addMesh = (parent, geo, mat, [x = 0, y = 0, z = 0] = [], cast = false, recv = false) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = recv;
  parent.add(m);
  return m;
};

function disposeLocalGroup(group) {
  const mats = new Set();
  const geos = new Set();
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) {
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
      }
    });
  }
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

export class OpticalScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onPieceClick = callbacks.onPieceClick || (() => {});
    this.reducedMotion = watchReducedMotion((v) => { this.reducedMotion = v; });
    this.contextLost = false;
    this.awakened = false;

    const canvas = document.createElement('canvas');
    container.appendChild(canvas);
    const stage = createGalleryStage(canvas, {
      floorAxis: 'y',
      shadowOpacity: 0.13,
      shadowBound: 7.2,
      lightPos: [5.5, 13.5, 6.5],
      onContextLost: () => { this.contextLost = true; this.loop.stop(); },
      onContextRestored: () => { this.contextLost = false; if (this.awakened) this.loop.start(); },
    });
    this.stage = stage;
    this.renderer = stage.renderer;
    this.scene = stage.scene;
    stage.keyLight.intensity = 1.15;
    stage.keyLight.shadow.radius = 3.2;
    stage.floor.position.y = -BOARD_H - 0.005;

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
    this.baseCamPos = new THREE.Vector3(0, 11, 7.2);
    this.camLookAt = new THREE.Vector3(0, 0.08, 0.08);
    this.pointerNDC = new THREE.Vector2();
    this.parallax = new THREE.Vector2();
    this.unfoldProgress = 0;

    this.boardRoot = new THREE.Group();
    this.piecesGroup = new THREE.Group();
    this.beamGroup = new THREE.Group();
    this.boardRoot.add(this.piecesGroup, this.beamGroup);
    this.scene.add(this.boardRoot);

    this.textures = {
      board: createBoardTexture(GRID_COLS, GRID_ROWS, TILE_SIZE, PAD, PAD),
      emitterCap: createEmitterCapTexture(),
      mitm: createMitmTexture(),
      mirrorDial: createTurntableTexture('#2563eb', '45°'),
      splitterDial: createTurntableTexture('#d97706', '50/50'),
    };

    this._buildBench();
    this._buildPools();

    this.level = null;
    this.pieceModels = new Map();
    this.receiverModels = [];
    this.emitterModel = null;
    this.clickTargets = [];
    this.hoveredId = null;
    this.stageSolved = false;
    this.activeSegments = [];
    this.activeMitmHits = [];
    this.mitmSparkTimer = 0;
    this.stageIntroLerp = 1;
    this.raycaster = new THREE.Raycaster();
    this.pointerDownPos = null;

    this.loop = createLoop(
      (dt) => {
        this._update(dt);
        this.renderer.render(this.scene, this.camera);
      },
      {
        onVisible: () => {
          if (this.awakened && !this.contextLost) this.loop.start();
        },
      }
    );

    this._bindEvents();
    this.resize();
  }

  _buildBench() {
    const sideMat = stdMat({ color: 0xf3f4f6, roughness: 0.65, metalness: 0.04 });
    const topMat = stdMat({ map: this.textures.board, roughness: 0.72, metalness: 0.02 });
    const botMat = stdMat({ color: 0xe5e7eb, roughness: 0.8 });
    addMesh(
      this.boardRoot,
      new THREE.BoxGeometry(BOARD_W, BOARD_H, BOARD_D),
      [sideMat, sideMat, topMat, botMat, sideMat, sideMat],
      [0, -BOARD_H / 2, 0],
      true,
      true
    );
    addMesh(
      this.boardRoot,
      new THREE.BoxGeometry(BOARD_W + 0.04, 0.03, BOARD_D + 0.04),
      stdMat({ color: C.ink, roughness: 0.5, metalness: 0.2 }),
      [0, -BOARD_H + 0.015, 0],
      true
    );

    this.hoverRing = addMesh(
      this.boardRoot,
      new THREE.RingGeometry(0.47, 0.53, 40),
      new THREE.MeshBasicMaterial({ color: C.cobalt, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
      [0, 0.016, 0]
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.visible = false;
  }

  _buildPools() {
    // Photon pulse pool
    this.maxPhotons = 48;
    this.photonMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.052, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }),
      this.maxPhotons
    );
    this.photonMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.photonMesh.count = 0;
    this.photonMesh.frustumCulled = false;
    this.boardRoot.add(this.photonMesh);
    this.photonDummy = new THREE.Object3D();
    this.photonTime = 0;

    // Spark particle pool
    this.maxSparks = 180;
    this.sparkMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.048, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }),
      this.maxSparks
    );
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;
    this.boardRoot.add(this.sparkMesh);

    this.sparkDummy = new THREE.Object3D();
    this.tmpCol = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const col = new THREE.Color(C.cobalt);
    this.sparks = Array.from({ length: this.maxSparks }, (_, i) => {
      this.sparkMesh.setMatrixAt(i, zero);
      this.sparkMesh.setColorAt(i, col);
      return { active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, maxLife: 1, scale: 1, rotSpeed: 0, rot: 0 };
    });
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  spawnSparks(wx, wy, wz, colorHex, count = 14, speed = 2.6) {
    if (this.reducedMotion) return;
    this.tmpCol.setHex(colorHex);
    let spawned = 0;
    for (let i = 0; i < this.maxSparks && spawned < count; i++) {
      const s = this.sparks[i];
      if (s.active) continue;
      s.active = true;
      s.pos.set(wx, wy, wz);
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      s.vel.set(Math.cos(a) * spd, (0.25 + Math.random() * 0.95) * spd, Math.sin(a) * spd);
      s.maxLife = 0.35 + Math.random() * 0.35;
      s.life = s.maxLife;
      s.scale = 0.65 + Math.random() * 0.9;
      s.rotSpeed = (Math.random() - 0.5) * 14;
      s.rot = Math.random() * Math.PI;
      this.sparkMesh.setColorAt(i, this.tmpCol);
      spawned++;
    }
    if (spawned > 0 && this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  awaken() {
    this.awakened = true;
    if (this.reducedMotion) this.unfoldProgress = 1;
    this._update(0.001);
    this.renderer.render(this.scene, this.camera);
    if (!this.contextLost) this.loop.start();
  }

  loadLevel(level, pieceStates) {
    disposeLocalGroup(this.piecesGroup);
    disposeLocalGroup(this.beamGroup);
    this.pieceModels.clear();
    this.receiverModels = [];
    this.clickTargets = [];
    this.emitterModel = null;

    this.level = level;
    this.stageSolved = false;
    this.hoveredId = null;
    this.hoverRing.visible = false;
    this.stageIntroLerp = this.reducedMotion ? 1 : 0;

    this.emitterModel = this._createEmitter(level.emitter);
    this.piecesGroup.add(this.emitterModel.group);

    level.mitms.forEach((m) => this.piecesGroup.add(this._createMitm(m)));
    level.receivers.forEach((r) => {
      const rm = this._createReceiver(r);
      this.receiverModels.push(rm);
      this.piecesGroup.add(rm.group);
    });
    level.pieces.forEach((p) => {
      const model = this._createPiece(p, pieceStates[p.id] ?? p.initial);
      this.pieceModels.set(p.id, model);
      this.piecesGroup.add(model.group);
      this.clickTargets.push(model.hitbox);
    });

    return this.updateBeams(pieceStates, false);
  }

  _createEmitter(em) {
    const group = new THREE.Group();
    const { x, z } = gridToWorld(em.x, em.z);
    group.position.set(x, 0, z);

    const dark = stdMat({ color: 0x18181b, roughness: 0.35, metalness: 0.25 });
    const cap = stdMat({ map: this.textures.emitterCap, roughness: 0.35, metalness: 0.2 });
    addMesh(group, new THREE.BoxGeometry(0.84, 0.14, 0.84), dark, [0, 0.07, 0], true, true);
    addMesh(group, new THREE.BoxGeometry(0.7, 0.56, 0.7), [dark, dark, cap, dark, dark, dark], [0, 0.42, 0], true, true);

    const { dx, dz } = DIR_VECTORS[em.dir];
    const nozzle = new THREE.Group();
    nozzle.position.set(dx * 0.36, BEAM_Y, dz * 0.36);
    if (dx !== 0) nozzle.rotation.z = dx > 0 ? -Math.PI / 2 : Math.PI / 2;
    else nozzle.rotation.x = dz > 0 ? Math.PI / 2 : -Math.PI / 2;

    addMesh(nozzle, new THREE.CylinderGeometry(0.16, 0.19, 0.12, 20), stdMat({ color: 0xe2e8f0, metalness: 0.78, roughness: 0.22 }), [0, 0, 0], true);
    const lensMat = stdMat({ color: C.cobaltBright, emissive: C.cobalt, emissiveIntensity: 1.6, roughness: 0.15 });
    addMesh(nozzle, new THREE.CylinderGeometry(0.11, 0.11, 0.14, 20), lensMat, [0, 0.02, 0]);
    group.add(nozzle);

    const ringMat = new THREE.MeshBasicMaterial({ color: C.cobalt, side: THREE.DoubleSide, transparent: true, opacity: 0.45 });
    const ring = addMesh(group, new THREE.RingGeometry(0.45, 0.5, 4), ringMat, [0, 0.012, 0]);
    ring.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    return { group, lensMat, ringMat };
  }

  _createMitm(m) {
    const group = new THREE.Group();
    const { x, z } = gridToWorld(m.x, m.z);
    group.position.set(x, 0, z);
    addMesh(group, new THREE.BoxGeometry(0.84, 0.08, 0.84), stdMat({ color: C.vermilion, emissive: C.vermilion, emissiveIntensity: 0.15, roughness: 0.4 }), [0, 0.04, 0], true, true);
    addMesh(group, new THREE.BoxGeometry(0.76, 0.68, 0.76), stdMat({ map: this.textures.mitm, roughness: 0.48, metalness: 0.15 }), [0, 0.42, 0], true, true);
    return group;
  }

  _createReceiver(r) {
    const group = new THREE.Group();
    const { x, z } = gridToWorld(r.x, r.z);
    group.position.set(x, 0, z);

    addMesh(group, new THREE.CylinderGeometry(0.45, 0.48, 0.1, 32), stdMat({ color: 0xf8fafc, roughness: 0.45, metalness: 0.1 }), [0, 0.05, 0], true, true);
    const ringMat = stdMat({ color: C.vermilion, emissive: C.vermilion, emissiveIntensity: 0.55, roughness: 0.3 });
    const ring = addMesh(group, new THREE.TorusGeometry(0.43, 0.032, 12, 36), ringMat, [0, 0.105, 0]);
    ring.rotation.x = Math.PI / 2;

    const bodyMat = stdMat({ color: C.vermilion, emissive: C.vermilion, emissiveIntensity: 0.22, roughness: 0.28, metalness: 0.18 });
    addMesh(group, new THREE.BoxGeometry(0.46, 0.4, 0.3), bodyMat, [0, 0.32, 0], true, true);

    const coreMat = stdMat({ color: 0xffffff, emissive: C.vermilionBright, emissiveIntensity: 1.2, roughness: 0.1 });
    const core = addMesh(group, new THREE.CylinderGeometry(0.085, 0.085, 0.33, 18), coreMat, [0, BEAM_Y - 0.1, 0]);
    core.rotation.x = Math.PI / 2;

    const shackleGroup = new THREE.Group();
    shackleGroup.position.y = 0.52;
    const sMat = stdMat({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.16 });
    const legGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.16, 12);
    addMesh(shackleGroup, new THREE.TorusGeometry(0.14, 0.036, 12, 24, Math.PI), sMat, [0, 0.12, 0], true);
    addMesh(shackleGroup, legGeo, sMat, [-0.14, 0.04, 0], true);
    addMesh(shackleGroup, legGeo, sMat, [0.14, 0.04, 0], true);
    group.add(shackleGroup);

    const pulseMat = new THREE.MeshBasicMaterial({ color: C.emeraldBright, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const pulseRing = addMesh(group, new THREE.RingGeometry(0.45, 0.51, 36), pulseMat, [0, 0.025, 0]);
    pulseRing.rotation.x = -Math.PI / 2;

    return { group, bodyMat, coreMat, ringMat, shackleGroup, pulseRing, pulseMat, lit: false, lockLerp: 0, pulsePhase: Math.random() * Math.PI * 2, worldX: x, worldZ: z };
  }

  _createPiece(piece, initialState) {
    const isSplitter = piece.type === 'splitter';
    const group = new THREE.Group();
    const { x, z } = gridToWorld(piece.x, piece.z);
    group.position.set(x, 0, z);

    const sideMat = stdMat({ color: isSplitter ? 0xfef3c7 : 0xe2e8f0, roughness: isSplitter ? 0.35 : 0.4, metalness: isSplitter ? 0.25 : 0.3 });
    const topMat = stdMat({ map: isSplitter ? this.textures.splitterDial : this.textures.mirrorDial, roughness: 0.5, metalness: 0.1 });
    addMesh(group, new THREE.CylinderGeometry(0.44, 0.46, 0.09, 32), [sideMat, topMat, sideMat], [0, 0.045, 0], true, true);

    const pivot = new THREE.Group();
    const initRot = Math.PI / 4 + initialState * (Math.PI / 2);
    pivot.position.y = 0.09;
    pivot.rotation.y = initRot;

    let frameMat;
    if (isSplitter) {
      addMesh(pivot, new THREE.BoxGeometry(0.84, 0.56, 0.12), stdMat({
        color: C.amberBright, emissive: C.amber, emissiveIntensity: 0.35,
        transparent: true, opacity: 0.52, roughness: 0.08, metalness: 0.12, depthWrite: false,
      }), [0, 0.3, 0]);

      frameMat = stdMat({ color: C.amber, emissive: C.amber, emissiveIntensity: 0.2, roughness: 0.26, metalness: 0.5 });
      const pillarGeo = new THREE.BoxGeometry(0.085, 0.6, 0.15);
      const barGeo = new THREE.BoxGeometry(0.94, 0.055, 0.15);
      addMesh(pivot, pillarGeo, frameMat, [-0.43, 0.3, 0], true);
      addMesh(pivot, pillarGeo, frameMat, [0.43, 0.3, 0], true);
      addMesh(pivot, barGeo, frameMat, [0, 0.6, 0], true);
      addMesh(pivot, barGeo, frameMat, [0, 0.03, 0]);
      addMesh(pivot, new THREE.BoxGeometry(0.82, 0.036, 0.036), new THREE.MeshBasicMaterial({ color: 0xfffbeb }), [0, BEAM_Y - 0.09, 0]);
    } else {
      frameMat = stdMat({ color: C.cobalt, emissive: C.cobalt, emissiveIntensity: 0.12, roughness: 0.28, metalness: 0.35 });
      addMesh(pivot, new THREE.BoxGeometry(0.92, 0.58, 0.11), frameMat, [0, 0.3, 0], true, true);
      addMesh(pivot, new THREE.BoxGeometry(0.82, 0.48, 0.128), stdMat({ color: 0xf8fafc, metalness: 0.88, roughness: 0.08 }), [0, 0.3, 0]);
      addMesh(pivot, new THREE.BoxGeometry(0.93, 0.04, 0.055), stdMat({ color: 0xffffff, emissive: C.cobaltBright, emissiveIntensity: 0.5, roughness: 0.2 }), [0, 0.605, 0]);
    }
    group.add(pivot);

    const hitbox = addMesh(group, new THREE.BoxGeometry(TILE_SIZE * 0.94, 0.86, TILE_SIZE * 0.94), new THREE.MeshBasicMaterial({ visible: false }), [0, 0.43, 0]);
    hitbox.userData.pieceId = piece.id;

    return {
      id: piece.id, type: piece.type, group, pivot, hitbox, frameMat,
      visualTurns: initialState, currentRotY: initRot, targetRotY: initRot, bounce: 0, worldX: x, worldZ: z,
    };
  }

  rotatePieceVisual(pieceId, newState) {
    const m = this.pieceModels.get(pieceId);
    if (!m) return;
    m.visualTurns += 1;
    if (m.visualTurns % 2 !== newState) m.visualTurns += 1;
    m.targetRotY = Math.PI / 4 + m.visualTurns * (Math.PI / 2);
    m.bounce = this.reducedMotion ? 0 : 1;
    if (this.reducedMotion) m.pivot.rotation.y = m.currentRotY = m.targetRotY;
    this.spawnSparks(m.worldX, BEAM_Y, m.worldZ, m.type === 'splitter' ? C.amberBright : C.cobaltBright, 12, 2.3);
  }

  syncPieceOrientations(pieceStates) {
    this.pieceModels.forEach((m, id) => {
      if (m.visualTurns % 2 !== (pieceStates[id] ?? 0)) {
        m.visualTurns += 1;
        m.targetRotY = Math.PI / 4 + m.visualTurns * (Math.PI / 2);
        m.bounce = this.reducedMotion ? 0 : 0.6;
        if (this.reducedMotion) m.pivot.rotation.y = m.currentRotY = m.targetRotY;
      }
    });
  }

  updateBeams(pieceStates, triggerEvents = true) {
    if (!this.level) return null;
    const prevLitCount = this.receiverModels.filter((r) => r.lit).length;
    const result = traceLasers(this.level, pieceStates);
    this.stageSolved = result.solved;
    this.activeSegments = [];
    this.activeMitmHits = [];

    let newlyLit = 0;
    this.receiverModels.forEach((rm, idx) => {
      const wasLit = rm.lit;
      rm.lit = result.litReceivers.has(idx);
      if (rm.lit && !wasLit) {
        newlyLit++;
        if (triggerEvents) this.spawnSparks(rm.worldX, BEAM_Y + 0.12, rm.worldZ, C.emeraldBright, 18, 2.9);
      }
    });

    if (this.emitterModel) {
      const col = result.solved ? C.emerald : C.cobalt;
      this.emitterModel.lensMat.color.setHex(result.solved ? C.emeraldBright : C.cobaltBright);
      this.emitterModel.lensMat.emissive.setHex(col);
      this.emitterModel.ringMat.color.setHex(col);
    }

    disposeLocalGroup(this.beamGroup);
    const auraColor = result.solved ? C.emerald : C.cobalt;
    const coreMat = new THREE.MeshBasicMaterial({ color: result.solved ? C.emeraldCore : C.cobaltCore });
    const auraMat = new THREE.MeshBasicMaterial({ color: auraColor, transparent: true, opacity: result.solved ? 0.5 : 0.4, depthWrite: false });
    const haloMat = new THREE.MeshBasicMaterial({ color: result.solved ? C.emeraldBright : C.cobaltBright, transparent: true, opacity: 0.16, depthWrite: false });
    const layers = [[0.034, coreMat], [0.088, auraMat], [0.155, haloMat]];

    result.segments.forEach((seg) => {
      const p0 = gridToWorld(seg.fromX, seg.fromZ);
      const p1 = gridToWorld(seg.toX, seg.toZ);
      const dx = p1.x - p0.x, dz = p1.z - p0.z, len = Math.hypot(dx, dz);
      if (len < 0.01) return;
      this.activeSegments.push({ x0: p0.x, z0: p0.z, x1: p1.x, z1: p1.z, len });
      const horiz = Math.abs(dx) >= Math.abs(dz);
      const mx = (p0.x + p1.x) / 2, mz = (p0.z + p1.z) / 2;
      for (const [r, mat] of layers) {
        const mesh = addMesh(this.beamGroup, new THREE.CylinderGeometry(r, r, len, 10), mat, [mx, BEAM_Y, mz]);
        if (horiz) mesh.rotation.z = Math.PI / 2;
        else mesh.rotation.x = Math.PI / 2;
      }
    });

    if (this.activeSegments.length === 0) { coreMat.dispose(); auraMat.dispose(); haloMat.dispose(); }

    const nodeSeen = new Set();
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    let hasNodes = false;
    result.nodeHits.forEach((nh) => {
      const k = `${nh.x.toFixed(2)},${nh.z.toFixed(2)},${nh.kind}`;
      if (nodeSeen.has(k)) return;
      nodeSeen.add(k);
      hasNodes = true;
      const pos = gridToWorld(nh.x, nh.z);
      let col = auraColor, rad = 0.095;
      if (nh.kind === 'mitm') { col = C.vermilionBright; rad = 0.105; this.activeMitmHits.push(pos); }
      else if (nh.kind === 'splitter') { col = result.solved ? C.emeraldBright : C.amberBright; rad = 0.115; }
      else if (nh.kind === 'receiver') { col = C.emeraldBright; rad = 0.125; }

      addMesh(this.beamGroup, new THREE.SphereGeometry(rad, 12, 12), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72, depthWrite: false }), [pos.x, BEAM_Y, pos.z]);
      addMesh(this.beamGroup, new THREE.SphereGeometry(rad * 0.48, 10, 10), whiteMat, [pos.x, BEAM_Y, pos.z]);
    });
    if (!hasNodes) whiteMat.dispose();

    if (result.solved && triggerEvents) {
      this.receiverModels.forEach((rm) => {
        this.spawnSparks(rm.worldX, BEAM_Y + 0.18, rm.worldZ, C.emeraldBright, 26, 3.8);
        this.spawnSparks(rm.worldX, BEAM_Y + 0.18, rm.worldZ, 0xffffff, 12, 3.2);
      });
    }

    return { ...result, newlyLit, prevLitCount };
  }

  _setPointer(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    this._onMove = (e) => { if (this.awakened) { this._setPointer(e); this._updateHover(); } };
    this._onDown = (e) => {
      if (!this.awakened || (e.button !== undefined && e.button !== 0)) return;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this._setPointer(e);
    };
    this._onUp = (e) => {
      if (!this.awakened || !this.pointerDownPos) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      this.pointerDownPos = null;
      if (dist > 18) return;
      this._setPointer(e);
      const id = this._raycastPiece();
      if (id) this.onPieceClick(id);
    };
    this._onLeave = () => { this.hoveredId = null; this.hoverRing.visible = false; dom.style.cursor = 'default'; };
    this._onResize = () => this.resize();

    dom.addEventListener('pointermove', this._onMove);
    dom.addEventListener('pointerdown', this._onDown);
    dom.addEventListener('pointerup', this._onUp);
    dom.addEventListener('pointerleave', this._onLeave);
    window.addEventListener('resize', this._onResize);
  }

  _raycastPiece() {
    if (!this.clickTargets.length) return null;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickTargets, false);
    return hits[0]?.object.userData.pieceId || null;
  }

  _updateHover() {
    const dom = this.renderer.domElement;
    const id = this.stageSolved ? null : this._raycastPiece();
    this.hoveredId = id;
    if (id && this.pieceModels.has(id)) {
      const m = this.pieceModels.get(id);
      this.hoverRing.position.set(m.worldX, 0.018, m.worldZ);
      this.hoverRing.material.color.setHex(m.type === 'splitter' ? C.amber : C.cobalt);
      this.hoverRing.visible = true;
      dom.style.cursor = 'pointer';
    } else {
      this.hoverRing.visible = false;
      dom.style.cursor = 'default';
    }
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(h, 1);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);

    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const portrait = aspect < 0.85;
    const elevY = portrait ? 0.88 : 0.83, elevZ = portrait ? 0.47 : 0.56;
    const dist = Math.max(
      (BOARD_W * 0.5 * (portrait ? 1.07 : 1.18)) / (tanV * aspect),
      ((BOARD_D * elevY + 1.05) * 0.5 * (portrait ? 1.38 : 1.32)) / tanV
    );
    this.baseCamPos.set(0, dist * elevY, dist * elevZ);
    this.camLookAt.set(0, 0.06, portrait ? 0.14 : 0.1);
  }

  _update(dt) {
    const targetUnfold = this.awakened ? 1 : 0;
    this.unfoldProgress = this.reducedMotion ? targetUnfold : damp(this.unfoldProgress, targetUnfold, 4.5, dt);
    const ease = easeOutCubic(this.unfoldProgress);
    this.boardRoot.position.y = (1 - ease) * -1.4;
    this.boardRoot.rotation.x = (1 - ease) * -0.35;

    if (this.stageIntroLerp < 1) this.stageIntroLerp = Math.min(1, this.stageIntroLerp + dt * 3.4);
    this.piecesGroup.scale.set(1, 0.88 + 0.12 * easeOutCubic(this.stageIntroLerp), 1);

    const pActive = !this.reducedMotion && this.awakened;
    this.parallax.x = damp(this.parallax.x, pActive ? this.pointerNDC.x * 0.32 : 0, 4, dt);
    this.parallax.y = damp(this.parallax.y, pActive ? this.pointerNDC.y * 0.18 : 0, 4, dt);
    this.camera.position.set(
      this.baseCamPos.x + this.parallax.x,
      this.baseCamPos.y + this.parallax.y + (1 - ease) * 3.2,
      this.baseCamPos.z + (1 - ease) * 2.4
    );
    this.camera.lookAt(this.camLookAt);

    this.pieceModels.forEach((m) => {
      m.currentRotY = this.reducedMotion ? m.targetRotY : damp(m.currentRotY, m.targetRotY, 16, dt);
      m.pivot.rotation.y = m.currentRotY;
      m.bounce = m.bounce > 0.001 ? Math.max(0, m.bounce - dt * 5.2) : 0;
      m.pivot.position.y = 0.09 + (m.bounce ? Math.sin(m.bounce * Math.PI) * 0.11 : 0);
      const targetEm = this.hoveredId === m.id ? 0.42 : m.type === 'splitter' ? 0.2 : 0.12;
      m.frameMat.emissiveIntensity = damp(m.frameMat.emissiveIntensity, targetEm, 12, dt);
    });

    this.receiverModels.forEach((rm) => {
      const target = rm.lit ? 1 : 0;
      rm.lockLerp = this.reducedMotion ? target : damp(rm.lockLerp, target, 10, dt);
      const t = rm.lockLerp;
      rm.bodyMat.color.copy(COL_RED).lerp(COL_GREEN, t);
      rm.bodyMat.emissive.copy(COL_RED).lerp(COL_GREEN, t);
      rm.bodyMat.emissiveIntensity = 0.2 + t * 0.45;
      rm.ringMat.color.copy(COL_RED).lerp(COL_GREEN, t);
      rm.ringMat.emissive.copy(COL_RED).lerp(COL_GREEN, t);
      rm.ringMat.emissiveIntensity = 0.45 + t * 0.85;
      rm.coreMat.emissive.copy(COL_RED_B).lerp(COL_GREEN_B, t);
      rm.coreMat.emissiveIntensity = 1.0 + t * 1.1;
      rm.shackleGroup.position.y = 0.5 + (1 - t) * 0.12;
      rm.shackleGroup.rotation.y = (1 - t) * 0.42;

      if (rm.lit && !this.reducedMotion) {
        rm.pulsePhase = (rm.pulsePhase + dt * 1.5) % 1;
        const p = rm.pulsePhase;
        rm.pulseRing.scale.set(1 + p * 0.85, 1 + p * 0.85, 1);
        rm.pulseRing.position.y = 0.03 + p * 0.28;
        rm.pulseMat.opacity = (1 - p) * 0.65;
      } else {
        rm.pulseMat.opacity = rm.lit ? 0.45 : 0;
        rm.pulseRing.scale.set(1.1, 1.1, 1);
        rm.pulseRing.position.y = 0.03;
      }
    });

    this._updatePhotons(dt);
    if (this.awakened && !this.reducedMotion && this.activeMitmHits.length) {
      this.mitmSparkTimer += dt;
      if (this.mitmSparkTimer >= 0.24) {
        this.mitmSparkTimer = 0;
        const hit = this.activeMitmHits[Math.floor(Math.random() * this.activeMitmHits.length)];
        this.spawnSparks(hit.x, BEAM_Y, hit.z, C.vermilionBright, 2, 1.45);
      }
    }
    this._updateSparks(dt);
  }

  _updatePhotons(dt) {
    if (!this.activeSegments.length || !this.awakened) { this.photonMesh.count = 0; return; }
    if (!this.reducedMotion) this.photonTime += dt * 3.1;
    let idx = 0;
    for (let s = 0; s < this.activeSegments.length && idx < this.maxPhotons; s++) {
      const seg = this.activeSegments[s];
      const n = Math.max(1, Math.min(4, Math.ceil(seg.len / 1.65)));
      for (let k = 0; k < n && idx < this.maxPhotons; k++, idx++) {
        const ph = (this.photonTime / Math.max(seg.len, 0.5) + k / n) % 1;
        this.photonDummy.position.set(seg.x0 + (seg.x1 - seg.x0) * ph, BEAM_Y, seg.z0 + (seg.z1 - seg.z0) * ph);
        this.photonDummy.scale.setScalar(0.55 + Math.sin(ph * Math.PI) * 0.55);
        this.photonDummy.updateMatrix();
        this.photonMesh.setMatrixAt(idx, this.photonDummy.matrix);
      }
    }
    this.photonMesh.count = idx;
    this.photonMesh.instanceMatrix.needsUpdate = true;
  }

  _updateSparks(dt) {
    let dirty = false;
    for (let i = 0; i < this.maxSparks; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      dirty = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this.sparkDummy.scale.setScalar(0);
        this.sparkDummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.sparkDummy.matrix);
        continue;
      }
      s.vel.y -= 7.8 * dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.pos.y < 0.03) { s.pos.y = 0.03; s.vel.y *= -0.35; s.vel.x *= 0.72; s.vel.z *= 0.72; }
      s.rot += s.rotSpeed * dt;
      this.sparkDummy.position.copy(s.pos);
      this.sparkDummy.rotation.set(s.rot, s.rot * 0.7, 0);
      this.sparkDummy.scale.setScalar(s.scale * (s.life / s.maxLife));
      this.sparkDummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.sparkDummy.matrix);
    }
    if (dirty) this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.loop.dispose();
    window.removeEventListener('resize', this._onResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this._onMove);
    dom.removeEventListener('pointerdown', this._onDown);
    dom.removeEventListener('pointerup', this._onUp);
    dom.removeEventListener('pointerleave', this._onLeave);
    Object.values(this.textures).forEach((t) => t.dispose());
    this.stage.dispose();
  }
}

export { OpticalScene as OpticalBenchScene };
