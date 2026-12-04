import { createCanvasTex } from '../../../src/shared/three-kit.js';

const MONO = 'ui-monospace, Consolas, Menlo, monospace';
const tex = (w, h, fn) => {
  const t = createCanvasTex(w, h, fn);
  t.anisotropy = 8;
  return t;
};

export function createBoardTexture(cols, rows, tileSize, padX, padZ) {
  const px = 180;
  const w = Math.round((cols * tileSize + padX * 2) * px);
  const h = Math.round((rows * tileSize + padZ * 2) * px);

  return tex(w, h, (ctx) => {
    const ox = padX * px, oz = padZ * px, step = tileSize * px;
    const gw = cols * step, gh = rows * step;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(ox, oz, gw, gh);

    // Alternating micro-checker & center optical alignment dots
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) & 1) {
          ctx.fillStyle = 'rgba(17,17,17,0.015)';
          ctx.fillRect(ox + c * step, oz + r * step, step, step);
        }
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(ox + (c + 0.5) * step, oz + (r + 0.5) * step, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crisp grid lines
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const x = Math.round(ox + c * step) + 0.5;
      ctx.moveTo(x, oz); ctx.lineTo(x, oz + gh);
    }
    for (let r = 0; r <= rows; r++) {
      const y = Math.round(oz + r * step) + 0.5;
      ctx.moveTo(ox, y); ctx.lineTo(ox + gw, y);
    }
    ctx.stroke();

    // Intersection crosshair fiducials
    ctx.strokeStyle = '#cbd5e1';
    ctx.beginPath();
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const x = ox + c * step, y = oz + r * step;
        ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y);
        ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7);
      }
    }
    ctx.stroke();

    // Borders
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(ox, oz, gw, gh);
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Coordinates & bench legend
    ctx.fillStyle = '#9ca3af';
    ctx.font = `600 20px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let c = 0; c < cols; c++) ctx.fillText(String.fromCharCode(65 + c), ox + (c + 0.5) * step, oz * 0.52);
    for (let r = 0; r < rows; r++) ctx.fillText(String(r + 1), ox * 0.52, oz + (r + 0.5) * step);

    ctx.font = `500 18px ${MONO}`;
    const ly = oz + gh + (h - oz - gh) * 0.54;
    ctx.textAlign = 'left';
    ctx.fillText('OPTIC BENCH // TLS 1.3', ox, ly);
    ctx.textAlign = 'right';
    ctx.fillText('lmzz.top', ox + gw, ly);
  });
}

export function createEmitterCapTexture() {
  return tex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#141416';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 68px ${MONO}`;
    ctx.fillText('SRC', w / 2, h / 2 - 12);
    ctx.fillStyle = '#60a5fa';
    ctx.font = `600 24px ${MONO}`;
    ctx.fillText('443 NM', w / 2, h / 2 + 52);
  });
}

export function createMitmTexture() {
  return tex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(220,38,38,0.16)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    for (let i = -w; i < w * 2; i += 38) { ctx.moveTo(i, 0); ctx.lineTo(i + h, h); }
    ctx.stroke();

    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillRect(0, h - 24, w, 24);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(28, 76, w - 56, 104);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 5;
    ctx.strokeRect(28, 76, w - 56, 104);

    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 54px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MITM', w / 2, h / 2 + 2);
  });
}

export function createTurntableTexture(accentHex, label) {
  return tex(256, 256, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 114, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 88, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, major = i % 4 === 0;
      ctx.strokeStyle = major ? accentHex : '#94a3b8';
      ctx.lineWidth = major ? 5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (major ? 92 : 98), cy + Math.sin(a) * (major ? 92 : 98));
      ctx.lineTo(cx + Math.cos(a) * 108, cy + Math.sin(a) * 108);
      ctx.stroke();
    }

    ctx.fillStyle = accentHex;
    ctx.font = `700 26px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 56);
  });
}
