import * as THREE from 'three';

const SERIF = 'Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif';
const MONO = 'ui-monospace, Consolas, "SFMono-Regular", Menlo, monospace';

function createCanvasTexture(width, height, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function makeSentenceBlockTexture(text) {
  return createCanvasTexture(1536, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Subtle editorial border
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#111111';
    ctx.font = `500 72px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 4);
  });
}

export function makeButtonTexture({
  label,
  bg = '#ffffff',
  fg = '#111111',
  border = '#111111',
  sublabel = '',
  cracks = 0,
  width = 768,
  height = 256,
  font = MONO,
  fontSize = 72,
}) {
  return createCanvasTexture(width, height, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = border;
    ctx.lineWidth = 12;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Inner subtle hairline
    ctx.strokeStyle = fg === '#ffffff' ? 'rgba(255,255,255,0.25)' : 'rgba(17,17,17,0.12)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    ctx.fillStyle = fg;
    ctx.font = `700 ${fontSize}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, sublabel ? h / 2 - 18 : h / 2 + 3);

    if (sublabel) {
      ctx.font = `500 32px ${MONO}`;
      ctx.globalAlpha = 0.72;
      ctx.fillText(sublabel, w / 2, h / 2 + 52);
      ctx.globalAlpha = 1;
    }

    // Damage cracks for Ch.2 [ 关闭页面 ]
    if (cracks >= 1) {
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(w * 0.22, 10);
      ctx.lineTo(w * 0.28, h * 0.38);
      ctx.lineTo(w * 0.19, h * 0.62);
      ctx.moveTo(w * 0.28, h * 0.38);
      ctx.lineTo(w * 0.37, h * 0.5);
      ctx.stroke();
    }
    if (cracks >= 2) {
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(w * 0.76, h - 10);
      ctx.lineTo(w * 0.68, h * 0.58);
      ctx.lineTo(w * 0.79, h * 0.35);
      ctx.lineTo(w * 0.64, h * 0.2);
      ctx.moveTo(w * 0.68, h * 0.58);
      ctx.lineTo(w * 0.52, h * 0.48);
      ctx.stroke();
    }
  });
}

export function makeWebpageFrontTexture() {
  return createCanvasTexture(1024, 720, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Outer architectural frame
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // Minimal browser top bar
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(10, 10, w - 20, 76);
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(10, 86);
    ctx.lineTo(w - 10, 86);
    ctx.stroke();

    // Traffic dots (monochrome)
    [42, 68, 94].forEach((cx) => {
      ctx.fillStyle = '#d1d5db';
      ctx.beginPath();
      ctx.arc(cx, 48, 8, 0, Math.PI * 2);
      ctx.fill();
    });

    // URL pill
    roundRectPath(ctx, 140, 26, w - 280, 44, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#4b5563';
    ctx.font = `500 24px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('https://lmzz.top / 404-nothing', w / 2, 49);

    // Editorial copy above & below the 3D red button
    ctx.fillStyle = '#111111';
    ctx.font = `600 42px ${SERIF}`;
    ctx.fillText('这里真的什么都没有', w / 2, 175);

    ctx.fillStyle = '#6b7280';
    ctx.font = `400 26px ${SERIF}`;
    ctx.fillText('正面只有这一个按钮，劝你早点放弃。', w / 2, 232);

    // Subtle footnote at bottom
    ctx.fillStyle = '#9ca3af';
    ctx.font = `500 22px ${MONO}`;
    ctx.fillText('FRONT SIDE · NO START BUTTON HERE', w / 2, h - 56);
  });
}

export function makeWebpageBackTexture() {
  return createCanvasTexture(1024, 720, (ctx, w, h) => {
    ctx.fillStyle = '#f9fafb';
    ctx.fillRect(0, 0, w, h);

    // Architectural blueprint dot grid
    ctx.fillStyle = '#d1d5db';
    for (let x = 36; x < w - 20; x += 36) {
      for (let y = 36; y < h - 20; y += 36) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Outer frame
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // Diagonal stamp top-left
    ctx.save();
    ctx.translate(200, 110);
    ctx.rotate(-0.12);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 4;
    ctx.strokeRect(-140, -34, 280, 68);
    ctx.fillStyle = '#2563eb';
    ctx.font = `700 26px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BACKSIDE // 背面', 0, 2);
    ctx.restore();

    // Handwritten-style note
    ctx.fillStyle = '#374151';
    ctx.font = `500 32px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.fillText('（藏在这里应该不会被发现吧……）', w / 2, 195);

    ctx.fillStyle = '#059669';
    ctx.font = `600 22px ${MONO}`;
    ctx.fillText('TAPED SECRET SWITCH ↓', w / 2, h - 66);
  });
}

export function makeCrashDialogTexture() {
  return createCanvasTexture(1024, 640, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Heavy crisp OS window border
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Title bar
    ctx.fillStyle = '#f3f4f6';
    ctx.fillRect(13, 13, w - 26, 86);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(13, 99);
    ctx.lineTo(w - 13, 99);
    ctx.stroke();

    // Amber warning badge
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(110, 56, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 28px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 110, 58);

    // Title text
    ctx.fillStyle = '#111111';
    ctx.font = `700 34px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText('页面无响应 · lmzz.top 未响应', 150, 58);

    // Body text
    ctx.fillStyle = '#111111';
    ctx.font = `600 42px ${SERIF}`;
    ctx.fillText('此网页已彻底卡死（真的）', 100, 210);

    ctx.fillStyle = '#4b5563';
    ctx.font = `400 30px ${SERIF}`;
    ctx.fillText('你可以选择继续等待，或者现在就退出页面。', 100, 278);

    ctx.fillStyle = '#9ca3af';
    ctx.font = `500 22px ${MONO}`;
    ctx.fillText('ERR_NOTHING_HERE_STOP_TOUCHING · 0x00000404', 100, 344);

    // Subtle divider above buttons
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(86, 408);
    ctx.lineTo(w - 86, 408);
    ctx.stroke();
  });
}

export function makeLetterBlockTexture(char, accent = '#111111') {
  return createCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 16;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    // Accent corner tag
    ctx.fillStyle = accent;
    ctx.fillRect(26, 26, 42, 12);

    ctx.fillStyle = '#111111';
    ctx.font = `700 290px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char, w / 2, h / 2 + 10);
  });
}

export function makeSlotTexture(char, state = 'idle') {
  return createCanvasTexture(512, 512, (ctx, w, h) => {
    if (state === 'highlight') {
      ctx.fillStyle = '#eff6ff';
    } else if (state === 'filled') {
      ctx.fillStyle = '#ecfdf5';
    } else {
      ctx.fillStyle = '#f9fafb';
    }
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle =
      state === 'highlight' ? '#2563eb' : state === 'filled' ? '#059669' : '#9ca3af';
    ctx.lineWidth = state === 'highlight' ? 16 : 12;
    ctx.setLineDash(state === 'filled' ? [] : [28, 18]);
    ctx.strokeRect(20, 20, w - 40, h - 40);
    ctx.setLineDash([]);

    // Faint placeholder letter
    ctx.fillStyle = state === 'highlight' ? 'rgba(37, 99, 235, 0.22)' : 'rgba(17, 17, 17, 0.12)';
    ctx.font = `700 220px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char, w / 2, h / 2 + 8);
  });
}

export function makeDotTopTexture(lit = false) {
  return createCanvasTexture(768, 384, (ctx, w, h) => {
    ctx.fillStyle = lit ? '#111111' : '#18181b';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = lit ? '#059669' : '#3f3f46';
    ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    // Cobalt or emerald dot
    ctx.fillStyle = lit ? '#34d399' : '#60a5fa';
    ctx.beginPath();
    ctx.arc(146, h / 2 + 54, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 210px ${SERIF}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('top', 202, h / 2 + 4);
  });
}
