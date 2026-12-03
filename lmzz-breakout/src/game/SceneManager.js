import * as THREE from 'three';

export const WORLD_SCALE = 0.01; // 100px = 1 world unit

export class SceneManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);

    this.fov = 40;
    this.camera = new THREE.PerspectiveCamera(this.fov, window.innerWidth / window.innerHeight, 0.1, 100);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    // Camera transition state: 0 = exact 2D DOM alignment, 1 = 3D tabletop view
    this.cameraTilt = 0;
    this.targetTilt = 0;
    this.shakeIntensity = 0;

    // Arena metrics (world units)
    this.viewW = 10;
    this.viewH = 8;
    this.camDist = 10;
    this.arena = { left: -4, right: 4, top: 3.4, bottom: -3.8, width: 8, height: 7.2, paddleY: -3.2 };

    this._setupLightsAndFloor();
    this._setupArenaRails();
    this.resize();
  }

  _setupLightsAndFloor() {
    const ambient = new THREE.AmbientLight(0xffffff, 0.92);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 0.35);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight(0xfffcf7, 0.9);
    this.dirLight.position.set(-4.5, 5.2, 11.5);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 30;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.radius = 2.6;
    this.scene.add(this.dirLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.28);
    rimLight.position.set(5.5, -3.5, 6.5);
    this.scene.add(rimLight);

    // Shadow-receiving invisible plane over pure white background
    const floorGeo = new THREE.PlaneGeometry(40, 40);
    this.floorMat = new THREE.ShadowMaterial({
      color: 0x0f172a,
      opacity: 0.0 // fades in during 2D -> 3D transition
    });
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    this.floorMesh.position.z = 0;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);
  }

  _setupArenaRails() {
    this.railsGroup = new THREE.Group();
    this.railMat = new THREE.MeshStandardMaterial({
      color: 0xd8dde4,
      roughness: 0.65,
      metalness: 0.08,
      transparent: true,
      opacity: 0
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
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.viewW = w * WORLD_SCALE;
    this.viewH = h * WORLD_SCALE;
    const halfFovRad = THREE.MathUtils.degToRad(this.fov / 2);
    this.camDist = (this.viewH / 2) / Math.tan(halfFovRad);

    // Arena dimensions fit nicely inside desktop and mobile viewports
    const maxArenaW = Math.min(this.viewW * 0.92, 8.2);
    const halfW = maxArenaW / 2;
    const top = this.viewH * 0.425;
    const bottom = -this.viewH * 0.46;
    const paddleY = -this.viewH * 0.375;

    this.arena = {
      left: -halfW,
      right: halfW,
      top,
      bottom,
      width: maxArenaW,
      height: top - bottom,
      paddleY
    };

    // Fit shadow camera tightly to arena for crisp shadows
    const pad = Math.max(this.viewW, this.viewH) * 0.65;
    this.dirLight.shadow.camera.left = -pad;
    this.dirLight.shadow.camera.right = pad;
    this.dirLight.shadow.camera.top = pad;
    this.dirLight.shadow.camera.bottom = -pad;
    this.dirLight.shadow.camera.updateProjectionMatrix();

    this._updateRailLayout(this.cameraTilt);
    this._applyCameraTransform(0, 0);
  }

  _updateRailLayout(t) {
    const thickness = 0.045;
    const depth = Math.max(0.005, 0.14 * t);
    const sideH = this.arena.top - this.arena.paddleY + 0.32;
    const sideCenterY = (this.arena.top + (this.arena.paddleY - 0.32)) / 2;

    this.leftRail.scale.set(thickness, sideH, depth);
    this.leftRail.position.set(this.arena.left - thickness / 2, sideCenterY, depth / 2);

    this.rightRail.scale.set(thickness, sideH, depth);
    this.rightRail.position.set(this.arena.right + thickness / 2, sideCenterY, depth / 2);

    this.topRail.scale.set(this.arena.width + thickness * 2, thickness, depth);
    this.topRail.position.set(0, this.arena.top + thickness / 2, depth / 2);

    this.railMat.opacity = Math.min(0.92, t * 1.15);
    this.railsGroup.visible = t > 0.02;
  }

  /**
   * Convert a DOMRect (viewport pixels) to exact world-space center and size at z = 0.
   */
  rectToWorld(rect) {
    const cx = (rect.left + rect.width / 2 - window.innerWidth / 2) * WORLD_SCALE;
    const cy = -(rect.top + rect.height / 2 - window.innerHeight / 2) * WORLD_SCALE;
    return {
      x: cx,
      y: cy,
      w: rect.width * WORLD_SCALE,
      h: rect.height * WORLD_SCALE
    };
  }

  /**
   * Project screen clientX/clientY onto the Z = 0 arena plane without parallax drift.
   */
  screenToWorld(clientX, clientY) {
    this.pointerNdc.x = (clientX / window.innerWidth) * 2 - 1;
    this.pointerNdc.y = -(clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const out = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.groundPlane, out);
    return out;
  }

  setTargetTilt(tilt) {
    this.targetTilt = tilt;
  }

  snapTilt(tilt) {
    this.cameraTilt = tilt;
    this.targetTilt = tilt;
    this.floorMat.opacity = 0.16 * tilt;
    this._updateRailLayout(tilt);
    this._applyCameraTransform(0, 0);
  }

  addShake(amount) {
    if (this.reducedMotion) return;
    this.shakeIntensity = Math.min(0.22, this.shakeIntensity + amount);
  }

  _applyCameraTransform(shakeX, shakeY) {
    const t = this.cameraTilt;
    // Cubic ease-out curve for graceful dimensional shift
    const eased = 1 - Math.pow(1 - t, 3);
    const tiltFactor = this.reducedMotion ? 0.45 : 1.0;

    const camY = -this.viewH * 0.30 * eased * tiltFactor;
    const camZ = this.camDist * (1 + 0.065 * eased);
    const lookY = this.viewH * 0.025 * eased * tiltFactor;

    this.camera.position.set(shakeX, camY + shakeY, camZ);
    this.camera.lookAt(shakeX * 0.3, lookY + shakeY * 0.3, 0);
  }

  update(dt) {
    if (Math.abs(this.cameraTilt - this.targetTilt) > 0.0005) {
      const speed = this.targetTilt > this.cameraTilt ? 1.55 : 2.6;
      const step = dt * speed;
      if (this.cameraTilt < this.targetTilt) {
        this.cameraTilt = Math.min(this.targetTilt, this.cameraTilt + step);
      } else {
        this.cameraTilt = Math.max(this.targetTilt, this.cameraTilt - step);
      }
      this.floorMat.opacity = 0.16 * this.cameraTilt;
      this._updateRailLayout(this.cameraTilt);
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.001) {
      shakeX = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.pow(0.0015, dt);
      if (this.shakeIntensity < 0.001) this.shakeIntensity = 0;
    }

    this._applyCameraTransform(shakeX, shakeY);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
