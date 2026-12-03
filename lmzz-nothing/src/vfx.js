import * as THREE from 'three';

export class VfxSystem {
  constructor(parentGroup) {
    this.group = new THREE.Group();
    parentGroup.add(this.group);

    this.particles = [];
    this.rings = [];

    this._boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this._ringGeo = new THREE.RingGeometry(0.76, 1.0, 40);
  }

  spawnBurst(origin, colors, { count = 18, speed = 4.2, size = 0.14, life = 1.0, gravity = 12 } = {}) {
    const palette = Array.isArray(colors) ? colors : [colors];
    for (let i = 0; i < count; i++) {
      const col = palette[i % palette.length];
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.45,
        metalness: 0.08,
      });
      const mesh = new THREE.Mesh(this._boxGeo, mat);
      const sx = size * (0.55 + Math.random() * 0.9);
      const sy = size * (0.45 + Math.random() * 0.8);
      const sz = size * (0.55 + Math.random() * 0.9);
      mesh.scale.set(sx, sy, sz);
      mesh.position.copy(origin);
      mesh.position.x += (Math.random() - 0.5) * 0.25;
      mesh.position.y += Math.random() * 0.2;
      mesh.position.z += (Math.random() - 0.5) * 0.25;
      mesh.castShadow = true;

      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.8);
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        speed * (0.55 + Math.random() * 0.75),
        Math.sin(angle) * spd
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12
      );

      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel,
        rotVel,
        age: 0,
        maxLife: life * (0.7 + Math.random() * 0.5),
        gravity,
        baseScale: new THREE.Vector3(sx, sy, sz),
        floorY: sy * 0.5,
      });
    }
  }

  spawnConfetti(origin, count = 64) {
    const palette = [0x2563eb, 0xdc2626, 0x059669, 0xd97706, 0x111111];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: palette[i % palette.length],
        roughness: 0.35,
        metalness: 0.1,
      });
      const mesh = new THREE.Mesh(this._boxGeo, mat);
      const sx = 0.09 + Math.random() * 0.12;
      const sy = 0.025 + Math.random() * 0.04;
      const sz = 0.14 + Math.random() * 0.14;
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 3.6,
        origin.y + 0.4 + Math.random() * 0.8,
        origin.z + (Math.random() - 0.5) * 1.4
      );
      mesh.castShadow = true;

      const angle = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.6;
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        4.2 + Math.random() * 4.5,
        Math.sin(angle) * spd
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );

      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel,
        rotVel,
        age: 0,
        maxLife: 2.2 + Math.random() * 1.1,
        gravity: 7.5,
        baseScale: new THREE.Vector3(sx, sy, sz),
        floorY: 0.03,
        drag: 0.985,
      });
    }
  }

  spawnRing(origin, color = 0x2563eb, { maxRadius = 1.1, duration = 0.45, normalUp = true } = {}) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this._ringGeo, mat);
    mesh.position.copy(origin);
    if (normalUp) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = Math.max(mesh.position.y, 0.02);
    }
    mesh.scale.setScalar(0.15);
    this.group.add(mesh);
    this.rings.push({ mesh, age: 0, duration, maxRadius });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxLife) {
        this.group.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      if (p.drag) {
        p.vel.multiplyScalar(Math.pow(p.drag, dt * 60));
      }
      p.mesh.position.addScaledVector(p.vel, dt);

      if (p.mesh.position.y < p.floorY) {
        p.mesh.position.y = p.floorY;
        p.vel.y = -p.vel.y * 0.42;
        p.vel.x *= 0.78;
        p.vel.z *= 0.78;
        p.rotVel.multiplyScalar(0.65);
      }

      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;

      const t = p.age / p.maxLife;
      const shrink = t > 0.65 ? Math.max(0.001, 1 - (t - 0.65) / 0.35) : 1;
      p.mesh.scale.copy(p.baseScale).multiplyScalar(shrink);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const t = r.age / r.duration;
      if (t >= 1) {
        this.group.remove(r.mesh);
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.15 + ease * r.maxRadius);
      r.mesh.material.opacity = 0.85 * (1 - t);
    }
  }

  clear() {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      p.mesh.material.dispose();
    }
    this.particles = [];
    for (const r of this.rings) {
      this.group.remove(r.mesh);
      r.mesh.material.dispose();
    }
    this.rings = [];
  }
}
