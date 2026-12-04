const STEPS = [
  ['COOKIE NOTICE', '偏好设置保存失败，请重试。', '仅必要', '全部接受'],
  ['SET-COOKIE · 64B', 'Cookie 写入未响应，请再次确认。', '仅必要', '全部接受'],
  ['SET-COOKIE · 512B', '存储配额校验延迟。', '仅必要', '全部接受'],
  ['HTTP 431 · HEADER', '请求头超出预期大小。', '仅必要', '全部接受'],
  ['STORAGE_OVERFLOW', '本地存储已满。', '仅必要', '全部接受']
];
const CRUMB_COLORS = ['#d97706', '#92400e', '#78350f', '#e8cc9c', '#43200c', '#111111'];

export class CookieBannerDisguise {
  constructor({ onResist, onShatter, reducedMotion = false }) {
    this.onResist = onResist || (() => {});
    this.onShatter = onShatter || (() => {});
    this.reducedMotion = reducedMotion;

    this.layerEl = document.getElementById('disguise-layer');
    this.bannerEl = document.getElementById('cookie-banner');
    this.tagEl = document.getElementById('banner-tag');
    this.messageEl = document.getElementById('banner-message');
    this.btnNecessary = document.getElementById('btn-necessary');
    this.btnAcceptAll = document.getElementById('btn-accept-all');
    this.crumbStage = document.getElementById('crumb-stage');

    this.clicks = 0;
    this.shattered = false;
    this._onClick = this._onClick.bind(this);
    // Strictly require clicking one of the actual consent buttons (not the banner text/box)
    this.btnNecessary.addEventListener('click', this._onClick);
    this.btnAcceptAll.addEventListener('click', this._onClick);
  }

  setReducedMotion(reduced) {
    this.reducedMotion = Boolean(reduced);
  }

  _onClick(e) {
    if (this.shattered) return;
    e.preventDefault();
    this.clicks += 1;

    if (this.clicks < 6) {
      const [tag, msg, necessary, accept] = STEPS[this.clicks - 1];
      this.tagEl.textContent = tag;
      this.messageEl.textContent = msg;
      this.btnNecessary.textContent = necessary;
      this.btnAcceptAll.textContent = accept;

      // Click 1 looks like a normal failed save: silent, no shake, no crumbs, just preload
      if (this.clicks === 1) {
        this.onResist(1);
        return;
      }

      this.bannerEl.dataset.clicks = String(this.clicks);
      if (!this.reducedMotion) {
        this.bannerEl.classList.remove('shake-hit');
        void this.bannerEl.offsetWidth;
        this.bannerEl.classList.add('shake-hit');
      }
      if (this.clicks >= 3) {
        this._spawnCrumbs(3 + this.clicks * 2, e.clientX, e.clientY);
      }
      this.onResist(this.clicks);
      return;
    }

    this.shattered = true;
    this.btnNecessary.removeEventListener('click', this._onClick);
    this.btnAcceptAll.removeEventListener('click', this._onClick);
    const r = this.bannerEl.getBoundingClientRect();
    this._spawnCrumbs(26, r.left + r.width * 0.5, r.top + r.height * 0.5, r.width);
    this.bannerEl.classList.add('shattering');
    this.layerEl.classList.add('shattered');
    this.onShatter();

    setTimeout(() => {
      this.layerEl.hidden = true;
      this.crumbStage.innerHTML = '';
    }, this.reducedMotion ? 50 : 620);
  }

  _spawnCrumbs(count, ox, oy, spread = 140) {
    if (this.reducedMotion || !this.crumbStage) return;
    const r = this.bannerEl.getBoundingClientRect();
    const bx = ox || r.left + r.width * 0.5;
    const by = oy || r.top + r.height * 0.5;

    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      const size = 4 + Math.random() * 7;
      const dur = 520 + Math.random() * 340;
      el.className = 'css-crumb';
      el.style.cssText =
        `left:${bx + (Math.random() - 0.5) * spread * 0.85}px;` +
        `top:${by + (Math.random() - 0.5) * 28}px;` +
        `width:${size}px;height:${size * (0.7 + Math.random() * 0.5)}px;` +
        `background:${CRUMB_COLORS[i % CRUMB_COLORS.length]};` +
        `--dx:${((Math.random() - 0.5) * 180).toFixed(1)}px;` +
        `--dy:${(45 + Math.random() * 140).toFixed(1)}px;` +
        `--rot:${((Math.random() - 0.5) * 520).toFixed(0)}deg;` +
        `--dur:${dur.toFixed(0)}ms`;
      this.crumbStage.appendChild(el);
      setTimeout(() => el.remove(), dur + 60);
    }
  }
}
