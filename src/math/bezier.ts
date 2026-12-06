import type { AnchorNode, SamplingConfig, Vec2 } from '../types/track';
import { add, clamp, createNodeId, dist, len, lerp, round2, scale, sub } from './vector';

export interface CubicSegment {
  segIndex: number;
  startIndex: number;
  endIndex: number;
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
}

export function evalCubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const a = mt2 * mt;
  const b = 3 * mt2 * t;
  const c = 3 * mt * t2;
  const d = t2 * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

export function evalCubicDerivative(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  const a = 3 * mt * mt;
  const b = 6 * mt * t;
  const c = 3 * t * t;
  return {
    x: a * (p1.x - p0.x) + b * (p2.x - p1.x) + c * (p3.x - p2.x),
    y: a * (p1.y - p0.y) + b * (p2.y - p1.y) + c * (p3.y - p2.y),
  };
}

/**
 * Exact De Casteljau split of a cubic Bezier segment at parameter t in (0, 1).
 */
export function splitCubicAt(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  t: number
): {
  left: [Vec2, Vec2, Vec2, Vec2];
  right: [Vec2, Vec2, Vec2, Vec2];
} {
  const q0 = lerp(p0, p1, t);
  const q1 = lerp(p1, p2, t);
  const q2 = lerp(p2, p3, t);
  const r0 = lerp(q0, q1, t);
  const r1 = lerp(q1, q2, t);
  const s = lerp(r0, r1, t);
  return {
    left: [p0, q0, r0, s],
    right: [s, r1, q2, p3],
  };
}

export function getTrackSegments(nodes: AnchorNode[], closed: boolean): CubicSegment[] {
  const n = nodes.length;
  if (n < 2) return [];
  const segCount = closed && n >= 3 ? n : n - 1;
  const segs: CubicSegment[] = [];
  for (let i = 0; i < segCount; i++) {
    const startIndex = i;
    const endIndex = (i + 1) % n;
    const a = nodes[startIndex];
    const b = nodes[endIndex];
    const p0 = { x: a.x, y: a.y };
    const p3 = { x: b.x, y: b.y };
    const p1 = { x: a.x + a.handleOut.x, y: a.y + a.handleOut.y };
    const p2 = { x: b.x + b.handleIn.x, y: b.y + b.handleIn.y };
    segs.push({ segIndex: i, startIndex, endIndex, p0, p1, p2, p3 });
  }
  return segs;
}

export interface ArcSample {
  x: number;
  y: number;
  s: number;
}

export interface TrackArcLut {
  samples: ArcSample[];
  totalLength: number;
}

/**
 * Build a dense arc-length lookup table across all Bezier segments.
 * Uses adaptive subdivision so long sweeping curves remain ultra-smooth.
 */
export function buildArcLengthLut(
  nodes: AnchorNode[],
  closed: boolean,
  minSubdivisionsPerSeg = 36
): TrackArcLut {
  const segs = getTrackSegments(nodes, closed);
  if (segs.length === 0) {
    if (nodes.length === 1) {
      return {
        samples: [{ x: nodes[0].x, y: nodes[0].y, s: 0 }],
        totalLength: 0,
      };
    }
    return { samples: [], totalLength: 0 };
  }

  const samples: ArcSample[] = [{ x: segs[0].p0.x, y: segs[0].p0.y, s: 0 }];
  let cumulative = 0;

  for (const seg of segs) {
    const isStraight =
      Math.hypot(seg.p1.x - seg.p0.x, seg.p1.y - seg.p0.y) < 1e-4 &&
      Math.hypot(seg.p2.x - seg.p3.x, seg.p2.y - seg.p3.y) < 1e-4;

    if (isStraight) {
      const segLen = dist(seg.p0, seg.p3);
      if (segLen > 1e-6) {
        cumulative += segLen;
        samples.push({ x: seg.p3.x, y: seg.p3.y, s: cumulative });
      }
      continue;
    }

    const chord = dist(seg.p0, seg.p3);
    const controlPoly =
      dist(seg.p0, seg.p1) + dist(seg.p1, seg.p2) + dist(seg.p2, seg.p3);
    const approxLen = (chord + controlPoly) * 0.5;
    const steps = clamp(Math.ceil(approxLen / 3.5), minSubdivisionsPerSeg, 140);

    let prev = seg.p0;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const pt = evalCubic(seg.p0, seg.p1, seg.p2, seg.p3, t);
      const d = dist(prev, pt);
      if (d > 1e-6 || k === steps) {
        cumulative += d;
        samples.push({ x: pt.x, y: pt.y, s: cumulative });
        prev = pt;
      }
    }
  }

  return { samples, totalLength: cumulative };
}

/**
 * Evaluate a position at exact arc-length distance `s` using binary search on LUT.
 */
export function sampleLutAt(lut: TrackArcLut, s: number): Vec2 {
  const { samples, totalLength } = lut;
  if (samples.length === 0) return { x: 0, y: 0 };
  if (samples.length === 1 || totalLength < 1e-9 || s <= 0) {
    return { x: samples[0].x, y: samples[0].y };
  }
  if (s >= totalLength) {
    const last = samples[samples.length - 1];
    return { x: last.x, y: last.y };
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = b.s - a.s;
  const t = span > 1e-9 ? (s - a.s) / span : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

/**
 * Uniformly sample the track in WORLD coordinates according to sampling config.
 */
export function sampleTrackWorld(
  nodes: AnchorNode[],
  closed: boolean,
  config: SamplingConfig
): { points: Vec2[]; totalLength: number; renderPolyline: Vec2[] } {
  const effectiveClosed = closed && nodes.length >= 3;
  const lut = buildArcLengthLut(nodes, effectiveClosed);
  const renderPolyline = lut.samples.map((p) => ({ x: p.x, y: p.y }));

  if (nodes.length === 0) {
    return { points: [], totalLength: 0, renderPolyline: [] };
  }
  if (nodes.length === 1 || lut.totalLength < 1e-5) {
    return {
      points: [{ x: nodes[0].x, y: nodes[0].y }],
      totalLength: lut.totalLength,
      renderPolyline,
    };
  }

  const totalLength = lut.totalLength;
  let count: number;

  if (config.mode === 'step') {
    const step = clamp(config.stepMeters, 1, 500);
    count = clamp(Math.round(totalLength / step), effectiveClosed ? 12 : 2, 2000);
  } else {
    count = clamp(Math.round(config.targetCount), effectiveClosed ? 12 : 2, 2000);
  }

  const points: Vec2[] = [];

  if (effectiveClosed) {
    const actualStep = totalLength / count;
    for (let i = 0; i < count; i++) {
      points.push(i === 0 ? { x: nodes[0].x, y: nodes[0].y } : sampleLutAt(lut, i * actualStep));
    }
    if (config.addClosingPoint) {
      points.push({ x: nodes[0].x, y: nodes[0].y });
    }
  } else {
    const denom = Math.max(count - 1, 1);
    for (let i = 0; i < count; i++) {
      if (i === 0) {
        points.push({ x: nodes[0].x, y: nodes[0].y });
      } else if (i === count - 1) {
        const last = nodes[nodes.length - 1];
        points.push({ x: last.x, y: last.y });
      } else {
        points.push(sampleLutAt(lut, (i / denom) * totalLength));
      }
    }
  }

  return { points, totalLength, renderPolyline };
}

/**
 * Convert world points to strictly relative, 2-decimal rounded export coordinates.
 * Guarantees points[0] is ALWAYS { x: 0, y: 0 }.
 */
export function rebaseAndRoundPoints(
  worldPoints: Vec2[],
  isClosedWithClosingPoint: boolean
): Vec2[] {
  if (worldPoints.length === 0) return [];
  const origin = worldPoints[0];
  const result = worldPoints.map((pt, idx) => {
    if (idx === 0) return { x: 0, y: 0 };
    if (isClosedWithClosingPoint && idx === worldPoints.length - 1) {
      return { x: 0, y: 0 };
    }
    return {
      x: round2(pt.x - origin.x),
      y: round2(pt.y - origin.y),
    };
  });
  return result;
}

/**
 * Rebase anchor nodes so node[0] sits at exact (0, 0).
 * Returns shifted nodes and the delta applied (-oldX0, -oldY0).
 */
export function rebaseNodesToOrigin(nodes: AnchorNode[]): {
  nodes: AnchorNode[];
  delta: Vec2;
} {
  if (nodes.length === 0) {
    return { nodes: [], delta: { x: 0, y: 0 } };
  }
  const dx = -nodes[0].x;
  const dy = -nodes[0].y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) {
    return { nodes, delta: { x: 0, y: 0 } };
  }
  return {
    delta: { x: dx, y: dy },
    nodes: nodes.map((n, idx) => ({
      ...n,
      x: idx === 0 ? 0 : n.x + dx,
      y: idx === 0 ? 0 : n.y + dy,
    })),
  };
}

/**
 * Compute smooth centripetal-inspired Catmull-Rom Bezier handles for a single node
 * given its prev and next neighbor positions.
 */
export function computeSmoothHandlesForVertex(
  prev: Vec2 | null,
  curr: Vec2,
  next: Vec2 | null,
  tension = 0.34
): { handleIn: Vec2; handleOut: Vec2 } {
  if (!prev && !next) {
    return { handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } };
  }
  if (!prev && next) {
    const d = sub(next, curr);
    return {
      handleIn: { x: 0, y: 0 },
      handleOut: scale(d, tension * 0.65),
    };
  }
  if (prev && !next) {
    const d = sub(prev, curr);
    return {
      handleIn: scale(d, tension * 0.65),
      handleOut: { x: 0, y: 0 },
    };
  }

  const pPrev = prev!;
  const pNext = next!;
  const dIn = dist(pPrev, curr);
  const dOut = dist(curr, pNext);
  if (dIn < 1e-6 || dOut < 1e-6) {
    return { handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } };
  }

  // Chord-weighted tangent avoids overshoots on unequal segment lengths (centripetal feel)
  const vIn = scale(sub(curr, pPrev), 1 / dIn);
  const vOut = scale(sub(pNext, curr), 1 / dOut);
  let tangent = add(vIn, vOut);
  const tLen = len(tangent);
  if (tLen < 1e-6) {
    tangent = sub(pNext, pPrev);
    const altLen = len(tangent);
    if (altLen < 1e-6) {
      return { handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } };
    }
    tangent = scale(tangent, 1 / altLen);
  } else {
    tangent = scale(tangent, 1 / tLen);
  }

  // Clamp handle lengths relative to adjacent segments to prevent loops/cusps
  const maxIn = Math.min(dIn * tension, dOut * 0.6);
  const maxOut = Math.min(dOut * tension, dIn * 0.6);
  const hInLen = Math.min(dIn * tension, Math.max(maxIn, dIn * tension * 0.45));
  const hOutLen = Math.min(dOut * tension, Math.max(maxOut, dOut * tension * 0.45));

  return {
    handleIn: scale(tangent, -hInLen),
    handleOut: scale(tangent, hOutLen),
  };
}

/**
 * Convert a list of 2D waypoints into smooth cubic Bezier AnchorNodes
 * using chord-weighted Catmull-Rom tangent estimation.
 */
export function catmullRomToBezierNodes(
  points: Vec2[],
  closed: boolean,
  tension = 0.34
): AnchorNode[] {
  const n = points.length;
  if (n === 0) return [];
  const effectiveClosed = closed && n >= 3;

  return points.map((pt, i) => {
    const prev = effectiveClosed
      ? points[(i - 1 + n) % n]
      : i > 0
        ? points[i - 1]
        : null;
    const next = effectiveClosed
      ? points[(i + 1) % n]
      : i < n - 1
        ? points[i + 1]
        : null;
    const { handleIn, handleOut } = computeSmoothHandlesForVertex(prev, pt, next, tension);
    return {
      id: createNodeId(),
      x: pt.x,
      y: pt.y,
      handleIn,
      handleOut,
      mode: 'smooth',
    };
  });
}

/**
 * Convert sharp polygon waypoints directly to corner AnchorNodes.
 */
export function polylineToCornerNodes(points: Vec2[]): AnchorNode[] {
  return points.map((pt) => ({
    id: createNodeId(),
    x: pt.x,
    y: pt.y,
    handleIn: { x: 0, y: 0 },
    handleOut: { x: 0, y: 0 },
    mode: 'corner',
  }));
}

/**
 * Insert a new anchor node on segment `segIndex` at parameter `t` using De Casteljau split,
 * preserving the exact Bezier curve shape.
 */
export function insertNodeOnSegment(
  nodes: AnchorNode[],
  closed: boolean,
  segIndex: number,
  t: number
): { nodes: AnchorNode[]; insertedId: string } {
  const segs = getTrackSegments(nodes, closed);
  const seg = segs[segIndex];
  if (!seg) return { nodes, insertedId: '' };

  const clampedT = clamp(t, 0.02, 0.98);
  const { left, right } = splitCubicAt(seg.p0, seg.p1, seg.p2, seg.p3, clampedT);

  const nextNodes = nodes.map((n) => ({
    ...n,
    handleIn: { ...n.handleIn },
    handleOut: { ...n.handleOut },
  }));

  const startNode = nextNodes[seg.startIndex];
  const endNode = nextNodes[seg.endIndex];

  startNode.handleOut = sub(left[1], left[0]);
  endNode.handleIn = sub(right[2], right[3]);

  const insertedId = createNodeId();
  const hIn = sub(left[2], left[3]);
  const hOut = sub(right[1], right[0]);
  const isCorner = len(hIn) < 1e-3 && len(hOut) < 1e-3;

  const newNode: AnchorNode = {
    id: insertedId,
    x: left[3].x,
    y: left[3].y,
    handleIn: hIn,
    handleOut: hOut,
    mode: isCorner ? 'corner' : 'smooth',
  };

  // Insert after startIndex (if closing segment, append to end)
  const insertAt = seg.startIndex + 1;
  nextNodes.splice(insertAt, 0, newNode);

  return { nodes: nextNodes, insertedId };
}

/**
 * Reverse track direction while preserving node[0] as Start/Finish (0, 0) for closed tracks,
 * or reversing end-to-end and rebasing to (0, 0) for open tracks.
 */
export function reverseTrackNodes(nodes: AnchorNode[], closed: boolean): AnchorNode[] {
  if (nodes.length < 2) return nodes;

  if (closed && nodes.length >= 3) {
    // Keep node[0] as Start/Finish at (0,0), reverse remaining order, swap in/out handles
    const first = nodes[0];
    const rest = nodes.slice(1).reverse();
    return [first, ...rest].map((n) => ({
      ...n,
      handleIn: { ...n.handleOut },
      handleOut: { ...n.handleIn },
    }));
  }

  const reversed = [...nodes].reverse().map((n) => ({
    ...n,
    handleIn: { ...n.handleOut },
    handleOut: { ...n.handleIn },
  }));
  return rebaseNodesToOrigin(reversed).nodes;
}

/**
 * Rotate a closed loop so `newStartIndex` becomes node[0] at exact (0, 0).
 */
export function setStartNode(
  nodes: AnchorNode[],
  newStartIndex: number
): { nodes: AnchorNode[]; delta: Vec2 } {
  if (newStartIndex <= 0 || newStartIndex >= nodes.length) {
    return rebaseNodesToOrigin(nodes);
  }
  const rotated = [...nodes.slice(newStartIndex), ...nodes.slice(0, newStartIndex)];
  return rebaseNodesToOrigin(rotated);
}

/**
 * Scale entire track uniformly around node[0] (0,0) so total arc length matches `targetLength`.
 */
export function scaleTrackToLength(
  nodes: AnchorNode[],
  closed: boolean,
  targetLength: number
): AnchorNode[] {
  if (nodes.length < 2 || targetLength <= 10) return nodes;
  const lut = buildArcLengthLut(nodes, closed && nodes.length >= 3);
  if (lut.totalLength < 1e-3) return nodes;
  const factor = targetLength / lut.totalLength;
  const origin = { x: nodes[0].x, y: nodes[0].y };
  return nodes.map((n, idx) => ({
    ...n,
    x: idx === 0 ? origin.x : origin.x + (n.x - origin.x) * factor,
    y: idx === 0 ? origin.y : origin.y + (n.y - origin.y) * factor,
    handleIn: scale(n.handleIn, factor),
    handleOut: scale(n.handleOut, factor),
  }));
}

export interface ClosestCurveHit {
  segIndex: number;
  t: number;
  point: Vec2;
  distance: number;
}

/**
 * Find the closest point on the track spline to `worldPt` (coarse search + golden/binary refine).
 */
export function findClosestPointOnTrack(
  nodes: AnchorNode[],
  closed: boolean,
  worldPt: Vec2
): ClosestCurveHit | null {
  const segs = getTrackSegments(nodes, closed);
  if (segs.length === 0) return null;

  let bestSeg = 0;
  let bestT = 0;
  let bestDistSq = Infinity;
  let bestPt: Vec2 = segs[0].p0;

  const coarseSteps = 28;
  for (const seg of segs) {
    for (let i = 0; i <= coarseSteps; i++) {
      const t = i / coarseSteps;
      const pt = evalCubic(seg.p0, seg.p1, seg.p2, seg.p3, t);
      const dx = pt.x - worldPt.x;
      const dy = pt.y - worldPt.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSeg = seg.segIndex;
        bestT = t;
        bestPt = pt;
      }
    }
  }

  // Local refinement on winning segment
  const seg = segs[bestSeg];
  let step = 1 / coarseSteps;
  for (let iter = 0; iter < 10; iter++) {
    step *= 0.5;
    for (const candidateT of [clamp(bestT - step, 0, 1), clamp(bestT + step, 0, 1)]) {
      const pt = evalCubic(seg.p0, seg.p1, seg.p2, seg.p3, candidateT);
      const dx = pt.x - worldPt.x;
      const dy = pt.y - worldPt.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestT = candidateT;
        bestPt = pt;
      }
    }
  }

  return {
    segIndex: bestSeg,
    t: bestT,
    point: bestPt,
    distance: Math.sqrt(bestDistSq),
  };
}
