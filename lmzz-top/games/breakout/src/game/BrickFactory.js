import * as THREE from 'three';
import { clamp } from '../../../../src/shared/core.js';
import { createCanvasTex } from '../../../../src/shared/three-kit.js';
import { SPECIAL_TYPES as T } from '../stages.js';

const SIDE_STYLE = {
  [T.NORMAL]:   [0xd4d8df, 0x9ca3af, 0.52, 0.05],
  [T.ARMOR]:    [0xdc2626, 0xef4444, 0.36, 0.16],
  [T.COBALT]:   [0x2563eb, 0x3b82f6, 0.36, 0.05],
  [T.EMERALD]:  [0x059669, 0x10b981, 0.36, 0.05],
  [T.GOLD]:     [0xd97706, 0xf59e0b, 0.36, 0.28],
  [T.FIREWALL]: [0x334155, 0x475569, 0.30, 0.35],
  [T.BOSS]:     [0x991b1b, 0xdc2626, 0.30, 0.35]
};

function drawBrickFaceTexture(text, style, wPx, hPx, hp, maxHp, special = T.NORMAL, isBoss = false) {
  const dpr = 3;
  const cw = Math.max(32, Math.ceil(wPx * dpr));
  const ch = Math.max(32, Math.ceil(hPx * dpr));
  const dmg = maxHp > 0 ? 1 - hp / maxHp : 0;
  const isRed = special === T.BOSS || special === T.ARMOR;

  return createCanvasTex(cw, ch, (ctx) => {
    ctx.fillStyle = dmg <= 0 ? '#ffffff'
      : isRed ? (dmg > 0.5 ? '#fee2e2' : '#fef2f2')
        : special === T.FIREWALL ? '#e2e8f0'
          : special === T.GOLD ? '#fef3c7' : '#f3f4f6';
    ctx.fillRect(0, 0, cw, ch);

    if (dmg > 0) {
      ctx.strokeStyle = isRed ? 'rgba(185,28,28,0.55)'
        : special === T.FIREWALL ? 'rgba(51,65,85,0.5)' : 'rgba(17,17,17,0.25)';
      ctx.lineWidth = Math.max(2, dpr * 1.2);
      ctx.strokeRect(dpr * 0.8, dpr * 0.8, cw - dpr * 1.6, ch - dpr * 1.6);
    }

    const fs = parseFloat(style.fontSize) * dpr;
    ctx.font = `${style.fontWeight} ${fs}px ${style.fontFamily}`;
    ctx.fillStyle = isBoss && dmg > 0.65 ? '#991b1b' : style.color || '#111111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cw / 2, ch / 2 + fs * 0.03);

    if (dmg > 0) {
      ctx.save();
      ctx.strokeStyle = isRed ? '#991b1b' : '#334155';
      ctx.lineWidth = Math.max(1.8, dpr * 0.8);
      ctx.lineCap = 'round';
      const cracks = isBoss ? Math.min(5, Math.ceil(dmg * 5) + 1) : dmg > 0.55 ? 3 : 2;
      for (let c = 0; c < cracks; c++) {
        ctx.beginPath();
        ctx.moveTo(cw * (0.14 + (c / Math.max(1, cracks)) * 0.72), c % 2 === 0 ? 0 : ch);
        ctx.lineTo(cw * (0.35 + ((c * 19) % 35) / 100), ch * 0.48);
        ctx.lineTo(cw * (0.72 - ((c * 13) % 40) / 100), c % 2 === 0 ? ch * 0.84 : ch * 0.16);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (isBoss && dmg > 0 && maxHp > 1) {
      const gap = dpr * 4, totalW = cw * 0.68;
      const pipW = (totalW - gap * (maxHp - 1)) / maxHp;
      const pipH = Math.max(4, dpr * 2.4);
      const x0 = (cw - totalW) / 2, y0 = ch - pipH - dpr * 3;
      for (let i = 0; i < maxHp; i++) {
        ctx.fillStyle = i < hp ? '#dc2626' : 'rgba(153,27,27,0.18)';
        ctx.fillRect(x0 + i * (pipW + gap), y0, pipW, pipH);
      }
    }
  });
}

function buildPatrol(p, cx, w, arena) {
  let minX = arena.left + w / 2 + 0.08;
  let maxX = arena.right - w / 2 - 0.08;
  if (p.lane === 'left') maxX = Math.max(minX, -w / 2 - 0.06);
  else if (p.lane === 'right') minX = Math.min(maxX, w / 2 + 0.06);

  if (p.lane === 'left' || p.lane === 'right') {
    return { baseX: (minX + maxX) / 2, startX: cx, speed: p.speed ?? 1.8, phase: p.phase ?? 0, range: Math.max(0, (maxX - minX) / 2), minX, maxX };
  }
  const left = Math.max(0, cx - minX), right = Math.max(0, maxX - cx);
  const desired = Math.min(arena.width * 0.26, Math.max(0.35, Math.min(left, right)));
  return { baseX: cx, startX: cx, speed: p.speed ?? 1.5, phase: p.phase ?? 0, range: Math.min(desired, Math.max(left, right) * 0.85), minX, maxX };
}

export class BrickFactory {
  static buildFromDom(tokens, sceneManager) {
    const bricks = [];
    const { arena } = sceneManager;

    for (const tk of tokens) {
      const rect = tk.el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;

      const cs = window.getComputedStyle(tk.el);
      const styleInfo = { fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontFamily: cs.fontFamily, color: cs.color };
      const world = sceneManager.rectToWorld(rect);
      const w = Math.max(world.w - Math.min(0.025, world.w * 0.08), 0.08);
      const h = Math.max(world.h - Math.min(0.03, world.h * 0.1), 0.14);
      const x = clamp(world.x, arena.left + w / 2 + 0.05, arena.right - w / 2 - 0.05);
      const y = Math.min(arena.top - h / 2 - 0.08, world.y);

      const targetDepth = tk.isBossCore ? 0.42 : tk.special === T.FIREWALL ? 0.28
        : tk.isHeading ? (tk.hp >= 3 ? 0.34 : 0.26) : (tk.hp >= 2 ? 0.22 : 0.16);

      const topTex = drawBrickFaceTexture(tk.text, styleInfo, rect.width, rect.height, tk.hp, tk.hp, tk.special, tk.isBossCore);
      const [sideColor, accentColor, roughness, metalness] = SIDE_STYLE[tk.special] ?? SIDE_STYLE[T.NORMAL];
      const sideMat = new THREE.MeshStandardMaterial({ color: sideColor, roughness, metalness });
      const topMat = new THREE.MeshStandardMaterial({
        map: topTex, emissiveMap: topTex, emissive: 0xffffff, emissiveIntensity: 0.26, roughness: 0.72, metalness: 0
      });
      const bottomMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.8 });

      const geo = new THREE.BoxGeometry(w, h, targetDepth);
      const mesh = new THREE.Mesh(geo, [sideMat, sideMat, sideMat, sideMat, topMat, bottomMat]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.scale.set(1, 1, 0.01);
      mesh.position.set(x, y, targetDepth * 0.005);

      bricks.push({
        mesh, geo, sideMat, topMat, bottomMat, topTex,
        text: tk.text, styleInfo, rectWidth: rect.width, rectHeight: rect.height,
        x, y, w, h, targetDepth, extrudeProgress: 0, extrudeDelay: 0,
        hp: tk.hp, maxHp: tk.hp, special: tk.special, accentColor,
        score: tk.score, dropChance: tk.dropChance, forceDrop: tk.forceDrop,
        patrol: tk.patrol ? buildPatrol(tk.patrol, x, w, arena) : null,
        explosive: tk.explosive, isBossCore: tk.isBossCore, hitRecoil: 0, alive: true
      });
    }
    return bricks;
  }

  static applyDamageVisual(b) {
    const oldTex = b.topTex;
    b.topTex = drawBrickFaceTexture(b.text, b.styleInfo, b.rectWidth, b.rectHeight, b.hp, b.maxHp, b.special, b.isBossCore);
    b.topMat.map = b.topMat.emissiveMap = b.topTex;
    b.topMat.needsUpdate = true;
    oldTex?.dispose();
    b.sideMat.color.multiplyScalar(b.isBossCore ? 0.94 : 0.86);
    b.hitRecoil = 1.0;
  }

  static disposeBrick(b) {
    b.geo.dispose();
    b.sideMat.dispose();
    b.topMat.dispose();
    b.bottomMat.dispose();
    b.topTex?.dispose();
  }
}
