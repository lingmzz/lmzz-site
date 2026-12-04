import * as THREE from 'three';
import { makeButtonTexture, makeWeightTexture } from '../textures.js';
import { boxMat, clamp, damp, disposeObject3D, fitCameraDistance, hitBox, makeBox, matStd, setCamFromDir } from '../utils.js';

export class Chapter7Seesaw {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.15);
    this.dragOffset = new THREE.Vector3();
    this.denyVel = new THREE.Vector3();
    this.denyRotVel = new THREE.Vector3();
    this._v1 = new THREE.Vector3();
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.weights = []; this.draggedWeight = null;
    this.beamAngle = this.targetBeamAngle = -0.22;
    this.leftMass = 0; this.rightMass = 9;
    this.launched = this.winning = false;
    this.winTimer = 0;

    this._buildSeesaw();
    this._buildWeights();
    this._buildPassButton();
    this._applyCamera(false);
    this.ctx.narrate('这块 9kg 的「拒绝访问」稳如泰山，你搬不动的。');
  }

  _buildSeesaw() {
    this.seesawZ = -0.9;
    const fulcrum = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.04, 3), matStd(0x18181b, { roughness: 0.45, metalness: 0.2 }));
    fulcrum.position.set(0, 0.52, this.seesawZ);
    fulcrum.rotation.y = Math.PI / 6;
    fulcrum.castShadow = fulcrum.receiveShadow = true;
    this.group.add(fulcrum);

    this.pivot = new THREE.Group();
    this.pivot.position.set(0, 1.12, this.seesawZ);
    this.pivot.rotation.z = this.beamAngle;
    this.pivot.add(
      makeBox(6.2, 0.16, 1.08, matStd(0xe5e7eb, { roughness: 0.52 })),
      makeBox(2.68, 0.03, 0.96, matStd(0xdbeafe, { roughness: 0.6 }), { pos: [-1.66, 0.095, 0], cast: false })
    );

    const denyTop = matStd(undefined, { map: makeWeightTexture('拒绝访问', '9 kg', '#fef2f2', '#991b1b', '#dc2626'), roughness: 0.35 });
    const denySide = matStd(0xb91c1c, { roughness: 0.4 });
    this.denyBlock = makeBox(1.48, 0.96, 0.96, boxMat(denyTop, denySide, denyTop), { pos: [2.18, 0.56, 0], recv: false });
    this.pivot.add(this.denyBlock);
    this.group.add(this.pivot);
  }

  _buildWeights() {
    const specs = [
      { label: 'BUG', kg: 2, bg: '#ffffff', fg: '#111111', accent: '#6b7280', size: 0.64, x: -2.1, z: 1.48 },
      { label: '404', kg: 3, bg: '#ffffff', fg: '#111111', accent: '#2563eb', size: 0.74, x: -0.2, z: 1.56 },
      { label: '摸鱼', kg: 8, bg: '#18181b', fg: '#ffffff', accent: '#f59e0b', size: 0.9, x: 1.85, z: 1.48 }
    ];

    specs.forEach((sp, id) => {
      const topMat = matStd(undefined, { map: makeWeightTexture(sp.label, `${sp.kg} kg`, sp.bg, sp.fg, sp.accent), roughness: 0.35 });
      const sideMat = matStd(sp.kg >= 8 ? 0x27272a : 0xd4d4d8, { roughness: 0.45, metalness: sp.kg >= 8 ? 0.3 : 0.08 });
      const halfH = (sp.size * 0.72) / 2;
      const mesh = makeBox(sp.size, sp.size * 0.72, sp.size, boxMat(topMat, sideMat, topMat));
      const hitMesh = hitBox(sp.size + 0.35, sp.size + 0.35, sp.size + 0.35);
      mesh.add(hitMesh);

      const pos = new THREE.Vector3(sp.x, halfH, sp.z);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.weights.push({
        id, kg: sp.kg, size: sp.size, halfH, mesh, hitMesh,
        pos, targetPos: pos.clone(), homePos: pos.clone(), onBeam: false
      });
    });
  }

  _buildPassButton() {
    const topMat = matStd(undefined, {
      map: makeButtonTexture({ label: '[ 通行 ]', bg: '#059669', fg: '#ffffff', border: '#047857', fontSize: 82 }),
      emissive: 0x059669, emissiveIntensity: 0.16, roughness: 0.3
    });
    this.passBtn = makeBox(2.1, 0.36, 0.86, boxMat(topMat, matStd(0x065f46, { roughness: 0.4 })), { pos: [0, -0.45, 0.38], recv: false });
    this.passBtn.visible = false;
    this.group.add(this.passBtn);
  }

  _layoutBeamWeights() {
    const placed = this.weights.filter((w) => w.onBeam);
    if (!placed.length) return;
    const gap = 0.12;
    const totalW = placed.reduce((s, w) => s + w.size, 0) + gap * (placed.length - 1);
    let cursorX = -1.66 - totalW / 2;
    for (const item of placed) {
      item.mesh.position.set(cursorX + item.size / 2, 0.11 + item.halfH, 0);
      item.mesh.rotation.set(0, 0, 0);
      cursorX += item.size + gap;
    }
  }

  _recomputeBalance() {
    this.leftMass = this.weights.filter((w) => w.onBeam).reduce((s, w) => s + w.kg, 0);
    if (this.leftMass > this.rightMass && !this.launched) {
      this.launched = true;
      this.targetBeamAngle = 0.22;
      this.denyBlock.getWorldPosition(this._v1);
      this.pivot.remove(this.denyBlock);
      this.denyBlock.position.copy(this._v1);
      this.group.add(this.denyBlock);
      this.denyVel.set(3.4, 9.2, -2.5);
      this.denyRotVel.set(5.2, 3.1, -6.5);
      this.passBtn.visible = true;
      this.ctx.sound.shatter(); this.ctx.sound.keyholeUnlock(); this.ctx.addShake(0.2);
      this.ctx.vfx.spawnBurst(this._v1, [0xdc2626, 0xfef2f2, 0x111111], { count: 26, speed: 5.0, size: 0.12 });
      this.ctx.narrate('离谱！你放上去的「摸鱼」居然比「拒绝访问」还重！！');
    } else if (!this.launched) {
      this.targetBeamAngle = -0.22 + clamp(this.leftMass / this.rightMass, 0, 0.95) * 0.2;
      if (this.leftMass > 0) this.ctx.narrate(`左盘已有 ${this.leftMass}kg，还差 ${this.rightMass - this.leftMass + 1}kg 才能压飞它！`);
    }
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 8.2, 6.2, 1.24);
    setCamFromDir(this.ctx, dist, 0, 0.58, 0.81, 0, 0.65, 0.15, instant);
  }

  onResize() { this._applyCamera(true); }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (this.launched) {
      if (this.raycaster.intersectObject(this.passBtn, false).length > 0) {
        this.ctx.recordClick();
        this.winning = true; this.winTimer = 0;
        this.ctx.sound.keyholeUnlock();
        this.ctx.vfx.spawnBurst(this.passBtn.position, [0x059669, 0x34d399, 0xffffff], { count: 26, speed: 4.5, size: 0.12 });
        this.ctx.narrate('行！还有最后一关，我看你怎么拼！');
      }
      return;
    }

    const hits = this.raycaster.intersectObjects(this.weights.filter((w) => !w.onBeam).map((w) => w.hitMesh), false);
    if (!hits.length) return;
    const w = this.weights.find((item) => item.hitMesh === hits[0].object);
    if (!w) return;

    this.ctx.recordClick();
    this.draggedWeight = w;
    this.ctx.sound.pickup();
    this.ctx.setCursor('grabbing');
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this._v1)) {
      this.dragOffset.set(w.pos.x - this._v1.x, 0, w.pos.z - this._v1.z);
    } else {
      this.dragOffset.set(0, 0, 0);
    }
    w.targetPos.y = 2.15;
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (!this.draggedWeight) {
      const list = this.launched ? [this.passBtn] : this.weights.filter((w) => !w.onBeam).map((w) => w.hitMesh);
      const hit = this.raycaster.intersectObjects(list, false).length > 0;
      this.ctx.setCursor(hit ? (this.launched ? 'pointer' : 'grab') : 'default');
      return;
    }
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this._v1)) {
      this.draggedWeight.targetPos.set(
        clamp(this._v1.x + this.dragOffset.x, -3.5, 3.5), 2.15, clamp(this._v1.z + this.dragOffset.z, -2.0, 2.2)
      );
    }
  }

  onPointerUp() {
    if (!this.draggedWeight) return;
    const w = this.draggedWeight;
    this.draggedWeight = null;
    this.ctx.setCursor('default');

    if (w.targetPos.x >= -3.3 && w.targetPos.x <= 0.15 && Math.abs(w.targetPos.z - this.seesawZ) <= 1.35) {
      w.onBeam = true;
      this.group.remove(w.mesh);
      this.pivot.add(w.mesh);
      this._layoutBeamWeights();
      this.ctx.sound.cardDrop();
      this.ctx.addShake(w.kg >= 8 ? 0.15 : 0.06);
      this._recomputeBalance();
    } else {
      w.targetPos.copy(w.homePos);
      this.ctx.sound.bounce();
    }
  }

  update(dt, elapsed) {
    this.beamAngle = damp(this.beamAngle, this.targetBeamAngle, 9, dt);
    this.pivot.rotation.z = this.beamAngle;

    for (const w of this.weights) {
      if (w.onBeam) continue;
      w.pos.x = damp(w.pos.x, w.targetPos.x, 16, dt);
      w.pos.y = damp(w.pos.y, w.targetPos.y, 16, dt);
      w.pos.z = damp(w.pos.z, w.targetPos.z, 16, dt);
      w.mesh.position.copy(w.pos);
    }

    if (this.launched) {
      this.denyVel.y -= 18 * dt;
      this.denyBlock.position.addScaledVector(this.denyVel, dt);
      this.denyBlock.rotation.x += this.denyRotVel.x * dt;
      this.denyBlock.rotation.y += this.denyRotVel.y * dt;
      this.denyBlock.rotation.z += this.denyRotVel.z * dt;
      if (this.denyBlock.position.y < -6) this.denyBlock.visible = false;

      const targetY = this.winning ? 0.08 : 0.22 + (this.ctx.reducedMotion ? 0 : Math.sin(elapsed * 3.8) * 0.03);
      this.passBtn.position.y = damp(this.passBtn.position.y, targetY, 10, dt);
    }

    if (this.winning && (this.winTimer += dt) > 0.65) this.ctx.completeChapter();
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
  }
}
