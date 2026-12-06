import { describe, expect, it } from 'vitest';
import { DOCUMENT_LIMITS } from '../../config';
import {
  clampCoordinate,
  isTrackStatus,
  sanitizeDocument,
  sanitizeMetadata,
  sanitizeNode,
  sanitizeNodes,
} from '../document';
import { parseTrackJsonString } from '../serialization';

const FALLBACK = 'Untitled Circuit';

function node(overrides: Record<string, unknown> = {}) {
  return {
    id: 'n1',
    x: 10,
    y: 20,
    handleIn: { x: 0, y: 0 },
    handleOut: { x: 0, y: 0 },
    mode: 'smooth',
    ...overrides,
  };
}

describe('document guards', () => {
  it('clamps coordinates into the allowed range and rejects non-finite values', () => {
    expect(clampCoordinate(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampCoordinate(Number.NaN)).toBe(0);
    expect(clampCoordinate(DOCUMENT_LIMITS.maxCoordinateMeters + 5)).toBe(
      DOCUMENT_LIMITS.maxCoordinateMeters
    );
  });

  it('rebuilds nodes field by field and drops unknown properties', () => {
    const parsed = sanitizeNode({ ...node(), evil: '<script>' });
    expect(parsed).toMatchObject({ id: 'n1', x: 10, y: 20, mode: 'smooth' });
    expect(parsed && 'evil' in parsed).toBe(false);
  });

  it('rejects nodes with missing ids or broken handles', () => {
    expect(sanitizeNode(node({ id: '' }))).toBeNull();
    expect(sanitizeNode(node({ handleIn: { x: 1 } }))).toBeNull();
    expect(sanitizeNode(node({ x: Number.NaN }))).toBeNull();
    expect(sanitizeNode(null)).toBeNull();
  });

  it('falls back to a smooth handle mode when the value is unknown', () => {
    expect(sanitizeNode(node({ mode: 'spiral' }))?.mode).toBe('smooth');
  });

  it('caps the node list at the configured limit', () => {
    const nodes = Array.from({ length: DOCUMENT_LIMITS.maxNodes + 25 }, (_, index) =>
      node({ id: `n${index}` })
    );
    expect(sanitizeNodes(nodes)).toHaveLength(DOCUMENT_LIMITS.maxNodes);
  });

  it('normalises metadata and never returns an empty discipline list', () => {
    expect(sanitizeMetadata({ name: '  Spa  ', disciplines: [], status: 'active' }, FALLBACK)).toEqual({
      name: 'Spa',
      disciplines: ['f1'],
      status: 'active',
    });
    expect(sanitizeMetadata(null, FALLBACK)).toEqual({
      name: FALLBACK,
      disciplines: ['f1'],
      status: 'proposed',
    });
  });

  it('trims, lowercases and deduplicates discipline tags', () => {
    const meta = sanitizeMetadata(
      { name: 'Monza', disciplines: ['F1', 'f1', ' WEC ', 42], status: 'historic' },
      FALLBACK
    );
    expect(meta.disciplines).toEqual(['f1', 'wec']);
    expect(meta.status).toBe('historic');
  });

  it('enforces the configured discipline count', () => {
    const tags = Array.from({ length: DOCUMENT_LIMITS.maxDisciplines + 5 }, (_, i) => `d${i}`);
    expect(sanitizeMetadata({ name: 'X', disciplines: tags }, FALLBACK).disciplines).toHaveLength(
      DOCUMENT_LIMITS.maxDisciplines
    );
  });

  it('restores a document only when it contains usable nodes', () => {
    expect(sanitizeDocument(null, FALLBACK)).toBeNull();
    expect(sanitizeDocument({ nodes: [], closed: false }, FALLBACK)).toBeNull();
    expect(sanitizeDocument({ nodes: [node()], closed: true }, FALLBACK)).toMatchObject({
      closed: false, // a loop needs at least three nodes
      nodes: [{ id: 'n1' }],
    });
  });

  it('recognises only the supported track statuses', () => {
    expect(isTrackStatus('under_construction')).toBe(true);
    expect(isTrackStatus('cancelled')).toBe(false);
    expect(isTrackStatus(undefined)).toBe(false);
  });
});

describe('import hardening', () => {
  it('rejects payloads larger than the configured import budget', () => {
    const huge = 'x'.repeat(DOCUMENT_LIMITS.maxImportBytes + 1);
    const result = parseTrackJsonString(huge);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('MB');
  });

  it('rejects files with more points than the editor can handle', () => {
    const points = Array.from({ length: DOCUMENT_LIMITS.maxImportedPoints + 1 }, (_, index) => ({
      x: index,
      y: 0,
    }));
    const result = parseTrackJsonString(JSON.stringify({ name: 'Huge', points }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(String(DOCUMENT_LIMITS.maxImportedPoints));
  });

  it('rejects coordinates far outside the supported range', () => {
    const points = [
      { x: 0, y: 0 },
      { x: DOCUMENT_LIMITS.maxCoordinateMeters * 3, y: 0 },
    ];
    const result = parseTrackJsonString(JSON.stringify({ name: 'Far', points }));
    expect(result.ok).toBe(false);
  });

  it('truncates an over-long track name instead of rejecting the file', () => {
    const name = 'A'.repeat(DOCUMENT_LIMITS.maxNameLength + 40);
    const result = parseTrackJsonString(
      JSON.stringify({
        name,
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
        ],
      })
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.metadata.name).toHaveLength(DOCUMENT_LIMITS.maxNameLength);
  });
});
