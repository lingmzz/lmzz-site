import * as THREE from 'three';
import { easeOutCubic } from '../../../src/shared/core.js';
import { COOKIE_TIERS } from './tiers.js';

const MAX_CRUMBS = 260;
const MAX_RINGS = 16;

export class EffectsManager {
  constructor(scene, reducedMotion = false) {
    this.scene = scene;
    this.reducedMotion = reducedMotion;
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();

    this.crumbMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.04 }),
      MAX_CRUMBS
    );
    this.crumbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crumbMesh.castShadow = true;
    this.crumbMesh.frustumCulled = false;

    this._dummy.position.set(0, -100, 0);
    this._dummy.scale.setScalar(0);
    this._dummy.updateMatrix();
    this._color.set('#d97706');
    this.crumbs = Array.from({ length: MAX_CRUMBS }, (_, i) => {
      this.crumbMesh.setMatrixAt(i, this._dummy.matrix);
      this.crumbMesh.setColorAt(i, this._color);
      return { active: false, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, scale: 0, age: 0, life: 1 };
    });
    this.crumbMesh.instanceMatrix.needsUpdate = true;
    if (this.crumbMesh.instanceColor) this.crumbMesh.instanceColor.needsUpdate = true;
    scene.add(this.crumbMesh);
    this.nextCrumb = 0;

    const ringGeo = new THREE.RingGeometry(0.84, 1, 48);
    this.rings = Array.from({ length: MAX_RINGS }, () => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xd97706, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      return { active: false, mesh, mat, age: 0, life: 0.42, s0: 0.5, s1: 2 };
    });
    this.nextRing = 0;
  }

  setReducedMotion(reduced) {
    this.reducedMotion = Boolean(reduced);
  }

  emitMergeBurst(x, y, tier, { supernova = false, combo = 1 } = {}) {
    const def = COOKIE_TIERS[Math.min(tier, COOKIE_TIERS.length - 1)];
    const count = this.reducedMotion ? Math.min(8, 5 + tier) : supernova ? 64 : Math.min(44, 12 + tier * 3 + Math.min(10, (combo - 1) * 4));
    const palette = supernova
      ? ['#fbbf24', '#f59e0b', '#fef3c7', '#78350f', '#d97706']
      : [def.doughLight, def.doughMid, def.doughEdge, def.chipColor];

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (supernova ? 4.5 : 2.2) + Math.random() * (3.2 + tier * 0.45);
      this._spawnCrumb(
        x + Math.cos(a) * def.radius * 0.35,
        y + Math.sin(a) * def.radius * 0.35,
        0.25 + (Math.random() - 0.5) * 0.6,
        Math.cos(a) * spd,
        Math.sin(a) * spd + 2.4 + Math.random() * 2.2,
        (Math.random() - 0.25) * 3.8,
        (0.55 + Math.random() * 0.95) * (supernova ? 1.35 : 0.8 + tier * 0.08),
        0.55 + Math.random() * 0.45,
        palette[i % palette.length]
      );
    }

    const ringColor = supernova ? '#f59e0b' : combo >= 2 ? '#2563eb' : def.ringColor;
    this._spawnRing(x, y, def.radius * 0.72, def.radius * (supernova ? 3.2 : 1.95 + Math.min(0.6, combo * 0.12)), ringColor, supernova ? 0.65 : 0.42);
    if (supernova || def.isGolden) this._spawnRing(x, y, def.radius * 0.4, def.radius * 2.5, '#fbbf24', 0.55);
  }

  emitBannerShatter(worldY = 1.6) {
    const count = this.reducedMotion ? 16 : 72;
    const palette = ['#111111', '#e5e7eb', '#d97706', '#92400e', '#f3dfb8', '#78350f', '#dc2626'];
    for (let i = 0; i < count; i++) {
      const sx = (Math.random() - 0.5) * 7.6;
      this._spawnCrumb(
        sx, worldY + (Math.random() - 0.5) * 1.1, 0.6 + Math.random() * 1.2,
        sx * 1.15 + (Math.random() - 0.5) * 4.5, 3.5 + Math.random() * 7.8, 1.5 + Math.random() * 4.2,
        0.75 + Math.random() * 1.25, 0.8 + Math.random() * 0.65, palette[i % palette.length]
      );
    }
    this._spawnRing(0, worldY, 0.8, 5.2, '#111111', 0.52);
    this._spawnRing(0, worldY, 0.4, 3.8, '#d97706', 0.44);
  }

  _spawnCrumb(x, y, z, vx, vy, vz, scale, life, colorHex) {
    const idx = this.nextCrumb;
    this.nextCrumb = (idx + 1) % MAX_CRUMBS;
    const c = this.crumbs[idx];
    Object.assign(c, {
      active: true, x, y, z, vx, vy, vz, scale, age: 0, life,
      rx: Math.random() * 6.28, ry: Math.random() * 6.28, rz: Math.random() * 6.28,
      vrx: (Math.random() - 0.5) * 14, vry: (Math.random() - 0.5) * 14, vrz: (Math.random() - 0.5) * 14
    });
    this.crumbMesh.setColorAt(idx, this._color.set(colorHex));
    if (this.crumbMesh.instanceColor) this.crumbMesh.instanceColor.needsUpdate = true;
  }

  _spawnRing(x, y, s0, s1, colorHex, life) {
    const r = this.rings[this.nextRing];
    this.nextRing = (this.nextRing + 1) % MAX_RINGS;
    Object.assign(r, { active: true, age: 0, life, s0, s1 });
    r.mat.color.set(colorHex);
    r.mat.opacity = 0.72;
    r.mesh.position.set(x, y, 0.58);
    r.mesh.scale.setScalar(s0);
    r.mesh.visible = true;
  }

  update(dt) {
    const d = Math.min(dt, 0.05);
    let dirty = false;
    for (let i = 0; i < MAX_CRUMBS; i++) {
      const c = this.crumbs[i];
      if (!c.active) continue;
      c.age += d;
      if (c.age >= c.life) {
        c.active = false;
        this._dummy.position.set(0, -100, 0);
        this._dummy.scale.setScalar(0);
      } else {
        c.vy -= 20.5 * d;
        c.x += c.vx * d;
        c.y += c.vy * d;
        c.z += c.vz * d;
        if (c.y < 0.08) {
          c.y = 0.08;
          c.vy = Math.abs(c.vy) * 0.34;
          c.vx *= 0.76;
          c.vz *= 0.76;
        }
        c.rx += c.vrx * d;
        c.ry += c.vry * d;
        c.rz += c.vrz * d;
        const t = c.age / c.life;
        this._dummy.position.set(c.x, c.y, c.z);
        this._dummy.rotation.set(c.rx, c.ry, c.rz);
        this._dummy.scale.setScalar(Math.max(0.001, c.scale * (1 - t * t)));
      }
      this._dummy.updateMatrix();
      this.crumbMesh.setMatrixAt(i, this._dummy.matrix);
      dirty = true;
    }
    if (dirty) this.crumbMesh.instanceMatrix.needsUpdate = true;

    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += d;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.life;
      r.mesh.scale.setScalar(r.s0 + (r.s1 - r.s0) * easeOutCubic(t));
      r.mat.opacity = 0.72 * (1 - t);
    }
  }
}
