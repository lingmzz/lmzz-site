import * as THREE from 'three';
import { makeButtonTexture, makeSliderLabelTexture } from '../textures.js';
import { boxMat, clamp, damp, disposeObject3D, fitCameraDistance, hitBox, makeBox, matStd, setCamFromDir } from '../utils.js';

export class Chapter6Slider {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35);
    this._v1 = new THREE.Vector3();
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.sliderT = this.displayT = this.tinyAttempts = this.winTimer = 0;
    this.lastPctBucket = 100;
    this.dragging = this.maxedNotified = this.midNotified = this.winning = false;

    this._buildTinyButton();
    this._buildSlider();
    this._applyCamera(false);
    this.ctx.narrate('好吧，我给你「下一关」按钮——就在正中间，点得到算你赢。');
  }

  _buildTinyButton() {
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.48, 0.14, 40), matStd(0xf4f4f5, { roughness: 0.65 }));
    dais.position.set(0, 0.07, -1.05);
    dais.receiveShadow = true;
    this.group.add(dais);

    this.btnGroup = new THREE.Group();
    this.btnGroup.position.set(0, 0.14, -1.05);
    const topMat = matStd(undefined, {
      map: makeButtonTexture({ label: '[ 下一关 ]', bg: '#059669', fg: '#ffffff', border: '#047857', fontSize: 78 }),
      emissive: 0x059669, emissiveIntensity: 0.14, roughness: 0.3
    });
    this.btnMesh = makeBox(1.7, 0.32, 0.72, boxMat(topMat, matStd(0x065f46, { roughness: 0.36 })), { pos: [0, 0.16, 0] });
    this.btnGroup.add(this.btnMesh);
    this.btnGroup.scale.setScalar(0.16);
    this.group.add(this.btnGroup);
  }

  _buildSlider() {
    this.trackHalfW = 2.25;
    this.sliderZ = 1.45;
    const W = this.trackHalfW * 2;

    this.group.add(
      makeBox(W + 0.6, 0.14, 0.56, matStd(0xe5e7eb, { roughness: 0.6 }), { pos: [0, 0.07, this.sliderZ] }),
      makeBox(W, 0.08, 0.14, matStd(0x111111, { roughness: 0.5 }), { pos: [0, 0.15, this.sliderZ], cast: false, recv: false })
    );

    this.fillBar = makeBox(1, 0.09, 0.16, matStd(0x2563eb, { emissive: 0x1d4ed8, emissiveIntensity: 0.2 }), { pos: [-this.trackHalfW, 0.16, this.sliderZ], cast: false, recv: false });
    this.knob = makeBox(0.46, 0.44, 0.58, matStd(0x2563eb, { emissive: 0x1d4ed8, emissiveIntensity: 0.18, roughness: 0.25, metalness: 0.2 }), { pos: [-this.trackHalfW, 0.34, this.sliderZ], recv: false });
    this.knobHit = hitBox(1.1, 0.9, 1.1);
    this.knob.add(this.knobHit);

    this.trackHit = hitBox(W + 0.9, 0.5, 1.1);
    this.trackHit.position.set(0, 0.25, this.sliderZ);

    this.labelTex = makeSliderLabelTexture(100);
    this.labelMat = matStd(undefined, { map: this.labelTex, roughness: 0.5 });
    const plaque = makeBox(2.4, 0.08, 0.54, boxMat(this.labelMat, matStd(0xd4d4d8)), { pos: [0, 0.04, this.sliderZ - 0.56], cast: false });

    this.group.add(this.fillBar, this.knob, this.trackHit, plaque);
  }

  _updateReadout(pct) {
    const old = this.labelTex;
    this.labelTex = makeSliderLabelTexture(pct);
    this.labelMat.map = this.labelTex;
    this.labelMat.needsUpdate = true;
    old?.dispose();
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 7.6, 5.8, 1.22);
    setCamFromDir(this.ctx, dist, 0, 0.78, 0.62, 0, 0.25, 0.2, instant);
  }

  onResize() { this._applyCamera(true); }

  _setSliderFromPoint(pt) {
    const t = clamp((pt.x + this.trackHalfW) / (this.trackHalfW * 2), 0, 1);
    this.sliderT = t;
    const pct = Math.round(100 + t * 899);
    const bucket = Math.floor(pct / 50) * 50;
    if (bucket !== this.lastPctBucket) {
      this.lastPctBucket = bucket;
      this._updateReadout(pct);
      this.ctx.sound.slingshotTick(t);
      if (pct >= 450 && !this.midNotified) {
        this.midNotified = true;
        this.ctx.narrate('等等！谁把 UI 缩放滑块忘在页面底下了？！');
      }
      if (pct >= 800 && !this.maxedNotified) {
        this.maxedNotified = true;
        this.ctx.narrate('停下！按钮要撑破屏幕了！！');
        this.ctx.addShake(0.14);
        this._v1.set(0, 0.04, -1.05);
        this.ctx.vfx.spawnRing(this._v1, 0x059669, { maxRadius: 2.8, duration: 0.55 });
      }
    }
  }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.ctx.recordClick();
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (this.raycaster.intersectObject(this.knobHit, false).length > 0 || this.raycaster.intersectObject(this.trackHit, false).length > 0) {
      this.dragging = true;
      this.ctx.setCursor('grabbing');
      if (this.raycaster.ray.intersectPlane(this.dragPlane, this._v1)) this._setSliderFromPoint(this._v1);
      return;
    }

    if (this.raycaster.intersectObject(this.btnMesh, false).length > 0) {
      if (this.displayT < 0.65) {
        this.ctx.sound.deny();
        this.tinyAttempts += 1;
        this.ctx.narrate(this.tinyAttempts === 1 ? '太小了，手指太粗按不下去！' : '没用的，它现在只有像素点大——除非你能把它变大。');
        return;
      }
      this.winning = true; this.winTimer = 0;
      this.ctx.sound.keyholeUnlock(); this.ctx.addShake(0.2);
      this._v1.set(0, 0.7, -1.05);
      this.ctx.vfx.spawnBurst(this._v1, [0x059669, 0x34d399, 0xffffff], { count: 34, speed: 5.5, size: 0.14 });
      this.ctx.narrate('好吧……这么大的按钮确实挡不住你了！');
      return;
    }

    if (this.displayT < 0.25) {
      this.tinyAttempts += 1;
      this.ctx.sound.snark();
      this.ctx.narrate(this.tinyAttempts === 1 ? '点歪了！那颗绿点就是按钮，太小了吧？' : '嘻嘻，这么小你根本点不到。');
    }
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    if (this.dragging) {
      if (this.raycaster.ray.intersectPlane(this.dragPlane, this._v1)) this._setSliderFromPoint(this._v1);
      return;
    }
    const overKnob = this.raycaster.intersectObject(this.knobHit, false).length > 0 || this.raycaster.intersectObject(this.trackHit, false).length > 0;
    const overBtn = this.displayT >= 0.65 && this.raycaster.intersectObject(this.btnMesh, false).length > 0;
    this.ctx.setCursor(overKnob ? 'grab' : overBtn ? 'pointer' : 'default');
  }

  onPointerUp() {
    if (this.dragging) { this.dragging = false; this.ctx.setCursor('default'); }
  }

  update(dt, elapsed) {
    this.displayT = damp(this.displayT, this.sliderT, 12, dt);
    const W = this.trackHalfW * 2;
    this.knob.position.x = -this.trackHalfW + this.displayT * W;
    const fillLen = Math.max(0.05, this.displayT * W);
    this.fillBar.scale.x = fillLen;
    this.fillBar.position.x = -this.trackHalfW + fillLen / 2;

    const targetScale = 0.16 + Math.pow(this.displayT, 1.35) * 2.3;
    const pulse = this.displayT >= 0.65 && !this.ctx.reducedMotion ? 1 + Math.sin(elapsed * 5) * 0.025 : 1;
    this.btnGroup.scale.setScalar(targetScale * pulse);

    if (this.winning) {
      this.btnGroup.scale.y = damp(this.btnGroup.scale.y, 0.15, 14, dt);
      if ((this.winTimer += dt) > 0.65) this.ctx.completeChapter();
    }
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
    this.labelTex?.dispose();
  }
}
