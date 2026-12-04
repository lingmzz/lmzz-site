import * as THREE from 'three';
import { makeButtonTexture, makeCrashDialogTexture } from '../textures.js';
import { boxMat, damp, disposeObject3D, fitCameraDistance, makeBox, makeRing, matStd, setCamFromDir } from '../utils.js';

const SCREW_QUIPS = [
  '喂，你在拧我弹窗的螺丝干嘛？！（1/4）',
  '住手！弹窗已经开始松动了！（2/4）',
  '只剩最后一颗螺丝了，求你别拧！！（3/4）',
  '完了，四颗螺丝全没了——'
];

export class Chapter4 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.cardPos = new THREE.Vector3();
    this.cardVel = new THREE.Vector3();
    this.cardRot = new THREE.Euler();
    this.cardRotVel = new THREE.Vector3();
    this._v1 = new THREE.Vector3();
    this._q1 = new THREE.Quaternion();
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.cardState = 'slamming';
    this.cardPos.set(0, 4.6, 0.2);
    this.cardVel.set(0, -14, 0);
    this.cardRot.set(-0.28, 0, 0);
    this.cardRotVel.set(0, 0, 0);
    this.screws = []; this.screwsRemoved = 0;
    this.waitPress = this.exitOffsetX = this.exitOffsetY = this.switchPress = this.winTimer = 0;
    this.exitDodgeSide = 1;
    this.switchUnlocked = this.winning = false;

    this._buildHiddenSwitch();
    this._buildCrashCard();
    this._applyCamera(false);
    this.ctx.narrate('警告：既然你不走，我就假装卡死。');
  }

  _buildHiddenSwitch() {
    this.switchGroup = new THREE.Group();
    this.switchGroup.position.set(0, 0, -0.1);
    this.switchGroup.add(makeBox(2.85, 0.22, 1.3, matStd(0xf3f4f6, { roughness: 0.55 }), { pos: [0, 0.11, 0] }));

    const topMat = matStd(undefined, {
      map: makeButtonTexture({ label: '[ 继续 ]', bg: '#059669', fg: '#ffffff', border: '#047857', fontSize: 82 }),
      emissive: 0x059669, emissiveIntensity: 0.15, roughness: 0.3
    });
    this.continueBtn = makeBox(2.35, 0.36, 0.92, boxMat(topMat, matStd(0x065f46, { roughness: 0.4 })), { pos: [0, 0.4, 0], recv: false });
    const ring = makeRing(1.55, 1.68, 0x059669, { opacity: 0, segs: 40 });
    ring.mesh.position.y = 0.02;
    this.switchRing = ring.mesh; this.switchRingMat = ring.mat;
    this.switchGroup.add(this.continueBtn, ring.mesh);
    this.group.add(this.switchGroup);
  }

  _buildCrashCard() {
    this.cardGroup = new THREE.Group();
    this.cardGroup.position.copy(this.cardPos);
    this.cardGroup.rotation.copy(this.cardRot);
    const d = 0.24;

    const sideMat = matStd(0x27272a, { roughness: 0.55, metalness: 0.12 });
    const faceMat = matStd(undefined, { map: makeCrashDialogTexture(), roughness: 0.42, metalness: 0.02 });
    this.cardGroup.add(makeBox(5.0, 3.12, d, [sideMat, sideMat, sideMat, sideMat, faceMat, sideMat]));

    const mkFakeBtn = (label, bg, fg, sideHex, x) => {
      const s = matStd(sideHex, { roughness: 0.5 });
      const f = matStd(undefined, { map: makeButtonTexture({ label, bg, fg, border: '#111111', width: 512, height: 192, fontSize: 66 }), roughness: 0.4 });
      const m = makeBox(1.55, 0.56, 0.16, [s, s, s, s, f, s], { pos: [x, -0.92, d / 2 + 0.08], recv: false });
      this.cardGroup.add(m);
      return m;
    };
    this.waitBtn = mkFakeBtn('[ 等待 ]', '#ffffff', '#111111', 0xd4d4d8, -0.92);
    this.exitBtn = mkFakeBtn('[ 退出 ]', '#111111', '#ffffff', 0x3f3f46, 0.92);

    // 4 metallic hexagonal corner screws
    const washerMat = matStd(0x52525b, { roughness: 0.35, metalness: 0.78 });
    const boltMat = matStd(0xd4d4d8, { roughness: 0.25, metalness: 0.85 });
    const slotMat = matStd(0x18181b, { roughness: 0.7 });
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    [[-2.18, 1.24], [2.18, 1.24], [-2.18, -1.24], [2.18, -1.24]].forEach(([x, y], id) => {
      const sg = new THREE.Group();
      sg.position.set(x, y, d / 2 + 0.02);

      const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 24), washerMat);
      washer.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 6), boltMat);
      head.rotation.x = Math.PI / 2; head.position.z = 0.08; head.castShadow = true;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.34, 12), washerMat);
      shaft.rotation.x = Math.PI / 2; shaft.position.z = -0.14;

      const halo = makeRing(0.26, 0.32, 0xd97706, { opacity: 0.35, segs: 24, flat: false });
      halo.mesh.position.z = 0.03;
      const hitMesh = new THREE.Mesh(new THREE.SphereGeometry(0.54, 14, 10), hitMat);
      hitMesh.position.z = 0.1;

      sg.add(
        washer, head, shaft, halo.mesh, hitMesh,
        makeBox(0.22, 0.04, 0.03, slotMat, { pos: [0, 0, 0.15], cast: false, recv: false }),
        makeBox(0.04, 0.22, 0.03, slotMat, { pos: [0, 0, 0.15], cast: false, recv: false })
      );
      this.cardGroup.add(sg);
      this.screws.push({
        id, corner: { x, y }, group: sg, hitMesh, halo: halo.mesh, haloMat: halo.mat,
        state: 'tight', timer: 0, vel: new THREE.Vector3(), rotVel: new THREE.Vector3()
      });
    });
    this.group.add(this.cardGroup);
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 6.8, 5.4, 1.26);
    setCamFromDir(this.ctx, dist, 0, 0.36, 0.93, 0, 1.55, 0.15, instant);
  }

  onResize() { this._applyCamera(true); }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    let hover = false;
    if (this.cardState === 'mounted') {
      for (const s of this.screws) {
        if (s.state !== 'tight') continue;
        const hit = this.raycaster.intersectObject(s.hitMesh, false).length > 0;
        s.haloMat.color.setHex(hit ? 0x2563eb : 0xd97706);
        s.haloMat.opacity = hit ? 0.85 : 0.35;
        if (hit) hover = true;
      }
      if (!hover && (this.raycaster.intersectObject(this.waitBtn, false).length > 0 || this.raycaster.intersectObject(this.exitBtn, false).length > 0)) hover = true;
    } else if (this.switchUnlocked && this.raycaster.intersectObject(this.continueBtn, false).length > 0) {
      hover = true;
    }
    this.ctx.setCursor(hover ? 'pointer' : 'default');
  }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.ctx.recordClick();
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (this.switchUnlocked) {
      if (this.raycaster.intersectObject(this.continueBtn, false).length > 0) {
        this.winning = true; this.winTimer = 0; this.switchPress = 1;
        this.ctx.sound.switchClick();
        this._v1.set(0, 0.04, -0.1);
        this.ctx.vfx.spawnRing(this._v1, 0x059669, { maxRadius: 2.0, duration: 0.55 });
        this._v1.set(0, 0.45, -0.1);
        this.ctx.vfx.spawnBurst(this._v1, [0x059669, 0x34d399, 0xffffff], { count: 24, speed: 4.5, size: 0.12 });
        this.ctx.narrate('真拆掉了……那你别怪我不客气了！');
        return;
      }
      this.ctx.sound.tap();
      return;
    }

    if (this.cardState !== 'mounted') return;
    for (const s of this.screws) {
      if (s.state === 'tight' && this.raycaster.intersectObject(s.hitMesh, false).length > 0) {
        s.state = 'unscrewing'; s.timer = 0; s.halo.visible = false;
        this.screwsRemoved += 1;
        this.ctx.sound.screwTurn(); this.ctx.addShake(0.06);
        s.group.getWorldPosition(this._v1);
        this.ctx.vfx.spawnBurst(this._v1, [0xd97706, 0x9ca3af, 0x111111], { count: 8, speed: 2.6, size: 0.06, life: 0.55 });
        this.ctx.narrate(SCREW_QUIPS[Math.min(this.screwsRemoved - 1, 3)]);
        return;
      }
    }

    if (this.raycaster.intersectObject(this.waitBtn, false).length > 0) {
      this.waitPress = 1; this.ctx.sound.deny();
      this.ctx.narrate('正在等待……预计耗时：一万年。');
      return;
    }
    if (this.raycaster.intersectObject(this.exitBtn, false).length > 0) {
      this.exitDodgeSide = -this.exitDodgeSide;
      this.exitOffsetX = this.exitDodgeSide === -1 ? 0.36 : 0;
      this.exitOffsetY = this.exitDodgeSide === -1 ? 0.56 : 0;
      this.ctx.sound.deny();
      this.ctx.narrate('假的，[退出] 键根本没接电线。');
      return;
    }
    this.ctx.sound.tap();
  }

  update(dt, elapsed) {
    if (this.cardState === 'slamming') {
      this.cardVel.y -= 28 * dt;
      this.cardPos.y += this.cardVel.y * dt;
      if (this.cardPos.y <= 1.62) {
        this.cardPos.y = 1.62; this.cardState = 'mounted';
        this.ctx.sound.cardDrop(); this.ctx.addShake(0.18);
        this._v1.set(0, 0.03, 0.2);
        this.ctx.vfx.spawnRing(this._v1, 0x111111, { maxRadius: 2.4, duration: 0.45 });
      }
      this.cardGroup.position.copy(this.cardPos);
    }

    if (this.cardState === 'mounted') {
      let tz = 0, tx = -0.28;
      for (const s of this.screws) {
        if (s.state !== 'tight') { tz -= Math.sign(s.corner.x) * 0.045; tx += s.corner.y > 0 ? 0.05 : -0.025; }
      }
      this.cardRot.z = damp(this.cardRot.z, tz, 8, dt);
      this.cardRot.x = damp(this.cardRot.x, tx, 8, dt);
      this.cardGroup.rotation.copy(this.cardRot);

      if (!this.ctx.reducedMotion) {
        const p = 1 + Math.sin(elapsed * 4.5) * 0.1;
        for (const s of this.screws) if (s.state === 'tight') s.halo.scale.setScalar(p);
      }
      this.waitPress = damp(this.waitPress, 0, 14, dt);
      this.waitBtn.position.z = 0.2 - this.waitPress * 0.07;
      this.exitBtn.position.x = damp(this.exitBtn.position.x, 0.92 + this.exitOffsetX, 12, dt);
      this.exitBtn.position.y = damp(this.exitBtn.position.y, -0.92 + this.exitOffsetY, 12, dt);
    }

    let allDetached = true;
    for (const s of this.screws) {
      if (s.state === 'tight') { allDetached = false; }
      else if (s.state === 'unscrewing') {
        allDetached = false;
        s.timer += dt;
        s.group.rotation.z += 24 * dt;
        s.group.position.z += 2.6 * dt;
        if (s.timer >= 0.24) {
          s.group.getWorldPosition(this._v1);
          s.group.getWorldQuaternion(this._q1);
          this.cardGroup.remove(s.group);
          this.group.add(s.group);
          s.group.position.copy(this._v1);
          s.group.quaternion.copy(this._q1);
          s.state = 'loose';
          s.vel.set(Math.sign(s.corner.x) * (1.2 + Math.random() * 0.8), 2.1, 2.2 + Math.random() * 0.8);
          s.rotVel.set(8, 10, 12);
        }
      } else if (s.state === 'loose') {
        s.vel.y -= 14 * dt;
        s.group.position.addScaledVector(s.vel, dt);
        s.group.rotation.x += s.rotVel.x * dt;
        s.group.rotation.y += s.rotVel.y * dt;
        s.group.rotation.z += s.rotVel.z * dt;
        if (s.group.position.y < 0.16) {
          s.group.position.y = 0.16;
          s.vel.y = -s.vel.y * 0.36; s.vel.x *= 0.72; s.vel.z *= 0.72; s.rotVel.multiplyScalar(0.5);
          if (Math.abs(s.vel.y) < 0.25) s.state = 'settled';
        }
      }
    }

    if (this.cardState === 'mounted' && this.screwsRemoved >= 4 && allDetached) {
      this.cardState = 'falling';
      this.cardVel.set((Math.random() - 0.5) * 1.2, 0.8, 1.4);
      this.cardRotVel.set(2.8, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 2.2);
      this.ctx.sound.cardDrop();
    }

    if (this.cardState === 'falling') {
      this.cardVel.y -= 16 * dt;
      this.cardPos.addScaledVector(this.cardVel, dt);
      this.cardRot.x += this.cardRotVel.x * dt;
      this.cardRot.y += this.cardRotVel.y * dt;
      this.cardRot.z += this.cardRotVel.z * dt;
      this.cardGroup.position.copy(this.cardPos);
      this.cardGroup.rotation.copy(this.cardRot);
      if (this.cardPos.y <= 0.45) {
        this.cardState = 'shattered'; this.cardGroup.visible = false; this.switchUnlocked = true;
        this.ctx.sound.shatter(); this.ctx.addShake(0.26);
        this._v1.set(0, 0.55, 0.4);
        this.ctx.vfx.spawnBurst(this._v1, [0x111111, 0xffffff, 0xd97706, 0x9ca3af], { count: 42, speed: 5.8, size: 0.18, life: 1.4 });
        this.ctx.narrate('……好吧，假弹窗彻底报废了。下面那个绿色开关被你发现了。');
      }
    }

    if (this.switchUnlocked) {
      this.switchRingMat.opacity = damp(this.switchRingMat.opacity, 0.6, 6, dt);
      if (!this.ctx.reducedMotion) this.switchRing.scale.setScalar(1 + Math.sin(elapsed * 4.5) * 0.08);
      this.switchPress = damp(this.switchPress, 0, 12, dt);
      this.continueBtn.position.y = 0.4 - this.switchPress * 0.14;
    }

    if (this.winning && (this.winTimer += dt) >= 0.72) this.ctx.completeChapter();
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
  }
}
