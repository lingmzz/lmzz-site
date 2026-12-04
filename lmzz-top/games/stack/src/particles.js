import * as THREE from 'three';
import { easeOutCubic } from '../../../src/shared/core.js';

const MAX_PARTICLES = 240;

export class EffectsSystem {
  constructor(scene) {
    this.scene = scene;
    this.reducedMotion = false;
    this.cursor = 0;
    this.rings = [];
    this.dummy = new THREE.Object3D();
    this.tmpColor = new THREE.Color();

    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.94 }),
      MAX_PARTICLES
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(0xffffff);
    this.particles = Array.from({ length: MAX_PARTICLES }, (_, i) => {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, white);
      return { active: false, age: 0, life: 0.5, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, scale: 0.06, gravity: 16 };
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  setReducedMotion(flag) {
    this.reducedMotion = Boolean(flag);
  }

  spawnParticle(o) {
    const i = this.cursor;
    const p = this.particles[i];
    this.cursor = (i + 1) % MAX_PARTICLES;
    Object.assign(p, {
      active: true, age: 0, life: o.life ?? 0.55, x: o.x, y: o.y, z: o.z,
      vx: o.vx, vy: o.vy, vz: o.vz,
      rx: Math.random() * Math.PI, ry: Math.random() * Math.PI, rz: Math.random() * Math.PI,
      vrx: (Math.random() - 0.5) * 14, vry: (Math.random() - 0.5) * 14, vrz: (Math.random() - 0.5) * 14,
      scale: o.scale ?? 0.065, gravity: o.gravity ?? 15,
    });
    this.tmpColor.set(o.color || '#2563eb');
    this.mesh.setColorAt(i, this.tmpColor);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  emitSliceSparks(cx, y, cz, axis, span, accentHex) {
    const n = this.reducedMotion ? 6 : 20;
    const palette = [accentHex, '#d97706', '#111111', '#94a3b8'];
    for (let i = 0; i < n; i++) {
      const along = (Math.random() - 0.5) * span;
      const out = (Math.random() - 0.5) * 3.2;
      this.spawnParticle({
        x: axis === 'x' ? cx : cx + along,
        y: y + (Math.random() - 0.5) * 0.14,
        z: axis === 'z' ? cz : cz + along,
        vx: axis === 'x' ? out : (Math.random() - 0.5) * 1.8,
        vy: 2.2 + Math.random() * 3.6,
        vz: axis === 'z' ? out : (Math.random() - 0.5) * 1.8,
        scale: 0.045 + Math.random() * 0.05,
        life: 0.42 + Math.random() * 0.3,
        gravity: 16,
        color: palette[i % palette.length],
      });
    }
  }

  emitPerfectBurst(x, y, z, w, d, colorHex = '#2563eb', intense = false) {
    const n = this.reducedMotion ? 8 : intense ? 36 : 22;
    const palette = intense ? ['#059669', '#2563eb', '#10b981', '#111111'] : [colorHex, '#60a5fa', '#111111'];
    for (let i = 0; i < n; i++) {
      const side = i & 3, t = Math.random() - 0.5;
      const px = side < 2 ? x + t * w : x + (side === 2 ? w / 2 : -w / 2);
      const pz = side < 2 ? z + (side === 0 ? d / 2 : -d / 2) : z + t * d;
      const nx = side === 2 ? 1 : side === 3 ? -1 : 0;
      const nz = side === 0 ? 1 : side === 1 ? -1 : 0;
      const spd = (intense ? 2.4 : 1.5) + Math.random() * 1.8;
      this.spawnParticle({
        x: px, y: y + 0.02, z: pz,
        vx: nx * spd + (Math.random() - 0.5) * 0.6,
        vy: 1.4 + Math.random() * (intense ? 3.2 : 2.1),
        vz: nz * spd + (Math.random() - 0.5) * 0.6,
        scale: 0.045 + Math.random() * 0.045,
        life: 0.46 + Math.random() * 0.28,
        gravity: 11,
        color: palette[i % palette.length],
      });
    }
    this.spawnPerfectRing(x, y, z, w, d, colorHex, intense);
  }

  emitMilestoneBurst(x, y, z, w, d) {
    this.emitPerfectBurst(x, y, z, w, d, '#059669', true);
    this.spawnPerfectRing(x, y + 0.22, z, w * 1.06, d * 1.06, '#059669', true);
  }

  spawnPerfectRing(x, y, z, w, d, colorHex = '#2563eb', intense = false) {
    const group = new THREE.Group();
    group.position.set(x, y + 0.012, z);
    const th = intense ? 0.11 : 0.075;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex, transparent: true, opacity: intense ? 0.92 : 0.78,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const geoH = new THREE.PlaneGeometry(w + th * 2, th);
    const geoV = new THREE.PlaneGeometry(th, d);
    [[geoH, 0, -d / 2 - th / 2], [geoH, 0, d / 2 + th / 2], [geoV, w / 2 + th / 2, 0], [geoV, -w / 2 - th / 2, 0]]
      .forEach(([g, bx, bz]) => {
        const m = new THREE.Mesh(g, mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(bx, 0, bz);
        group.add(m);
      });
    this.scene.add(group);
    this.rings.push({ group, mat, geos: [geoH, geoV], age: 0, dur: intense ? 0.72 : 0.52, maxScale: intense ? 1.56 : 1.36, opacity: intense ? 0.92 : 0.78 });
  }

  update(dt) {
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.vrx * dt; p.ry += p.vry * dt; p.rz += p.vrz * dt;
      const t = p.age / p.life;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rx, p.ry, p.rz);
      this.dummy.scale.setScalar(p.scale * (1 - t * t));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const t = Math.min(1, r.age / r.dur);
      const e = easeOutCubic(t);
      const sc = 1 + (r.maxScale - 1) * e;
      r.group.scale.set(sc, 1, sc);
      r.mat.opacity = r.opacity * (1 - e);
      if (t >= 1) {
        this.scene.remove(r.group);
        r.geos.forEach((g) => g.dispose());
        r.mat.dispose();
        this.rings.splice(i, 1);
      }
    }
  }

  clear() {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
      this.mesh.setMatrixAt(i, zero);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.rings.forEach((r) => { this.scene.remove(r.group); r.geos.forEach((g) => g.dispose()); r.mat.dispose(); });
    this.rings.length = 0;
  }
}
