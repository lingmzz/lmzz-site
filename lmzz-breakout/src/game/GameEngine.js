import * as THREE from 'three';
import { BrickFactory } from './BrickFactory.js';
import { SPECIAL_TYPES } from '../stages.js';

const BALL_RADIUS = 0.095;
const TRAIL_POINTS = 10;
const MAX_BALLS = 6;

const POWERUP_CONFIG = {
  multi: { color: 0x059669, label: '×3 MULTI', kind: 'octa' },
  wide: { color: 0x2563eb, label: 'WIDE', kind: 'capsule' },
  pierce: { color: 0xdc2626, label: 'PIERCE', kind: 'diamond' },
  slow: { color: 0xd97706, label: 'SLOW', kind: 'ring' }
};

export class GameEngine {
  constructor(sceneManager, debris, sound, callbacks) {
    this.sm = sceneManager;
    this.scene = sceneManager.scene;
    this.debris = debris;
    this.sound = sound;
    this.callbacks = callbacks;

    this.bricks = [];
    this.balls = [];
    this.powerups = [];
    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    // Paddle state
    this.paddle = {
      group: null,
      body: null,
      leftCap: null,
      rightCap: null,
      bodyMat: null,
      capMat: null,
      x: 0,
      targetX: 0,
      y: 0,
      w: 1.5,
      baseW: 1.5,
      h: 0.14,
      d: 0.18,
      startX: 0,
      startY: 0,
      startW: 5.0,
      hitSquash: 0
    };
    this._createPaddle();

    // Shared geometries/materials for balls & trails
    this.ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 20, 20);
    this.normalBallMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      roughness: 0.22,
      metalness: 0.65
    });
    this.pierceBallMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x991b1b,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.35
    });
    this.trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.72, 10, 10);

    // Aiming indicator (shown when waiting to serve after losing a life)
    this.aimGroup = new THREE.Group();
    this.aimDots = [];
    const aimGeo = new THREE.CircleGeometry(0.032, 12);
    const aimMat = new THREE.MeshBasicMaterial({ color: 0x9ca3af, transparent: true, opacity: 0.75 });
    for (let i = 0; i < 6; i++) {
      const d = new THREE.Mesh(aimGeo, aimMat);
      d.position.z = 0.02;
      this.aimGroup.add(d);
      this.aimDots.push(d);
    }
    this.aimGroup.visible = false;
    this.scene.add(this.aimGroup);

    // State
    this.running = false;
    this.awakening = false;
    this.awakenTime = 0;
    this.waitingToServe = false;
    this.ballLaunchedFromDot = false;
    this.launchDotPos = { x: 0, y: 0 };

    this.stageSpeedMul = 1.0;
    this.score = 0;
    this.lives = 3;
    this.combo = 0;
    this.maxCombo = 0;
    this.bricksBroken = 0;

    // Powerup timers
    this.timers = {
      wide: 0,
      pierce: 0,
      slow: 0
    };

    // Keyboard movement flags
    this.keys = { left: false, right: false };
    this.serveAngle = 0.25;

    // Stage mechanic timers
    this.patrolClock = 0;
    this.bossDetonateQueue = [];
    this.bossDetonateTimer = 0;
  }

  _createPaddle() {
    const group = new THREE.Group();
    const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x7a7a7a,
      roughness: 0.32,
      metalness: 0.38
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;

    const capGeo = new THREE.BoxGeometry(0.08, 1.04, 1.04);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.4,
      transparent: true,
      opacity: 0
    });
    const leftCap = new THREE.Mesh(capGeo, capMat);
    const rightCap = new THREE.Mesh(capGeo, capMat);
    leftCap.castShadow = true;
    rightCap.castShadow = true;

    group.add(body, leftCap, rightCap);
    group.visible = false;
    this.scene.add(group);

    this.paddle.group = group;
    this.paddle.body = body;
    this.paddle.leftCap = leftCap;
    this.paddle.rightCap = rightCap;
    this.paddle.bodyMat = bodyMat;
    this.paddle.capMat = capMat;
  }

  _syncPaddleMesh(w, h, d) {
    const p = this.paddle;
    p.body.scale.set(w, h, d);
    p.leftCap.scale.set(1, h, d);
    p.rightCap.scale.set(1, h, d);
    p.leftCap.position.set(-w / 2 + 0.04, 0, 0);
    p.rightCap.position.set(w / 2 - 0.04, 0, 0);

    const squashZ = 1 - p.hitSquash * 0.25;
    const squashY = 1 - p.hitSquash * 0.18;
    p.group.scale.set(1 + p.hitSquash * 0.06, squashY, squashZ);
    p.group.position.set(p.x, p.y, d * 0.5);
  }

  resetRunStats() {
    this.score = 0;
    this.lives = 3;
    this.combo = 0;
    this.maxCombo = 0;
    this.bricksBroken = 0;
    this.timers = { wide: 0, pierce: 0, slow: 0 };
  }

  clearStageEntities() {
    for (const b of this.bricks) {
      this.stageGroup.remove(b.mesh);
      BrickFactory.disposeBrick(b);
    }
    this.bricks = [];

    for (const ball of this.balls) this._removeBall(ball);
    this.balls = [];

    for (const pu of this.powerups) this._removePowerup(pu);
    this.powerups = [];
    this.aimGroup.visible = false;
    this.paddle.group.visible = false;
    this.debris.clear();
  }

  /**
   * Build 3D stage directly from currently laid-out DOM elements and start awakening!
   */
  loadAndAwakenStage(domLayout, stageConfig, clickWorldPos) {
    this.clearStageEntities();
    this.stageSpeedMul = stageConfig.ballSpeed || 1.0;
    this.timers = { wide: 0, pierce: 0, slow: 0 };
    this.combo = 0;

    // 1. Build 3D text bricks aligned 1:1 with DOM
    this.bricks = BrickFactory.buildFromDom(domLayout.tokens, this.sm);
    const originX = clickWorldPos ? clickWorldPos.x : 0;
    const originY = clickWorldPos ? clickWorldPos.y : 0;

    for (const b of this.bricks) {
      const dist = Math.hypot(b.x - originX, b.y - originY);
      b.extrudeDelay = Math.min(0.32, dist * 0.045);
      b.extrudeProgress = 0;
      this.stageGroup.add(b.mesh);
    }

    // 2. Measure <hr> for seamless morph into the 3D paddle
    const { arena } = this.sm;
    this.paddle.baseW = Math.min(arena.width * 0.24, 1.62);
    this.paddle.w = this.paddle.baseW;

    if (domLayout.hrEl) {
      const hrRect = domLayout.hrEl.getBoundingClientRect();
      const hrWorld = this.sm.rectToWorld(hrRect);
      this.paddle.startX = hrWorld.x;
      this.paddle.startY = hrWorld.y;
      this.paddle.startW = Math.min(hrWorld.w, arena.width - 0.16);
    } else {
      this.paddle.startX = 0;
      this.paddle.startY = 0;
      this.paddle.startW = arena.width * 0.6;
    }

    this.paddle.x = this.paddle.startX;
    this.paddle.targetX = this.paddle.startX;
    this.paddle.y = this.paddle.startY;
    this.paddle.bodyMat.color.setHex(0x7a7a7a);
    this.paddle.capMat.opacity = 0;
    this.paddle.group.visible = true;
    this._syncPaddleMesh(this.paddle.startW, 0.024, 0.01);

    // 3. Measure launch dot '.' for ball birth
    if (domLayout.launchDotEl) {
      const dotRect = domLayout.launchDotEl.getBoundingClientRect();
      const dotWorld = this.sm.rectToWorld(dotRect);
      this.launchDotPos = { x: dotWorld.x, y: dotWorld.y };
    } else {
      this.launchDotPos = { x: 0, y: arena.paddleY + 0.3 };
    }

    this.awakening = true;
    this.awakenTime = 0;
    this.patrolClock = 0;
    this.bossDetonateQueue = [];
    this.bossDetonateTimer = 0;
    this.ballLaunchedFromDot = false;
    this.waitingToServe = false;
    this.running = true;

    this.sm.snapTilt(0);
    this.sm.setTargetTilt(1);
    this.sound.playAwaken();
    this._emitHud();
  }

  _spawnBall(x, y, vx, vy) {
    if (this.balls.length >= MAX_BALLS) return null;

    const isPierce = this.timers.pierce > 0;
    const mesh = new THREE.Mesh(this.ballGeo, isPierce ? this.pierceBallMat : this.normalBallMat);
    mesh.castShadow = true;
    mesh.position.set(x, y, BALL_RADIUS + 0.04);
    this.scene.add(mesh);

    const trailMeshes = [];
    const trailHistory = [];
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const frac = 1 - i / TRAIL_POINTS;
      const mat = new THREE.MeshBasicMaterial({
        color: isPierce ? 0xdc2626 : 0x374151,
        transparent: true,
        opacity: frac * 0.24,
        depthWrite: false
      });
      const tm = new THREE.Mesh(this.trailGeo, mat);
      tm.scale.setScalar(frac * 0.85);
      tm.position.set(x, y, BALL_RADIUS + 0.03);
      this.scene.add(tm);
      trailMeshes.push(tm);
      trailHistory.push({ x, y });
    }

    const ball = { x, y, vx, vy, mesh, trailMeshes, trailHistory };
    this.balls.push(ball);
    return ball;
  }

  _baseBallSpeed() {
    const scaleFactor = Math.max(0.82, Math.min(1.15, this.sm.arena.height / 7.2));
    const slowMul = this.timers.slow > 0 ? 0.72 : 1.0;
    return 4.95 * this.stageSpeedMul * scaleFactor * slowMul;
  }

  /** Keep paddle (incl. end caps + hit squash) clear of the 3D side rails. */
  _clampPaddleX(x) {
    const { arena } = this.sm;
    const margin = (this.paddle.w / 2) * 1.06 + 0.08;
    return Math.max(arena.left + margin, Math.min(arena.right - margin, x));
  }

  setPointerWorldX(worldX) {
    if (!this.running) return;
    this.paddle.targetX = this._clampPaddleX(worldX);
  }

  _removeBall(ball) {
    this.scene.remove(ball.mesh);
    for (const tm of ball.trailMeshes) {
      this.scene.remove(tm);
      tm.material.dispose();
    }
  }

  _removePowerup(pu) {
    this.scene.remove(pu.mesh);
    pu.mesh.geometry.dispose();
    pu.mesh.material.dispose();
  }

  setKey(dir, pressed) {
    this.keys[dir] = pressed;
  }

  serveBall() {
    if (!this.running || !this.waitingToServe) return;
    this.waitingToServe = false;
    this.aimGroup.visible = false;

    const speed = this._baseBallSpeed();
    const angle = this.serveAngle;
    const ball = this.balls[0];
    if (ball) {
      ball.vx = Math.sin(angle) * speed;
      ball.vy = Math.cos(angle) * speed;
    }
    this.sound.playPaddleHit();
    this.callbacks.onServeChange(false);
  }

  _spawnPowerup(x, y, forcedType = null) {
    const types = ['multi', 'wide', 'pierce', 'slow'];
    const type = forcedType || types[Math.floor(Math.random() * types.length)];
    const cfg = POWERUP_CONFIG[type];

    let geo;
    if (cfg.kind === 'octa') {
      geo = new THREE.OctahedronGeometry(0.13, 0);
    } else if (cfg.kind === 'capsule') {
      geo = new THREE.BoxGeometry(0.28, 0.11, 0.11);
    } else if (cfg.kind === 'diamond') {
      geo = new THREE.ConeGeometry(0.12, 0.24, 5);
    } else {
      geo = new THREE.TorusGeometry(0.1, 0.036, 10, 20);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: cfg.color,
      emissive: cfg.color,
      emissiveIntensity: 0.22,
      roughness: 0.25,
      metalness: 0.35
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.position.set(x, y, 0.16);
    this.scene.add(mesh);

    this.powerups.push({
      type,
      x,
      y,
      vy: -2.05,
      mesh
    });
  }

  _activatePowerup(type) {
    this.sound.playPowerup();
    this.debris.spawnRing(this.paddle.x, this.paddle.y, POWERUP_CONFIG[type].color, 0.75);

    if (type === 'multi') {
      const source = this.balls[0];
      if (source) {
        const speed = Math.hypot(source.vx, source.vy) || this._baseBallSpeed();
        const baseAngle = Math.atan2(source.vy, source.vx);
        [-0.36, 0.36].forEach((offset) => {
          const a = baseAngle + offset;
          this._spawnBall(source.x, source.y, Math.cos(a) * speed, Math.sin(a) * speed);
        });
      }
    } else if (type === 'wide') {
      this.timers.wide = 12.0;
    } else if (type === 'pierce') {
      this.timers.pierce = 7.5;
      this._refreshBallMaterials();
    } else if (type === 'slow') {
      this.timers.slow = 8.0;
    }
    this._emitPowerups();
  }

  _refreshBallMaterials() {
    const isPierce = this.timers.pierce > 0;
    const mat = isPierce ? this.pierceBallMat : this.normalBallMat;
    const trailHex = isPierce ? 0xdc2626 : 0x374151;
    for (const ball of this.balls) {
      ball.mesh.material = mat;
      ball.trailMeshes.forEach((tm) => tm.material.color.setHex(trailHex));
    }
  }

  _emitHud() {
    this.callbacks.onHudUpdate({
      score: this.score,
      combo: this.combo,
      lives: this.lives
    });
  }

  _emitPowerups() {
    const active = [];
    if (this.timers.wide > 0) active.push({ id: 'wide', text: `WIDE ${Math.ceil(this.timers.wide)}s` });
    if (this.timers.pierce > 0) active.push({ id: 'pierce', text: `PIERCE ${Math.ceil(this.timers.pierce)}s` });
    if (this.timers.slow > 0) active.push({ id: 'slow', text: `SLOW ${Math.ceil(this.timers.slow)}s` });
    this.callbacks.onPowerupUpdate(active);
  }

  handleResize() {
    if (!this.running) return;
    const { arena } = this.sm;
    this.paddle.baseW = Math.min(arena.width * 0.24, 1.62);
    if (!this.awakening) {
      this.paddle.y = arena.paddleY;
    }
  }

  update(dt) {
    if (!this.running) return;

    const { arena } = this.sm;

    // 1. Update brick extrusion, patrol movement & recoil animations
    if (!this.awakening) {
      this.patrolClock += dt;
    }

    for (const b of this.bricks) {
      if (!b.alive) continue;
      if (this.awakenTime > b.extrudeDelay && b.extrudeProgress < 1) {
        b.extrudeProgress = Math.min(1, b.extrudeProgress + dt * 2.4);
      }
      const eased = 1 - Math.pow(1 - b.extrudeProgress, 3);
      let scaleZ = Math.max(0.01, eased);

      if (b.hitRecoil > 0) {
        b.hitRecoil = Math.max(0, b.hitRecoil - dt * 6.5);
        scaleZ *= 1 - Math.sin(b.hitRecoil * Math.PI) * 0.35;
      }

      // Smooth horizontal patrol for FIREWALL / SHIELD bricks after awakening
      if (b.patrol && !this.awakening) {
        const ramp = Math.min(1, this.patrolClock / 0.6);
        const targetPos =
          b.patrol.baseX + Math.sin(this.patrolClock * b.patrol.speed + b.patrol.phase) * b.patrol.range;
        const blended = THREE.MathUtils.lerp(b.patrol.startX ?? b.patrol.baseX, targetPos, ramp);
        b.x = THREE.MathUtils.clamp(blended, b.patrol.minX, b.patrol.maxX);
        b.mesh.position.x = b.x;
      }

      b.mesh.scale.z = scaleZ;
      b.mesh.position.z = (b.targetDepth * scaleZ) * 0.5;
    }

    // 1b. Process Boss Core chain-reaction detonation cascade
    if (this.bossDetonateQueue.length > 0) {
      this.bossDetonateTimer -= dt;
      if (this.bossDetonateTimer <= 0) {
        this.bossDetonateTimer = 0.055;
        const nextBrick = this.bossDetonateQueue.shift();
        if (nextBrick && nextBrick.alive) {
          this._destroyBrick(nextBrick, (Math.random() - 0.5) * 3, 2.2, false);
        }
      }
    }

    // 2. Awakening choreography: <hr> glides to paddle lane, '.' launches upward
    if (this.awakening) {
      this.awakenTime += dt;
      const glideT = Math.min(1, this.awakenTime / 0.52);
      const eased = 1 - Math.pow(1 - glideT, 3);

      this.paddle.y = THREE.MathUtils.lerp(this.paddle.startY, arena.paddleY, eased);
      this.paddle.w = THREE.MathUtils.lerp(this.paddle.startW, this.paddle.baseW, eased);
      const curH = THREE.MathUtils.lerp(0.024, this.paddle.h, eased);
      const curD = THREE.MathUtils.lerp(0.01, this.paddle.d, eased);

      // Transition paddle color from grey <hr> to obsidian
      this.paddle.bodyMat.color.setRGB(
        THREE.MathUtils.lerp(0.48, 0.085, eased),
        THREE.MathUtils.lerp(0.48, 0.095, eased),
        THREE.MathUtils.lerp(0.48, 0.115, eased)
      );
      this.paddle.capMat.opacity = Math.max(0, (eased - 0.35) / 0.65);

      if (glideT > 0.55) {
        this.paddle.x = THREE.MathUtils.lerp(this.paddle.x, this.paddle.targetX, Math.min(1, dt * 16));
      }
      this._syncPaddleMesh(this.paddle.w, curH, curD);

      // Launch ball from the '.' dot at t = 0.26s straight up into the page!
      if (!this.ballLaunchedFromDot && this.awakenTime >= 0.26) {
        this.ballLaunchedFromDot = true;
        const speed = this._baseBallSpeed();
        // Aim gently toward center-top so it immediately smashes letters
        const angleToCenter = Math.atan2(-this.launchDotPos.x * 0.32, 2.2);
        const clampedAngle = THREE.MathUtils.clamp(angleToCenter, -0.45, 0.45);
        this._spawnBall(
          this.launchDotPos.x,
          this.launchDotPos.y,
          Math.sin(clampedAngle) * speed,
          Math.cos(clampedAngle) * speed
        );
        this.debris.spawnRing(this.launchDotPos.x, this.launchDotPos.y, 0x111111, 0.45);
        this.sound.playPaddleHit();
      }

      if (this.awakenTime >= 0.58) {
        this.awakening = false;
      }
    } else {
      // Normal paddle movement (keyboard + pointer)
      const keySpeed = arena.width * 1.05;
      if (this.keys.left) this.paddle.targetX -= keySpeed * dt;
      if (this.keys.right) this.paddle.targetX += keySpeed * dt;

      const targetW = this.paddle.baseW * (this.timers.wide > 0 ? 1.48 : 1.0);
      this.paddle.w = THREE.MathUtils.lerp(this.paddle.w, targetW, Math.min(1, dt * 10));

      this.paddle.targetX = this._clampPaddleX(this.paddle.targetX);
      this.paddle.x = THREE.MathUtils.lerp(this.paddle.x, this.paddle.targetX, Math.min(1, dt * 24));
      this.paddle.y = arena.paddleY;
      this.paddle.hitSquash = Math.max(0, this.paddle.hitSquash - dt * 7);

      this._syncPaddleMesh(this.paddle.w, this.paddle.h, this.paddle.d);
    }

    // 3. Powerup timers
    let powerupChanged = false;
    for (const key of ['wide', 'pierce', 'slow']) {
      if (this.timers[key] > 0) {
        const prevCeil = Math.ceil(this.timers[key]);
        this.timers[key] = Math.max(0, this.timers[key] - dt);
        if (Math.ceil(this.timers[key]) !== prevCeil || this.timers[key] === 0) {
          powerupChanged = true;
          if (key === 'pierce' && this.timers.pierce === 0) {
            this._refreshBallMaterials();
          }
        }
      }
    }
    if (powerupChanged) this._emitPowerups();

    // 4. Waiting to serve state
    if (this.waitingToServe && this.balls.length > 0) {
      const b = this.balls[0];
      b.x = this.paddle.x;
      b.y = this.paddle.y + this.paddle.h / 2 + BALL_RADIUS + 0.04;
      b.mesh.position.set(b.x, b.y, BALL_RADIUS + 0.04);
      b.trailMeshes.forEach((tm) => tm.position.set(b.x, b.y, BALL_RADIUS + 0.03));

      // Gentle aiming oscillation
      this.serveAngle = Math.sin(performance.now() * 0.0028) * 0.42;
      this.aimGroup.visible = true;
      for (let i = 0; i < this.aimDots.length; i++) {
        const dist = 0.24 + i * 0.17;
        this.aimDots[i].position.set(
          b.x + Math.sin(this.serveAngle) * dist,
          b.y + Math.cos(this.serveAngle) * dist,
          0.025
        );
      }
      return;
    }

    // 5. Sub-stepped Ball Physics (prevents tunneling at high speeds)
    const subSteps = 4;
    const subDt = dt / subSteps;
    const targetSpeed = this._baseBallSpeed();

    for (let step = 0; step < subSteps; step++) {
      for (let bi = this.balls.length - 1; bi >= 0; bi--) {
        const ball = this.balls[bi];

        // Normalize ball speed smoothly toward current target speed
        const curSpeed = Math.hypot(ball.vx, ball.vy);
        if (curSpeed > 0.01) {
          const blended = THREE.MathUtils.lerp(curSpeed, targetSpeed, 0.12);
          ball.vx = (ball.vx / curSpeed) * blended;
          ball.vy = (ball.vy / curSpeed) * blended;
        }

        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        // Arena wall bounces
        if (ball.x - BALL_RADIUS < arena.left) {
          ball.x = arena.left + BALL_RADIUS;
          ball.vx = Math.abs(ball.vx);
          this.sound.playWallHit();
        } else if (ball.x + BALL_RADIUS > arena.right) {
          ball.x = arena.right - BALL_RADIUS;
          ball.vx = -Math.abs(ball.vx);
          this.sound.playWallHit();
        }

        if (ball.y + BALL_RADIUS > arena.top) {
          ball.y = arena.top - BALL_RADIUS;
          ball.vy = -Math.abs(ball.vy);
          this.sound.playWallHit();
        }

        // Paddle collision
        const pHalfW = this.paddle.w / 2;
        const pHalfH = this.paddle.h / 2;
        if (
          !this.awakening &&
          ball.vy < 0 &&
          ball.y - BALL_RADIUS <= this.paddle.y + pHalfH &&
          ball.y + BALL_RADIUS >= this.paddle.y - pHalfH &&
          ball.x + BALL_RADIUS >= this.paddle.x - pHalfW &&
          ball.x - BALL_RADIUS <= this.paddle.x + pHalfW
        ) {
          const rel = THREE.MathUtils.clamp((ball.x - this.paddle.x) / pHalfW, -0.95, 0.95);
          const bounceAngle = rel * 1.06; // up to ~61 degrees
          const spd = this._baseBallSpeed();
          ball.vx = Math.sin(bounceAngle) * spd;
          ball.vy = Math.cos(bounceAngle) * spd;
          ball.y = this.paddle.y + pHalfH + BALL_RADIUS + 0.005;

          this.combo = 0;
          this.paddle.hitSquash = 1.0;
          this.debris.spawnRing(ball.x, this.paddle.y + pHalfH, 0x2563eb, 0.36);
          this.sound.playPaddleHit();
          this._emitHud();
        }

        // Brick collisions
        this._resolveBrickCollisions(ball);

        // Ball fell below arena bottom
        if (ball.y < arena.bottom - 0.35) {
          this._removeBall(ball);
          this.balls.splice(bi, 1);
        }
      }
    }

    // Update ball meshes and motion trails
    for (const ball of this.balls) {
      ball.mesh.position.set(ball.x, ball.y, BALL_RADIUS + 0.04);
      ball.trailHistory.unshift({ x: ball.x, y: ball.y });
      if (ball.trailHistory.length > TRAIL_POINTS) ball.trailHistory.pop();

      for (let i = 0; i < ball.trailMeshes.length; i++) {
        const pt = ball.trailHistory[Math.min(i, ball.trailHistory.length - 1)];
        ball.trailMeshes[i].position.set(pt.x, pt.y, BALL_RADIUS + 0.03);
      }
    }

    // 6. Update falling powerups
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const pu = this.powerups[i];
      pu.y += pu.vy * dt;
      pu.mesh.position.set(pu.x, pu.y, 0.16);
      pu.mesh.rotation.x += dt * 2.4;
      pu.mesh.rotation.y += dt * 3.1;

      const caught =
        Math.abs(pu.x - this.paddle.x) <= this.paddle.w / 2 + 0.16 &&
        Math.abs(pu.y - this.paddle.y) <= this.paddle.h / 2 + 0.18;

      if (caught) {
        this._activatePowerup(pu.type);
        this._removePowerup(pu);
        this.powerups.splice(i, 1);
        continue;
      }

      if (pu.y < arena.bottom - 0.4) {
        this._removePowerup(pu);
        this.powerups.splice(i, 1);
      }
    }

    // 7. Check all balls lost (after initial dot ball has launched)
    if (this.ballLaunchedFromDot && this.balls.length === 0) {
      this.lives -= 1;
      this.combo = 0;
      this.sound.playLifeLost();
      this.sm.addShake(0.14);
      this._emitHud();

      if (this.lives <= 0) {
        this.running = false;
        this.callbacks.onGameOver({
          score: this.score,
          bricksBroken: this.bricksBroken,
          maxCombo: this.maxCombo
        });
      } else {
        // Losing a life clears active powerups and any drops still in the air
        this.timers = { wide: 0, pierce: 0, slow: 0 };
        for (const pu of this.powerups) this._removePowerup(pu);
        this.powerups = [];
        this._emitPowerups();

        // Reset a fresh ball perched on the paddle
        this.waitingToServe = true;
        this._spawnBall(this.paddle.x, this.paddle.y + this.paddle.h / 2 + BALL_RADIUS + 0.04, 0, 0);
        this.callbacks.onServeChange(true);
      }
    }

    // 8. Check stage cleared
    const remaining = this.bricks.some((b) => b.alive);
    if (!remaining && this.bricks.length > 0 && this.running) {
      this.running = false;
      this.sound.playStageClear();
      this.callbacks.onStageClear({
        score: this.score,
        bricksBroken: this.bricksBroken,
        maxCombo: this.maxCombo
      });
    }
  }

  _resolveBrickCollisions(ball) {
    const isPierce = this.timers.pierce > 0;

    for (const brick of this.bricks) {
      if (!brick.alive) continue;

      const halfW = brick.w / 2;
      const halfH = brick.h / 2;
      const closestX = THREE.MathUtils.clamp(ball.x, brick.x - halfW, brick.x + halfW);
      const closestY = THREE.MathUtils.clamp(ball.y, brick.y - halfH, brick.y + halfH);

      const dx = ball.x - closestX;
      const dy = ball.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq > BALL_RADIUS * BALL_RADIUS) continue;

      brick.hp -= 1;
      const destroyed = brick.hp <= 0;

      // Reflect unless piercing through a destroyed brick
      if (!(isPierce && destroyed)) {
        const overlapX = halfW + BALL_RADIUS - Math.abs(ball.x - brick.x);
        const overlapY = halfH + BALL_RADIUS - Math.abs(ball.y - brick.y);

        if (overlapX < overlapY) {
          ball.vx = ball.x < brick.x ? -Math.abs(ball.vx) : Math.abs(ball.vx);
          ball.x += ball.x < brick.x ? -overlapX : overlapX;
        } else {
          ball.vy = ball.y < brick.y ? -Math.abs(ball.vy) : Math.abs(ball.vy);
          ball.y += ball.y < brick.y ? -overlapY : overlapY;
        }

        // Guard against near-horizontal infinite loops
        const spd = Math.hypot(ball.vx, ball.vy);
        const minVy = spd * 0.28;
        if (Math.abs(ball.vy) < minVy) {
          const signY = ball.vy >= 0 ? 1 : -1;
          ball.vy = signY * minVy;
          const signX = ball.vx >= 0 ? 1 : -1;
          ball.vx = signX * Math.sqrt(Math.max(0.01, spd * spd - ball.vy * ball.vy));
        }
      }

      if (destroyed) {
        this._destroyBrick(brick, ball.vx, ball.vy, true);
      } else {
        BrickFactory.applyDamageVisual(brick);
        this.debris.spawnShatter(
          closestX,
          closestY,
          brick.targetDepth,
          brick.w * 0.4,
          brick.h * 0.4,
          -ball.vx,
          -ball.vy,
          brick.accentColor,
          brick.isBossCore ? 10 : 6
        );
        this.sm.addShake(brick.isBossCore ? 0.08 : 0.045);
        if (brick.special === SPECIAL_TYPES.FIREWALL) {
          this.sound.playShieldHit();
        } else {
          this.sound.playArmorHit();
        }
      }

      // Only resolve one brick hit per substep unless piercing
      if (!isPierce) break;
    }
  }

  _destroyBrick(brick, impactVx, impactVy, allowChain = true) {
    if (!brick.alive) return;
    brick.alive = false;
    this.stageGroup.remove(brick.mesh);

    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.bricksBroken += 1;
    const comboBonus = Math.min(4, 1 + Math.floor(this.combo / 3) * 0.5);
    this.score += Math.round(brick.score * comboBonus);

    const shardCount = brick.isBossCore ? 38 : brick.explosive ? 24 : brick.maxHp >= 2 ? 18 : 13;
    this.debris.spawnShatter(
      brick.x,
      brick.y,
      brick.targetDepth,
      brick.w,
      brick.h,
      impactVx,
      impactVy,
      brick.accentColor,
      shardCount
    );
    this.debris.spawnRing(
      brick.x,
      brick.y,
      brick.accentColor,
      brick.isBossCore ? 1.65 : brick.explosive ? 1.15 : 0.42
    );

    if (brick.isBossCore) {
      this.sm.addShake(0.22);
      this.sound.playExplosion(true);
      this.debris.spawnRing(brick.x, brick.y, 0x111111, 2.2);
      // Queue all remaining alive bricks sorted by distance for dramatic chain detonation!
      if (allowChain) {
        const rest = this.bricks
          .filter((b) => b.alive)
          .sort(
            (a, b) =>
              Math.hypot(a.x - brick.x, a.y - brick.y) - Math.hypot(b.x - brick.x, b.y - brick.y)
          );
        this.bossDetonateQueue.push(...rest);
        this.bossDetonateTimer = 0.08;
      }
    } else if (brick.explosive && allowChain) {
      this.sm.addShake(0.14);
      this.sound.playExplosion(false);
      // AoE blast damages nearby bricks within 1.45 world units
      const blastRadius = 1.45;
      for (const other of this.bricks) {
        if (!other.alive || other === brick) continue;
        const dist = Math.hypot(other.x - brick.x, other.y - brick.y);
        if (dist <= blastRadius) {
          other.hp -= 1;
          if (other.hp <= 0) {
            this._destroyBrick(other, (other.x - brick.x) * 3, (other.y - brick.y) * 3, false);
          } else {
            BrickFactory.applyDamageVisual(other);
          }
        }
      }
    } else {
      this.sm.addShake(brick.maxHp >= 2 ? 0.085 : 0.035);
      this.sound.playBrickBreak(this.combo);
    }

    if (allowChain && Math.random() < brick.dropChance) {
      this._spawnPowerup(brick.x, brick.y, brick.forceDrop);
    }

    this._emitHud();
  }
}
