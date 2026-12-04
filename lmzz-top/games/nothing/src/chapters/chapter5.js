import * as THREE from 'three';
import { makeDotTopTexture, makeLetterBlockTexture, makeSlotTexture } from '../textures.js';
import { boxMat, clamp, damp, disposeObject3D, fitCameraDistance, hitBox, makeBox, matStd, setCamFromDir } from '../utils.js';

const LOCK_QUIPS = [
  '别拼！把它放回去！（1/4）',
  '喂，域名快恢复了！（2/4）',
  '就差最后一个字母了，求你收手！！（3/4）'
];

export class Chapter5 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.78);
    this.dragOffset = new THREE.Vector3();
    this._v1 = new THREE.Vector3();
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.slots = []; this.blocks = []; this.draggedBlock = null;
    this.lockedCount = this.completeTimer = this.confettiWave = 0;
    this.completed = false;

    this._buildDomainRow();
    this._buildScatteredBlocks();
    this._applyCamera(false);
    this.ctx.narrate('最后防线！我把域名拆了，我看你怎么访问！');
  }

  _buildDomainRow() {
    const slotXs = [-2.45, -1.28, -0.11, 1.06];
    const rowZ = -1.05;
    this.group.add(makeBox(6.95, 0.08, 1.46, matStd(0xf4f4f5, { roughness: 0.7 }), { pos: [0.32, 0.04, rowZ], cast: false }));

    ['l', 'm', 'z', 'z'].forEach((char, idx) => {
      const textures = { idle: makeSlotTexture(char, 'idle'), highlight: makeSlotTexture(char, 'highlight'), filled: makeSlotTexture(char, 'filled') };
      const mat = matStd(undefined, { map: textures.idle, roughness: 0.65 });
      const mesh = makeBox(1.06, 0.04, 1.06, mat, { pos: [slotXs[idx], 0.085, rowZ], cast: false });
      this.group.add(mesh);
      this.slots.push({ index: idx, char, pos: new THREE.Vector3(slotXs[idx], 0.28, rowZ), mesh, mat, textures, filled: false });
    });

    this.dotTopTexIdle = makeDotTopTexture(false);
    this.dotTopTexLit = makeDotTopTexture(true);
    this.dotTopFaceMat = matStd(undefined, { map: this.dotTopTexIdle, roughness: 0.38 });
    this.dotTopMesh = makeBox(1.75, 0.42, 1.04, boxMat(this.dotTopFaceMat, matStd(0x18181b, { roughness: 0.48 })), { pos: [2.68, 0.29, rowZ] });
    this.group.add(this.dotTopMesh);
  }

  _buildScatteredBlocks() {
    const specs = [
      { char: 'z', accent: '#2563eb', x: -2.05, z: 0.82, rotY: 0.22 },
      { char: 'l', accent: '#111111', x: -0.65, z: 1.25, rotY: -0.18 },
      { char: 'z', accent: '#059669', x: 0.85, z: 0.9, rotY: 0.14 },
      { char: 'm', accent: '#d97706', x: 2.25, z: 1.28, rotY: -0.25 }
    ];
    const sideMat = matStd(0xe5e7eb, { roughness: 0.52, metalness: 0.05 });

    specs.forEach((sp, id) => {
      const topMat = matStd(undefined, { map: makeLetterBlockTexture(sp.char, sp.accent), roughness: 0.36 });
      const mesh = makeBox(0.98, 0.42, 0.98, boxMat(topMat, sideMat));
      const hitMesh = hitBox(1.24, 0.65, 1.24);
      mesh.add(hitMesh);

      const pos = new THREE.Vector3(sp.x, 0.21, sp.z);
      mesh.position.copy(pos);
      mesh.rotation.y = sp.rotY;
      this.group.add(mesh);

      this.blocks.push({
        id, char: sp.char, mesh, hitMesh, pos, targetPos: pos.clone(),
        targetRotY: sp.rotY, homePos: pos.clone(), locked: false, slotIndex: -1, hopPhase: 0
      });
    });
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 8.2, 6.4, 1.24);
    setCamFromDir(this.ctx, dist, 0, 0.82, 0.57, 0.15, 0, 0.25, instant);
  }

  onResize() { this._applyCamera(true); }

  _updateSlotHighlights(activeChar) {
    for (const s of this.slots) {
      s.mat.map = s.filled ? s.textures.filled : activeChar && s.char === activeChar ? s.textures.highlight : s.textures.idle;
      s.mat.needsUpdate = true;
    }
  }

  onPointerDown(ev, ndc) {
    if (this.completed) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    const hits = this.raycaster.intersectObjects(this.blocks.filter((b) => !b.locked).map((b) => b.hitMesh), false);
    if (!hits.length) return;
    const block = this.blocks.find((b) => b.hitMesh === hits[0].object);
    if (!block) return;

    this.draggedBlock = block;
    this.ctx.recordClick();
    this.ctx.sound.pickup();
    this.ctx.setCursor('grabbing');
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this._v1)) {
      this.dragOffset.set(block.pos.x - this._v1.x, 0, block.pos.z - this._v1.z);
    } else {
      this.dragOffset.set(0, 0, 0);
    }
    block.targetPos.y = 0.82;
    block.targetRotY = 0;
    this._updateSlotHighlights(block.char);
  }

  onPointerMove(ev, ndc) {
    if (this.completed) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    if (!this.draggedBlock) {
      const hover = this.raycaster.intersectObjects(this.blocks.filter((b) => !b.locked).map((b) => b.hitMesh), false).length > 0;
      this.ctx.setCursor(hover ? 'grab' : 'default');
      return;
    }
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this._v1)) {
      this.draggedBlock.targetPos.set(
        clamp(this._v1.x + this.dragOffset.x, -3.5, 3.6), 0.82, clamp(this._v1.z + this.dragOffset.z, -2.1, 2.75)
      );
    }
  }

  onPointerUp() {
    if (!this.draggedBlock || this.completed) return;
    const block = this.draggedBlock;
    this.draggedBlock = null;
    this.ctx.setCursor('default');

    let bestMatch = null, bestMatchDist = 1.05, bestWrong = null, bestWrongDist = 0.85;
    for (const slot of this.slots) {
      if (slot.filled) continue;
      const d = Math.hypot(block.targetPos.x - slot.pos.x, block.targetPos.z - slot.pos.z);
      if (slot.char === block.char && d < bestMatchDist) { bestMatchDist = d; bestMatch = slot; }
      else if (slot.char !== block.char && d < bestWrongDist) { bestWrongDist = d; bestWrong = slot; }
    }

    if (bestMatch) {
      this._lockIntoSlot(block, bestMatch);
    } else if (bestWrong) {
      this.ctx.sound.deny();
      this.ctx.narrate('拼错了，那是 lmzz.top，别给我乱拼域名！');
      block.targetPos.set(block.homePos.x, 0.21, block.homePos.z);
      block.targetRotY = (Math.random() - 0.5) * 0.3;
    } else {
      this.ctx.sound.drop();
      block.targetPos.y = 0.21;
    }
    this._updateSlotHighlights(null);
  }

  _lockIntoSlot(block, slot) {
    slot.filled = block.locked = true;
    block.slotIndex = slot.index;
    block.targetPos.set(slot.pos.x, 0.29, slot.pos.z);
    block.targetRotY = 0;
    block.hopPhase = 1;

    this.ctx.sound.snapNote(this.lockedCount);
    this.lockedCount += 1;

    this._v1.set(slot.pos.x, 0.09, slot.pos.z);
    this.ctx.vfx.spawnRing(this._v1, 0x059669, { maxRadius: 0.95, duration: 0.42 });
    this._v1.set(slot.pos.x, 0.4, slot.pos.z);
    this.ctx.vfx.spawnBurst(this._v1, [0x2563eb, 0x059669, 0x111111], { count: 10, speed: 2.8, size: 0.08, life: 0.65 });

    if (this.lockedCount < 4) {
      this.ctx.narrate(LOCK_QUIPS[this.lockedCount - 1]);
    } else {
      this.completed = true; this.completeTimer = this.confettiWave = 0;
      this.dotTopFaceMat.map = this.dotTopTexLit;
      this.dotTopFaceMat.needsUpdate = true;
      this.ctx.sound.victory();
      this._v1.set(0.2, 0.4, -0.5);
      this.ctx.vfx.spawnConfetti(this._v1, 72);
      this._v1.set(0.2, 0.1, -0.85);
      this.ctx.vfx.spawnRing(this._v1, 0x059669, { maxRadius: 3.4, duration: 0.85 });
      this.ctx.narrate('200 OK……行吧，你赢了。');
    }
  }

  update(dt, elapsed) {
    for (const b of this.blocks) {
      const spd = b === this.draggedBlock ? 20 : 13;
      b.pos.x = damp(b.pos.x, b.targetPos.x, spd, dt);
      b.pos.y = damp(b.pos.y, b.targetPos.y, spd, dt);
      b.pos.z = damp(b.pos.z, b.targetPos.z, spd, dt);
      let extraY = 0;
      if (b.hopPhase > 0) { b.hopPhase = Math.max(0, b.hopPhase - dt * 3.5); extraY = Math.sin(b.hopPhase * Math.PI) * 0.22; }
      if (this.completed && !this.ctx.reducedMotion) extraY += Math.max(0, Math.sin(elapsed * 6.5 - b.slotIndex * 0.6)) * 0.18;
      b.mesh.position.set(b.pos.x, b.pos.y + extraY, b.pos.z);
      b.mesh.rotation.y = damp(b.mesh.rotation.y, b.targetRotY, 12, dt);
    }

    if (this.completed) {
      this.completeTimer += dt;
      if (this.confettiWave === 0 && this.completeTimer > 0.45) {
        this.confettiWave = 1;
        this._v1.set(0.2, 0.6, -0.4);
        this.ctx.vfx.spawnConfetti(this._v1, 48);
      }
      if (this.completeTimer >= 1.25 && this.confettiWave === 1) {
        this.confettiWave = 2;
        this.ctx.completeChapter();
      }
    }
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    this.dotTopTexIdle?.dispose();
    this.dotTopTexLit?.dispose();
    for (const s of this.slots) { s.textures.idle.dispose(); s.textures.highlight.dispose(); s.textures.filled.dispose(); }
    disposeObject3D(this.group);
  }
}
