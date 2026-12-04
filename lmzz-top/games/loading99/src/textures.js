import * as THREE from 'three';
import { createCanvasTex } from '../../../src/shared/three-kit.js';

const MONO = 'ui-monospace, Consolas, monospace';

function tex(w, h, draw, { rx = 1, ry = 1, aniso = 8 } = {}) {
  const t = createCanvasTex(w, h, draw);
  t.anisotropy = aniso;
  if (rx !== 1 || ry !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
  }
  return t;
}

const text = (ctx, str, x, y, size, color, font = MONO) => {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
};

export function createTexturePack(maxAniso = 8) {
  const aniso = Math.min(8, Math.max(1, maxAniso));
  const opts = { aniso };

  const runner = (label, accent) => tex(256, 256, (c) => {
    c.fillStyle = '#111111';
    c.fillRect(0, 0, 256, 256);
    const g = c.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, 'rgba(255,255,255,0.14)');
    g.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(37,99,235,0.18)');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = accent;
    c.lineWidth = 14;
    c.strokeRect(12, 12, 232, 232);
    c.strokeStyle = 'rgba(255,255,255,0.22)';
    c.lineWidth = 2;
    c.strokeRect(28, 28, 200, 200);
    text(c, label, 128, 124, 84, '#ffffff');
    c.fillStyle = 'rgba(255,255,255,0.18)';
    c.fillRect(54, 182, 148, 8);
    c.fillStyle = accent;
    c.fillRect(54, 182, label === '99%' ? 142 : 148, 8);
  }, opts);

  const badge = (label, color) => tex(128, 64, (c) => {
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.strokeStyle = color;
    c.lineWidth = 4;
    c.fillRect(8, 10, 112, 44);
    c.strokeRect(8, 10, 112, 44);
    text(c, label, 64, 33, 28, color);
  }, opts);

  return {
    runner99: runner('99%', '#2563eb'),
    runnerOverload: runner('100+', '#059669'),
    trackTop: tex(512, 256, (c) => {
      c.fillStyle = '#f8fafc';
      c.fillRect(0, 0, 512, 256);
      c.fillStyle = '#111111';
      c.fillRect(0, 0, 512, 8);
      c.fillRect(0, 248, 512, 8);
      c.fillStyle = '#cbd5e1';
      for (let x = 16; x < 512; x += 64) c.fillRect(x, 126, 30, 4);
      for (let i = 0; i < 16; i++) {
        const major = i % 4 === 0, len = major ? 28 : 14, w = major ? 3 : 2;
        c.fillStyle = major ? '#334155' : '#94a3b8';
        c.fillRect(i * 32, 8, w, len);
        c.fillRect(i * 32, 248 - len, w, len);
      }
    }, { rx: 16, aniso }),
    trackSide: tex(512, 128, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 512, 128);
      c.fillStyle = '#111111';
      c.fillRect(0, 0, 512, 12);
      c.fillRect(0, 96, 512, 32);
      c.fillStyle = '#2563eb';
      c.fillRect(0, 82, 512, 8);
      for (let i = 0; i < 16; i++) {
        const major = i % 4 === 0;
        c.fillStyle = major ? '#111111' : '#94a3b8';
        c.fillRect(i * 32, 16, major ? 3 : 2, major ? 34 : 18);
      }
    }, { rx: 18, aniso }),
    obstacle404: tex(256, 320, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 256, 320);
      c.fillStyle = '#dc2626';
      c.fillRect(0, 0, 256, 62);
      c.strokeStyle = '#111111';
      c.lineWidth = 10;
      c.strokeRect(5, 5, 246, 310);
      text(c, 'HTTP ERROR', 128, 34, 24, '#ffffff');
      text(c, '404', 128, 168, 96, '#111111');
      c.fillStyle = '#e5e7eb';
      c.fillRect(32, 232, 192, 3);
      text(c, 'NOT FOUND', 128, 272, 24, '#dc2626');
    }, opts),
    obstacle502: tex(256, 512, (c) => {
      c.fillStyle = '#dc2626';
      c.fillRect(0, 0, 256, 512);
      c.strokeStyle = '#111111';
      c.lineWidth = 12;
      c.strokeRect(6, 6, 244, 500);
      c.fillStyle = '#111111';
      c.fillRect(0, 248, 256, 16);
      c.fillStyle = '#ffffff';
      c.fillRect(24, 34, 208, 186);
      text(c, '502', 128, 114, 84, '#111111');
      text(c, 'BAD GATEWAY', 128, 180, 22, '#dc2626');
      for (let r = 0; r < 4; r++) {
        const y = 296 + r * 48;
        c.fillStyle = '#7f1d1d';
        c.fillRect(28, y, 150, 22);
        c.fillStyle = r % 2 === 0 ? '#fef08a' : '#ffffff';
        c.fillRect(194, y + 4, 26, 14);
      }
    }, opts),
    obstacleTimeout: tex(512, 160, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 512, 160);
      c.save();
      c.beginPath();
      c.rect(0, 0, 86, 160);
      c.rect(426, 0, 86, 160);
      c.clip();
      c.fillStyle = '#dc2626';
      c.fillRect(0, 0, 512, 160);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 16;
      for (let x = -160; x < 680; x += 42) {
        c.beginPath();
        c.moveTo(x, 160);
        c.lineTo(x + 120, 0);
        c.stroke();
      }
      c.restore();
      c.strokeStyle = '#111111';
      c.lineWidth = 10;
      c.strokeRect(5, 5, 502, 150);
      text(c, 'TIMEOUT', 256, 68, 56, '#dc2626');
      text(c, '▼ PASS UNDER · 504 ▼', 256, 122, 22, '#111111');
    }, opts),
    obstacleCors: tex(256, 256, (c) => {
      c.fillStyle = '#fffbeb';
      c.fillRect(0, 0, 256, 256);
      c.fillStyle = '#d97706';
      c.fillRect(0, 0, 256, 56);
      c.fillStyle = '#dc2626';
      c.fillRect(0, 200, 256, 56);
      c.strokeStyle = '#111111';
      c.lineWidth = 10;
      c.strokeRect(5, 5, 246, 246);
      text(c, 'CORS', 128, 128, 72, '#111111');
      text(c, 'ORIGIN BLOCKED', 128, 30, 20, '#ffffff');
      text(c, 'NO-ACCESS', 128, 228, 20, '#ffffff');
    }, opts),
    gate100: tex(512, 512, (c) => {
      const g = c.createLinearGradient(0, 0, 512, 512);
      g.addColorStop(0, 'rgba(37,99,235,0.42)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.32)');
      g.addColorStop(1, 'rgba(217,119,6,0.44)');
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 512);
      c.fillStyle = 'rgba(255,255,255,0.34)';
      [[[40, 0], [135, 0], [0, 220], [0, 120]], [[260, 0], [310, 0], [70, 512], [20, 512]]].forEach((pts) => {
        c.beginPath();
        pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
        c.fill();
      });
      c.strokeStyle = '#2563eb';
      c.lineWidth = 16;
      c.strokeRect(12, 12, 488, 488);
      c.strokeStyle = '#d97706';
      c.lineWidth = 6;
      c.strokeRect(32, 32, 448, 448);
      text(c, '100%', 256, 232, 132, '#111111');
      text(c, 'BREAKTHROUGH', 256, 336, 32, '#2563eb', 'Georgia, "Times New Roman", serif');
    }, opts),
    packetLabelPct: badge('+1%', '#d97706'),
    packetLabelKb: badge('KB', '#2563eb')
  };
}
