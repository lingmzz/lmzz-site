import * as THREE from 'three';
import { clamp, easeOutCubic } from '../../../src/shared/core.js';
import { guardWebGLContext, isMobileViewport } from '../../../src/shared/three-kit.js';
import { BOX, COOKIE_TIERS } from './tiers.js';
import { CookieAssetLibrary } from './cookieTextures.js';
import { EffectsManager } from './effects.js';

export class CookieScene {
  constructor(canvas, reducedMotion = false, { onContextLost, onContextRestored } = {}) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#ffffff');

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 100);
    this.baseCamPos = new THREE.Vector3(0, 5.55, 22);
    this.lookTarget = new THREE.Vector3(0, 5.05, 0);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.75 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this._unguardContext = guardWebGLContext(canvas, onContextLost, onContextRestored);

    this.assets = new CookieAssetLibrary();
    this.effects = new EffectsManager(this.scene, reducedMotion);
    this.cookieMeshes = new Map();
    this.shakeTrauma = 0;
    this.boxRevealed = false;
    this.revealProgress = 0;

    this.raycaster = new THREE.Raycaster();
    this.playPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.pointerNdc = new THREE.Vector2();
    this.rayHit = new THREE.Vector3();
    this._projVec = new THREE.Vector3();

    this._setupLighting();
    this._setupGalleryBox();
    this._setupDropperGuide();
    this.resize();
  }

  setReducedMotion(reduced) {
    this.reducedMotion = Boolean(reduced);
    this.effects.setReducedMotion(this.reducedMotion);
  }

  _setupLighting() {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xe4e4e7, 1.05);
    hemi.position.set(0, 18, 8);

    const mapRes = isMobileViewport() ? 1024 : 1536;
    const dir = new THREE.DirectionalLight(0xfffdf8, 1.35);
    dir.position.set(4.5, 15.5, 12.5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(mapRes, mapRes);
    Object.assign(dir.shadow.camera, { near: 2, far: 36, left: -8, right: 8, top: 13, bottom: -3 });
    dir.shadow.bias = -0.0005;
    dir.shadow.radius = 3.2;

    const rim = new THREE.DirectionalLight(0xeef2ff, 0.42);
    rim.position.set(-9, 8, 5);
    this.scene.add(hemi, dir, rim);
  }

  _setupGalleryBox() {
    this.boxGroup = new THREE.Group();
    this.boxGroup.visible = false;
    this.scene.add(this.boxGroup);

    const { width: w, height: h, depth: d, overflowY } = BOX;
    const hw = w * 0.5;
    const hd = d * 0.5;

    const add = (mesh, x, y, z, rx = 0, ry = 0) => {
      mesh.position.set(x, y, z);
      if (rx) mesh.rotation.x = rx;
      if (ry) mesh.rotation.y = ry;
      this.boxGroup.add(mesh);
      return mesh;
    };

    // Floor & backplate ShadowMaterial planes (pure #ffffff gallery background stays untouched)
    const floorShadow = add(new THREE.Mesh(new THREE.PlaneGeometry(24, 18), new THREE.ShadowMaterial({ opacity: 0.14 })), 0, -0.005, 0, -Math.PI / 2);
    floorShadow.receiveShadow = true;
    const backShadow = add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShadowMaterial({ opacity: 0.1 })), 0, h * 0.5, -hd + 0.01);
    backShadow.receiveShadow = true;

    // Architectural base plinth slab + ink edges
    const plinthGeo = new THREE.BoxGeometry(w + 0.34, 0.24, d + 0.34);
    const plinth = add(new THREE.Mesh(plinthGeo, new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.9, metalness: 0.02 })), 0, -0.125, 0);
    plinth.receiveShadow = true;
    add(new THREE.LineSegments(new THREE.EdgesGeometry(plinthGeo), new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.85 })), 0, -0.125, 0);

    // Frosted side glass walls & backplane tint
    const sideGlassMat = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f5, transparent: true, opacity: 0.22, roughness: 0.18, metalness: 0.02, side: THREE.DoubleSide, depthWrite: false });
    const sideGeo = new THREE.PlaneGeometry(d, h);
    add(new THREE.Mesh(sideGeo, sideGlassMat), -hw, h * 0.5, 0, 0, Math.PI / 2);
    add(new THREE.Mesh(sideGeo, sideGlassMat), hw, h * 0.5, 0, 0, -Math.PI / 2);
    add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xf8f9fa, transparent: true, opacity: 0.48, depthWrite: false })), 0, h * 0.5, -hd);

    // Charcoal wireframe struts (open-front display case)
    const railMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    const rimMat = new THREE.MeshBasicMaterial({ color: 0x52525b });
    const t = 0.052;
    const rails = [
      [t, h, t, -hw, h * 0.5, hd, railMat], [t, h, t, hw, h * 0.5, hd, railMat],
      [t * 0.78, h, t * 0.78, -hw, h * 0.5, -hd, railMat], [t * 0.78, h, t * 0.78, hw, h * 0.5, -hd, railMat],
      [w + t, t, t, 0, 0, hd, railMat], [w + t, t * 0.78, t * 0.78, 0, 0, -hd, railMat],
      [t, t, d, -hw, 0, 0, railMat], [t, t, d, hw, 0, 0, railMat],
      [w, t * 0.65, t * 0.65, 0, h, -hd, rimMat],
      [t * 0.65, t * 0.65, d, -hw, h, 0, rimMat], [t * 0.65, t * 0.65, d, hw, h, 0, rimMat]
    ];
    for (const [sx, sy, sz, px, py, pz, mat] of rails) {
      add(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat), px, py, pz);
    }

    // Minimal architectural ruler ticks
    const tickPts = [];
    for (let y = 1.5; y < overflowY; y += 1.5) {
      tickPts.push(
        new THREE.Vector3(-hw, y, -hd + 0.02), new THREE.Vector3(-hw + 0.28, y, -hd + 0.02),
        new THREE.Vector3(hw, y, -hd + 0.02), new THREE.Vector3(hw - 0.28, y, -hd + 0.02)
      );
    }
    this.boxGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tickPts), new THREE.LineBasicMaterial({ color: 0xa1a1aa, transparent: true, opacity: 0.45 })));

    // Dashed vermilion overflow lines (front & back) + pulsing danger veil
    const makeDash = (z, opacity) => {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-hw + 0.04, overflowY, z), new THREE.Vector3(hw - 0.04, overflowY, z)]),
        new THREE.LineDashedMaterial({ color: 0xdc2626, dashSize: 0.28, gapSize: 0.18, transparent: true, opacity })
      );
      line.computeLineDistances();
      this.boxGroup.add(line);
      return line;
    };
    this.overflowLineFront = makeDash(hd + 0.01, 0.68);
    this.overflowLineBack = makeDash(-hd + 0.02, 0.28);

    this.dangerVeilMat = new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    add(new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, h - overflowY), this.dangerVeilMat), 0, overflowY + (h - overflowY) * 0.5, -hd + 0.03);
  }

  _setupDropperGuide() {
    this.dropperGroup = new THREE.Group();
    this.dropperGroup.visible = false;
    this.scene.add(this.dropperGroup);

    const guide = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, BOX.spawnY, 0), new THREE.Vector3(0, 0.04, 0)]),
      new THREE.LineDashedMaterial({ color: 0x111111, dashSize: 0.2, gapSize: 0.18, transparent: true, opacity: 0.24 })
    );
    guide.computeLineDistances();
    this.dropperGroup.add(guide);

    const caretGeo = new THREE.ConeGeometry(0.11, 0.18, 3);
    caretGeo.rotateX(Math.PI);
    this.caretMesh = new THREE.Mesh(caretGeo, new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.72 }));
    this.dropperGroup.add(this.caretMesh);

    this.previewMesh = null;
    this.previewTier = -1;
  }

  revealBox() {
    this.boxRevealed = true;
    this.boxGroup.visible = true;
    this.revealProgress = this.reducedMotion ? 1 : 0;
    this._applyRevealTransform();
  }

  _applyRevealTransform() {
    const e = easeOutCubic(this.revealProgress);
    this.boxGroup.position.y = (1 - e) * -1.4;
    this.boxGroup.scale.setScalar(0.88 + e * 0.12);
  }

  setPreviewCookie(tierIndex, x, visible) {
    this.dropperGroup.visible = this.boxRevealed && visible;
    if (!visible) return;
    if (this.previewTier !== tierIndex) {
      if (this.previewMesh) this.dropperGroup.remove(this.previewMesh);
      this.previewMesh = this.assets.createCookieMesh(tierIndex, { isPreview: true });
      this.dropperGroup.add(this.previewMesh);
      this.previewTier = tierIndex;
    }
    const def = COOKIE_TIERS[tierIndex];
    const hw = BOX.width * 0.5;
    this.dropperGroup.position.x = clamp(x, -hw + def.radius, hw - def.radius);
    this.previewMesh.position.set(0, BOX.spawnY, 0);
    this.caretMesh.position.set(0, BOX.spawnY + def.radius + 0.24, 0.15);
  }

  addCookieBody(body) {
    const mesh = this.assets.createCookieMesh(body.tier);
    mesh.position.set(body.x, body.y, 0);
    mesh.rotation.z = body.angle;
    this.scene.add(mesh);
    this.cookieMeshes.set(body.id, mesh);
  }

  removeCookieBody(body) {
    const mesh = this.cookieMeshes.get(body.id);
    if (mesh) {
      this.scene.remove(mesh);
      this.cookieMeshes.delete(body.id);
    }
  }

  syncBodies(bodies) {
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const mesh = this.cookieMeshes.get(b.id);
      if (!mesh) continue;
      mesh.position.set(b.x, b.y, 0);
      mesh.rotation.z = b.angle;
      const s = b.scaleAnim < 1 && !this.reducedMotion
        ? Math.max(0.4, 1 + Math.sin(b.scaleAnim * Math.PI) * 0.16 * (1 - b.scaleAnim) - (1 - b.scaleAnim) * 0.35)
        : 1;
      mesh.scale.setScalar(s);
    }
  }

  addShake(amount) {
    if (!this.reducedMotion) this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  setOverflowVisual(ratio, elapsed) {
    const c = clamp(ratio, 0, 1);
    this.overflowLineFront.material.opacity = 0.62 + c * 0.38;
    this.dangerVeilMat.opacity = c > 0.05 ? c * (0.08 + (0.5 + 0.5 * Math.sin(elapsed * 14)) * 0.1) : 0;
  }

  screenToWorldX(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return 0;
    this.pointerNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.raycaster.ray.intersectPlane(this.playPlane, this.rayHit) ? this.rayHit.x : 0;
  }

  worldToScreen(x, y) {
    this._projVec.set(x, y, 0.5).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (this._projVec.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this._projVec.y * 0.5 + 0.5) * rect.height
    };
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!w || !h) return;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);

    const narrow = w < 640;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
    const dist = Math.max((narrow ? 15.2 : 14.2) / (2 * tanHalf), (narrow ? 9.7 : 10.6) / (2 * tanHalf * this.camera.aspect));
    const targetY = narrow ? 5.25 : 5.15;

    this.baseCamPos.set(0, targetY + 0.85, dist);
    this.lookTarget.set(0, targetY, 0);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookTarget);
  }

  render(dt) {
    if (this.boxRevealed && this.revealProgress < 1) {
      this.revealProgress = Math.min(1, this.revealProgress + dt * 2.6);
      this._applyRevealTransform();
    }
    if (this.shakeTrauma > 0.001) {
      const mag = this.shakeTrauma * this.shakeTrauma * 0.24;
      this.camera.position.set(
        this.baseCamPos.x + (Math.random() - 0.5) * 2 * mag,
        this.baseCamPos.y + (Math.random() - 0.5) * 2 * mag,
        this.baseCamPos.z
      );
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.8);
    } else {
      this.camera.position.copy(this.baseCamPos);
    }
    this.camera.lookAt(this.lookTarget);
    this.effects.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
}
