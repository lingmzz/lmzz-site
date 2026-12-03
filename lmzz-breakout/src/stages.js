/**
 * 7 classic server / HTTP pages for lmzz.top.
 * Each stage opens as an authentic 2D HTML document before extruding into 3D bricks
 * with stage-specific layouts and mechanics.
 */

export const SPECIAL_TYPES = {
  NORMAL: 'normal',
  ARMOR: 'armor',       // Crimson 2-3 HP heavy bricks
  COBALT: 'cobalt',     // lmzz.top -> guaranteed powerup drop
  EMERALD: 'emerald',   // nginx -> guaranteed multi-ball / wide drop
  GOLD: 'gold',         // Bonus / explosive loot bricks (.zip, .db, 418 teapot)
  FIREWALL: 'firewall', // Moving 3D steel patrol shield
  BOSS: 'boss'          // 6-HP Boss Core (500) -> chain-reaction detonation on clear
};

export const STAGES = [
  {
    id: '404',
    pickerLabel: '404',
    title: '404 Not Found',
    shortLabel: '404 Not Found',
    clearText: '404 CLEARED',
    align: 'center',
    ballSpeed: 1.0,
    blocks: [
      {
        tag: 'h1',
        className: 'disguise-h1',
        mode: 'chars',
        text: '404 Not Found',
        charRules: (ch, idx) => {
          if (idx <= 2) {
            return { hp: 2, special: SPECIAL_TYPES.ARMOR, score: 150, dropChance: 0.45 };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 60, dropChance: 0.12 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-p',
        mode: 'words',
        text: 'The requested URL / was not found on lmzz.top',
        wordRules: (word) => {
          if (word.includes('lmzz.top')) {
            return { hp: 2, special: SPECIAL_TYPES.COBALT, score: 200, dropChance: 1.0, forceDrop: 'wide' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 45, dropChance: 0.14 };
        }
      },
      { tag: 'hr', className: 'disguise-hr' },
      {
        tag: 'p',
        className: 'disguise-footer',
        mode: 'words',
        text: 'nginx/1.24.0 (lmzz.top)',
        hasLaunchDot: true,
        wordRules: (word) => {
          if (word.toLowerCase().includes('nginx')) {
            return { hp: 1, special: SPECIAL_TYPES.EMERALD, score: 160, dropChance: 1.0, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.COBALT, score: 120, dropChance: 0.5 };
        }
      }
    ]
  },
  {
    id: 'nginx',
    pickerLabel: 'nginx',
    title: 'Welcome to nginx!',
    shortLabel: 'Welcome to nginx!',
    clearText: 'NGINX SHATTERED',
    align: 'left',
    ballSpeed: 1.08,
    blocks: [
      {
        tag: 'h1',
        className: 'disguise-h1',
        mode: 'chars',
        text: 'Welcome to nginx!',
        charRules: (ch, idx) => {
          if (idx >= 11 && idx <= 15) {
            return { hp: 2, special: SPECIAL_TYPES.EMERALD, score: 140, dropChance: 0.4 };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 65, dropChance: 0.12 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-p',
        mode: 'words',
        text: 'If you see this page, the nginx web server is installed and working on lmzz.top.',
        wordRules: (word) => {
          if (word.includes('lmzz.top')) {
            return { hp: 2, special: SPECIAL_TYPES.COBALT, score: 220, dropChance: 1.0, forceDrop: 'pierce' };
          }
          if (word.toLowerCase().includes('nginx')) {
            return { hp: 2, special: SPECIAL_TYPES.EMERALD, score: 180, dropChance: 1.0, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 45, dropChance: 0.12 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-p',
        mode: 'words',
        text: 'For online documentation please refer to nginx.org.',
        wordRules: (word) => {
          if (word.includes('nginx.org')) {
            return { hp: 2, special: SPECIAL_TYPES.EMERALD, score: 180, dropChance: 0.8, forceDrop: 'wide' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 50, dropChance: 0.15 };
        }
      },
      { tag: 'hr', className: 'disguise-hr' },
      {
        tag: 'p',
        className: 'disguise-footer',
        mode: 'words',
        text: 'Thank you for using nginx',
        hasLaunchDot: true,
        wordRules: (word) => {
          if (word.toLowerCase().includes('nginx')) {
            return { hp: 1, special: SPECIAL_TYPES.EMERALD, score: 150, dropChance: 0.85, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 45, dropChance: 0.1 };
        }
      }
    ]
  },
  {
    id: 'index',
    pickerLabel: 'Index /',
    title: 'Index of /',
    shortLabel: 'Index of /',
    clearText: 'DIRECTORY WIPED',
    align: 'left',
    ballSpeed: 1.12,
    blocks: [
      {
        tag: 'h1',
        className: 'disguise-h1',
        mode: 'chars',
        text: 'Index of /',
        charRules: (ch) => {
          if (ch === '/') {
            return { hp: 2, special: SPECIAL_TYPES.COBALT, score: 160, dropChance: 0.8, forceDrop: 'wide' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 65, dropChance: 0.12 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-dir-line',
        mode: 'words',
        text: '../ [DIR] 0B assets/ [DIR]',
        wordRules: () => ({ hp: 1, special: SPECIAL_TYPES.NORMAL, score: 55, dropChance: 0.12 })
      },
      {
        tag: 'p',
        className: 'disguise-dir-line',
        mode: 'words',
        text: 'README.md 2KB lmzz.top/config',
        wordRules: (word) => {
          if (word.includes('lmzz.top')) {
            return { hp: 2, special: SPECIAL_TYPES.COBALT, score: 200, dropChance: 1.0, forceDrop: 'wide' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 60, dropChance: 0.14 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-dir-line',
        mode: 'words',
        text: 'backup.zip 14MB [ARCHIVE] secret.key',
        wordRules: (word) => {
          if (word === 'backup.zip') {
            return {
              hp: 2,
              special: SPECIAL_TYPES.GOLD,
              score: 260,
              dropChance: 1.0,
              forceDrop: 'multi',
              explosive: true
            };
          }
          if (word === 'secret.key') {
            return { hp: 2, special: SPECIAL_TYPES.ARMOR, score: 160, dropChance: 0.45 };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 65, dropChance: 0.12 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-dir-line',
        mode: 'words',
        text: 'lmzz.db 8MB [SQLITE] access.log',
        wordRules: (word) => {
          if (word === 'lmzz.db') {
            return {
              hp: 2,
              special: SPECIAL_TYPES.GOLD,
              score: 260,
              dropChance: 1.0,
              forceDrop: 'pierce',
              explosive: true
            };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 60, dropChance: 0.12 };
        }
      },
      { tag: 'hr', className: 'disguise-hr' },
      {
        tag: 'p',
        className: 'disguise-footer',
        mode: 'words',
        text: 'nginx/1.24.0 autoindex (lmzz.top)',
        hasLaunchDot: true,
        wordRules: (word) => {
          if (word.includes('nginx')) {
            return { hp: 1, special: SPECIAL_TYPES.EMERALD, score: 140, dropChance: 0.9, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 50, dropChance: 0.15 };
        }
      }
    ]
  },
  {
    id: '403',
    pickerLabel: '403',
    title: '403 Forbidden',
    shortLabel: '403 Forbidden',
    clearText: 'FIREWALL BREACHED',
    align: 'center',
    ballSpeed: 1.16,
    blocks: [
      {
        tag: 'h1',
        className: 'disguise-h1',
        mode: 'chars',
        text: '403 Forbidden',
        charRules: (ch, idx) => {
          if (idx <= 2) {
            return { hp: 3, special: SPECIAL_TYPES.ARMOR, score: 200, dropChance: 0.5, forceDrop: 'pierce' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 75, dropChance: 0.14 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-p',
        mode: 'words',
        text: 'Access denied to /admin on lmzz.top',
        wordRules: (word) => {
          if (word.includes('lmzz.top')) {
            return { hp: 2, special: SPECIAL_TYPES.COBALT, score: 220, dropChance: 1.0, forceDrop: 'wide' };
          }
          if (word === '/admin') {
            return { hp: 2, special: SPECIAL_TYPES.GOLD, score: 220, dropChance: 1.0, forceDrop: 'multi', explosive: true };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 55, dropChance: 0.14 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-firewall-line',
        mode: 'single',
        text: '[ FIREWALL · ACCESS DENIED ]',
        singleRule: {
          hp: 3,
          special: SPECIAL_TYPES.FIREWALL,
          score: 360,
          dropChance: 1.0,
          forceDrop: 'pierce',
          patrol: { speed: 1.55, phase: 0 }
        }
      },
      {
        tag: 'p',
        className: 'disguise-code-line',
        mode: 'words',
        text: 'ACL_BLOCK TOKEN_INVALID PORT_443',
        wordRules: () => ({ hp: 2, special: SPECIAL_TYPES.NORMAL, score: 95, dropChance: 0.18 })
      },
      { tag: 'hr', className: 'disguise-hr' },
      {
        tag: 'p',
        className: 'disguise-footer',
        mode: 'words',
        text: 'nginx/1.24.0 (lmzz.top)',
        hasLaunchDot: true,
        wordRules: (word) => {
          if (word.includes('nginx')) {
            return { hp: 1, special: SPECIAL_TYPES.EMERALD, score: 150, dropChance: 0.9, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.COBALT, score: 120, dropChance: 0.45 };
        }
      }
    ]
  },
  {
    id: '418',
    pickerLabel: '418 ☕',
    title: "418 I'm a teapot",
    shortLabel: "418 I'm a teapot",
    clearText: 'TEAPOT SHATTERED',
    align: 'center',
    ballSpeed: 1.06,
    blocks: [
      {
        tag: 'h1',
        className: 'disguise-h1',
        mode: 'chars',
        text: "418 I'm a teapot",
        charRules: (ch, idx) => {
          if (idx <= 2) {
            return { hp: 1, special: SPECIAL_TYPES.GOLD, score: 200, dropChance: 0.6, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 70, dropChance: 0.16 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-ascii-line',
        mode: 'words',
        text: '~ ~ ~',
        wordRules: () => ({ hp: 1, special: SPECIAL_TYPES.GOLD, score: 130, dropChance: 0.35 })
      },
      {
        tag: 'p',
        className: 'disguise-ascii-line',
        mode: 'words',
        text: '._===_.',
        wordRules: () => ({ hp: 1, special: SPECIAL_TYPES.GOLD, score: 180, dropChance: 1.0, forceDrop: 'multi' })
      },
      {
        tag: 'p',
        className: 'disguise-ascii-line',
        mode: 'words',
        text: '/( TEA )\\',
        wordRules: (word) => {
          if (word === 'TEA') {
            return { hp: 1, special: SPECIAL_TYPES.GOLD, score: 260, dropChance: 1.0, forceDrop: 'multi', explosive: true };
          }
          return { hp: 1, special: SPECIAL_TYPES.GOLD, score: 120, dropChance: 0.25 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-ascii-line',
        mode: 'words',
        text: '| lmzz.top |',
        wordRules: (word) => {
          if (word.includes('lmzz.top')) {
            return { hp: 1, special: SPECIAL_TYPES.COBALT, score: 240, dropChance: 1.0, forceDrop: 'pierce' };
          }
          return { hp: 1, special: SPECIAL_TYPES.GOLD, score: 120, dropChance: 0.25 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-ascii-line',
        mode: 'words',
        text: '\\_______/',
        wordRules: () => ({ hp: 1, special: SPECIAL_TYPES.GOLD, score: 180, dropChance: 1.0, forceDrop: 'wide' })
      },
      {
        tag: 'p',
        className: 'disguise-p',
        mode: 'words',
        text: 'Server refuses to brew coffee',
        wordRules: (word) => {
          if (word === 'coffee') {
            return { hp: 1, special: SPECIAL_TYPES.EMERALD, score: 180, dropChance: 1.0, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 55, dropChance: 0.14 };
        }
      },
      { tag: 'hr', className: 'disguise-hr' },
      {
        tag: 'p',
        className: 'disguise-footer',
        mode: 'words',
        text: 'HTCPCP/1.0 (RFC 2324)',
        hasLaunchDot: true,
        wordRules: () => ({ hp: 1, special: SPECIAL_TYPES.GOLD, score: 120, dropChance: 0.35 })
      }
    ]
  },
  {
    id: '502',
    pickerLabel: '502',
    title: '502 Bad Gateway',
    shortLabel: '502 Bad Gateway',
    clearText: 'GATEWAY BREACHED',
    align: 'center',
    ballSpeed: 1.22,
    blocks: [
      {
        tag: 'h1',
        className: 'disguise-h1',
        mode: 'chars',
        text: '502 Bad Gateway',
        charRules: (ch, idx) => {
          if (idx <= 2) {
            return { hp: 3, special: SPECIAL_TYPES.ARMOR, score: 240, dropChance: 0.65, forceDrop: 'pierce' };
          }
          return { hp: 2, special: SPECIAL_TYPES.NORMAL, score: 85, dropChance: 0.14 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-code-line',
        mode: 'words',
        text: '[ERROR] 502 UPSTREAM_TIMEOUT RETRY_LIMIT',
        wordRules: (word) => {
          if (word.includes('ERROR') || word === '502') {
            return { hp: 2, special: SPECIAL_TYPES.ARMOR, score: 160, dropChance: 0.4 };
          }
          return { hp: 2, special: SPECIAL_TYPES.NORMAL, score: 90, dropChance: 0.16 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-code-line',
        mode: 'words',
        text: 'upstream server lmzz.top failed to respond',
        wordRules: (word) => {
          if (word.includes('lmzz.top')) {
            return { hp: 2, special: SPECIAL_TYPES.COBALT, score: 250, dropChance: 1.0, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 60, dropChance: 0.14 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-p',
        mode: 'words',
        text: 'The server encountered a temporary error on lmzz.top',
        wordRules: (word) => {
          if (word.includes('lmzz.top')) {
            return { hp: 2, special: SPECIAL_TYPES.COBALT, score: 220, dropChance: 1.0, forceDrop: 'wide' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 50, dropChance: 0.14 };
        }
      },
      { tag: 'hr', className: 'disguise-hr' },
      {
        tag: 'p',
        className: 'disguise-footer',
        mode: 'words',
        text: 'nginx/1.24.0 (Ubuntu) lmzz.top',
        hasLaunchDot: true,
        wordRules: (word) => {
          if (word.toLowerCase().includes('nginx')) {
            return { hp: 1, special: SPECIAL_TYPES.EMERALD, score: 160, dropChance: 0.9, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 55, dropChance: 0.15 };
        }
      }
    ]
  },
  {
    id: '500',
    pickerLabel: '500 Boss',
    title: '500 Internal Server Error',
    shortLabel: '500 Internal Error',
    clearText: 'CORE DESTROYED · 200 OK',
    align: 'center',
    ballSpeed: 1.26,
    blocks: [
      {
        tag: 'h1',
        className: 'disguise-boss-core',
        mode: 'single',
        text: '500',
        singleRule: {
          hp: 6,
          special: SPECIAL_TYPES.BOSS,
          score: 1200,
          dropChance: 1.0,
          forceDrop: 'multi',
          isBossCore: true,
          explosive: true
        }
      },
      {
        tag: 'h2',
        className: 'disguise-h2',
        mode: 'words',
        text: 'Internal Server Error',
        wordRules: () => ({ hp: 2, special: SPECIAL_TYPES.ARMOR, score: 150, dropChance: 0.3 })
      },
      {
        tag: 'p',
        className: 'disguise-firewall-line',
        mode: 'words',
        text: '[SHIELD_A] [SHIELD_B]',
        wordRules: (word) => ({
          hp: 2,
          special: SPECIAL_TYPES.FIREWALL,
          score: 220,
          dropChance: 0.75,
          forceDrop: word === '[SHIELD_A]' ? 'pierce' : 'wide',
          patrol: {
            speed: 1.85,
            phase: word === '[SHIELD_A]' ? 0 : Math.PI,
            lane: word === '[SHIELD_A]' ? 'left' : 'right'
          }
        })
      },
      {
        tag: 'p',
        className: 'disguise-code-line',
        mode: 'words',
        text: 'FATAL SEGFAULT 0xLMZZ CORE_DUMP',
        wordRules: (word) => {
          if (word === '0xLMZZ') {
            return { hp: 2, special: SPECIAL_TYPES.COBALT, score: 260, dropChance: 1.0, forceDrop: 'multi' };
          }
          if (word === 'CORE_DUMP') {
            return { hp: 2, special: SPECIAL_TYPES.GOLD, score: 260, dropChance: 1.0, forceDrop: 'pierce', explosive: true };
          }
          return { hp: 2, special: SPECIAL_TYPES.NORMAL, score: 100, dropChance: 0.16 };
        }
      },
      {
        tag: 'p',
        className: 'disguise-code-line',
        mode: 'words',
        text: 'KERNEL_PANIC RETRY_01 lmzz.top',
        wordRules: (word) => {
          if (word.includes('lmzz.top')) {
            return { hp: 1, special: SPECIAL_TYPES.COBALT, score: 200, dropChance: 1.0, forceDrop: 'wide' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 70, dropChance: 0.16 };
        }
      },
      { tag: 'hr', className: 'disguise-hr' },
      {
        tag: 'p',
        className: 'disguise-footer',
        mode: 'words',
        text: 'nginx/1.24.0 · FATAL (lmzz.top)',
        hasLaunchDot: true,
        wordRules: (word) => {
          if (word.includes('nginx')) {
            return { hp: 1, special: SPECIAL_TYPES.EMERALD, score: 160, dropChance: 1.0, forceDrop: 'multi' };
          }
          return { hp: 1, special: SPECIAL_TYPES.NORMAL, score: 65, dropChance: 0.18 };
        }
      }
    ]
  }
];

function createTokenEntry(span, text, isHeading, rule = {}) {
  return {
    el: span,
    text,
    isHeading,
    hp: rule.hp ?? 1,
    special: rule.special ?? SPECIAL_TYPES.NORMAL,
    score: rule.score ?? 60,
    dropChance: rule.dropChance ?? 0.12,
    forceDrop: rule.forceDrop ?? null,
    patrol: rule.patrol ?? null,
    explosive: Boolean(rule.explosive),
    isBossCore: Boolean(rule.isBossCore)
  };
}

/**
 * Render stage into the authentic 2D DOM container and return token metadata
 * so BrickFactory can measure exact pixel coordinates before 3D extrusion.
 */
export function renderDisguiseStage(container, stage) {
  container.innerHTML = '';
  const inner = document.createElement('div');
  inner.className = `disguise-inner${stage.align === 'left' ? ' align-left' : ''}`;

  const tokens = [];
  let hrEl = null;
  let launchDotEl = null;

  for (const block of stage.blocks) {
    if (block.tag === 'hr') {
      const hr = document.createElement('hr');
      hr.className = block.className;
      inner.appendChild(hr);
      hrEl = hr;
      continue;
    }

    const el = document.createElement(block.tag);
    el.className = block.className;

    if (block.mode === 'single') {
      const span = document.createElement('span');
      span.className = 'brick-token';
      span.textContent = block.text;
      el.appendChild(span);
      tokens.push(createTokenEntry(span, block.text, block.tag === 'h1', block.singleRule));
    } else if (block.mode === 'chars') {
      const chars = [...block.text];
      chars.forEach((ch, idx) => {
        if (ch === ' ') {
          el.appendChild(document.createTextNode(' '));
          return;
        }
        const span = document.createElement('span');
        span.className = 'brick-token';
        span.textContent = ch;
        el.appendChild(span);

        const rule = block.charRules ? block.charRules(ch, idx) : {};
        tokens.push(createTokenEntry(span, ch, block.tag === 'h1', rule));
      });
    } else {
      const words = block.text.split(' ');
      words.forEach((word, idx) => {
        if (idx > 0) {
          el.appendChild(document.createTextNode(' '));
        }
        const shouldSplit =
          word.length > 10 &&
          !word.includes('.') &&
          !word.includes('/') &&
          !word.includes('_') &&
          !word.startsWith('[');
        const parts = shouldSplit
          ? [word.slice(0, Math.ceil(word.length / 2)), word.slice(Math.ceil(word.length / 2))]
          : [word];

        parts.forEach((part) => {
          const span = document.createElement('span');
          span.className = 'brick-token';
          span.textContent = part;
          el.appendChild(span);

          const rule = block.wordRules ? block.wordRules(word) : {};
          tokens.push(createTokenEntry(span, part, block.tag === 'h1', rule));
        });
      });

      if (block.hasLaunchDot) {
        const dot = document.createElement('span');
        dot.className = 'launch-dot';
        dot.textContent = '.';
        el.appendChild(dot);
        launchDotEl = dot;
      }
    }

    inner.appendChild(el);
  }

  container.appendChild(inner);
  return { tokens, hrEl, launchDotEl };
}
