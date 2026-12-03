import * as THREE from 'three';
import {
  makeDotTopTexture,
  makeLetterBlockTexture,
  makeSlotTexture,
} from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance } from '../utils.js';

export class Chapter5 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.78);

    this.slots = [];
    this.blocks = [];
    this.draggedBlock = null;
    this.dragOffset = new THREE.Vector3();
    this.lockedCount = 0;
    this.completed = false;
    this.completeTimer = 0;
    this.confettiWave = 0;
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.slots = [];
    this.blocks = [];
    this.draggedBlock = null;
    this.lockedCount = 0;
    this.completed = false;
    this.completeTimer = 0;
    this.confettiWave = 0;

    this._buildDomainRow();
    this._buildScatteredBlocks();
    this._applyCamera(false);

    this.ctx.narrate('最后防线！我把域名拆了，我看你怎么访问！');
    this.ctx.showHint('把散落的 l、m、z、z 拖回槽位拼出 lmzz.top');
  }

  _buildDomainRow() {
    const slotChars = ['l', 'm', 'z', 'z'];
    const slotXs = [-2.45, -1.28, -0.11, 1.06];
    const rowZ = -1.05;

    // Subtle architectural tray under the entire domain row
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(6.95, 0.08, 1.46),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 0.7 })
    );
    tray.position.set(0.32, 0.04, rowZ);
    tray.receiveShadow = true;
    this.group.add(tray);

    slotChars.forEach((char, idx) => {
      const idleTex = makeSlotTexture(char, 'idle');
      const hiTex = makeSlotTexture(char, 'highlight');
      const filledTex = makeSlotTexture(char, 'filled');

      const mat = new THREE.MeshStandardMaterial({
        map: idleTex,
        roughness: 0.65,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 1.06), mat);
      mesh.position.set(slotXs[idx], 0.085, rowZ);
      mesh.receiveShadow = true;
      this.group.add(mesh);

      this.slots.push({
        index: idx,
        char,
        pos: new THREE.Vector3(slotXs[idx], 0.28, rowZ),
        mesh,
        mat,
        textures: { idle: idleTex, highlight: hiTex, filled: filledTex },
        filled: false,
      });
    });

    // Fixed extruded 3D ".top" plaque
    this.dotTopTexIdle = makeDotTopTexture(false);
    this.dotTopTexLit = makeDotTopTexture(true);
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.48 });
    this.dotTopFaceMat = new THREE.MeshStandardMaterial({
      map: this.dotTopTexIdle,
      roughness: 0.38,
    });
    this.dotTopMesh = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.42, 1.04), [
      sideMat,
      sideMat,
      this.dotTopFaceMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    this.dotTopMesh.position.set(2.68, 0.29, rowZ);
    this.dotTopMesh.castShadow = true;
    this.dotTopMesh.receiveShadow = true;
    this.group.add(this.dotTopMesh);
  }

  _buildScatteredBlocks() {
    const specs = [
      { char: 'z', accent: '#2563eb', x: -2.05, z: 0.82, rotY: 0.22 },
      { char: 'l', accent: '#111111', x: -0.65, z: 1.25, rotY: -0.18 },
      { char: 'z', accent: '#059669', x: 0.85, z: 0.9, rotY: 0.14 },
      { char: 'm', accent: '#d97706', x: 2.25, z: 1.28, rotY: -0.25 },
    ];

    specs.forEach((sp, idx) => {
      const topTex = makeLetterBlockTexture(sp.char, sp.accent);
      const sideMat = new THREE.MeshStandardMaterial({
        color: 0xe5e7eb,
        roughness: 0.52,
        metalness: 0.05,
      });
      const topMat = new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.36,
      });

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.42, 0.98), [
        sideMat,
        sideMat,
        topMat,
        sideMat,
        sideMat,
        sideMat,
      ]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      // Invisible generous pickup collider for effortless touch dragging
      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.24, 0.65, 1.24),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      mesh.add(hitMesh);

      const pos = new THREE.Vector3(sp.x, 0.21, sp.z);
      mesh.position.copy(pos);
      mesh.rotation.y = sp.rotY;
      this.group.add(mesh);

      this.blocks.push({
        id: idx,
        char: sp.char,
        mesh,
        hitMesh,
        pos,
        targetPos: pos.clone(),
        targetRotY: sp.rotY,
        homePos: pos.clone(),
        locked: false,
        slotIndex: -1,
        hopPhase: 0,
      });
    });
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 8.2, 6.4, 1.24);
    const lookAt = new THREE.Vector3(0.15, 0, 0.25);
    const dir = new THREE.Vector3(0, 0.82, 0.57).normalize();
    this.ctx.setCameraTarget(
      lookAt.clone().add(dir.multiplyScalar(dist)),
      lookAt,
      instant
    );
  }

  onResize() {
    this._applyCamera(true);
  }

  _updateSlotHighlights(activeChar) {
    for (const slot of this.slots) {
      if (slot.filled) {
        slot.mat.map = slot.textures.filled;
      } else if (activeChar && slot.char === activeChar) {
        slot.mat.map = slot.textures.highlight;
      } else {
        slot.mat.map = slot.textures.idle;
      }
      slot.mat.needsUpdate = true;
    }
  }

  onPointerDown(ev, ndc) {
    if (this.completed) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    const unlockedHits = this.blocks
      .filter((b) => !b.locked)
      .map((b) => b.hitMesh);
    const hits = this.raycaster.intersectObjects(unlockedHits, false);
    if (hits.length === 0) return;

    const hitObj = hits[0].object;
    const block = this.blocks.find((b) => b.hitMesh === hitObj);
    if (!block) return;

    this.draggedBlock = block;
    this.ctx.recordClick();
    this.ctx.sound.pickup();
    this.ctx.setCursor('grabbing');

    // Compute grab offset on the elevated drag plane
    const planeHit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.dragPlane, planeHit)) {
      this.dragOffset.set(block.pos.x - planeHit.x, 0, block.pos.z - planeHit.z);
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
      const unlockedHits = this.blocks
        .filter((b) => !b.locked)
        .map((b) => b.hitMesh);
      const hover = this.raycaster.intersectObjects(unlockedHits, false).length > 0;
      this.ctx.setCursor(hover ? 'grab' : 'default');
      return;
    }

    const planeHit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.dragPlane, planeHit)) {
      this.draggedBlock.targetPos.x = clamp(planeHit.x + this.dragOffset.x, -3.5, 3.6);
      this.draggedBlock.targetPos.z = clamp(planeHit.z + this.dragOffset.z, -2.1, 2.75);
      this.draggedBlock.targetPos.y = 0.82;
    }
  }

  onPointerUp() {
    if (!this.draggedBlock || this.completed) return;
    const block = this.draggedBlock;
    this.draggedBlock = null;
    this.ctx.setCursor('default');

    // Find closest empty slot within generous snap radius
    let bestMatchingSlot = null;
    let bestMatchingDist = 1.05;
    let bestWrongSlot = null;
    let bestWrongDist = 0.85;

    for (const slot of this.slots) {
      if (slot.filled) continue;
      const d = Math.hypot(block.targetPos.x - slot.pos.x, block.targetPos.z - slot.pos.z);
      if (slot.char === block.char && d < bestMatchingDist) {
        bestMatchingDist = d;
        bestMatchingSlot = slot;
      } else if (slot.char !== block.char && d < bestWrongDist) {
        bestWrongDist = d;
        bestWrongSlot = slot;
      }
    }

    if (bestMatchingSlot) {
      this._lockIntoSlot(block, bestMatchingSlot);
    } else if (bestWrongSlot) {
      // Gently bounce back onto tabletop with snarky feedback
      this.ctx.sound.deny();
      this.ctx.narrate('拼错了，那是 lmzz.top，别给我乱拼域名！');
      block.targetPos.set(block.homePos.x, 0.21, block.homePos.z);
      block.targetRotY = (Math.random() - 0.5) * 0.3;
    } else {
      // Drop softly where released on tabletop
      this.ctx.sound.drop();
      block.targetPos.y = 0.21;
    }

    this._updateSlotHighlights(null);
  }

  _lockIntoSlot(block, slot) {
    slot.filled = true;
    block.locked = true;
    block.slotIndex = slot.index;
    block.targetPos.set(slot.pos.x, 0.29, slot.pos.z);
    block.targetRotY = 0;
    block.hopPhase = 1;

    this.ctx.sound.snapNote(this.lockedCount);
    this.lockedCount += 1;
    this.ctx.hideHint();

    this.ctx.vfx.spawnRing(new THREE.Vector3(slot.pos.x, 0.09, slot.pos.z), 0x059669, {
      maxRadius: 0.95,
      duration: 0.42,
    });
    this.ctx.vfx.spawnBurst(new THREE.Vector3(slot.pos.x, 0.4, slot.pos.z), [0x2563eb, 0x059669, 0x111111], {
      count: 10,
      speed: 2.8,
      size: 0.08,
      life: 0.65,
    });

    if (this.lockedCount === 1) {
      this.ctx.narrate('别拼！把它放回去！（1/4）');
    } else if (this.lockedCount === 2) {
      this.ctx.narrate('喂，域名快恢复了！（2/4）');
    } else if (this.lockedCount === 3) {
      this.ctx.narrate('就差最后一个字母了，求你收手！！（3/4）');
    } else {
      this._triggerVictory();
    }
  }

  _triggerVictory() {
    this.completed = true;
    this.completeTimer = 0;
    this.confettiWave = 0;
    this.dotTopFaceMat.map = this.dotTopTexLit;
    this.dotTopFaceMat.needsUpdate = true;

    this.ctx.sound.victory();
    this.ctx.vfx.spawnConfetti(new THREE.Vector3(0.2, 0.4, -0.5), 72);
    this.ctx.vfx.spawnRing(new THREE.Vector3(0.2, 0.1, -0.85), 0x059669, {
      maxRadius: 3.4,
      duration: 0.85,
    });
    this.ctx.narrate('200 OK……行吧，你赢了。');
  }

  update(dt, elapsed) {
    for (const block of this.blocks) {
      const speed = block === this.draggedBlock ? 20 : 13;
      block.pos.x = damp(block.pos.x, block.targetPos.x, speed, dt);
      block.pos.y = damp(block.pos.y, block.targetPos.y, speed, dt);
      block.pos.z = damp(block.pos.z, block.targetPos.z, speed, dt);

      let extraY = 0;
      if (block.hopPhase > 0) {
        block.hopPhase = Math.max(0, block.hopPhase - dt * 3.5);
        extraY = Math.sin(block.hopPhase * Math.PI) * 0.22;
      }

      if (this.completed && !this.ctx.reducedMotion) {
        extraY += Math.max(0, Math.sin(elapsed * 6.5 - block.slotIndex * 0.6)) * 0.18;
      }

      block.mesh.position.set(block.pos.x, block.pos.y + extraY, block.pos.z);
      block.mesh.rotation.y = damp(block.mesh.rotation.y, block.targetRotY, 12, dt);
    }

    if (this.completed) {
      this.completeTimer += dt;
      if (this.confettiWave === 0 && this.completeTimer > 0.45) {
        this.confettiWave = 1;
        this.ctx.vfx.spawnConfetti(new THREE.Vector3(0.2, 0.6, -0.4), 48);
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
    if (this.dotTopTexIdle) this.dotTopTexIdle.dispose();
    if (this.dotTopTexLit) this.dotTopTexLit.dispose();
    for (const s of this.slots) {
      s.textures.idle.dispose();
      s.textures.highlight.dispose();
      s.textures.filled.dispose();
    }
    disposeObject3D(this.group);
  }
}
