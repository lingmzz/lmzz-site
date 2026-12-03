import * as THREE from 'three';
import { makeButtonTexture, makeCrashDialogTexture } from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance } from '../utils.js';

export class Chapter4 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();

    this.cardState = 'slamming'; // 'slamming' | 'mounted' | 'falling' | 'shattered'
    this.cardPos = new THREE.Vector3(0, 6.2, 0.25);
    this.cardVel = new THREE.Vector3(0, 0, 0);
    this.cardRot = new THREE.Euler(-0.34, 0, 0);
    this.cardRotVel = new THREE.Vector3(0, 0, 0);

    this.screws = [];
    this.screwsRemoved = 0;

    this.waitPress = 0;
    this.exitOffsetX = 0;
    this.exitOffsetY = 0;
    this.exitDodgeSide = 1;
    this.switchPress = 0;
    this.switchUnlocked = false;
    this.winning = false;
    this.winTimer = 0;
    this.elapsed = 0;
    this.hintShown = false;
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.cardState = 'slamming';
    this.cardPos.set(0, 4.6, 0.2);
    this.cardVel.set(0, -14, 0);
    this.cardRot.set(-0.28, 0, 0);
    this.cardRotVel.set(0, 0, 0);
    this.screws = [];
    this.screwsRemoved = 0;
    this.waitPress = 0;
    this.exitOffsetX = 0;
    this.exitOffsetY = 0;
    this.exitDodgeSide = 1;
    this.switchPress = 0;
    this.switchUnlocked = false;
    this.winning = false;
    this.winTimer = 0;
    this.elapsed = 0;
    this.hintShown = false;

    this._buildHiddenSwitch();
    this._buildCrashCard();
    this._applyCamera(false);

    this.ctx.narrate('警告：既然你不走，我就假装卡死。');
    this.ctx.hideHint();
  }

  _buildHiddenSwitch() {
    this.switchGroup = new THREE.Group();
    this.switchGroup.position.set(0, 0, -0.1);

    // Architectural white plinth resting on the floor
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(2.85, 0.22, 1.3),
      new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.55 })
    );
    plinth.position.y = 0.11;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.switchGroup.add(plinth);

    // Bright emerald 3D [ 继续 ] switch
    const switchTex = makeButtonTexture({
      label: '[ 继续 ]',
      bg: '#059669',
      fg: '#ffffff',
      border: '#047857',
      fontSize: 82,
    });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4 });
    const topMat = new THREE.MeshStandardMaterial({
      map: switchTex,
      emissive: 0x059669,
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });
    this.continueBtn = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.36, 0.92), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    this.continueBtn.position.y = 0.4;
    this.continueBtn.castShadow = true;
    this.switchGroup.add(this.continueBtn);

    // Subtle emerald glow ring around plinth
    const ringGeo = new THREE.RingGeometry(1.55, 1.68, 40);
    ringGeo.rotateX(-Math.PI / 2);
    this.switchRingMat = new THREE.MeshBasicMaterial({
      color: 0x059669,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    this.switchRing = new THREE.Mesh(ringGeo, this.switchRingMat);
    this.switchRing.position.y = 0.02;
    this.switchGroup.add(this.switchRing);

    this.group.add(this.switchGroup);
  }

  _buildCrashCard() {
    this.cardGroup = new THREE.Group();
    this.cardGroup.position.copy(this.cardPos);
    this.cardGroup.rotation.copy(this.cardRot);

    const w = 5.0;
    const h = 3.12;
    const d = 0.24;

    const faceTex = makeCrashDialogTexture();
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      roughness: 0.55,
      metalness: 0.12,
    });
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.42,
      metalness: 0.02,
    });

    const cardMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [
      sideMat,
      sideMat,
      sideMat,
      sideMat,
      faceMat,
      sideMat,
    ]);
    cardMesh.castShadow = true;
    cardMesh.receiveShadow = true;
    this.cardGroup.add(cardMesh);

    // Fake [ 等待 ] 3D button
    const waitTex = makeButtonTexture({
      label: '[ 等待 ]',
      bg: '#ffffff',
      fg: '#111111',
      border: '#111111',
      width: 512,
      height: 192,
      fontSize: 66,
    });
    const waitSide = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.5 });
    const waitFace = new THREE.MeshStandardMaterial({ map: waitTex, roughness: 0.4 });
    this.waitBtn = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.56, 0.16), [
      waitSide,
      waitSide,
      waitSide,
      waitSide,
      waitFace,
      waitSide,
    ]);
    this.waitBtn.position.set(-0.92, -0.92, d / 2 + 0.08);
    this.waitBtn.castShadow = true;
    this.cardGroup.add(this.waitBtn);

    // Fake [ 退出 ] 3D button (dodges sideways!)
    const exitTex = makeButtonTexture({
      label: '[ 退出 ]',
      bg: '#111111',
      fg: '#ffffff',
      border: '#111111',
      width: 512,
      height: 192,
      fontSize: 66,
    });
    const exitSide = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.5 });
    const exitFace = new THREE.MeshStandardMaterial({ map: exitTex, roughness: 0.4 });
    this.exitBtn = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.56, 0.16), [
      exitSide,
      exitSide,
      exitSide,
      exitSide,
      exitFace,
      exitSide,
    ]);
    this.exitBtn.position.set(0.92, -0.92, d / 2 + 0.08);
    this.exitBtn.castShadow = true;
    this.cardGroup.add(this.exitBtn);

    // 4 metallic 3D hexagonal screws on the 4 corners!
    const corners = [
      { x: -2.18, y: 1.24 },
      { x: 2.18, y: 1.24 },
      { x: -2.18, y: -1.24 },
      { x: 2.18, y: -1.24 },
    ];

    corners.forEach((c, idx) => {
      const screwGroup = new THREE.Group();
      screwGroup.position.set(c.x, c.y, d / 2 + 0.02);

      // Washer ring
      const washerMat = new THREE.MeshStandardMaterial({
        color: 0x52525b,
        roughness: 0.35,
        metalness: 0.78,
      });
      const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 24), washerMat);
      washer.rotation.x = Math.PI / 2;
      screwGroup.add(washer);

      // Hex bolt head
      const boltMat = new THREE.MeshStandardMaterial({
        color: 0xd4d4d8,
        roughness: 0.25,
        metalness: 0.85,
      });
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 6), boltMat);
      head.rotation.x = Math.PI / 2;
      head.position.z = 0.08;
      head.castShadow = true;
      screwGroup.add(head);

      // Slotted cross groove on top of hex head
      const slotMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });
      const slotA = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.03), slotMat);
      slotA.position.z = 0.15;
      const slotB = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.03), slotMat);
      slotB.position.z = 0.15;
      screwGroup.add(slotA, slotB);

      // Threaded shaft (becomes visible as screw spins outward!)
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.34, 12), washerMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = -0.14;
      screwGroup.add(shaft);

      // Subtle amber/cobalt target ring so player notices the screws
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xd97706,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      });
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.32, 24), haloMat);
      halo.position.z = 0.03;
      screwGroup.add(halo);

      // Generous invisible hitbox for mobile taps
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.54, 14, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.z = 0.1;
      screwGroup.add(hitMesh);

      this.cardGroup.add(screwGroup);
      this.screws.push({
        id: idx,
        corner: c,
        group: screwGroup,
        hitMesh,
        halo,
        haloMat,
        state: 'tight', // 'tight' | 'unscrewing' | 'loose' | 'settled'
        timer: 0,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
      });
    });

    this.group.add(this.cardGroup);
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 6.8, 5.4, 1.26);
    const lookAt = new THREE.Vector3(0, 1.55, 0.15);
    const dir = new THREE.Vector3(0, 0.36, 0.93).normalize();
    this.ctx.setCameraTarget(
      lookAt.clone().add(dir.multiplyScalar(dist)),
      lookAt,
      instant
    );
  }

  onResize() {
    this._applyCamera(true);
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    // Highlight screws on hover
    let hoverSomething = false;
    if (this.cardState === 'mounted') {
      for (const s of this.screws) {
        if (s.state !== 'tight') continue;
        const hit = this.raycaster.intersectObject(s.hitMesh, false).length > 0;
        s.haloMat.color.setHex(hit ? 0x2563eb : 0xd97706);
        s.haloMat.opacity = hit ? 0.85 : 0.35;
        if (hit) hoverSomething = true;
      }
      if (
        !hoverSomething &&
        (this.raycaster.intersectObject(this.waitBtn, false).length > 0 ||
          this.raycaster.intersectObject(this.exitBtn, false).length > 0)
      ) {
        hoverSomething = true;
      }
    } else if (this.switchUnlocked) {
      if (this.raycaster.intersectObject(this.continueBtn, false).length > 0) {
        hoverSomething = true;
      }
    }
    this.ctx.setCursor(hoverSomething ? 'pointer' : 'default');
  }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.ctx.recordClick();
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    // If switch is exposed, check clicking [ 继续 ]
    if (this.switchUnlocked) {
      if (this.raycaster.intersectObject(this.continueBtn, false).length > 0) {
        this._pressContinueSwitch();
        return;
      }
      this.ctx.sound.tap();
      return;
    }

    if (this.cardState !== 'mounted') return;

    // 1. Check the 4 metallic corner screws first
    for (const s of this.screws) {
      if (s.state !== 'tight') continue;
      if (this.raycaster.intersectObject(s.hitMesh, false).length > 0) {
        this._unscrew(s);
        return;
      }
    }

    // 2. Check fake [ 等待 ] button
    if (this.raycaster.intersectObject(this.waitBtn, false).length > 0) {
      this.waitPress = 1;
      this.ctx.sound.deny();
      this.ctx.narrate('正在等待……预计耗时：一万年。');
      return;
    }

    // 3. Check fake [ 退出 ] button (dodges up/right without overlapping [ 等待 ])
    if (this.raycaster.intersectObject(this.exitBtn, false).length > 0) {
      this.exitDodgeSide = this.exitDodgeSide === 1 ? -1 : 1;
      this.exitOffsetX = this.exitDodgeSide === -1 ? 0.36 : 0;
      this.exitOffsetY = this.exitDodgeSide === -1 ? 0.56 : 0;
      this.ctx.sound.deny();
      this.ctx.narrate('假的，[退出] 键根本没接电线。');
      return;
    }

    this.ctx.sound.tap();
  }

  onPointerUp() {}

  _unscrew(screw) {
    screw.state = 'unscrewing';
    screw.timer = 0;
    screw.halo.visible = false;
    this.screwsRemoved += 1;
    this.ctx.hideHint();
    this.ctx.sound.screwTurn();
    this.ctx.addShake(0.06);

    const worldPos = new THREE.Vector3();
    screw.group.getWorldPosition(worldPos);
    this.ctx.vfx.spawnBurst(worldPos, [0xd97706, 0x9ca3af, 0x111111], {
      count: 8,
      speed: 2.6,
      size: 0.06,
      life: 0.55,
    });

    if (this.screwsRemoved === 1) {
      this.ctx.narrate('喂，你在拧我弹窗的螺丝干嘛？！（1/4）');
    } else if (this.screwsRemoved === 2) {
      this.ctx.narrate('住手！弹窗已经开始松动了！（2/4）');
    } else if (this.screwsRemoved === 3) {
      this.ctx.narrate('只剩最后一颗螺丝了，求你别拧！！（3/4）');
    } else {
      this.ctx.narrate('完了，四颗螺丝全没了——');
    }
  }

  _startCardCollapse() {
    this.cardState = 'falling';
    this.cardVel.set((Math.random() - 0.5) * 1.2, 0.8, 1.4);
    this.cardRotVel.set(2.8, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 2.2);
    this.ctx.sound.cardDrop();
  }

  _pressContinueSwitch() {
    this.winning = true;
    this.winTimer = 0;
    this.switchPress = 1;
    this.ctx.sound.switchClick();
    this.ctx.vfx.spawnRing(new THREE.Vector3(0, 0.04, -0.1), 0x059669, {
      maxRadius: 2.0,
      duration: 0.55,
    });
    this.ctx.vfx.spawnBurst(new THREE.Vector3(0, 0.45, -0.1), [0x059669, 0x34d399, 0xffffff], {
      count: 24,
      speed: 4.5,
      size: 0.12,
    });
    this.ctx.narrate('真拆掉了……那你别怪我不客气了！');
  }

  update(dt, elapsed) {
    this.elapsed += dt;

    // Gentle hint if player hasn't discovered the screws after 6s
    if (!this.hintShown && this.cardState === 'mounted' && this.screwsRemoved === 0 && this.elapsed > 6.0) {
      this.hintShown = true;
      this.ctx.showHint('提示：点一点弹窗四个角的金属螺丝');
    }

    // Intro slam animation
    if (this.cardState === 'slamming') {
      this.cardVel.y -= 28 * dt;
      this.cardPos.y += this.cardVel.y * dt;
      if (this.cardPos.y <= 1.62) {
        this.cardPos.y = 1.62;
        this.cardState = 'mounted';
        this.ctx.sound.cardDrop();
        this.ctx.addShake(0.18);
        this.ctx.vfx.spawnRing(new THREE.Vector3(0, 0.03, 0.2), 0x111111, {
          maxRadius: 2.4,
          duration: 0.45,
        });
      }
      this.cardGroup.position.copy(this.cardPos);
    }

    // Mounted state: sag card slightly based on remaining screws
    if (this.cardState === 'mounted') {
      let tiltZ = 0;
      let tiltX = -0.28;
      for (const s of this.screws) {
        if (s.state !== 'tight') {
          tiltZ -= Math.sign(s.corner.x) * 0.045;
          tiltX += s.corner.y > 0 ? 0.05 : -0.025;
        }
      }
      this.cardRot.z = damp(this.cardRot.z, tiltZ, 8, dt);
      this.cardRot.x = damp(this.cardRot.x, tiltX, 8, dt);
      this.cardGroup.rotation.copy(this.cardRot);

      // Pulse remaining screw halos subtly
      if (!this.ctx.reducedMotion) {
        const p = 1 + Math.sin(elapsed * 4.5) * 0.1;
        for (const s of this.screws) {
          if (s.state === 'tight') s.halo.scale.setScalar(p);
        }
      }

      // Fake buttons spring recovery
      this.waitPress = damp(this.waitPress, 0, 14, dt);
      this.waitBtn.position.z = 0.2 + this.waitPress * -0.07;
      this.exitBtn.position.x = damp(this.exitBtn.position.x, 0.92 + this.exitOffsetX, 12, dt);
      this.exitBtn.position.y = damp(this.exitBtn.position.y, -0.92 + (this.exitOffsetY || 0), 12, dt);
    }

    // Update each screw animation
    let allDetached = true;
    for (const s of this.screws) {
      if (s.state === 'tight') {
        allDetached = false;
      } else if (s.state === 'unscrewing') {
        allDetached = false;
        s.timer += dt;
        s.group.rotation.z += 24 * dt;
        s.group.position.z += 2.6 * dt;
        if (s.timer >= 0.24) {
          // Detach screw from card into world space so it falls & bounces on floor!
          const worldPos = new THREE.Vector3();
          const worldQuat = new THREE.Quaternion();
          s.group.getWorldPosition(worldPos);
          s.group.getWorldQuaternion(worldQuat);
          this.cardGroup.remove(s.group);
          this.group.add(s.group);
          s.group.position.copy(worldPos);
          s.group.quaternion.copy(worldQuat);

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
          s.vel.y = -s.vel.y * 0.36;
          s.vel.x *= 0.72;
          s.vel.z *= 0.72;
          s.rotVel.multiplyScalar(0.5);
          if (Math.abs(s.vel.y) < 0.25) {
            s.state = 'settled';
          }
        }
      }
    }

    // Trigger card collapse right after all 4 screws pop off!
    if (this.cardState === 'mounted' && this.screwsRemoved >= 4 && allDetached) {
      this._startCardCollapse();
    }

    // Falling card crashes and shatters into 3D debris
    if (this.cardState === 'falling') {
      this.cardVel.y -= 16 * dt;
      this.cardPos.addScaledVector(this.cardVel, dt);
      this.cardRot.x += this.cardRotVel.x * dt;
      this.cardRot.y += this.cardRotVel.y * dt;
      this.cardRot.z += this.cardRotVel.z * dt;
      this.cardGroup.position.copy(this.cardPos);
      this.cardGroup.rotation.copy(this.cardRot);

      if (this.cardPos.y <= 0.45) {
        this.cardState = 'shattered';
        this.cardGroup.visible = false;
        this.switchUnlocked = true;
        this.ctx.sound.shatter();
        this.ctx.addShake(0.26);
        this.ctx.vfx.spawnBurst(new THREE.Vector3(0, 0.55, 0.4), [0x111111, 0xffffff, 0xd97706, 0x9ca3af], {
          count: 42,
          speed: 5.8,
          size: 0.18,
          life: 1.4,
        });
        this.ctx.narrate('……好吧，假弹窗彻底报废了。下面那个绿色开关被你发现了。');
      }
    }

    // Exposed emerald switch glow
    if (this.switchUnlocked) {
      this.switchRingMat.opacity = damp(this.switchRingMat.opacity, 0.6, 6, dt);
      if (!this.ctx.reducedMotion) {
        this.switchRing.scale.setScalar(1 + Math.sin(elapsed * 4.5) * 0.08);
      }
      this.switchPress = damp(this.switchPress, 0, 12, dt);
      this.continueBtn.position.y = 0.4 - this.switchPress * 0.14;
    }

    if (this.winning) {
      this.winTimer += dt;
      if (this.winTimer >= 0.72) {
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
