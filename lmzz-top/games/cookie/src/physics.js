import { BOX, COOKIE_TIERS, MAX_TIER, OVERFLOW_LIMIT_SECONDS } from './tiers.js';

const GRAVITY = -28.0;
const SUBSTEPS = 6;
const SOLVER_ITERATIONS = 3;
const RESTITUTION_WALL = 0.24;
const RESTITUTION_FLOOR = 0.18;
const RESTITUTION_BODY = 0.16;
const BOUNCE_THRESHOLD = 1.45;
const FRICTION_BODY = 0.42;
const FRICTION_FLOOR = 0.58;
const FRICTION_WALL = 0.35;
const LINEAR_DAMPING = 0.996;
const ANGULAR_DAMPING = 0.965;
const ROLLING_DAMPING = 0.92;

/**
 * True 2D rigid-body circle solver with moment of inertia, contact-point friction,
 * multi-iteration stack stability, and natural rolling-to-rest settling.
 */
export class CookiePhysics {
  constructor(callbacks = {}) {
    this.bodies = [];
    this.nextId = 1;
    this.overflowTimer = 0;
    this.isOverflowing = false;
    this.gameOver = false;

    this.onBodyAdded = callbacks.onBodyAdded || (() => {});
    this.onBodyRemoved = callbacks.onBodyRemoved || (() => {});
    this.onMerge = callbacks.onMerge || (() => {});
    this.onImpact = callbacks.onImpact || (() => {});
    this.onGameOver = callbacks.onGameOver || (() => {});
  }

  reset() {
    for (const b of this.bodies) {
      this.onBodyRemoved(b);
    }
    this.bodies = [];
    this.overflowTimer = 0;
    this.isOverflowing = false;
    this.gameOver = false;
  }

  spawnCookie(tier, x, y, opts = {}) {
    const def = COOKIE_TIERS[tier];
    const halfW = BOX.width * 0.5;
    const clampedX = Math.max(-halfW + def.radius, Math.min(halfW - def.radius, x));
    const clampedY = Math.max(def.radius, y);
    const mass = Math.PI * def.radius * def.radius;
    const inertia = 0.5 * mass * def.radius * def.radius;

    const body = {
      id: this.nextId++,
      tier,
      radius: def.radius,
      mass,
      invMass: 1 / mass,
      inertia,
      invInertia: 1 / inertia,
      x: clampedX,
      y: clampedY,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      angle: opts.angle ?? (Math.random() - 0.5) * 0.25,
      omega: opts.omega || 0,
      age: 0,
      hasCollided: Boolean(opts.hasCollided),
      inContact: false,
      merged: false,
      scaleAnim: opts.isMerge ? 0.55 : 0.86
    };

    this.bodies.push(body);
    this.onBodyAdded(body);
    return body;
  }

  step(dt) {
    if (this.gameOver) return;

    const clampedDt = Math.min(dt, 0.05);
    const subDt = clampedDt / SUBSTEPS;
    const halfW = BOX.width * 0.5;
    const linDamp = Math.pow(LINEAR_DAMPING, subDt * 60);
    const angDamp = Math.pow(ANGULAR_DAMPING, subDt * 60);
    const rollDamp = Math.pow(ROLLING_DAMPING, subDt * 60);

    for (let s = 0; s < SUBSTEPS; s++) {
      // 1. Integrate gravity & velocities
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        if (b.merged) continue;

        b.vy += GRAVITY * subDt;
        b.vx *= linDamp;
        b.vy *= linDamp;
        b.omega *= b.inContact ? rollDamp : angDamp;
        b.inContact = false;

        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.angle += b.omega * subDt;
      }

      // 2. Detect identical-tier merges first, then solve multi-iteration rigid contacts
      const pendingMerges = [];
      const len = this.bodies.length;
      for (let i = 0; i < len; i++) {
        const a = this.bodies[i];
        if (a.merged) continue;
        for (let j = i + 1; j < len; j++) {
          const b = this.bodies[j];
          if (b.merged || a.tier !== b.tier) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.radius + b.radius;
          if (dx * dx + dy * dy < minDist * minDist) {
            a.merged = true;
            b.merged = true;
            pendingMerges.push([a, b]);
            break;
          }
        }
      }

      // 3. Multi-iteration Gauss-Seidel impulse + position solver for solid stacks
      for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
        const emitSound = iter === 0;

        for (let i = 0; i < len; i++) {
          const b = this.bodies[i];
          if (!b.merged) {
            this._resolveBounds(b, halfW, emitSound);
          }
        }

        for (let i = 0; i < len; i++) {
          const a = this.bodies[i];
          if (a.merged) continue;

          for (let j = i + 1; j < len; j++) {
            const b = this.bodies[j];
            if (b.merged) continue;

            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minDist = a.radius + b.radius;
            const distSq = dx * dx + dy * dy;
            if (distSq >= minDist * minDist) continue;

            a.hasCollided = true;
            b.hasCollided = true;
            a.inContact = true;
            b.inContact = true;

            let dist = Math.sqrt(distSq);
            let nx = 0;
            let ny = 1;
            if (dist > 0.0001) {
              nx = dx / dist;
              ny = dy / dist;
            } else {
              dist = 0.0001;
              nx = Math.random() > 0.5 ? 1 : -1;
              ny = 0;
            }

            const overlap = minDist - dist;
            const totalInvMass = a.invMass + b.invMass;

            // Baumgarte positional projection (crisp non-squishy stacks)
            const slop = 0.0008;
            const percent = 0.78;
            const corr = (Math.max(0, overlap - slop) * percent) / totalInvMass;
            a.x -= nx * corr * a.invMass;
            a.y -= ny * corr * a.invMass;
            b.x += nx * corr * b.invMass;
            b.y += ny * corr * b.invMass;

            // Normal relative velocity
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;

            if (velAlongNormal < 0) {
              const impactSpeed = -velAlongNormal;
              if (emitSound && impactSpeed > 2.4) {
                this.onImpact(impactSpeed, Math.max(a.tier, b.tier));
              }

              // Zero bounce on slow resting contacts so stacks stay rock steady
              const e = impactSpeed > BOUNCE_THRESHOLD ? RESTITUTION_BODY : 0;
              const jn = (-(1 + e) * velAlongNormal) / totalInvMass;
              const impX = jn * nx;
              const impY = jn * ny;

              a.vx -= impX * a.invMass;
              a.vy -= impY * a.invMass;
              b.vx += impX * b.invMass;
              b.vy += impY * b.invMass;

              // True contact-point tangential velocity (includes both angular velocities!)
              const tx = -ny;
              const ty = nx;
              const vt =
                (b.vx - a.vx) * tx +
                (b.vy - a.vy) * ty -
                b.omega * b.radius -
                a.omega * a.radius;

              const denomT =
                totalInvMass +
                a.radius * a.radius * a.invInertia +
                b.radius * b.radius * b.invInertia;
              let jt = -vt / denomT;
              const maxJt = jn * FRICTION_BODY;
              jt = Math.max(-maxJt, Math.min(maxJt, jt));

              a.vx -= jt * tx * a.invMass;
              a.vy -= jt * ty * a.invMass;
              b.vx += jt * tx * b.invMass;
              b.vy += jt * ty * b.invMass;

              // Apply consistent friction torques (strictly energy-dissipating, never perpetual spin)
              a.omega -= jt * a.radius * a.invInertia;
              b.omega -= jt * b.radius * b.invInertia;
            }
          }
        }
      }

      // Final wall/floor clamp after solver iterations
      for (let i = 0; i < len; i++) {
        const b = this.bodies[i];
        if (!b.merged) {
          this._resolveBounds(b, halfW, false);
        }
      }

      // 4. Process merges cleanly
      if (pendingMerges.length > 0) {
        this._processMerges(pendingMerges, halfW);
      }
    }

    // 5. Update ages, pop-in animation, realistic sleep settling, and overflow check
    let anyAboveLine = false;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      b.age += clampedDt;
      if (b.scaleAnim < 1) {
        b.scaleAnim = Math.min(1, b.scaleAnim + clampedDt * 5.4);
      }

      // Clamp runaway angular velocity and bring resting cookies cleanly to a full stop
      b.omega = Math.max(-9, Math.min(9, b.omega));
      const speedSq = b.vx * b.vx + b.vy * b.vy;
      if (b.inContact) {
        if (Math.abs(b.omega) < 0.08 && speedSq < 0.06) {
          b.omega *= 0.45;
          if (Math.abs(b.omega) < 0.025) b.omega = 0;
        }
        if (speedSq < 0.018 && Math.abs(b.omega) < 0.06) {
          b.vx *= 0.5;
          b.vy *= 0.5;
          if (speedSq < 0.0025) {
            b.vx = 0;
            b.vy = 0;
            b.omega = 0;
          }
        }
      }

      const settledCandidate = (b.hasCollided && b.age > 0.45) || (b.age > 1.1 && b.vy > -2.5);
      if (settledCandidate && b.y + b.radius > BOX.overflowY) {
        anyAboveLine = true;
      }
    }

    this.isOverflowing = anyAboveLine;
    if (anyAboveLine) {
      this.overflowTimer += clampedDt;
      if (this.overflowTimer >= OVERFLOW_LIMIT_SECONDS) {
        this.overflowTimer = OVERFLOW_LIMIT_SECONDS;
        this.gameOver = true;
        this.onGameOver();
      }
    } else {
      this.overflowTimer = Math.max(0, this.overflowTimer - clampedDt * 2.1);
    }
  }

  _resolveBounds(b, halfW, emitSound) {
    // Floor contact (normal = (0, 1), contact point = (0, -r))
    if (b.y - b.radius < 0) {
      b.y = b.radius;
      b.hasCollided = true;
      b.inContact = true;

      if (b.vy < 0) {
        const impact = -b.vy;
        if (emitSound && impact > 2.4) {
          this.onImpact(impact, b.tier);
        }
        const e = impact > BOUNCE_THRESHOLD ? RESTITUTION_FLOOR : 0;
        const jn = (1 + e) * impact * b.mass;
        b.vy = impact * e;

        // True floor contact-point friction (velocity at bottom = vx + omega * r)
        const vt = b.vx + b.omega * b.radius;
        const denomT = b.invMass + b.radius * b.radius * b.invInertia;
        let jt = -vt / denomT;
        const maxJt = Math.max(jn, b.mass * 0.65) * FRICTION_FLOOR;
        jt = Math.max(-maxJt, Math.min(maxJt, jt));

        b.vx += jt * b.invMass;
        b.omega += jt * b.radius * b.invInertia;
      }

      // Rolling resistance on floor so cookies decelerate smoothly to rest
      b.vx *= 0.985;
      b.omega *= 0.96;
      if (Math.abs(b.vx) < 0.025 && Math.abs(b.omega) < 0.06) {
        b.vx = 0;
        b.omega = 0;
      }
    }

    // Left wall (normal = (1, 0), contact point = (-r, 0))
    if (b.x - b.radius < -halfW) {
      b.x = -halfW + b.radius;
      b.hasCollided = true;
      b.inContact = true;

      if (b.vx < 0) {
        const impact = -b.vx;
        if (emitSound && impact > 2.4) this.onImpact(impact, b.tier);
        const e = impact > BOUNCE_THRESHOLD ? RESTITUTION_WALL : 0;
        const jn = (1 + e) * impact * b.mass;
        b.vx = impact * e;

        // Contact point on left side (-r, 0): vertical velocity = vy - omega * r
        const vt = b.vy - b.omega * b.radius;
        const denomT = b.invMass + b.radius * b.radius * b.invInertia;
        let jt = -vt / denomT;
        const maxJt = jn * FRICTION_WALL;
        jt = Math.max(-maxJt, Math.min(maxJt, jt));

        b.vy += jt * b.invMass;
        b.omega -= jt * b.radius * b.invInertia;
      }
    }

    // Right wall (normal = (-1, 0), contact point = (+r, 0))
    if (b.x + b.radius > halfW) {
      b.x = halfW - b.radius;
      b.hasCollided = true;
      b.inContact = true;

      if (b.vx > 0) {
        const impact = b.vx;
        if (emitSound && impact > 2.4) this.onImpact(impact, b.tier);
        const e = impact > BOUNCE_THRESHOLD ? RESTITUTION_WALL : 0;
        const jn = (1 + e) * impact * b.mass;
        b.vx = -impact * e;

        // Contact point on right side (+r, 0): vertical velocity = vy + omega * r
        const vt = b.vy + b.omega * b.radius;
        const denomT = b.invMass + b.radius * b.radius * b.invInertia;
        let jt = -vt / denomT;
        const maxJt = jn * FRICTION_WALL;
        jt = Math.max(-maxJt, Math.min(maxJt, jt));

        b.vy += jt * b.invMass;
        b.omega += jt * b.radius * b.invInertia;
      }
    }
  }

  _processMerges(pairs, halfW) {
    const removedIds = new Set();
    for (const [a, b] of pairs) {
      removedIds.add(a.id);
      removedIds.add(b.id);
    }
    this.bodies = this.bodies.filter((body) => {
      if (removedIds.has(body.id)) {
        this.onBodyRemoved(body);
        return false;
      }
      return true;
    });

    for (const [a, b] of pairs) {
      const mx = (a.x + b.x) * 0.5;
      const my = Math.min(a.y, b.y) * 0.62 + Math.max(a.y, b.y) * 0.38;
      const vx = (a.vx + b.vx) * 0.25;
      const vy = Math.max(1.2, (a.vy + b.vy) * 0.2 + 1.45);

      if (a.tier >= MAX_TIER) {
        this.onMerge({
          tier: MAX_TIER,
          supernova: true,
          x: mx,
          y: my,
          body: null
        });
        continue;
      }

      const nextTier = a.tier + 1;
      const nextR = COOKIE_TIERS[nextTier].radius;
      const clampedX = Math.max(-halfW + nextR, Math.min(halfW - nextR, mx));
      const clampedY = Math.max(nextR, my);

      const newBody = this.spawnCookie(nextTier, clampedX, clampedY, {
        vx,
        vy,
        angle: (a.angle + b.angle) * 0.5,
        omega: (a.omega + b.omega) * 0.2,
        hasCollided: true,
        isMerge: true
      });

      this.onMerge({
        tier: nextTier,
        supernova: false,
        x: clampedX,
        y: clampedY,
        body: newBody
      });
    }
  }
}
