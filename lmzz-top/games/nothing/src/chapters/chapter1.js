import * as THREE from 'three';
import { easeOutCubic } from '../../../../src/shared/core.js';
import { makeSentenceBlockTexture } from '../textures.js';
import { boxMat, clamp, damp, disposeObject3D, fitCameraDistance, makeBox, makeRing, matStd, setCamFromDir } from '../utils.js';

const DODGE_QUIPS = [
  '说了别碰！',
  '抓不到的，放弃吧。',
  '别追了，这里真的什么都没有。',
  '……你干嘛老盯着后面的句号看？'
];

export class Chapter1 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.phase = 'play'; // 'extruding' | 'play' | 'clearing' | 'done'
    this.periodHits = 0;
    this.extrudeTimer = 0;
    this.clearTimer = 0;
    this.quipIndex = 0;
    this.lastQuipTime = -10;
    this.playElapsed = 0;

    this.sentencePos = new THREE.Vector3(-0.35, 0.28, 0);
    this.sentenceTarget = new THREE.Vector3(-0.35, 0.28, 0);
    this.periodPos = new THREE.Vector3(3.15, 0.34, 0);
    this.periodScalePulse = 1;
    this.pointerWorld = new THREE.Vector3(99, 0, 99);
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
  }

  enter(options = {}) {
    this.ctx.rootGroup.add(this.group);
    this._buildMeshes();
    this.periodHits = this.extrudeTimer = this.clearTimer = this.playElapsed = 0;

    if (options.extrude) {
      this._applyTopDownCamera(true);
      this.phase = 'extruding';
      this.ctx.hideIntroLayer(false);
      this.ctx.showHud();
      this.sentencePos.set(-0.35, 0.22, 0);
      this.sentenceTarget.copy(this.sentencePos);
      this.periodPos.set(3.15, 0.34, 0);
      this.sentenceGroup.position.copy(this.sentencePos);
      this.periodGroup.position.copy(this.periodPos);
      this.sentenceGroup.scale.set(1, 0.05, 1);
      this.periodGroup.scale.setScalar(0.3);
      this._applyPlayCamera(false);
    } else {
      this.ctx.hideIntroLayer(true);
      this.ctx.showHud();
      this.phase = 'play';
      this._applyPlayCamera(true);
      this.ctx.narrate('烦死了，字我搬走了——别动那个句号！');
    }
  }

  _buildMeshes() {
    this.sentenceGroup = new THREE.Group();
    const topMat = matStd(undefined, { map: makeSentenceBlockTexture('lmzz.top — 这里什么都没有，请关闭页面'), roughness: 0.42, metalness: 0.02 });
    this.sentenceMesh = makeBox(6.1, 0.42, 0.98, boxMat(topMat, matStd(0xe5e7eb, { roughness: 0.65, metalness: 0.05 })));
    this.sentenceGroup.add(this.sentenceMesh);
    this.sentenceGroup.position.copy(this.sentencePos);
    this.group.add(this.sentenceGroup);

    const tetherGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 10);
    tetherGeo.rotateZ(Math.PI / 2);
    this.tetherMesh = new THREE.Mesh(tetherGeo, matStd(0x2563eb, { roughness: 0.4, transparent: true, opacity: 0.65 }));
    this.group.add(this.tetherMesh);

    this.periodGroup = new THREE.Group();
    this.periodMat = matStd(0x2563eb, { emissive: 0x1d4ed8, emissiveIntensity: 0.25, roughness: 0.24, metalness: 0.18 });
    this.periodOrb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 24), this.periodMat);
    this.periodOrb.castShadow = this.periodOrb.receiveShadow = true;
    this.periodGroup.add(this.periodOrb);

    const halo = makeRing(0.38, 0.46, 0x2563eb, { opacity: 0.45, depthWrite: false });
    halo.mesh.position.y = -0.3;
    this.periodHalo = halo.mesh;
    this.periodGroup.add(halo.mesh);

    this.periodHitMesh = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
    this.periodGroup.add(this.periodHitMesh);
    this.periodGroup.position.copy(this.periodPos);
    this.group.add(this.periodGroup);
  }

  _applyTopDownCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 8.6, 5.2, 1.15);
    setCamFromDir(this.ctx, dist, 0, 1, 0.001, 0, 0, 0, instant);
  }

  _applyPlayCamera(instant) {
    const narrow = this.ctx.aspect < 0.85;
    const dist = fitCameraDistance(this.ctx.camera, narrow ? 8.0 : 9.4, narrow ? 9.6 : 6.4, 1.14);
    setCamFromDir(this.ctx, dist, 0, 0.78, 0.62, 0, 0, 0.15, instant);
  }

  onResize() { this._applyPlayCamera(true); }

  _updatePointerWorld(ndc) {
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this._v1)) this.pointerWorld.copy(this._v1);
  }

  _dodgeSentenceFrom(point, boost = 1.0) {
    const narrow = this.ctx.aspect < 0.85;
    const maxX = narrow ? 1.55 : 2.6, maxZ = narrow ? 2.8 : 2.1;
    let nx = this.sentenceTarget.x - point.x, nz = this.sentenceTarget.z - point.z;
    let d = Math.hypot(nx, nz);
    if (d < 0.01) { nx = Math.random() - 0.5; nz = Math.random() - 0.5; d = Math.hypot(nx, nz) || 1; }
    let tx = this.sentenceTarget.x + (nx / d) * 1.45 * boost;
    let tz = this.sentenceTarget.z + (nz / d) * 1.65 * boost;
    if (Math.abs(tx) > maxX || Math.abs(tz) > maxZ) {
      tx = -Math.sign(point.x || 1) * maxX * 0.75;
      tz = -Math.sign(point.z || 1) * maxZ * 0.75;
    }
    this.sentenceTarget.x = clamp(tx, -maxX, maxX);
    this.sentenceTarget.z = clamp(tz, -maxZ, maxZ);
  }

  onPointerMove(ev, ndc) {
    if (this.phase !== 'play') return;
    this._updatePointerWorld(ndc);
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    const hitPeriod = this.raycaster.intersectObject(this.periodHitMesh, false).length > 0;
    this.ctx.setCursor(hitPeriod ? 'pointer' : 'default');
    if (!hitPeriod && Math.abs(this.pointerWorld.x - this.sentencePos.x) < 3.2 && Math.abs(this.pointerWorld.z - this.sentencePos.z) < 1.15) {
      this._dodgeSentenceFrom(this.pointerWorld, 0.85);
    }
  }

  onPointerDown(ev, ndc) {
    if (this.phase !== 'play') return;
    this._updatePointerWorld(ndc);
    this.ctx.recordClick();
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (this.raycaster.intersectObject(this.periodHitMesh, false).length > 0) { this._hitPeriod(); return; }
    if (this.raycaster.intersectObject(this.sentenceMesh, false).length > 0) {
      this.ctx.sound.snark();
      this._dodgeSentenceFrom(this.pointerWorld, 1.45);
      if (this.playElapsed - this.lastQuipTime > 1.0) {
        this.ctx.narrate(DODGE_QUIPS[this.quipIndex++ % DODGE_QUIPS.length]);
        this.lastQuipTime = this.playElapsed;
      }
      return;
    }
    this.ctx.sound.tap();
  }

  _hitPeriod() {
    this.periodHits += 1;
    this.ctx.sound.periodHit(this.periodHits - 1);
    this.periodScalePulse = 1.42;
    this.ctx.vfx.spawnRing(this.periodPos, 0x2563eb, { maxRadius: 1.05, duration: 0.42 });

    if (this.periodHits === 1) {
      this.ctx.vfx.spawnBurst(this.periodPos, [0x2563eb, 0x111111, 0x93c5fd], { count: 10, speed: 3.4, size: 0.11 });
      this.ctx.addShake(0.08);
      this.ctx.narrate('喂，别戳我的句号！（1/3）');
      this._dodgeSentenceFrom(this.periodPos, 1.35);
    } else if (this.periodHits === 2) {
      this.ctx.vfx.spawnBurst(this.periodPos, [0x2563eb, 0xdc2626, 0x111111], { count: 16, speed: 4.2, size: 0.12 });
      this.ctx.addShake(0.14);
      this.ctx.narrate('松手！那是标点符号，不是按钮！（2/3）');
      this._dodgeSentenceFrom(this.periodPos, 1.6);
    } else {
      this.phase = 'clearing';
      this.clearTimer = 0;
      this.tetherMesh.visible = false;
      this.ctx.sound.shatter();
      this.ctx.addShake(0.24);
      this.ctx.vfx.spawnBurst(this.periodPos, [0x2563eb, 0x1e40af, 0x111111, 0x60a5fa], { count: 28, speed: 5.4, size: 0.14, life: 1.1 });
      this.ctx.vfx.spawnRing(this.periodPos, 0x2563eb, { maxRadius: 1.7, duration: 0.55 });
      this.ctx.narrate('啊——我的句号被你敲下来了！');
    }
  }

  update(dt, elapsed) {
    if (this.phase === 'extruding') {
      this.extrudeTimer += dt;
      const t = clamp(this.extrudeTimer / 0.55, 0, 1);
      const ease = easeOutCubic(t);
      this.sentenceGroup.scale.set(1, 0.05 + 0.95 * ease, 1);
      this.periodGroup.scale.setScalar(0.3 + 0.7 * ease);
      if (t >= 1) { this.phase = 'play'; this.sentenceTarget.set(-0.9, 0.28, -0.8); }
    }

    if (this.phase === 'play') {
      this.playElapsed += dt;
      const px = this.sentencePos.x, pz = this.sentencePos.z;
      this.sentencePos.x = damp(px, this.sentenceTarget.x, 7.5, dt);
      this.sentencePos.z = damp(pz, this.sentenceTarget.z, 7.5, dt);
      this.sentenceGroup.position.copy(this.sentencePos);

      if (!this.ctx.reducedMotion) {
        const invDt = 1 / Math.max(dt, 0.001);
        this.sentenceGroup.rotation.z = damp(this.sentenceGroup.rotation.z, clamp(-(this.sentencePos.x - px) * invDt * 0.025, -0.18, 0.18), 10, dt);
        this.sentenceGroup.rotation.x = damp(this.sentenceGroup.rotation.x, clamp((this.sentencePos.z - pz) * invDt * 0.025, -0.16, 0.16), 10, dt);
      }

      const lag = [2.4, 1.8, 1.3][Math.min(this.periodHits, 2)];
      this.periodPos.x = damp(this.periodPos.x, this.sentencePos.x + 3.45, lag, dt);
      this.periodPos.z = damp(this.periodPos.z, this.sentencePos.z, lag, dt);

      const rm = this.ctx.reducedMotion;
      this.periodScalePulse = damp(this.periodScalePulse, 1, 10, dt);
      this.periodGroup.position.set(this.periodPos.x, 0.34 + (rm ? 0 : Math.sin(elapsed * 4) * 0.04), this.periodPos.z);
      this.periodOrb.scale.setScalar((rm ? 1 : 1 + Math.sin(elapsed * 5.2) * 0.08) * this.periodScalePulse);
      this.periodHalo.scale.setScalar(rm ? 1 : 1 + Math.sin(elapsed * 5.2) * 0.14);
      this.periodMat.emissiveIntensity = 0.25 + this.periodHits * 0.22 + Math.sin(elapsed * 6) * 0.1;

      // Scratch vectors for tether (zero per-frame allocations)
      this._v1.set(this.sentencePos.x + 3.05, 0.28, this.sentencePos.z);
      this._v2.copy(this._v1).add(this.periodPos).multiplyScalar(0.5);
      this.tetherMesh.position.copy(this._v2);
      const thick = 1 - this.periodHits * 0.25;
      this.tetherMesh.scale.set(Math.max(0.05, this._v1.distanceTo(this.periodPos)), thick, thick);
      this.tetherMesh.rotation.y = -Math.atan2(this.periodPos.z - this._v1.z, this.periodPos.x - this._v1.x);
    }

    if (this.phase === 'clearing') {
      this.clearTimer += dt;
      this.sentencePos.z -= 12 * dt;
      this.sentencePos.y += 3.5 * dt;
      this.sentenceGroup.position.copy(this.sentencePos);
      this.sentenceGroup.rotation.x -= 2.2 * dt;
      this.periodPos.x = damp(this.periodPos.x, 0, 5, dt);
      this.periodPos.z = damp(this.periodPos.z, 1.2, 5, dt);
      this.periodGroup.position.set(this.periodPos.x, 0.34, this.periodPos.z);
      this.periodOrb.rotation.x += 4 * dt;
      if (this.clearTimer >= 0.95) { this.phase = 'done'; this.ctx.completeChapter(); }
    }
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
  }
}
