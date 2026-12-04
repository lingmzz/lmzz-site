import * as THREE from 'three';
import { clamp, damp } from '../../../src/shared/core.js';
import { disposeTree } from '../../../src/shared/three-kit.js';

export { clamp, damp, disposeTree as disposeObject3D };

const _dir = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();

export function fitCameraDistance(camera, reqW, reqH, padding = 1.15) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * Math.max(camera.aspect, 0.35);
  return Math.max((reqH * 0.5 * padding) / tanV, (reqW * 0.5 * padding) / tanH);
}

export function setCamFromDir(ctx, dist, dx, dy, dz, lx, ly, lz, instant) {
  _look.set(lx, ly, lz);
  _dir.set(dx, dy, dz).normalize().multiplyScalar(dist);
  _pos.copy(_look).add(_dir);
  ctx.setCameraTarget(_pos, _look, instant);
}

export const matStd = (color, opts) => new THREE.MeshStandardMaterial(color !== undefined ? { color, ...opts } : opts);

export const boxMat = (top, side, front = side, back = side) => [side, side, top, side, front, back];

export function makeBox(w, h, d, mat, { pos, cast = true, recv = true } = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.castShadow = cast;
  mesh.receiveShadow = recv;
  return mesh;
}

export function makeRing(inner, outer, color, { opacity = 0.5, segs = 36, flat = true, depthWrite = true } = {}) {
  const geo = new THREE.RingGeometry(inner, outer, segs);
  if (flat) geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite });
  return { mesh: new THREE.Mesh(geo, mat), mat };
}

export const hitBox = (w, h, d) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
