import * as THREE from 'three';
import { createCanvasTex } from '../../../src/shared/three-kit.js';

const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

// 12 architectural server blade roles
export const SERVICE_CATALOG = [
  { code: 'DNS',   subtitle: 'RESOLVER', accent: '#2563eb', body: '#e7eaef', top: '#f4f6f9', dark: false },
  { code: 'CDN',   subtitle: 'EDGE POP', accent: '#059669', body: '#dde2e9', top: '#eef1f6', dark: false },
  { code: 'NGINX', subtitle: 'INGRESS',  accent: '#059669', body: '#272c35', top: '#343b47', dark: true  },
  { code: 'REDIS', subtitle: 'IN-MEM',   accent: '#dc2626', body: '#e4e2dc', top: '#f1f0ec', dark: false },
  { code: 'MYSQL', subtitle: 'PRIMARY',  accent: '#2563eb', body: '#d4dae3', top: '#e7ebf1', dark: false },
  { code: 'AUTH',  subtitle: 'OAUTH2',   accent: '#d97706', body: '#2f3540', top: '#3d4554', dark: true  },
  { code: 'API',   subtitle: 'GATEWAY',  accent: '#2563eb', body: '#e9ecef', top: '#f6f8fa', dark: false },
  { code: 'CACHE', subtitle: 'L2 TIER',  accent: '#d97706', body: '#dbd9d2', top: '#ecebe6', dark: false },
  { code: 'QUEUE', subtitle: 'BROKER',   accent: '#dc2626', body: '#cfd6e0', top: '#e3e8ef', dark: false },
  { code: 'WAF',   subtitle: 'SHIELD',   accent: '#dc2626', body: '#232830', top: '#303642', dark: true  },
  { code: 'SSL',   subtitle: 'TLS 1.3',  accent: '#059669', body: '#e3e7ed', top: '#f2f4f8', dark: false },
  { code: 'CORE',  subtitle: 'KERNEL',   accent: '#2563eb', body: '#1c2026', top: '#292f38', dark: true  },
];

const topTextureCache = new Map();

function getCachedTopTexture(role) {
  if (!topTextureCache.has(role.code)) {
    topTextureCache.set(role.code, createCanvasTex(256, 256, (ctx, s) => {
      ctx.fillStyle = role.top;
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = role.dark ? 'rgba(255,255,255,0.03)' : 'rgba(17,17,17,0.025)';
      for (let i = 0; i < 420; i++) ctx.fillRect((i * 73) % s, (i * 137) % s, 2, 2);

      ctx.strokeStyle = role.dark ? 'rgba(255,255,255,0.12)' : 'rgba(17,17,17,0.12)';
      ctx.lineWidth = 3;
      ctx.strokeRect(10, 10, s - 20, s - 20);

      ctx.strokeStyle = role.dark ? 'rgba(255,255,255,0.08)' : 'rgba(17,17,17,0.07)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s / 2 - 18, s / 2); ctx.lineTo(s / 2 + 18, s / 2);
      ctx.moveTo(s / 2, s / 2 - 18); ctx.lineTo(s / 2, s / 2 + 18);
      ctx.stroke();

      ctx.fillStyle = role.accent;
      ctx.fillRect(10, 10, 26, 4);
      ctx.fillRect(10, 10, 4, 26);
    }));
  }
  return topTextureCache.get(role.code);
}

function drawBladeFaceplate(role, floorNum, isFront) {
  return createCanvasTex(512, 96, (ctx, w, h) => {
    const ink = role.dark ? '#f3f5f8' : '#111111';
    const muted = role.dark ? 'rgba(243,245,248,0.52)' : 'rgba(17,17,17,0.48)';
    const slot = role.dark ? 'rgba(0,0,0,0.42)' : 'rgba(17,17,17,0.16)';
    const border = role.dark ? 'rgba(255,255,255,0.14)' : 'rgba(17,17,17,0.22)';

    ctx.fillStyle = role.body;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = role.dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.55)';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillStyle = role.dark ? 'rgba(0,0,0,0.35)' : 'rgba(17,17,17,0.14)';
    ctx.fillRect(0, h - 5, w, 5);
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    ctx.fillStyle = role.accent;
    ctx.fillRect(10, 14, 9, h - 28);

    ctx.fillStyle = muted;
    [28, w - 28].forEach((bx) => {
      ctx.beginPath();
      ctx.arc(bx, 22, 4, 0, Math.PI * 2);
      ctx.arc(bx, h - 22, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.textBaseline = 'middle';
    if (isFront) {
      ctx.fillStyle = ink;
      ctx.font = `700 42px ${MONO}`;
      ctx.fillText(role.code, 48, h / 2 + 2);
      ctx.fillStyle = role.dark ? 'rgba(255,255,255,0.1)' : 'rgba(17,17,17,0.07)';
      ctx.fillRect(202, 24, 72, 48);
      ctx.fillStyle = muted;
      ctx.font = `600 26px ${MONO}`;
      ctx.fillText(`${String(floorNum).padStart(2, '0')}U`, 214, h / 2 + 2);
      ctx.fillStyle = slot;
      for (let i = 0; i < 11; i++) ctx.fillRect(294 + i * 11, 24, 5, h - 48);
      [436, 456, 474].forEach((x, i) => {
        ctx.fillStyle = i === 0 ? role.accent : i === 1 ? '#059669' : muted;
        ctx.beginPath();
        ctx.arc(x, h / 2, i === 0 ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      ctx.fillStyle = ink;
      ctx.font = `700 32px ${MONO}`;
      ctx.fillText(role.code, 48, h / 2 - 10);
      ctx.fillStyle = muted;
      ctx.font = `600 18px ${MONO}`;
      ctx.fillText(role.subtitle, 48, h / 2 + 20);
      ctx.strokeStyle = border;
      ctx.lineWidth = 2;
      for (let b = 0; b < 3; b++) {
        const bx = 200 + b * 78;
        ctx.strokeRect(bx, 18, 66, h - 36);
        ctx.fillStyle = slot;
        ctx.fillRect(bx + 10, 30, 46, 8);
        ctx.fillRect(bx + 10, 44, 46, 8);
        ctx.fillRect(bx + 10, 58, 30, 6);
      }
      ctx.fillStyle = role.accent;
      ctx.fillRect(452, 26, 22, 8);
      ctx.fillStyle = muted;
      ctx.fillRect(452, 42, 22, 4);
      ctx.fillRect(452, 52, 16, 4);
    }
  });
}

export function createRackBaseMaterials() {
  const drawPedestal = (isFront) => createCanvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1b1f26'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2d333e'; ctx.fillRect(0, 0, w, 34);
    ctx.fillStyle = '#2563eb'; ctx.fillRect(0, 34, w, 5);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(24, 48, 12, h - 70);
    ctx.fillRect(w - 36, 48, 12, h - 70);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (let y = 64; y <= h - 38; y += 28) { ctx.fillRect(28, y, 4, 8); ctx.fillRect(w - 32, y, 4, 8); }

    if (isFront) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc'; ctx.font = '700 36px Georgia, "Times New Roman", serif';
      ctx.fillText('lmzz.top', w / 2, 102);
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(w / 2 - 120, 130, 240, 2);
      ctx.fillStyle = '#93c5fd'; ctx.font = `700 24px ${MONO}`;
      ctx.fillText('RACK 00 · BASE UNIT', w / 2, 166);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      for (let i = 0; i < 16; i++) ctx.fillRect(76 + i * 23, 200, 12, 24);
    } else {
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.font = `700 22px ${MONO}`;
      ctx.fillText('HTTP 503 // CHASSIS', 58, 92);
      ctx.fillStyle = 'rgba(255,255,255,0.36)'; ctx.font = `600 17px ${MONO}`;
      ctx.fillText('SPEC 3.20 × 3.20 · GALLERY ED.', 58, 124);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      for (let r = 0; r < 2; r++) for (let c = 0; c < 14; c++) ctx.fillRect(58 + c * 28, 152 + r * 36, 16, 22);
    }
  });

  const topTex = createCanvasTex(256, 256, (ctx, s) => {
    ctx.fillStyle = '#252b34'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 32; i < s; i += 32) { ctx.moveTo(i, 12); ctx.lineTo(i, s - 12); ctx.moveTo(12, i); ctx.lineTo(s - 12, i); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, s - 20, s - 20);
    ctx.fillStyle = '#2563eb';
    [[10, 10, 24, 4], [10, 10, 4, 24], [s - 34, 10, 24, 4], [s - 14, 10, 4, 24],
     [10, s - 14, 24, 4], [10, s - 34, 4, 24], [s - 34, s - 14, 24, 4], [s - 14, s - 34, 4, 24]]
      .forEach(([x, y, rw, rh]) => ctx.fillRect(x, y, rw, rh));
  });

  const frontTex = drawPedestal(true);
  const sideTex = drawPedestal(false);
  const dark = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.72, metalness: 0.1 });
  return {
    materials: [
      new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.62, metalness: 0.14 }),
      dark,
      new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.52, metalness: 0.18 }),
      dark,
      new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.58, metalness: 0.14 }),
      dark,
    ],
    textures: [frontTex, sideTex, topTex],
  };
}

export function createBladeMaterialSet(role, floorNum) {
  const frontTex = drawBladeFaceplate(role, floorNum, true);
  const sideTex = drawBladeFaceplate(role, floorNum, false);
  const r = role.dark ? 0.52 : 0.68, m = role.dark ? 0.16 : 0.06;
  const plain = new THREE.MeshStandardMaterial({ color: role.body, roughness: 0.74, metalness: 0.05 });
  return {
    materials: [
      new THREE.MeshStandardMaterial({ map: sideTex, roughness: r, metalness: m }),
      plain,
      new THREE.MeshStandardMaterial({ map: getCachedTopTexture(role), roughness: r - 0.06, metalness: m }),
      plain,
      new THREE.MeshStandardMaterial({ map: frontTex, roughness: r, metalness: m }),
      plain,
    ],
    ownedTextures: [frontTex, sideTex],
  };
}

export function createSliceMaterials(role) {
  const top = new THREE.MeshStandardMaterial({ map: getCachedTopTexture(role), roughness: 0.62, metalness: 0.08 });
  const body = new THREE.MeshStandardMaterial({ color: role.body, roughness: 0.72, metalness: 0.08 });
  const cut = new THREE.MeshStandardMaterial({ color: role.accent, roughness: 0.45, metalness: 0.12 });
  return [body, cut, top, body, body, cut];
}
