export const BOX = {
  width: 8.4,
  height: 10.6,
  depth: 1.9,
  overflowY: 8.95,
  spawnY: 10.12
};

export const CLEAR_SCORE_THRESHOLD = 1500;
export const OVERFLOW_LIMIT_SECONDS = 2.2;
export const DROP_COOLDOWN_SECONDS = 0.38;

/**
 * 9 Cookie Tiers with unmistakable, high-contrast patisserie flavors:
 * 4B Vanilla Cream -> 16B Strawberry -> 64B Matcha -> 256B Blueberry ->
 * 1KB Caramel Orange -> 16KB Taro Violet -> 128KB Red Velvet ->
 * 1MB Dark Cocoa -> 1GB Royal Gold Super Cookie
 */
export const COOKIE_TIERS = [
  {
    tier: 0,
    label: '4B',
    radius: 0.44,
    thickness: 0.48,
    score: 2,
    doughLight: '#fdf9ee',
    doughMid: '#eadec2',
    doughEdge: '#c5b085',
    chipColor: '#4a2c16',
    chipHighlight: '#855834',
    labelBg: 'rgba(255, 255, 255, 0.94)',
    labelInk: '#3d2817',
    chipCount: 5,
    ringColor: '#b45309',
    isGolden: false
  },
  {
    tier: 1,
    label: '16B',
    radius: 0.56,
    thickness: 0.54,
    score: 6,
    doughLight: '#ffe4e6',
    doughMid: '#fb7185',
    doughEdge: '#e11d48',
    chipColor: '#fff1f2',
    chipHighlight: '#ffffff',
    labelBg: 'rgba(255, 255, 255, 0.94)',
    labelInk: '#9f1239',
    chipCount: 7,
    ringColor: '#e11d48',
    isGolden: false
  },
  {
    tier: 2,
    label: '64B',
    radius: 0.70,
    thickness: 0.60,
    score: 14,
    doughLight: '#dcfce7',
    doughMid: '#4ade80',
    doughEdge: '#15803d',
    chipColor: '#14532d',
    chipHighlight: '#86efac',
    labelBg: 'rgba(255, 255, 255, 0.94)',
    labelInk: '#14532d',
    chipCount: 9,
    ringColor: '#16a34a',
    isGolden: false
  },
  {
    tier: 3,
    label: '256B',
    radius: 0.86,
    thickness: 0.66,
    score: 28,
    doughLight: '#dbeafe',
    doughMid: '#60a5fa',
    doughEdge: '#1d4ed8',
    chipColor: '#1e3a8a',
    chipHighlight: '#bfdbfe',
    labelBg: 'rgba(255, 255, 255, 0.95)',
    labelInk: '#1e3a8a',
    chipCount: 11,
    ringColor: '#2563eb',
    isGolden: false
  },
  {
    tier: 4,
    label: '1KB',
    radius: 1.04,
    thickness: 0.72,
    score: 56,
    doughLight: '#ffedd5',
    doughMid: '#fb923c',
    doughEdge: '#c2410c',
    chipColor: '#431407',
    chipHighlight: '#fed7aa',
    labelBg: 'rgba(255, 255, 255, 0.95)',
    labelInk: '#9a3412',
    chipCount: 14,
    ringColor: '#ea580c',
    isGolden: false
  },
  {
    tier: 5,
    label: '16KB',
    radius: 1.24,
    thickness: 0.78,
    score: 112,
    doughLight: '#f3e8ff',
    doughMid: '#a855f7',
    doughEdge: '#6b21a8',
    chipColor: '#faf5ff',
    chipHighlight: '#ffffff',
    labelBg: 'rgba(255, 255, 255, 0.95)',
    labelInk: '#581c87',
    chipCount: 16,
    ringColor: '#7c3aed',
    isGolden: false
  },
  {
    tier: 6,
    label: '128KB',
    radius: 1.48,
    thickness: 0.84,
    score: 224,
    doughLight: '#fecaca',
    doughMid: '#dc2626',
    doughEdge: '#7f1d1d',
    chipColor: '#fffbeb',
    chipHighlight: '#ffffff',
    labelBg: 'rgba(255, 255, 255, 0.96)',
    labelInk: '#7f1d1d',
    chipCount: 19,
    ringColor: '#dc2626',
    isGolden: false
  },
  {
    tier: 7,
    label: '1MB',
    radius: 1.74,
    thickness: 0.90,
    score: 420,
    doughLight: '#52525b',
    doughMid: '#27272a',
    doughEdge: '#09090b',
    chipColor: '#fbbf24',
    chipHighlight: '#fef3c7',
    labelBg: '#fef3c7',
    labelInk: '#18181b',
    chipCount: 22,
    ringColor: '#18181b',
    isGolden: false,
    isMilestone: true
  },
  {
    tier: 8,
    label: '1GB',
    radius: 2.04,
    thickness: 0.98,
    score: 880,
    doughLight: '#fef08a',
    doughMid: '#f59e0b',
    doughEdge: '#b45309',
    chipColor: '#451a03',
    chipHighlight: '#fffbeb',
    labelBg: '#111111',
    labelInk: '#fde68a',
    chipCount: 24,
    ringColor: '#f59e0b',
    isGolden: true,
    isMilestone: true
  }
];

export const MAX_TIER = COOKIE_TIERS.length - 1;

/**
 * Picks a weighted drop tier from the early tiers (classic Suika curve).
 */
export function rollDropTier(maxUnlockedTier) {
  const pool =
    maxUnlockedTier >= 4
      ? [
          { tier: 0, w: 30 },
          { tier: 1, w: 28 },
          { tier: 2, w: 22 },
          { tier: 3, w: 14 },
          { tier: 4, w: 6 }
        ]
      : [
          { tier: 0, w: 34 },
          { tier: 1, w: 30 },
          { tier: 2, w: 22 },
          { tier: 3, w: 14 }
        ];

  const total = pool.reduce((sum, item) => sum + item.w, 0);
  let r = Math.random() * total;
  for (const item of pool) {
    r -= item.w;
    if (r <= 0) return item.tier;
  }
  return 0;
}
