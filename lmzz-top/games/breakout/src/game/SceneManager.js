import * as THREE from 'three';
import { easeOutCubic, watchReducedMotion } from '../../../../src/shared/core.js';
import { guardWebGLContext, isMobileViewport } from '../../../../src/shared/three-kit.js';

export const WORLD_SCALE = 0.01;

export class SceneManager {
  constructor(canvas, { onContextLost, onContextRestored } = {}) {
    this.canvas = canvas;
    this.reducedMotion = watchReducedMotion((v) => { this.reducedMotion = v; });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);
    this.fov = 40;
    this.camera = new THREE.PerspectiveCamera(this.fov, window.innerWidth / window.innerHeight, 0.1, 100);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.75 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this._unguardContext = guardWebGLContext(canvas, onContextLost, onContextRestored);

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this._hitVec = new THREE.Vector3();

    this.cameraTilt = 0;
    this.targetTilt = 0;
    this.shakeIntensity = 0;
    this.viewW = 10;
    this.viewH = 8;
    this.camDist = 10;
    this.arena = { left: -4, right: 4, top: 3.4, bottom: -3.8, width: 8, height: 7.2, paddleY: -3.2 };

    // Lights + adaptive shadow map (1024 mobile / 1536 desktop)
    const mapRes = isMobileViewport() ? 1024 : 1536;
    this.dirLight = new THREE.DirectionalLight(0xfffcf7, 0.9);
    this.dirLight.position.set(-4.5, 5.2, 11.5);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(mapRes, mapRes);
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 30;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.radius = 2.6;

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.28);
    rimLight.position.set(5.5, -3.5, 6.5);
    this.scene.add(
      new THREE.AmbientLight(0xffffff, 0.92),
      new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 0.35),
      this.dirLight,
      rimLight
    );

    this.floorMat = new THREE.ShadowMaterial({ color: 0x0f172a, opacity: 0 });
    this.floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), this.floorMat);
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    this.railsGroup = new THREE.Group();
    this.railMat = new THREE.MeshStandardMaterial({
      color: 0xd8dde4, roughness: 0.65, metalness: 0.08, transparent: true, opacity: 0
    });
    const railGeo = new THREE.BoxGeometry(1, 1, 1);
    this.leftRail = new THREE.Mesh(railGeo, this.railMat);
    this.rightRail = new THREE.Mesh(railGeo, this.railMat);
    this.topRail = new THREE.Mesh(railGeo, this.railMat);
    for (const r of [this.leftRail, this.rightRail, this.topRail]) {
      r.castShadow = true;
      r.receiveShadow = true;
      this.railsGroup.add(r);
    }
    this.scene.add(this.railsGroup);
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.viewW = w * WORLD_SCALE;
    this.viewH = h * WORLD_SCALE;
    this.camDist = (this.viewH / 2) / Math.tan(THREE.MathUtils.degToRad(this.fov / 2));

    const maxArenaW = Math.min(this.viewW * 0.92, 8.2);
    const halfW = maxArenaW / 2;
    const top = this.viewH * 0.425;
    const bottom = -this.viewH * 0.46;
    this.arena = {
      left: -halfW, right: halfW, top, bottom,
      width: maxArenaW, height: top - bottom, paddleY: -this.viewH * 0.375
    };

    const pad = Math.max(this.viewW, this.viewH) * 0.65;
    Object.assign(this.dirLight.shadow.camera, { left: -pad, right: pad, top: pad, bottom: -pad });
    this.dirLight.shadow.camera.updateProjectionMatrix();

    this._updateRailLayout(this.cameraTilt);
    this._applyCameraTransform(0, 0);
  }

  _updateRailLayout(t) {
    const th = 0.045;
    const depth = Math.max(0.005, 0.14 * t);
    const sideH = this.arena.top - this.arena.paddleY + 0.32;
    const sideY = (this.arena.top + this.arena.paddleY - 0.32) / 2;
    this.leftRail.scale.set(th, sideH, depth);
    this.leftRail.position.set(this.arena.left - th / 2, sideY, depth / 2);
    this.rightRail.scale.set(th, sideH, depth);
    this.rightRail.position.set(this.arena.right + th / 2, sideY, depth / 2);
    this.topRail.scale.set(this.arena.width + th * 2, th, depth);
    this.topRail.position.set(0, this.arena.top + th / 2, depth / 2);
    this.railMat.opacity = Math.min(0.92, t * 1.15);
    this.railsGroup.visible = t > 0.02;
  }

  rectToWorld(rect) {
    return {
      x: (rect.left + rect.width / 2 - window.innerWidth / 2) * WORLD_SCALE,
      y: -(rect.top + rect.height / 2 - window.innerHeight / 2) * WORLD_SCALE,
      w: rect.width * WORLD_SCALE,
      h: rect.height * WORLD_SCALE
    };
  }

  screenToWorld(clientX, clientY) {
    this.pointerNdc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    this.raycaster.ray.intersectPlane(this.groundPlane, this._hitVec);
    return this._hitVec;
  }

  setTargetTilt(tilt) { this.targetTilt = tilt; }

  snapTilt(tilt) {
    this.cameraTilt = this.targetTilt = tilt;
    this.floorMat.opacity = 0.16 * tilt;
    this._updateRailLayout(tilt);
    this._applyCameraTransform(0, 0);
  }

  addShake(amount) {
    if (!this.reducedMotion) this.shakeIntensity = Math.min(0.22, this.shakeIntensity + amount);
  }

  _applyCameraTransform(sx, sy) {
    const eased = easeOutCubic(this.cameraTilt);
    const tf = this.reducedMotion ? 0.45 : 1.0;
    this.camera.position.set(sx, -this.viewH * 0.3 * eased * tf + sy, this.camDist * (1 + 0.065 * eased));
    this.camera.lookAt(sx * 0.3, this.viewH * 0.025 * eased * tf + sy * 0.3, 0);
  }

  update(dt) {
    if (Math.abs(this.cameraTilt - this.targetTilt) > 0.0005) {
      const step = dt * (this.targetTilt > this.cameraTilt ? 1.55 : 2.6);
      this.cameraTilt = this.cameraTilt < this.targetTilt
        ? Math.min(this.targetTilt, this.cameraTilt + step)
        : Math.max(this.targetTilt, this.cameraTilt - step);
      this.floorMat.opacity = 0.16 * this.cameraTilt;
      this._updateRailLayout(this.cameraTilt);
    }
    let sx = 0, sy = 0;
    if (this.shakeIntensity > 0.001) {
      sx = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      sy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.pow(0.0015, dt);
      if (this.shakeIntensity < 0.001) this.shakeIntensity = 0;
    }
    this._applyCameraTransform(sx, sy);
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
