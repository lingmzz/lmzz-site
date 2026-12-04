import './shared/base.css';
import './style.css';
import { store } from './shared/core.js';

const STORAGE_KEY = 'lmzz_blindbox_collection_v1';
const LAST_GAME_KEY = 'lmzz_blindbox_last_v1';

const CATALOG = [
  { id: 'breakout', num: '01', name: '404 升维打砖块', disguise: '404 Not Found', title: '404 Not Found' },
  { id: 'nothing', num: '02', name: '这里什么都没有', disguise: '这里什么都没有，请关闭页面。', title: 'lmzz.top' },
  { id: 'loading99', num: '03', name: '卡在 99% 的加载条', disguise: 'Loading... 99%', title: 'Loading lmzz.top...' },
  { id: 'cursor', num: '04', name: '别碰我的光标', disguise: '极简空白页', title: 'lmzz.top' },
  { id: 'cookie', num: '05', name: '同意所有 Cookie', disguise: '本网站使用 Cookie', title: 'lmzz.top' },
  { id: 'tos', num: '06', name: '用户协议速降道', disguise: '用户服务协议（999 条）', title: '服务条款 · lmzz.top' },
  { id: 'ssl', num: '07', name: '修好 HTTPS 锁', disguise: '您的连接不是私密连接', title: '您的连接不是私密连接' },
  { id: 'stack', num: '08', name: '503 叠服务器机柜', disguise: '503 Service Unavailable', title: '503 Service Unavailable' },
  { id: 'pinball', num: '09', name: '搜索框 3D 弹珠台', disguise: '搜索 lmzz.top...', title: 'lmzz.top' }
];

const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, '0');
const frame = $('game-frame');
const edgeDock = $('edge-dock');
const edgeTrigger = $('edge-trigger');
const dotMatrix = $('dot-matrix');
const edgeCount = $('edge-count');
const hubToast = $('hub-toast');
const dialog = $('collection-dialog');
const collectionSub = $('collection-sub');
const collectionGrid = $('collection-grid');
const btnReset = $('btn-reset-progress');

const saved = store.getJSON(STORAGE_KEY, {});
let state = {
  discovered: Array.isArray(saved?.discovered) ? saved.discovered : [],
  cleared: Array.isArray(saved?.cleared) ? saved.cleared : []
};
let currentGameId = null;
let toastTimer = 0;
let edgeHideTimer = 0;
let resetConfirm = false;

const saveState = () => store.setJSON(STORAGE_KEY, state);

function setEdgePeek(active, delay = 0) {
  clearTimeout(edgeHideTimer);
  if (active) {
    edgeDock.classList.add('is-peek');
    return;
  }
  if (delay > 0) {
    edgeHideTimer = setTimeout(() => edgeDock.classList.remove('is-peek'), delay);
  } else {
    edgeDock.classList.remove('is-peek');
  }
}

function showToast(msg) {
  clearTimeout(toastTimer);
  hubToast.textContent = msg;
  hubToast.hidden = false;
  toastTimer = setTimeout(() => { hubToast.hidden = true; }, 2200);
}

function pickRandomBlindBox(avoidId = null) {
  let lastId = avoidId;
  if (!lastId) {
    try { lastId = sessionStorage.getItem(LAST_GAME_KEY); } catch { /* ignore */ }
  }
  const undiscovered = CATALOG.filter((g) => !state.discovered.includes(g.id) && g.id !== lastId);
  const pool = undiscovered.length ? undiscovered : CATALOG.filter((g) => g.id !== lastId);
  const list = pool.length ? pool : CATALOG;
  return list[Math.floor(Math.random() * list.length)];
}

function focusFrame() {
  try { frame.contentWindow?.focus(); } catch { /* ignore */ }
}

function loadGame(gameId) {
  const entry = CATALOG.find((g) => g.id === gameId) || CATALOG[0];
  currentGameId = entry.id;
  document.title = entry.title;
  setEdgePeek(false);
  try { sessionStorage.setItem(LAST_GAME_KEY, entry.id); } catch { /* ignore */ }
  frame.src = `./games/${entry.id}/index.html`;
  renderCollectionUi();
}

function renderCollectionUi() {
  const dCount = state.discovered.length;
  const cCount = state.cleared.length;
  edgeDock.hidden = dCount === 0;
  edgeCount.textContent = `${pad2(dCount)}/${pad2(CATALOG.length)}`;
  collectionSub.textContent = `已收录 ${dCount} / ${CATALOG.length} · 已完成 ${cCount} / ${CATALOG.length}`;

  dotMatrix.textContent = '';
  const dotFrag = document.createDocumentFragment();
  collectionGrid.textContent = '';
  const frag = document.createDocumentFragment();
  for (const item of CATALOG) {
    const disc = state.discovered.includes(item.id);
    const clr = state.cleared.includes(item.id);
    const isCur = item.id === currentGameId && disc;

    const dot = document.createElement('span');
    dot.className = `matrix-dot${clr ? ' is-cleared' : disc ? ' is-discovered' : ''}${isCur ? ' is-current' : ''}`;
    dotFrag.appendChild(dot);

    const card = document.createElement('button');
    card.type = 'button';
    card.className = `egg-card${disc ? '' : ' is-locked'}${isCur ? ' is-current' : ''}`;
    card.disabled = !disc;
    card.innerHTML = `<div class="egg-top"><span>#${item.num}</span><span class="egg-status${clr ? ' is-cleared' : ''}">${clr ? '已完成 ✓' : disc ? '已收录' : '—'}</span></div><div class="egg-name">${disc ? item.name : '···'}</div><div class="egg-disguise">${disc ? item.disguise : '未收录'}</div>`;
    if (disc) {
      card.addEventListener('click', () => {
        if (dialog.open) dialog.close();
        loadGame(item.id);
      });
    }
    frag.appendChild(card);
  }
  dotMatrix.appendChild(dotFrag);
  collectionGrid.appendChild(frag);
}

// Auto-focus iframe after load so keyboard controls work immediately
frame.addEventListener('load', focusFrame);

// Validate message source matches our embedded game iframe!
window.addEventListener('message', (ev) => {
  if (ev.source !== frame.contentWindow) return;
  const data = ev.data;
  if (!data || typeof data.type !== 'string' || !data.type.startsWith('lmzz:')) return;

  if (data.type === 'lmzz:edge') {
    if (state.discovered.length > 0 && !dialog.open) {
      setEdgePeek(Boolean(data.near), data.near ? 0 : 280);
    }
    return;
  }

  const entry = CATALOG.find((g) => g.id === data.gameId);
  if (!entry) return;

  let changed = false;
  if ((data.type === 'lmzz:discover' || data.type === 'lmzz:clear') && !state.discovered.includes(entry.id)) {
    state.discovered.push(entry.id);
    changed = true;
    showToast(`已收录 · ${pad2(state.discovered.length)} / ${pad2(CATALOG.length)}`);
  }
  if (data.type === 'lmzz:clear' && !state.cleared.includes(entry.id)) {
    state.cleared.push(entry.id);
    changed = true;
    showToast(`已完成 · ${pad2(state.cleared.length)} / ${pad2(CATALOG.length)}`);
  }
  if (changed) {
    saveState();
    renderCollectionUi();
  }
});

edgeDock.addEventListener('pointerenter', () => setEdgePeek(true));
edgeDock.addEventListener('pointerleave', () => setEdgePeek(false, 220));

edgeTrigger.addEventListener('click', () => {
  resetConfirm = false;
  btnReset.textContent = '重置记录';
  renderCollectionUi();
  setEdgePeek(false);
  if (!dialog.open) dialog.showModal();
});
$('btn-close-dialog').addEventListener('click', () => { if (dialog.open) dialog.close(); focusFrame(); });
dialog.addEventListener('click', (ev) => { if (ev.target === dialog) { dialog.close(); focusFrame(); } });
$('btn-next-box').addEventListener('click', () => {
  if (dialog.open) dialog.close();
  loadGame(pickRandomBlindBox(currentGameId).id);
});
btnReset.addEventListener('click', () => {
  if (!resetConfirm) {
    resetConfirm = true;
    btnReset.textContent = '再点一次确认清空';
    return;
  }
  resetConfirm = false;
  btnReset.textContent = '重置记录';
  state = { discovered: [], cleared: [] };
  saveState();
  if (dialog.open) dialog.close();
  renderCollectionUi();
  showToast('记录已清空');
  focusFrame();
});

const requested = new URLSearchParams(window.location.search).get('game');
loadGame(requested && CATALOG.some((g) => g.id === requested) ? requested : pickRandomBlindBox().id);
