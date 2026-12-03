import * as THREE from 'three';
import { makeButtonTexture } from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance } from '../utils.js';

export class Chapter2 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // Arena dimensions (cleanly fits both portrait mobile and landscape desktop)
    this.arenaW = 5.6;
    this.arenaH = 7.4;
    this.orbRadius = 0.36;

    // Button dimensions & state
    this.btnPos = new THREE.Vector3(0, 0.34, -1.25);
    this.btnW = 2.6;
    this.btnH = 0.64;
    this.btnD = 0.78;
    this.btnHp = 3;
    this.btnRecoilZ = 0;
    this.btnHitCooldown = 0;

    // Keyhole position
    this.keyholePos = new THREE.Vector3(0, 0.02, -2.55);

    // Orb physics
    this.orbPos = new THREE.Vector3(0, this.orbRadius, 2.25);
    this.orbVel = new THREE.Vector3(0, 0, 0);

    // Slingshot state
    this.dragging = false;
    this.pullPoint = new THREE.Vector3();
    this.lastTickBucket = 0;
    this.shotsFired = 0;
    this.hintShown = false;
    this.elapsedInChapter = 0;
    this.completing = false;
    this.completeTimer = 0;
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.btnHp = 3;
    this.btnRecoilZ = 0;
    this.btnHitCooldown = 0;
    this.orbPos.set(0, this.orbRadius, 2.25);
    this.orbVel.set(0, 0, 0);
    this.dragging = false;
    this.shotsFired = 0;
    this.hintShown = false;
    this.elapsedInChapter = 0;
    this.completing = false;
    this.completeTimer = 0;

    this._buildArena();
    this._buildKeyhole();
    this._buildGuardButton();
    this._buildOrb();
    this._buildAimVisuals();
    this._applyCamera(false);

    this.ctx.narrate('行吧，句号归你玩。反正前面挡着 [关闭页面]，你进不去。');
    this.ctx.showHint('向后拖动蓝色句号，松手弹射撞碎 [关闭页面]');
  }

  _buildArena() {
    const hw = this.arenaW / 2;
    const hh = this.arenaH / 2;
    const railH = 0.14;
    const railT = 0.08;
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      roughness: 0.6,
      metalness: 0.1,
    });

    const rails = [
      { w: this.arenaW + railT, d: railT, x: 0, z: -hh },
      { w: this.arenaW + railT, d: railT, x: 0, z: hh },
      { w: railT, d: this.arenaH, x: -hw, z: 0 },
      { w: railT, d: this.arenaH, x: hw, z: 0 },
    ];
    for (const r of rails) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(r.w, railH, r.d), railMat);
      mesh.position.set(r.x, railH / 2, r.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // Subtle paper floor border accent
    const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(this.arenaW, 0.01, this.arenaH));
    const borderMat = new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.16 });
    const borderLine = new THREE.LineSegments(borderGeo, borderMat);
    borderLine.position.y = 0.015;
    this.group.add(borderLine);
  }

  _buildKeyhole() {
    this.keyholeGroup = new THREE.Group();
    this.keyholeGroup.position.copy(this.keyholePos);

    // Outer cobalt glow ring
    const outerGeo = new THREE.RingGeometry(0.46, 0.58, 36);
    outerGeo.rotateX(-Math.PI / 2);
    this.keyholeRingMat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
    });
    this.keyholeRing = new THREE.Mesh(outerGeo, this.keyholeRingMat);
    this.keyholeGroup.add(this.keyholeRing);

    // Dark recessed keyhole socket (circle + trapezoid slot)
    const socketMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a8a,
      emissive: 0x2563eb,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    });
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 28), socketMat);
    head.position.set(0, 0.01, -0.06);
    this.keyholeGroup.add(head);

    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.34), socketMat);
    slot.position.set(0, 0.01, 0.16);
    this.keyholeGroup.add(slot);

    // Clickable hit target for exposed keyhole
    const hitGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.3, 18);
    this.keyholeHit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
    this.keyholeHit.position.y = 0.15;
    this.keyholeGroup.add(this.keyholeHit);

    this.group.add(this.keyholeGroup);
  }

  _buildGuardButton() {
    this.btnGroup = new THREE.Group();
    this.btnGroup.position.copy(this.btnPos);

    this.btnTextures = [
      makeButtonTexture({ label: '[ 关闭页面 ]', bg: '#ffffff', fg: '#111111', border: '#111111', cracks: 0 }),
      makeButtonTexture({ label: '[ 关闭页面 ]', bg: '#ffffff', fg: '#111111', border: '#111111', cracks: 1 }),
      makeButtonTexture({ label: '[ 关闭页面 ]', bg: '#fef2f2', fg: '#dc2626', border: '#dc2626', cracks: 2 }),
    ];

    this.btnTopMat = new THREE.MeshStandardMaterial({
      map: this.btnTextures[0],
      roughness: 0.42,
      metalness: 0.04,
    });
    this.btnSideMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.55,
    });
    this.btnFrontMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      roughness: 0.5,
    });

    const geo = new THREE.BoxGeometry(this.btnW, this.btnH, this.btnD);
    this.btnMesh = new THREE.Mesh(geo, [
      this.btnSideMat,
      this.btnSideMat,
      this.btnTopMat,
      this.btnSideMat,
      this.btnFrontMat,
      this.btnSideMat,
    ]);
    this.btnMesh.castShadow = true;
    this.btnMesh.receiveShadow = true;
    this.btnGroup.add(this.btnMesh);

    // 3 tiny HP indicator pips along front edge
    this.hpPips = [];
    for (let i = 0; i < 3; i++) {
      const pipMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0xdc2626,
        emissiveIntensity: 0.25,
        roughness: 0.35,
      });
      const pip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.08), pipMat);
      pip.position.set((i - 1) * 0.36, this.btnH / 2 + 0.04, this.btnD / 2 - 0.1);
      this.btnGroup.add(pip);
      this.hpPips.push(pip);
    }

    this.group.add(this.btnGroup);
  }

  _buildOrb() {
    this.orbGroup = new THREE.Group();
    const orbGeo = new THREE.SphereGeometry(this.orbRadius, 32, 24);
    this.orbMat = new THREE.MeshStandardMaterial({
      color: 0x172554,
      emissive: 0x2563eb,
      emissiveIntensity: 0.38,
      roughness: 0.2,
      metalness: 0.35,
    });
    this.orbMesh = new THREE.Mesh(orbGeo, this.orbMat);
    this.orbMesh.castShadow = true;
    this.orbMesh.receiveShadow = true;
    this.orbGroup.add(this.orbMesh);

    // Cobalt equatorial stripe so rolling rotation is clearly visible!
    const bandGeo = new THREE.TorusGeometry(this.orbRadius * 0.99, 0.032, 10, 32);
    const bandMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
    this.orbMesh.add(new THREE.Mesh(bandGeo, bandMat));

    // Ready-to-drag halo on floor
    const haloGeo = new THREE.RingGeometry(0.46, 0.56, 36);
    haloGeo.rotateX(-Math.PI / 2);
    this.orbHaloMat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.orbHalo = new THREE.Mesh(haloGeo, this.orbHaloMat);
    this.orbHalo.position.y = 0.02;
    this.group.add(this.orbHalo);

    this.orbGroup.position.copy(this.orbPos);
    this.group.add(this.orbGroup);
  }

  _buildAimVisuals() {
    this.aimGroup = new THREE.Group();
    this.aimGroup.visible = false;

    // 12 forward dotted trajectory dots
    this.aimDots = [];
    const dotGeo = new THREE.SphereGeometry(0.075, 12, 10);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        transparent: true,
        opacity: 0.9 - i * 0.06,
      });
      const dot = new THREE.Mesh(dotGeo, mat);
      this.aimGroup.add(dot);
      this.aimDots.push(dot);
    }

    // Pull-back elastic tether line
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.5 });
    this.pullLine = new THREE.Line(lineGeo, lineMat);
    this.aimGroup.add(this.pullLine);

    // Pull handle marker
    const handleGeo = new THREE.RingGeometry(0.14, 0.2, 24);
    handleGeo.rotateX(-Math.PI / 2);
    this.pullHandle = new THREE.Mesh(
      handleGeo,
      new THREE.MeshBasicMaterial({ color: 0x111111, side: THREE.DoubleSide })
    );
    this.aimGroup.add(this.pullHandle);

    this.group.add(this.aimGroup);
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, this.arenaW + 1.1, this.arenaH + 1.4, 1.12);
    const dir = new THREE.Vector3(0, 0.86, 0.51).normalize();
    this.ctx.setCameraTarget(
      dir.multiplyScalar(dist),
      new THREE.Vector3(0, 0, -0.1),
      instant
    );
  }

  onResize() {
    this._applyCamera(true);
  }

  _raycastGround(ndc) {
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, out) ? out : null;
  }

  onPointerDown(ev, ndc) {
    if (this.completing) return;
    const hit = this._raycastGround(ndc);
    if (!hit) return;

    // If guard button is already destroyed, clicking directly on keyhole also wins!
    if (this.btnHp <= 0) {
      this.raycaster.setFromCamera(ndc, this.ctx.camera);
      if (this.raycaster.intersectObject(this.keyholeHit, false).length > 0) {
        this.ctx.recordClick();
        this._triggerWin();
        return;
      }
    }

    // Generous pickup radius around orb (even larger when orb is nearly still)
    const distToOrb = Math.hypot(hit.x - this.orbPos.x, hit.z - this.orbPos.z);
    const pickupRadius = this.orbVel.length() < 0.8 ? 1.85 : 1.25;
    if (distToOrb <= pickupRadius) {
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
      const dist = Math.hypot(hit.x - this.orbPos.x, hit.z - this.orbPos.z);
      if (dist <= 1.2) {
        this.ctx.setCursor('grab');
      } else if (this.btnHp <= 0) {
        this.raycaster.setFromCamera(ndc, this.ctx.camera);
        this.ctx.setCursor(
          this.raycaster.intersectObject(this.keyholeHit, false).length > 0 ? 'pointer' : 'default'
        );
      } else {
        this.ctx.setCursor('default');
      }
      return;
    }

    this.pullPoint.copy(hit);
    this._updateAimLine();

    const pullLen = Math.min(2.6, Math.hypot(this.orbPos.x - hit.x, this.orbPos.z - hit.z));
    const bucket = Math.floor(pullLen * 3);
    if (bucket > this.lastTickBucket && bucket > 0) {
      this.ctx.sound.slingshotTick(pullLen / 2.6);
    }
    this.lastTickBucket = bucket;
  }

  onPointerUp() {
    if (!this.dragging || this.completing) return;
    this.dragging = false;
    this.aimGroup.visible = false;
    this.ctx.setCursor('default');

    const dx = this.orbPos.x - this.pullPoint.x;
    const dz = this.orbPos.z - this.pullPoint.z;
    const pullLen = Math.hypot(dx, dz);

    if (pullLen < 0.28) {
      this.ctx.showHint('按住句号向后拉一段距离再松手！');
      return;
    }

    this.ctx.recordClick();
    this.ctx.hideHint();
    const clampedPull = Math.min(pullLen, 2.6);
    const speed = clamp(clampedPull * 6.9, 4.2, 17.5);
    this.orbVel.set((dx / pullLen) * speed, 0, (dz / pullLen) * speed);
    this.shotsFired += 1;
    this.ctx.sound.slingshotLaunch();
    this.ctx.vfx.spawnRing(new THREE.Vector3(this.orbPos.x, 0.03, this.orbPos.z), 0x2563eb, {
      maxRadius: 0.9,
      duration: 0.32,
    });
  }

  _updateAimLine() {
    const dx = this.orbPos.x - this.pullPoint.x;
    const dz = this.orbPos.z - this.pullPoint.z;
    const len = Math.hypot(dx, dz);
    const maxPull = 2.6;
    const effLen = Math.min(len, maxPull);
    const dirX = len > 0.001 ? dx / len : 0;
    const dirZ = len > 0.001 ? dz / len : -1;

    // Update pull line
    const handleX = this.orbPos.x - dirX * effLen;
    const handleZ = this.orbPos.z - dirZ * effLen;
    const posAttr = this.pullLine.geometry.attributes.position;
    posAttr.setXYZ(0, this.orbPos.x, 0.08, this.orbPos.z);
    posAttr.setXYZ(1, handleX, 0.08, handleZ);
    posAttr.needsUpdate = true;
    this.pullHandle.position.set(handleX, 0.04, handleZ);

    // Simulate dotted forward trajectory with wall reflection
    const hw = this.arenaW / 2 - this.orbRadius;
    const hh = this.arenaH / 2 - this.orbRadius;
    let simX = this.orbPos.x;
    let simZ = this.orbPos.z;
    let vx = dirX;
    let vz = dirZ;
    const step = 0.24 + (effLen / maxPull) * 0.22;

    for (let i = 0; i < this.aimDots.length; i++) {
      simX += vx * step;
      simZ += vz * step;
      if (simX > hw) {
        simX = hw - (simX - hw);
        vx = -vx;
      } else if (simX < -hw) {
        simX = -hw - (simX + hw);
        vx = -vx;
      }
      if (simZ > hh) {
        simZ = hh - (simZ - hh);
        vz = -vz;
      } else if (simZ < -hh) {
        simZ = -hh - (simZ + hh);
        vz = -vz;
      }
      const dot = this.aimDots[i];
      dot.visible = effLen >= 0.22;
      dot.position.set(simX, 0.14, simZ);
      dot.scale.setScalar(1 - i * 0.045);
    }
  }

  _damageButton() {
    if (this.btnHitCooldown > 0 || this.btnHp <= 0) return;
    this.btnHitCooldown = 0.14;
    this.btnHp -= 1;
    this.btnRecoilZ = -0.32;

    // Hide corresponding HP pip
    if (this.hpPips[this.btnHp]) {
      this.hpPips[this.btnHp].visible = false;
    }

    if (this.btnHp === 2) {
      this.btnTopMat.map = this.btnTextures[1];
      this.btnTopMat.needsUpdate = true;
      this.ctx.sound.hitButton();
      this.ctx.addShake(0.14);
      this.ctx.vfx.spawnBurst(this.btnPos.clone(), [0x111111, 0xe5e7eb, 0x2563eb], {
        count: 14,
        speed: 4.0,
        size: 0.13,
      });
      this.ctx.narrate('哎哟！轻点砸！（还剩 2 下）');
    } else if (this.btnHp === 1) {
      this.btnTopMat.map = this.btnTextures[2];
      this.btnTopMat.needsUpdate = true;
      this.ctx.sound.hitButton();
      this.ctx.addShake(0.18);
      this.ctx.vfx.spawnBurst(this.btnPos.clone(), [0xdc2626, 0x111111, 0xffffff], {
        count: 18,
        speed: 4.6,
        size: 0.14,
      });
      this.ctx.narrate('喂，[关闭页面] 要碎了！！（还剩 1 下）');
    } else {
      // Shatter button into 3D voxel debris!
      this.btnGroup.visible = false;
      this.ctx.sound.shatter();
      this.ctx.addShake(0.28);
      this.ctx.vfx.spawnBurst(this.btnPos.clone(), [0x111111, 0xffffff, 0xdc2626, 0x2563eb], {
        count: 34,
        speed: 5.8,
        size: 0.18,
        life: 1.35,
      });
      this.ctx.vfx.spawnRing(this.keyholePos.clone(), 0x2563eb, { maxRadius: 1.5, duration: 0.55 });
      this.ctx.narrate('完了，按钮碎了……千万别滚进那个锁孔！');
      this.ctx.showHint('把句号弹进蓝色锁孔（或直接点击锁孔）');
    }
  }

  _triggerWin() {
    if (this.completing) return;
    this.completing = true;
    this.completeTimer = 0;
    this.dragging = false;
    this.aimGroup.visible = false;
    this.orbHalo.visible = false;
    this.ctx.hideHint();
    this.ctx.sound.keyholeUnlock();
    this.ctx.vfx.spawnRing(this.keyholePos.clone(), 0x2563eb, { maxRadius: 1.9, duration: 0.6 });
    this.ctx.vfx.spawnBurst(this.keyholePos.clone(), [0x2563eb, 0x60a5fa, 0x111111], {
      count: 22,
      speed: 4.2,
      size: 0.12,
    });
    this.ctx.narrate('咔哒。好吧，门被你撬开了。');
  }

  update(dt, elapsed) {
    this.elapsedInChapter += dt;
    if (this.btnHitCooldown > 0) this.btnHitCooldown = Math.max(0, this.btnHitCooldown - dt);

    // Keyhole ambient pulse
    const kPulse = this.btnHp <= 0 ? 1.15 + Math.sin(elapsed * 6) * 0.16 : 1 + Math.sin(elapsed * 3) * 0.06;
    if (!this.ctx.reducedMotion) {
      this.keyholeRing.scale.setScalar(kPulse);
    }
    this.keyholeRingMat.opacity = this.btnHp <= 0 ? 0.85 : 0.38;

    // Guard button recoil spring
    if (this.btnHp > 0) {
      this.btnRecoilZ = damp(this.btnRecoilZ, 0, 14, dt);
      this.btnGroup.position.set(this.btnPos.x, this.btnPos.y, this.btnPos.z + this.btnRecoilZ);
    }

    if (this.completing) {
      this.completeTimer += dt;
      // Pull orb straight into keyhole and drop it in
      this.orbPos.x = damp(this.orbPos.x, this.keyholePos.x, 12, dt);
      this.orbPos.z = damp(this.orbPos.z, this.keyholePos.z, 12, dt);
      this.orbPos.y = damp(this.orbPos.y, -0.18, 8, dt);
      this.orbGroup.position.copy(this.orbPos);
      this.orbGroup.scale.setScalar(Math.max(0.01, 1 - this.completeTimer * 1.1));
      if (this.completeTimer >= 0.85) {
        this.ctx.completeChapter();
      }
      return;
    }

    // Sub-stepped billiard physics (4 substeps prevents tunneling)
    const speed = this.orbVel.length();
    if (!this.dragging && speed > 0.001) {
      const substeps = 4;
      const subDt = dt / substeps;
      const hw = this.arenaW / 2 - this.orbRadius;
      const hh = this.arenaH / 2 - this.orbRadius;

      for (let s = 0; s < substeps; s++) {
        this.orbPos.x += this.orbVel.x * subDt;
        this.orbPos.z += this.orbVel.z * subDt;

        // Wall reflections
        let bounced = false;
        if (this.orbPos.x > hw) {
          this.orbPos.x = hw;
          this.orbVel.x = -Math.abs(this.orbVel.x) * 0.86;
          bounced = true;
        } else if (this.orbPos.x < -hw) {
          this.orbPos.x = -hw;
          this.orbVel.x = Math.abs(this.orbVel.x) * 0.86;
          bounced = true;
        }
        if (this.orbPos.z > hh) {
          this.orbPos.z = hh;
          this.orbVel.z = -Math.abs(this.orbVel.z) * 0.86;
          bounced = true;
        } else if (this.orbPos.z < -hh) {
          this.orbPos.z = -hh;
          this.orbVel.z = Math.abs(this.orbVel.z) * 0.86;
          bounced = true;
        }
        if (bounced) {
          this.ctx.sound.bounce();
          this.ctx.vfx.spawnBurst(this.orbPos.clone(), [0x2563eb, 0x9ca3af], {
            count: 5,
            speed: 2.2,
            size: 0.07,
            life: 0.45,
          });
        }

        // Guard button AABB vs Sphere collision
        if (this.btnHp > 0) {
          const halfW = this.btnW / 2;
          const halfD = this.btnD / 2;
          const closestX = clamp(this.orbPos.x, this.btnPos.x - halfW, this.btnPos.x + halfW);
          const closestZ = clamp(this.orbPos.z, this.btnPos.z - halfD, this.btnPos.z + halfD);
          const dx = this.orbPos.x - closestX;
          const dz = this.orbPos.z - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < this.orbRadius * this.orbRadius) {
            const dist = Math.sqrt(distSq) || 0.001;
            const nx = dx / dist;
            const nz = dz / dist;
            this.orbPos.x = closestX + nx * (this.orbRadius + 0.01);
            this.orbPos.z = closestZ + nz * (this.orbRadius + 0.01);

            const dot = this.orbVel.x * nx + this.orbVel.z * nz;
            if (dot < 0) {
              this.orbVel.x = (this.orbVel.x - 2 * dot * nx) * 0.82;
              this.orbVel.z = (this.orbVel.z - 2 * dot * nz) * 0.82;
            }
            this._damageButton();
          }
        }
      }

      // Rolling rotation
      this.orbMesh.rotation.z -= (this.orbVel.x * dt) / this.orbRadius;
      this.orbMesh.rotation.x += (this.orbVel.z * dt) / this.orbRadius;

      // Tabletop friction
      const friction = Math.pow(0.972, dt * 60);
      this.orbVel.multiplyScalar(friction);
      if (this.orbVel.length() < 0.14) {
        this.orbVel.set(0, 0, 0);
      }
    }

    // Magnetic pull into exposed keyhole
    if (this.btnHp <= 0 && !this.dragging) {
      const dx = this.keyholePos.x - this.orbPos.x;
      const dz = this.keyholePos.z - this.orbPos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.35 && d > 0.01) {
        this.orbVel.x += (dx / d) * 14 * dt;
        this.orbVel.z += (dz / d) * 14 * dt;
      }
      if (d < 0.56) {
        this._triggerWin();
        return;
      }
    }

    this.orbGroup.position.copy(this.orbPos);
    this.orbHalo.position.set(this.orbPos.x, 0.02, this.orbPos.z);
    const ready = !this.dragging && this.orbVel.length() < 0.6;
    this.orbHalo.visible = ready;
    if (ready && !this.ctx.reducedMotion) {
      this.orbHalo.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.12);
    }
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    for (const tex of this.btnTextures || []) {
      tex.dispose();
    }
    disposeObject3D(this.group);
  }
}
