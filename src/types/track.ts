export interface Vec2 {
  x: number;
  y: number;
}

export type HandleMode = 'smooth' | 'symmetric' | 'corner';

export interface AnchorNode {
  id: string;
  x: number;
  y: number;
  /** Incoming cubic Bezier tangent relative to (x, y) */
  handleIn: Vec2;
  /** Outgoing cubic Bezier tangent relative to (x, y) */
  handleOut: Vec2;
  mode: HandleMode;
}

export type TrackStatus =
  | 'active'
  | 'historic'
  | 'proposed'
  | 'under_construction';

export const TRACK_STATUS_OPTIONS: { value: TrackStatus; label: string; badgeClass: string }[] = [
  { value: 'active', label: 'active — Действующая', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  { value: 'historic', label: 'historic — Историческая', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  { value: 'proposed', label: 'proposed — Проект', badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  { value: 'under_construction', label: 'under_construction — Строится', badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
];

export const DISCIPLINE_PRESETS = [
  'f1',
  'motogp',
  'wec',
  'indycar',
  'gt3',
  'drift',
  'karting',
] as const;

export interface TrackMetadata {
  name: string;
  disciplines: string[];
  status: TrackStatus;
}

export interface TrackJson {
  name: string;
  disciplines: string[];
  status: string;
  points: Vec2[];
}

export type SamplingMode = 'step' | 'count';

export interface SamplingConfig {
  mode: SamplingMode;
  /** Distance step between consecutive points in meters */
  stepMeters: number;
  /** Total number of sampled points along the loop/path (excluding optional duplicate closing point) */
  targetCount: number;
  /** Whether to append closing {"x": 0.0, "y": 0.0} when track is closed */
  addClosingPoint: boolean;
}

export type ToolMode = 'pen' | 'freehand' | 'edit';

export type LeftDrawerTab = 'pen' | 'freehand' | 'edit' | 'generator' | 'reference' | null;

export interface FreehandConfig {
  /** Ramer-Douglas-Peucker epsilon in meters */
  rdpEpsilon: number;
  /** Chaikin corner-cutting iterations (0-4) */
  chaikinIterations: number;
  /** Fit smooth Bezier handles after simplifying */
  smoothHandles: boolean;
  /** Automatically close if stroke ends close to start */
  autoClose: boolean;
}

export type GeneratorStyle = 'gp' | 'technical' | 'highspeed' | 'street';

export interface GeneratorConfig {
  turns: number;
  complexity: number;
  targetLength: number;
  seed: number;
  style: GeneratorStyle;
}

export interface ReferenceImage {
  src: string;
  name: string;
  /** Natural image pixel width */
  naturalWidth: number;
  /** Natural image pixel height */
  naturalHeight: number;
  /** Center position in world meters */
  x: number;
  y: number;
  /** Scale in meters per image pixel */
  metersPerPixel: number;
  /** Rotation in degrees (counter-clockwise positive in math space, displayed cleanly) */
  rotationDeg: number;
  /** Opacity 0..1 */
  opacity: number;
  visible: boolean;
  locked: boolean;
}

export interface CanvasOverlayOptions {
  showSamplePoints: boolean;
  showDirectionArrows: boolean;
  showKerbs: boolean;
  showNodes: boolean;
  showGrid: boolean;
  trackWidthMeters: number;
}

export interface CameraState {
  /** World X at viewport center (meters) */
  x: number;
  /** World Y at viewport center (meters) */
  y: number;
  /** Pixels per meter */
  zoom: number;
}

export interface TrackStats {
  lengthMeters: number;
  pointCount: number;
  nodeCount: number;
  widthMeters: number;
  heightMeters: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  hasSelfIntersection: boolean;
  intersectionPoints: Vec2[];
  sharpCorners: number;
  minRadiusMeters: number | null;
  closed: boolean;
}

export interface TrackDocument {
  nodes: AnchorNode[];
  closed: boolean;
  metadata: TrackMetadata;
}

export interface CalibrationState {
  active: boolean;
  pointA: Vec2 | null;
  pointB: Vec2 | null;
  knownMeters: number;
}
