import * as THREE from 'three';
import { makeButtonTexture, makePanelTexture, makePlugTexture } from '../textures.js';
import { boxMat, clamp, damp, disposeObject3D, fitCameraDistance, hitBox, makeBox, matStd, setCamFromDir } from '../utils.js';

const UNPLUG_QUIPS = [
  '喂！那是 404 供电线，别乱拔！',
  '住手！再拔一根我的防线就要断电了！',
  '完了，彻底断电了……入口弹出来了！'
];

export class Chapter5Cables {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35);
    this._v1 = new THREE.Vector3();
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.plugs = []; this.draggedPlug = null;
    this.dragOffsetZ = this.unpluggedCount = this.winTimer = this.lastTickDist = 0;
    this.unlocked = this.winning = false;

    this._buildSwitchboard();
    this._buildPlugs();
    this._buildEnterButton();
    this._applyCamera(false);
    this.ctx.narrate('既然弹窗拦不住你，我直接上高压锁死入口！');
  }

  _buildSwitchboard() {
    this.boardZ = -1.25;
    this.panelTexLocked = makePanelTexture(false);
    this.panelTexUnlocked = makePanelTexture(true);
    this.panelTopMat = matStd(undefined, { map: this.panelTexLocked, roughness: 0.4, metalness: 0.05 });
    const sideMat = matStd(0x27272a, { roughness: 0.45, metalness: 0.2 });
    this.group.add(makeBox(5.4, 0.56, 2.05, boxMat(this.panelTopMat, sideMat), { pos: [0, 0.28, this.boardZ] }));
  }

  _buildPlugs() {
    const specs = [
      { code: '404', hex: '#dc2626', color: 0xdc2626, x: -1.65 },
      { code: '502', hex: '#d97706', color: 0xd97706, x: 0 },
      { code: '500', hex: '#2563eb', color: 0x2563eb, x: 1.65 }
    ];
    const socketZ = this.boardZ + 1.03;
    const sockMat = matStd(0x111111, { roughness: 0.6 });
    const plugSide = matStd(0xe5e7eb, { roughness: 0.5 });
    const prongMat = matStd(0x94a3b8, { metalness: 0.7, roughness: 0.25 });
    const cableGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 12);
    cableGeo.rotateX(Math.PI / 2);
    const ledGeo = new THREE.SphereGeometry(0.085, 16, 12);

    specs.forEach((sp, id) => {
      this.group.add(makeBox(1.16, 0.42, 0.16, sockMat, { pos: [sp.x, 0.28, socketZ], cast: false, recv: false }));

      const ledMat = matStd(sp.color, { emissive: sp.color, emissiveIntensity: 0.9, roughness: 0.2 });
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(sp.x, 0.6, socketZ - 0.12);
      this.group.add(led);

      const cable = new THREE.Mesh(cableGeo, matStd(sp.color, { roughness: 0.5 }));
      cable.castShadow = true;
      this.group.add(cable);

      const plugGroup = new THREE.Group();
      const topMat = matStd(undefined, { map: makePlugTexture(sp.code, sp.hex), roughness: 0.36 });
      plugGroup.add(
        makeBox(1.06, 0.42, 0.88, boxMat(topMat, plugSide)),
        makeBox(0.09, 0.1, 0.34, prongMat, { pos: [-0.22, 0, -0.58], cast: false, recv: false }),
        makeBox(0.09, 0.1, 0.34, prongMat, { pos: [0.22, 0, -0.58], cast: false, recv: false })
      );
      const hitMesh = hitBox(1.36, 0.72, 1.25);
      plugGroup.add(hitMesh);

      const pluggedZ = socketZ + 0.54;
      plugGroup.position.set(sp.x, 0.26, pluggedZ);
      this.group.add(plugGroup);

      this.plugs.push({
        id, code: sp.code, color: sp.color, x: sp.x, socketZ, pluggedZ, z: pluggedZ, targetZ: pluggedZ,
        y: 0.26, vy: 0, vz: 0, rotX: 0, rotZ: 0, group: plugGroup, hitMesh, cable, ledMat, unplugged: false
      });
    });
    this._syncCables();
  }

  _buildEnterButton() {
    const topMat = matStd(undefined, {
      map: makeButtonTexture({ label: '[ 进入 ]', bg: '#059669', fg: '#ffffff', border: '#047857', fontSize: 82 }),
      emissive: 0x059669, emissiveIntensity: 0.16, roughness: 0.3
    });
    this.enterBtn = makeBox(2.3, 0.38, 0.92, boxMat(topMat, matStd(0x065f46, { roughness: 0.4 })), { pos: [0, -0.35, 0.85], recv: false });
    this.enterBtn.visible = false;
    this.group.add(this.enterBtn);
  }

  _syncCables() {
    for (const p of this.plugs) {
      if (p.unplugged) { p.cable.visible = false; continue; }
      const len = Math.max(0.05, p.z - p.socketZ - 0.25);
      p.cable.visible = len > 0.06;
      p.cable.scale.set(1, 1, len);
      p.cable.position.set(p.x, 0.24, p.socketZ + len / 2);
    }
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 7.2, 6.0, 1.2);
    setCamFromDir(this.ctx, dist, 0, 0.82, 0.57, 0, 0.15, 0.15, instant);
  }

  onResize() { this._applyCamera(true); }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (this.unlocked && this.raycaster.intersectObject(this.enterBtn, false).length > 0) {
      this.ctx.recordClick();
      this.winning = true; this.winTimer = 0;
      this.ctx.sound.keyholeUnlock();
      this.ctx.vfx.spawnBurst(this.enterBtn.position, [0x059669, 0x34d399, 0xffffff], { count: 26, speed: 4.5, size: 0.11 });
      this.ctx.narrate('……好吧，总闸都给你拔了，我换下一招！');
      return;
    }

    const hits = this.raycaster.intersectObjects(this.plugs.filter((p) => !p.unplugged).map((p) => p.hitMesh), false);
    if (!hits.length) return;
    const plug = this.plugs.find((p) => p.hitMesh === hits[0].object);
    if (!plug) return;

    this.ctx.recordClick();
    this.draggedPlug = plug;
    this.lastTickDist = 0;
    this.ctx.sound.pickup();
    this.ctx.setCursor('grabbing');
    this.dragOffsetZ = this.raycaster.ray.intersectPlane(this.dragPlane, this._v1) ? plug.z - this._v1.z : 0;
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (!this.draggedPlug) {
      const list = this.plugs.filter((p) => !p.unplugged).map((p) => p.hitMesh);
      if (this.unlocked) list.push(this.enterBtn);
      this.ctx.setCursor(this.raycaster.intersectObjects(list, false).length > 0 ? 'grab' : 'default');
      return;
    }
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this._v1)) return;

    const p = this.draggedPlug;
    p.targetZ = clamp(this._v1.z + this.dragOffsetZ, p.pluggedZ, p.pluggedZ + 1.55);
    const pullDist = p.targetZ - p.pluggedZ;
    if (pullDist - this.lastTickDist > 0.28) {
      this.lastTickDist = pullDist;
      this.ctx.sound.slingshotTick(clamp(pullDist / 1.15, 0, 1));
    }
    if (pullDist >= 1.12) this._popPlugLoose(p);
  }

  onPointerUp() {
    if (!this.draggedPlug) return;
    if (!this.draggedPlug.unplugged) {
      this.draggedPlug.targetZ = this.draggedPlug.pluggedZ;
      this.ctx.sound.bounce();
    }
    this.draggedPlug = null;
    this.ctx.setCursor('default');
  }

  _popPlugLoose(p) {
    p.unplugged = true;
    this.draggedPlug = null;
    this.ctx.setCursor('default');
    p.vz = 4.2; p.vy = 2.6;
    p.ledMat.color.setHex(0x4b5563);
    p.ledMat.emissiveIntensity = 0;

    this.unpluggedCount += 1;
    this.ctx.sound.switchClick();
    this.ctx.addShake(0.11);
    this._v1.set(p.x, 0.35, p.socketZ + 0.2);
    this.ctx.vfx.spawnBurst(this._v1, [p.color, 0xfbbf24, 0x111111], { count: 16, speed: 4.0, size: 0.08 });
    this._v1.set(p.x, 0.03, p.socketZ + 0.3);
    this.ctx.vfx.spawnRing(this._v1, p.color, { maxRadius: 1.0, duration: 0.35 });
    this.ctx.narrate(UNPLUG_QUIPS[Math.min(this.unpluggedCount - 1, UNPLUG_QUIPS.length - 1)]);

    if (this.unpluggedCount >= this.plugs.length) {
      this.unlocked = true;
      this.panelTopMat.map = this.panelTexUnlocked;
      this.panelTopMat.needsUpdate = true;
      this.enterBtn.visible = true;
      this.ctx.sound.keyholeUnlock();
      this._v1.set(0, 0.03, 0.85);
      this.ctx.vfx.spawnRing(this._v1, 0x059669, { maxRadius: 2.2, duration: 0.5 });
    }
  }

  update(dt, elapsed) {
    for (const p of this.plugs) {
      if (!p.unplugged) {
        p.z = damp(p.z, p.targetZ, 18, dt);
        const tension = clamp((p.z - p.pluggedZ) / 1.12, 0, 1);
        const jitter = tension > 0.15 && !this.ctx.reducedMotion ? (Math.random() - 0.5) * 0.04 * tension : 0;
        p.group.position.set(p.x + jitter, 0.26 + tension * 0.08, p.z);
        p.group.rotation.set(tension * 0.12, 0, jitter * 1.4);
      } else {
        p.vy -= 14 * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vz *= Math.pow(0.18, dt);
        if (p.y < 0.21) { p.y = 0.21; p.vy = Math.abs(p.vy) > 0.7 ? -p.vy * 0.32 : 0; }
        p.rotX = damp(p.rotX, 0.08, 8, dt);
        p.rotZ = damp(p.rotZ, (p.id - 1) * 0.22, 8, dt);
        p.group.position.set(p.x, p.y, clamp(p.z, p.pluggedZ, 2.5));
        p.group.rotation.set(p.rotX, p.rotZ, 0);
      }
    }
    this._syncCables();

    if (this.unlocked) {
      const targetY = this.winning ? 0.08 : 0.24 + (this.ctx.reducedMotion ? 0 : Math.sin(elapsed * 3.5) * 0.03);
      this.enterBtn.position.y = damp(this.enterBtn.position.y, targetY, 10, dt);
    }
    if (this.winning && (this.winTimer += dt) > 0.65) this.ctx.completeChapter();
  }

  dispose() {
    this.ctx.setCursor('default');
    this.ctx.rootGroup.remove(this.group);
    disposeObject3D(this.group);
    this.panelTexLocked?.dispose();
    this.panelTexUnlocked?.dispose();
  }
}
