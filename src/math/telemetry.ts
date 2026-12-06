import type { TrackStats, Vec2 } from '../types/track';
import { dist } from './vector';

/**
 * Compute intersection point of two open line segments (a, b) and (c, d), if any.
 */
export function segmentIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-8) return null;

  const qpX = c.x - a.x;
  const qpY = c.y - a.y;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;

  const eps = 1e-4;
  if (t > eps && t < 1 - eps && u > eps && u < 1 - eps) {
    return {
      x: a.x + t * rX,
      y: a.y + t * rY,
    };
  }
  return null;
}

/**
 * Detect self-intersections on a polyline, skipping adjacent segments (including loop wrap).
 * Automatically caps analysis density for guaranteed sub-millisecond performance.
 */
export function findSelfIntersections(
  points: Vec2[],
  closed: boolean,
  maxCheckSegments = 260
): Vec2[] {
  if (points.length < 4) return [];

  // Strip duplicate closing vertex if present
  let poly = points;
  if (
    closed &&
    poly.length > 3 &&
    dist(poly[0], poly[poly.length - 1]) < 1e-4
  ) {
    poly = poly.slice(0, -1);
  }

  // Uniformly thin if very dense to keep O(n^2) instantaneous
  if (poly.length > maxCheckSegments) {
    const stride = poly.length / maxCheckSegments;
    const thinned: Vec2[] = [];
    for (let i = 0; i < maxCheckSegments; i++) {
      thinned.push(poly[Math.floor(i * stride)]);
    }
    poly = thinned;
  }

  const n = poly.length;
  const segCount = closed ? n : n - 1;
  if (segCount < 4) return [];

  const hits: Vec2[] = [];
  const skipAdj = 2;

  for (let i = 0; i < segCount; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const minAx = Math.min(a.x, b.x);
    const maxAx = Math.max(a.x, b.x);
    const minAy = Math.min(a.y, b.y);
    const maxAy = Math.max(a.y, b.y);

    for (let j = i + skipAdj; j < segCount; j++) {
      if (closed && i === 0 && j >= segCount - skipAdj) continue;
      if (closed && (i + segCount - j) < skipAdj) continue;

      const c = poly[j];
      const d = poly[(j + 1) % n];

      // Fast AABB rejection
      if (
        Math.max(c.x, d.x) < minAx ||
        Math.min(c.x, d.x) > maxAx ||
        Math.max(c.y, d.y) < minAy ||
        Math.min(c.y, d.y) > maxAy
      ) {
        continue;
      }

      const pt = segmentIntersection(a, b, c, d);
      if (pt) {
        // Avoid clustering multiple duplicate markers right on top of each other
        const tooClose = hits.some((h) => dist(h, pt) < 12);
        if (!tooClose) {
          hits.push(pt);
          if (hits.length >= 16) return hits;
        }
      }
    }
  }

  return hits;
}

/**
 * Circumradius of triangle (a, b, c). Returns Infinity for collinear points.
 */
export function circumradius(a: Vec2, b: Vec2, c: Vec2): number {
  const ab = dist(a, b);
  const bc = dist(b, c);
  const ca = dist(c, a);
  const area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  if (area2 < 1e-6) return Infinity;
  return (ab * bc * ca) / (2 * area2);
}

/**
 * Calculate curvature metrics across a polyline using an arc-window (~18m)
 * so tiny sampling steps do not exaggerate noise.
 */
export function computeCurvatureMetrics(
  points: Vec2[],
  closed: boolean,
  totalLength: number,
  sharpRadiusThreshold = 20
): { minRadiusMeters: number | null; sharpCorners: number; tightApexes: Vec2[] } {
  let poly = points;
  if (closed && poly.length > 3 && dist(poly[0], poly[poly.length - 1]) < 1e-4) {
    poly = poly.slice(0, -1);
  }
  const n = poly.length;
  if (n < 5 || totalLength < 30) {
    return { minRadiusMeters: null, sharpCorners: 0, tightApexes: [] };
  }

  const avgStep = totalLength / (closed ? n : n - 1);
  const windowStep = Math.max(1, Math.min(Math.round(14 / Math.max(avgStep, 0.5)), Math.floor(n / 5)));

  let minRadius = Infinity;
  const radii: number[] = new Array(n).fill(Infinity);

  const start = closed ? 0 : windowStep;
  const end = closed ? n : n - windowStep;

  for (let i = start; i < end; i++) {
    const prev = poly[(i - windowStep + n) % n];
    const curr = poly[i];
    const next = poly[(i + windowStep) % n];
    const r = circumradius(prev, curr, next);
    radii[i] = r;
    if (r < minRadius) {
      minRadius = r;
    }
  }

  // Count distinct local-minimum sharp corners
  let sharpCorners = 0;
  const tightApexes: Vec2[] = [];
  let inSharpZone = false;
  let zoneMinR = Infinity;
  let zoneApex: Vec2 | null = null;

  for (let i = start; i < end; i++) {
    const r = radii[i];
    if (r < sharpRadiusThreshold) {
      if (!inSharpZone) {
        inSharpZone = true;
        zoneMinR = r;
        zoneApex = poly[i];
      } else if (r < zoneMinR) {
        zoneMinR = r;
        zoneApex = poly[i];
      }
    } else if (inSharpZone) {
      sharpCorners += 1;
      if (zoneApex) tightApexes.push(zoneApex);
      inSharpZone = false;
      zoneMinR = Infinity;
      zoneApex = null;
    }
  }
  if (inSharpZone) {
    sharpCorners += 1;
    if (zoneApex) tightApexes.push(zoneApex);
  }

  return {
    minRadiusMeters: Number.isFinite(minRadius) && minRadius < 50000 ? minRadius : null,
    sharpCorners,
    tightApexes,
  };
}

/**
 * Compute full live track telemetry stats.
 */
export function computeTrackStats(
  exportPoints: Vec2[],
  renderPolyline: Vec2[],
  nodeCount: number,
  totalLength: number,
  closed: boolean,
  sharpRadiusThreshold = 18
): TrackStats {
  const effectiveClosed = closed && nodeCount >= 3;

  if (exportPoints.length === 0) {
    return {
      lengthMeters: 0,
      pointCount: 0,
      nodeCount,
      widthMeters: 0,
      heightMeters: 0,
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      hasSelfIntersection: false,
      intersectionPoints: [],
      sharpCorners: 0,
      minRadiusMeters: null,
      closed: effectiveClosed,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const sourceForBounds = exportPoints.length >= 2 ? exportPoints : renderPolyline;
  for (const p of sourceForBounds) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const intersectionPoints = findSelfIntersections(renderPolyline, effectiveClosed);
  const { minRadiusMeters, sharpCorners } = computeCurvatureMetrics(
    renderPolyline,
    effectiveClosed,
    totalLength,
    sharpRadiusThreshold
  );

  return {
    lengthMeters: totalLength,
    pointCount: exportPoints.length,
    nodeCount,
    widthMeters: maxX - minX,
    heightMeters: maxY - minY,
    minX,
    maxX,
    minY,
    maxY,
    hasSelfIntersection: intersectionPoints.length > 0,
    intersectionPoints,
    sharpCorners,
    minRadiusMeters,
    closed: effectiveClosed,
  };
}
