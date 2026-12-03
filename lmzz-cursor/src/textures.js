import * as THREE from 'three';

const BUTTON_LABELS = ['[ 确定 ]', '[ 跳过广告 ]', '[ 立即下载 ]', '[ 允许通知 ]', '[ 同意条款 ]'];
const MODAL_TITLES = ['⚠ 弹窗', '⚠ 系统提示', '⚠ Cookie 授权', '⚠ 立即升级'];

const buttonTextureCache = new Map();
const modalTextureCache = new Map();

function configureTexture(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function getButtonLabel(index = 0) {
  return BUTTON_LABELS[Math.abs(index) % BUTTON_LABELS.length];
}

export function getModalTitle(index = 0) {
  return MODAL_TITLES[Math.abs(index) % MODAL_TITLES.length];
}

export function createButtonTexture(label = '[ 确定 ]') {
  if (buttonTextureCache.has(label)) {
    return buttonTextureCache.get(label);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 208;
  const ctx = canvas.getContext('2d');

  // Crisp white UI button surface
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Inner subtle paper bevel
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(10, canvas.height - 24, canvas.width - 20, 14);

  // Vermilion left accent pip
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(14, 14, 10, canvas.height - 28);

  // Outer crisp ink border
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  // Corner micro ticks
  ctx.fillStyle = '#111111';
  ctx.fillRect(canvas.width - 26, 16, 8, 8);

  // Bold editorial/UI label
  ctx.fillStyle = '#111111';
  ctx.font = '700 62px Georgia, "Times New Roman", "PingFang SC", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2 + 6, canvas.height / 2 + 2);

  const tex = configureTexture(new THREE.CanvasTexture(canvas));
  buttonTextureCache.set(label, tex);
  return tex;
}

export function createModalTexture(title = '⚠ 弹窗') {
  if (modalTextureCache.has(title)) {
    return modalTextureCache.get(title);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');

  // Dialog background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Cobalt title header bar
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(8, 8, canvas.width - 16, 88);

  // Title text
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 42px Georgia, "Times New Roman", "PingFang SC", "Microsoft YaHei", serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 28, 54);

  // Fake window close X box (non-functional bait!)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 4;
  ctx.strokeRect(canvas.width - 74, 28, 44, 44);
  ctx.beginPath();
  ctx.moveTo(canvas.width - 63, 39);
  ctx.lineTo(canvas.width - 41, 61);
  ctx.moveTo(canvas.width - 41, 39);
  ctx.lineTo(canvas.width - 63, 61);
  ctx.stroke();

  // Editorial fake body copy lines + magnet icon glyph
  ctx.fillStyle = '#111111';
  ctx.font = '700 28px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('MAGNETIC DIALOG', canvas.width / 2, 152);

  // Subtle decorative text bars
  ctx.fillStyle = 'rgba(17, 17, 17, 0.16)';
  ctx.fillRect(58, 190, canvas.width - 116, 14);
  ctx.fillRect(92, 220, canvas.width - 184, 14);

  // Fake dual buttons at bottom
  ctx.fillStyle = '#111111';
  ctx.fillRect(72, 276, 168, 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px Georgia, "Microsoft YaHei", serif';
  ctx.fillText('立即吸附', 156, 308);

  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 5;
  ctx.strokeRect(272, 276, 168, 62);
  ctx.fillStyle = '#111111';
  ctx.fillText('稍后吸附', 356, 308);

  // Crisp outer ink frame
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  const tex = configureTexture(new THREE.CanvasTexture(canvas));
  modalTextureCache.set(title, tex);
  return tex;
}

export function createFloorPlateTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle gallery architectural grid dots
  ctx.fillStyle = 'rgba(17, 17, 17, 0.08)';
  const step = 128;
  for (let x = step; x < canvas.width; x += step) {
    for (let y = step; y < canvas.height; y += step) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Faint editorial center watermark etched into the paper floor
  ctx.fillStyle = 'rgba(17, 17, 17, 0.085)';
  ctx.font = '400 56px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('lmzz.top', canvas.width / 2, canvas.height / 2);

  // Subtle architectural corner crosshairs
  ctx.strokeStyle = 'rgba(17, 17, 17, 0.14)';
  ctx.lineWidth = 2;
  const m = 64;
  const len = 24;
  const corners = [
    [m, m],
    [canvas.width - m, m],
    [m, canvas.height - m],
    [canvas.width - m, canvas.height - m]
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx - len, cy);
    ctx.lineTo(cx + len, cy);
    ctx.moveTo(cx, cy - len);
    ctx.lineTo(cx, cy + len);
    ctx.stroke();
  }

  return configureTexture(new THREE.CanvasTexture(canvas));
}
