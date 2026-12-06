import type { AnchorNode, FreehandConfig, Vec2 } from '../types/track';
import { catmullRomToBezierNodes, polylineToCornerNodes } from './bezier';
import { dist, pointToSegmentDist } from './vector';

/**
 * Iterative Ramer-Douglas-Peucker polyline simplification (stack-safe for huge strokes).
 */
export function rdpSimplify(points: Vec2[], epsilon: number): Vec2[] {
  const n = points.length;
  if (n <= 2 || epsilon <= 0) return points.map((p) => ({ ...p }));

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  const stack: [number, number][] = [[0, n - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDist = -1;
    let index = -1;

    const a = points[start];
    const b = points[end];

    for (let i = start + 1; i < end; i++) {
      const d = pointToSegmentDist(points[i], a, b);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }

    if (maxDist > epsilon && index !== -1) {
      keep[index] = 1;
      stack.push([start, index]);
      stack.push([index, end]);
    }
  }

  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push({ ...points[i] });
  }
  return out;
}

/**
 * Ramer-Douglas-Peucker adapted cleanly for a closed loop without creating a kink at index 0.
 */
export function rdpSimplifyClosed(points: Vec2[], epsilon: number): Vec2[] {
  const n = points.length;
  if (n <= 3 || epsilon <= 0) return points.map((p) => ({ ...p }));

  // Find vertex farthest from points[0] to split loop cleanly into two halves
  let splitIdx = 1;
  let maxD = -1;
  for (let i = 1; i < n; i++) {
    const d = dist(points[0], points[i]);
    if (d > maxD) {
      maxD = d;
      splitIdx = i;
    }
  }

  const firstHalf = rdpSimplify(points.slice(0, splitIdx + 1), epsilon);
  const secondHalf = rdpSimplify([...points.slice(splitIdx), points[0]], epsilon);

  // Merge without duplicating splitIdx or closing points[0]
  const merged = [...firstHalf.slice(0, -1), ...secondHalf.slice(0, -1)];
  return merged.length >= 3 ? merged : points.slice(0, 3).map((p) => ({ ...p }));
}

/**
 * Chaikin corner-cutting smoothing algorithm.
 * Each iteration replaces each segment (a, b) with Q = 0.75a + 0.25b and R = 0.25a + 0.75b.
 */
export function chaikinSmooth(
  points: Vec2[],
  iterations: number,
  closed: boolean
): Vec2[] {
  if (points.length < 3 || iterations <= 0) {
    return points.map((p) => ({ ...p }));
  }

  let current = points.map((p) => ({ ...p }));
  const safeIters = Math.min(Math.max(Math.round(iterations), 0), 5);

  for (let iter = 0; iter < safeIters; iter++) {
    const next: Vec2[] = [];
    const n = current.length;

    if (closed) {
      for (let i = 0; i < n; i++) {
        const a = current[i];
        const b = current[(i + 1) % n];
        next.push({
          x: 0.75 * a.x + 0.25 * b.x,
          y: 0.75 * a.y + 0.25 * b.y,
        });
        next.push({
          x: 0.25 * a.x + 0.75 * b.x,
          y: 0.25 * a.y + 0.75 * b.y,
        });
      }
    } else {
      next.push({ ...current[0] });
      for (let i = 0; i < n - 1; i++) {
        const a = current[i];
        const b = current[i + 1];
        next.push({
          x: 0.75 * a.x + 0.25 * b.x,
          y: 0.75 * a.y + 0.25 * b.y,
        });
        next.push({
          x: 0.25 * a.x + 0.75 * b.x,
          y: 0.25 * a.y + 0.75 * b.y,
        });
      }
      next.push({ ...current[n - 1] });
    }

    current = next;
  }

  return current;
}

/**
 * Remove near-duplicate consecutive vertices.
 */
export function deduplicatePolyline(points: Vec2[], minDist = 0.5, closed = false): Vec2[] {
  if (points.length <= 1) return points.map((p) => ({ ...p }));
  const out: Vec2[] = [{ ...points[0] }];
  for (let i = 1; i < points.length; i++) {
    if (dist(out[out.length - 1], points[i]) >= minDist) {
      out.push({ ...points[i] });
    }
  }
  if (closed && out.length > 2 && dist(out[out.length - 1], out[0]) < minDist) {
    out.pop();
  }
  return out;
}

/**
 * Full freehand stroke pipeline:
 * 1. Deduplicate micro-jitter
 * 2. RDP simplification
 * 3. Chaikin smoothing
 * 4. Secondary gentle RDP so editable anchor count stays comfortable for Bezier editing
 * 5. Fit smooth Catmull-Rom Bezier handles (or keep corners)
 */
export function processFreehandStroke(
  rawPoints: Vec2[],
  closed: boolean,
  config: FreehandConfig
): AnchorNode[] {
  const effectiveClosed = closed && rawPoints.length >= 3;
  const deduped = deduplicatePolyline(rawPoints, 1.5, effectiveClosed);
  if (deduped.length < 2) return polylineToCornerNodes(deduped);

  const simplified = effectiveClosed
    ? rdpSimplifyClosed(deduped, config.rdpEpsilon)
    : rdpSimplify(deduped, config.rdpEpsilon);

  if (simplified.length < 2) return polylineToCornerNodes(deduped.slice(0, 2));

  const smoothed =
    config.chaikinIterations > 0
      ? chaikinSmooth(simplified, config.chaikinIterations, effectiveClosed)
      : simplified;

  // Keep editable Bezier anchor count crisp and clean after Chaikin subdivision
  const finalPts = config.smoothHandles
    ? effectiveClosed
      ? rdpSimplifyClosed(smoothed, Math.max(config.rdpEpsilon * 0.35, 1.2))
      : rdpSimplify(smoothed, Math.max(config.rdpEpsilon * 0.35, 1.2))
    : smoothed;

  if (config.smoothHandles) {
    return catmullRomToBezierNodes(finalPts, effectiveClosed, 0.33);
  }
  return polylineToCornerNodes(finalPts);
}
