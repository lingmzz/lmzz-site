import * as THREE from 'three';
import { makeSentenceBlockTexture } from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance } from '../utils.js';

const DODGE_QUIPS = [
  '说了别碰！',
  '抓不到的，放弃吧。',
  '别追了，这里真的什么都没有。',
  '……你干嘛老盯着后面的句号看？',
];

export class Chapter1 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.phase = 'intro'; // 'intro' | 'extruding' | 'play' | 'clearing'
    this.introClicks = 0;
    this.periodHits = 0;
    this.extrudeTimer = 0;
    this.clearTimer = 0;
    this.quipIndex = 0;
    this.lastQuipTime = -10;
    this.hintShown = false;
    this.playElapsed = 0;

    this.sentencePos = new THREE.Vector3(-0.35, 0.28, 0);
    this.sentenceTarget = new THREE.Vector3(-0.35, 0.28, 0);
    this.sentenceVel = new THREE.Vector3();

    this.periodPos = new THREE.Vector3(3.15, 0.34, 0);
    this.periodVel = new THREE.Vector3();
    this.periodScalePulse = 1;

    this.pointerWorld = new THREE.Vector3(99, 0, 99);
    this.hasPointer = false;

    this._onIntroClick = this._handleIntroClick.bind(this);
  }

  enter(options = {}) {
    this.ctx.rootGroup.add(this.group);
    this._buildMeshes();

    this.introClicks = 0;
    this.periodHits = 0;
    this.extrudeTimer = 0;
    this.clearTimer = 0;
    this.playElapsed = 0;
    this.hintShown = false;

    const skipIntro = Boolean(options.skipIntro);
    if (skipIntro) {
      this.ctx.hideIntroLayer(true);
      this.ctx.showHud();
      this.group.visible = true;
      this.phase = 'play';
      this.sentenceGroup.scale.set(1, 1, 1);
      this.periodGroup.scale.set(1, 1, 1);
      this.tetherMesh.visible = true;
      this._applyPlayCamera(true);
      this.ctx.narrate('烦死了，字我搬走了——别动那个句号！');
    } else {
      this.phase = 'intro';
      this.group.visible = false;
      this.ctx.introButton.style.transform = '';
      this.ctx.showIntroLayer();
      this.ctx.hideHud();
      this.ctx.hideNarrator();
      this.ctx.hideHint();
      this._applyTopDownCamera(true);
      this.ctx.introLayer.addEventListener('click', this._onIntroClick);
    }
  }

  _buildMeshes() {
    // 1. Main sentence extruded 3D block: "lmzz.top — 这里什么都没有，请关闭页面"
    this.sentenceGroup = new THREE.Group();
    const blockW = 6.1;
    const blockH = 0.42;
    const blockD = 0.98;
    const topTex = makeSentenceBlockTexture('lmzz.top — 这里什么都没有，请关闭页面');
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xe5e7eb,
      roughness: 0.65,
      metalness: 0.05,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: topTex,
      roughness: 0.42,
      metalness: 0.02,
    });
    const sentenceGeo = new THREE.BoxGeometry(blockW, blockH, blockD);
    // Box face order: +x, -x, +y (top), -y, +z, -z
    this.sentenceMesh = new THREE.Mesh(sentenceGeo, [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    this.sentenceMesh.castShadow = true;
    this.sentenceMesh.receiveShadow = true;
    this.sentenceGroup.add(this.sentenceMesh);
    this.sentenceGroup.position.copy(this.sentencePos);
    this.group.add(this.sentenceGroup);

    // 2. Thin elastic tether connecting sentence right edge to period orb
    const tetherGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 10);
    tetherGeo.rotateZ(Math.PI / 2);
    const tetherMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      roughness: 0.4,
      transparent: true,
      opacity: 0.65,
    });
    this.tetherMesh = new THREE.Mesh(tetherGeo, tetherMat);
    this.tetherMesh.castShadow = false;
    this.group.add(this.tetherMesh);

    // 3. Pulsing cobalt 3D period orb "。"
    this.periodGroup = new THREE.Group();
    const orbGeo = new THREE.SphereGeometry(0.32, 32, 24);
    this.periodMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.25,
      roughness: 0.24,
      metalness: 0.18,
    });
    this.periodOrb = new THREE.Mesh(orbGeo, this.periodMat);
    this.periodOrb.castShadow = true;
    this.periodOrb.receiveShadow = true;
    this.periodGroup.add(this.periodOrb);

    // Subtle cobalt ring on floor around period
    const haloGeo = new THREE.RingGeometry(0.38, 0.46, 36);
    haloGeo.rotateX(-Math.PI / 2);
    this.periodHaloMat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.periodHalo = new THREE.Mesh(haloGeo, this.periodHaloMat);
    this.periodHalo.position.y = -0.3;
    this.periodGroup.add(this.periodHalo);

    // Invisible generous hit collider for mobile & desktop tapping
    const hitGeo = new THREE.SphereGeometry(0.72, 16, 12);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.periodHitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.periodGroup.add(this.periodHitMesh);

    this.periodGroup.position.copy(this.periodPos);
    this.group.add(this.periodGroup);
  }

  _handleIntroClick() {
    if (this.phase !== 'intro') return;
    this.ctx.recordClick();
    this.ctx.sound.unlock();

    this.introClicks += 1;
    const btn = this.ctx.introButton;
    btn.classList.remove('shake-1', 'shake-2');
    // Force reflow so animation replays cleanly
    void btn.offsetWidth;

    if (this.introClicks === 1) {
      // Deadpan poker face: just a tiny muffled tap so the user wonders if it reacted
      this.ctx.sound.tap();
      btn.classList.add('shake-1');
    } else if (this.introClicks === 2) {
      this.ctx.sound.snark();
      btn.classList.add('shake-1');
      this.ctx.narrate('这里真的什么都没有。');
    } else if (this.introClicks === 3) {
      this.ctx.sound.snark();
      btn.classList.add('shake-1');
      btn.style.transform = 'translateX(-10px)';
      this.ctx.narrate('请不要再点了，谢谢。');
    } else if (this.introClicks === 4) {
      this.ctx.sound.snark();
      btn.classList.add('shake-2');
      btn.style.transform = 'translateX(12px) rotate(0.6deg)';
      this.ctx.narrate('你不会以为这里藏了小游戏吧？');
    } else if (this.introClicks === 5) {
      this.ctx.sound.snark();
      btn.classList.add('shake-2');
      btn.style.transform = 'translate(-8px, -6px) rotate(-1.2deg)';
      this.ctx.narrate('……真没有。快把标签页关掉。');
    } else if (this.introClicks === 6) {
      this.ctx.sound.snark();
      btn.classList.add('shake-2');
      btn.style.transform = 'translate(10px, 5px) rotate(1.6deg)';
      this.ctx.narrate('警告：再点最后一下我就要把字搬走了！');
    } else {
      btn.style.transform = '';
      this.ctx.sound.extrude();
      this.ctx.narrate('行！你逼我的，我把字搬走！');
      this.ctx.introLayer.removeEventListener('click', this._onIntroClick);
      this._beginExtrude();
    }
  }

  _beginExtrude() {
    this.phase = 'extruding';
    this.extrudeTimer = 0;
    this.ctx.hideIntroLayer(false);
    this.ctx.showHud();
    this.group.visible = true;
    this.sentencePos.set(-0.35, 0.22, 0);
    this.sentenceTarget.copy(this.sentencePos);
    this.periodPos.set(3.15, 0.34, 0);
    this.sentenceGroup.position.copy(this.sentencePos);
    this.periodGroup.position.copy(this.periodPos);
    this.sentenceGroup.scale.set(1, 0.05, 1);
    this.periodGroup.scale.set(0.3, 0.3, 0.3);
    this._applyPlayCamera(false);
  }

  _getPlayBounds() {
    const narrow = this.ctx.aspect < 0.85;
    return {
      maxX: narrow ? 1.55 : 2.6,
      maxZ: narrow ? 2.8 : 2.1,
    };
  }

  _applyTopDownCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 8.6, 5.2, 1.15);
    this.ctx.setCameraTarget(
      new THREE.Vector3(0, dist, 0.01),
      new THREE.Vector3(0, 0, 0),
      instant
    );
  }

  _applyPlayCamera(instant) {
    const narrow = this.ctx.aspect < 0.85;
    const reqW = narrow ? 8.0 : 9.4;
    const reqH = narrow ? 9.6 : 6.4;
    const dist = fitCameraDistance(this.ctx.camera, reqW, reqH, 1.14);
    const dir = new THREE.Vector3(0, 0.78, 0.62).normalize();
    this.ctx.setCameraTarget(
      dir.multiplyScalar(dist),
      new THREE.Vector3(0, 0, 0.15),
      instant
    );
  }

  onResize() {
    if (this.phase === 'intro') {
      this._applyTopDownCamera(true);
    } else {
      this._applyPlayCamera(true);
    }
  }

  _updatePointerWorld(ndc) {
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      this.pointerWorld.copy(hit);
      this.hasPointer = true;
    }
  }

  _dodgeSentenceFrom(point, boost = 1.0) {
    const bounds = this._getPlayBounds();
    const dx = this.sentenceTarget.x - point.x;
    const dz = this.sentenceTarget.z - point.z;
    let dist = Math.hypot(dx, dz);
    let nx = dx;
    let nz = dz;
    if (dist < 0.01) {
      nx = (Math.random() - 0.5) * 2;
      nz = (Math.random() - 0.5) * 2;
      dist = Math.hypot(nx, nz) || 1;
    }
    nx /= dist;
    nz /= dist;

    // Push target away, and if cornered, jump across the opposite quadrant
    let tx = this.sentenceTarget.x + nx * 1.45 * boost;
    let tz = this.sentenceTarget.z + nz * 1.65 * boost;
    if (Math.abs(tx) > bounds.maxX || Math.abs(tz) > bounds.maxZ) {
      tx = -Math.sign(point.x || 1) * (bounds.maxX * 0.75);
      tz = -Math.sign(point.z || 1) * (bounds.maxZ * 0.75);
    }
    this.sentenceTarget.x = clamp(tx, -bounds.maxX, bounds.maxX);
    this.sentenceTarget.z = clamp(tz, -bounds.maxZ, bounds.maxZ);
  }

  onPointerMove(ev, ndc) {
    if (this.phase !== 'play') return;
    this._updatePointerWorld(ndc);

    // Check cursor hover for period
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    const periodHits = this.raycaster.intersectObject(this.periodHitMesh, false);
    if (periodHits.length > 0) {
      this.ctx.setCursor('pointer');
    } else {
      this.ctx.setCursor('default');
    }

    // Dodge if pointer gets close to the main sentence block (not the period!)
    const dx = this.pointerWorld.x - this.sentencePos.x;
    const dz = this.pointerWorld.z - this.sentencePos.z;
    if (Math.abs(dx) < 3.2 && Math.abs(dz) < 1.15 && periodHits.length === 0) {
      this._dodgeSentenceFrom(this.pointerWorld, 0.85);
    }
  }

  onPointerDown(ev, ndc) {
    if (this.phase !== 'play') return;
    this._updatePointerWorld(ndc);
    this.ctx.recordClick();

    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    // 1. Check period orb first (priority!)
    const periodHits = this.raycaster.intersectObject(this.periodHitMesh, false);
    if (periodHits.length > 0) {
      this._hitPeriod();
      return;
    }

    // 2. Check sentence block — dodges with snarky line
    const sentHits = this.raycaster.intersectObject(this.sentenceMesh, false);
    if (sentHits.length > 0) {
      this.ctx.sound.snark();
      this._dodgeSentenceFrom(this.pointerWorld, 1.45);
      if (this.playElapsed - this.lastQuipTime > 1.0) {
        this.ctx.narrate(DODGE_QUIPS[this.quipIndex % DODGE_QUIPS.length]);
        this.quipIndex += 1;
        this.lastQuipTime = this.playElapsed;
      }
      return;
    }

    // Clicking blank space
    this.ctx.sound.tap();
  }

  onPointerUp() {}

  _hitPeriod() {
    this.periodHits += 1;
    this.ctx.hideHint();
    this.ctx.sound.periodHit(this.periodHits - 1);
    this.periodScalePulse = 1.42;

    const burstOrigin = this.periodPos.clone();
    this.ctx.vfx.spawnRing(burstOrigin, 0x2563eb, { maxRadius: 1.05, duration: 0.42 });

    if (this.periodHits === 1) {
      this.ctx.vfx.spawnBurst(burstOrigin, [0x2563eb, 0x111111, 0x93c5fd], {
        count: 10,
        speed: 3.4,
        size: 0.11,
      });
      this.ctx.addShake(0.08);
      this.ctx.narrate('喂，别戳我的句号！（1/3）');
      // Nudge sentence away so the trailing period visibly lags behind
      this._dodgeSentenceFrom(this.periodPos, 1.35);
    } else if (this.periodHits === 2) {
      this.ctx.vfx.spawnBurst(burstOrigin, [0x2563eb, 0xdc2626, 0x111111], {
        count: 16,
        speed: 4.2,
        size: 0.12,
      });
      this.ctx.addShake(0.14);
      this.ctx.narrate('松手！那是标点符号，不是按钮！（2/3）');
      this._dodgeSentenceFrom(this.periodPos, 1.6);
    } else {
      // Knocked completely loose!
      this.phase = 'clearing';
      this.clearTimer = 0;
      this.tetherMesh.visible = false;
      this.ctx.sound.shatter();
      this.ctx.addShake(0.24);
      this.ctx.vfx.spawnBurst(burstOrigin, [0x2563eb, 0x1e40af, 0x111111, 0x60a5fa], {
        count: 28,
        speed: 5.4,
        size: 0.14,
        life: 1.1,
      });
      this.ctx.vfx.spawnRing(burstOrigin, 0x2563eb, { maxRadius: 1.7, duration: 0.55 });
      this.ctx.narrate('啊——我的句号被你敲下来了！');
    }
  }

  update(dt, elapsed) {
    if (this.phase === 'intro') return;

    if (this.phase === 'extruding') {
      this.extrudeTimer += dt;
      const t = clamp(this.extrudeTimer / 0.55, 0, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      this.sentenceGroup.scale.set(1, 0.05 + 0.95 * ease, 1);
      this.periodGroup.scale.setScalar(0.3 + 0.7 * ease);
      if (t >= 1) {
        this.phase = 'play';
        // Initial dramatic scoot away!
        this.sentenceTarget.set(-0.9, 0.28, -0.8);
      }
    }

    if (this.phase === 'play') {
      this.playElapsed += dt;
      if (!this.hintShown && this.playElapsed > 6.5 && this.periodHits === 0) {
        this.hintShown = true;
        this.ctx.showHint('提示：那个蓝色的句号好像跟不上节奏，戳它 3 下');
      }

      // Smoothly move main sentence toward dodge target
      const prevX = this.sentencePos.x;
      const prevZ = this.sentencePos.z;
      this.sentencePos.x = damp(this.sentencePos.x, this.sentenceTarget.x, 7.5, dt);
      this.sentencePos.z = damp(this.sentencePos.z, this.sentenceTarget.z, 7.5, dt);
      const vx = (this.sentencePos.x - prevX) / Math.max(dt, 0.001);
      const vz = (this.sentencePos.z - prevZ) / Math.max(dt, 0.001);

      this.sentenceGroup.position.copy(this.sentencePos);
      // Slight architectural tilt when dodging
      if (!this.ctx.reducedMotion) {
        this.sentenceGroup.rotation.z = damp(this.sentenceGroup.rotation.z, clamp(-vx * 0.025, -0.18, 0.18), 10, dt);
        this.sentenceGroup.rotation.x = damp(this.sentenceGroup.rotation.x, clamp(vz * 0.025, -0.16, 0.16), 10, dt);
      }

      // Period trails lazily behind sentence's right anchor (+3.42 in X)
      const anchorX = this.sentencePos.x + 3.45;
      const anchorZ = this.sentencePos.z;
      const lagStiffness = this.periodHits === 0 ? 2.4 : this.periodHits === 1 ? 1.8 : 1.3;
      this.periodPos.x = damp(this.periodPos.x, anchorX, lagStiffness, dt);
      this.periodPos.z = damp(this.periodPos.z, anchorZ, lagStiffness, dt);

      const pulse = this.ctx.reducedMotion ? 1 : 1 + Math.sin(elapsed * 5.2) * 0.08;
      this.periodScalePulse = damp(this.periodScalePulse, 1, 10, dt);
      const s = pulse * this.periodScalePulse;
      this.periodGroup.position.set(this.periodPos.x, 0.34 + (this.ctx.reducedMotion ? 0 : Math.sin(elapsed * 4) * 0.04), this.periodPos.z);
      this.periodOrb.scale.setScalar(s);
      this.periodHalo.scale.setScalar(1 + (this.ctx.reducedMotion ? 0 : Math.sin(elapsed * 5.2) * 0.14));
      this.periodMat.emissiveIntensity = 0.25 + this.periodHits * 0.22 + Math.sin(elapsed * 6) * 0.1;

      // Update elastic tether between sentence right edge and period
      const rightEdge = new THREE.Vector3(this.sentencePos.x + 3.05, 0.28, this.sentencePos.z);
      const mid = rightEdge.clone().add(this.periodPos).multiplyScalar(0.5);
      const dist = rightEdge.distanceTo(this.periodPos);
      this.tetherMesh.position.copy(mid);
      this.tetherMesh.scale.set(Math.max(0.05, dist), 1 - this.periodHits * 0.25, 1 - this.periodHits * 0.25);
      this.tetherMesh.rotation.y = -Math.atan2(this.periodPos.z - rightEdge.z, this.periodPos.x - rightEdge.x);
    }

    if (this.phase === 'clearing') {
      this.clearTimer += dt;
      // Sentence flees in panic upward/backward
      this.sentencePos.z -= 12 * dt;
      this.sentencePos.y += 3.5 * dt;
      this.sentenceGroup.position.copy(this.sentencePos);
      this.sentenceGroup.rotation.x -= 2.2 * dt;

      // Detached cobalt period rolls smoothly toward center bottom
      this.periodPos.x = damp(this.periodPos.x, 0, 5, dt);
      this.periodPos.z = damp(this.periodPos.z, 1.2, 5, dt);
      this.periodGroup.position.set(this.periodPos.x, 0.34, this.periodPos.z);
      this.periodOrb.rotation.x += 4 * dt;

      if (this.clearTimer >= 0.95) {
        this.phase = 'done';
        this.ctx.completeChapter();
      }
    }
  }

  dispose() {
    this.ctx.introLayer.removeEventListener('click', this._onIntroClick);
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
  }
}
