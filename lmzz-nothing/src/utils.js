import * as THREE from 'three';

/**
 * Compute camera distance needed so a bounding box (width x height)
 * centered at target fits comfortably inside the viewport on any aspect ratio.
 */
export function fitCameraDistance(camera, requiredWidth, requiredHeight, padding = 1.15) {
  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  const tanV = Math.tan(fovRad / 2);
  const tanH = tanV * Math.max(camera.aspect, 0.35);
  const distV = (requiredHeight * 0.5 * padding) / tanV;
  const distH = (requiredWidth * 0.5 * padding) / tanH;
  return Math.max(distV, distH);
}

/**
 * Recursively dispose geometries, materials, and textures under an Object3D.
 */
export function disposeObject3D(root) {
  root.traverse((obj) => {
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.map) m.map.dispose();
        if (m.emissiveMap) m.emissiveMap.dispose();
        m.dispose();
      }
    }
  });
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}
