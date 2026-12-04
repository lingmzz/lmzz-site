import * as THREE from 'three';
import { makeButtonTexture } from '../textures.js';
import { boxMat, clamp, damp, disposeObject3D, fitCameraDistance, makeBox, makeRing, matStd, setCamFromDir } from '../utils.js';

export class Chapter2 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.arenaW = 5.6;
    this.arenaH = 7.4;
    this.orbRadius = 0.36;
    this.btnPos = new THREE.Vector3(0, 0.34, -1.25);
    this.btnW = 2.6; this.btnH = 0.64; this.btnD = 0.78;
    this.keyholePos = new THREE.Vector3(0, 0.02, -2.55);
    this.orbPos = new THREE.Vector3(0, this.orbRadius, 2.25);
    this.orbVel = new THREE.Vector3();
    this.pullPoint = new THREE.Vector3();
    this._v1 = new THREE.Vector3();
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.btnHp = 3; this.btnRecoilZ = 0; this.btnHitCooldown = 0;
    this.orbPos.set(0, this.orbRadius, 2.25);
    this.orbVel.set(0, 0, 0);
    this.dragging = false; this.lastTickBucket = 0;
    this.completing = false; this.completeTimer = 0;

    this._buildArena();
    this._buildKeyhole();
    this._buildGuardButton();
    this._buildOrb();
    this._buildAimVisuals();
    this._applyCamera(false);
    this.ctx.narrate('行吧，句号归你玩。反正前面挡着 [关闭页面]，你进不去。');
  }

  _buildArena() {
    const hw = this.arenaW / 2, hh = this.arenaH / 2, railT = 0.08;
    const railMat = matStd(0xd1d5db, { roughness: 0.6, metalness: 0.1 });
    for (const [w, d, x, z] of [
      [this.arenaW + railT, railT, 0, -hh], [this.arenaW + railT, railT, 0, hh],
      [railT, this.arenaH, -hw, 0], [railT, this.arenaH, hw, 0]
    ]) this.group.add(makeBox(w, 0.14, d, railMat, { pos: [x, 0.07, z] }));

    const border = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(this.arenaW, 0.01, this.arenaH)),
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.16 })
    );
    border.position.y = 0.015;
    this.group.add(border);
  }

  _buildKeyhole() {
    this.keyholeGroup = new THREE.Group();
    this.keyholeGroup.position.copy(this.keyholePos);
    const ring = makeRing(0.46, 0.58, 0x2563eb, { opacity: 0.5 });
    this.keyholeRing = ring.mesh; this.keyholeRingMat = ring.mat;
    this.keyholeGroup.add(ring.mesh);

    const sockMat = matStd(0x1e3a8a, { emissive: 0x2563eb, emissiveIntensity: 0.65, roughness: 0.3 });
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 28), sockMat);
    head.position.set(0, 0.01, -0.06);
    this.keyholeGroup.add(head, makeBox(0.18, 0.04, 0.34, sockMat, { pos: [0, 0.01, 0.16], cast: false, recv: false }));

    this.keyholeHit = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.3, 18), new THREE.MeshBasicMaterial({ visible: false }));
    this.keyholeHit.position.y = 0.15;
    this.keyholeGroup.add(this.keyholeHit);
    this.group.add(this.keyholeGroup);
  }

  _buildGuardButton() {
    this.btnGroup = new THREE.Group();
    this.btnGroup.position.copy(this.btnPos);
    this.btnTextures = [
      makeButtonTexture({ label: '[ 关闭页面 ]', cracks: 0 }),
      makeButtonTexture({ label: '[ 关闭页面 ]', cracks: 1 }),
      makeButtonTexture({ label: '[ 关闭页面 ]', bg: '#fef2f2', fg: '#dc2626', border: '#dc2626', cracks: 2 })
    ];
    this.btnTopMat = matStd(undefined, { map: this.btnTextures[0], roughness: 0.42, metalness: 0.04 });
    this.btnMesh = makeBox(this.btnW, this.btnH, this.btnD, boxMat(this.btnTopMat, matStd(0x18181b, { roughness: 0.55 }), matStd(0x27272a, { roughness: 0.5 })));
    this.btnGroup.add(this.btnMesh);

    const pipMat = matStd(0xdc2626, { emissive: 0xdc2626, emissiveIntensity: 0.25, roughness: 0.35 });
    this.hpPips = [-1, 0, 1].map((i) => {
      const pip = makeBox(0.24, 0.07, 0.08, pipMat, { pos: [i * 0.36, this.btnH / 2 + 0.04, this.btnD / 2 - 0.1], cast: false, recv: false });
      this.btnGroup.add(pip);
      return pip;
    });
    this.group.add(this.btnGroup);
  }

  _buildOrb() {
    this.orbGroup = new THREE.Group();
    this.orbMesh = new THREE.Mesh(
      new THREE.SphereGeometry(this.orbRadius, 32, 24),
      matStd(0x172554, { emissive: 0x2563eb, emissiveIntensity: 0.38, roughness: 0.2, metalness: 0.35 })
    );
    this.orbMesh.castShadow = this.orbMesh.receiveShadow = true;
    this.orbMesh.add(new THREE.Mesh(new THREE.TorusGeometry(this.orbRadius * 0.99, 0.032, 10, 32), new THREE.MeshBasicMaterial({ color: 0x60a5fa })));
    this.orbGroup.add(this.orbMesh);
    this.orbGroup.position.copy(this.orbPos);

    const halo = makeRing(0.46, 0.56, 0x2563eb, { opacity: 0.45, depthWrite: false });
    halo.mesh.position.y = 0.02;
    this.orbHalo = halo.mesh;
    this.group.add(this.orbHalo, this.orbGroup);
  }

  _buildAimVisuals() {
    this.aimGroup = new THREE.Group();
    this.aimGroup.visible = false;
    const dotGeo = new THREE.SphereGeometry(0.075, 12, 10);
    this.aimDots = Array.from({ length: 12 }, (_, i) => {
      const dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.9 - i * 0.06 }));
      this.aimGroup.add(dot);
      return dot;
    });
    this.pullLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.5 })
    );
    this.pullHandle = makeRing(0.14, 0.2, 0x111111, { opacity: 1, segs: 24 }).mesh;
    this.aimGroup.add(this.pullLine, this.pullHandle);
    this.group.add(this.aimGroup);
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, this.arenaW + 1.1, this.arenaH + 1.4, 1.12);
    setCamFromDir(this.ctx, dist, 0, 0.86, 0.51, 0, 0, -0.1, instant);
  }

  onResize() { this._applyCamera(true); }

  _raycastGround(ndc) {
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    return this.raycaster.ray.intersectPlane(this.groundPlane, this._v1) ? this._v1 : null;
  }

  onPointerDown(ev, ndc) {
    if (this.completing) return;
    const hit = this._raycastGround(ndc);
    if (!hit) return;

    if (this.btnHp <= 0 && this.raycaster.intersectObject(this.keyholeHit, false).length > 0) {
      this.ctx.recordClick();
      this._triggerWin();
      return;
    }

    const distToOrb = Math.hypot(hit.x - this.orbPos.x, hit.z - this.orbPos.z);
    if (distToOrb <= (this.orbVel.length() < 0.8 ? 1.85 : 1.25)) {
      this.dragging = true;
      this.orbVel.set(0, 0, 0);
      this.pullPoint.copy(hit);
      this.lastTickBucket = 0;
      this.aimGroup.visible = true;
      this.ctx.setCursor('grabbing');
      this.ctx.sound.pickup();
      this._updateAimLine();
    }
  }

  onPointerMove(ev, ndc) {
    if (this.completing) return;
    const hit = this._raycastGround(ndc);
    if (!hit) return;

    if (!this.dragging) {
      const nearOrb = Math.hypot(hit.x - this.orbPos.x, hit.z - this.orbPos.z) <= 1.2;
      const overKey = this.btnHp <= 0 && this.raycaster.intersectObject(this.keyholeHit, false).length > 0;
      this.ctx.setCursor(nearOrb ? 'grab' : overKey ? 'pointer' : 'default');
      return;
    }

    this.pullPoint.copy(hit);
    this._updateAimLine();
    const pullLen = Math.min(2.6, Math.hypot(this.orbPos.x - hit.x, this.orbPos.z - hit.z));
    const bucket = Math.floor(pullLen * 3);
    if (bucket > this.lastTickBucket && bucket > 0) this.ctx.sound.slingshotTick(pullLen / 2.6);
    this.lastTickBucket = bucket;
  }

  onPointerUp() {
    if (!this.dragging || this.completing) return;
    this.dragging = false;
    this.aimGroup.visible = false;
    this.ctx.setCursor('default');

    const dx = this.orbPos.x - this.pullPoint.x, dz = this.orbPos.z - this.pullPoint.z;
    const pullLen = Math.hypot(dx, dz);
    if (pullLen < 0.28) return;

    this.ctx.recordClick();
    const spd = clamp(Math.min(pullLen, 2.6) * 6.9, 4.2, 17.5);
    this.orbVel.set((dx / pullLen) * spd, 0, (dz / pullLen) * spd);
    this.ctx.sound.slingshotLaunch();
    this._v1.set(this.orbPos.x, 0.03, this.orbPos.z);
    this.ctx.vfx.spawnRing(this._v1, 0x2563eb, { maxRadius: 0.9, duration: 0.32 });
  }

  _updateAimLine() {
    const dx = this.orbPos.x - this.pullPoint.x, dz = this.orbPos.z - this.pullPoint.z;
    const len = Math.hypot(dx, dz), effLen = Math.min(len, 2.6);
    const dirX = len > 0.001 ? dx / len : 0, dirZ = len > 0.001 ? dz / len : -1;
    const hx = this.orbPos.x - dirX * effLen, hz = this.orbPos.z - dirZ * effLen;

    const posAttr = this.pullLine.geometry.attributes.position;
    posAttr.setXYZ(0, this.orbPos.x, 0.08, this.orbPos.z);
    posAttr.setXYZ(1, hx, 0.08, hz);
    posAttr.needsUpdate = true;
    this.pullHandle.position.set(hx, 0.04, hz);

    const hw = this.arenaW / 2 - this.orbRadius, hh = this.arenaH / 2 - this.orbRadius;
    let sx = this.orbPos.x, sz = this.orbPos.z, vx = dirX, vz = dirZ;
    const step = 0.24 + (effLen / 2.6) * 0.22;
    for (let i = 0; i < this.aimDots.length; i++) {
      sx += vx * step; sz += vz * step;
      if (sx > hw) { sx = 2 * hw - sx; vx = -vx; } else if (sx < -hw) { sx = -2 * hw - sx; vx = -vx; }
      if (sz > hh) { sz = 2 * hh - sz; vz = -vz; } else if (sz < -hh) { sz = -2 * hh - sz; vz = -vz; }
      const dot = this.aimDots[i];
      dot.visible = effLen >= 0.22;
      dot.position.set(sx, 0.14, sz);
      dot.scale.setScalar(1 - i * 0.045);
    }
  }

  _damageButton() {
    if (this.btnHitCooldown > 0 || this.btnHp <= 0) return;
    this.btnHitCooldown = 0.14;
    this.btnHp -= 1;
    this.btnRecoilZ = -0.32;
    if (this.hpPips[this.btnHp]) this.hpPips[this.btnHp].visible = false;

    if (this.btnHp === 2) {
      this.btnTopMat.map = this.btnTextures[1]; this.btnTopMat.needsUpdate = true;
      this.ctx.sound.hitButton(); this.ctx.addShake(0.14);
      this.ctx.vfx.spawnBurst(this.btnPos, [0x111111, 0xe5e7eb, 0x2563eb], { count: 14, speed: 4.0, size: 0.13 });
      this.ctx.narrate('哎哟！轻点砸！（还剩 2 下）');
    } else if (this.btnHp === 1) {
      this.btnTopMat.map = this.btnTextures[2]; this.btnTopMat.needsUpdate = true;
      this.ctx.sound.hitButton(); this.ctx.addShake(0.18);
      this.ctx.vfx.spawnBurst(this.btnPos, [0xdc2626, 0x111111, 0xffffff], { count: 18, speed: 4.6, size: 0.14 });
      this.ctx.narrate('喂，[关闭页面] 要碎了！！（还剩 1 下）');
    } else {
      this.btnGroup.visible = false;
      this.ctx.sound.shatter(); this.ctx.addShake(0.28);
      this.ctx.vfx.spawnBurst(this.btnPos, [0x111111, 0xffffff, 0xdc2626, 0x2563eb], { count: 34, speed: 5.8, size: 0.18, life: 1.35 });
      this.ctx.vfx.spawnRing(this.keyholePos, 0x2563eb, { maxRadius: 1.5, duration: 0.55 });
      this.ctx.narrate('完了，按钮碎了……千万别滚进那个锁孔！');
    }
  }

  _triggerWin() {
    if (this.completing) return;
    this.completing = true; this.completeTimer = 0; this.dragging = false;
    this.aimGroup.visible = this.orbHalo.visible = false;
    this.ctx.sound.keyholeUnlock();
    this.ctx.vfx.spawnRing(this.keyholePos, 0x2563eb, { maxRadius: 1.9, duration: 0.6 });
    this.ctx.vfx.spawnBurst(this.keyholePos, [0x2563eb, 0x60a5fa, 0x111111], { count: 22, speed: 4.2, size: 0.12 });
    this.ctx.narrate('咔哒。好吧，门被你撬开了。');
  }

  update(dt, elapsed) {
    if (this.btnHitCooldown > 0) this.btnHitCooldown = Math.max(0, this.btnHitCooldown - dt);

    if (!this.ctx.reducedMotion) {
      this.keyholeRing.scale.setScalar(this.btnHp <= 0 ? 1.15 + Math.sin(elapsed * 6) * 0.16 : 1 + Math.sin(elapsed * 3) * 0.06);
    }
    this.keyholeRingMat.opacity = this.btnHp <= 0 ? 0.85 : 0.38;

    if (this.btnHp > 0) {
      this.btnRecoilZ = damp(this.btnRecoilZ, 0, 14, dt);
      this.btnGroup.position.set(this.btnPos.x, this.btnPos.y, this.btnPos.z + this.btnRecoilZ);
    }

    if (this.completing) {
      this.completeTimer += dt;
      this.orbPos.x = damp(this.orbPos.x, this.keyholePos.x, 12, dt);
      this.orbPos.z = damp(this.orbPos.z, this.keyholePos.z, 12, dt);
      this.orbPos.y = damp(this.orbPos.y, -0.18, 8, dt);
      this.orbGroup.position.copy(this.orbPos);
      this.orbGroup.scale.setScalar(Math.max(0.01, 1 - this.completeTimer * 1.1));
      if (this.completeTimer >= 0.85) this.ctx.completeChapter();
      return;
    }

    if (!this.dragging && this.orbVel.length() > 0.001) {
      const subDt = dt / 4, hw = this.arenaW / 2 - this.orbRadius, hh = this.arenaH / 2 - this.orbRadius;
      for (let s = 0; s < 4; s++) {
        this.orbPos.x += this.orbVel.x * subDt;
        this.orbPos.z += this.orbVel.z * subDt;
        let bounced = false;
        if (this.orbPos.x > hw) { this.orbPos.x = hw; this.orbVel.x = -Math.abs(this.orbVel.x) * 0.86; bounced = true; }
        else if (this.orbPos.x < -hw) { this.orbPos.x = -hw; this.orbVel.x = Math.abs(this.orbVel.x) * 0.86; bounced = true; }
        if (this.orbPos.z > hh) { this.orbPos.z = hh; this.orbVel.z = -Math.abs(this.orbVel.z) * 0.86; bounced = true; }
        else if (this.orbPos.z < -hh) { this.orbPos.z = -hh; this.orbVel.z = Math.abs(this.orbVel.z) * 0.86; bounced = true; }
        if (bounced) {
          this.ctx.sound.bounce();
          this.ctx.vfx.spawnBurst(this.orbPos, [0x2563eb, 0x9ca3af], { count: 5, speed: 2.2, size: 0.07, life: 0.45 });
        }

        if (this.btnHp > 0) {
          const cx = clamp(this.orbPos.x, this.btnPos.x - this.btnW / 2, this.btnPos.x + this.btnW / 2);
          const cz = clamp(this.orbPos.z, this.btnPos.z - this.btnD / 2, this.btnPos.z + this.btnD / 2);
          const dx = this.orbPos.x - cx, dz = this.orbPos.z - cz, dSq = dx * dx + dz * dz;
          if (dSq < this.orbRadius * this.orbRadius) {
            const dist = Math.sqrt(dSq) || 0.001, nx = dx / dist, nz = dz / dist;
            this.orbPos.x = cx + nx * (this.orbRadius + 0.01);
            this.orbPos.z = cz + nz * (this.orbRadius + 0.01);
            const dot = this.orbVel.x * nx + this.orbVel.z * nz;
            if (dot < 0) {
              this.orbVel.x = (this.orbVel.x - 2 * dot * nx) * 0.82;
              this.orbVel.z = (this.orbVel.z - 2 * dot * nz) * 0.82;
            }
            this._damageButton();
          }
        }
      }
      this.orbMesh.rotation.z -= (this.orbVel.x * dt) / this.orbRadius;
      this.orbMesh.rotation.x += (this.orbVel.z * dt) / this.orbRadius;
      this.orbVel.multiplyScalar(Math.pow(0.972, dt * 60));
      if (this.orbVel.length() < 0.14) this.orbVel.set(0, 0, 0);
    }

    if (this.btnHp <= 0 && !this.dragging) {
      const dx = this.keyholePos.x - this.orbPos.x, dz = this.keyholePos.z - this.orbPos.z, d = Math.hypot(dx, dz);
      if (d < 1.35 && d > 0.01) { this.orbVel.x += (dx / d) * 14 * dt; this.orbVel.z += (dz / d) * 14 * dt; }
      if (d < 0.56) { this._triggerWin(); return; }
    }

    this.orbGroup.position.copy(this.orbPos);
    this.orbHalo.position.set(this.orbPos.x, 0.02, this.orbPos.z);
    const ready = !this.dragging && this.orbVel.length() < 0.6;
    this.orbHalo.visible = ready;
    if (ready && !this.ctx.reducedMotion) this.orbHalo.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.12);
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    for (const tex of this.btnTextures || []) tex.dispose();
    disposeObject3D(this.group);
  }
}
