import type {
  CanvasOverlayOptions,
  FreehandConfig,
  GeneratorConfig,
  SamplingConfig,
} from './types/track';

/**
 * Single source of truth for the hard limits the editor enforces.
 *
 * Every value that protects the app from hostile or accidentally huge input
 * lives here so the policy can be reviewed in one place instead of being
 * re-invented in each module.
 */
export const DOCUMENT_LIMITS = {
  /** Upper bound for editable anchor nodes kept in a single document. */
  maxNodes: 4_000,
  /** Upper bound for raw points accepted from an imported JSON file. */
  maxImportedPoints: 20_000,
  /** Track name length in characters. */
  maxNameLength: 120,
  /** Number of discipline tags kept per track. */
  maxDisciplines: 12,
  /** Length of a single discipline tag. */
  maxDisciplineLength: 32,
  /** Sanity bound for absolute coordinates, in meters (± 5 000 km). */
  maxCoordinateMeters: 5_000_000,
  /** Largest JSON file accepted from the file picker or a drag-and-drop. */
  maxImportBytes: 8 * 1024 * 1024,
  /** Largest payload accepted from the remote circuit catalog. */
  maxRemoteBytes: 8 * 1024 * 1024,
} as const;

/**
 * Durations that govern throttling and UI feedback.
 * Kept together so the perceived responsiveness can be tuned consistently.
 */
export const TIMING = {
  /** Debounce before the working document is mirrored into localStorage. */
  autosaveMs: 600,
  /** How long a toast stays on screen. */
  toastMs: 2_600,
  /** Throttle for the cursor/zoom heads-up display. */
  hudMs: 45,
  /** Throttle for pushing live drag geometry into React state. */
  liveSyncMs: 70,
  /** Delay before an object URL used for a download is released. */
  downloadUrlTtlMs: 1_000,
  /** Network budget for catalog and circuit requests. */
  requestTimeoutMs: 12_000,
} as const;

export const DEFAULT_SAMPLING: SamplingConfig = {
  mode: 'step',
  stepMeters: 20,
  targetCount: 300,
  addClosingPoint: true,
};

export const DEFAULT_OVERLAYS: CanvasOverlayOptions = {
  showSamplePoints: false,
  showDirectionArrows: true,
  showKerbs: true,
  showNodes: true,
  showGrid: true,
  trackWidthMeters: 14,
};

export const DEFAULT_FREEHAND: FreehandConfig = {
  rdpEpsilon: 14,
  chaikinIterations: 2,
  smoothHandles: true,
  autoClose: true,
};

export const DEFAULT_GENERATOR: GeneratorConfig = {
  turns: 14,
  complexity: 0.55,
  targetLength: 5_200,
  seed: 2_026,
  style: 'gp',
};

/** Canvas camera limits shared by the renderer and the wheel handler. */
export const CAMERA_LIMITS = {
  minZoom: 0.03,
  maxZoom: 30,
  /** Device pixel ratio is capped so huge retina canvases stay fast. */
  maxDevicePixelRatio: 2,
} as const;
