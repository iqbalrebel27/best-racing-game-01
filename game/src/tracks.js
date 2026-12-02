// Ember GP — track geometry: a closed Catmull-Rom loop sampled into a
// polyline, plus the queries the physics and AI need every frame.
// One job: turn a list of control points into a drivable circuit.

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Sample a closed control-point loop into a dense polyline. */
export function buildTrack(def, samples = 720) {
  const pts = def.points;
  const n = pts.length;
  const raw = [];
  const per = Math.max(8, Math.floor(samples / n));
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) raw.push(catmullRom(p0, p1, p2, p3, k / per));
  }
  // Cumulative arc length, tangents and per-sample curvature.
  const m = raw.length;
  const cum = new Array(m + 1).fill(0);
  for (let i = 0; i < m; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[m];
  const tx = new Array(m);
  const ty = new Array(m);
  const curve = new Array(m).fill(0);
  for (let i = 0; i < m; i++) {
    const a = raw[(i - 1 + m) % m];
    const b = raw[(i + 1) % m];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    tx[i] = dx / d;
    ty[i] = dy / d;
    // Curvature from the heading change over neighbours (1/units).
    const h0 = Math.atan2(raw[i][1] - a[1], raw[i][0] - a[0]);
    const h1 = Math.atan2(b[1] - raw[i][1], b[0] - raw[i][0]);
    let dh = h1 - h0;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    curve[i] = Math.abs(dh) / (cum[Math.min(i + 1, m)] - cum[Math.max(i - 1, 0)] || 1);
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of raw) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return {
    def, pts: raw, cum, length, tx, ty, curve,
    width: def.width, halfWidth: def.width / 2,
    bounds: { minX, minY, maxX, maxY },
  };
}

/** Wrap an arc-length distance into [0, length). */
export function wrapS(track, s) {
  let v = s % track.length;
  if (v < 0) v += track.length;
  return v;
}

/** Point, tangent and normal at arc length s. */
export function pointAt(track, s) {
  const L = track.length;
  const w = wrapS(track, s);
  // Binary search the cumulative table.
  let lo = 0;
  let hi = track.pts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] <= w) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(0, lo - 1);
  const i2 = (i + 1) % track.pts.length;
  const segLen = track.cum[i + 1] - track.cum[i] || 1;
  const f = Math.min(1, Math.max(0, (w - track.cum[i]) / segLen));
  const a = track.pts[i];
  const b = track.pts[i2];
  const x = a[0] + (b[0] - a[0]) * f;
  const y = a[1] + (b[1] - a[1]) * f;
  const tx = track.tx[i];
  const ty = track.ty[i];
  return { x, y, tx, ty, nx: -ty, ny: tx, index: i, curvature: track.curve[i] };
}

/**
 * Nearest point on the centreline to (x, y). Scans the whole polyline with
 * squared distances (720 samples is cheap for 4 cars) and refines by
 * projecting onto the two neighbouring segments.
 */
export function nearestOnTrack(track, x, y) {
  let best = -1;
  let bestD2 = Infinity;
  const pts = track.pts;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i][0] - x;
    const dy = pts[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const i2 = (best + 1) % pts.length;
  const ax = pts[best][0];
  const ay = pts[best][1];
  const bx = pts[i2][0] - ax;
  const by = pts[i2][1] - ay;
  const segLen2 = bx * bx + by * by || 1;
  let f = ((x - ax) * bx + (y - ay) * by) / segLen2;
  f = Math.min(1, Math.max(0, f));
  const px = ax + bx * f;
  const py = ay + by * f;
  const segLen = track.cum[best + 1] - track.cum[best] || 1;
  const s = wrapS(track, track.cum[best] + segLen * f);
  // Lateral offset: positive = left of the direction of travel.
  // The left normal is (-ty, tx), so lateral = dot(d, leftNormal).
  const dx = x - px;
  const dy = y - py;
  const lat = -dx * track.ty[best] + dy * track.tx[best];
  return { s, lateral: lat, dist: Math.abs(lat), x: px, y: py, index: best };
}

/** Curvature a short way ahead of s (largest over the look-ahead window). */
export function curvatureAhead(track, s, ahead) {
  let max = 0;
  const steps = 6;
  for (let k = 1; k <= steps; k++) {
    const p = pointAt(track, s + (ahead * k) / steps);
    if (p.curvature > max) max = p.curvature;
  }
  return max;
}
