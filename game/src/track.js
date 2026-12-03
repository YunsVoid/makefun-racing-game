// Ember Apex GP — the circuit: a closed Catmull-Rom loop through ten control
// points, sampled dense, with a nearest-sample grid so every car can ask
// "where am I on the track?" in constant time. Also answers lap progress,
// curvature (for AI braking) and the racing line (apex-seeking offsets).
import { RACE, WORLD } from './config.js';

// Control points of the Ember Ring, in world coordinates (2400 x 1500).
// Main straight along the bottom, hairpin top-right, esses, dusk sweep left.
const POINTS = [
  [420, 1180],
  [1980, 1180],
  [2180, 980],
  [2100, 640],
  [1780, 470],
  [1420, 560],
  [1180, 380],
  [760, 420],
  [480, 700],
  [330, 950],
];

const PER_SEGMENT = 64; // samples per spline segment -> ~640 points, ~8 px apart
const GRID_CELL = 128; // lookup grid cell size in px

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const raw = [];
  const n = POINTS.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = POINTS[(i - 1 + n) % n];
    const p1 = POINTS[i];
    const p2 = POINTS[(i + 1) % n];
    const p3 = POINTS[(i + 2) % n];
    for (let k = 0; k < PER_SEGMENT; k += 1) raw.push(catmullRom(p0, p1, p2, p3, k / PER_SEGMENT));
  }
  // Cumulative distance along the loop.
  const s = [0];
  for (let i = 1; i <= raw.length; i += 1) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    s.push(s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = s[raw.length];
  const samples = raw.map((p, i) => {
    const next = raw[(i + 1) % raw.length];
    const prev = raw[(i - 1 + raw.length) % raw.length];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    // Signed curvature: how fast the tangent turns, per px. Positive = left turn.
    const a1 = Math.atan2(raw[(i + 1) % raw.length][1] - p[1], raw[(i + 1) % raw.length][0] - p[0]);
    const a0 = Math.atan2(p[1] - prev[1], p[0] - prev[0]);
    let turn = a1 - a0;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const ds = Math.max(1, s[i + 1] - s[i]);
    return { x: p[0], y: p[1], s: s[i], tx: dx / len, ty: dy / len, curvature: turn / ds };
  });
  return { samples, length };
}

function buildGrid(samples) {
  const grid = new Map();
  const key = (cx, cy) => `${cx},${cy}`;
  samples.forEach((pt, i) => {
    const k = key(Math.floor(pt.x / GRID_CELL), Math.floor(pt.y / GRID_CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  return { grid, key };
}

export function createTrack() {
  const { samples, length } = buildSamples();
  const { grid, key } = buildGrid(samples);
  const half = RACE.trackWidth / 2;

  // Racing line: slide toward the inside of each corner, smoothed over neighbours.
  const line = samples.map((pt) => {
    const off = Math.max(-half + 26, Math.min(half - 26, -pt.curvature * 2600));
    return off;
  });
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 0; i < line.length; i += 1) {
      line[i] = (line[(i - 1 + line.length) % line.length] + line[i] * 2 + line[(i + 1) % line.length]) / 4;
    }
  }

  /** Nearest centreline sample to (x, y): index, distance, and signed lateral offset. */
  function nearest(x, y) {
    const cx = Math.floor(x / GRID_CELL);
    const cy = Math.floor(y / GRID_CELL);
    let best = -1;
    let bestD2 = Infinity;
    for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
      for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
        const cell = grid.get(key(gx, gy));
        if (!cell) continue;
        for (const i of cell) {
          const dx = samples[i].x - x;
          const dy = samples[i].y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = i;
          }
        }
      }
    }
    if (best < 0) return { index: 0, dist: Infinity, lateral: 0, s: 0 };
    const pt = samples[best];
    // Lateral offset: positive = left of the driving direction.
    const lateral = (x - pt.x) * -pt.ty + (y - pt.y) * pt.tx;
    return { index: best, dist: Math.sqrt(bestD2), lateral, s: pt.s };
  }

  /** Point on the centreline at distance s (wrapped), plus its tangent. */
  function at(s) {    const wrapped = ((s % length) + length) % length;
    let lo = 0;
    let hi = samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].s <= wrapped) lo = mid;
      else hi = mid - 1;
    }
    const a = samples[lo];
    const b = samples[(lo + 1) % samples.length];
    const segLen = (b.s - a.s + length) % length || 1;
    const t = Math.min(1, Math.max(0, (wrapped - a.s) / segLen));
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      tx: a.tx,
      ty: a.ty,
      curvature: a.curvature,
      lineOffset: line[lo],
    };
  }

  /** Sharpest bend between s0 and s1 (both wrapped): braking must respect the
   * tightest corner ahead, not just the one at the look-ahead point. */
  function maxCurvature(s0, s1) {
    let worst = 0;
    for (let s = s0; s <= s1; s += 10) {
      const c = Math.abs(at(s).curvature);
      if (c > worst) worst = c;
    }
    return worst;
  }

  /** Grid slot for a car at the start line: slot 0 is pole, behind the line. */
  function gridSlot(slot) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const back = 46 + row * 52;
    const p = at(length - back);
    const lat = side * 22;
    return {
      x: p.x + -p.ty * lat,
      y: p.y + p.tx * lat,
      angle: Math.atan2(p.ty, p.tx),
    };
  }

  return { samples, length, half, nearest, at, maxCurvature, gridSlot, lineOffsetAt: (i) => line[i], world: WORLD };
}
