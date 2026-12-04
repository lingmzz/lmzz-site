import * as THREE from 'three';
import { easeOutCubic } from '../../../src/shared/core.js';

export class VfxSystem {
  constructor(parentGroup) {
    this.group = new THREE.Group();
    parentGroup.add(this.group);
    this.particles = [];
    this.rings = [];
    this._boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this._ringGeo = new THREE.RingGeometry(0.76, 1.0, 40);
    this._matCache = new Map();
  }

  _getMat(hex, roughness = 0.45) {
    const key = `${hex}_${roughness}`;
    let m = this._matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.08 });
      this._matCache.set(key, m);
    }
    return m;
  }

  _spawn(origin, palette, count, cfg) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this._boxGeo, this._getMat(palette[i % palette.length], cfg.roughness));
      const [sx, sy, sz] = cfg.scale();
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * cfg.spreadX,
        origin.y + cfg.offsetY + Math.random() * cfg.spreadY,
        origin.z + (Math.random() - 0.5) * cfg.spreadZ
      );
      mesh.castShadow = true;

      const ang = Math.random() * Math.PI * 2;
      const spd = cfg.spdMin + Math.random() * cfg.spdRange;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd, vy: cfg.vyMin + Math.random() * cfg.vyRange, vz: Math.sin(ang) * spd,
        rx: (Math.random() - 0.5) * cfg.spin, ry: (Math.random() - 0.5) * cfg.spin, rz: (Math.random() - 0.5) * cfg.spin,
        age: 0, maxLife: cfg.lifeMin + Math.random() * cfg.lifeRange,
        gravity: cfg.gravity, sx, sy, sz, floorY: cfg.floorY ?? sy * 0.5, drag: cfg.drag || 0
      });
    }
  }

  spawnBurst(origin, colors, { count = 18, speed = 4.2, size = 0.14, life = 1.0, gravity = 12 } = {}) {
    this._spawn(origin, Array.isArray(colors) ? colors : [colors], count, {
      roughness: 0.45, spreadX: 0.25, offsetY: 0, spreadY: 0.2, spreadZ: 0.25,
      scale: () => [size * (0.55 + Math.random() * 0.9), size * (0.45 + Math.random() * 0.8), size * (0.55 + Math.random() * 0.9)],
      spdMin: speed * 0.45, spdRange: speed * 0.8, vyMin: speed * 0.55, vyRange: speed * 0.75,
      spin: 12, lifeMin: life * 0.7, lifeRange: life * 0.5, gravity
    });
  }

  spawnConfetti(origin, count = 64) {
    this._spawn(origin, [0x2563eb, 0xdc2626, 0x059669, 0xd97706, 0x111111], count, {
      roughness: 0.35, spreadX: 3.6, offsetY: 0.4, spreadY: 0.8, spreadZ: 1.4,
      scale: () => [0.09 + Math.random() * 0.12, 0.025 + Math.random() * 0.04, 0.14 + Math.random() * 0.14],
      spdMin: 1.6, spdRange: 3.6, vyMin: 4.2, vyRange: 4.5,
      spin: 14, lifeMin: 2.2, lifeRange: 1.1, gravity: 7.5, floorY: 0.03, drag: 0.985
    });
  }

  spawnRing(origin, color = 0x2563eb, { maxRadius = 1.1, duration = 0.45, normalUp = true } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this._ringGeo, mat);
    mesh.position.copy(origin);
    if (normalUp) { mesh.rotation.x = -Math.PI / 2; mesh.position.y = Math.max(mesh.position.y, 0.02); }
    mesh.scale.setScalar(0.15);
    this.group.add(mesh);
    this.rings.push({ mesh, age: 0, duration, maxRadius });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxLife) { this.group.remove(p.mesh); this.particles.splice(i, 1); continue; }

      p.vy -= p.gravity * dt;
      if (p.drag) { const d = Math.pow(p.drag, dt * 60); p.vx *= d; p.vy *= d; p.vz *= d; }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      if (p.mesh.position.y < p.floorY) {
        p.mesh.position.y = p.floorY;
        p.vy = -p.vy * 0.42; p.vx *= 0.78; p.vz *= 0.78;
        p.rx *= 0.65; p.ry *= 0.65; p.rz *= 0.65;
      }
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      p.mesh.rotation.z += p.rz * dt;

      const t = p.age / p.maxLife;
      const sh = t > 0.65 ? Math.max(0.001, 1 - (t - 0.65) / 0.35) : 1;
      p.mesh.scale.set(p.sx * sh, p.sy * sh, p.sz * sh);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const t = r.age / r.duration;
      if (t >= 1) { this.group.remove(r.mesh); r.mesh.material.dispose(); this.rings.splice(i, 1); continue; }
      r.mesh.scale.setScalar(0.15 + easeOutCubic(t) * r.maxRadius);
      r.mesh.material.opacity = 0.85 * (1 - t);
    }
  }

  clear() {
    for (const p of this.particles) this.group.remove(p.mesh);
    this.particles = [];
    for (const r of this.rings) { this.group.remove(r.mesh); r.mesh.material.dispose(); }
    this.rings = [];
  }
}
