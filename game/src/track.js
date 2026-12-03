// Senja Circuit's centreline: the control points are smoothed with a closed
// Catmull-Rom spline into a dense polyline, and every sample knows its distance
// along the lap, its tangent and how sharp the corner ahead is. Cars find their
// place on the lap by the nearest sample, so laps, positions and the AI's racing
// line all read from this one table.
import { TRACK_HALF, TRACK_POINTS } from './config.js';

const SUBDIVISIONS = 24;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(points = TRACK_POINTS, name = 'Senja Circuit', tagline = 'Out-brake them into Jepit Senja. Hold the drift through Ular. Win the straight.') {
  const count = points.length;
  const samples = [];
  for (let i = 0; i < count; i += 1) {
    const p0 = points[(i - 1 + count) % count];
    const p1 = points[i];
    const p2 = points[(i + 1) % count];
    const p3 = points[(i + 2) % count];
    for (let k = 0; k < SUBDIVISIONS; k += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, k / SUBDIVISIONS);
      samples.push({ x, y, s: 0, tx: 0, ty: 0, curve: 0 });
    }
  }
  // Distance along the lap and tangents.
  let total = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    a.tx = dx / len;
    a.ty = dy / len;
    a.s = total;
    total += len;
  }
  // Corner sharpness: the angle between the tangent here and 10 samples ahead.
  const AHEAD = 10;
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + AHEAD) % samples.length];
    const dot = Math.max(-1, Math.min(1, a.tx * b.tx + a.ty * b.ty));
    a.curve = Math.acos(dot);
  }
  // The hairpin is the sharpest sample: the drift shot aims at it.
  // The raw sharpest sample sits at the closing chicane (s ~97% of the lap),
  // so the drift corner is the designed hairpin at ~40% of the lap — Jepit
  // Senja on Senja, the Tikungan Fajar notch on Fajar — where the field is
  // spread and the slide has room to read. (The curve metric is dominated
  // by the chicane, so it cannot find the hairpin: the notch apex reads
  // 0.29 while the chicane reads 2.63, yet the notch is the real hairpin.)
  let hairpin = 0;
  for (let i = 0; i < samples.length; i += 1) {
    if (samples[i].curve > samples[hairpin].curve) hairpin = i;
  }
  let drift = 0;
  for (let i = 0; i < samples.length; i += 1) {
    if (Math.abs(samples[i].s - total * 0.4) < Math.abs(samples[drift].s - total * 0.4)) drift = i;
  }
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const s of samples) {
    bounds.minX = Math.min(bounds.minX, s.x);
    bounds.minY = Math.min(bounds.minY, s.y);
    bounds.maxX = Math.max(bounds.maxX, s.x);
    bounds.maxY = Math.max(bounds.maxY, s.y);
  }
  return { samples, length: total, hairpin, drift, bounds, name, tagline };
}

/**
 * Nearest sample to (x, y), searching a window around `hint` first (cars move
 * a little per step) and the whole lap when the hint is stale.
 * Returns { index, dist } where dist is the distance to the centreline.
 */
export function locate(track, x, y, hint) {
  const samples = track.samples;
  const n = samples.length;
  const dist2 = (i) => {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    return dx * dx + dy * dy;
  };
  let best = hint;
  let bestD = dist2(best);
  const WINDOW = 24;
  for (let k = 1; k <= WINDOW; k += 1) {
    for (const i of [(hint + k) % n, (hint - k + n) % n]) {
      const d = dist2(i);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  // Stale hint (a jump or a reset): fall back to a full scan.
  if (bestD > (TRACK_HALF + 400) * (TRACK_HALF + 400)) {
    for (let i = 0; i < n; i += 1) {
      const d = dist2(i);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** The sample `distance` units ahead of sample `index`, wrapping the lap. */
export function sampleAhead(track, index, distance) {
  const n = track.samples.length;
  const step = track.length / n;
  const offset = Math.round(distance / step);
  return track.samples[(index + offset) % n];
}
