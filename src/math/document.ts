import { DOCUMENT_LIMITS } from '../config';
import type {
  AnchorNode,
  HandleMode,
  TrackDocument,
  TrackMetadata,
  TrackStatus,
  Vec2,
} from '../types/track';

/**
 * Runtime guards and normalisers for documents that come from outside the
 * editor: `localStorage`, a dropped JSON file, or a remote circuit.
 *
 * TypeScript types vanish at runtime, so everything crossing a trust boundary
 * is treated as `unknown` and rebuilt field by field. Rebuilding (instead of
 * spreading the parsed object) also keeps unknown keys and prototype tricks out
 * of the React state tree.
 */

export const HANDLE_MODES: readonly HandleMode[] = ['smooth', 'symmetric', 'corner'];

export const TRACK_STATUSES: readonly TrackStatus[] = [
  'active',
  'historic',
  'proposed',
  'under_construction',
];

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isVec2(value: unknown): value is Vec2 {
  if (!value || typeof value !== 'object') return false;
  const vec = value as { x?: unknown; y?: unknown };
  return isFiniteNumber(vec.x) && isFiniteNumber(vec.y);
}

export function isHandleMode(value: unknown): value is HandleMode {
  return typeof value === 'string' && HANDLE_MODES.includes(value as HandleMode);
}

export function isTrackStatus(value: unknown): value is TrackStatus {
  return typeof value === 'string' && TRACK_STATUSES.includes(value as TrackStatus);
}

/** Clamps a coordinate into the sane range, mapping NaN/Infinity to 0. */
export function clampCoordinate(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const max = DOCUMENT_LIMITS.maxCoordinateMeters;
  return Math.min(Math.max(value, -max), max);
}

/** Trims a user supplied string and enforces the configured length cap. */
export function sanitizeLabel(
  value: string,
  maxLength: number = DOCUMENT_LIMITS.maxNameLength
): string {
  return value.trim().slice(0, maxLength);
}

/**
 * Normalises one anchor node.
 * Handles may legitimately be zero-length (corner nodes) but the anchors
 * themselves have to be finite numbers, otherwise the whole geometry fails.
 */
export function sanitizeNode(value: unknown): AnchorNode | null {
  if (!value || typeof value !== 'object') return null;
  const node = value as Partial<AnchorNode>;
  if (typeof node.id !== 'string' || node.id.length === 0) return null;
  if (!isFiniteNumber(node.x) || !isFiniteNumber(node.y)) return null;
  if (!isVec2(node.handleIn) || !isVec2(node.handleOut)) return null;

  return {
    id: node.id,
    x: clampCoordinate(node.x),
    y: clampCoordinate(node.y),
    handleIn: { x: clampCoordinate(node.handleIn.x), y: clampCoordinate(node.handleIn.y) },
    handleOut: { x: clampCoordinate(node.handleOut.x), y: clampCoordinate(node.handleOut.y) },
    mode: isHandleMode(node.mode) ? node.mode : 'smooth',
  };
}

/** Normalises a node list, dropping unusable entries and capping the length. */
export function sanitizeNodes(
  value: unknown,
  limit: number = DOCUMENT_LIMITS.maxNodes
): AnchorNode[] {
  if (!Array.isArray(value)) return [];
  const result: AnchorNode[] = [];
  for (const entry of value) {
    if (result.length >= limit) break;
    const node = sanitizeNode(entry);
    if (node) result.push(node);
  }
  return result;
}

/**
 * Normalises track metadata.
 * A missing or blank name falls back to `fallbackName`; the discipline list is
 * trimmed, deduplicated and capped, so a malicious file cannot flood the UI.
 */
export function sanitizeMetadata(value: unknown, fallbackName: string): TrackMetadata {
  const meta = (value ?? {}) as Partial<TrackMetadata>;

  const name =
    typeof meta.name === 'string' && meta.name.trim().length > 0
      ? sanitizeLabel(meta.name)
      : fallbackName;

  const disciplines: string[] = [];
  if (Array.isArray(meta.disciplines)) {
    for (const entry of meta.disciplines) {
      if (disciplines.length >= DOCUMENT_LIMITS.maxDisciplines) break;
      if (typeof entry !== 'string') continue;
      const tag = sanitizeLabel(entry, DOCUMENT_LIMITS.maxDisciplineLength).toLowerCase();
      if (tag && !disciplines.includes(tag)) disciplines.push(tag);
    }
  }

  return {
    name,
    disciplines: disciplines.length > 0 ? disciplines : ['f1'],
    status: isTrackStatus(meta.status) ? meta.status : 'proposed',
  };
}

/**
 * Normalises a whole document read back from storage.
 * Returns `null` when there is nothing worth restoring.
 */
export function sanitizeDocument(value: unknown, fallbackName: string): TrackDocument | null {
  if (!value || typeof value !== 'object') return null;
  const doc = value as Partial<TrackDocument>;
  const nodes = sanitizeNodes(doc.nodes);
  if (nodes.length === 0) return null;

  return {
    nodes,
    closed: doc.closed === true && nodes.length >= 3,
    metadata: sanitizeMetadata(doc.metadata, fallbackName),
  };
}

/** Deep copy of a node list — geometry objects are mutated in place while dragging. */
export function cloneNodes(nodes: readonly AnchorNode[]): AnchorNode[] {
  return nodes.map((node) => ({
    ...node,
    handleIn: { ...node.handleIn },
    handleOut: { ...node.handleOut },
  }));
}

export function cloneDocument(doc: TrackDocument): TrackDocument {
  return {
    nodes: cloneNodes(doc.nodes),
    closed: doc.closed,
    metadata: { ...doc.metadata, disciplines: [...doc.metadata.disciplines] },
  };
}
