import * as THREE from 'three';
import { createButtonTexture, createModalTexture } from './textures.js';

export const COLORS = {
  INK: 0x111111, WHITE: 0xffffff, COBALT: 0x2563eb,
  VERMILION: 0xdc2626, AMBER: 0xd97706, EMERALD: 0x059669
};

const { INK, WHITE, COBALT, VERMILION } = COLORS;

const makeShape = (pts) => {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
};

const CURSOR_PTS = [[-0.18, 0.46], [-0.18, -0.32], [0.01, -0.15], [0.14, -0.43], [0.27, -0.37], [0.14, -0.09], [0.36, -0.09]];
const CHEVRON_PTS = [[0.32, 0], [-0.22, 0.24], [-0.1, 0], [-0.22, -0.24]];

// Shared reusable geometries & static materials (prevents GPU leaks across spawns)
let _g = null;
function geo() {
  if (_g) return _g;
  const cursorShape = makeShape(CURSOR_PTS);
  const cuff = new THREE.BoxGeometry(0.22, 0.62, 0.31);
  _g = {
    cursorBody: new THREE.ExtrudeGeometry(cursorShape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2 }).translate(0, 0, -0.07),
    cursorGhost: new THREE.ShapeGeometry(cursorShape),
    palm: new THREE.BoxGeometry(0.68, 0.72, 0.28),
    cuff,
    cuffEdge: new THREE.EdgesGeometry(cuff),
    eye: new THREE.CircleGeometry(0.085, 16),
    fingers: [0.46, 0.54, 0.52, 0.42].map((l) => new THREE.BoxGeometry(l, 0.11, 0.16)),
    thumb: new THREE.BoxGeometry(0.36, 0.13, 0.16),
    btnCap: new THREE.BoxGeometry(1.85, 0.78, 0.26),
    btnBase: new THREE.BoxGeometry(1.93, 0.86, 0.1),
    modalBody: new THREE.BoxGeometry(1.96, 1.46, 0.4),
    unitPlane: new THREE.PlaneGeometry(1, 1),
    handle: new THREE.PlaneGeometry(0.14, 0.14),
    pulseRing: new THREE.RingGeometry(0.95, 1.0, 48),
    warnChevron: new THREE.ShapeGeometry(makeShape(CHEVRON_PTS)),
    warnRing: new THREE.RingGeometry(0.28, 0.36, 24),
    inkMat: new THREE.MeshStandardMaterial({ color: INK, roughness: 0.42, metalness: 0.06 }),
    whiteMat: new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.55 }),
    redMat: new THREE.MeshStandardMaterial({ color: VERMILION, roughness: 0.4 }),
    cobaltMat: new THREE.MeshStandardMaterial({ color: COBALT, roughness: 0.35 }),
    eyeMat: new THREE.MeshBasicMaterial({ color: VERMILION }),
    inkLineMat: new THREE.LineBasicMaterial({ color: INK })
  };
  return _g;
}

const writeRectPts = (arr, hw, hh) => {
  const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh], [-hw, -hh]];
  for (let i = 0; i < 5; i++) { arr[i * 3] = pts[i][0]; arr[i * 3 + 1] = pts[i][1]; arr[i * 3 + 2] = 0; }
};

export function createPlayerCursorMesh() {
  const g = geo(), group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.34, metalness: 0.08 });
  const body = new THREE.Mesh(g.cursorBody, bodyMat);
  body.castShadow = true;
  const edgesMat = new THREE.LineBasicMaterial({ color: WHITE, transparent: true, opacity: 0.72 });
  const readyRingMat = new THREE.MeshBasicMaterial({ color: COBALT, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false });
  const readyRing = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.43, 36), readyRingMat);
  readyRing.position.z = -0.22;
  const shieldRingMat = new THREE.MeshBasicMaterial({ color: COBALT, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const shieldRing = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.56, 36), shieldRingMat);
  shieldRing.position.z = -0.18;
  const gemMat = new THREE.MeshBasicMaterial({ color: COBALT });
  const gem = new THREE.Mesh(new THREE.CircleGeometry(0.065, 16), gemMat);
  gem.position.set(-0.04, 0.05, 0.105);

  group.add(body, new THREE.LineSegments(new THREE.EdgesGeometry(g.cursorBody, 35), edgesMat), readyRing, shieldRing, gem);
  group.userData = { bodyMat, edgesMat, readyRing, readyRingMat, shieldRing, shieldRingMat, gemMat };
  return group;
}

export function createCursorGhostMesh() {
  return new THREE.Mesh(
    geo().cursorGhost,
    new THREE.MeshBasicMaterial({ color: COBALT, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
  );
}

export function createHandMesh() {
  const g = geo(), group = new THREE.Group();
  const palm = new THREE.Mesh(g.palm, g.inkMat);
  palm.position.set(-0.08, 0, 0.16); palm.castShadow = true;
  const cuff = new THREE.Mesh(g.cuff, g.whiteMat);
  cuff.position.set(-0.46, 0, 0.16); cuff.castShadow = true;
  const cuffEdge = new THREE.LineSegments(g.cuffEdge, g.inkLineMat);
  cuffEdge.position.copy(cuff.position);
  const eye = new THREE.Mesh(g.eye, g.eyeMat);
  eye.position.set(-0.08, 0, 0.308);
  group.add(palm, cuff, cuffEdge, eye);

  const offsets = [-0.25, -0.08, 0.09, 0.25], lengths = [0.46, 0.54, 0.52, 0.42];
  const fingers = offsets.map((oy, idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.24, oy, 0.18);
    const fm = new THREE.Mesh(g.fingers[idx], g.inkMat);
    fm.position.x = lengths[idx] * 0.5; fm.castShadow = true;
    pivot.add(fm); group.add(pivot);
    return { pivot, baseY: oy, idx };
  });

  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(0.05, -0.36, 0.16);
  const thumb = new THREE.Mesh(g.thumb, g.inkMat);
  thumb.position.set(0.14, -0.06, 0); thumb.rotation.z = -0.55; thumb.castShadow = true;
  thumbPivot.add(thumb); group.add(thumbPivot);

  group.userData = { fingers, thumbPivot };
  return group;
}

export function createButtonMesh(label) {
  const g = geo(), group = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({ map: createButtonTexture(label), roughness: 0.35 });
  const cap = new THREE.Mesh(g.btnCap, [g.inkMat, g.inkMat, g.inkMat, g.inkMat, topMat, g.redMat]);
  cap.position.z = 0.23; cap.castShadow = true;
  const baseMat = new THREE.MeshStandardMaterial({ color: VERMILION, roughness: 0.32, emissive: VERMILION, emissiveIntensity: 0.12 });
  const base = new THREE.Mesh(g.btnBase, baseMat);
  base.position.z = 0.07; base.castShadow = true;
  group.add(cap, base);

  const laserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0.04), new THREE.Vector3(16, 0, 0.04)]);
  const laserMat = new THREE.LineDashedMaterial({ color: VERMILION, dashSize: 0.32, gapSize: 0.22, transparent: true, opacity: 0 });
  const laser = new THREE.Line(laserGeo, laserMat);
  laser.computeLineDistances(); laser.visible = false;

  group.userData = { cap, base, baseMat, laser, laserMat, width: 1.85, height: 0.78 };
  return group;
}

export function createModalMesh(title, pullRadius = 3.8) {
  const g = geo(), group = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({ map: createModalTexture(title), roughness: 0.38 });
  const body = new THREE.Mesh(g.modalBody, [g.inkMat, g.inkMat, g.inkMat, g.inkMat, topMat, g.cobaltMat]);
  body.position.z = 0.28; body.castShadow = true;

  const disc = new THREE.Mesh(new THREE.CircleGeometry(pullRadius, 48), new THREE.MeshBasicMaterial({ color: COBALT, transparent: true, opacity: 0.055, depthWrite: false }));
  disc.position.z = 0.015;
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(pullRadius - 0.05, pullRadius, 56), new THREE.MeshBasicMaterial({ color: COBALT, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }));
  outerRing.position.z = 0.02;
  group.add(body, disc, outerRing);

  const pulseRings = [0, 0.5].map((phase) => {
    const mat = new THREE.MeshBasicMaterial({ color: COBALT, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(g.pulseRing, mat);
    mesh.position.z = 0.022;
    group.add(mesh);
    return { mesh, mat, phase };
  });

  group.userData = { body, outerRing, pulseRings, pullRadius };
  return group;
}

export function createMarqueeMesh() {
  const g = geo(), group = new THREE.Group();
  const fillMat = new THREE.MeshBasicMaterial({ color: COBALT, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
  const fill = new THREE.Mesh(g.unitPlane, fillMat); fill.position.z = 0.024;
  const borderGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3));
  const borderMat = new THREE.LineDashedMaterial({ color: COBALT, dashSize: 0.2, gapSize: 0.12, transparent: true, opacity: 0.92 });
  const border = new THREE.Line(borderGeo, borderMat); border.position.z = 0.03;
  const handleMat = new THREE.MeshBasicMaterial({ color: COBALT, transparent: true, opacity: 1, side: THREE.DoubleSide });
  const handles = Array.from({ length: 4 }, () => { const h = new THREE.Mesh(g.handle, handleMat); h.position.z = 0.035; group.add(h); return h; });
  const snapMat = new THREE.MeshBasicMaterial({ color: VERMILION, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const snapFlash = new THREE.Mesh(g.unitPlane, snapMat); snapFlash.position.z = 0.05;
  group.add(fill, border, snapFlash);

  group.userData = {
    fillMat, borderMat, handleMat, snapMat,
    updateRect(w, h) {
      const hw = Math.max(0.05, w * 0.5), hh = Math.max(0.05, h * 0.5);
      fill.scale.set(hw * 2, hh * 2, 1);
      snapFlash.scale.set(hw * 2, hh * 2, 1);
      writeRectPts(borderGeo.attributes.position.array, hw, hh);
      borderGeo.attributes.position.needsUpdate = true;
      border.computeLineDistances();
      [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].forEach(([x, y], i) => handles[i].position.set(x, y, 0.035));
    },
    setColor(hex, fillOpacity) {
      fillMat.color.setHex(hex); fillMat.opacity = fillOpacity;
      borderMat.color.setHex(hex); handleMat.color.setHex(hex);
    }
  };
  return group;
}

export function createWarningMesh() {
  const g = geo(), group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: VERMILION, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
  const chevron = new THREE.Mesh(g.warnChevron, mat); chevron.position.z = 0.14;
  const ringMat = new THREE.MeshBasicMaterial({ color: VERMILION, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(g.warnRing, ringMat); ring.position.z = 0.04;
  group.add(chevron, ring);
  group.userData = { mat, ring, ringMat };
  return group;
}

export function createArenaRails() {
  const g = geo(), group = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const rails = Array.from({ length: 4 }, () => {
    const r = new THREE.Mesh(box, g.inkMat);
    r.castShadow = r.receiveShadow = true;
    group.add(r);
    return r;
  });
  const pinGeo = new THREE.BoxGeometry(0.22, 0.22, 0.24);
  const pins = Array.from({ length: 4 }, () => { const p = new THREE.Mesh(pinGeo, g.inkMat); p.castShadow = true; group.add(p); return p; });
  const lineGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3));
  const innerLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.24 }));
  innerLine.position.z = 0.015;
  group.add(innerLine);

  group.userData = {
    resize(hw, hh) {
      const t = 0.09, h = 0.16, z = 0.08;
      rails[0].scale.set(hw * 2 + t, t, h); rails[0].position.set(0, hh, z);
      rails[1].scale.set(hw * 2 + t, t, h); rails[1].position.set(0, -hh, z);
      rails[2].scale.set(t, hh * 2 + t, h); rails[2].position.set(-hw, 0, z);
      rails[3].scale.set(t, hh * 2 + t, h); rails[3].position.set(hw, 0, z);
      [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].forEach(([x, y], i) => pins[i].position.set(x, y, 0.12));
      writeRectPts(lineGeo.attributes.position.array, Math.max(0.5, hw - 0.35), Math.max(0.5, hh - 0.35));
      lineGeo.attributes.position.needsUpdate = true;
    }
  };
  return group;
}
