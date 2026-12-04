import { clamp } from '../../../src/shared/core.js';

// 8x sub-stepped 2D-on-table pinball physics engine (1:1 shared geometry with scene.js)
export const TABLE = {
  leftX: -3.3, rightX: 3.3, dividerX: 2.62, dividerHalfThick: 0.06,
  topZ: -6.0, bottomZ: 6.1, archCenterZ: -3.55, archRx: 3.3, archRz: 2.45,
  mainCenterX: -0.34, plungerX: 2.96, plungerRestZ: 4.82, plungerFloorZ: 5.08,
  drainZ: 5.75, ballRadius: 0.22, gravity: 12.6, maxSpeed: 26.5, substeps: 8
};

export const FLIPPER_SPEC = {
  length: 1.05, rPivot: 0.15, rTip: 0.1,
  restAngle: (-26 * Math.PI) / 180, activeAngle: (28 * Math.PI) / 180,
  upSpeed: 19.0, downSpeed: 12.0,
  leftPivot: { x: TABLE.mainCenterX - 1.38, z: 4.42 },
  rightPivot: { x: TABLE.mainCenterX + 1.38, z: 4.42 }
};

export const BUMPERS_SPEC = [
  { id: '404', label: '404', x: -1.42, z: -1.72, radius: 0.55, color: '#dc2626', points: 150 },
  { id: '502', label: '502', x: 0.74, z: -1.72, radius: 0.55, color: '#d97706', points: 150 },
  { id: '200', label: '200', x: -0.34, z: -0.14, radius: 0.59, color: '#2563eb', points: 200 }
];

export const TARGETS_SPEC = [
  { index: 0, letter: 'L', x: -2.02, z: -3.78, angle: 0.22, halfW: 0.31, halfD: 0.13, points: 250 },
  { index: 1, letter: 'M', x: -0.9, z: -4.12, angle: 0.08, halfW: 0.31, halfD: 0.13, points: 250 },
  { index: 2, letter: 'Z', x: 0.22, z: -4.12, angle: -0.08, halfW: 0.31, halfD: 0.13, points: 250 },
  { index: 3, letter: 'Z', x: 1.34, z: -3.78, angle: -0.22, halfW: 0.31, halfD: 0.13, points: 250 }
];

export const SLINGSHOTS_SPEC = [
  { id: 'left', color: '#2563eb', points: 75, verts: [{ x: -2.6, z: 1.55 }, { x: -2.6, z: 2.86 }, { x: -1.8, z: 3.16 }] },
  { id: 'right', color: '#dc2626', points: 75, verts: [{ x: 1.92, z: 1.55 }, { x: 1.92, z: 2.86 }, { x: 1.12, z: 3.16 }] }
];

export const POSTS_SPEC = [
  { x: -2.62, z: -4.42, radius: 0.16 }, { x: -2.86, z: -3.05, radius: 0.15 },
  { x: -2.72, z: -1.65, radius: 0.15 }, { x: 2.04, z: -1.65, radius: 0.15 },
  { x: -2.72, z: 0.15, radius: 0.13 }, { x: 2.04, z: 0.15, radius: 0.13 }
];

export const ONE_WAY_GATE = { ax: TABLE.dividerX, az: -3.62, bx: 3.18, bz: -4.2 };
export const DIVIDER_TOP_POST = { x: TABLE.dividerX, z: -3.62, radius: TABLE.dividerHalfThick };

export function buildTableSegments() {
  const segs = [];
  const add = (ax, az, bx, bz, restitution = 0.56, tag = 'wall') => segs.push({ ax, az, bx, bz, restitution, tag });
  const archSteps = 22;
  for (let i = 0; i < archSteps; i++) {
    const t0 = (i / archSteps) * Math.PI, t1 = ((i + 1) / archSteps) * Math.PI;
    add(Math.cos(t0) * TABLE.archRx, TABLE.archCenterZ - Math.sin(t0) * TABLE.archRz,
        Math.cos(t1) * TABLE.archRx, TABLE.archCenterZ - Math.sin(t1) * TABLE.archRz, 0.52, 'arch');
  }
  const divL = TABLE.dividerX - TABLE.dividerHalfThick, divR = TABLE.dividerX + TABLE.dividerHalfThick;
  add(TABLE.leftX, TABLE.archCenterZ, TABLE.leftX, TABLE.bottomZ, 0.55, 'outer');
  add(TABLE.rightX, TABLE.archCenterZ, TABLE.rightX, TABLE.bottomZ, 0.45, 'outer');
  add(divL, -3.62, divL, 5.9, 0.55, 'divider');
  add(divR, -3.62, divR, 5.9, 0.35, 'divider');
  add(TABLE.leftX, 3.65, FLIPPER_SPEC.leftPivot.x, FLIPPER_SPEC.leftPivot.z, 0.32, 'inlane');
  add(divL, 3.65, FLIPPER_SPEC.rightPivot.x, FLIPPER_SPEC.rightPivot.z, 0.32, 'inlane');
  add(divR, TABLE.plungerFloorZ, TABLE.rightX, TABLE.plungerFloorZ, 0.2, 'plunger-floor');
  return segs;
}

export const STATIC_SEGMENTS = buildTableSegments();

function closestPointOnSegment(px, pz, ax, az, bx, bz) {
  const abx = bx - ax, abz = bz - az, lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-8) return { cx: ax, cz: az, t: 0 };
  const t = clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1);
  return { cx: ax + abx * t, cz: az + abz * t, t };
}

export class PinballPhysics {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.nextBallId = 1;
    this.flippers = {
      left: { side: 'left', pivotX: FLIPPER_SPEC.leftPivot.x, pivotZ: FLIPPER_SPEC.leftPivot.z, angle: FLIPPER_SPEC.restAngle, omega: 0 },
      right: { side: 'right', pivotX: FLIPPER_SPEC.rightPivot.x, pivotZ: FLIPPER_SPEC.rightPivot.z, angle: FLIPPER_SPEC.restAngle, omega: 0 }
    };
    this.targetsLit = TARGETS_SPEC.map(() => false);
    this.targetCooldowns = TARGETS_SPEC.map(() => 0);
    this.bumperPulses = BUMPERS_SPEC.map(() => 0);
    this.slingshotPulses = SLINGSHOTS_SPEC.map(() => 0);
    this.reset();
  }

  reset() {
    this.balls = [];
    this.leftPressed = this.rightPressed = false;
    this.flippers.left.angle = this.flippers.right.angle = FLIPPER_SPEC.restAngle;
    this.flippers.left.omega = this.flippers.right.omega = 0;
    this.targetsLit.fill(false);
    this.targetCooldowns.fill(0);
    this.bumperPulses.fill(0);
    this.slingshotPulses.fill(0);
    this.targetResetTimer = this.plungerCompression = 0;
  }

  spawnBallInChute() {
    const ball = { id: this.nextBallId++, x: TABLE.plungerX, z: TABLE.plungerRestZ, vx: 0, vz: 0, inChute: true, readyToLaunch: true, stallTime: 0 };
    this.balls.push(ball);
    return ball;
  }

  spawnMultiballExtras(count = 2) {
    const spawned = [];
    for (let i = 0; i < count; i++) {
      const sign = i % 2 === 0 ? -1 : 1;
      const ball = {
        id: this.nextBallId++, x: TABLE.mainCenterX + sign * (0.55 + i * 0.25), z: -5.15,
        vx: sign * (3.6 + Math.random() * 2.2), vz: 2.2 + Math.random() * 1.4,
        inChute: false, readyToLaunch: false, stallTime: 0
      };
      this.balls.push(ball);
      spawned.push(ball);
    }
    return spawned;
  }

  hasBallWaitingInChute() { return this.balls.some((b) => b.inChute && b.readyToLaunch); }

  launchChuteBall() {
    let launched = false;
    for (const ball of this.balls) {
      if (ball.inChute && ball.readyToLaunch) {
        ball.readyToLaunch = false;
        ball.vz = -(18.4 + Math.random() * 2.4);
        ball.vx = (Math.random() - 0.5) * 0.25;
        this.plungerCompression = 1.0;
        launched = true;
      }
    }
    return launched;
  }

  setFlipperInput(side, pressed) {
    const key = side === 'left' ? 'leftPressed' : 'rightPressed';
    if (this[key] !== pressed) {
      this[key] = pressed;
      this.callbacks.onFlipperToggle?.(side, pressed);
    }
  }

  step(dt) {
    const cDt = Math.min(dt, 0.033);
    const subDt = cDt / TABLE.substeps;

    for (let i = 0; i < this.bumperPulses.length; i++) this.bumperPulses[i] = Math.max(0, this.bumperPulses[i] - cDt * 5.2);
    for (let i = 0; i < this.slingshotPulses.length; i++) this.slingshotPulses[i] = Math.max(0, this.slingshotPulses[i] - cDt * 6.0);
    for (let i = 0; i < this.targetCooldowns.length; i++) this.targetCooldowns[i] = Math.max(0, this.targetCooldowns[i] - cDt);
    if (this.targetResetTimer > 0 && (this.targetResetTimer -= cDt) <= 0) {
      this.targetsLit.fill(false);
      this.callbacks.onTargetsReset?.();
    }
    if (this.plungerCompression > 0) this.plungerCompression = Math.max(0, this.plungerCompression - cDt * 4.5);

    for (let s = 0; s < TABLE.substeps; s++) {
      this._stepFlippers(subDt);
      this._stepBalls(subDt);
    }

    const drained = [];
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.inChute) continue;
      if (b.z > TABLE.drainZ) { drained.push(b.id); this.balls.splice(i, 1); }
      else if (b.vx * b.vx + b.vz * b.vz < 0.08) {
        if ((b.stallTime += cDt) > 1.05) {
          b.vx += (TABLE.mainCenterX - b.x) * 1.8 + (Math.random() - 0.5) * 2.5;
          b.vz -= 3.8;
          b.stallTime = 0;
        }
      } else b.stallTime = 0;
    }
    for (const id of drained) this.callbacks.onBallDrained?.(id, this.balls.length);
  }

  _stepFlippers(dt) {
    for (const [f, pressed] of [[this.flippers.left, this.leftPressed], [this.flippers.right, this.rightPressed]]) {
      const prev = f.angle;
      f.angle = pressed
        ? Math.min(FLIPPER_SPEC.activeAngle, f.angle + FLIPPER_SPEC.upSpeed * dt)
        : Math.max(FLIPPER_SPEC.restAngle, f.angle - FLIPPER_SPEC.downSpeed * dt);
      f.omega = (f.angle - prev) / dt;
    }
  }

  _stepBalls(dt) {
    const R = TABLE.ballRadius, maxSpdSq = TABLE.maxSpeed * TABLE.maxSpeed;
    for (const ball of this.balls) {
      if (ball.inChute && ball.readyToLaunch) {
        ball.x = TABLE.plungerX; ball.z = TABLE.plungerRestZ; ball.vx = ball.vz = 0;
        continue;
      }
      const drag = 1 - 0.045 * dt;
      ball.vz = (ball.vz + TABLE.gravity * dt) * drag;
      ball.vx *= drag;
      ball.x += ball.vx * dt;
      ball.z += ball.vz * dt;

      if (ball.inChute && ball.x < TABLE.dividerX - 0.12) ball.inChute = false;
      if (ball.inChute && ball.z >= TABLE.plungerRestZ - 0.02 && Math.abs(ball.vz) < 1.2) {
        ball.z = TABLE.plungerRestZ; ball.vx = ball.vz = 0; ball.readyToLaunch = true;
        continue;
      }

      for (const s of STATIC_SEGMENTS) this._collideBallSegment(ball, s.ax, s.az, s.bx, s.bz, s.restitution, s.tag);
      if (!ball.inChute) this._collideBallSegment(ball, ONE_WAY_GATE.ax, ONE_WAY_GATE.az, ONE_WAY_GATE.bx, ONE_WAY_GATE.bz, 0.55, 'gate');
      this._collideBallPost(ball, DIVIDER_TOP_POST.x, DIVIDER_TOP_POST.z, DIVIDER_TOP_POST.radius, 0.55);
      for (const p of POSTS_SPEC) this._collideBallPost(ball, p.x, p.z, p.radius, 0.72);
      for (let i = 0; i < BUMPERS_SPEC.length; i++) this._collideBallBumper(ball, BUMPERS_SPEC[i], i);
      for (let i = 0; i < SLINGSHOTS_SPEC.length; i++) this._collideBallSlingshot(ball, SLINGSHOTS_SPEC[i], i);
      for (let i = 0; i < TARGETS_SPEC.length; i++) this._collideBallTarget(ball, TARGETS_SPEC[i], i);
      this._collideBallFlipper(ball, this.flippers.left);
      this._collideBallFlipper(ball, this.flippers.right);

      const speedSq = ball.vx * ball.vx + ball.vz * ball.vz;
      if (speedSq > maxSpdSq) { const sc = TABLE.maxSpeed / Math.sqrt(speedSq); ball.vx *= sc; ball.vz *= sc; }
      if (ball.x < TABLE.leftX + R) { ball.x = TABLE.leftX + R; if (ball.vx < 0) ball.vx *= -0.5; }
      else if (ball.x > TABLE.rightX - R) { ball.x = TABLE.rightX - R; if (ball.vx > 0) ball.vx *= -0.5; }
      if (ball.z < TABLE.topZ + R) { ball.z = TABLE.topZ + R; if (ball.vz < 0) ball.vz *= -0.5; }
    }

    // Ball-to-ball collisions during Multiball
    const n = this.balls.length, minDist = R * 2, minDistSq = minDist * minDist;
    for (let i = 0; i < n; i++) {
      const a = this.balls[i];
      if (a.readyToLaunch) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.balls[j];
        if (b.readyToLaunch) continue;
        const dx = b.x - a.x, dz = b.z - a.z, dSq = dx * dx + dz * dz;
        if (dSq < minDistSq && dSq > 1e-8) {
          const dist = Math.sqrt(dSq), nx = dx / dist, nz = dz / dist, ov = (minDist - dist) * 0.5;
          a.x -= nx * ov; a.z -= nz * ov; b.x += nx * ov; b.z += nz * ov;
          const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
          if (vn < 0) { const jImp = -0.925 * vn; a.vx -= jImp * nx; a.vz -= jImp * nz; b.vx += jImp * nx; b.vz += jImp * nz; }
        }
      }
    }
  }

  _collideBallSegment(ball, ax, az, bx, bz, e, tag) {
    const { cx, cz } = closestPointOnSegment(ball.x, ball.z, ax, az, bx, bz);
    const dx = ball.x - cx, dz = ball.z - cz, dSq = dx * dx + dz * dz, R = TABLE.ballRadius;
    if (dSq >= R * R || dSq < 1e-10) return false;
    const dist = Math.sqrt(dSq), nx = dx / dist, nz = dz / dist;
    ball.x += nx * (R - dist); ball.z += nz * (R - dist);
    const vn = ball.vx * nx + ball.vz * nz;
    if (vn >= 0) return false;
    ball.vx -= (1 + e) * vn * nx; ball.vz -= (1 + e) * vn * nz;
    if (Math.abs(vn) > 2.4 && tag !== 'inlane' && tag !== 'plunger-floor') this.callbacks.onWallHit?.(Math.abs(vn), cx, cz);
    return true;
  }

  _collideBallPost(ball, px, pz, pr, e) {
    const dx = ball.x - px, dz = ball.z - pz, minD = TABLE.ballRadius + pr, dSq = dx * dx + dz * dz;
    if (dSq >= minD * minD || dSq < 1e-10) return false;
    const dist = Math.sqrt(dSq), nx = dx / dist, nz = dz / dist;
    ball.x = px + nx * minD; ball.z = pz + nz * minD;
    const vn = ball.vx * nx + ball.vz * nz;
    if (vn >= 0) return false;
    ball.vx -= (1 + e) * vn * nx; ball.vz -= (1 + e) * vn * nz;
    if (Math.abs(vn) > 2.2) this.callbacks.onWallHit?.(Math.abs(vn), px + nx * pr, pz + nz * pr);
    return true;
  }

  _collideBallBumper(ball, bumper, index) {
    const dx = ball.x - bumper.x, dz = ball.z - bumper.z, minD = TABLE.ballRadius + bumper.radius, dSq = dx * dx + dz * dz;
    if (dSq >= minD * minD || dSq < 1e-10) return;
    const dist = Math.sqrt(dSq), nx = dx / dist, nz = dz / dist;
    ball.x = bumper.x + nx * (minD + 0.004); ball.z = bumper.z + nz * (minD + 0.004);
    const vn = ball.vx * nx + ball.vz * nz;
    const kick = clamp(Math.abs(vn) * 1.15 + 7.2, 12.2, 16.0);
    const tx = -nz, tz = nx, vt = (ball.vx * tx + ball.vz * tz) * 0.65 + (Math.random() - 0.5) * 1.4;
    ball.vx = nx * kick + tx * vt; ball.vz = nz * kick + tz * vt;
    this.bumperPulses[index] = 1.0;
    this.callbacks.onBumperHit?.(index, bumper, bumper.x + nx * bumper.radius, bumper.z + nz * bumper.radius);
  }

  _collideBallSlingshot(ball, sling, index) {
    const [v0, v1, v2] = sling.verts;
    if (this._collideSlingshotKicker(ball, v0, v2, sling, index)) return;
    this._collideBallSegment(ball, v0.x, v0.z, v1.x, v1.z, 0.52, 'sling-side');
    this._collideBallSegment(ball, v1.x, v1.z, v2.x, v2.z, 0.52, 'sling-side');
  }

  _collideSlingshotKicker(ball, a, b, sling, index) {
    const { cx, cz } = closestPointOnSegment(ball.x, ball.z, a.x, a.z, b.x, b.z);
    const dx = ball.x - cx, dz = ball.z - cz, dSq = dx * dx + dz * dz, R = TABLE.ballRadius + 0.05;
    if (dSq >= R * R || dSq < 1e-10) return false;
    const dist = Math.sqrt(dSq), nx = dx / dist, nz = dz / dist;
    ball.x = cx + nx * (R + 0.004); ball.z = cz + nz * (R + 0.004);
    const vn = ball.vx * nx + ball.vz * nz;
    if (vn >= 0) return false;
    if ((TABLE.mainCenterX - cx) * nx > 0 && Math.abs(vn) > 1.2) {
      const kick = clamp(Math.abs(vn) * 1.1 + 6.5, 10.8, 14.5), tx = -nz, tz = nx, vt = (ball.vx * tx + ball.vz * tz) * 0.7;
      ball.vx = nx * kick + tx * vt; ball.vz = nz * kick + tz * vt;
      this.slingshotPulses[index] = 1.0;
      this.callbacks.onSlingshotHit?.(index, sling, cx, cz);
    } else {
      ball.vx -= 1.55 * vn * nx; ball.vz -= 1.55 * vn * nz;
    }
    return true;
  }

  _collideBallTarget(ball, target, index) {
    const cos = Math.cos(-target.angle), sin = Math.sin(-target.angle);
    const rx = ball.x - target.x, rz = ball.z - target.z;
    const lx = rx * cos - rz * sin, lz = rx * sin + rz * cos;
    const dlx = lx - clamp(lx, -target.halfW, target.halfW), dlz = lz - clamp(lz, -target.halfD, target.halfD);
    const dSq = dlx * dlx + dlz * dlz, R = TABLE.ballRadius;
    if (dSq >= R * R) return;

    let nlx = 0, nlz = 0, pen = 0;
    if (dSq > 1e-10) { const dist = Math.sqrt(dSq); nlx = dlx / dist; nlz = dlz / dist; pen = R - dist; }
    else {
      const ox = target.halfW - Math.abs(lx), oz = target.halfD - Math.abs(lz);
      if (ox < oz) { nlx = lx >= 0 ? 1 : -1; pen = ox + R; } else { nlz = lz >= 0 ? 1 : -1; pen = oz + R; }
    }

    const wCos = Math.cos(target.angle), wSin = Math.sin(target.angle);
    const nx = nlx * wCos - nlz * wSin, nz = nlx * wSin + nlz * wCos;
    ball.x += nx * (pen + 0.003); ball.z += nz * (pen + 0.003);

    const vn = ball.vx * nx + ball.vz * nz;
    if (vn < 0) {
      ball.vx = ball.vx - 1.85 * vn * nx + nx * 1.4;
      ball.vz = ball.vz - 1.85 * vn * nz + nz * 1.4;
      if (this.targetCooldowns[index] <= 0 && nlz > -0.25) {
        this.targetCooldowns[index] = 0.24;
        const wasLit = this.targetsLit[index];
        this.targetsLit[index] = true;
        const allLit = this.targetsLit.every(Boolean);
        this.callbacks.onTargetHit?.(index, target, !wasLit, allLit, ball.x - nx * R, ball.z - nz * R);
        if (allLit && this.targetResetTimer <= 0) this.targetResetTimer = 2.0;
      }
    }
  }

  _collideBallFlipper(ball, flipper) {
    const dir = flipper.side === 'left' ? 1 : -1, cos = Math.cos(flipper.angle), sin = Math.sin(flipper.angle);
    const { cx, cz, t } = closestPointOnSegment(ball.x, ball.z, flipper.pivotX, flipper.pivotZ, flipper.pivotX + dir * cos * FLIPPER_SPEC.length, flipper.pivotZ - sin * FLIPPER_SPEC.length);
    const minD = TABLE.ballRadius + FLIPPER_SPEC.rPivot + (FLIPPER_SPEC.rTip - FLIPPER_SPEC.rPivot) * t;
    const dx = ball.x - cx, dz = ball.z - cz, dSq = dx * dx + dz * dz;
    if (dSq >= minD * minD || dSq < 1e-10) return;

    const dist = Math.sqrt(dSq), nx = dx / dist, nz = dz / dist;
    ball.x = cx + nx * (minD + 0.002); ball.z = cz + nz * (minD + 0.002);

    const arm = t * FLIPPER_SPEC.length;
    const relVn = (ball.vx - flipper.omega * arm * (-dir * sin)) * nx + (ball.vz - flipper.omega * arm * (-cos)) * nz;
    if (relVn < 0) {
      const up = flipper.omega > 0.5, e = up ? 0.58 : 0.36;
      ball.vx -= (1 + e) * relVn * nx; ball.vz -= (1 + e) * relVn * nz;
      if (up) {
        const extra = 3.2 * (0.45 + 0.72 * t);
        ball.vx += nx * extra * 0.45 + (-dir * sin) * extra * 0.35;
        ball.vz += nz * extra * 0.55 - cos * extra * 0.55;
        this.callbacks.onFlipperHit?.(flipper.side, cx, cz);
      }
    }
  }
}
