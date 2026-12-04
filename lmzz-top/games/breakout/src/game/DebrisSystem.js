import * as THREE from 'three';
import { easeOutCubic } from '../../../../src/shared/core.js';

const MAX_SHARDS = 560;
const MAX_RINGS = 24;

export class DebrisSystem {
  constructor(scene) {
    this.scene = scene;
    this.dummy = new THREE.Object3D();
    this.tempColor = new THREE.Color();

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.08 });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_SHARDS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;

    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.shards = Array.from({ length: MAX_SHARDS }, (_, i) => {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.tempColor.setHex(0x111111));
      return { active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, size: 0.06, life: 0, maxLife: 1 };
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
    this.cursor = 0;

    const ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
    this.rings = Array.from({ length: MAX_RINGS }, () => {
      const rMat = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0, depthWrite: false });
      const rMesh = new THREE.Mesh(ringGeo, rMat);
      rMesh.visible = false;
      rMesh.position.z = 0.015;
      scene.add(rMesh);
      return { mesh: rMesh, mat: rMat, active: false, life: 0, maxLife: 0.35, maxRadius: 0.6 };
    });
    this.ringCursor = 0;
  }

  spawnShatter(x, y, z, w, h, impactVx, impactVy, accentHex, count = 14) {
    const palette = [0x141414, 0x141414, 0xe5e7eb, accentHex];
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_SHARDS;
      const s = this.shards[idx];
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.9 + Math.random() * 2.4;
      Object.assign(s, {
        active: true,
        x: x + (Math.random() - 0.5) * w * 0.9,
        y: y + (Math.random() - 0.5) * h * 0.85,
        z: Math.max(0.05, z * (0.4 + Math.random() * 0.6)),
        vx: Math.cos(ang) * spd + impactVx * 0.22,
        vy: Math.sin(ang) * spd + impactVy * 0.22,
        vz: 1.5 + Math.random() * 2.2,
        rx: Math.random() * Math.PI, ry: Math.random() * Math.PI, rz: Math.random() * Math.PI,
        vrx: (Math.random() - 0.5) * 14, vry: (Math.random() - 0.5) * 14, vrz: (Math.random() - 0.5) * 14,
        size: 0.045 + Math.random() * 0.055, life: 0, maxLife: 0.65 + Math.random() * 0.55
      });
      this.mesh.setColorAt(idx, this.tempColor.setHex(palette[i % palette.length]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  spawnRing(x, y, colorHex = 0x111111, maxRadius = 0.55) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;
    r.active = true; r.life = 0; r.maxLife = 0.34; r.maxRadius = maxRadius;
    r.mat.color.setHex(colorHex);
    r.mat.opacity = 0.42;
    r.mesh.position.set(x, y, 0.018);
    r.mesh.scale.set(0.05, 0.05, 1);
    r.mesh.visible = true;
  }

  clear() {
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shards[i].active = false;
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) { r.active = false; r.mesh.visible = false; }
  }

  update(dt, bounds = null) {
    let dirty = false;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = this.shards[i];
      if (!s.active) continue;
      dirty = true;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      s.vz -= 13.5 * dt; s.vy -= 1.6 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (bounds) {
        const r = s.size * 0.6;
        if (s.x < bounds.left + r) { s.x = bounds.left + r; s.vx = Math.abs(s.vx) * 0.45; }
        else if (s.x > bounds.right - r) { s.x = bounds.right - r; s.vx = -Math.abs(s.vx) * 0.45; }
        if (s.y > bounds.top - r) { s.y = bounds.top - r; s.vy = -Math.abs(s.vy) * 0.45; }
      }
      if (s.z < s.size * 0.5) {
        s.z = s.size * 0.5;
        if (s.vz < -0.4) { s.vz = -s.vz * 0.42; s.vx *= 0.72; s.vy *= 0.72; }
        else { s.vz = 0; s.vx *= 0.88; s.vy *= 0.88; }
      }
      s.rx += s.vrx * dt; s.ry += s.vry * dt; s.rz += s.vrz * dt;
      const t = s.life / s.maxLife;
      const sc = s.size * (t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3));
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.rotation.set(s.rx, s.ry, s.rz);
      this.dummy.scale.set(sc, sc, sc * 0.75);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) { r.active = false; r.mesh.visible = false; continue; }
      const p = r.life / r.maxLife;
      const rad = 0.06 + r.maxRadius * easeOutCubic(p);
      r.mesh.scale.set(rad, rad, 1);
      r.mat.opacity = 0.42 * (1 - p);
    }
  }
}
