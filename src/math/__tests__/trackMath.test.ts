import { describe, expect, it } from 'vitest';
import {
  buildArcLengthLut,
  catmullRomToBezierNodes,
  evalCubic,
  insertNodeOnSegment,
  reverseTrackNodes,
  sampleTrackWorld,
  scaleTrackToLength,
  setStartNode,
} from '../bezier';
import { generateProceduralTrack } from '../generator';
import {
  buildTrackJsonObject,
  formatTrackJson,
  importedPointsToNodes,
  parseTrackJsonString,
  toTrackSlug,
} from '../serialization';
import { chaikinSmooth, rdpSimplify } from '../smoothing';
import { computeTrackStats, findSelfIntersections } from '../telemetry';


const DEMO_NODES = () =>
  generateProceduralTrack({
    turns: 14,
    complexity: 0.55,
    targetLength: 5200,
    seed: 2026,
    style: 'gp',
  });

describe('track-json-builder math engine', () => {
  it('procedurally generated tracks start at (0,0), keep their length and do not self-intersect', () => {
    for (const seed of [11, 2026, 777]) {
      const nodes = generateProceduralTrack({
        turns: 14,
        complexity: 0.55,
        targetLength: 5200,
        seed,
        style: 'gp',
      });
      expect(nodes.length).toBeGreaterThan(5);
      expect(nodes[0].x).toBe(0);
      expect(nodes[0].y).toBe(0);

      const { points, totalLength, renderPolyline } = sampleTrackWorld(nodes, true, {
        mode: 'step',
        stepMeters: 15,
        targetCount: 300,
        addClosingPoint: true,
      });

      const hits = findSelfIntersections(renderPolyline, true);
      expect(hits, `Generated track #${seed} should not self-intersect`).toHaveLength(0);
      expect(totalLength).toBeGreaterThan(800);
      expect(points[0]).toEqual({ x: 0, y: 0 });
    }
  });

  it('always exports points[0] as {"x": 0.0, "y": 0.0} rounded to 2 decimals with valid JSON', () => {
    const rawWorld = [
      { x: 123.4567, y: -88.9123 },
      { x: 107.2867, y: -72.3223 },
      { x: 150.0, y: -50.0 },
      { x: 123.4567, y: -88.9123 },
    ];

    const obj = buildTrackJsonObject(
      { name: 'Albert Park Circuit', disciplines: ['f1'], status: 'active' },
      rawWorld,
      true
    );

    expect(obj.points[0]).toEqual({ x: 0, y: 0 });
    expect(obj.points[1]).toEqual({ x: -16.17, y: 16.59 });
    expect(obj.points[obj.points.length - 1]).toEqual({ x: 0, y: 0 });

    const serialized = formatTrackJson(obj);
    expect(serialized).toContain('{"x": 0.0, "y": 0.0}');
    expect(serialized).toContain('{"x": -16.17, "y": 16.59}');

    const reparsed = JSON.parse(serialized);
    expect(reparsed.name).toBe('Albert Park Circuit');
    expect(reparsed.disciplines).toEqual(['f1']);
    expect(reparsed.status).toBe('active');
    expect(reparsed.points[0]).toEqual({ x: 0, y: 0 });
  });

  it('respects addClosingPoint toggle for closed tracks', () => {
    const nodes = DEMO_NODES();
    const withClose = sampleTrackWorld(nodes, true, {
      mode: 'count',
      stepMeters: 10,
      targetCount: 120,
      addClosingPoint: true,
    });
    const withoutClose = sampleTrackWorld(nodes, true, {
      mode: 'count',
      stepMeters: 10,
      targetCount: 120,
      addClosingPoint: false,
    });

    expect(withClose.points).toHaveLength(121);
    expect(withClose.points[120]).toEqual({ x: 0, y: 0 });
    expect(withoutClose.points).toHaveLength(120);
    expect(
      Math.hypot(withoutClose.points[119].x, withoutClose.points[119].y)
    ).toBeGreaterThan(10);
  });

  it('De Casteljau node insertion preserves exact cubic Bezier curve geometry', () => {
    const nodes = catmullRomToBezierNodes(
      [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 250, y: 200 },
        { x: -40, y: 180 },
      ],
      true
    );
    const p0 = { x: nodes[0].x, y: nodes[0].y };
    const p1 = { x: nodes[0].x + nodes[0].handleOut.x, y: nodes[0].y + nodes[0].handleOut.y };
    const p2 = { x: nodes[1].x + nodes[1].handleIn.x, y: nodes[1].y + nodes[1].handleIn.y };
    const p3 = { x: nodes[1].x, y: nodes[1].y };
    const origMid = evalCubic(p0, p1, p2, p3, 0.4);
    const origLut = buildArcLengthLut(nodes, true);

    const { nodes: splitNodes, insertedId } = insertNodeOnSegment(nodes, true, 0, 0.4);
    expect(splitNodes).toHaveLength(5);
    const inserted = splitNodes.find((n) => n.id === insertedId)!;
    expect(inserted.x).toBeCloseTo(origMid.x, 4);
    expect(inserted.y).toBeCloseTo(origMid.y, 4);

    const splitLut = buildArcLengthLut(splitNodes, true);
    expect(splitLut.totalLength).toBeCloseTo(origLut.totalLength, 1);
  });

  it('reverses track and rotates start node while keeping node[0] at (0,0)', () => {
    const nodes = DEMO_NODES();
    const reversed = reverseTrackNodes(nodes, true);
    expect(reversed[0].x).toBe(0);
    expect(reversed[0].y).toBe(0);
    expect(reversed[1].id).toBe(nodes[nodes.length - 1].id);

    const { nodes: rotated } = setStartNode(nodes, 4);
    expect(rotated[0].x).toBe(0);
    expect(rotated[0].y).toBe(0);
    expect(rotated[0].id).toBe(nodes[4].id);
  });

  it('scales track accurately to requested target length', () => {
    const nodes = DEMO_NODES();
    const scaled = scaleTrackToLength(nodes, true, 6400);
    const lut = buildArcLengthLut(scaled, true);
    expect(Math.abs(lut.totalLength - 6400)).toBeLessThan(10);
  });

  it('RDP simplifies noisy collinear points and Chaikin smooths corners', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 25, y: 0.4 },
      { x: 50, y: -0.3 },
      { x: 75, y: 0.2 },
      { x: 100, y: 0 },
    ];
    const simplified = rdpSimplify(line, 1.0);
    expect(simplified).toHaveLength(2);

    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const smoothed = chaikinSmooth(square, 2, true);
    expect(smoothed).toHaveLength(16);
  });

  it('generates deterministic, non-self-intersecting procedural tracks across multiple seeds', () => {
    const seeds = [42, 108, 777, 2026, 9001];
    for (const seed of seeds) {
      const cfg = {
        turns: 14,
        complexity: 0.55,
        targetLength: 5200,
        seed,
        style: 'gp' as const,
      };
      const a = generateProceduralTrack(cfg);
      const b = generateProceduralTrack(cfg);
      expect(a[0].x).toBe(0);
      expect(a[0].y).toBe(0);
      expect(a.length).toBe(b.length);
      expect(a[3].x).toBeCloseTo(b[3].x, 6);

      const lut = buildArcLengthLut(a, true);
      expect(Math.abs(lut.totalLength - 5200)).toBeLessThan(20);

      const hits = findSelfIntersections(
        lut.samples.map((s) => ({ x: s.x, y: s.y })),
        true
      );
      expect(hits, `Seed ${seed} should avoid self-intersections`).toHaveLength(0);
    }
  });

  it('transliterates Latin and Cyrillic track names into clean filename slugs', () => {
    expect(toTrackSlug('Albert Park Circuit')).toBe('albert-park-circuit');
    expect(toTrackSlug('Сочи Автодром GP')).toBe('sochi-avtodrom-gp');
    expect(toTrackSlug('Нюрбургринг — Нордшляйфе')).toBe('nyurburgring-nordshlyayfe');
    expect(toTrackSlug('Circuit de Spa-Francorchamps')).toBe('circuit-de-spa-francorchamps');
    expect(toTrackSlug('   ')).toBe('custom-track');
  });

  it('roundtrips export -> parse -> import faithfully', () => {
    const nodes = DEMO_NODES();
    const { points, totalLength, renderPolyline } = sampleTrackWorld(nodes, true, {
      mode: 'step',
      stepMeters: 15,
      targetCount: 300,
      addClosingPoint: true,
    });
    const stats = computeTrackStats(points, renderPolyline, nodes.length, totalLength, true);
    expect(stats.lengthMeters).toBeGreaterThan(4000);

    const jsonStr = formatTrackJson(buildTrackJsonObject(
      { name: 'Demo GP', disciplines: ['f1'], status: 'active' },
      points,
      true
    ));
    const parsed = parseTrackJsonString(jsonStr);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.detectedClosed).toBe(true);
      expect(parsed.data.hasClosingPoint).toBe(true);
      expect(parsed.data.metadata.name).toBe('Demo GP');
      const reNodes = importedPointsToNodes(parsed.data.rawPoints, true, 'smooth', 1.5);
      expect(reNodes[0].x).toBe(0);
      expect(reNodes[0].y).toBe(0);
      const reLut = buildArcLengthLut(reNodes, true);
      expect(Math.abs(reLut.totalLength - totalLength)).toBeLessThan(60);
    }
  });
});
