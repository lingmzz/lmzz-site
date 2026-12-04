/**
 * 8 handcrafted 3D optical encryption puzzles on a 7x5 grid (x: 0..6, z: 0..4).
 *
 * Cardinal directions:
 *   0 = +X (East / Right)
 *   1 = +Z (South / Down)
 *   2 = -X (West / Left)
 *   3 = -Z (North / Up)
 *
 * Piece orientation state (for mirror & splitter):
 *   0 = '/'  (bottom-left to top-right): reflects E<->N (0<->3), W<->S (2<->1)
 *   1 = '\'  (top-left to bottom-right): reflects E<->S (0<->1), W<->N (2<->3)
 *
 * Splitter transmits straight through (same dir) AND reflects off its diagonal.
 */

export const GRID_COLS = 7;
export const GRID_ROWS = 5;

export const DIR_VECTORS = [
  { dx: 1, dz: 0 },  // 0: E (+X)
  { dx: 0, dz: 1 },  // 1: S (+Z)
  { dx: -1, dz: 0 }, // 2: W (-X)
  { dx: 0, dz: -1 }, // 3: N (-Z)
];

// REFLECT[state][incomingDir] -> outgoingDir
export const REFLECT = [
  // state 0 ('/'): E->N, S->W, W->S, N->E
  [3, 2, 1, 0],
  // state 1 ('\'): E->S, S->E, W->N, N->W
  [1, 0, 3, 2],
];

export const LEVELS = [
  {
    id: 1,
    code: 'TLS-01',
    title: '握手初成',
    hint: '点击银色反射镜旋转 90°，绕过 MITM 点亮 HTTPS 安全锁',
    emitter: { x: 0, z: 3, dir: 0 },
    receivers: [{ x: 6, z: 1 }],
    mitms: [
      { x: 4, z: 3 },
      { x: 2, z: 4 },
    ],
    pieces: [
      { id: 'm1', type: 'mirror', x: 2, z: 3, initial: 1, solution: 0 },
      { id: 'm2', type: 'mirror', x: 2, z: 1, initial: 1, solution: 0 },
    ],
  },
  {
    id: 2,
    code: 'TLS-02',
    title: '绕过劫持',
    hint: 'MITM 节点会截断光束，构建完整光路跨越中间人防线',
    emitter: { x: 0, z: 2, dir: 0 },
    receivers: [{ x: 6, z: 2 }],
    mitms: [
      { x: 3, z: 1 },
      { x: 3, z: 2 },
      { x: 3, z: 3 },
      { x: 1, z: 4 },
    ],
    pieces: [
      { id: 'm1', type: 'mirror', x: 1, z: 2, initial: 1, solution: 0 },
      { id: 'm2', type: 'mirror', x: 1, z: 0, initial: 1, solution: 0 },
      { id: 'm3', type: 'mirror', x: 5, z: 0, initial: 0, solution: 1 },
      { id: 'm4', type: 'mirror', x: 5, z: 2, initial: 0, solution: 1 },
    ],
  },
  {
    id: 3,
    code: 'TLS-03',
    title: '双折回廊',
    hint: '激光束可以在空中正交穿越，善用反射镜折叠加密通道',
    emitter: { x: 0, z: 0, dir: 0 },
    receivers: [{ x: 6, z: 4 }],
    mitms: [
      { x: 2, z: 1 },
      { x: 3, z: 3 },
      { x: 5, z: 1 },
      { x: 5, z: 4 },
      { x: 0, z: 3 },
    ],
    pieces: [
      { id: 'm1', type: 'mirror', x: 4, z: 0, initial: 0, solution: 1 },
      { id: 'm2', type: 'mirror', x: 4, z: 4, initial: 1, solution: 0 },
      { id: 'm3', type: 'mirror', x: 1, z: 4, initial: 0, solution: 1 },
      { id: 'm4', type: 'mirror', x: 1, z: 2, initial: 1, solution: 0 },
      { id: 'm5', type: 'mirror', x: 6, z: 2, initial: 0, solution: 1 },
    ],
  },
  {
    id: 4,
    code: 'TLS-04',
    title: '分束密钥',
    hint: '琥珀棱镜将光束一分为二：一束直行，一束 90° 折射，同时点亮双锁',
    emitter: { x: 0, z: 2, dir: 0 },
    receivers: [
      { x: 5, z: 0 },
      { x: 5, z: 4 },
    ],
    mitms: [
      { x: 2, z: 4 },
      { x: 5, z: 1 },
      { x: 6, z: 2 },
    ],
    pieces: [
      { id: 's1', type: 'splitter', x: 2, z: 2, initial: 1, solution: 0 },
      { id: 'm1', type: 'mirror', x: 5, z: 2, initial: 0, solution: 1 },
      { id: 'm2', type: 'mirror', x: 2, z: 0, initial: 1, solution: 0 },
    ],
  },
  {
    id: 5,
    code: 'TLS-05',
    title: '双链证书',
    hint: '分束后的两路密钥分别验证上下证书链',
    emitter: { x: 0, z: 4, dir: 3 },
    receivers: [
      { x: 4, z: 0 },
      { x: 6, z: 4 },
    ],
    mitms: [
      { x: 3, z: 0 },
      { x: 2, z: 4 },
      { x: 4, z: 1 },
      { x: 6, z: 3 },
    ],
    pieces: [
      { id: 'm1', type: 'mirror', x: 0, z: 2, initial: 0, solution: 0 },
      { id: 's1', type: 'splitter', x: 3, z: 2, initial: 0, solution: 1 },
      { id: 'm2', type: 'mirror', x: 6, z: 2, initial: 1, solution: 0 },
      { id: 'm3', type: 'mirror', x: 6, z: 0, initial: 0, solution: 1 },
      { id: 'm4', type: 'mirror', x: 3, z: 4, initial: 0, solution: 1 },
    ],
  },
  {
    id: 6,
    code: 'TLS-06',
    title: '交叉验证',
    hint: '级联两枚琥珀棱镜，将单路光源分发至三枚安全锁',
    emitter: { x: 0, z: 1, dir: 0 },
    receivers: [
      { x: 0, z: 4 },
      { x: 6, z: 0 },
      { x: 4, z: 4 },
    ],
    mitms: [
      { x: 2, z: 0 },
      { x: 4, z: 2 },
      { x: 3, z: 4 },
    ],
    pieces: [
      { id: 's1', type: 'splitter', x: 2, z: 1, initial: 0, solution: 1 },
      { id: 's2', type: 'splitter', x: 4, z: 1, initial: 1, solution: 0 },
      { id: 'm1', type: 'mirror', x: 2, z: 4, initial: 1, solution: 0 },
      { id: 'm2', type: 'mirror', x: 4, z: 0, initial: 1, solution: 0 },
      { id: 'm3', type: 'mirror', x: 6, z: 1, initial: 0, solution: 1 },
      { id: 'm4', type: 'mirror', x: 6, z: 4, initial: 1, solution: 0 },
    ],
  },
  {
    id: 7,
    code: 'TLS-07',
    title: '公钥矩阵',
    hint: '让三路折射光束在矩阵中正交交错，同步点亮三座终端',
    emitter: { x: 0, z: 2, dir: 0 },
    receivers: [
      { x: 5, z: 3 },
      { x: 6, z: 0 },
      { x: 1, z: 0 },
    ],
    mitms: [
      { x: 4, z: 1 },
      { x: 2, z: 3 },
      { x: 6, z: 3 },
      { x: 3, z: 3 },
    ],
    pieces: [
      { id: 's1', type: 'splitter', x: 2, z: 2, initial: 1, solution: 0 },
      { id: 's2', type: 'splitter', x: 4, z: 2, initial: 0, solution: 1 },
      { id: 'm1', type: 'mirror', x: 2, z: 0, initial: 1, solution: 0 },
      { id: 'm2', type: 'mirror', x: 5, z: 0, initial: 0, solution: 1 },
      { id: 'm3', type: 'mirror', x: 6, z: 2, initial: 1, solution: 0 },
      { id: 'm4', type: 'mirror', x: 4, z: 4, initial: 1, solution: 0 },
      { id: 'm5', type: 'mirror', x: 1, z: 4, initial: 0, solution: 1 },
    ],
  },
  {
    id: 8,
    code: 'TLS-08',
    title: '根证书签发',
    hint: '终极三棱镜光学回路：同时点亮四角根证书安全锁，恢复 lmzz.top 私密连接',
    emitter: { x: 0, z: 2, dir: 0 },
    receivers: [
      { x: 0, z: 0 },
      { x: 6, z: 0 },
      { x: 0, z: 4 },
      { x: 6, z: 4 },
    ],
    mitms: [
      { x: 1, z: 0 },
      { x: 4, z: 1 },
      { x: 6, z: 1 },
      { x: 2, z: 4 },
      { x: 5, z: 3 },
    ],
    pieces: [
      { id: 's1', type: 'splitter', x: 2, z: 2, initial: 1, solution: 0 },
      { id: 's2', type: 'splitter', x: 2, z: 1, initial: 0, solution: 1 },
      { id: 's3', type: 'splitter', x: 4, z: 2, initial: 0, solution: 1 },
      { id: 'm1', type: 'mirror', x: 0, z: 1, initial: 0, solution: 1 },
      { id: 'm2', type: 'mirror', x: 2, z: 0, initial: 1, solution: 0 },
      { id: 'm3', type: 'mirror', x: 4, z: 3, initial: 1, solution: 0 },
      { id: 'm4', type: 'mirror', x: 6, z: 2, initial: 0, solution: 1 },
      { id: 'm5', type: 'mirror', x: 0, z: 3, initial: 1, solution: 0 },
    ],
  },
];

/**
 * Trace all laser segments through the optical bench.
 *
 * @param {object} level - One entry from LEVELS
 * @param {Record<string, number>} pieceStates - Map of pieceId -> 0 ('/') | 1 ('\')
 * @returns {{
 *   segments: Array<{ fromX: number, fromZ: number, toX: number, toZ: number, dir: number, hitType: string }>,
 *   litReceivers: Set<number>,
 *   mitmHits: Array<{ x: number, z: number, dir: number }>,
 *   nodeHits: Array<{ x: number, z: number, kind: string }>,
 *   solved: boolean
 * }}
 */
export function traceLasers(level, pieceStates) {
  const cellMap = new Map();
  const keyOf = (x, z) => `${x},${z}`;

  cellMap.set(keyOf(level.emitter.x, level.emitter.z), { kind: 'emitter' });
  level.mitms.forEach((m) => {
    cellMap.set(keyOf(m.x, m.z), { kind: 'mitm' });
  });
  level.receivers.forEach((r, idx) => {
    cellMap.set(keyOf(r.x, r.z), { kind: 'receiver', index: idx });
  });
  level.pieces.forEach((p) => {
    cellMap.set(keyOf(p.x, p.z), {
      kind: p.type,
      id: p.id,
      state: pieceStates[p.id] ?? p.initial,
    });
  });

  const segments = [];
  const litReceivers = new Set();
  const mitmHits = [];
  const nodeHits = [];
  const visitedRays = new Set();

  const queue = [{ x: level.emitter.x, z: level.emitter.z, dir: level.emitter.dir }];
  const MAX_SEGMENTS = 128;

  while (queue.length > 0 && segments.length < MAX_SEGMENTS) {
    const ray = queue.shift();
    const rayKey = `${ray.x},${ray.z},${ray.dir}`;
    if (visitedRays.has(rayKey)) continue;
    visitedRays.add(rayKey);

    const { dx, dz } = DIR_VECTORS[ray.dir];
    let cx = ray.x;
    let cz = ray.z;
    let hitType = 'edge';
    let endX = cx;
    let endZ = cz;

    while (true) {
      const nx = cx + dx;
      const nz = cz + dz;

      if (nx < 0 || nx >= GRID_COLS || nz < 0 || nz >= GRID_ROWS) {
        // Extend slightly to the outer border of the last in-bounds tile
        endX = cx + dx * 0.52;
        endZ = cz + dz * 0.52;
        hitType = 'edge';
        break;
      }

      const cell = cellMap.get(keyOf(nx, nz));
      if (!cell) {
        cx = nx;
        cz = nz;
        continue;
      }

      if (cell.kind === 'mitm') {
        // Stop cleanly at the front face of the MITM block
        endX = nx - dx * 0.38;
        endZ = nz - dz * 0.38;
        hitType = 'mitm';
        mitmHits.push({ x: endX, z: endZ, dir: ray.dir });
        nodeHits.push({ x: endX, z: endZ, kind: 'mitm' });
        break;
      }

      if (cell.kind === 'emitter') {
        endX = nx - dx * 0.34;
        endZ = nz - dz * 0.34;
        hitType = 'emitter';
        nodeHits.push({ x: endX, z: endZ, kind: 'emitter' });
        break;
      }

      if (cell.kind === 'receiver') {
        endX = nx;
        endZ = nz;
        hitType = 'receiver';
        litReceivers.add(cell.index);
        nodeHits.push({ x: nx, z: nz, kind: 'receiver' });
        break;
      }

      if (cell.kind === 'mirror') {
        endX = nx;
        endZ = nz;
        hitType = 'mirror';
        nodeHits.push({ x: nx, z: nz, kind: 'mirror' });
        const outDir = REFLECT[cell.state][ray.dir];
        queue.push({ x: nx, z: nz, dir: outDir });
        break;
      }

      if (cell.kind === 'splitter') {
        endX = nx;
        endZ = nz;
        hitType = 'splitter';
        nodeHits.push({ x: nx, z: nz, kind: 'splitter' });
        const reflectedDir = REFLECT[cell.state][ray.dir];
        // Straight through AND 90-degree reflected branch
        queue.push({ x: nx, z: nz, dir: ray.dir });
        queue.push({ x: nx, z: nz, dir: reflectedDir });
        break;
      }
    }

    // Offset emitter start slightly forward to the lens face
    const isEmitterStart = ray.x === level.emitter.x && ray.z === level.emitter.z;
    const fromX = isEmitterStart ? ray.x + dx * 0.32 : ray.x;
    const fromZ = isEmitterStart ? ray.z + dz * 0.32 : ray.z;

    segments.push({
      fromX,
      fromZ,
      toX: endX,
      toZ: endZ,
      dir: ray.dir,
      hitType,
    });
  }

  return {
    segments,
    litReceivers,
    mitmHits,
    nodeHits,
    solved: litReceivers.size === level.receivers.length,
  };
}
