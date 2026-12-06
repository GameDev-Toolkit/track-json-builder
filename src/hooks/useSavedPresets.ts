import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnchorNode, TrackMetadata } from '../types/track';

/**
 * A track the user decided to keep for later.
 * Everything needed to restore the document (geometry + metadata + loop flag)
 * lives in localStorage, so presets survive a reload and are never shipped
 * with the app.
 */
export interface SavedPreset {
  id: string;
  name: string;
  /** Primary discipline tag used for the small subtitle */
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
  nodes: AnchorNode[];
  closed: boolean;
  lengthMeters: number;
}

export type SavePresetResult = 'created' | 'updated' | 'skipped';

const STORAGE_KEY = 'tjb:saved-presets:v1';
const MAX_PRESETS = 50;

function cloneNode(node: AnchorNode): AnchorNode {
  return {
    ...node,
    handleIn: { ...node.handleIn },
    handleOut: { ...node.handleOut },
  };
}

function isValidPreset(value: unknown): value is SavedPreset {
  if (!value || typeof value !== 'object') return false;
  const preset = value as Partial<SavedPreset>;
  return (
    typeof preset.id === 'string' &&
    typeof preset.name === 'string' &&
    Array.isArray(preset.nodes) &&
    typeof preset.closed === 'boolean' &&
    Boolean(preset.metadata)
  );
}

function readPresets(): SavedPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidPreset).sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

function writePresets(presets: SavedPreset[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    /* storage disabled or full — presets stay in memory only */
  }
}

export interface UseSavedPresetsResult {
  presets: SavedPreset[];
  savePreset: (input: SavePresetInput) => { result: SavePresetResult; name: string };
  deletePreset: (id: string) => void;
}

export function useSavedPresets(): UseSavedPresetsResult {
  const [presets, setPresets] = useState<SavedPreset[]>(() => readPresets());
  const presetsRef = useRef(presets);
  presetsRef.current = presets;

  useEffect(() => {
    writePresets(presets);
  }, [presets]);

  const savePreset = useCallback((input: SavePresetInput) => {
    const name = input.metadata.name.trim() || 'Untitled Circuit';
    if (input.nodes.length === 0) {
      return { result: 'skipped' as SavePresetResult, name };
    }

    const normalized = name.toLowerCase();
    const existing = presetsRef.current.find((p) => p.name.trim().toLowerCase() === normalized);

    const preset: SavedPreset = {
      id: existing?.id ?? `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name,
      discipline: input.metadata.disciplines[0] ?? 'f1',
      nodeCount: input.nodes.length,
      lengthMeters: input.lengthMeters,
      closed: input.closed,
      metadata: {
        name,
        disciplines: [...input.metadata.disciplines],
        status: input.metadata.status,
      },
      nodes: input.nodes.map(cloneNode),
      savedAt: Date.now(),
    };

    setPresets((prev) => {
      const without = prev.filter((p) => p.id !== preset.id);
      return [preset, ...without].slice(0, MAX_PRESETS);
    });

    return {
      result: (existing ? 'updated' : 'created') as SavePresetResult,
      name,
    };
  }, []);

  const deletePreset = useCallback((id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  return { presets, savePreset, deletePreset };
}
