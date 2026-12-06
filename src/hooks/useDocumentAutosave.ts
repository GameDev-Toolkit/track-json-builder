import { useEffect } from 'react';
import type { AnchorNode, TrackDocument, TrackMetadata, TrackStatus } from '../types/track';

/**
 * The working document is mirrored into localStorage so a reload (or a closed
 * tab) never loses what the user was drawing.
 */
const STORAGE_KEY = 'tjb:document:v1';
const SAVE_DEBOUNCE_MS = 600;

const VALID_STATUSES: TrackStatus[] = ['active', 'historic', 'proposed', 'under_construction'];

function isVec2(value: unknown): value is { x: number; y: number } {
  if (!value || typeof value !== 'object') return false;
  const vec = value as { x?: unknown; y?: unknown };
  return (
    typeof vec.x === 'number' && Number.isFinite(vec.x) &&
    typeof vec.y === 'number' && Number.isFinite(vec.y)
  );
}

function isValidNode(value: unknown): value is AnchorNode {
  if (!value || typeof value !== 'object') return false;
  const node = value as Partial<AnchorNode>;
  return (
    typeof node.id === 'string' &&
    typeof node.x === 'number' &&
    Number.isFinite(node.x) &&
    typeof node.y === 'number' &&
    Number.isFinite(node.y) &&
    isVec2(node.handleIn) &&
    isVec2(node.handleOut) &&
    (node.mode === 'smooth' || node.mode === 'symmetric' || node.mode === 'corner')
  );
}

function sanitizeMetadata(value: unknown): TrackMetadata | null {
  if (!value || typeof value !== 'object') return null;
  const meta = value as Partial<TrackMetadata>;
  if (typeof meta.name !== 'string') return null;
  const disciplines = Array.isArray(meta.disciplines)
    ? meta.disciplines.filter((tag): tag is string => typeof tag === 'string' && tag.length > 0)
    : ['f1'];
  const status = VALID_STATUSES.includes(meta.status as TrackStatus)
    ? (meta.status as TrackStatus)
    : 'proposed';
  return { name: meta.name, disciplines: disciplines.length > 0 ? disciplines : ['f1'], status };
}

/** Reads the last working document, or null when nothing usable is stored. */
export function loadStoredDocument(): TrackDocument | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const doc = parsed as Partial<TrackDocument>;
    const metadata = sanitizeMetadata(doc.metadata);
    const nodes = Array.isArray(doc.nodes) ? doc.nodes.filter(isValidNode) : null;
    if (!metadata || !nodes || nodes.length === 0) return null;
    return {
      nodes,
      closed: Boolean(doc.closed) && nodes.length >= 3,
      metadata,
    };
  } catch {
    return null;
  }
}

export function useDocumentAutosave(doc: TrackDocument): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      try {
        if (doc.nodes.length === 0) {
          window.localStorage.removeItem(STORAGE_KEY);
          return;
        }
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ nodes: doc.nodes, closed: doc.closed, metadata: doc.metadata })
        );
      } catch {
        /* storage full or disabled — autosave is best effort */
      }
    }, SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [doc]);
}
