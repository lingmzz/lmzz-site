import * as THREE from 'three';
import { makeButtonTexture } from '../textures.js';
import { clamp, damp, disposeObject3D, fitCameraDistance } from '../utils.js';

function makePanelTexture(unlocked) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1024, 384);

  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 1004, 364);

  // Header strip
  ctx.fillStyle = unlocked ? '#059669' : '#111111';
  ctx.fillRect(10, 10, 1004, 88);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 40px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('LMZZ.TOP // ACCESS SWITCHBOARD', 46, 56);

  // Status dot
  ctx.fillStyle = unlocked ? '#34d399' : '#ef4444';
  ctx.beginPath();
  ctx.arc(950, 54, 16, 0, Math.PI * 2);
  ctx.fill();

  // Main status text
  ctx.fillStyle = unlocked ? '#059669' : '#dc2626';
  ctx.font = '700 66px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(unlocked ? 'UNLOCKED · 200' : 'LOCKED · ERROR POWER', 512, 210);

  ctx.fillStyle = '#6b7280';
  ctx.font = '500 32px Georgia, "Times New Roman", serif';
  ctx.fillText(
    unlocked ? '供电已切断，入口开关已弹出' : '以下 3 条报错线路正在锁死页面入口',
    512,
    305
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function makePlugTexture(code, colorHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 384, 256);

  ctx.fillStyle = colorHex;
  ctx.fillRect(0, 0, 384, 48);

  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 368, 240);

  ctx.fillStyle = '#111111';
  ctx.font = '700 84px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 192, 148);

  // Grip stripes at bottom
  ctx.fillStyle = '#9ca3af';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(110, 204 + i * 12, 164, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

const UNPLUG_QUIPS = [
  '喂！那是 404 供电线，别乱拔！',
  '住手！再拔一根我的防线就要断电了！',
  '完了，彻底断电了……入口弹出来了！',
];

export class Chapter5Cables {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35);

    this.plugs = [];
    this.draggedPlug = null;
    this.dragOffsetZ = 0;
    this.unpluggedCount = 0;
    this.unlocked = false;
    this.winning = false;
    this.winTimer = 0;
    this.elapsed = 0;
    this.hintShown = false;
    this.lastTickDist = 0;
  }

  enter() {
    this.ctx.rootGroup.add(this.group);
    this.plugs = [];
    this.draggedPlug = null;
    this.unpluggedCount = 0;
    this.unlocked = false;
    this.winning = false;
    this.winTimer = 0;
    this.elapsed = 0;
    this.hintShown = false;

    this._buildSwitchboard();
    this._buildPlugs();
    this._buildEnterButton();
    this._applyCamera(false);

    this.ctx.narrate('既然弹窗拦不住你，我直接上高压锁死入口！');
    this.ctx.hideHint();
  }

  _buildSwitchboard() {
    const w = 5.4;
    const h = 0.56;
    const d = 2.05;
    this.boardZ = -1.25;

    this.panelTexLocked = makePanelTexture(false);
    this.panelTexUnlocked = makePanelTexture(true);

    const sideMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.45, metalness: 0.2 });
    this.panelTopMat = new THREE.MeshStandardMaterial({
      map: this.panelTexLocked,
      roughness: 0.4,
      metalness: 0.05,
    });

    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [
      sideMat,
      sideMat,
      this.panelTopMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    board.position.set(0, h / 2, this.boardZ);
    board.castShadow = true;
    board.receiveShadow = true;
    this.group.add(board);
  }

  _buildPlugs() {
    const specs = [
      { code: '404', hex: '#dc2626', color: 0xdc2626, x: -1.65 },
      { code: '502', hex: '#d97706', color: 0xd97706, x: 0 },
      { code: '500', hex: '#2563eb', color: 0x2563eb, x: 1.65 },
    ];

    const socketFrontZ = this.boardZ + 1.03;

    specs.forEach((sp, idx) => {
      // Recessed socket housing on front of board
      const socket = new THREE.Mesh(
        new THREE.BoxGeometry(1.16, 0.42, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 })
      );
      socket.position.set(sp.x, 0.28, socketFrontZ);
      this.group.add(socket);

      // LED indicator above socket
      const ledMat = new THREE.MeshStandardMaterial({
        color: sp.color,
        emissive: sp.color,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), ledMat);
      led.position.set(sp.x, 0.6, socketFrontZ - 0.12);
      this.group.add(led);

      // Stretchy cable cylinder connecting socket to plug
      const cableGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 12);
      cableGeo.rotateX(Math.PI / 2);
      const cableMat = new THREE.MeshStandardMaterial({ color: sp.color, roughness: 0.5 });
      const cable = new THREE.Mesh(cableGeo, cableMat);
      cable.castShadow = true;
      this.group.add(cable);

      // 3D plug block
      const plugGroup = new THREE.Group();
      const plugTex = makePlugTexture(sp.code, sp.hex);
      const sideMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.5 });
      const topMat = new THREE.MeshStandardMaterial({ map: plugTex, roughness: 0.36 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.42, 0.88), [
        sideMat,
        sideMat,
        topMat,
        sideMat,
        sideMat,
        sideMat,
      ]);
      body.castShadow = true;
      body.receiveShadow = true;
      plugGroup.add(body);

      // Two metallic prongs pointing into socket
      const prongMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.25 });
      for (const px of [-0.22, 0.22]) {
        const prong = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.34), prongMat);
        prong.position.set(px, 0, -0.58);
        plugGroup.add(prong);
      }

      // Generous invisible collider for mobile dragging
      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.36, 0.72, 1.25),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      plugGroup.add(hitMesh);

      const pluggedZ = socketFrontZ + 0.54;
      plugGroup.position.set(sp.x, 0.26, pluggedZ);
      this.group.add(plugGroup);

      this.plugs.push({
        id: idx,
        code: sp.code,
        color: sp.color,
        x: sp.x,
        socketZ: socketFrontZ,
        pluggedZ,
        z: pluggedZ,
        targetZ: pluggedZ,
        y: 0.26,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotZ: 0,
        group: plugGroup,
        hitMesh,
        cable,
        ledMat,
        unplugged: false,
      });
    });

    this._syncCables();
  }

  _buildEnterButton() {
    const tex = makeButtonTexture({
      label: '[ 进入 ]',
      bg: '#059669',
      fg: '#ffffff',
      border: '#047857',
      fontSize: 82,
    });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4 });
    const topMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0x059669,
      emissiveIntensity: 0.16,
      roughness: 0.3,
    });
    this.enterBtn = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.38, 0.92), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    this.enterBtn.position.set(0, -0.35, 0.85);
    this.enterBtn.visible = false;
    this.enterBtn.castShadow = true;
    this.group.add(this.enterBtn);
  }

  _syncCables() {
    for (const p of this.plugs) {
      if (p.unplugged) {
        p.cable.visible = false;
        continue;
      }
      const len = Math.max(0.05, p.z - p.socketZ - 0.25);
      p.cable.visible = len > 0.06;
      p.cable.scale.set(1, 1, len);
      p.cable.position.set(p.x, 0.24, p.socketZ + len / 2);
    }
  }

  _applyCamera(instant) {
    const dist = fitCameraDistance(this.ctx.camera, 7.2, 6.0, 1.2);
    const lookAt = new THREE.Vector3(0, 0.15, 0.15);
    const dir = new THREE.Vector3(0, 0.82, 0.57).normalize();
    this.ctx.setCameraTarget(lookAt.clone().add(dir.multiplyScalar(dist)), lookAt, instant);
  }

  onResize() {
    this._applyCamera(true);
  }

  onPointerDown(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (this.unlocked) {
      if (this.raycaster.intersectObject(this.enterBtn, false).length > 0) {
        this.ctx.recordClick();
        this.winning = true;
        this.winTimer = 0;
        this.ctx.sound.keyholeUnlock();
        this.ctx.vfx.spawnBurst(this.enterBtn.position, [0x059669, 0x34d399, 0xffffff], {
          count: 26,
          speed: 4.5,
          size: 0.11,
        });
        this.ctx.narrate('……好吧，总闸都给你拔了，我换下一招！');
        return;
      }
    }

    const activeHits = this.plugs.filter((p) => !p.unplugged).map((p) => p.hitMesh);
    const hits = this.raycaster.intersectObjects(activeHits, false);
    if (hits.length === 0) return;

    const plug = this.plugs.find((p) => p.hitMesh === hits[0].object);
    if (!plug) return;

    this.ctx.recordClick();
    this.draggedPlug = plug;
    this.lastTickDist = 0;
    this.ctx.sound.pickup();
    this.ctx.setCursor('grabbing');

    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.dragPlane, pt)) {
      this.dragOffsetZ = plug.z - pt.z;
    } else {
      this.dragOffsetZ = 0;
    }
  }

  onPointerMove(ev, ndc) {
    if (this.winning) return;
    this.raycaster.setFromCamera(ndc, this.ctx.camera);

    if (!this.draggedPlug) {
      const hoverList = this.plugs.filter((p) => !p.unplugged).map((p) => p.hitMesh);
      if (this.unlocked) hoverList.push(this.enterBtn);
      const hit = this.raycaster.intersectObjects(hoverList, false).length > 0;
      this.ctx.setCursor(hit ? 'grab' : 'default');
      return;
    }

    const pt = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, pt)) return;

    const p = this.draggedPlug;
    const rawZ = pt.z + this.dragOffsetZ;
    p.targetZ = clamp(rawZ, p.pluggedZ, p.pluggedZ + 1.55);

    const pullDist = p.targetZ - p.pluggedZ;
    if (pullDist - this.lastTickDist > 0.28) {
      this.lastTickDist = pullDist;
      this.ctx.sound.slingshotTick(clamp(pullDist / 1.15, 0, 1));
    }

    if (pullDist >= 1.12) {
      this._popPlugLoose(p);
    }
  }

  onPointerUp() {
    if (!this.draggedPlug) return;
    if (!this.draggedPlug.unplugged) {
      // Snap back into socket if not pulled far enough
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
    p.vz = 4.2;
    p.vy = 2.6;
    p.ledMat.color.setHex(0x4b5563);
    p.ledMat.emissiveIntensity = 0;

    this.unpluggedCount += 1;
    this.ctx.sound.switchClick();
    this.ctx.addShake(0.11);
    this.ctx.vfx.spawnBurst(new THREE.Vector3(p.x, 0.35, p.socketZ + 0.2), [p.color, 0xfbbf24, 0x111111], {
      count: 16,
      speed: 4.0,
      size: 0.08,
    });
    this.ctx.vfx.spawnRing(new THREE.Vector3(p.x, 0.03, p.socketZ + 0.3), p.color, {
      maxRadius: 1.0,
      duration: 0.35,
    });

    this.ctx.narrate(UNPLUG_QUIPS[Math.min(this.unpluggedCount - 1, UNPLUG_QUIPS.length - 1)]);

    if (this.unpluggedCount >= this.plugs.length) {
      this.unlocked = true;
      this.panelTopMat.map = this.panelTexUnlocked;
      this.panelTopMat.needsUpdate = true;
      this.enterBtn.visible = true;
      this.ctx.hideHint();
      this.ctx.sound.keyholeUnlock();
      this.ctx.vfx.spawnRing(new THREE.Vector3(0, 0.03, 0.85), 0x059669, {
        maxRadius: 2.2,
        duration: 0.5,
      });
    }
  }

  update(dt, elapsed) {
    this.elapsed += dt;

    if (!this.hintShown && !this.unlocked && this.unpluggedCount === 0 && this.elapsed > 4.5) {
      this.hintShown = true;
      this.ctx.showHint('提示：向下拖动 404 / 502 / 500 插头把它们拔出来');
    }

    for (const p of this.plugs) {
      if (!p.unplugged) {
        p.z = damp(p.z, p.targetZ, 18, dt);
        const tension = clamp((p.z - p.pluggedZ) / 1.12, 0, 1);
        const jitter = tension > 0.15 && !this.ctx.reducedMotion ? (Math.random() - 0.5) * 0.04 * tension : 0;
        p.group.position.set(p.x + jitter, 0.26 + tension * 0.08, p.z);
        p.group.rotation.set(tension * 0.12, 0, jitter * 1.4);
      } else {
        p.vy -= 14 * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vz *= Math.pow(0.18, dt);
        if (p.y < 0.21) {
          p.y = 0.21;
          p.vy = Math.abs(p.vy) > 0.7 ? -p.vy * 0.32 : 0;
        }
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

    if (this.winning) {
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
    if (this.panelTexLocked) this.panelTexLocked.dispose();
    if (this.panelTexUnlocked) this.panelTexUnlocked.dispose();
  }
}
