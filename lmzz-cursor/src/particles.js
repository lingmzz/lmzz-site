import * as THREE from 'three';
import { createCursorGhostMesh } from './meshes.js';

const MAX_DEBRIS = 360;
const MAX_RINGS = 28;
const MAX_GHOSTS = 14;

export class EffectsManager {
  constructor(scene, reducedMotion = false) {
    this.scene = scene;
    this.reducedMotion = reducedMotion;

    // 1. InstancedMesh 3D voxel debris pool
    const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
    const cubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.05
    });
    this.debrisMesh = new THREE.InstancedMesh(cubeGeo, cubeMat, MAX_DEBRIS);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.receiveShadow = false;
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;

    this.debris = [];
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const defaultColor = new THREE.Color(0x111111);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        size: 0.14,
        age: 0,
        life: 0.7
      });
      this.debrisMesh.setMatrixAt(i, zeroMat);
      this.debrisMesh.setColorAt(i, defaultColor);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
    scene.add(this.debrisMesh);

    this.debrisCursor = 0;
    this._dummy = new THREE.Object3D();
    this._tmpColor = new THREE.Color();

    // 2. Shockwave ring pool (flat on Z = 0.03)
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 48);
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x111111,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.position.z = 0.035;
      scene.add(mesh);
      this.rings.push({
        active: false,
        mesh,
        mat,
        age: 0,
        life: 0.45,
        startR: 0.3,
        endR: 2.2,
        baseOpacity: 0.85
      });
    }
    this.ringCursor = 0;

    // 3. Cursor dash ghost trail pool
    this.ghosts = [];
    for (let i = 0; i < MAX_GHOSTS; i++) {
      const mesh = createCursorGhostMesh();
      mesh.visible = false;
      scene.add(mesh);
      this.ghosts.push({
        active: false,
        mesh,
        age: 0,
        life: 0.24
      });
    }
    this.ghostCursor = 0;
  }

  setReducedMotion(flag) {
    this.reducedMotion = Boolean(flag);
  }

  spawnDebris(x, y, z, count, palette = [0x111111, 0x2563eb, 0xffffff], spread = 5.5, sizeRange = [0.1, 0.22]) {
    const actualCount = this.reducedMotion ? Math.max(4, Math.floor(count * 0.4)) : count;
    for (let i = 0; i < actualCount; i++) {
      const p = this.debris[this.debrisCursor];
      const idx = this.debrisCursor;
      this.debrisCursor = (this.debrisCursor + 1) % MAX_DEBRIS;

      const angle = Math.random() * Math.PI * 2;
      const speed = spread * (0.35 + Math.random() * 0.85);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.35;
      p.y = y + (Math.random() - 0.5) * 0.35;
      p.z = Math.max(0.08, z + Math.random() * 0.25);
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz = 2.6 + Math.random() * 4.4;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.rz = Math.random() * Math.PI;
      p.vrx = (Math.random() - 0.5) * 14;
      p.vry = (Math.random() - 0.5) * 14;
      p.vrz = (Math.random() - 0.5) * 14;
      p.size = sizeRange[0] + Math.random() * (sizeRange[1] - sizeRange[0]);
      p.age = 0;
      p.life = 0.55 + Math.random() * 0.45;

      const hex = palette[i % palette.length];
      this._tmpColor.setHex(hex);
      this.debrisMesh.setColorAt(idx, this._tmpColor);
    }
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  spawnRing(x, y, colorHex, startR = 0.35, endR = 2.4, life = 0.42, opacity = 0.85) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;

    r.active = true;
    r.age = 0;
    r.life = this.reducedMotion ? life * 0.7 : life;
    r.startR = startR;
    r.endR = endR;
    r.baseOpacity = opacity;
    r.mat.color.setHex(colorHex);
    r.mat.opacity = opacity;
    r.mesh.position.set(x, y, 0.036);
    r.mesh.scale.set(startR, startR, 1);
    r.mesh.visible = true;
  }

  spawnGhost(x, y, z, rotZ = 0) {
    if (this.reducedMotion) return;
    const g = this.ghosts[this.ghostCursor];
    this.ghostCursor = (this.ghostCursor + 1) % MAX_GHOSTS;

    g.active = true;
    g.age = 0;
    g.life = 0.24;
    g.mesh.position.set(x, y, z);
    g.mesh.rotation.set(0, 0, rotZ);
    g.mesh.scale.set(1, 1, 1);
    g.mesh.material.opacity = 0.42;
    g.mesh.visible = true;
  }

  clear() {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debris[i].active = false;
      this.debrisMesh.setMatrixAt(i, zero);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const g of this.ghosts) {
      g.active = false;
      g.mesh.visible = false;
    }
  }

  update(dt) {
    let anyDebrisDirty = false;
    const gravity = 15.5;

    for (let i = 0; i < MAX_DEBRIS; i++) {
      const p = this.debris[i];
      if (!p.active) continue;
      anyDebrisDirty = true;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this._dummy.scale.set(0, 0, 0);
        this._dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }

      p.vz -= gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      // Crisp bounce on the white gallery paper (Z = 0)
      const half = p.size * 0.5;
      if (p.z < half) {
        p.z = half;
        p.vz = Math.abs(p.vz) * 0.42;
        p.vx *= 0.72;
        p.vy *= 0.72;
        p.vrx *= 0.65;
        p.vry *= 0.65;
      }

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      const t = p.age / p.life;
      const scale = p.size * (t > 0.65 ? Math.max(0.001, 1 - (t - 0.65) / 0.35) : 1);

      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.rotation.set(p.rx, p.ry, p.rz);
      this._dummy.scale.set(scale, scale, scale);
      this._dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
    }

    if (anyDebrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // Update shockwave rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.life;
      const eased = 1 - Math.pow(1 - t, 3);
      const radius = r.startR + (r.endR - r.startR) * eased;
      r.mesh.scale.set(radius, radius, 1);
      r.mat.opacity = r.baseOpacity * (1 - t);
    }

    // Update cursor dash ghosts
    for (const g of this.ghosts) {
      if (!g.active) continue;
      g.age += dt;
      if (g.age >= g.life) {
        g.active = false;
        g.mesh.visible = false;
        continue;
      }
      const t = g.age / g.life;
      g.mesh.material.opacity = 0.42 * (1 - t);
      const s = 1 - t * 0.16;
      g.mesh.scale.set(s, s, 1);
    }
  }
}
