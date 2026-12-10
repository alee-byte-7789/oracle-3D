// Corner rounding for road polylines.
// Engine geometry has hard vertices at every junction; real vehicles sweep an arc through a turn.
// Each interior vertex is replaced by a circular-ish arc (quadratic Bézier through the corner)
// whose tangent length is limited so neighbouring arcs never overlap.

const R = 6378137;
const D2R = Math.PI / 180;

/**
 * @param {number[][]} coords [[lon,lat],...]
 * @param {number} radius turning radius in metres (≈ 9 car, 14 bus/truck)
 * @returns {number[][]} smoothed [[lon,lat],...]
 */
export function smoothPath(coords, radius = 10) {
  if (!coords || coords.length < 3) return coords;
  const lat0 = coords[0][1] * D2R;
  const kx = R * Math.cos(lat0) * D2R;
  const ky = R * D2R;
  const lon0 = coords[0][0];
  const la0 = coords[0][1];
  // project to local metres, dropping duplicate points
  const P = [];
  for (const c of coords) {
    const p = [(c[0] - lon0) * kx, (c[1] - la0) * ky];
    const q = P[P.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) P.push(p);
  }
  if (P.length < 3) return coords;

  const seg = [];
  for (let i = 0; i < P.length - 1; i++) seg.push(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]));

  const out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const A = P[i - 1];
    const B = P[i];
    const C = P[i + 1];
    const u1 = [(B[0] - A[0]) / seg[i - 1], (B[1] - A[1]) / seg[i - 1]];
    const u2 = [(C[0] - B[0]) / seg[i], (C[1] - B[1]) / seg[i]];
    const cos = Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]));
    const theta = Math.acos(cos); // turn angle
    if (theta < 0.035) {
      out.push(B); // ~2°: effectively straight
      continue;
    }
    // tangent length for the requested radius, capped at 45% of each adjoining segment
    let t = radius * Math.tan(theta / 2);
    t = Math.min(t, seg[i - 1] * 0.45, seg[i] * 0.45);
    const p1 = [B[0] - u1[0] * t, B[1] - u1[1] * t];
    const p2 = [B[0] + u2[0] * t, B[1] + u2[1] * t];
    const n = Math.max(3, Math.ceil(theta / 0.12)); // ~7° per step
    for (let k = 0; k <= n; k++) {
      const s = k / n;
      const a = (1 - s) * (1 - s);
      const b = 2 * (1 - s) * s;
      const c = s * s;
      out.push([a * p1[0] + b * B[0] + c * p2[0], a * p1[1] + b * B[1] + c * p2[1]]);
    }
  }
  out.push(P[P.length - 1]);
  return out.map((p) => [lon0 + p[0] / kx, la0 + p[1] / ky]);
}
