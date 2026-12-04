import * as THREE from 'three';
import { createCanvasTex } from '../../../src/shared/three-kit.js';

const SERIF = 'Georgia, "Times New Roman", "Songti SC", serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const LEGAL_LINES = [
  '第 108 条（滑行义务）用户不得在阅读期间主动降低下滑速度，亦不得质疑纸面重力加速度。',
  '第 142 条（免责声明）对于因条款过长导致的视觉残影、手心出汗或突然想点同意，本站概不负责。',
  '第 204 条（空白空间）本协议之页边距、留白及装订线均视为具有同等约束力之正式正文。',
  '第 309 条（不可抗力）包括但不限于重力失效、排版松动、鼠标漂移及第 404 条自行失踪。',
  '第 418 条（茶壶例外）若您认为本协议过于严肃，请立刻重新阅读第 1 条至第 417 条。',
  '第 512 条（自动续写）每当您跳过一行小字，系统将在地平线尽头自动补齐三段附则。',
  '第 666 条（霸王条款）一切“包括但不限于”均包括但不限于“包括但不限于”之全部衍生含义。',
  '第 777 条（跳跃授权）未经本站书面许可，用户仅可在遇到红色最终解释权横杆时起跳。',
  '第 888 条（管辖约定）任何争议应首先在 60 帧下坡滑行中以切线方式友好协商解决。',
  '第 945 条（最终解释权）本协议所有标点、字距、行距与倾斜角度的最终解释权归 lmzz.top 所有。',
  '第 998 条（临门一脚）您距离完整同意仅剩最后一条，请保持重心稳定并准备冲破终点门。',
  '附则 · ADDENDUM — 签署后生效之补充条款将沿纯白纸面无限延伸，直至用户主动停下。'
];

function makeTex(w, h, renderer, drawFn, repeat = false) {
  const tex = createCanvasTex(w, h, drawFn);
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (renderer?.capabilities) tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createSlopePaperTexture(renderer) {
  const tex = makeTex(1024, 2048, renderer, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#fafafa';
    ctx.fillRect(0, 0, 68, h);
    ctx.fillRect(w - 68, 0, 68, h);

    ctx.fillStyle = '#111111';
    ctx.fillRect(68, 0, 3, h);
    ctx.fillRect(w - 71, 0, 3, h);
    ctx.fillStyle = '#d4d4d8';
    ctx.fillRect(78, 0, 1.5, h);
    ctx.fillRect(w - 80, 0, 1.5, h);

    ctx.strokeStyle = 'rgba(17,17,17,0.06)';
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 18]);
    for (const x of [w * 0.365, w * 0.635]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const step = h / LEGAL_LINES.length;
    LEGAL_LINES.forEach((line, i) => {
      const y = i * step + 42;
      ctx.fillStyle = '#e4e4e7';
      ctx.fillRect(92, y - 28, w - 184, 1.5);

      ctx.fillStyle = '#a1a1aa';
      ctx.font = `600 16px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(`§${String(i + 1).padStart(2, '0')}`, 34, y + 6);
      ctx.fillText('TOS', w - 34, y + 6);

      const split = line.indexOf('）');
      const heading = split > 0 ? line.slice(0, split + 1) : line.slice(0, 14);
      const body = split > 0 ? line.slice(split + 1) : line.slice(14);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#18181b';
      ctx.font = `700 24px ${SERIF}`;
      ctx.fillText(heading, 108, y + 8);

      ctx.fillStyle = '#52525b';
      ctx.font = `400 21px ${SERIF}`;
      ctx.fillText(body.slice(0, 34), 108, y + 46);

      ctx.fillStyle = '#71717a';
      ctx.font = `400 18px ${MONO}`;
      ctx.fillText(`${body.slice(34)}  ·  LMZZ.TOP LEGAL ARCHIVE · REV 999.0 · ALL RIGHTS RESERVED`.slice(0, 58), 108, y + 80);

      ctx.fillStyle = 'rgba(17,17,17,0.045)';
      ctx.fillRect(108, y + 98, (w - 216) * (0.55 + ((i * 19) % 35) / 100), 5);
    });
  }, true);
  tex.repeat.set(1, 7.5);
  return tex;
}

export function createWallTexture(renderer, wide = false) {
  return makeTex(wide ? 1024 : 512, 512, renderer, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, w, 46);
    ctx.fillRect(0, h - 38, w, 38);

    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 62, w - 48, h - 118);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px ${MONO}`;
    ctx.fillText(wide ? 'ARTICLE 403 · FULL DISCLAIMER WALL' : 'ARTICLE 403 · DISCLAIMER', w / 2, 23);

    ctx.fillStyle = '#111111';
    ctx.font = `700 ${wide ? 132 : 94}px ${SERIF}`;
    ctx.fillText('免责声明', w / 2, h * 0.45);

    ctx.fillStyle = '#dc2626';
    ctx.font = `700 28px ${MONO}`;
    ctx.fillText('禁止通行 · 请绕行', w / 2, h * 0.72);

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 18px ${MONO}`;
    ctx.fillText('NO LIABILITY · LMZZ.TOP', w / 2, h - 19);
  });
}

export function createHurdleTexture(renderer) {
  return makeTex(1024, 128, renderer, (ctx, w, h) => {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(17,17,17,0.16)';
    for (let x = -h; x < w + h; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 28, 0);
      ctx.lineTo(x + 28 - h * 0.6, h);
      ctx.lineTo(x - h * 0.6, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, w, 8);
    ctx.fillRect(0, h - 8, w, 8);

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 44px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('最终解释权  ·  起跳越过  ·  最终解释权', w / 2, h / 2 + 2);
  });
}

export function createShardTexture(renderer) {
  return makeTex(512, 512, renderer, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, '#fbbf24');
    grad.addColorStop(0.5, '#f59e0b');
    grad.addColorStop(1, '#d97706');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, s - 18, s - 18);
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 5;
    ctx.strokeRect(32, 32, s - 64, s - 64);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#111111';
    ctx.font = `700 32px ${MONO}`;
    ctx.fillText('SMASH +25 条', s / 2, 92);
    ctx.font = `700 96px ${SERIF}`;
    ctx.fillText('霸王', s / 2, 232);
    ctx.fillText('条款', s / 2, 344);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 26px ${MONO}`;
    ctx.fillText('UNFAIR CLAUSE', s / 2, 434);
  });
}

export function createGateBannerTexture(renderer) {
  return makeTex(1024, 256, renderer, (ctx, w, h) => {
    ctx.fillStyle = '#059669';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#d1fae5';
    ctx.font = `700 28px ${MONO}`;
    ctx.fillText('ARTICLE 999 MILESTONE · TERMS ACCEPTED', w / 2, 68);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 84px ${SERIF}`;
    ctx.fillText('已同意 · 200 OK', w / 2, 162);
  });
}

export function createSphereTexture(renderer) {
  return makeTex(512, 256, renderer, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#090d16');
    grad.addColorStop(0.5, '#111b33');
    grad.addColorStop(1, '#090d16');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#2563eb';
    ctx.fillRect(0, h * 0.455, w, h * 0.09);
    ctx.fillStyle = 'rgba(96,165,250,0.55)';
    for (let i = 0; i < 8; i++) ctx.fillRect((w / 8) * i, 0, 4, h);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(0, h * 0.494, w, h * 0.012);
  });
}
