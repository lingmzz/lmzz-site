import * as THREE from 'three';

const MAX_SHARDS = 560;
const MAX_RINGS = 24;

export class DebrisSystem {
  constructor(scene) {
    this.scene = scene;
    this.dummy = new THREE.Object3D();
    this.tempColor = new THREE.Color();

    // Pooled 3D voxel shards rendered in a single InstancedMesh draw call
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.08
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_SHARDS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;

    this.shards = [];
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shards.push({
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
        size: 0.06,
        life: 0,
        maxLife: 1
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.tempColor.setHex(0x111111));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.scene.add(this.mesh);
    this.cursor = 0;

    // Expanding ink shockwave rings on paper plane
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.76, 1.0, 32);
    for (let i = 0; i < MAX_RINGS; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x111111,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.visible = false;
      ringMesh.position.z = 0.015;
      this.scene.add(ringMesh);
      this.rings.push({
        mesh: ringMesh,
        mat: ringMat,
        active: false,
        life: 0,
        maxLife: 0.35,
        maxRadius: 0.6
      });
    }
    this.ringCursor = 0;
  }

  spawnShatter(x, y, z, w, h, impactVx, impactVy, accentHex, count = 14) {
    const palette = [0x141414, 0x141414, 0xe5e7eb, accentHex];

    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_SHARDS;
      const s = this.shards[idx];

      s.active = true;
      s.x = x + (Math.random() - 0.5) * w * 0.9;
      s.y = y + (Math.random() - 0.5) * h * 0.85;
      s.z = Math.max(0.05, z * (0.4 + Math.random() * 0.6));

      const spreadAngle = Math.random() * Math.PI * 2;
      const burstSpeed = 0.9 + Math.random() * 2.4;
      s.vx = Math.cos(spreadAngle) * burstSpeed + impactVx * 0.22;
      s.vy = Math.sin(spreadAngle) * burstSpeed + impactVy * 0.22;
      s.vz = 1.5 + Math.random() * 2.2;

      s.rx = Math.random() * Math.PI;
      s.ry = Math.random() * Math.PI;
      s.rz = Math.random() * Math.PI;
      s.vrx = (Math.random() - 0.5) * 14;
      s.vry = (Math.random() - 0.5) * 14;
      s.vrz = (Math.random() - 0.5) * 14;

      s.size = 0.045 + Math.random() * 0.055;
      s.life = 0;
      s.maxLife = 0.65 + Math.random() * 0.55;

      const colorHex = palette[i % palette.length];
      this.mesh.setColorAt(idx, this.tempColor.setHex(colorHex));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  spawnRing(x, y, colorHex = 0x111111, maxRadius = 0.55) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;

    r.active = true;
    r.life = 0;
    r.maxLife = 0.34;
    r.maxRadius = maxRadius;
    r.mat.color.setHex(colorHex);
    r.mat.opacity = 0.42;
    r.mesh.position.set(x, y, 0.018);
    r.mesh.scale.set(0.05, 0.05, 1);
    r.mesh.visible = true;
  }

  clear() {
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shards[i].active = false;
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
  }

  update(dt, bounds = null) {
    let dirty = false;
    const gravityZ = -13.5;
    const driftY = -1.6;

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

      s.vz += gravityZ * dt;
      s.vy += driftY * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      // Keep shards inside the arena rails so they never spill over the HUD
      if (bounds) {
        const r = s.size * 0.6;
        if (s.x < bounds.left + r) {
          s.x = bounds.left + r;
          s.vx = Math.abs(s.vx) * 0.45;
        } else if (s.x > bounds.right - r) {
          s.x = bounds.right - r;
          s.vx = -Math.abs(s.vx) * 0.45;
        }
        if (s.y > bounds.top - r) {
          s.y = bounds.top - r;
          s.vy = -Math.abs(s.vy) * 0.45;
        }
      }

      // Bounce on the white paper floor (z = 0)
      if (s.z < s.size * 0.5) {
        s.z = s.size * 0.5;
        if (s.vz < -0.4) {
          s.vz = -s.vz * 0.42;
          s.vx *= 0.72;
          s.vy *= 0.72;
        } else {
          s.vz = 0;
          s.vx *= 0.88;
          s.vy *= 0.88;
        }
      }

      s.rx += s.vrx * dt;
      s.ry += s.vry * dt;
      s.rz += s.vrz * dt;

      const t = s.life / s.maxLife;
      const scale = s.size * (t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3));
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.rotation.set(s.rx, s.ry, s.rz);
      this.dummy.scale.set(scale, scale, scale * 0.75);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const p = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - p, 3);
      const radius = 0.06 + r.maxRadius * eased;
      r.mesh.scale.set(radius, radius, 1);
      r.mat.opacity = 0.42 * (1 - p);
    }
  }
}
