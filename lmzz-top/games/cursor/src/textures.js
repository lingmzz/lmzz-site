import { createCanvasTex } from '../../../src/shared/three-kit.js';

const BUTTON_LABELS = ['[ 确定 ]', '[ 跳过广告 ]', '[ 立即下载 ]', '[ 允许通知 ]', '[ 同意条款 ]'];
const MODAL_TITLES = ['⚠ 弹窗', '⚠ 系统提示', '⚠ Cookie 授权', '⚠ 立即升级'];
const SERIF = 'Georgia, "Times New Roman", "PingFang SC", "Microsoft YaHei", serif';

const btnCache = new Map();
const modalCache = new Map();

export const getButtonLabel = (i = 0) => BUTTON_LABELS[Math.abs(i) % BUTTON_LABELS.length];
export const getModalTitle = (i = 0) => MODAL_TITLES[Math.abs(i) % MODAL_TITLES.length];

export function createButtonTexture(label = '[ 确定 ]') {
  if (btnCache.has(label)) return btnCache.get(label);
  const tex = createCanvasTex(512, 208, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f5f5f5'; c.fillRect(10, h - 24, w - 20, 14);
    c.fillStyle = '#dc2626'; c.fillRect(14, 14, 10, h - 28);
    c.strokeStyle = '#111111'; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#111111'; c.fillRect(w - 26, 16, 8, 8);
    c.font = `700 62px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(label, w / 2 + 6, h / 2 + 2);
  });
  btnCache.set(label, tex);
  return tex;
}

export function createModalTexture(title = '⚠ 弹窗') {
  if (modalCache.has(title)) return modalCache.get(title);
  const tex = createCanvasTex(512, 384, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2563eb'; c.fillRect(8, 8, w - 16, 88);
    c.fillStyle = '#ffffff'; c.font = `700 42px ${SERIF}`; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(title, 28, 54);
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 4; c.strokeRect(w - 74, 28, 44, 44);
    c.beginPath(); c.moveTo(w - 63, 39); c.lineTo(w - 41, 61); c.moveTo(w - 41, 39); c.lineTo(w - 63, 61); c.stroke();
    c.fillStyle = '#111111'; c.font = '700 28px ui-monospace, Consolas, monospace'; c.textAlign = 'center';
    c.fillText('MAGNETIC DIALOG', w / 2, 152);
    c.fillStyle = 'rgba(17,17,17,0.16)'; c.fillRect(58, 190, w - 116, 14); c.fillRect(92, 220, w - 184, 14);
    c.fillStyle = '#111111'; c.fillRect(72, 276, 168, 62);
    c.fillStyle = '#ffffff'; c.font = `700 30px ${SERIF}`; c.fillText('立即吸附', 156, 308);
    c.strokeStyle = '#111111'; c.lineWidth = 5; c.strokeRect(272, 276, 168, 62);
    c.fillStyle = '#111111'; c.fillText('稍后吸附', 356, 308);
    c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10);
  });
  modalCache.set(title, tex);
  return tex;
}

export function createFloorPlateTexture() {
  return createCanvasTex(1024, 1024, (c, w, h) => {
    c.fillStyle = 'rgba(17,17,17,0.08)';
    for (let x = 128; x < w; x += 128) {
      for (let y = 128; y < h; y += 128) {
        c.beginPath(); c.arc(x, y, 2.2, 0, Math.PI * 2); c.fill();
      }
    }
    c.fillStyle = 'rgba(17,17,17,0.085)';
    c.font = '400 56px Georgia, "Times New Roman", serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('lmzz.top', w / 2, h / 2);
    c.strokeStyle = 'rgba(17,17,17,0.14)'; c.lineWidth = 2;
    for (const [cx, cy] of [[64, 64], [w - 64, 64], [64, h - 64], [w - 64, h - 64]]) {
      c.beginPath(); c.moveTo(cx - 24, cy); c.lineTo(cx + 24, cy); c.moveTo(cx, cy - 24); c.lineTo(cx, cy + 24); c.stroke();
    }
  });
}
