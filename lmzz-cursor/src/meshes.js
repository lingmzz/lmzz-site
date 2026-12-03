import * as THREE from 'three';
import { createButtonTexture, createModalTexture } from './textures.js';

const INK = 0x111111;
const WHITE = 0xffffff;
const COBALT = 0x2563eb;
const VERMILION = 0xdc2626;
const AMBER = 0xd97706;

/**
 * Builds the player's sculptural 3D Black Cursor Arrow.
 * Lives on the XY plane with thickness extruded along +Z.
 */
export function createPlayerCursorMesh() {
  const group = new THREE.Group();

  // Classic crisp pointer silhouette centered neatly around (0, 0)
  // Tip at (-0.18, +0.46), tail angled down-right
  const shape = new THREE.Shape();
  shape.moveTo(-0.18, 0.46); // sharp tip
  shape.lineTo(-0.18, -0.32); // left vertical spine
  shape.lineTo(0.01, -0.15); // inner notch left
  shape.lineTo(0.14, -0.43); // tail left
  shape.lineTo(0.27, -0.37); // tail bottom
  shape.lineTo(0.14, -0.09); // inner notch right
  shape.lineTo(0.36, -0.09); // right wing
  shape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  bodyGeo.translate(0, 0, -0.07);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: INK,
    roughness: 0.34,
    metalness: 0.08
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = false;
  group.add(bodyMesh);

  // Crisp white outline rim on top edge for razor gallery readability
  const edgesGeo = new THREE.EdgesGeometry(bodyGeo, 35);
  const edgesMat = new THREE.LineBasicMaterial({
    color: WHITE,
    transparent: true,
    opacity: 0.72
  });
  const outline = new THREE.LineSegments(edgesGeo, edgesMat);
  group.add(outline);

  // Subtle cobalt readiness glow core sitting under the cursor on the paper plane
  const readyRingGeo = new THREE.RingGeometry(0.34, 0.43, 36);
  const readyRingMat = new THREE.MeshBasicMaterial({
    color: COBALT,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const readyRing = new THREE.Mesh(readyRingGeo, readyRingMat);
  readyRing.position.z = -0.22;
  group.add(readyRing);

  // Post-hit / dash invulnerability aura ring
  const shieldRingGeo = new THREE.RingGeometry(0.48, 0.56, 36);
  const shieldRingMat = new THREE.MeshBasicMaterial({
    color: COBALT,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const shieldRing = new THREE.Mesh(shieldRingGeo, shieldRingMat);
  shieldRing.position.z = -0.18;
  group.add(shieldRing);

  // Small cobalt gem accent embedded on top of the pointer
  const gemGeo = new THREE.CircleGeometry(0.065, 16);
  const gemMat = new THREE.MeshBasicMaterial({ color: COBALT });
  const gem = new THREE.Mesh(gemGeo, gemMat);
  gem.position.set(-0.04, 0.05, 0.105);
  group.add(gem);

  group.userData = {
    bodyMat,
    edgesMat,
    readyRing,
    readyRingMat,
    shieldRing,
    shieldRingMat,
    gemMat
  };

  return group;
}

/**
 * Ghost afterimage mesh for Blink Dash trail.
 */
export function createCursorGhostMesh() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.18, 0.46);
  shape.lineTo(-0.18, -0.32);
  shape.lineTo(0.01, -0.15);
  shape.lineTo(0.14, -0.43);
  shape.lineTo(0.27, -0.37);
  shape.lineTo(0.14, -0.09);
  shape.lineTo(0.36, -0.09);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  const mat = new THREE.MeshBasicMaterial({
    color: COBALT,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Hunter 1: Grabby Hand (黑手追踪者)
 * Sculptural dark-ink 3D grabbing claw/hand facing +X so rotation.z aligns cleanly to travel angle.
 */
export function createHandMesh() {
  const group = new THREE.Group();

  const inkMat = new THREE.MeshStandardMaterial({
    color: INK,
    roughness: 0.42,
    metalness: 0.06
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: WHITE,
    roughness: 0.55
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: VERMILION });

  // Palm slab
  const palmGeo = new THREE.BoxGeometry(0.68, 0.72, 0.28);
  const palm = new THREE.Mesh(palmGeo, inkMat);
  palm.position.set(-0.08, 0, 0.16);
  palm.castShadow = true;
  group.add(palm);

  // Crisp white sleeve cuff at wrist (-X)
  const cuffGeo = new THREE.BoxGeometry(0.22, 0.62, 0.31);
  const cuff = new THREE.Mesh(cuffGeo, whiteMat);
  cuff.position.set(-0.46, 0, 0.16);
  cuff.castShadow = true;
  group.add(cuff);

  const cuffEdge = new THREE.LineSegments(
    new THREE.EdgesGeometry(cuffGeo),
    new THREE.LineBasicMaterial({ color: INK })
  );
  cuffEdge.position.copy(cuff.position);
  group.add(cuffEdge);

  // Vermilion tracking indicator dot on back of palm
  const eye = new THREE.Mesh(new THREE.CircleGeometry(0.085, 16), eyeMat);
  eye.position.set(-0.08, 0, 0.308);
  group.add(eye);

  // Articulated 3D fingers pointing +X (animate reaching/grabbing)
  const fingers = [];
  const fingerOffsets = [-0.25, -0.08, 0.09, 0.25];
  const fingerLengths = [0.46, 0.54, 0.52, 0.42];
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(0.24, fingerOffsets[i], 0.18);
    const fGeo = new THREE.BoxGeometry(fingerLengths[i], 0.11, 0.16);
    const fMesh = new THREE.Mesh(fGeo, inkMat);
    fMesh.position.set(fingerLengths[i] * 0.5, 0, 0);
    fMesh.castShadow = true;
    pivot.add(fMesh);
    group.add(pivot);
    fingers.push({ pivot, baseY: fingerOffsets[i], idx: i });
  }

  // Opposable thumb on -Y side
  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(0.05, -0.36, 0.16);
  const thumbGeo = new THREE.BoxGeometry(0.36, 0.13, 0.16);
  const thumbMesh = new THREE.Mesh(thumbGeo, inkMat);
  thumbMesh.position.set(0.14, -0.06, 0);
  thumbMesh.rotation.z = -0.55;
  thumbMesh.castShadow = true;
  thumbPivot.add(thumbMesh);
  group.add(thumbPivot);

  group.userData = { fingers, thumbPivot, inkMat };
  return group;
}

/**
 * Hunter 2: Lunge Button ([ 确定 ] 冲锋假按钮)
 * Classic white-and-black extruded 3D UI button with vivid vermilion underside + laser sightline.
 */
export function createButtonMesh(label) {
  const group = new THREE.Group();
  const width = 1.85;
  const height = 0.78;
  const depth = 0.26;

  const faceTex = createButtonTexture(label);
  const sideMat = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.45 });
  const topMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.35 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: VERMILION, roughness: 0.4 });

  // BoxGeometry material order: +X, -X, +Y, -Y, +Z (top), -Z (bottom)
  const capGeo = new THREE.BoxGeometry(width, height, depth);
  const cap = new THREE.Mesh(capGeo, [sideMat, sideMat, sideMat, sideMat, topMat, bottomMat]);
  cap.position.z = 0.23;
  cap.castShadow = true;
  group.add(cap);

  // Crimson underside pedestal slab that peeks below the white button
  const baseGeo = new THREE.BoxGeometry(width + 0.08, height + 0.08, 0.1);
  const baseMat = new THREE.MeshStandardMaterial({
    color: VERMILION,
    roughness: 0.32,
    emissive: VERMILION,
    emissiveIntensity: 0.12
  });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.z = 0.07;
  base.castShadow = true;
  group.add(base);

  // Dotted crimson laser lock-on sightline (lives in world space, toggled when locking)
  const laserGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0.04),
    new THREE.Vector3(16, 0, 0.04)
  ]);
  const laserMat = new THREE.LineDashedMaterial({
    color: VERMILION,
    dashSize: 0.32,
    gapSize: 0.22,
    transparent: true,
    opacity: 0
  });
  const laser = new THREE.Line(laserGeo, laserMat);
  laser.computeLineDistances();
  laser.visible = false;

  group.userData = { cap, base, baseMat, laser, laserMat, width, height };
  return group;
}

/**
 * Hunter 3: Magnet Modal (⚠ 弹窗 吸附磁铁)
 * Heavy 3D dialog box + pulsing cobalt magnetic field rings on the paper floor.
 */
export function createModalMesh(title, pullRadius = 3.8) {
  const group = new THREE.Group();
  const width = 1.96;
  const height = 1.46;
  const depth = 0.4;

  const faceTex = createModalTexture(title);
  const sideMat = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.48 });
  const topMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.38 });
  const baseMat = new THREE.MeshStandardMaterial({ color: COBALT, roughness: 0.35 });

  const bodyGeo = new THREE.BoxGeometry(width, height, depth);
  const body = new THREE.Mesh(bodyGeo, [sideMat, sideMat, sideMat, sideMat, topMat, baseMat]);
  body.position.z = depth * 0.5 + 0.08;
  body.castShadow = true;
  group.add(body);

  // Cobalt magnetic floor disc + contracting pulse rings
  const fieldDisc = new THREE.Mesh(
    new THREE.CircleGeometry(pullRadius, 48),
    new THREE.MeshBasicMaterial({
      color: COBALT,
      transparent: true,
      opacity: 0.055,
      depthWrite: false
    })
  );
  fieldDisc.position.z = 0.015;
  group.add(fieldDisc);

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(pullRadius - 0.05, pullRadius, 56),
    new THREE.MeshBasicMaterial({
      color: COBALT,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  outerRing.position.z = 0.02;
  group.add(outerRing);

  const pulseRings = [];
  for (let i = 0; i < 2; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: COBALT,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const rMesh = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.0, 48), rMat);
    rMesh.position.z = 0.022;
    group.add(rMesh);
    pulseRings.push({ mesh: rMesh, mat: rMat, phase: i * 0.5 });
  }

  group.userData = { body, outerRing, pulseRings, pullRadius };
  return group;
}

/**
 * Hunter 4: Marquee Trap (桌面拖拽选框)
 * Translucent cobalt expanding dashed desktop selection rectangle that snaps shut with a sharp red flash!
 */
export function createMarqueeMesh() {
  const group = new THREE.Group();

  // Unit square fill scaled dynamically to current (w, h)
  const fillMat = new THREE.MeshBasicMaterial({
    color: COBALT,
    transparent: true,
    opacity: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fillMat);
  fill.position.z = 0.024;
  group.add(fill);

  // Dashed rectangle outline (unit square from -0.5..0.5, vertex positions updated cleanly so dash lengths stay crisp)
  const borderGeo = new THREE.BufferGeometry();
  borderGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(5 * 3), 3)
  );
  const borderMat = new THREE.LineDashedMaterial({
    color: COBALT,
    dashSize: 0.2,
    gapSize: 0.12,
    transparent: true,
    opacity: 0.92
  });
  const border = new THREE.Line(borderGeo, borderMat);
  border.position.z = 0.03;
  group.add(border);

  // 4 classic tiny square desktop selection corner handles
  const handleGeo = new THREE.PlaneGeometry(0.14, 0.14);
  const handleMat = new THREE.MeshBasicMaterial({ color: COBALT, side: THREE.DoubleSide });
  const handles = [];
  for (let i = 0; i < 4; i++) {
    const h = new THREE.Mesh(handleGeo, handleMat);
    h.position.z = 0.035;
    group.add(h);
    handles.push(h);
  }

  // Rising 3D snap cage (only appears on the sharp red snap!)
  const snapMat = new THREE.MeshBasicMaterial({
    color: VERMILION,
    transparent: true,
    opacity: 0,
    wireframe: false,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const snapFlash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), snapMat);
  snapFlash.position.z = 0.05;
  group.add(snapFlash);

  group.userData = {
    fill,
    fillMat,
    border,
    borderGeo,
    borderMat,
    handles,
    handleMat,
    snapFlash,
    snapMat,
    updateRect(w, h) {
      const hw = Math.max(0.05, w * 0.5);
      const hh = Math.max(0.05, h * 0.5);
      fill.scale.set(hw * 2, hh * 2, 1);
      snapFlash.scale.set(hw * 2, hh * 2, 1);

      const pos = borderGeo.attributes.position.array;
      const pts = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
        [-hw, -hh]
      ];
      for (let i = 0; i < 5; i++) {
        pos[i * 3] = pts[i][0];
        pos[i * 3 + 1] = pts[i][1];
        pos[i * 3 + 2] = 0;
      }
      borderGeo.attributes.position.needsUpdate = true;
      border.computeLineDistances();

      handles[0].position.set(-hw, -hh, 0.035);
      handles[1].position.set(hw, -hh, 0.035);
      handles[2].position.set(hw, hh, 0.035);
      handles[3].position.set(-hw, hh, 0.035);
    },
    setColor(hex, fillOpacity) {
      fillMat.color.setHex(hex);
      fillMat.opacity = fillOpacity;
      borderMat.color.setHex(hex);
      handleMat.color.setHex(hex);
    }
  };

  return group;
}

/**
 * Red edge warning chevron peeking from the arena rail before a hunter spawns.
 */
export function createWarningMesh() {
  const group = new THREE.Group();

  const shape = new THREE.Shape();
  shape.moveTo(0.32, 0);
  shape.lineTo(-0.22, 0.24);
  shape.lineTo(-0.1, 0);
  shape.lineTo(-0.22, -0.24);
  shape.closePath();

  const mat = new THREE.MeshBasicMaterial({
    color: VERMILION,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide
  });
  const chevron = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
  chevron.position.z = 0.14;
  group.add(chevron);

  const ringMat = new THREE.MeshBasicMaterial({
    color: VERMILION,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 24), ringMat);
  ring.position.z = 0.04;
  group.add(ring);

  group.userData = { mat, ring, ringMat };
  return group;
}

/**
 * Architectural arena rails that rise cleanly around the white paper floor on awakening.
 */
export function createArenaRails() {
  const group = new THREE.Group();

  const railMat = new THREE.MeshStandardMaterial({
    color: INK,
    roughness: 0.45,
    metalness: 0.05
  });
  const accentMat = new THREE.MeshBasicMaterial({
    color: INK,
    transparent: true,
    opacity: 0.24
  });

  const geo = new THREE.BoxGeometry(1, 1, 1);
  const topRail = new THREE.Mesh(geo, railMat);
  const bottomRail = new THREE.Mesh(geo, railMat);
  const leftRail = new THREE.Mesh(geo, railMat);
  const rightRail = new THREE.Mesh(geo, railMat);

  for (const r of [topRail, bottomRail, leftRail, rightRail]) {
    r.castShadow = true;
    r.receiveShadow = true;
    group.add(r);
  }

  // Subtle corner architectural pins
  const pinGeo = new THREE.BoxGeometry(0.22, 0.22, 0.24);
  const pins = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(pinGeo, railMat);
    p.castShadow = true;
    group.add(p);
    pins.push(p);
  }

  // Faint inner perimeter hairline
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * 3), 3));
  const innerLine = new THREE.Line(lineGeo, accentMat);
  innerLine.position.z = 0.015;
  group.add(innerLine);

  group.userData = {
    resize(halfW, halfH) {
      const t = 0.09;
      const h = 0.16;
      const z = h * 0.5;
      topRail.scale.set(halfW * 2 + t, t, h);
      topRail.position.set(0, halfH, z);

      bottomRail.scale.set(halfW * 2 + t, t, h);
      bottomRail.position.set(0, -halfH, z);

      leftRail.scale.set(t, halfH * 2 + t, h);
      leftRail.position.set(-halfW, 0, z);

      rightRail.scale.set(t, halfH * 2 + t, h);
      rightRail.position.set(halfW, 0, z);

      pins[0].position.set(-halfW, -halfH, 0.12);
      pins[1].position.set(halfW, -halfH, 0.12);
      pins[2].position.set(halfW, halfH, 0.12);
      pins[3].position.set(-halfW, halfH, 0.12);

      const inset = 0.35;
      const iw = Math.max(0.5, halfW - inset);
      const ih = Math.max(0.5, halfH - inset);
      const arr = lineGeo.attributes.position.array;
      const pts = [
        [-iw, -ih],
        [iw, -ih],
        [iw, ih],
        [-iw, ih],
        [-iw, -ih]
      ];
      for (let i = 0; i < 5; i++) {
        arr[i * 3] = pts[i][0];
        arr[i * 3 + 1] = pts[i][1];
        arr[i * 3 + 2] = 0;
      }
      lineGeo.attributes.position.needsUpdate = true;
    }
  };

  return group;
}

export const COLORS = {
  INK,
  WHITE,
  COBALT,
  VERMILION,
  AMBER,
  EMERALD: 0x059669
};
