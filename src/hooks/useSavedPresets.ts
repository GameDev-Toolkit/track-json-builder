import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { STORAGE_KEYS, readJson, writeJson } from '../lib/storage';
import { cloneNodes, sanitizeMetadata, sanitizeNodes } from '../math/document';
import type { AnchorNode, TrackMetadata } from '../types/track';

/**
 * Tracks the user explicitly keeps for later.
 *
 * Everything needed to restore a document — geometry, loop flag and metadata —
 * lives in `localStorage`; the app never ships built-in circuits.
 */

const MAX_PRESETS = 50;

export interface SavedPreset {
  id: string;
  name: string;
  /** Primary discipline tag, rendered as the subtitle in the presets list. */
  discipline: string;
  nodeCount: number;
  lengthMeters: number;
  closed: boolean;
  metadata: TrackMetadata;
  nodes: AnchorNode[];
  savedAt: number;
}

export interface SavePresetInput {
  metadata: TrackMetadata;
  nodes: readonly AnchorNode[];
  closed: boolean;
  lengthMeters: number;
}

export type SavePresetResult = 'created' | 'updated' | 'skipped' | 'storageFull';

export interface UseSavedPresetsResult {
  presets: SavedPreset[];
  savePreset: (input: SavePresetInput) => { result: SavePresetResult; name: string };
  deletePreset: (id: string) => void;
}

function createPresetId(): string {
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return `p_${random}`;
  return `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Rebuilds a preset from untrusted storage data.
 * Anything that no longer matches the current schema is dropped rather than
 * patched, so a corrupted entry can never poison the editor state.
 */
function readPreset(value: unknown): SavedPreset | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<SavedPreset>;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;

  const nodes = sanitizeNodes(raw.nodes);
  if (nodes.length === 0) return null;

  const metadata = sanitizeMetadata(raw.metadata, t('app.defaultTrackName'));
  return {
    id: raw.id,
    name: metadata.name,
    discipline: metadata.disciplines[0] ?? 'f1',
    nodeCount: nodes.length,
    lengthMeters: typeof raw.lengthMeters === 'number' ? raw.lengthMeters : 0,
    closed: raw.closed === true && nodes.length >= 3,
    metadata,
    nodes,
    savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : 0,
  };
}

function readPresets(): SavedPreset[] {
  const parsed = readJson(STORAGE_KEYS.savedPresets);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map(readPreset)
    .filter((preset): preset is SavedPreset => preset !== null)
    .sort((a, b) => b.savedAt - a.savedAt);
}

export function useSavedPresets(): UseSavedPresetsResult {
  const [presets, setPresets] = useState<SavedPreset[]>(readPresets);
  const presetsRef = useRef(presets);
  presetsRef.current = presets;

  useEffect(() => {
    writeJson(STORAGE_KEYS.savedPresets, presets);
  }, [presets]);

  const savePreset = useCallback((input: SavePresetInput) => {
    const name = input.metadata.name.trim() || t('app.defaultTrackName');
    if (input.nodes.length === 0) {
      return { result: 'skipped' as SavePresetResult, name };
    }

    const normalizedName = name.toLowerCase();
    const existing = presetsRef.current.find(
      (preset) => preset.name.trim().toLowerCase() === normalizedName
    );

    const preset: SavedPreset = {
      id: existing?.id ?? createPresetId(),
      name,
      discipline: input.metadata.disciplines[0] ?? 'f1',
      nodeCount: input.nodes.length,
      lengthMeters: input.lengthMeters,
      closed: input.closed,
      metadata: { ...input.metadata, disciplines: [...input.metadata.disciplines] },
      nodes: cloneNodes(input.nodes),
      savedAt: Date.now(),
    };

    const next = [preset, ...presetsRef.current.filter((entry) => entry.id !== preset.id)].slice(
      0,
      MAX_PRESETS
    );
    const write = writeJson(STORAGE_KEYS.savedPresets, next);
    setPresets(next);

    return {
      result: (write === 'ok'
        ? existing
          ? 'updated'
          : 'created'
        : 'storageFull') as SavePresetResult,
      name,
    };
  }, []);

  const deletePreset = useCallback((id: string) => {
    const next = presetsRef.current.filter((preset) => preset.id !== id);
    setPresets(next);
    writeJson(STORAGE_KEYS.savedPresets, next);
  }, []);

  return { presets, savePreset, deletePreset };
}
