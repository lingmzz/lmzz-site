import * as THREE from 'three';
import {
  makeButtonTexture,
  makeWebpageBackTexture,
  makeWebpageFrontTexture,
} from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance } from '../utils.js';

const FRONT_QUIPS = [
  '都说了正面只有 [立即离开] 按钮。',
  '按再多次也不会把你送去下一关的。',
  '正面真的没有开始按钮——我只保证正面。',
  '嗯？你还在正面点什么呢？',
];

export class Chapter3 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();

    this.rotY = 0;
    this.rotVel = 0;
    this.tiltX = 0;
    this.shakeTime = 0;

    this.pointerDown = false;
    this.lastClientX = 0;
    this.lastClientY = 0;
    this.dragMovedPx = 0;
    this.maxAngleSeen = 0;

    this.frontClicks = 0;
    this.frontPress = 0;
    this.backPress = 0;
    this.discoveredBack = false;
    this.hintShown = false;
    this.elapsed = 0;
    this.winning = false;
    this.winTimer = 0;
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.rotY = 0;
    this.rotVel = 0;
    this.tiltX = 0;
    this.shakeTime = 0;
    this.pointerDown = false;
    this.maxAngleSeen = 0;
    this.frontClicks = 0;
    this.frontPress = 0;
    this.backPress = 0;
    this.discoveredBack = false;
    this.hintShown = false;
    this.elapsed = 0;
    this.winning = false;
    this.winTimer = 0;

    this._buildWebpageSheet();
    this._applyCamera(false);

    this.ctx.narrate('别找了，这页正面真的没有开始按钮。');
    this.ctx.hideHint();
  }

  _buildWebpageSheet() {
    this.sheetGroup = new THREE.Group();
    this.sheetGroup.position.set(0, 2.05, 0);

    const sheetW = 4.6;
    const sheetH = 3.24;
    const sheetD = 0.14;

    const frontTex = makeWebpageFrontTexture();
    const backTex = makeWebpageBackTexture();

    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.55,
      metalness: 0.08,
    });
    const frontMat = new THREE.MeshStandardMaterial({
      map: frontTex,
      roughness: 0.45,
      metalness: 0.02,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: backTex,
      roughness: 0.55,
      metalness: 0.02,
    });

    // Box faces: +x, -x, +y, -y, +z (front), -z (back)
    const sheetMesh = new THREE.Mesh(new THREE.BoxGeometry(sheetW, sheetH, sheetD), [
      edgeMat,
      edgeMat,
      edgeMat,
      edgeMat,
      frontMat,
      backMat,
    ]);
    sheetMesh.castShadow = true;
    sheetMesh.receiveShadow = true;
    this.sheetGroup.add(sheetMesh);

    // FRONT: Giant red 3D [ 立即离开 ] button
    const redTex = makeButtonTexture({
      label: '[ 立即离开 ]',
      bg: '#dc2626',
      fg: '#ffffff',
      border: '#991b1b',
      fontSize: 70,
    });
    const redSideMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.45 });
    const redFaceMat = new THREE.MeshStandardMaterial({ map: redTex, roughness: 0.35 });
    this.redBtn = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.78, 0.26), [
      redSideMat,
      redSideMat,
      redSideMat,
      redSideMat,
      redFaceMat,
      redSideMat,
    ]);
    this.redBtn.position.set(0, -0.32, sheetD / 2 + 0.13);
    this.redBtn.castShadow = true;
    this.sheetGroup.add(this.redBtn);

    // BACK: Hidden green 3D [ 进入下一关 ] button taped with a blue strip!
    this.backContainer = new THREE.Group();
    this.backContainer.rotation.y = Math.PI;
    this.backContainer.position.set(0, 0, -sheetD / 2);

    const greenTex = makeButtonTexture({
      label: '[ 进入下一关 ]',
      bg: '#059669',
      fg: '#ffffff',
      border: '#065f46',
      fontSize: 64,
    });
    const greenSideMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4 });
    const greenFaceMat = new THREE.MeshStandardMaterial({ map: greenTex, roughness: 0.32 });
    this.greenBtn = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.74, 0.24), [
      greenSideMat,
      greenSideMat,
      greenSideMat,
      greenSideMat,
      greenFaceMat,
      greenSideMat,
    ]);
    this.greenBtn.position.set(0, -0.32, 0.12);
    this.greenBtn.castShadow = true;
    this.backContainer.add(this.greenBtn);

    // Cobalt blue masking tape strip holding the green button on the back!
    const tapeMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      roughness: 0.6,
      transparent: true,
      opacity: 0.88,
    });
    const tapeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.04), tapeMat);
    tapeLeft.position.set(-0.98, 0.02, 0.245);
    tapeLeft.rotation.z = 0.34;
    this.backContainer.add(tapeLeft);

    const tapeRight = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.04), tapeMat);
    tapeRight.position.set(0.98, -0.66, 0.245);
    tapeRight.rotation.z = 0.28;
    this.backContainer.add(tapeRight);

    this.sheetGroup.add(this.backContainer);
    this.group.add(this.sheetGroup);
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 5.8, 4.4, 1.16);
    this.ctx.setCameraTarget(
      new THREE.Vector3(0, 2.55, dist),
      new THREE.Vector3(0, 1.85, 0),
      instant
    );
  }

  onResize() {
    this._applyCamera(true);
  }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.pointerDown = true;
    this.lastClientX = ev.clientX;
    this.lastClientY = ev.clientY;
    this.dragMovedPx = 0;
    this.rotVel = 0;
    this._downNdc = ndc.clone();
    this.ctx.setCursor('grabbing');
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    if (!this.pointerDown) {
      // Hover cursor hint
      this.raycaster.setFromCamera(ndc, this.ctx.camera);
      const cos = Math.cos(this.rotY);
      if (cos > 0.15 && this.raycaster.intersectObject(this.redBtn, false).length > 0) {
        this.ctx.setCursor('pointer');
      } else if (cos < -0.15 && this.raycaster.intersectObject(this.greenBtn, false).length > 0) {
        this.ctx.setCursor('pointer');
      } else {
        this.ctx.setCursor('grab');
      }
      return;
    }

    const dx = ev.clientX - this.lastClientX;
    const dy = ev.clientY - this.lastClientY;
    this.lastClientX = ev.clientX;
    this.lastClientY = ev.clientY;
    this.dragMovedPx += Math.hypot(dx, dy);

    const deltaRad = dx * 0.009;
    this.rotY += deltaRad;
    this.rotVel = deltaRad * 55;
    this.tiltX = clamp(this.tiltX + dy * 0.0022, -0.22, 0.22);

    const absWrapped = Math.abs(Math.atan2(Math.sin(this.rotY), Math.cos(this.rotY)));
    if (absWrapped > this.maxAngleSeen) this.maxAngleSeen = absWrapped;

    if (!this.discoveredBack && Math.cos(this.rotY) < -0.35) {
      this.discoveredBack = true;
      this.ctx.hideHint();
      this.ctx.sound.flipWhoosh();
      this.ctx.narrate('等等？！你怎么翻到网页背面去了！！');
    }
  }

  onPointerUp(ev, ndc) {
    if (!this.pointerDown || this.winning) return;
    this.pointerDown = false;
    this.ctx.setCursor('grab');

    // Treat short move as click/tap
    if (this.dragMovedPx < 10) {
      this.ctx.recordClick();
      this.raycaster.setFromCamera(ndc, this.ctx.camera);
      const cos = Math.cos(this.rotY);

      if (cos > 0.15 && this.raycaster.intersectObject(this.redBtn, false).length > 0) {
        this._clickRedButton();
      } else if (cos < -0.15 && this.raycaster.intersectObject(this.greenBtn, false).length > 0) {
        this._clickGreenButton();
      } else {
        this.ctx.sound.tap();
      }
    }
  }

  _clickRedButton() {
    this.frontPress = 1;
    this.shakeTime = 0.28;
    this.ctx.sound.deny();
    this.ctx.addShake(0.08);
    this.ctx.narrate(FRONT_QUIPS[this.frontClicks % FRONT_QUIPS.length]);
    this.frontClicks += 1;
  }

  _clickGreenButton() {
    this.winning = true;
    this.winTimer = 0;
    this.backPress = 1;
    this.ctx.hideHint();
    this.ctx.sound.switchClick();
    this.ctx.sound.flipWhoosh();
    this.ctx.vfx.spawnBurst(new THREE.Vector3(0, 1.8, 0.2), [0x059669, 0x2563eb, 0xffffff], {
      count: 26,
      speed: 4.8,
      size: 0.13,
      life: 1.1,
    });
    this.ctx.narrate('可恶，胶带粘得那么牢还是被你找到了！');
  }

  update(dt, elapsed) {
    this.elapsed += dt;

    // Show subtle drag hint after ~5s if player hasn't rotated yet
    if (!this.hintShown && !this.discoveredBack && this.elapsed > 5.0 && this.maxAngleSeen < 0.5) {
      this.hintShown = true;
      this.ctx.showHint('提示：拖动空白处旋转页面');
    }

    if (this.winning) {
      this.winTimer += dt;
      this.rotY += 8.5 * dt;
      this.sheetGroup.rotation.y = this.rotY;
      this.sheetGroup.position.y = 2.05 + this.winTimer * 2.2;
      const scale = Math.max(0.01, 1 - Math.max(0, this.winTimer - 0.35) * 1.8);
      this.sheetGroup.scale.setScalar(scale);
      if (this.winTimer >= 0.9) {
        this.ctx.completeChapter();
      }
      return;
    }

    if (!this.pointerDown) {
      // Inertial spin + gentle magnetic assist toward 0 or PI when nearly aligned
      this.rotY += this.rotVel * dt;
      this.rotVel *= Math.pow(0.91, dt * 60);
      this.tiltX = damp(this.tiltX, 0, 7, dt);

      if (Math.abs(this.rotVel) < 0.45) {
        const nearestHalf = Math.round(this.rotY / Math.PI) * Math.PI;
        if (Math.abs(this.rotY - nearestHalf) < 0.42) {
          this.rotY = damp(this.rotY, nearestHalf, 6, dt);
        }
      }
    }

    // Check discovery even during inertial spin
    if (!this.discoveredBack && Math.cos(this.rotY) < -0.35) {
      this.discoveredBack = true;
      this.ctx.hideHint();
      this.ctx.sound.flipWhoosh();
      this.ctx.narrate('等等？！你怎么翻到网页背面去了！！');
    }

    // Button press springs
    this.frontPress = damp(this.frontPress, 0, 14, dt);
    this.backPress = damp(this.backPress, 0, 14, dt);
    this.redBtn.position.z = 0.07 + 0.13 - this.frontPress * 0.1;
    this.greenBtn.position.z = 0.12 - this.backPress * 0.1;

    // Gentle hover float + red-button shake
    let shakeOffset = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (!this.ctx.reducedMotion) {
        shakeOffset = Math.sin(this.shakeTime * 55) * 0.12 * (this.shakeTime / 0.28);
      }
    }

    const floatY = this.ctx.reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 0.06;
    this.sheetGroup.position.set(shakeOffset, 2.05 + floatY, 0);
    this.sheetGroup.rotation.set(this.tiltX, this.rotY, 0);
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
  }
}
