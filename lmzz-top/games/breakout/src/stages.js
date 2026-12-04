/**
 * 7 classic server / HTTP pages for lmzz.top.
 * Each opens as an authentic 2D HTML document before extruding into 3D bricks.
 */
export const SPECIAL_TYPES = {
  NORMAL: 'normal',
  ARMOR: 'armor',
  COBALT: 'cobalt',
  EMERALD: 'emerald',
  GOLD: 'gold',
  FIREWALL: 'firewall',
  BOSS: 'boss'
};

const T = SPECIAL_TYPES;
const R = (hp, special, score, dropChance = 0.14, extra) => ({ hp, special, score, dropChance, ...extra });
const hr = () => ({ tag: 'hr', className: 'disguise-hr' });
const h1 = (text, charRules) => ({ tag: 'h1', className: 'disguise-h1', mode: 'chars', text, charRules });
const words = (className, text, wordRules, extra) => ({ tag: 'p', className, mode: 'words', text, wordRules, ...extra });
const footer = (text, wordRules) => words('disguise-footer', text, wordRules, { hasLaunchDot: true });
const has = (w, s) => w.toLowerCase().includes(s);
const lmzzWord = (forceDrop, score = 200, defScore = 50, defDrop = 0.14) => (w) =>
  w.includes('lmzz.top') ? R(2, T.COBALT, score, 1, { forceDrop }) : R(1, T.NORMAL, defScore, defDrop);
const nginxFooter = (score = 150, drop = 0.9, rest = R(1, T.NORMAL, 50, 0.15)) => (w) =>
  has(w, 'nginx') ? R(1, T.EMERALD, score, drop, { forceDrop: 'multi' }) : rest;

export const STAGES = [
  {
    id: '404', pickerLabel: '404', title: '404 Not Found', shortLabel: '404 Not Found',
    clearText: '404 CLEARED', align: 'center', ballSpeed: 1.0,
    blocks: [
      h1('404 Not Found', (_, i) => (i <= 2 ? R(2, T.ARMOR, 150, 0.45) : R(1, T.NORMAL, 60, 0.12))),
      words('disguise-p', 'The requested URL / was not found on lmzz.top', lmzzWord('wide', 200, 45)),
      hr(),
      footer('nginx/1.24.0 (lmzz.top)', nginxFooter(160, 1, R(1, T.COBALT, 120, 0.5)))
    ]
  },
  {
    id: 'nginx', pickerLabel: 'nginx', title: 'Welcome to nginx!', shortLabel: 'Welcome to nginx!',
    clearText: 'NGINX SHATTERED', align: 'left', ballSpeed: 1.08,
    blocks: [
      h1('Welcome to nginx!', (_, i) => (i >= 11 && i <= 15 ? R(2, T.EMERALD, 140, 0.4) : R(1, T.NORMAL, 65, 0.12))),
      words('disguise-p', 'If you see this page, the nginx web server is installed and working on lmzz.top.', (w) =>
        w.includes('lmzz.top') ? R(2, T.COBALT, 220, 1, { forceDrop: 'pierce' })
          : has(w, 'nginx') ? R(2, T.EMERALD, 180, 1, { forceDrop: 'multi' })
            : R(1, T.NORMAL, 45, 0.12)
      ),
      words('disguise-p', 'For online documentation please refer to nginx.org.', (w) =>
        w.includes('nginx.org') ? R(2, T.EMERALD, 180, 0.8, { forceDrop: 'wide' }) : R(1, T.NORMAL, 50, 0.15)
      ),
      hr(),
      footer('Thank you for using nginx', nginxFooter(150, 0.85, R(1, T.NORMAL, 45, 0.1)))
    ]
  },
  {
    id: 'index', pickerLabel: 'Index /', title: 'Index of /', shortLabel: 'Index of /',
    clearText: 'DIRECTORY WIPED', align: 'left', ballSpeed: 1.12,
    blocks: [
      h1('Index of /', (ch) => (ch === '/' ? R(2, T.COBALT, 160, 0.8, { forceDrop: 'wide' }) : R(1, T.NORMAL, 65, 0.12))),
      words('disguise-dir-line', '../ [DIR] 0B assets/ [DIR]', () => R(1, T.NORMAL, 55, 0.12)),
      words('disguise-dir-line', 'README.md 2KB lmzz.top/config', lmzzWord('wide', 200, 60)),
      words('disguise-dir-line', 'backup.zip 14MB [ARCHIVE] secret.key', (w) =>
        w === 'backup.zip' ? R(2, T.GOLD, 260, 1, { forceDrop: 'multi', explosive: true })
          : w === 'secret.key' ? R(2, T.ARMOR, 160, 0.45)
            : R(1, T.NORMAL, 65, 0.12)
      ),
      words('disguise-dir-line', 'lmzz.db 8MB [SQLITE] access.log', (w) =>
        w === 'lmzz.db' ? R(2, T.GOLD, 260, 1, { forceDrop: 'pierce', explosive: true }) : R(1, T.NORMAL, 60, 0.12)
      ),
      hr(),
      footer('nginx/1.24.0 autoindex (lmzz.top)', nginxFooter(140, 0.9))
    ]
  },
  {
    id: '403', pickerLabel: '403', title: '403 Forbidden', shortLabel: '403 Forbidden',
    clearText: 'FIREWALL BREACHED', align: 'center', ballSpeed: 1.16,
    blocks: [
      h1('403 Forbidden', (_, i) => (i <= 2 ? R(3, T.ARMOR, 200, 0.5, { forceDrop: 'pierce' }) : R(1, T.NORMAL, 75, 0.14))),
      words('disguise-p', 'Access denied to /admin on lmzz.top', (w) =>
        w.includes('lmzz.top') ? R(2, T.COBALT, 220, 1, { forceDrop: 'wide' })
          : w === '/admin' ? R(2, T.GOLD, 220, 1, { forceDrop: 'multi', explosive: true })
            : R(1, T.NORMAL, 55, 0.14)
      ),
      {
        tag: 'p', className: 'disguise-firewall-line', mode: 'single', text: '[ FIREWALL · ACCESS DENIED ]',
        singleRule: R(3, T.FIREWALL, 360, 1, { forceDrop: 'pierce', patrol: { speed: 1.55, phase: 0 } })
      },
      words('disguise-code-line', 'ACL_BLOCK TOKEN_INVALID PORT_443', () => R(2, T.NORMAL, 95, 0.18)),
      hr(),
      footer('nginx/1.24.0 (lmzz.top)', nginxFooter(150, 0.9, R(1, T.COBALT, 120, 0.45)))
    ]
  },
  {
    id: '418', pickerLabel: '418 ☕', title: "418 I'm a teapot", shortLabel: "418 I'm a teapot",
    clearText: 'TEAPOT SHATTERED', align: 'center', ballSpeed: 1.06,
    blocks: [
      h1("418 I'm a teapot", (_, i) => (i <= 2 ? R(1, T.GOLD, 200, 0.6, { forceDrop: 'multi' }) : R(1, T.NORMAL, 70, 0.16))),
      words('disguise-ascii-line', '~ ~ ~', () => R(1, T.GOLD, 130, 0.35)),
      words('disguise-ascii-line', '._===_.', () => R(1, T.GOLD, 180, 1, { forceDrop: 'multi' })),
      words('disguise-ascii-line', '/( TEA )\\', (w) =>
        w === 'TEA' ? R(1, T.GOLD, 260, 1, { forceDrop: 'multi', explosive: true }) : R(1, T.GOLD, 120, 0.25)
      ),
      words('disguise-ascii-line', '| lmzz.top |', (w) =>
        w.includes('lmzz.top') ? R(1, T.COBALT, 240, 1, { forceDrop: 'pierce' }) : R(1, T.GOLD, 120, 0.25)
      ),
      words('disguise-ascii-line', '\\_______/', () => R(1, T.GOLD, 180, 1, { forceDrop: 'wide' })),
      words('disguise-p', 'Server refuses to brew coffee', (w) =>
        w === 'coffee' ? R(1, T.EMERALD, 180, 1, { forceDrop: 'multi' }) : R(1, T.NORMAL, 55, 0.14)
      ),
      hr(),
      footer('HTCPCP/1.0 (RFC 2324)', () => R(1, T.GOLD, 120, 0.35))
    ]
  },
  {
    id: '502', pickerLabel: '502', title: '502 Bad Gateway', shortLabel: '502 Bad Gateway',
    clearText: 'GATEWAY BREACHED', align: 'center', ballSpeed: 1.22,
    blocks: [
      h1('502 Bad Gateway', (_, i) => (i <= 2 ? R(3, T.ARMOR, 240, 0.65, { forceDrop: 'pierce' }) : R(2, T.NORMAL, 85, 0.14))),
      words('disguise-code-line', '[ERROR] 502 UPSTREAM_TIMEOUT RETRY_LIMIT', (w) =>
        w.includes('ERROR') || w === '502' ? R(2, T.ARMOR, 160, 0.4) : R(2, T.NORMAL, 90, 0.16)
      ),
      words('disguise-code-line', 'upstream server lmzz.top failed to respond', lmzzWord('multi', 250, 60)),
      words('disguise-p', 'The server encountered a temporary error on lmzz.top', lmzzWord('wide', 220, 50)),
      hr(),
      footer('nginx/1.24.0 (Ubuntu) lmzz.top', nginxFooter(160, 0.9, R(1, T.NORMAL, 55, 0.15)))
    ]
  },
  {
    id: '500', pickerLabel: '500 Boss', title: '500 Internal Server Error', shortLabel: '500 Internal Error',
    clearText: 'CORE DESTROYED · 200 OK', align: 'center', ballSpeed: 1.26,
    blocks: [
      {
        tag: 'h1', className: 'disguise-boss-core', mode: 'single', text: '500',
        singleRule: R(6, T.BOSS, 1200, 1, { forceDrop: 'multi', isBossCore: true, explosive: true })
      },
      { tag: 'h2', className: 'disguise-h2', mode: 'words', text: 'Internal Server Error', wordRules: () => R(2, T.ARMOR, 150, 0.3) },
      words('disguise-firewall-line', '[SHIELD_A] [SHIELD_B]', (w) => {
        const left = w === '[SHIELD_A]';
        return R(2, T.FIREWALL, 220, 0.75, {
          forceDrop: left ? 'pierce' : 'wide',
          patrol: { speed: 1.85, phase: left ? 0 : Math.PI, lane: left ? 'left' : 'right' }
        });
      }),
      words('disguise-code-line', 'FATAL SEGFAULT 0xLMZZ CORE_DUMP', (w) =>
        w === '0xLMZZ' ? R(2, T.COBALT, 260, 1, { forceDrop: 'multi' })
          : w === 'CORE_DUMP' ? R(2, T.GOLD, 260, 1, { forceDrop: 'pierce', explosive: true })
            : R(2, T.NORMAL, 100, 0.16)
      ),
      words('disguise-code-line', 'KERNEL_PANIC RETRY_01 lmzz.top', (w) =>
        w.includes('lmzz.top') ? R(1, T.COBALT, 200, 1, { forceDrop: 'wide' }) : R(1, T.NORMAL, 70, 0.16)
      ),
      hr(),
      footer('nginx/1.24.0 · FATAL (lmzz.top)', nginxFooter(160, 1, R(1, T.NORMAL, 65, 0.18)))
    ]
  }
];

const toToken = (el, text, isHeading, r = {}) => ({
  el, text, isHeading,
  hp: r.hp ?? 1, special: r.special ?? T.NORMAL, score: r.score ?? 60,
  dropChance: r.dropChance ?? 0.12, forceDrop: r.forceDrop ?? null,
  patrol: r.patrol ?? null, explosive: Boolean(r.explosive), isBossCore: Boolean(r.isBossCore)
});

export function renderDisguiseStage(container, stage) {
  container.innerHTML = '';
  const inner = document.createElement('div');
  inner.className = `disguise-inner${stage.align === 'left' ? ' align-left' : ''}`;
  const tokens = [];
  let hrEl = null;
  let launchDotEl = null;

  const pushSpan = (parent, text, isHeading, rule) => {
    const span = document.createElement('span');
    span.className = 'brick-token';
    span.textContent = text;
    parent.appendChild(span);
    tokens.push(toToken(span, text, isHeading, rule));
  };

  for (const b of stage.blocks) {
    const el = document.createElement(b.tag);
    el.className = b.className;
    if (b.tag === 'hr') { inner.appendChild(el); hrEl = el; continue; }

    const isH1 = b.tag === 'h1';
    if (b.mode === 'single') {
      pushSpan(el, b.text, isH1, b.singleRule);
    } else if (b.mode === 'chars') {
      [...b.text].forEach((ch, idx) =>
        ch === ' ' ? el.append(' ') : pushSpan(el, ch, isH1, b.charRules?.(ch, idx))
      );
    } else {
      b.text.split(' ').forEach((word, idx) => {
        if (idx > 0) el.append(' ');
        const split = word.length > 10 && !/[./_]/.test(word) && !word.startsWith('[');
        const parts = split ? [word.slice(0, Math.ceil(word.length / 2)), word.slice(Math.ceil(word.length / 2))] : [word];
        const rule = b.wordRules?.(word);
        parts.forEach((p) => pushSpan(el, p, isH1, rule));
      });
      if (b.hasLaunchDot) {
        launchDotEl = document.createElement('span');
        launchDotEl.className = 'launch-dot';
        launchDotEl.textContent = '.';
        el.appendChild(launchDotEl);
      }
    }
    inner.appendChild(el);
  }
  container.appendChild(inner);
  return { tokens, hrEl, launchDotEl };
}
