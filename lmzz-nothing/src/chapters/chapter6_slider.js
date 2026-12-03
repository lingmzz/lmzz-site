import * as THREE from 'three';
import { makeButtonTexture } from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance } from '../utils.js';

function makeSliderLabelTexture(pct) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = pct >= 750 ? '#059669' : '#111111';
  ctx.font = '700 46px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`BUTTON ZOOM: ${pct}%`, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export class Chapter6Slider {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35);

    this.sliderT = 0; // 0 = 100%, 1 = 999%
    this.displayT = 0;
    this.dragging = false;
    this.lastPctBucket = 100;
    this.tinyAttempts = 0;
    this.maxedNotified = false;
    this.midNotified = false;
    this.winning = false;
    this.winTimer = 0;
    this.elapsed = 0;
    this.hintShown = false;
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.sliderT = 0;
    this.displayT = 0;
    this.dragging = false;
    this.lastPctBucket = 100;
    this.tinyAttempts = 0;
    this.maxedNotified = false;
    this.midNotified = false;
    this.winning = false;
    this.winTimer = 0;
    this.elapsed = 0;
    this.hintShown = false;

    this._buildTinyButton();
    this._buildSlider();
    this._applyCamera(false);

    this.ctx.narrate('好吧，我给你「下一关」按钮——就在正中间，点得到算你赢。');
    this.ctx.hideHint();
  }

  _buildTinyButton() {
    // Subtle circular dais under the button
    const dais = new THREE.Mesh(
      new THREE.CylinderGeometry(1.38, 1.48, 0.14, 40),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 0.65 })
    );
    dais.position.set(0, 0.07, -1.05);
    dais.receiveShadow = true;
    this.group.add(dais);

    this.btnGroup = new THREE.Group();
    this.btnGroup.position.set(0, 0.14, -1.05);

    const tex = makeButtonTexture({
      label: '[ 下一关 ]',
      bg: '#059669',
      fg: '#ffffff',
      border: '#047857',
      fontSize: 78,
    });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.36 });
    const topMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0x059669,
      emissiveIntensity: 0.14,
      roughness: 0.3,
    });

    this.btnMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.32, 0.72), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    this.btnMesh.position.y = 0.16;
    this.btnMesh.castShadow = true;
    this.btnMesh.receiveShadow = true;
    this.btnGroup.add(this.btnMesh);

    this.btnGroup.scale.setScalar(0.16);
    this.group.add(this.btnGroup);
  }

  _buildSlider() {
    this.trackHalfW = 2.25;
    this.sliderZ = 1.45;

    // Base architectural slider bar
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(this.trackHalfW * 2 + 0.6, 0.14, 0.56),
      new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.6 })
    );
    base.position.set(0, 0.07, this.sliderZ);
    base.receiveShadow = true;
    base.castShadow = true;
    this.group.add(base);

    // Groove rail
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(this.trackHalfW * 2, 0.08, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 })
    );
    rail.position.set(0, 0.15, this.sliderZ);
    this.group.add(rail);

    // Active cobalt fill bar
    this.fillBar = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.09, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.2 })
    );
    this.fillBar.position.set(-this.trackHalfW, 0.16, this.sliderZ);
    this.group.add(this.fillBar);

    // Chunky draggable cobalt 3D knob
    this.knob = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.44, 0.58),
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.18,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    this.knob.position.set(-this.trackHalfW, 0.34, this.sliderZ);
    this.knob.castShadow = true;
    this.group.add(this.knob);

    // Generous hitbox for slider knob + track
    this.knobHit = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.9, 1.1),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.knob.add(this.knobHit);

    this.trackHit = new THREE.Mesh(
      new THREE.BoxGeometry(this.trackHalfW * 2 + 0.9, 0.5, 1.1),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.trackHit.position.set(0, 0.25, this.sliderZ);
    this.group.add(this.trackHit);

    // Readout plaque above slider
    this.labelTex = makeSliderLabelTexture(100);
    this.labelMat = new THREE.MeshStandardMaterial({ map: this.labelTex, roughness: 0.5 });
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.54), [
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8 }),
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8 }),
      this.labelMat,
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8 }),
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8 }),
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8 }),
    ]);
    plaque.position.set(0, 0.04, this.sliderZ - 0.56);
    plaque.receiveShadow = true;
    this.group.add(plaque);
  }

  _updateReadout(pct) {
    const old = this.labelTex;
    this.labelTex = makeSliderLabelTexture(pct);
    this.labelMat.map = this.labelTex;
    this.labelMat.needsUpdate = true;
    if (old) old.dispose();
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 7.6, 5.8, 1.22);
    const lookAt = new THREE.Vector3(0, 0.25, 0.2);
    const dir = new THREE.Vector3(0, 0.78, 0.62).normalize();
    this.ctx.setCameraTarget(lookAt.clone().add(dir.multiplyScalar(dist)), lookAt, instant);
  }

  onResize() {
    this._applyCamera(true);
  }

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
        this.ctx.vfx.spawnRing(new THREE.Vector3(0, 0.04, -1.05), 0x059669, {
          maxRadius: 2.8,
          duration: 0.55,
        });
      }
    }
  }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.ctx.recordClick();
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    // Check slider grab first
    if (
      this.raycaster.intersectObject(this.knobHit, false).length > 0 ||
      this.raycaster.intersectObject(this.trackHit, false).length > 0
    ) {
      this.dragging = true;
      this.ctx.setCursor('grabbing');
      const pt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.dragPlane, pt)) {
        this._setSliderFromPoint(pt);
      }
      return;
    }

    // Check clicking the button
    if (this.raycaster.intersectObject(this.btnMesh, false).length > 0) {
      if (this.displayT < 0.65) {
        this.ctx.sound.deny();
        this.tinyAttempts += 1;
        this.ctx.narrate(
          this.tinyAttempts === 1
            ? '太小了，手指太粗按不下去！'
            : '没用的，它现在只有像素点大——除非你能把它变大。'
        );
        return;
      }

      // Giant inflated button smashed!
      this.winning = true;
      this.winTimer = 0;
      this.ctx.sound.keyholeUnlock();
      this.ctx.addShake(0.2);
      this.ctx.vfx.spawnBurst(new THREE.Vector3(0, 0.7, -1.05), [0x059669, 0x34d399, 0xffffff], {
        count: 34,
        speed: 5.5,
        size: 0.14,
      });
      this.ctx.narrate('好吧……这么大的按钮确实挡不住你了！');
      return;
    }

    // Clicked around the microscopic button without hitting it
    if (this.displayT < 0.25) {
      this.tinyAttempts += 1;
      this.ctx.sound.snark();
      if (this.tinyAttempts === 1) {
        this.ctx.narrate('点歪了！那颗绿点就是按钮，太小了吧？');
      } else {
        this.ctx.narrate('嘻嘻，这么小你根本点不到。');
      }
    }
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (this.dragging) {
      const pt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.dragPlane, pt)) {
        this._setSliderFromPoint(pt);
      }
      return;
    }

    const overKnob =
      this.raycaster.intersectObject(this.knobHit, false).length > 0 ||
      this.raycaster.intersectObject(this.trackHit, false).length > 0;
    const overBtn = this.displayT >= 0.65 && this.raycaster.intersectObject(this.btnMesh, false).length > 0;
    this.ctx.setCursor(overKnob ? 'grab' : overBtn ? 'pointer' : 'default');
  }

  onPointerUp() {
    if (this.dragging) {
      this.dragging = false;
      this.ctx.setCursor('default');
    }
  }

  update(dt, elapsed) {
    this.elapsed += dt;

    if (!this.hintShown && this.sliderT < 0.2 && this.elapsed > 4.5) {
      this.hintShown = true;
      this.ctx.showHint('提示：把底下的蓝色 3D 滑块向右拉到底');
    }

    this.displayT = damp(this.displayT, this.sliderT, 12, dt);

    // Update slider knob & fill bar
    const knobX = -this.trackHalfW + this.displayT * this.trackHalfW * 2;
    this.knob.position.x = knobX;
    const fillLen = Math.max(0.05, this.displayT * this.trackHalfW * 2);
    this.fillBar.scale.x = fillLen;
    this.fillBar.position.x = -this.trackHalfW + fillLen / 2;

    // Inflate the green button dramatically from 0.16x to 2.45x!
    const targetScale = 0.16 + Math.pow(this.displayT, 1.35) * 2.3;
    const pulse = this.displayT >= 0.65 && !this.ctx.reducedMotion ? 1 + Math.sin(elapsed * 5) * 0.025 : 1;
    this.btnGroup.scale.setScalar(targetScale * pulse);

    if (this.winning) {
      this.btnGroup.scale.y = damp(this.btnGroup.scale.y, 0.15, 14, dt);
      this.winTimer += dt;
      if (this.winTimer > 0.65) {
        this.ctx.completeChapter();
      }
    }
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
    if (this.labelTex) this.labelTex.dispose();
  }
}
