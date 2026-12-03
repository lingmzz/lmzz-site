import * as THREE from 'three';
import { SPECIAL_TYPES } from '../stages.js';

const SIDE_COLORS = {
  [SPECIAL_TYPES.NORMAL]: 0xd4d8df,
  [SPECIAL_TYPES.ARMOR]: 0xdc2626,
  [SPECIAL_TYPES.COBALT]: 0x2563eb,
  [SPECIAL_TYPES.EMERALD]: 0x059669,
  [SPECIAL_TYPES.GOLD]: 0xd97706,
  [SPECIAL_TYPES.FIREWALL]: 0x334155,
  [SPECIAL_TYPES.BOSS]: 0x991b1b
};

const SHARD_ACCENT_COLORS = {
  [SPECIAL_TYPES.NORMAL]: 0x9ca3af,
  [SPECIAL_TYPES.ARMOR]: 0xef4444,
  [SPECIAL_TYPES.COBALT]: 0x3b82f6,
  [SPECIAL_TYPES.EMERALD]: 0x10b981,
  [SPECIAL_TYPES.GOLD]: 0xf59e0b,
  [SPECIAL_TYPES.FIREWALL]: 0x475569,
  [SPECIAL_TYPES.BOSS]: 0xdc2626
};

function drawBrickFaceTexture(
  text,
  styleInfo,
  widthPx,
  heightPx,
  hp,
  maxHp,
  special = SPECIAL_TYPES.NORMAL,
  isBossCore = false
) {
  const dpr = 3;
  const cw = Math.max(32, Math.ceil(widthPx * dpr));
  const ch = Math.max(32, Math.ceil(heightPx * dpr));
  const damageRatio = maxHp > 0 ? 1 - hp / maxHp : 0;

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');

  // Background tint reacts subtly on damage (pure white at full HP for exact 2D disguise)
  if (damageRatio > 0) {
    if (special === SPECIAL_TYPES.BOSS || special === SPECIAL_TYPES.ARMOR) {
      ctx.fillStyle = damageRatio > 0.5 ? '#fee2e2' : '#fef2f2';
    } else if (special === SPECIAL_TYPES.FIREWALL) {
      ctx.fillStyle = '#e2e8f0';
    } else if (special === SPECIAL_TYPES.GOLD) {
      ctx.fillStyle = '#fef3c7';
    } else {
      ctx.fillStyle = '#f3f4f6';
    }
  } else {
    ctx.fillStyle = '#ffffff';
  }
  ctx.fillRect(0, 0, cw, ch);

  // Subtle damage border
  if (damageRatio > 0) {
    ctx.strokeStyle =
      special === SPECIAL_TYPES.BOSS || special === SPECIAL_TYPES.ARMOR
        ? 'rgba(185, 28, 28, 0.55)'
        : special === SPECIAL_TYPES.FIREWALL
          ? 'rgba(51, 65, 85, 0.5)'
          : 'rgba(17, 17, 17, 0.25)';
    ctx.lineWidth = Math.max(2, dpr * 1.2);
    ctx.strokeRect(dpr * 0.8, dpr * 0.8, cw - dpr * 1.6, ch - dpr * 1.6);
  }

  // Exact DOM computed glyph
  const fontSize = parseFloat(styleInfo.fontSize) * dpr;
  ctx.font = `${styleInfo.fontWeight} ${fontSize}px ${styleInfo.fontFamily}`;
  ctx.fillStyle = isBossCore && damageRatio > 0.65 ? '#991b1b' : styleInfo.color || '#111111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cw / 2, ch / 2 + fontSize * 0.03);

  // Procedural ink cracks on damaged multi-HP bricks
  if (damageRatio > 0) {
    ctx.save();
    ctx.strokeStyle =
      special === SPECIAL_TYPES.BOSS || special === SPECIAL_TYPES.ARMOR ? '#991b1b' : '#334155';
    ctx.lineWidth = Math.max(1.8, dpr * 0.8);
    ctx.lineCap = 'round';

    const cracks = isBossCore ? Math.min(5, Math.ceil(damageRatio * 5) + 1) : damageRatio > 0.55 ? 3 : 2;
    for (let c = 0; c < cracks; c++) {
      ctx.beginPath();
      const startX = cw * (0.14 + (c / Math.max(1, cracks)) * 0.72);
      const startY = c % 2 === 0 ? 0 : ch;
      ctx.moveTo(startX, startY);
      ctx.lineTo(cw * (0.35 + ((c * 19) % 35) / 100), ch * 0.48);
      ctx.lineTo(cw * (0.72 - ((c * 13) % 40) / 100), c % 2 === 0 ? ch * 0.84 : ch * 0.16);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Boss Core live HP pips along bottom edge once hit
  if (isBossCore && damageRatio > 0 && maxHp > 1) {
    const pipGap = dpr * 4;
    const totalW = cw * 0.68;
    const pipW = (totalW - pipGap * (maxHp - 1)) / maxHp;
    const pipH = Math.max(4, dpr * 2.4);
    const startX = (cw - totalW) / 2;
    const y = ch - pipH - dpr * 3;
    for (let i = 0; i < maxHp; i++) {
      ctx.fillStyle = i < hp ? '#dc2626' : 'rgba(153, 27, 27, 0.18)';
      ctx.fillRect(startX + i * (pipW + pipGap), y, pipW, pipH);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export class BrickFactory {
  /**
   * Measure all token spans in the DOM and create exact 1:1 aligned 3D brick entities.
   */
  static buildFromDom(tokens, sceneManager) {
    const bricks = [];
    const { arena } = sceneManager;

    for (const token of tokens) {
      const rect = token.el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;

      const computed = window.getComputedStyle(token.el);
      const styleInfo = {
        fontSize: computed.fontSize,
        fontWeight: computed.fontWeight,
        fontFamily: computed.fontFamily,
        color: computed.color
      };

      const world = sceneManager.rectToWorld(rect);
      const gapX = Math.min(0.025, world.w * 0.08);
      const gapY = Math.min(0.03, world.h * 0.1);
      const w = Math.max(world.w - gapX, 0.08);
      const h = Math.max(world.h - gapY, 0.14);

      const clampedX = Math.max(arena.left + w / 2 + 0.05, Math.min(arena.right - w / 2 - 0.05, world.x));
      const clampedY = Math.min(arena.top - h / 2 - 0.08, world.y);

      const targetDepth = token.isBossCore
        ? 0.42
        : token.special === SPECIAL_TYPES.FIREWALL
          ? 0.28
          : token.isHeading
            ? token.hp >= 3
              ? 0.34
              : 0.26
            : token.hp >= 2
              ? 0.22
              : 0.16;

      const topTex = drawBrickFaceTexture(
        token.text,
        styleInfo,
        rect.width,
        rect.height,
        token.hp,
        token.hp,
        token.special,
        token.isBossCore
      );

      const sideColor = SIDE_COLORS[token.special] ?? SIDE_COLORS[SPECIAL_TYPES.NORMAL];
      const sideMat = new THREE.MeshStandardMaterial({
        color: sideColor,
        roughness:
          token.special === SPECIAL_TYPES.BOSS || token.special === SPECIAL_TYPES.FIREWALL
            ? 0.3
            : token.special === SPECIAL_TYPES.NORMAL
              ? 0.52
              : 0.36,
        metalness:
          token.special === SPECIAL_TYPES.BOSS || token.special === SPECIAL_TYPES.FIREWALL
            ? 0.35
            : token.special === SPECIAL_TYPES.GOLD
              ? 0.28
              : token.special === SPECIAL_TYPES.ARMOR
                ? 0.16
                : 0.05
      });

      const topMat = new THREE.MeshStandardMaterial({
        map: topTex,
        emissiveMap: topTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.26,
        roughness: 0.72,
        metalness: 0.0
      });

      const bottomMat = new THREE.MeshStandardMaterial({
        color: 0xe5e7eb,
        roughness: 0.8
      });

      const geo = new THREE.BoxGeometry(w, h, targetDepth);
      const mesh = new THREE.Mesh(geo, [sideMat, sideMat, sideMat, sideMat, topMat, bottomMat]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      mesh.scale.set(1, 1, 0.01);
      mesh.position.set(clampedX, clampedY, targetDepth * 0.005);

      // Compute safe patrol amplitude inside arena bounds (with optional left/right half-lane isolation)
      let patrol = null;
      if (token.patrol) {
        const lane = token.patrol.lane;
        const centerGap = 0.06;
        let minX = arena.left + w / 2 + 0.08;
        let maxX = arena.right - w / 2 - 0.08;

        if (lane === 'left') {
          maxX = Math.max(minX, -w / 2 - centerGap);
        } else if (lane === 'right') {
          minX = Math.min(maxX, w / 2 + centerGap);
        }

        const midX = (minX + maxX) / 2;
        const halfSpan = Math.max(0, (maxX - minX) / 2);

        if (lane === 'left' || lane === 'right') {
          // Smoothly oscillate across the assigned half-lane like twin sliding blast doors
          patrol = {
            baseX: midX,
            startX: clampedX,
            speed: token.patrol.speed ?? 1.8,
            phase: token.patrol.phase ?? 0,
            range: halfSpan,
            minX,
            maxX
          };
        } else {
          const roomLeft = Math.max(0, clampedX - minX);
          const roomRight = Math.max(0, maxX - clampedX);
          const maxSymmetric = Math.min(roomLeft, roomRight);
          const desired = Math.min(arena.width * 0.26, Math.max(0.35, maxSymmetric));
          patrol = {
            baseX: clampedX,
            startX: clampedX,
            speed: token.patrol.speed ?? 1.5,
            phase: token.patrol.phase ?? 0,
            range: Math.min(desired, Math.max(roomLeft, roomRight) * 0.85),
            minX,
            maxX
          };
        }
      }

      bricks.push({
        mesh,
        geo,
        sideMat,
        topMat,
        bottomMat,
        topTex,
        text: token.text,
        styleInfo,
        rectWidth: rect.width,
        rectHeight: rect.height,
        x: clampedX,
        y: clampedY,
        w,
        h,
        targetDepth,
        extrudeProgress: 0,
        extrudeDelay: 0,
        hp: token.hp,
        maxHp: token.hp,
        special: token.special,
        accentColor: SHARD_ACCENT_COLORS[token.special] ?? 0x9ca3af,
        score: token.score,
        dropChance: token.dropChance,
        forceDrop: token.forceDrop,
        patrol,
        explosive: token.explosive,
        isBossCore: token.isBossCore,
        hitRecoil: 0,
        alive: true
      });
    }

    return bricks;
  }

  static applyDamageVisual(brick) {
    const oldTex = brick.topTex;
    brick.topTex = drawBrickFaceTexture(
      brick.text,
      brick.styleInfo,
      brick.rectWidth,
      brick.rectHeight,
      brick.hp,
      brick.maxHp,
      brick.special,
      brick.isBossCore
    );
    brick.topMat.map = brick.topTex;
    brick.topMat.emissiveMap = brick.topTex;
    brick.topMat.needsUpdate = true;
    if (oldTex) oldTex.dispose();

    brick.sideMat.color.multiplyScalar(brick.isBossCore ? 0.94 : 0.86);
    brick.hitRecoil = 1.0;
  }

  static disposeBrick(brick) {
    brick.geo.dispose();
    brick.sideMat.dispose();
    brick.topMat.dispose();
    brick.bottomMat.dispose();
    if (brick.topTex) brick.topTex.dispose();
  }
}
