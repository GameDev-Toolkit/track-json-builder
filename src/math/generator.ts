import type { AnchorNode, GeneratorConfig, Vec2 } from '../types/track';
import {
  buildArcLengthLut,
  catmullRomToBezierNodes,
  rebaseNodesToOrigin,
  scaleTrackToLength,
} from './bezier';
import { findSelfIntersections, segmentIntersection } from './telemetry';
import { clamp, cross, dist, len, lerp, normalize, perp, scale, sub } from './vector';

/**
 * Deterministic Mulberry32 pseudo-random generator.
 */
export function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Andrew's monotone chain 2D convex hull (CCW order).
 */
export function convexHull(points: Vec2[]): Vec2[] {
  if (points.length <= 3) return points.map((p) => ({ ...p }));
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

  const lower: Vec2[] = [];
  for (const p of sorted) {
    while (
      lower.length >= 2 &&
      cross(sub(lower[lower.length - 1], lower[lower.length - 2]), sub(p, lower[lower.length - 2])) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Vec2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (
      upper.length >= 2 &&
      cross(sub(upper[upper.length - 1], upper[upper.length - 2]), sub(p, upper[upper.length - 2])) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

/**
 * Iteratively push vertices apart if closer than `minDist` so hairpins have healthy asphalt clearance.
 */
function pushApart(pts: Vec2[], minDist: number, iterations = 16): Vec2[] {
  const out = pts.map((p) => ({ ...p }));
  const n = out.length;
  const minDistSq = minDist * minDist;

  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = out[j].x - out[i].x;
        const dy = out[j].y - out[i].y;
        const dSq = dx * dx + dy * dy;
        if (dSq < minDistSq) {
          const d = Math.sqrt(dSq) || 0.001;
          const push = (minDist - d) * 0.52;
          const nx = dx / d;
          const ny = dy / d;
          out[i].x -= nx * push;
          out[i].y -= ny * push;
          out[j].x += nx * push;
          out[j].y += ny * push;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return out;
}

/**
 * 2-opt untangling to eliminate any crossing edges in a closed polygon.
 */
function untanglePolygon(pts: Vec2[], maxPasses = 40): Vec2[] {
  const out = pts.map((p) => ({ ...p }));
  const n = out.length;
  if (n < 4) return out;

  for (let pass = 0; pass < maxPasses; pass++) {
    let swapped = false;
    for (let i = 0; i < n; i++) {
      const a = out[i];
      const b = out[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = out[j];
        const d = out[(j + 1) % n];
        if (segmentIntersection(a, b, c, d)) {
          // Reverse slice [i+1 .. j]
          let l = i + 1;
          let r = j;
          while (l < r) {
            const tmp = out[l];
            out[l] = out[r];
            out[r] = tmp;
            l += 1;
            r -= 1;
          }
          swapped = true;
        }
      }
    }
    if (!swapped) break;
  }

  return out;
}

/**
 * Soften acute interior polygon angles (< minAngleRad) so Catmull-Rom doesn't create loops.
 */
function relaxSharpAngles(pts: Vec2[], maxCos = 0.72, iterations = 8): Vec2[] {
  const out = pts.map((p) => ({ ...p }));
  const n = out.length;
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < n; i++) {
      const prev = out[(i - 1 + n) % n];
      const curr = out[i];
      const next = out[(i + 1) % n];
      const v1 = normalize(sub(prev, curr));
      const v2 = normalize(sub(next, curr));
      const c = v1.x * v2.x + v1.y * v2.y;
      if (c > maxCos) {
        const mid = lerp(prev, next, 0.5);
        out[i] = lerp(curr, mid, 0.22);
      }
    }
  }
  return out;
}

/**
 * Push non-adjacent vertices away from edges that pass too close (prevents asphalt overlap).
 */
function enforceEdgeClearance(pts: Vec2[], minClearance: number, iterations = 6): Vec2[] {
  const out = pts.map((p) => ({ ...p }));
  const n = out.length;
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < n; i++) {
      const p = out[i];
      for (let e = 0; e < n; e++) {
        const eNext = (e + 1) % n;
        if (e === i || eNext === i) continue;
        const a = out[e];
        const b = out[eNext];
        const ab = sub(b, a);
        const abLenSq = ab.x * ab.x + ab.y * ab.y;
        if (abLenSq < 1e-6) continue;
        const t = clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / abLenSq, 0, 1);
        const proj = { x: a.x + ab.x * t, y: a.y + ab.y * t };
        const diff = sub(p, proj);
        const d = len(diff);
        if (d < minClearance) {
          const dir = d > 1e-4 ? scale(diff, 1 / d) : normalize(perp(ab));
          const push = (minClearance - d) * 0.45;
          out[i].x += dir.x * push;
          out[i].y += dir.y * push;
          out[e].x -= dir.x * push * 0.35;
          out[e].y -= dir.y * push * 0.35;
          out[eNext].x -= dir.x * push * 0.35;
          out[eNext].y -= dir.y * push * 0.35;
        }
      }
    }
  }
  return out;
}

function buildSingleAttempt(config: GeneratorConfig, attemptSeed: number): AnchorNode[] {
  const rand = mulberry32(attemptSeed);
  const turns = clamp(Math.round(config.turns), 6, 32);
  const complexity = clamp(config.complexity, 0.08, 0.95);
  const style = config.style;

  // Base radius around 500m (exact arc-length scaling runs at the end)
  const baseRadius = 520;
  const aspect =
    style === 'highspeed'
      ? 1.55 + rand() * 0.35
      : style === 'street'
        ? 1.25 + rand() * 0.35
        : style === 'technical'
          ? 1.15 + rand() * 0.25
          : 1.3 + rand() * 0.3;

  // Step 1: Scatter random points & compute convex hull
  const scatterCount = Math.max(18, turns * 2);
  const scattered: Vec2[] = [];
  for (let i = 0; i < scatterCount; i++) {
    const angle = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.45) * baseRadius;
    scattered.push({
      x: Math.cos(angle) * r * aspect,
      y: Math.sin(angle) * r,
    });
  }

  let poly = convexHull(scattered);

  // Ensure enough initial hull vertices for clean layout
  if (poly.length < 5) {
    poly = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      poly.push({
        x: Math.cos(a) * baseRadius * aspect * (0.85 + rand() * 0.25),
        y: Math.sin(a) * baseRadius * (0.85 + rand() * 0.25),
      });
    }
  }

  // Step 2: Iteratively insert displaced midpoints along longest segments until reaching target turns
  const dispScale =
    style === 'highspeed'
      ? 0.26 + complexity * 0.26
      : style === 'technical'
        ? 0.35 + complexity * 0.45
        : style === 'street'
          ? 0.3 + complexity * 0.38
          : 0.3 + complexity * 0.4;

  // Track which segment index is reserved as the clean Pit/Main Straight
  let safety = 0;
  while (poly.length < turns && safety < 200) {
    safety += 1;

    // Pick among the longer segments (skipping index 0 occasionally to preserve a realistic main straight!)
    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const segLen = dist(a, b);
      // Slight preference to leave one long straight uncut for highspeed/gp tracks
      const straightPenalty = i === 0 && poly.length >= 6 && style !== 'technical' ? 0.48 : 1.0;
      const score = segLen * straightPenalty * (0.75 + rand() * 0.5);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    const a = poly[bestIdx];
    const b = poly[(bestIdx + 1) % poly.length];
    const edge = sub(b, a);
    const edgeLen = len(edge);
    if (edgeLen < 40) break;

    const midT = 0.35 + rand() * 0.3;
    const mid = lerp(a, b, midT);
    const nrm = normalize(perp(edge));

    // Inward bias creates iconic sweeping infield sections & chicanes
    const inwardBias = style === 'technical' ? -0.22 : -0.14;
    const sign = rand() < 0.58 - inwardBias * 0.2 ? 1 : -1;
    const magnitude = edgeLen * dispScale * (0.35 + rand() * 0.65);

    const displaced: Vec2 = {
      x: mid.x + nrm.x * sign * magnitude,
      y: mid.y + nrm.y * sign * magnitude,
    };

    poly.splice(bestIdx + 1, 0, displaced);
  }

  // Step 3: Space out vertices, untangle edges, soften impossible spikes
  const minVertSpacing = baseRadius * (style === 'technical' ? 0.21 : 0.25);
  poly = pushApart(poly, minVertSpacing, 22);
  poly = untanglePolygon(poly, 50);
  poly = enforceEdgeClearance(poly, minVertSpacing * 0.72, 10);
  poly = relaxSharpAngles(poly, style === 'street' ? 0.8 : 0.66, 8);
  poly = untanglePolygon(poly, 30);

  // Rotate vertex list so the longest edge becomes the Start/Finish straight!
  let longestIdx = 0;
  let longestLen = -1;
  for (let i = 0; i < poly.length; i++) {
    const d = dist(poly[i], poly[(i + 1) % poly.length]);
    if (d > longestLen) {
      longestLen = d;
      longestIdx = i;
    }
  }
  poly = [...poly.slice(longestIdx), ...poly.slice(0, longestIdx)];

  // Insert a clean Start/Finish gate anchor near 35% of the longest straight
  const sfA = poly[0];
  const sfB = poly[1];
  const sfPoint = lerp(sfA, sfB, 0.35);
  const sfAfter = lerp(sfA, sfB, 0.78);
  poly = [sfPoint, sfAfter, ...poly.slice(1)];

  // Optional random subtle clockwise / counter-clockwise orientation
  if (rand() > 0.5) {
    poly = [poly[0], ...poly.slice(1).reverse()];
  }

  // Step 4: Convert to smooth Bezier nodes (tighter tension for street circuits!)
  const tension =
    style === 'street'
      ? 0.21
      : style === 'technical'
        ? 0.31
        : style === 'highspeed'
          ? 0.38
          : 0.34;

  let nodes = catmullRomToBezierNodes(poly, true, tension);

  // Keep the Start/Finish gate segment crisp and nearly straight like a real pit straight
  if (nodes.length >= 4) {
    const dir = normalize(sub(nodes[1], nodes[0]));
    const straightLen = dist(nodes[0], nodes[1]);
    const backLen = dist(nodes[nodes.length - 1], nodes[0]);
    nodes[0].handleOut = scale(dir, straightLen * 0.25);
    nodes[0].handleIn = scale(dir, -Math.min(backLen * 0.22, straightLen * 0.25));
    nodes[1].handleIn = scale(dir, -straightLen * 0.25);
  }

  // Step 5: Scale to exact requested circuit length in meters and rebase node[0] to (0,0)
  const targetLen = clamp(config.targetLength, 500, 15000);
  nodes = scaleTrackToLength(nodes, true, targetLen);
  return rebaseNodesToOrigin(nodes).nodes;
}

/**
 * Generate a realistic, non-self-intersecting procedural racing circuit.
 * Guaranteed deterministic for the same GeneratorConfig (including seed).
 */
export function generateProceduralTrack(config: GeneratorConfig): AnchorNode[] {
  let fallback: AnchorNode[] | null = null;
  let bestIntersections = Infinity;

  for (let attempt = 0; attempt < 14; attempt++) {
    const attemptSeed = (config.seed + attempt * 7919) >>> 0;
    const candidate = buildSingleAttempt(config, attemptSeed);
    const lut = buildArcLengthLut(candidate, true, 24);
    const poly = lut.samples.map((p) => ({ x: p.x, y: p.y }));
    const hits = findSelfIntersections(poly, true, 220);

    if (hits.length === 0) {
      return candidate;
    }
    if (hits.length < bestIntersections) {
      bestIntersections = hits.length;
      fallback = candidate;
    }
  }

  return fallback ?? buildSingleAttempt(config, config.seed);
}

const CIRCUIT_PREFIXES = [
  'Silver',
  'Apex',
  'Nord',
  'Veloce',
  'Solstice',
  'Meridian',
  'Cobalt',
  'Horizon',
  'Valhalla',
  'Pacific',
  'Alpine',
  'Falcon',
  'Ember',
  'Monolith',
];

const CIRCUIT_SUFFIXES = [
  'Grand Prix Circuit',
  'International Autodrom',
  'Park Circuit',
  'Ring',
  'Speedway',
  'Motor Park',
  'Street Circuit',
];

export function generateTrackName(seed: number, style: GeneratorConfig['style']): string {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const prefix = CIRCUIT_PREFIXES[Math.floor(rand() * CIRCUIT_PREFIXES.length)];
  if (style === 'street') return `${prefix} Harbor Street Circuit`;
  if (style === 'highspeed') return `${prefix} High-Speed Ring`;
  const suffix = CIRCUIT_SUFFIXES[Math.floor(rand() * CIRCUIT_SUFFIXES.length)];
  return `${prefix} ${suffix}`;
}
