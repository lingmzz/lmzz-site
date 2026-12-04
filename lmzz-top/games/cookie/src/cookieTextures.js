import * as THREE from 'three';
import { createCanvasTex } from '../../../src/shared/three-kit.js';
import { COOKIE_TIERS } from './tiers.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateChips(tierIndex, count) {
  const rand = mulberry32(9011 + tierIndex * 379);
  const chips = [];
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const a = rand() * Math.PI * 2;
      const dist = 0.38 + Math.sqrt(rand()) * 0.44;
      const x = Math.cos(a) * dist;
      const y = Math.sin(a) * dist;
      const r = 0.055 + rand() * 0.045;
      if (chips.every((c) => Math.hypot(c.x - x, c.y - y) > c.r + r + 0.045)) {
        chips.push({
          x, y, r,
          rot: rand() * Math.PI * 2,
          aspect: 0.78 + rand() * 0.35,
          isWhite: tierIndex >= 5 && tierIndex <= 6 && rand() < 0.36
        });
        break;
      }
    }
  }
  return chips;
}

function paintCookieFace(ctx, size, def, chips, includeLabel = true) {
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.49;
  const rand = mulberry32(4242 + def.tier * 131);

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(cx - r * 0.14, cy - r * 0.16, r * 0.06, cx, cy, r);
  grad.addColorStop(0, def.doughLight);
  grad.addColorStop(0.68, def.doughMid);
  grad.addColorStop(0.92, def.doughEdge);
  grad.addColorStop(1, def.doughEdge);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.clip();

  // Crumb speckles & rim cracks
  for (let i = 0, n = Math.floor(size * 0.9); i < n; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * r * 0.96;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(60,26,6,0.09)' : 'rgba(255,246,224,0.13)';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, (0.4 + rand() * 1.6) * (size / 512), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(54,22,5,0.14)';
  ctx.lineWidth = Math.max(1, size * 0.0045);
  for (let i = 0; i < 6 + def.tier * 2; i++) {
    const a = rand() * Math.PI * 2;
    const sr = r * (0.64 + rand() * 0.22);
    const len = r * (0.1 + rand() * 0.14);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * sr, cy + Math.sin(a) * sr);
    ctx.lineTo(cx + Math.cos(a + (rand() - 0.5) * 0.28) * (sr + len), cy + Math.sin(a + (rand() - 0.5) * 0.28) * (sr + len));
    ctx.stroke();
  }

  // Embossed rim ring (+ dashed seal on 1MB / 1GB)
  ctx.strokeStyle = def.isGolden ? 'rgba(255,251,235,0.72)' : 'rgba(65,28,8,0.22)';
  ctx.lineWidth = size * (def.isGolden ? 0.028 : 0.018);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.93, 0, Math.PI * 2);
  ctx.stroke();

  if (def.tier >= 7) {
    ctx.strokeStyle = def.isGolden ? 'rgba(180,83,9,0.55)' : 'rgba(251,191,36,0.55)';
    ctx.lineWidth = size * 0.012;
    ctx.setLineDash([size * 0.03, size * 0.02]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Chocolate chips
  for (const c of chips) {
    const rx = c.r * r;
    const ry = rx * c.aspect;
    ctx.save();
    ctx.translate(cx + c.x * r, cy + c.y * r);
    ctx.rotate(c.rot);
    ctx.fillStyle = 'rgba(28,11,3,0.28)';
    ctx.beginPath();
    ctx.ellipse(rx * 0.14, ry * 0.18, rx * 1.05, ry * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.isWhite ? '#f7ead0' : def.chipColor;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.isWhite ? '#ffffff' : def.chipHighlight;
    ctx.globalAlpha = c.isWhite ? 0.8 : 0.55;
    ctx.beginPath();
    ctx.ellipse(-rx * 0.26, -ry * 0.26, rx * 0.34, ry * 0.24, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (def.isGolden) {
    const sheen = ctx.createLinearGradient(cx - r, cy - r, cx + r * 0.8, cy + r * 0.8);
    sheen.addColorStop(0, 'rgba(255,255,255,0.42)');
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.04)');
    sheen.addColorStop(0.6, 'rgba(254,243,199,0.22)');
    sheen.addColorStop(1, 'rgba(180,83,9,0.18)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, size, size);
  }

  if (includeLabel) {
    const { label } = def;
    const pw = size * (label.length >= 5 ? 0.54 : label.length >= 4 ? 0.46 : 0.38);
    const ph = size * 0.215;
    const pr = ph * 0.5;
    ctx.save();
    ctx.shadowColor = 'rgba(20,10,4,0.24)';
    ctx.shadowBlur = size * 0.025;
    ctx.shadowOffsetY = size * 0.01;
    ctx.fillStyle = def.labelBg;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, pr);
    } else {
      ctx.rect(cx - pw / 2, cy - ph / 2, pw, ph);
    }
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = def.isGolden ? '#fbbf24' : 'rgba(65,28,8,0.28)';
    ctx.lineWidth = Math.max(1.5, size * 0.008);
    ctx.stroke();

    const fs = Math.round(size * (label.length >= 5 ? 0.118 : label.length >= 4 ? 0.132 : 0.148));
    ctx.font = `700 ${fs}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
    ctx.fillStyle = def.labelInk;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + size * 0.006);
    ctx.restore();
  }
  ctx.restore();
}

function createBumpTex(size, def, chips) {
  const tex = createCanvasTex(size, size, (ctx) => {
    const cx = size / 2;
    const r = size * 0.49;
    const rand = mulberry32(7777 + def.tier * 89);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 360; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * r * 0.94;
      const g = rand() > 0.5 ? 158 : 98;
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cx + Math.sin(a) * d, 1.5 + rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e8e8e8';
    for (const c of chips) {
      const rx = c.r * r;
      ctx.save();
      ctx.translate(cx + c.x * r, cx + c.y * r);
      ctx.rotate(c.rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, rx * c.aspect, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function createEdgeTex(def) {
  const tex = createCanvasTex(256, 64, (ctx) => {
    const rand = mulberry32(1919 + def.tier * 53);
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, def.doughLight);
    grad.addColorStop(0.28, def.doughMid);
    grad.addColorStop(0.75, def.doughEdge);
    grad.addColorStop(1, def.doughMid);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(54,22,5,0.14)' : 'rgba(255,240,210,0.12)';
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 64, 1 + rand() * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

export class CookieAssetLibrary {
  constructor() {
    this.tierAssets = COOKIE_TIERS.map((def) => this._buildTierAsset(def));
  }

  _buildTierAsset(def) {
    const chips = generateChips(def.tier, def.chipCount);
    const faceTex = createCanvasTex(512, 512, (ctx) => paintCookieFace(ctx, 512, def, chips, true));
    const bumpTex = createBumpTex(256, def, chips);
    const edgeTex = createEdgeTex(def);

    const geometry = new THREE.CylinderGeometry(def.radius, def.radius * 0.96, def.thickness, 40, 1);
    geometry.rotateX(Math.PI / 2);

    const sideMat = new THREE.MeshStandardMaterial({
      map: edgeTex,
      roughness: def.isGolden ? 0.34 : 0.86,
      metalness: def.isGolden ? 0.28 : 0.03
    });
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      bumpMap: bumpTex,
      bumpScale: 0.032,
      roughness: def.isGolden ? 0.3 : 0.78,
      metalness: def.isGolden ? 0.34 : 0.04,
      emissive: new THREE.Color(def.isGolden ? '#b45309' : '#000000'),
      emissiveIntensity: def.isGolden ? 0.16 : 0
    });
    const backMat = new THREE.MeshStandardMaterial({ color: def.doughEdge, roughness: 0.9, metalness: 0.02 });
    const materials = [sideMat, faceMat, backMat];
    const previewMaterials = materials.map((m) => Object.assign(m.clone(), { transparent: true, opacity: 0.84 }));

    const chipGeo = new THREE.SphereGeometry(def.radius * 0.082, 10, 8);
    chipGeo.scale(1, 1, 0.38);
    const chipMat = new THREE.MeshStandardMaterial({ color: def.chipColor, roughness: 0.38, metalness: 0.08 });

    return { def, chips, geometry, materials, previewMaterials, chipGeo, chipMat };
  }

  createCookieMesh(tierIndex, { isPreview = false } = {}) {
    const a = this.tierAssets[tierIndex];
    const group = new THREE.Group();
    const body = new THREE.Mesh(a.geometry, isPreview ? a.previewMaterials : a.materials);
    body.castShadow = !isPreview;
    body.receiveShadow = !isPreview;
    group.add(body);

    if (!isPreview) {
      const zFace = a.def.thickness * 0.5 + 0.005;
      for (let i = 0, n = Math.min(6, a.chips.length); i < n; i++) {
        const c = a.chips[i];
        const dome = new THREE.Mesh(a.chipGeo, a.chipMat);
        dome.position.set(c.x * a.def.radius * 0.94, -c.y * a.def.radius * 0.94, zFace);
        dome.rotation.z = -c.rot;
        group.add(dome);
      }
    }
    return group;
  }

  drawMiniPreview(canvas, tierIndex) {
    const a = this.tierAssets[tierIndex];
    if (!a || !canvas) return;
    paintCookieFace(canvas.getContext('2d'), canvas.width, a.def, a.chips.slice(0, 7), false);
  }
}
