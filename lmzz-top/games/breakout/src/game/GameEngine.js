import * as THREE from 'three';
import { clamp, easeOutCubic, lerp } from '../../../../src/shared/core.js';
import { BrickFactory } from './BrickFactory.js';
import { SPECIAL_TYPES } from '../stages.js';

const BALL_RADIUS = 0.095;
const TRAIL_POINTS = 10;
const MAX_BALLS = 6;
const POWERUP_KEYS = ['multi', 'wide', 'pierce', 'slow'];
const POWERUP_COLORS = { multi: 0x059669, wide: 0x2563eb, pierce: 0xdc2626, slow: 0xd97706 };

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

    this.paddle = {
      group: null, body: null, leftCap: null, rightCap: null, bodyMat: null, capMat: null,
      x: 0, targetX: 0, y: 0, w: 1.5, baseW: 1.5, h: 0.14, d: 0.18,
      startX: 0, startY: 0, startW: 5.0, hitSquash: 0
    };
    this._createPaddle();

    this.ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 20, 20);
    this.normalBallMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.22, metalness: 0.65 });
    this.pierceBallMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.35
    });
    this.trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.72, 10, 10);

    // Reusable geometries & materials per powerup type (zero per-drop GPU churn)
    this.puGeos = {
      multi: new THREE.OctahedronGeometry(0.13, 0),
      wide: new THREE.BoxGeometry(0.28, 0.11, 0.11),
      pierce: new THREE.ConeGeometry(0.12, 0.24, 5),
      slow: new THREE.TorusGeometry(0.1, 0.036, 10, 20)
    };
    this.puMats = Object.fromEntries(POWERUP_KEYS.map((k) => [
      k, new THREE.MeshStandardMaterial({
        color: POWERUP_COLORS[k], emissive: POWERUP_COLORS[k], emissiveIntensity: 0.22, roughness: 0.25, metalness: 0.35
      })
    ]));

    this.aimGroup = new THREE.Group();
    const aimGeo = new THREE.CircleGeometry(0.032, 12);
    const aimMat = new THREE.MeshBasicMaterial({ color: 0x9ca3af, transparent: true, opacity: 0.75 });
    this.aimDots = Array.from({ length: 6 }, () => {
      const d = new THREE.Mesh(aimGeo, aimMat);
      d.position.z = 0.02;
      this.aimGroup.add(d);
      return d;
    });
    this.aimGroup.visible = false;
    this.scene.add(this.aimGroup);

    this.running = false;
    this.awakening = false;
    this.awakenTime = 0;
    this.waitingToServe = false;
    this.ballLaunchedFromDot = false;
    this.launchDotPos = { x: 0, y: 0 };
    this.stageSpeedMul = 1.0;
    this.keys = { left: false, right: false };
    this.serveAngle = 0.25;
    this.patrolClock = 0;
    this.bossDetonateQueue = [];
    this.bossDetonateTimer = 0;
    this.resetRunStats();
  }

  _createPaddle() {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x7a7a7a, roughness: 0.32, metalness: 0.38 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), bodyMat);
    body.castShadow = body.receiveShadow = true;

    const capGeo = new THREE.BoxGeometry(0.08, 1.04, 1.04);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.4, transparent: true, opacity: 0
    });
    const leftCap = new THREE.Mesh(capGeo, capMat);
    const rightCap = new THREE.Mesh(capGeo, capMat);
    leftCap.castShadow = rightCap.castShadow = true;

    group.add(body, leftCap, rightCap);
    group.visible = false;
    this.scene.add(group);
    Object.assign(this.paddle, { group, body, leftCap, rightCap, bodyMat, capMat });
  }

  _syncPaddleMesh(w, h, d) {
    const p = this.paddle;
    p.body.scale.set(w, h, d);
    p.leftCap.scale.set(1, h, d);
    p.rightCap.scale.set(1, h, d);
    p.leftCap.position.set(-w / 2 + 0.04, 0, 0);
    p.rightCap.position.set(w / 2 - 0.04, 0, 0);
    p.group.scale.set(1 + p.hitSquash * 0.06, 1 - p.hitSquash * 0.18, 1 - p.hitSquash * 0.25);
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
    for (const b of this.bricks) { this.stageGroup.remove(b.mesh); BrickFactory.disposeBrick(b); }
    this.bricks = [];
    for (const ball of this.balls) this._removeBall(ball);
    this.balls = [];
    for (const pu of this.powerups) this.scene.remove(pu.mesh);
    this.powerups = [];
    this.aimGroup.visible = false;
    this.paddle.group.visible = false;
    this.debris.clear();
  }

  loadAndAwakenStage(domLayout, stageConfig, clickWorldPos) {
    this.clearStageEntities();
    this.stageSpeedMul = stageConfig.ballSpeed || 1.0;
    this.timers = { wide: 0, pierce: 0, slow: 0 };
    this.combo = 0;

    this.bricks = BrickFactory.buildFromDom(domLayout.tokens, this.sm);
    const ox = clickWorldPos?.x || 0, oy = clickWorldPos?.y || 0;
    for (const b of this.bricks) {
      b.extrudeDelay = Math.min(0.32, Math.hypot(b.x - ox, b.y - oy) * 0.045);
      b.extrudeProgress = 0;
      this.stageGroup.add(b.mesh);
    }

    const { arena } = this.sm;
    const p = this.paddle;
    p.baseW = p.w = Math.min(arena.width * 0.24, 1.62);
    if (domLayout.hrEl) {
      const hr = this.sm.rectToWorld(domLayout.hrEl.getBoundingClientRect());
      p.startX = hr.x; p.startY = hr.y; p.startW = Math.min(hr.w, arena.width - 0.16);
    } else {
      p.startX = 0; p.startY = 0; p.startW = arena.width * 0.6;
    }
    p.x = p.targetX = p.startX;
    p.y = p.startY;
    p.bodyMat.color.setHex(0x7a7a7a);
    p.capMat.opacity = 0;
    p.group.visible = true;
    this._syncPaddleMesh(p.startW, 0.024, 0.01);

    this.launchDotPos = domLayout.launchDotEl
      ? this.sm.rectToWorld(domLayout.launchDotEl.getBoundingClientRect())
      : { x: 0, y: arena.paddleY + 0.3 };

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

    const trailMeshes = [], trailHistory = [];
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const frac = 1 - i / TRAIL_POINTS;
      const tm = new THREE.Mesh(this.trailGeo, new THREE.MeshBasicMaterial({
        color: isPierce ? 0xdc2626 : 0x374151, transparent: true, opacity: frac * 0.24, depthWrite: false
      }));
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
    return 4.95 * this.stageSpeedMul * clamp(this.sm.arena.height / 7.2, 0.82, 1.15) * (this.timers.slow > 0 ? 0.72 : 1);
  }

  _clampPaddleX(x) {
    const m = (this.paddle.w / 2) * 1.06 + 0.08;
    return clamp(x, this.sm.arena.left + m, this.sm.arena.right - m);
  }

  setPointerWorldX(worldX) { if (this.running) this.paddle.targetX = this._clampPaddleX(worldX); }
  setKey(dir, pressed) { this.keys[dir] = pressed; }

  _removeBall(ball) {
    this.scene.remove(ball.mesh);
    for (const tm of ball.trailMeshes) { this.scene.remove(tm); tm.material.dispose(); }
  }

  serveBall() {
    if (!this.running || !this.waitingToServe) return;
    this.waitingToServe = false;
    this.aimGroup.visible = false;
    const ball = this.balls[0];
    if (ball) {
      const spd = this._baseBallSpeed();
      ball.vx = Math.sin(this.serveAngle) * spd;
      ball.vy = Math.cos(this.serveAngle) * spd;
    }
    this.sound.playPaddleHit();
    this.callbacks.onServeChange(false);
  }

  _spawnPowerup(x, y, forcedType = null) {
    const type = forcedType || POWERUP_KEYS[Math.floor(Math.random() * POWERUP_KEYS.length)];
    const mesh = new THREE.Mesh(this.puGeos[type], this.puMats[type]);
    mesh.castShadow = true;
    mesh.position.set(x, y, 0.16);
    this.scene.add(mesh);
    this.powerups.push({ type, x, y, vy: -2.05, mesh });
  }

  _activatePowerup(type) {
    this.sound.playPowerup();
    this.debris.spawnRing(this.paddle.x, this.paddle.y, POWERUP_COLORS[type], 0.75);
    if (type === 'multi') {
      const src = this.balls[0];
      if (src) {
        const spd = Math.hypot(src.vx, src.vy) || this._baseBallSpeed();
        const ang = Math.atan2(src.vy, src.vx);
        for (const off of [-0.36, 0.36]) {
          this._spawnBall(src.x, src.y, Math.cos(ang + off) * spd, Math.sin(ang + off) * spd);
        }
      }
    } else if (type === 'wide') { this.timers.wide = 12.0; }
    else if (type === 'pierce') { this.timers.pierce = 7.5; this._refreshBallMaterials(); }
    else if (type === 'slow') { this.timers.slow = 8.0; }
    this._emitPowerups();
  }

  _refreshBallMaterials() {
    const isPierce = this.timers.pierce > 0;
    const mat = isPierce ? this.pierceBallMat : this.normalBallMat;
    const hex = isPierce ? 0xdc2626 : 0x374151;
    for (const ball of this.balls) {
      ball.mesh.material = mat;
      for (const tm of ball.trailMeshes) tm.material.color.setHex(hex);
    }
  }

  _emitHud() { this.callbacks.onHudUpdate({ score: this.score, combo: this.combo, lives: this.lives }); }

  _emitPowerups() {
    const active = [];
    for (const [id, label] of [['wide', 'WIDE'], ['pierce', 'PIERCE'], ['slow', 'SLOW']]) {
      if (this.timers[id] > 0) active.push({ id, text: `${label} ${Math.ceil(this.timers[id])}s` });
    }
    this.callbacks.onPowerupUpdate(active);
  }

  handleResize() {
    if (!this.running) return;
    this.paddle.baseW = Math.min(this.sm.arena.width * 0.24, 1.62);
    if (!this.awakening) this.paddle.y = this.sm.arena.paddleY;
  }

  update(dt) {
    if (!this.running) return;
    const { arena } = this.sm;
    if (!this.awakening) this.patrolClock += dt;

    // 1. Bricks extrusion, patrol & recoil
    for (const b of this.bricks) {
      if (!b.alive) continue;
      if (this.awakenTime > b.extrudeDelay && b.extrudeProgress < 1) {
        b.extrudeProgress = Math.min(1, b.extrudeProgress + dt * 2.4);
      }
      let scaleZ = Math.max(0.01, easeOutCubic(b.extrudeProgress));
      if (b.hitRecoil > 0) {
        b.hitRecoil = Math.max(0, b.hitRecoil - dt * 6.5);
        scaleZ *= 1 - Math.sin(b.hitRecoil * Math.PI) * 0.35;
      }
      if (b.patrol && !this.awakening) {
        const ramp = Math.min(1, this.patrolClock / 0.6);
        const target = b.patrol.baseX + Math.sin(this.patrolClock * b.patrol.speed + b.patrol.phase) * b.patrol.range;
        b.x = clamp(lerp(b.patrol.startX ?? b.patrol.baseX, target, ramp), b.patrol.minX, b.patrol.maxX);
        b.mesh.position.x = b.x;
      }
      b.mesh.scale.z = scaleZ;
      b.mesh.position.z = b.targetDepth * scaleZ * 0.5;
    }

    // 1b. Boss chain-detonation queue
    if (this.bossDetonateQueue.length > 0) {
      this.bossDetonateTimer -= dt;
      if (this.bossDetonateTimer <= 0) {
        this.bossDetonateTimer = 0.055;
        const next = this.bossDetonateQueue.shift();
        if (next?.alive) this._destroyBrick(next, (Math.random() - 0.5) * 3, 2.2, false);
      }
    }

    // 2. Awakening choreography vs normal paddle control
    const p = this.paddle;
    if (this.awakening) {
      this.awakenTime += dt;
      const glideT = Math.min(1, this.awakenTime / 0.52);
      const eased = easeOutCubic(glideT);
      p.y = lerp(p.startY, arena.paddleY, eased);
      p.w = lerp(p.startW, p.baseW, eased);
      p.bodyMat.color.setRGB(lerp(0.48, 0.085, eased), lerp(0.48, 0.095, eased), lerp(0.48, 0.115, eased));
      p.capMat.opacity = Math.max(0, (eased - 0.35) / 0.65);
      if (glideT > 0.55) p.x = lerp(p.x, p.targetX, Math.min(1, dt * 16));
      this._syncPaddleMesh(p.w, lerp(0.024, p.h, eased), lerp(0.01, p.d, eased));

      if (!this.ballLaunchedFromDot && this.awakenTime >= 0.26) {
        this.ballLaunchedFromDot = true;
        const spd = this._baseBallSpeed();
        const ang = clamp(Math.atan2(-this.launchDotPos.x * 0.32, 2.2), -0.45, 0.45);
        this._spawnBall(this.launchDotPos.x, this.launchDotPos.y, Math.sin(ang) * spd, Math.cos(ang) * spd);
        this.debris.spawnRing(this.launchDotPos.x, this.launchDotPos.y, 0x111111, 0.45);
        this.sound.playPaddleHit();
      }
      if (this.awakenTime >= 0.58) this.awakening = false;
    } else {
      const keySpd = arena.width * 1.05;
      if (this.keys.left) p.targetX -= keySpd * dt;
      if (this.keys.right) p.targetX += keySpd * dt;
      p.w = lerp(p.w, p.baseW * (this.timers.wide > 0 ? 1.48 : 1), Math.min(1, dt * 10));
      p.targetX = this._clampPaddleX(p.targetX);
      p.x = lerp(p.x, p.targetX, Math.min(1, dt * 24));
      p.y = arena.paddleY;
      p.hitSquash = Math.max(0, p.hitSquash - dt * 7);
      this._syncPaddleMesh(p.w, p.h, p.d);
    }

    // 3. Powerup timers
    let puDirty = false;
    for (const k of ['wide', 'pierce', 'slow']) {
      if (this.timers[k] > 0) {
        const prev = Math.ceil(this.timers[k]);
        this.timers[k] = Math.max(0, this.timers[k] - dt);
        if (Math.ceil(this.timers[k]) !== prev || this.timers[k] === 0) {
          puDirty = true;
          if (k === 'pierce' && this.timers.pierce === 0) this._refreshBallMaterials();
        }
      }
    }
    if (puDirty) this._emitPowerups();

    // 4. Waiting to serve
    if (this.waitingToServe && this.balls.length > 0) {
      const b = this.balls[0];
      b.x = p.x;
      b.y = p.y + p.h / 2 + BALL_RADIUS + 0.04;
      b.mesh.position.set(b.x, b.y, BALL_RADIUS + 0.04);
      for (const tm of b.trailMeshes) tm.position.set(b.x, b.y, BALL_RADIUS + 0.03);
      this.serveAngle = Math.sin(performance.now() * 0.0028) * 0.42;
      this.aimGroup.visible = true;
      this.aimDots.forEach((dot, i) => {
        const d = 0.24 + i * 0.17;
        dot.position.set(b.x + Math.sin(this.serveAngle) * d, b.y + Math.cos(this.serveAngle) * d, 0.025);
      });
      return;
    }

    // 5. Sub-stepped ball physics (4 substeps)
    const subSteps = 4, subDt = dt / subSteps, targetSpeed = this._baseBallSpeed();
    for (let s = 0; s < subSteps; s++) {
      for (let bi = this.balls.length - 1; bi >= 0; bi--) {
        const ball = this.balls[bi];
        const curSpd = Math.hypot(ball.vx, ball.vy);
        if (curSpd > 0.01) {
          const blended = lerp(curSpd, targetSpeed, 0.12) / curSpd;
          ball.vx *= blended; ball.vy *= blended;
        }
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        if (ball.x - BALL_RADIUS < arena.left) { ball.x = arena.left + BALL_RADIUS; ball.vx = Math.abs(ball.vx); this.sound.playWallHit(); }
        else if (ball.x + BALL_RADIUS > arena.right) { ball.x = arena.right - BALL_RADIUS; ball.vx = -Math.abs(ball.vx); this.sound.playWallHit(); }
        if (ball.y + BALL_RADIUS > arena.top) { ball.y = arena.top - BALL_RADIUS; ball.vy = -Math.abs(ball.vy); this.sound.playWallHit(); }

        const pHW = p.w / 2, pHH = p.h / 2;
        if (!this.awakening && ball.vy < 0 &&
          ball.y - BALL_RADIUS <= p.y + pHH && ball.y + BALL_RADIUS >= p.y - pHH &&
          ball.x + BALL_RADIUS >= p.x - pHW && ball.x - BALL_RADIUS <= p.x + pHW) {
          const ang = clamp((ball.x - p.x) / pHW, -0.95, 0.95) * 1.06;
          const spd = this._baseBallSpeed();
          ball.vx = Math.sin(ang) * spd;
          ball.vy = Math.cos(ang) * spd;
          ball.y = p.y + pHH + BALL_RADIUS + 0.005;
          this.combo = 0;
          p.hitSquash = 1.0;
          this.debris.spawnRing(ball.x, p.y + pHH, 0x2563eb, 0.36);
          this.sound.playPaddleHit();
          this._emitHud();
        }

        this._resolveBrickCollisions(ball);

        if (ball.y < arena.bottom - 0.35) {
          this._removeBall(ball);
          this.balls.splice(bi, 1);
        }
      }
    }

    for (const ball of this.balls) {
      ball.mesh.position.set(ball.x, ball.y, BALL_RADIUS + 0.04);
      ball.trailHistory.unshift({ x: ball.x, y: ball.y });
      if (ball.trailHistory.length > TRAIL_POINTS) ball.trailHistory.pop();
      ball.trailMeshes.forEach((tm, i) => {
        const pt = ball.trailHistory[Math.min(i, ball.trailHistory.length - 1)];
        tm.position.set(pt.x, pt.y, BALL_RADIUS + 0.03);
      });
    }

    // 6. Falling powerups
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const pu = this.powerups[i];
      pu.y += pu.vy * dt;
      pu.mesh.position.set(pu.x, pu.y, 0.16);
      pu.mesh.rotation.x += dt * 2.4;
      pu.mesh.rotation.y += dt * 3.1;

      const caught = Math.abs(pu.x - p.x) <= p.w / 2 + 0.16 && Math.abs(pu.y - p.y) <= p.h / 2 + 0.18;
      if (caught || pu.y < arena.bottom - 0.4) {
        if (caught) this._activatePowerup(pu.type);
        this.scene.remove(pu.mesh);
        this.powerups.splice(i, 1);
      }
    }

    // 7. All balls lost
    if (this.ballLaunchedFromDot && this.balls.length === 0) {
      this.lives -= 1;
      this.combo = 0;
      this.sound.playLifeLost();
      this.sm.addShake(0.14);
      this._emitHud();

      if (this.lives <= 0) {
        this.running = false;
        this.callbacks.onGameOver({ score: this.score, bricksBroken: this.bricksBroken, maxCombo: this.maxCombo });
      } else {
        this.timers = { wide: 0, pierce: 0, slow: 0 };
        for (const pu of this.powerups) this.scene.remove(pu.mesh);
        this.powerups = [];
        this._emitPowerups();
        this.waitingToServe = true;
        this._spawnBall(p.x, p.y + p.h / 2 + BALL_RADIUS + 0.04, 0, 0);
        this.callbacks.onServeChange(true);
      }
    }

    // 8. Stage cleared
    if (this.running && this.bricks.length > 0 && !this.bricks.some((b) => b.alive)) {
      this.running = false;
      this.sound.playStageClear();
      this.callbacks.onStageClear({ score: this.score, bricksBroken: this.bricksBroken, maxCombo: this.maxCombo });
    }
  }

  _resolveBrickCollisions(ball) {
    const isPierce = this.timers.pierce > 0;
    for (const brick of this.bricks) {
      if (!brick.alive) continue;
      const hw = brick.w / 2, hh = brick.h / 2;
      const cx = clamp(ball.x, brick.x - hw, brick.x + hw);
      const cy = clamp(ball.y, brick.y - hh, brick.y + hh);
      const dx = ball.x - cx, dy = ball.y - cy;
      if (dx * dx + dy * dy > BALL_RADIUS * BALL_RADIUS) continue;

      brick.hp -= 1;
      const destroyed = brick.hp <= 0;
      if (!(isPierce && destroyed)) {
        const ox = hw + BALL_RADIUS - Math.abs(ball.x - brick.x);
        const oy = hh + BALL_RADIUS - Math.abs(ball.y - brick.y);
        if (ox < oy) {
          ball.vx = ball.x < brick.x ? -Math.abs(ball.vx) : Math.abs(ball.vx);
          ball.x += ball.x < brick.x ? -ox : ox;
        } else {
          ball.vy = ball.y < brick.y ? -Math.abs(ball.vy) : Math.abs(ball.vy);
          ball.y += ball.y < brick.y ? -oy : oy;
        }
        const spd = Math.hypot(ball.vx, ball.vy);
        const minVy = spd * 0.28;
        if (Math.abs(ball.vy) < minVy) {
          ball.vy = (ball.vy >= 0 ? 1 : -1) * minVy;
          ball.vx = (ball.vx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0.01, spd * spd - ball.vy * ball.vy));
        }
      }

      if (destroyed) {
        this._destroyBrick(brick, ball.vx, ball.vy, true);
      } else {
        BrickFactory.applyDamageVisual(brick);
        this.debris.spawnShatter(cx, cy, brick.targetDepth, brick.w * 0.4, brick.h * 0.4, -ball.vx, -ball.vy, brick.accentColor, brick.isBossCore ? 10 : 6);
        this.sm.addShake(brick.isBossCore ? 0.08 : 0.045);
        brick.special === SPECIAL_TYPES.FIREWALL ? this.sound.playShieldHit() : this.sound.playArmorHit();
      }
      if (!isPierce) break;
    }
  }

  _destroyBrick(brick, ivx, ivy, allowChain = true) {
    if (!brick.alive) return;
    brick.alive = false;
    this.stageGroup.remove(brick.mesh);

    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.bricksBroken += 1;
    this.score += Math.round(brick.score * Math.min(4, 1 + Math.floor(this.combo / 3) * 0.5));

    const shards = brick.isBossCore ? 38 : brick.explosive ? 24 : brick.maxHp >= 2 ? 18 : 13;
    this.debris.spawnShatter(brick.x, brick.y, brick.targetDepth, brick.w, brick.h, ivx, ivy, brick.accentColor, shards);
    this.debris.spawnRing(brick.x, brick.y, brick.accentColor, brick.isBossCore ? 1.65 : brick.explosive ? 1.15 : 0.42);

    if (brick.isBossCore) {
      this.sm.addShake(0.22);
      this.sound.playExplosion(true);
      this.debris.spawnRing(brick.x, brick.y, 0x111111, 2.2);
      if (allowChain) {
        const rest = this.bricks.filter((b) => b.alive)
          .sort((a, b) => Math.hypot(a.x - brick.x, a.y - brick.y) - Math.hypot(b.x - brick.x, b.y - brick.y));
        this.bossDetonateQueue.push(...rest);
        this.bossDetonateTimer = 0.08;
      }
    } else if (brick.explosive && allowChain) {
      this.sm.addShake(0.14);
      this.sound.playExplosion(false);
      for (const o of this.bricks) {
        if (!o.alive || o === brick || Math.hypot(o.x - brick.x, o.y - brick.y) > 1.45) continue;
        o.hp -= 1;
        if (o.hp <= 0) this._destroyBrick(o, (o.x - brick.x) * 3, (o.y - brick.y) * 3, false);
        else BrickFactory.applyDamageVisual(o);
      }
    } else {
      this.sm.addShake(brick.maxHp >= 2 ? 0.085 : 0.035);
      this.sound.playBrickBreak(this.combo);
    }

    if (allowChain && Math.random() < brick.dropChance) this._spawnPowerup(brick.x, brick.y, brick.forceDrop);
    this._emitHud();
  }
}
