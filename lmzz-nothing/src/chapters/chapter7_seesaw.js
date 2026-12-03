import * as THREE from 'three';
import { makeButtonTexture } from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance } from '../utils.js';

function makeWeightTexture(label, kgText, bg, fg, accent) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 384, 384);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 384, 42);

  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, 368, 368);

  ctx.fillStyle = fg;
  ctx.font = '700 88px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 192, 168);

  ctx.font = '700 54px ui-monospace, Consolas, monospace';
  ctx.fillStyle = accent;
  ctx.fillText(kgText, 192, 286);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export class Chapter7Seesaw {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.15);

    this.weights = [];
    this.draggedWeight = null;
    this.dragOffset = new THREE.Vector3();

    this.beamAngle = -0.22; // Tilted down on right (heavy [拒绝访问] = 9kg)
    this.targetBeamAngle = -0.22;
    this.leftMass = 0;
    this.rightMass = 9;
    this.launched = false;
    this.denyVel = new THREE.Vector3();
    this.denyRotVel = new THREE.Vector3();
    this.winning = false;
    this.winTimer = 0;
    this.elapsed = 0;
    this.hintShown = false;
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.weights = [];
    this.draggedWeight = null;
    this.beamAngle = -0.22;
    this.targetBeamAngle = -0.22;
    this.leftMass = 0;
    this.launched = false;
    this.winning = false;
    this.winTimer = 0;
    this.elapsed = 0;
    this.hintShown = false;

    this._buildSeesaw();
    this._buildWeights();
    this._buildPassButton();
    this._applyCamera(false);

    this.ctx.narrate('这块 9kg 的「拒绝访问」稳如泰山，你搬不动的。');
    this.ctx.hideHint();
  }

  _buildSeesaw() {
    this.seesawZ = -0.9;

    // Tall sharp architectural triangular fulcrum whose apex meets beam bottom cleanly (y = 1.04)
    const fulcrumGeo = new THREE.ConeGeometry(0.56, 1.04, 3);
    const fulcrum = new THREE.Mesh(
      fulcrumGeo,
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.45, metalness: 0.2 })
    );
    fulcrum.position.set(0, 0.52, this.seesawZ);
    fulcrum.rotation.y = Math.PI / 6;
    fulcrum.castShadow = true;
    fulcrum.receiveShadow = true;
    this.group.add(fulcrum);

    // Pivot group for beam + right-side heavy [拒绝访问] + dropped left weights
    this.pivot = new THREE.Group();
    this.pivot.position.set(0, 1.12, this.seesawZ);
    this.pivot.rotation.z = this.beamAngle;

    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 0.16, 1.08),
      new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.52 })
    );
    beam.castShadow = true;
    beam.receiveShadow = true;
    this.pivot.add(beam);

    // Subtle cobalt target pad on the left side of the beam (top surface at y = 0.11)
    const leftPad = new THREE.Mesh(
      new THREE.BoxGeometry(2.68, 0.03, 0.96),
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.6 })
    );
    leftPad.position.set(-1.66, 0.095, 0);
    leftPad.receiveShadow = true;
    this.pivot.add(leftPad);

    // Heavy 9kg crimson [拒绝访问] block sitting flush on top of the right beam (y = 0.08 + 0.48)
    const denyTex = makeWeightTexture('拒绝访问', '9 kg', '#fef2f2', '#991b1b', '#dc2626');
    const denySide = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4 });
    const denyTop = new THREE.MeshStandardMaterial({ map: denyTex, roughness: 0.35 });
    this.denyBlock = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.96, 0.96), [
      denySide,
      denySide,
      denyTop,
      denySide,
      denyTop,
      denySide,
    ]);
    this.denyBlock.position.set(2.18, 0.56, 0);
    this.denyBlock.castShadow = true;
    this.pivot.add(this.denyBlock);

    this.group.add(this.pivot);
  }

  _buildWeights() {
    const specs = [
      { label: 'BUG', kg: 2, bg: '#ffffff', fg: '#111111', accent: '#6b7280', size: 0.64, x: -2.1, z: 1.48 },
      { label: '404', kg: 3, bg: '#ffffff', fg: '#111111', accent: '#2563eb', size: 0.74, x: -0.2, z: 1.56 },
      { label: '摸鱼', kg: 8, bg: '#18181b', fg: '#ffffff', accent: '#f59e0b', size: 0.9, x: 1.85, z: 1.48 },
    ];

    specs.forEach((sp, idx) => {
      const tex = makeWeightTexture(sp.label, `${sp.kg} kg`, sp.bg, sp.fg, sp.accent);
      const sideMat = new THREE.MeshStandardMaterial({
        color: sp.kg >= 8 ? 0x27272a : 0xd4d4d8,
        roughness: 0.45,
        metalness: sp.kg >= 8 ? 0.3 : 0.08,
      });
      const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sp.size, sp.size * 0.72, sp.size), [
        sideMat,
        sideMat,
        topMat,
        sideMat,
        topMat,
        sideMat,
      ]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(sp.size + 0.35, sp.size + 0.35, sp.size + 0.35),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      mesh.add(hitMesh);

      const pos = new THREE.Vector3(sp.x, (sp.size * 0.72) / 2, sp.z);
      mesh.position.copy(pos);
      this.group.add(mesh);

      this.weights.push({
        id: idx,
        label: sp.label,
        kg: sp.kg,
        size: sp.size,
        halfH: (sp.size * 0.72) / 2,
        mesh,
        hitMesh,
        pos,
        targetPos: pos.clone(),
        homePos: pos.clone(),
        onBeam: false,
        beamSlotX: -2.25 + idx * 0.65,
      });
    });
  }

  _buildPassButton() {
    const tex = makeButtonTexture({
      label: '[ 通行 ]',
      bg: '#059669',
      fg: '#ffffff',
      border: '#047857',
      fontSize: 82,
    });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4 });
    const topMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0x059669,
      emissiveIntensity: 0.16,
      roughness: 0.3,
    });
    this.passBtn = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.36, 0.86), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    this.passBtn.position.set(0, -0.45, 0.38);
    this.passBtn.visible = false;
    this.passBtn.castShadow = true;
    this.group.add(this.passBtn);
  }

  _layoutBeamWeights() {
    const placed = this.weights.filter((item) => item.onBeam);
    if (placed.length === 0) return;

    const gap = 0.12;
    const totalW = placed.reduce((sum, item) => sum + item.size, 0) + gap * (placed.length - 1);
    let cursorX = -1.66 - totalW / 2;

    for (const item of placed) {
      const centerX = cursorX + item.size / 2;
      // Sit cleanly flush on top of leftPad (y = 0.11) with zero overlap
      item.mesh.position.set(centerX, 0.11 + item.halfH, 0);
      item.mesh.rotation.set(0, 0, 0);
      cursorX += item.size + gap;
    }
  }

  _recomputeBalance() {
    this.leftMass = this.weights.filter((w) => w.onBeam).reduce((sum, w) => sum + w.kg, 0);

    if (this.leftMass > this.rightMass && !this.launched) {
      this.launched = true;
      this.targetBeamAngle = 0.22;

      // Detach [拒绝访问] into world space and catapult it away!
      const worldPos = new THREE.Vector3();
      this.denyBlock.getWorldPosition(worldPos);
      this.pivot.remove(this.denyBlock);
      this.denyBlock.position.copy(worldPos);
      this.group.add(this.denyBlock);

      this.denyVel.set(3.4, 9.2, -2.5);
      this.denyRotVel.set(5.2, 3.1, -6.5);

      this.passBtn.visible = true;
      this.ctx.hideHint();
      this.ctx.sound.shatter();
      this.ctx.sound.keyholeUnlock();
      this.ctx.addShake(0.2);
      this.ctx.vfx.spawnBurst(worldPos, [0xdc2626, 0xfef2f2, 0x111111], {
        count: 26,
        speed: 5.0,
        size: 0.12,
      });
      this.ctx.narrate('离谱！你放上去的「摸鱼」居然比「拒绝访问」还重！！');
    } else if (!this.launched) {
      const ratio = clamp(this.leftMass / this.rightMass, 0, 0.95);
      this.targetBeamAngle = -0.22 + ratio * 0.2;
      if (this.leftMass > 0) {
        this.ctx.narrate(`左盘已有 ${this.leftMass}kg，还差 ${this.rightMass - this.leftMass + 1}kg 才能压飞它！`);
      }
    }
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 8.2, 6.2, 1.24);
    const lookAt = new THREE.Vector3(0, 0.65, 0.15);
    const dir = new THREE.Vector3(0, 0.58, 0.81).normalize();
    this.ctx.setCameraTarget(lookAt.clone().add(dir.multiplyScalar(dist)), lookAt, instant);
  }

  onResize() {
    this._applyCamera(true);
  }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (this.launched && this.raycaster.intersectObject(this.passBtn, false).length > 0) {
      this.ctx.recordClick();
      this.winning = true;
      this.winTimer = 0;
      this.ctx.sound.keyholeUnlock();
      this.ctx.vfx.spawnBurst(this.passBtn.position, [0x059669, 0x34d399, 0xffffff], {
        count: 26,
        speed: 4.5,
        size: 0.12,
      });
      this.ctx.narrate('行！还有最后一关，我看你怎么拼！');
      return;
    }

    if (this.launched) return;

    const freeHits = this.weights.filter((w) => !w.onBeam).map((w) => w.hitMesh);
    const hits = this.raycaster.intersectObjects(freeHits, false);
    if (hits.length === 0) return;

    const w = this.weights.find((item) => item.hitMesh === hits[0].object);
    if (!w) return;

    this.ctx.recordClick();
    this.draggedWeight = w;
    this.ctx.sound.pickup();
    this.ctx.setCursor('grabbing');

    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.dragPlane, pt)) {
      this.dragOffset.set(w.pos.x - pt.x, 0, w.pos.z - pt.z);
    } else {
      this.dragOffset.set(0, 0, 0);
    }
    w.targetPos.y = 2.15;
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (!this.draggedWeight) {
      const hoverList = this.launched
        ? [this.passBtn]
        : this.weights.filter((w) => !w.onBeam).map((w) => w.hitMesh);
      const hit = this.raycaster.intersectObjects(hoverList, false).length > 0;
      this.ctx.setCursor(hit ? (this.launched ? 'pointer' : 'grab') : 'default');
      return;
    }

    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.dragPlane, pt)) {
      this.draggedWeight.targetPos.set(
        clamp(pt.x + this.dragOffset.x, -3.5, 3.5),
        2.15,
        clamp(pt.z + this.dragOffset.z, -2.0, 2.2)
      );
    }
  }

  onPointerUp() {
    if (!this.draggedWeight) return;
    const w = this.draggedWeight;
    this.draggedWeight = null;
    this.ctx.setCursor('default');

    // Dropped onto the left half of the seesaw beam?
    const overLeftPan =
      w.targetPos.x >= -3.3 &&
      w.targetPos.x <= 0.15 &&
      Math.abs(w.targetPos.z - this.seesawZ) <= 1.35;

    if (overLeftPan) {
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
    this.elapsed += dt;

    if (!this.hintShown && !this.launched && this.leftMass === 0 && this.elapsed > 4.5) {
      this.hintShown = true;
      this.ctx.showHint('提示：把地上的 3D 砝码方块拖到翘翘板左边的蓝色托盘上');
    }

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
      if (this.denyBlock.position.y < -6) {
        this.denyBlock.visible = false;
      }

      const targetY = this.winning ? 0.08 : 0.22 + (this.ctx.reducedMotion ? 0 : Math.sin(elapsed * 3.8) * 0.03);
      this.passBtn.position.y = damp(this.passBtn.position.y, targetY, 10, dt);
    }

    if (this.winning) {
      this.winTimer += dt;
      if (this.winTimer > 0.65) {
        this.ctx.completeChapter();
      }
    }
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
  }
}
