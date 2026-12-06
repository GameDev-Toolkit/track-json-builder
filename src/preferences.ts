import type { CanvasOverlayOptions, SamplingConfig } from './types/track';
import { DEFAULT_OVERLAYS, DEFAULT_SAMPLING } from './config';

/**
 * Revivers for the small editor preferences that are remembered between
 * sessions. Each one merges whatever is stored on top of the current defaults,
 * so adding a new switch later never invalidates an existing profile.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function toNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, min), max);
}

export function reviveOverlays(raw: unknown): CanvasOverlayOptions {
  if (!isRecord(raw)) return DEFAULT_OVERLAYS;
  return {
    showSamplePoints: toBool(raw.showSamplePoints, DEFAULT_OVERLAYS.showSamplePoints),
    showDirectionArrows: toBool(raw.showDirectionArrows, DEFAULT_OVERLAYS.showDirectionArrows),
    showKerbs: toBool(raw.showKerbs, DEFAULT_OVERLAYS.showKerbs),
    showNodes: toBool(raw.showNodes, DEFAULT_OVERLAYS.showNodes),
    showGrid: toBool(raw.showGrid, DEFAULT_OVERLAYS.showGrid),
    trackWidthMeters: toNumber(raw.trackWidthMeters, DEFAULT_OVERLAYS.trackWidthMeters, 3, 40),
  };
}

export function reviveSampling(raw: unknown): SamplingConfig {
  if (!isRecord(raw)) return DEFAULT_SAMPLING;
  return {
    mode: raw.mode === 'count' ? 'count' : 'step',
    stepMeters: toNumber(raw.stepMeters, DEFAULT_SAMPLING.stepMeters, 1, 200),
    targetCount: Math.round(toNumber(raw.targetCount, DEFAULT_SAMPLING.targetCount, 8, 5_000)),
    addClosingPoint: toBool(raw.addClosingPoint, DEFAULT_SAMPLING.addClosingPoint),
  };
}

export function reviveBoolean(raw: unknown): boolean | null {
  return typeof raw === 'boolean' ? raw : null;
}
