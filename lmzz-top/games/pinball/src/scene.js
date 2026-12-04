import * as THREE from 'three';
import { easeOutCubic, watchReducedMotion } from '../../../src/shared/core.js';
import { isMobileViewport, createCanvasTex, disposeTree, guardWebGLContext } from '../../../src/shared/three-kit.js';
import {
  TABLE, FLIPPER_SPEC, BUMPERS_SPEC, TARGETS_SPEC,
  SLINGSHOTS_SPEC, POSTS_SPEC, DIVIDER_TOP_POST, ONE_WAY_GATE
} from './physics.js';

const MAX_SPARKS = 160;
const MAX_RINGS = 18;

function createStudioEnvTexture() {
  const tex = createCanvasTex(512, 256, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    [[0, '#ffffff'], [0.42, '#f2f4f8'], [0.52, '#222222'], [0.68, '#d8dde6'], [1, '#ffffff']].forEach(([s, c]) => grad.addColorStop(s, c));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(48, 22, 130, 56); ctx.fillRect(280, 18, 160, 62);
    ctx.fillStyle = '#0d0d0d';
    ctx.fillRect(0, 122, 512, 22); ctx.fillRect(190, 95, 58, 70); ctx.fillRect(420, 98, 44, 62);
  });
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

function createPlayfieldTexture() {
  const tex = createCanvasTex(1024, 1792, (ctx, W, H) => {
    const toX = (x) => ((x + 3.5) / 7.0) * W, toY = (z) => ((z + 6.2) / 12.4) * H;
    ctx.fillStyle = '#fbfbfb';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(17,17,17,0.042)';
    ctx.lineWidth = 1;
    for (let gx = -3.0; gx <= 3.0; gx += 0.5) { ctx.beginPath(); ctx.moveTo(toX(gx), 0); ctx.lineTo(toX(gx), H); ctx.stroke(); }
    for (let gz = -5.5; gz <= 5.5; gz += 0.5) { ctx.beginPath(); ctx.moveTo(0, toY(gz)); ctx.lineTo(W, toY(gz)); ctx.stroke(); }

    ctx.strokeStyle = 'rgba(17,17,17,0.075)';
    ctx.setLineDash([8, 10]); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(toX(TABLE.mainCenterX), toY(-5.6)); ctx.lineTo(toX(TABLE.mainCenterX), toY(5.6)); ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(17,17,17,0.1)';
    BUMPERS_SPEC.forEach((b) => { ctx.beginPath(); ctx.arc(toX(b.x), toY(b.z), (b.radius / 7.0) * W * 1.24, 0, Math.PI * 2); ctx.stroke(); });

    ctx.strokeStyle = 'rgba(17,17,17,0.13)'; ctx.lineWidth = 2.2;
    [2.6, 2.2, 1.8].forEach((z, idx) => {
      const cx = toX(TABLE.mainCenterX), cy = toY(z), half = 22 - idx * 3;
      ctx.beginPath(); ctx.moveTo(cx - half, cy + 12); ctx.lineTo(cx, cy - 8); ctx.lineTo(cx + half, cy + 12); ctx.stroke();
    });

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(17,17,17,0.12)';
    ctx.font = 'italic 400 38px Georgia, "Times New Roman", serif';
    ctx.fillText('lmzz.top', toX(TABLE.mainCenterX), toY(1.12));

    ctx.fillStyle = 'rgba(17,17,17,0.18)';
    ctx.font = '600 16px ui-monospace, Consolas, monospace';
    ctx.fillText('ARCHITECTURAL PINBALL · 200 OK', toX(TABLE.mainCenterX), toY(1.48));

    ctx.strokeStyle = 'rgba(17,17,17,0.08)'; ctx.setLineDash([5, 7]); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(toX(TABLE.mainCenterX), toY(4.42), (1.38 / 7.0) * W, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    ctx.setLineDash([]);

    ctx.save();
    ctx.translate(toX(TABLE.plungerX), toY(1.4));
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(17,17,17,0.22)';
    ctx.fillText('LAUNCH LANE  →→→', 0, 0);
    ctx.restore();
  });
  tex.anisotropy = 8;
  return tex;
}

function createBumperCapTexture(label, accentColor) {
  return createCanvasTex(256, 256, (ctx, s) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = accentColor; ctx.lineWidth = 18;
    ctx.beginPath(); ctx.arc(s / 2, s / 2, s / 2 - 14, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#111111'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(s / 2, s / 2, s / 2 - 34, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#111111'; ctx.font = '700 84px ui-monospace, "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, s / 2, s / 2 + 4);
  });
}

function createTargetTexture(letter, lit) {
  return createCanvasTex(256, 160, (ctx) => {
    ctx.fillStyle = lit ? '#059669' : '#ffffff'; ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = lit ? '#ffffff' : '#111111'; ctx.lineWidth = 10; ctx.strokeRect(10, 10, 236, 140);
    ctx.fillStyle = lit ? '#ffffff' : '#111111'; ctx.font = '700 96px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(letter, 128, 84);
  });
}

function createFlipperGeometry(side) {
  const L = FLIPPER_SPEC.length, r0 = FLIPPER_SPEC.rPivot, r1 = FLIPPER_SPEC.rTip, a = Math.asin((r0 - r1) / L);
  const shape = new THREE.Shape();
  if (side === 'left') {
    shape.absarc(0, 0, r0, Math.PI * 0.5 - a, Math.PI * 1.5 + a, false);
    shape.absarc(L, 0, r1, -Math.PI * 0.5 + a, Math.PI * 0.5 - a, false);
  } else {
    shape.absarc(0, 0, r0, -Math.PI * 0.5 - a, Math.PI * 0.5 + a, false);
    shape.absarc(-L, 0, r1, Math.PI * 0.5 + a, Math.PI * 1.5 - a, false);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.28, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.025, bevelThickness: 0.025 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function addMesh(parent, geo, mat, pos = [0, 0, 0], { cast = false, recv = false, rotX = 0, rotY = 0 } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (rotX) m.rotation.x = rotX;
  if (rotY) m.rotation.y = rotY;
  m.castShadow = cast; m.receiveShadow = recv;
  parent.add(m);
  return m;
}

export class PinballScene {
  constructor(canvas, { onContextLost, onContextRestored } = {}) {
    this.canvas = canvas;
    this.reducedMotion = watchReducedMotion((v) => { this.reducedMotion = v; });

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.75 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#ffffff');
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 120);

    this.awakenProgress = 0; this.awakenActive = false; this.shakeIntensity = 0;
    this.baseCamPos = new THREE.Vector3();
    this.baseCamTarget = new THREE.Vector3(0, 0, -0.18);
    this._tmpColor = new THREE.Color();

    this.ballMeshes = new Map();
    this.bumperVisuals = []; this.targetVisuals = []; this.slingshotVisuals = []; this.shockwaves = [];

    this._setupLighting();
    this._setupEnvironment();
    this._buildTable();
    this._setupSparks();
    this._setupShockwaves();

    this.unwatchContext = guardWebGLContext(canvas, onContextLost, onContextRestored);
    this.resize(window.innerWidth, window.innerHeight);
  }

  _setupLighting() {
    const hemi = new THREE.HemisphereLight('#ffffff', '#e8edf5', 1.12);
    hemi.position.set(0, 18, 0);
    const mapRes = isMobileViewport() ? 1024 : 1536;
    const key = new THREE.DirectionalLight('#ffffff', 1.45);
    key.position.set(6.5, 18.5, 6.2);
    key.castShadow = true;
    key.shadow.mapSize.set(mapRes, mapRes);
    Object.assign(key.shadow.camera, { near: 4, far: 36, left: -8.5, right: 8.5, top: 8.5, bottom: -8.5 });
    key.shadow.bias = -0.0005; key.shadow.radius = 2.4;
    const rim = new THREE.DirectionalLight('#dce8ff', 0.42);
    rim.position.set(-8, 10, -9);
    this.scene.add(hemi, key, rim);
  }

  _setupEnvironment() {
    this.envTex = createStudioEnvTexture();
    this.ballMaterial = new THREE.MeshStandardMaterial({ color: '#e5e7eb', metalness: 0.94, roughness: 0.1, envMap: this.envTex, envMapIntensity: 1.35 });
    this.ballGeometry = new THREE.SphereGeometry(TABLE.ballRadius, 28, 22);
  }

  _buildTable() {
    const tg = (this.tableGroup = new THREE.Group());
    this.scene.add(tg);

    const inkMat = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.52, metalness: 0.12 });
    const inkAccentMat = new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.4, metalness: 0.25 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#d4d8df', metalness: 0.85, roughness: 0.22, envMap: this.envTex });
    const deckMat = new THREE.MeshStandardMaterial({ map: createPlayfieldTexture(), roughness: 0.88, metalness: 0.02 });

    addMesh(tg, new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.14 }), [0, -0.36, 0], { recv: true, rotX: -Math.PI / 2 });
    addMesh(tg, new THREE.BoxGeometry(7.0, 0.24, 12.4), deckMat, [0, -0.12, 0], { cast: true, recv: true });
    addMesh(tg, new THREE.BoxGeometry(7.24, 0.16, 12.64), inkMat, [0, -0.28, 0], { cast: true, recv: true });

    const wallH = 0.46, wallT = 0.22, sideZ = (TABLE.archCenterZ + TABLE.bottomZ) / 2;
    const sideGeo = new THREE.BoxGeometry(wallT, wallH, TABLE.bottomZ - TABLE.archCenterZ + 0.12);
    addMesh(tg, sideGeo, inkMat, [TABLE.leftX - wallT / 2, wallH / 2, sideZ], { cast: true, recv: true });
    addMesh(tg, sideGeo, inkMat, [TABLE.rightX + wallT / 2, wallH / 2, sideZ], { cast: true, recv: true });

    const archShape = new THREE.Shape(), steps = 32, oRx = TABLE.archRx + wallT, oRz = TABLE.archRz + wallT;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI, x = Math.cos(t) * oRx, y = Math.sin(t) * oRz;
      if (i === 0) archShape.moveTo(x, y); else archShape.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) { const t = (i / steps) * Math.PI; archShape.lineTo(Math.cos(t) * TABLE.archRx, Math.sin(t) * TABLE.archRz); }
    archShape.closePath();
    const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: wallH, bevelEnabled: false });
    archGeo.rotateX(-Math.PI / 2);
    addMesh(tg, archGeo, inkMat, [0, 0, TABLE.archCenterZ], { cast: true, recv: true });
    addMesh(tg, new THREE.BoxGeometry(7.04, 0.14, 0.22), inkMat, [0, 0.07, TABLE.bottomZ + 0.06], { cast: true });

    addMesh(tg, new THREE.BoxGeometry(TABLE.dividerHalfThick * 2, wallH * 0.85, 9.52), inkAccentMat, [TABLE.dividerX, wallH * 0.425, 1.14], { cast: true, recv: true });
    addMesh(tg, new THREE.CylinderGeometry(DIVIDER_TOP_POST.radius, DIVIDER_TOP_POST.radius, wallH * 0.85, 16), metalMat, [DIVIDER_TOP_POST.x, wallH * 0.425, DIVIDER_TOP_POST.z], { cast: true });
    const gDx = ONE_WAY_GATE.bx - ONE_WAY_GATE.ax, gDz = ONE_WAY_GATE.bz - ONE_WAY_GATE.az;
    addMesh(tg, new THREE.BoxGeometry(Math.hypot(gDx, gDz), 0.04, 0.04), metalMat, [(ONE_WAY_GATE.ax + ONE_WAY_GATE.bx) / 2, 0.34, (ONE_WAY_GATE.az + ONE_WAY_GATE.bz) / 2], { rotY: -Math.atan2(gDz, gDx) });

    [[TABLE.leftX, 3.65, FLIPPER_SPEC.leftPivot.x, FLIPPER_SPEC.leftPivot.z],
     [TABLE.dividerX - TABLE.dividerHalfThick, 3.65, FLIPPER_SPEC.rightPivot.x, FLIPPER_SPEC.rightPivot.z]].forEach(([ax, az, bx, bz]) => {
      addMesh(tg, new THREE.BoxGeometry(Math.hypot(bx - ax, bz - az), 0.28, 0.12), inkMat, [(ax + bx) / 2, 0.14, (az + bz) / 2], { cast: true, recv: true, rotY: -Math.atan2(bz - az, bx - ax) });
    });

    POSTS_SPEC.forEach((p) => {
      addMesh(tg, new THREE.CylinderGeometry(p.radius, p.radius * 1.08, 0.34, 18), inkAccentMat, [p.x, 0.17, p.z], { cast: true });
      addMesh(tg, new THREE.CylinderGeometry(p.radius * 0.65, p.radius * 0.65, 0.05, 16), metalMat, [p.x, 0.36, p.z]);
    });

    this.plungerGroup = new THREE.Group();
    this.plungerGroup.position.set(TABLE.plungerX, 0, TABLE.plungerFloorZ);
    addMesh(this.plungerGroup, new THREE.BoxGeometry(0.46, 0.24, 0.16), inkMat, [0, 0.14, 0.08], { cast: true });
    addMesh(this.plungerGroup, new THREE.CylinderGeometry(0.05, 0.05, 0.85, 12), metalMat, [0, 0.14, 0.52], { rotX: Math.PI / 2 });
    const coilGeo = new THREE.TorusGeometry(0.11, 0.02, 8, 16);
    for (let i = 0; i < 4; i++) addMesh(this.plungerGroup, coilGeo, metalMat, [0, 0.14, 0.24 + i * 0.15]);
    tg.add(this.plungerGroup);

    const sideWhiteMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
    BUMPERS_SPEC.forEach((spec) => {
      const group = new THREE.Group(); group.position.set(spec.x, 0, spec.z);
      addMesh(group, new THREE.CylinderGeometry(spec.radius * 0.96, spec.radius * 1.03, 0.18, 28), inkMat, [0, 0.09, 0], { cast: true, recv: true });
      const collarMat = new THREE.MeshStandardMaterial({ color: spec.color, emissive: spec.color, emissiveIntensity: 0.12, roughness: 0.35, metalness: 0.15 });
      addMesh(group, new THREE.CylinderGeometry(spec.radius * 0.92, spec.radius * 0.96, 0.14, 28), collarMat, [0, 0.25, 0], { cast: true });
      const capMat = new THREE.MeshStandardMaterial({ map: createBumperCapTexture(spec.label, spec.color), roughness: 0.45, metalness: 0.05 });
      addMesh(group, new THREE.CylinderGeometry(spec.radius * 0.88, spec.radius * 0.88, 0.08, 28), [sideWhiteMat, capMat, sideWhiteMat], [0, 0.36, 0], { cast: true });
      tg.add(group);
      this.bumperVisuals.push({ group, collarMat, spec });
    });

    TARGETS_SPEC.forEach((spec) => {
      const group = new THREE.Group(); group.position.set(spec.x, 0, spec.z); group.rotation.y = -spec.angle;
      const texOff = createTargetTexture(spec.letter, false), texOn = createTargetTexture(spec.letter, true);
      const faceMat = new THREE.MeshStandardMaterial({ map: texOff, roughness: 0.4, metalness: 0.05, emissive: new THREE.Color('#059669'), emissiveIntensity: 0 });
      const body = addMesh(group, new THREE.BoxGeometry(spec.halfW * 2, 0.38, spec.halfD * 2), [inkMat, inkMat, faceMat, inkMat, faceMat, faceMat], [0, 0.19, 0], { cast: true, recv: true });
      const ledMat = new THREE.MeshBasicMaterial({ color: '#e5e7eb' });
      addMesh(group, new THREE.BoxGeometry(spec.halfW * 1.65, 0.025, 0.08), ledMat, [0, 0.014, spec.halfD + 0.14]);
      tg.add(group);
      this.targetVisuals.push({ group, body, faceMat, ledMat, texOff, texOn, lit: false, hitAnim: 0 });
    });

    const slingBodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.05 });
    const postGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.36, 14);
    SLINGSHOTS_SPEC.forEach((spec) => {
      const [v0, v1, v2] = spec.verts;
      const shape = new THREE.Shape(); shape.moveTo(v0.x, -v0.z); shape.lineTo(v1.x, -v1.z); shape.lineTo(v2.x, -v2.z); shape.closePath();
      const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.28, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.02, bevelSegments: 2 });
      bodyGeo.rotateX(-Math.PI / 2);
      addMesh(tg, bodyGeo, slingBodyMat, [0, 0.02, 0], { cast: true, recv: true });
      spec.verts.forEach((pt) => addMesh(tg, postGeo, inkMat, [pt.x, 0.18, pt.z], { cast: true }));
      const dx = v2.x - v0.x, dz = v2.z - v0.z;
      const bandMat = new THREE.MeshStandardMaterial({ color: '#111111', emissive: spec.color, emissiveIntensity: 0, roughness: 0.35 });
      const band = addMesh(tg, new THREE.BoxGeometry(Math.hypot(dx, dz), 0.16, 0.075), bandMat, [(v0.x + v2.x) / 2, 0.18, (v0.z + v2.z) / 2], { cast: true, rotY: -Math.atan2(dz, dx) });
      this.slingshotVisuals.push({ band, bandMat, spec });
    });

    this.flipperMeshes = {};
    const capGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.34, 16);
    const stripeGeo = new THREE.BoxGeometry(FLIPPER_SPEC.length * 0.72, 0.015, 0.035);
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    ['left', 'right'].forEach((side) => {
      const pivot = side === 'left' ? FLIPPER_SPEC.leftPivot : FLIPPER_SPEC.rightPivot;
      const group = new THREE.Group(); group.position.set(pivot.x, 0.03, pivot.z);
      addMesh(group, createFlipperGeometry(side), inkMat, [0, 0, 0], { cast: true, recv: true });
      addMesh(group, capGeo, metalMat, [0, 0.17, 0]);
      addMesh(group, stripeGeo, stripeMat, [(side === 'left' ? 1 : -1) * FLIPPER_SPEC.length * 0.48, 0.312, 0]);
      tg.add(group);
      this.flipperMeshes[side] = group;
    });
  }

  _setupSparks() {
    this.sparkMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 0.075, 0.075), new THREE.MeshBasicMaterial({ color: '#ffffff' }), MAX_SPARKS);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;
    this.sparks = [];
    this.sparkDummy = new THREE.Object3D();
    this.sparkDummy.scale.set(0, 0, 0); this.sparkDummy.updateMatrix();
    const ink = new THREE.Color('#111111');
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkMesh.setMatrixAt(i, this.sparkDummy.matrix);
      this.sparkMesh.setColorAt(i, ink);
      this.sparks.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4, rot: 0 });
    }
    this.sparkMesh.instanceMatrix.needsUpdate = this.sparkMesh.instanceColor.needsUpdate = true;
    this.sparkCursor = 0;
    this.tableGroup.add(this.sparkMesh);
  }

  _setupShockwaves() {
    const ringGeo = new THREE.RingGeometry(0.42, 0.5, 32);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#111111', transparent: true, opacity: 0, depthWrite: false });
      const mesh = addMesh(this.tableGroup, ringGeo, mat, [0, 0.025, 0]);
      mesh.visible = false;
      this.shockwaves.push({ mesh, mat, active: false, age: 0, duration: 0.36, startScale: 1, endScale: 3.1 });
    }
    this.ringCursor = 0;
  }

  emitSparks(x, z, colorHex = '#111111', count = 12) {
    this._tmpColor.set(colorHex);
    const n = this.reducedMotion ? Math.min(4, count) : count;
    for (let i = 0; i < n; i++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
      const ang = Math.random() * Math.PI * 2, spd = 2.2 + Math.random() * 5.8;
      Object.assign(this.sparks[idx], {
        active: true, x, y: 0.22 + Math.random() * 0.14, z,
        vx: Math.cos(ang) * spd, vy: 2.0 + Math.random() * 3.8, vz: Math.sin(ang) * spd,
        life: 0, maxLife: 0.24 + Math.random() * 0.22, rot: Math.random() * Math.PI
      });
      this.sparkMesh.setColorAt(idx, this._tmpColor);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  emitShockwave(x, z, colorHex = '#111111', startScale = 1.0, endScale = 3.2) {
    const sw = this.shockwaves[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;
    Object.assign(sw, { active: true, age: 0, duration: this.reducedMotion ? 0.16 : 0.38, startScale, endScale });
    sw.mat.color.set(colorHex); sw.mat.opacity = 0.78;
    sw.mesh.position.set(x, 0.025, z); sw.mesh.scale.setScalar(startScale); sw.mesh.visible = true;
  }

  triggerTargetHitAnim(index) { if (this.targetVisuals[index]) this.targetVisuals[index].hitAnim = 1.0; }
  triggerShake(amount = 0.08) { if (!this.reducedMotion) this.shakeIntensity = Math.min(0.22, Math.max(this.shakeIntensity, amount)); }

  startAwakenTransition() {
    this.awakenActive = true;
    this.awakenProgress = this.reducedMotion ? 1 : 0;
    this._updateCameraTransform();
  }

  resize(width, height) {
    const w = Math.max(1, width), h = Math.max(1, height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._updateCameraTransform();
  }

  _updateCameraTransform() {
    const aspect = this.camera.aspect, isPortrait = aspect < 0.85, t = easeOutCubic(this.awakenProgress);
    const elev = ((82 + ((isPortrait ? 58 : 54.5) - 82) * t) * Math.PI) / 180;
    const target = new THREE.Vector3(0, 0, isPortrait ? -0.18 : -0.22);
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev)).normalize();
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2), tanH = tanV * aspect;
    const fillX = isPortrait ? 0.9 : 0.88, fillY = isPortrait ? 0.78 : 0.82;
    let dist = 14;
    const c = new THREE.Vector3();
    for (const sx of [-3.74, 3.74]) for (const sy of [-0.35, 0.65]) for (const sz of [-6.45, 6.38]) {
      c.set(sx, sy, sz).sub(target);
      const cz = c.dot(dir);
      dist = Math.max(dist, Math.abs(c.dot(right)) / (tanH * fillX) + cz, Math.abs(c.dot(up)) / (tanV * fillY) + cz);
    }

    this.baseCamTarget.copy(target);
    this.baseCamPos.copy(target).addScaledVector(dir, dist + (1 - t) * 2.2);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseCamTarget);
  }

  syncAndRender(physics, dt) {
    if (this.awakenActive && this.awakenProgress < 1) {
      this.awakenProgress = Math.min(1, this.awakenProgress + dt * 1.15);
      this._updateCameraTransform();
    }

    const activeIds = new Set();
    for (const b of physics.balls) {
      activeIds.add(b.id);
      let mesh = this.ballMeshes.get(b.id);
      if (!mesh) {
        mesh = addMesh(this.tableGroup, this.ballGeometry, this.ballMaterial, [b.x, TABLE.ballRadius, b.z], { cast: true });
        this.ballMeshes.set(b.id, mesh);
      }
      mesh.position.set(b.x, TABLE.ballRadius, b.z);
      mesh.rotation.x += (b.vz * dt) / TABLE.ballRadius;
      mesh.rotation.z -= (b.vx * dt) / TABLE.ballRadius;
    }
    for (const [id, mesh] of this.ballMeshes) if (!activeIds.has(id)) { this.tableGroup.remove(mesh); this.ballMeshes.delete(id); }

    this.flipperMeshes.left.rotation.y = physics.flippers.left.angle;
    this.flipperMeshes.right.rotation.y = -physics.flippers.right.angle;
    this.plungerGroup.position.z = TABLE.plungerFloorZ + physics.plungerCompression * 0.42;

    for (let i = 0; i < this.bumperVisuals.length; i++) {
      const bv = this.bumperVisuals[i], p = physics.bumperPulses[i];
      bv.group.scale.set(1 + p * 0.16, 1 - p * 0.18, 1 + p * 0.16);
      bv.collarMat.emissiveIntensity = 0.12 + p * 1.1;
    }

    for (let i = 0; i < this.targetVisuals.length; i++) {
      const tv = this.targetVisuals[i], isLit = physics.targetsLit[i];
      if (tv.lit !== isLit) {
        tv.lit = isLit; tv.faceMat.map = isLit ? tv.texOn : tv.texOff;
        tv.faceMat.emissiveIntensity = isLit ? 0.25 : 0; tv.faceMat.needsUpdate = true;
        tv.ledMat.color.set(isLit ? '#059669' : '#e5e7eb');
      }
      if (tv.hitAnim > 0) tv.hitAnim = Math.max(0, tv.hitAnim - dt * 6.5);
      tv.body.position.y = 0.19 - tv.hitAnim * 0.08;
    }

    for (let i = 0; i < this.slingshotVisuals.length; i++) {
      const sv = this.slingshotVisuals[i], p = physics.slingshotPulses[i];
      sv.bandMat.emissiveIntensity = p * 1.3;
      sv.band.scale.set(1, 1 + p * 0.25, 1 + p * 0.55);
    }

    let sparksDirty = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = this.sparks[i];
      if (!sp.active) continue;
      if ((sp.life += dt) >= sp.maxLife) {
        sp.active = false; this.sparkDummy.scale.set(0, 0, 0);
      } else {
        sp.vy -= 14.5 * dt; sp.x += sp.vx * dt; sp.y = Math.max(0.03, sp.y + sp.vy * dt); sp.z += sp.vz * dt; sp.rot += 10 * dt;
        this.sparkDummy.position.set(sp.x, sp.y, sp.z);
        this.sparkDummy.rotation.set(sp.rot, sp.rot * 0.7, 0);
        this.sparkDummy.scale.setScalar(1 - sp.life / sp.maxLife);
      }
      this.sparkDummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.sparkDummy.matrix);
      sparksDirty = true;
    }
    if (sparksDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_RINGS; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      const p = (sw.age += dt) / sw.duration;
      if (p >= 1) { sw.active = false; sw.mesh.visible = false; continue; }
      sw.mesh.scale.setScalar(sw.startScale + (sw.endScale - sw.startScale) * easeOutCubic(p));
      sw.mat.opacity = (1 - p) * 0.72;
    }

    if (this.shakeIntensity > 0.001) {
      this.camera.position.set(this.baseCamPos.x + (Math.random() - 0.5) * this.shakeIntensity, this.baseCamPos.y, this.baseCamPos.z + (Math.random() - 0.5) * this.shakeIntensity);
      this.camera.lookAt(this.baseCamTarget);
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 0.85);
    } else if (this.awakenProgress >= 1) {
      this.camera.position.copy(this.baseCamPos);
      this.camera.lookAt(this.baseCamTarget);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.unwatchContext?.();
    this.targetVisuals.forEach((tv) => { tv.texOff.dispose(); tv.texOn.dispose(); });
    this.envTex?.dispose(); this.ballGeometry?.dispose(); this.ballMaterial?.dispose();
    disposeTree(this.scene);
    this.renderer.dispose();
  }
}
