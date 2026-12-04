import * as THREE from 'three';
import { makeButtonTexture, makeWebpageBackTexture, makeWebpageFrontTexture } from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance, makeBox, matStd } from '../utils.js';

const FRONT_QUIPS = [
  '都说了正面只有 [立即离开] 按钮。',
  '按再多次也不会把你送去下一关的。',
  '正面真的没有开始按钮——我只保证正面。',
  '嗯？你还在正面点什么呢？'
];

export class Chapter3 {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.rotY = this.rotVel = this.tiltX = this.shakeTime = 0;
    this.pointerDown = this.discoveredBack = this.winning = false;
    this.lastClientX = this.lastClientY = this.dragMovedPx = 0;
    this.frontClicks = this.frontPress = this.backPress = this.winTimer = 0;

    this._buildWebpageSheet();
    this._applyCamera(false);
    this.ctx.narrate('别找了，这页正面真的没有开始按钮。');
  }

  _buildWebpageSheet() {
    this.sheetGroup = new THREE.Group();
    this.sheetGroup.position.set(0, 2.05, 0);
    const sheetD = 0.14;
    const edgeMat = matStd(0x18181b, { roughness: 0.55, metalness: 0.08 });
    const frontMat = matStd(undefined, { map: makeWebpageFrontTexture(), roughness: 0.45, metalness: 0.02 });
    const backMat = matStd(undefined, { map: makeWebpageBackTexture(), roughness: 0.55, metalness: 0.02 });
    this.sheetGroup.add(makeBox(4.6, 3.24, sheetD, [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat]));

    // Front: giant red [ 立即离开 ] button
    const redSide = matStd(0x991b1b, { roughness: 0.45 });
    const redFace = matStd(undefined, { map: makeButtonTexture({ label: '[ 立即离开 ]', bg: '#dc2626', fg: '#ffffff', border: '#991b1b', fontSize: 70 }), roughness: 0.35 });
    this.redBtn = makeBox(2.45, 0.78, 0.26, [redSide, redSide, redSide, redSide, redFace, redSide], { pos: [0, -0.32, sheetD / 2 + 0.13], recv: false });
    this.sheetGroup.add(this.redBtn);

    // Back: hidden green [ 进入下一关 ] taped with cobalt strips
    this.backContainer = new THREE.Group();
    this.backContainer.rotation.y = Math.PI;
    this.backContainer.position.set(0, 0, -sheetD / 2);

    const gSide = matStd(0x065f46, { roughness: 0.4 });
    const gFace = matStd(undefined, { map: makeButtonTexture({ label: '[ 进入下一关 ]', bg: '#059669', fg: '#ffffff', border: '#065f46', fontSize: 64 }), roughness: 0.32 });
    this.greenBtn = makeBox(2.35, 0.74, 0.24, [gSide, gSide, gSide, gSide, gFace, gSide], { pos: [0, -0.32, 0.12], recv: false });
    this.backContainer.add(this.greenBtn);

    const tapeMat = matStd(0x2563eb, { roughness: 0.6, transparent: true, opacity: 0.88 });
    for (const [x, y, rz] of [[-0.98, 0.02, 0.34], [0.98, -0.66, 0.28]]) {
      const tape = makeBox(0.95, 0.22, 0.04, tapeMat, { pos: [x, y, 0.245], cast: false, recv: false });
      tape.rotation.z = rz;
      this.backContainer.add(tape);
    }

    this.sheetGroup.add(this.backContainer);
    this.group.add(this.sheetGroup);
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 5.8, 4.4, 1.16);
    this._v1.set(0, 2.55, dist);
    this._v2.set(0, 1.85, 0);
    this.ctx.setCameraTarget(this._v1, this._v2, instant);
  }

  onResize() { this._applyCamera(true); }

  onPointerDown(ev) {
    if (this.winning) return;
    this.pointerDown = true;
    this.lastClientX = ev.clientX;
    this.lastClientY = ev.clientY;
    this.dragMovedPx = this.rotVel = 0;
    this.ctx.setCursor('grabbing');
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    if (!this.pointerDown) {
      this.raycaster.setFromCamera(ndc, this.ctx.camera);
      const cos = Math.cos(this.rotY);
      const over = (cos > 0.15 && this.raycaster.intersectObject(this.redBtn, false).length > 0) ||
        (cos < -0.15 && this.raycaster.intersectObject(this.greenBtn, false).length > 0);
      this.ctx.setCursor(over ? 'pointer' : 'grab');
      return;
    }

    const dx = ev.clientX - this.lastClientX, dy = ev.clientY - this.lastClientY;
    this.lastClientX = ev.clientX; this.lastClientY = ev.clientY;
    this.dragMovedPx += Math.hypot(dx, dy);
    const deltaRad = dx * 0.009;
    this.rotY += deltaRad;
    this.rotVel = deltaRad * 55;
    this.tiltX = clamp(this.tiltX + dy * 0.0022, -0.22, 0.22);
    this._checkBackDiscovered();
  }

  onPointerUp(ev, ndc) {
    if (!this.pointerDown || this.winning) return;
    this.pointerDown = false;
    this.ctx.setCursor('grab');
    if (this.dragMovedPx >= 10) return;

    this.ctx.recordClick();
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    const cos = Math.cos(this.rotY);
    if (cos > 0.15 && this.raycaster.intersectObject(this.redBtn, false).length > 0) {
      this.frontPress = 1;
      this.shakeTime = 0.28;
      this.ctx.sound.deny();
      this.ctx.addShake(0.08);
      this.ctx.narrate(FRONT_QUIPS[this.frontClicks++ % FRONT_QUIPS.length]);
    } else if (cos < -0.15 && this.raycaster.intersectObject(this.greenBtn, false).length > 0) {
      this.winning = true; this.winTimer = 0; this.backPress = 1;
      this.ctx.sound.switchClick(); this.ctx.sound.flipWhoosh();
      this._v1.set(0, 1.8, 0.2);
      this.ctx.vfx.spawnBurst(this._v1, [0x059669, 0x2563eb, 0xffffff], { count: 26, speed: 4.8, size: 0.13, life: 1.1 });
      this.ctx.narrate('可恶，胶带粘得那么牢还是被你找到了！');
    } else {
      this.ctx.sound.tap();
    }
  }

  _checkBackDiscovered() {
    if (!this.discoveredBack && Math.cos(this.rotY) < -0.35) {
      this.discoveredBack = true;
      this.ctx.sound.flipWhoosh();
      this.ctx.narrate('等等？！你怎么翻到网页背面去了！！');
    }
  }

  update(dt, elapsed) {
    if (this.winning) {
      this.winTimer += dt;
      this.rotY += 8.5 * dt;
      this.sheetGroup.rotation.y = this.rotY;
      this.sheetGroup.position.y = 2.05 + this.winTimer * 2.2;
      this.sheetGroup.scale.setScalar(Math.max(0.01, 1 - Math.max(0, this.winTimer - 0.35) * 1.8));
      if (this.winTimer >= 0.9) this.ctx.completeChapter();
      return;
    }

    if (!this.pointerDown) {
      this.rotY += this.rotVel * dt;
      this.rotVel *= Math.pow(0.91, dt * 60);
      this.tiltX = damp(this.tiltX, 0, 7, dt);
      if (Math.abs(this.rotVel) < 0.45) {
        const nearest = Math.round(this.rotY / Math.PI) * Math.PI;
        if (Math.abs(this.rotY - nearest) < 0.42) this.rotY = damp(this.rotY, nearest, 6, dt);
      }
      this._checkBackDiscovered();
    }

    this.frontPress = damp(this.frontPress, 0, 14, dt);
    this.backPress = damp(this.backPress, 0, 14, dt);
    this.redBtn.position.z = 0.2 - this.frontPress * 0.1;
    this.greenBtn.position.z = 0.12 - this.backPress * 0.1;

    let shake = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (!this.ctx.reducedMotion) shake = Math.sin(this.shakeTime * 55) * 0.12 * (this.shakeTime / 0.28);
    }
    this.sheetGroup.position.set(shake, 2.05 + (this.ctx.reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 0.06), 0);
    this.sheetGroup.rotation.set(this.tiltX, this.rotY, 0);
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
  }
}
