// Lightweight geodesy for scene building. All coords are [lon, lat]; distances in meters.
const R = 6371000;
const D2R = Math.PI / 180;

export const EMPTY = { type: "FeatureCollection", features: [] };

export function fc(features) {
  return { type: "FeatureCollection", features };
}

export function haversine(a, b) {
  const dLat = (b[1] - a[1]) * D2R;
  const dLon = (b[0] - a[0]) * D2R;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * D2R) * Math.cos(b[1] * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Bearing a→b in degrees clockwise from north. */
export function bearing(a, b) {
  const y = Math.sin((b[0] - a[0]) * D2R) * Math.cos(b[1] * D2R);
  const x =
    Math.cos(a[1] * D2R) * Math.sin(b[1] * D2R) -
    Math.sin(a[1] * D2R) * Math.cos(b[1] * D2R) * Math.cos((b[0] - a[0]) * D2R);
  return (Math.atan2(y, x) / D2R + 360) % 360;
}

/** Offset a point by (east, north) meters. */
export function offset(p, east, north) {
  return [p[0] + east / (111320 * Math.cos(p[1] * D2R)), p[1] + north / 110540];
}

/** Precompute cumulative distances for fast along-line sampling. */
export function measure(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  return { coords, cum, length: cum[cum.length - 1] || 0 };
}

/** Position + heading at distance d along a measured line. */
export function along(m, d) {
  const { coords, cum, length } = m;
  if (coords.length === 1 || d <= 0) {
    return { pos: coords[0], heading: coords.length > 1 ? bearing(coords[0], coords[1]) : 0, i: 0 };
  }
  if (d >= length) {
    const n = coords.length;
    return { pos: coords[n - 1], heading: bearing(coords[n - 2], coords[n - 1]), i: n - 2 };
  }
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const t = (d - cum[lo]) / seg;
  const a = coords[lo];
  const b = coords[hi];
  return { pos: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], heading: bearing(a, b), i: lo };
}

/** Slice of a measured line between two distances (for "travelled" trails). */
export function sliceLine(m, d0, d1) {
  const out = [along(m, d0).pos];
  for (let i = 0; i < m.coords.length; i++) {
    if (m.cum[i] > d0 && m.cum[i] < d1) out.push(m.coords[i]);
  }
  out.push(along(m, d1).pos);
  return out;
}

/** Rectangle in a local frame (forward = heading) → closed ring. fx/fy are forward/left offsets of its centre. */
export function orientedRect(center, headingDeg, length, width, fx = 0, fy = 0) {
  const h = headingDeg * D2R;
  const fwd = [Math.sin(h), Math.cos(h)]; // east, north
  const left = [-Math.cos(h), Math.sin(h)];
  const pts = [
    [length / 2, width / 2],
    [length / 2, -width / 2],
    [-length / 2, -width / 2],
    [-length / 2, width / 2],
  ].map(([x, y]) => {
    const X = x + fx;
    const Y = y + fy;
    return offset(center, fwd[0] * X + left[0] * Y, fwd[1] * X + left[1] * Y);
  });
  pts.push(pts[0]);
  return pts;
}

/** Wedge (headlight beam) pointing along heading. */
export function wedge(center, headingDeg, start, length, spreadDeg) {
  const pts = [];
  const h = headingDeg * D2R;
  const fwd = [Math.sin(h), Math.cos(h)];
  const apex = offset(center, fwd[0] * start, fwd[1] * start);
  pts.push(apex);
  for (let a = -spreadDeg; a <= spreadDeg; a += spreadDeg / 4) {
    const r = (headingDeg + a) * D2R;
    pts.push(offset(apex, Math.sin(r) * length, Math.cos(r) * length));
  }
  pts.push(apex);
  return pts;
}

export function circle(center, radius, steps = 48) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push(offset(center, Math.cos(a) * radius, Math.sin(a) * radius));
  }
  return pts;
}

export function ring(center, r0, r1, steps = 48) {
  return [circle(center, r1, steps), circle(center, r0, steps).reverse()];
}

/** Douglas–Peucker in approximate meters. */
export function simplify(coords, tol = 4) {
  if (coords.length < 3) return coords;
  const lat0 = coords[0][1] * D2R;
  const kx = 111320 * Math.cos(lat0);
  const ky = 110540;
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const stack = [[0, coords.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const ax = coords[s][0] * kx;
    const ay = coords[s][1] * ky;
    const bx = coords[e][0] * kx;
    const by = coords[e][1] * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const L2 = dx * dx + dy * dy || 1;
    let maxD = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const px = coords[i][0] * kx;
      const py = coords[i][1] * ky;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return coords.filter((_, i) => keep[i]);
}

/** Thin quads along a line, for extruded "light walls". */
export function wallQuads(coords, width) {
  const feats = [];
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const len = haversine(a, b);
    if (len < 0.5) continue;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    feats.push({
      type: "Feature",
      properties: { i },
      geometry: { type: "Polygon", coordinates: [orientedRect(mid, bearing(a, b), len + width, width)] },
    });
  }
  return feats;
}

/** Planar area of a lon/lat ring in m². */
export function ringArea(ringCoords) {
  if (!ringCoords || ringCoords.length < 4) return 0;
  const lat0 = ringCoords[0][1] * D2R;
  const kx = 111320 * Math.cos(lat0);
  const ky = 110540;
  let s = 0;
  for (let i = 0; i < ringCoords.length - 1; i++) {
    const [x1, y1] = ringCoords[i];
    const [x2, y2] = ringCoords[i + 1];
    s += x1 * kx * (y2 * ky) - x2 * kx * (y1 * ky);
  }
  return Math.abs(s / 2);
}

export function centroid(ringCoords) {
  let x = 0;
  let y = 0;
  const n = Math.max(1, ringCoords.length - 1);
  for (let i = 0; i < n; i++) {
    x += ringCoords[i][0];
    y += ringCoords[i][1];
  }
  return [x / n, y / n];
}

export function bounds(coords) {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [x, y] of coords) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [
    [w, s],
    [e, n],
  ];
}

export function lerpAngle(a, b, t) {
  const d = ((b - a + 540) % 360) - 180;
  return (a + d * t + 360) % 360;
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
