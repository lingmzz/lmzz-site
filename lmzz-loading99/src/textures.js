import * as THREE from 'three';

function createCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createTexturePack(maxAnisotropy = 8) {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  return {
    runner99: makeRunnerTexture('99%', '#2563eb', aniso),
    runnerOverload: makeRunnerTexture('100+', '#059669', aniso),
    trackTop: makeTrackTopTexture(aniso),
    trackSide: makeTrackSideTexture(aniso),
    obstacle404: make404Texture(aniso),
    obstacle502: make502Texture(aniso),
    obstacleTimeout: makeTimeoutTexture(aniso),
    obstacleCors: makeCorsTexture(aniso),
    gate100: makeGlassGateTexture(aniso),
    packetLabelPct: makePacketBadgeTexture('+1%', '#d97706', aniso),
    packetLabelKb: makePacketBadgeTexture('KB', '#2563eb', aniso)
  };
}

function makeRunnerTexture(label, accent, aniso) {
  const { canvas, ctx } = createCanvas(256, 256);

  // Glossy obsidian face
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle architectural sheen gradient
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.14)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1, 'rgba(37,99,235,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Accent outer frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 232, 232);

  // Inner crisp hairline
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, 200, 200);

  // Corner registration ticks
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 84px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 124);

  // Tiny progress underline inside cube
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(54, 182, 148, 8);
  ctx.fillStyle = accent;
  ctx.fillRect(54, 182, label === '99%' ? 142 : 148, 8);

  return finalizeTexture(canvas, { anisotropy: aniso });
}

function makeTrackTopTexture(aniso) {
  const { canvas, ctx } = createCanvas(512, 256);

  // Gallery white / alabaster paper top
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  // Outer edge trim lines
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillRect(0, 248, 512, 8);

  // Subtle dashed center guide
  ctx.fillStyle = '#cbd5e1';
  for (let x = 16; x < 512; x += 64) {
    ctx.fillRect(x, 126, 30, 4);
  }

  // Precision ruler tick marks along both sides
  for (let i = 0; i < 16; i++) {
    const x = i * 32;
    const isMajor = i % 4 === 0;
    const len = isMajor ? 28 : 14;
    ctx.fillStyle = isMajor ? '#334155' : '#94a3b8';
    ctx.fillRect(x, 8, isMajor ? 3 : 2, len);
    ctx.fillRect(x, 248 - len, isMajor ? 3 : 2, len);
  }

  return finalizeTexture(canvas, { repeatX: 16, repeatY: 1, anisotropy: aniso });
}

function makeTrackSideTexture(aniso) {
  const { canvas, ctx } = createCanvas(512, 128);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 128);

  // Top dark border
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, 512, 12);

  // Bottom obsidian rail
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 96, 512, 32);

  // Subtle cobalt energy line
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, 82, 512, 8);

  // Millimeter ruler ticks on side wall
  for (let i = 0; i < 16; i++) {
    const x = i * 32;
    const major = i % 4 === 0;
    ctx.fillStyle = major ? '#111111' : '#94a3b8';
    ctx.fillRect(x, 16, major ? 3 : 2, major ? 34 : 18);
  }

  return finalizeTexture(canvas, { repeatX: 18, repeatY: 1, anisotropy: aniso });
}

function make404Texture(aniso) {
  const { canvas, ctx } = createCanvas(256, 320);

  // Crisp gallery white face with vermilion accent header
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 320);

  // Vermilion top band
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 62);

  // Ink architectural frame
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 310);

  // Header text
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HTTP ERROR', 128, 34);

  // Big bold 404
  ctx.fillStyle = '#111111';
  ctx.font = '700 96px ui-monospace, Consolas, monospace';
  ctx.fillText('404', 128, 168);

  // Divider line
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(32, 232, 192, 3);

  // Subtitle
  ctx.fillStyle = '#dc2626';
  ctx.font = '700 24px ui-monospace, Consolas, monospace';
  ctx.fillText('NOT FOUND', 128, 272);

  return finalizeTexture(canvas, { anisotropy: aniso });
}

function make502Texture(aniso) {
  const { canvas, ctx } = createCanvas(256, 512);

  // Deep crimson twin-stacked server block
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 512);

  // Architectural dark seams dividing into two server units
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 244, 500);

  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 248, 256, 16);

  // Upper unit white card inset
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(24, 34, 208, 186);

  ctx.fillStyle = '#111111';
  ctx.font = '700 84px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('502', 128, 114);

  ctx.fillStyle = '#dc2626';
  ctx.font = '700 22px ui-monospace, Consolas, monospace';
  ctx.fillText('BAD GATEWAY', 128, 180);

  // Lower unit server rack slits + warning LEDs
  for (let row = 0; row < 4; row++) {
    const y = 296 + row * 48;
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(28, y, 150, 22);
    ctx.fillStyle = row % 2 === 0 ? '#fef08a' : '#ffffff';
    ctx.fillRect(194, y + 4, 26, 14);
  }

  return finalizeTexture(canvas, { anisotropy: aniso });
}

function makeTimeoutTexture(aniso) {
  const { canvas, ctx } = createCanvas(512, 160);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 160);

  // Left & right vermilion hazard diagonal stripes
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 86, 160);
  ctx.rect(426, 0, 86, 160);
  ctx.clip();
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 16;
  for (let x = -160; x < 680; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 160);
    ctx.lineTo(x + 120, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Outer crisp border
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 150);

  // Center label
  ctx.fillStyle = '#dc2626';
  ctx.font = '700 56px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TIMEOUT', 256, 68);

  ctx.fillStyle = '#111111';
  ctx.font = '700 22px ui-monospace, Consolas, monospace';
  ctx.fillText('▼ PASS UNDER · 504 ▼', 256, 122);

  return finalizeTexture(canvas, { anisotropy: aniso });
}

function makeCorsTexture(aniso) {
  const { canvas, ctx } = createCanvas(256, 256);

  // Warm amber-vermilion split card
  ctx.fillStyle = '#fffbeb';
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal amber band
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, 0, 256, 56);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 200, 256, 56);

  // Border
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);

  // Bold CORS text
  ctx.fillStyle = '#111111';
  ctx.font = '700 72px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CORS', 128, 128);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 20px ui-monospace, Consolas, monospace';
  ctx.fillText('ORIGIN BLOCKED', 128, 30);
  ctx.fillText('NO-ACCESS', 128, 228);

  return finalizeTexture(canvas, { anisotropy: aniso });
}

function makeGlassGateTexture(aniso) {
  const { canvas, ctx } = createCanvas(512, 512);

  // Translucent cobalt-gold stained architectural glass
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, 'rgba(37, 99, 235, 0.42)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.32)');
  grad.addColorStop(1, 'rgba(217, 119, 6, 0.44)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Diagonal glass reflection highlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.lineTo(135, 0);
  ctx.lineTo(0, 220);
  ctx.lineTo(0, 120);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(260, 0);
  ctx.lineTo(310, 0);
  ctx.lineTo(70, 512);
  ctx.lineTo(20, 512);
  ctx.closePath();
  ctx.fill();

  // Architectural double frame
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 16;
  ctx.strokeRect(12, 12, 488, 488);

  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 6;
  ctx.strokeRect(32, 32, 448, 448);

  // Monumental 100% typography
  ctx.fillStyle = '#111111';
  ctx.font = '700 132px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('100%', 256, 232);

  ctx.fillStyle = '#2563eb';
  ctx.font = '700 32px Georgia, "Times New Roman", serif';
  ctx.fillText('BREAKTHROUGH', 256, 336);

  return finalizeTexture(canvas, { anisotropy: aniso });
}

function makePacketBadgeTexture(text, color, aniso) {
  const { canvas, ctx } = createCanvas(128, 64);

  ctx.clearRect(0, 0, 128, 64);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;

  // Pill rectangle
  ctx.beginPath();
  ctx.rect(8, 10, 112, 44);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '700 28px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 33);

  return finalizeTexture(canvas, { anisotropy: aniso });
}
