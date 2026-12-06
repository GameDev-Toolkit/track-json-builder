import type { AnchorNode, TrackMetadata, Vec2 } from '../types/track';
import {
  catmullRomToBezierNodes,
  rebaseNodesToOrigin,
  scaleTrackToLength,
} from './bezier';

export interface TrackPreset {
  id: string;
  label: string;
  subtitle: string;
  metadata: TrackMetadata;
  closed: boolean;
  buildNodes: () => AnchorNode[];
}

function buildPresetFromWaypoints(
  waypoints: Vec2[],
  targetLengthMeters: number,
  tension = 0.32,
  closed = true
): AnchorNode[] {
  const nodes = catmullRomToBezierNodes(waypoints, closed, tension);
  const scaled = scaleTrackToLength(nodes, closed, targetLengthMeters);
  return rebaseNodesToOrigin(scaled).nodes;
}

/**
 * Default preloaded circuit: Albert Park Circuit (Melbourne, Australia) ~5,278 m.
 * Starts at (0, 0) heading NW (-x, +y) matching the prompt's coordinate example:
 * {"x": 0.0, "y": 0.0}, {"x": -16.17, "y": 16.59}
 */
const ALBERT_PARK_WAYPOINTS: Vec2[] = [
  { x: 0, y: 0 },          // Start / Finish straight heading NW
  { x: -165, y: 170 },     // Pit straight braking zone
  { x: -245, y: 252 },     // Turn 1 (Jones) entry
  { x: -215, y: 315 },     // Turn 1-2 chicane apex
  { x: -295, y: 375 },     // Turn 2 exit
  { x: -450, y: 580 },     // Fast straight toward Turn 3
  { x: -485, y: 690 },     // Turn 3 (heavy right-hander)
  { x: -375, y: 745 },     // Turn 4 (left-hander)
  { x: -345, y: 840 },     // Turn 5 (fast sweeping right)
  { x: -185, y: 920 },     // Run to Turn 6
  { x: 65, y: 895 },       // Turn 6 (fast chicane right)
  { x: 205, y: 945 },      // Turn 7 exit onto Lakeside Drive
  { x: 470, y: 845 },      // Sweeping Turn 8 (Lakeside curve)
  { x: 715, y: 645 },      // High-speed back curve
  { x: 895, y: 390 },      // Braking for Turns 9-10 fast chicane
  { x: 955, y: 290 },      // Turn 9 apex
  { x: 890, y: 195 },      // Turn 10 exit
  { x: 815, y: -35 },      // Straight toward Turn 11
  { x: 750, y: -235 },     // Turn 11 (Ascari-like right)
  { x: 560, y: -255 },     // Short chute to Turn 12
  { x: 465, y: -180 },     // Turn 12 (quick right)
  { x: 350, y: -265 },     // Turn 13 (slow right)
  { x: 255, y: -340 },     // Turn 14 entry
  { x: 145, y: -220 },     // Final corner exit straight
  { x: 85, y: -88 },       // Main straight approach back to (0, 0)
];

const MONZA_STYLE_WAYPOINTS: Vec2[] = [
  { x: 0, y: 0 },
  { x: 520, y: 0 },
  { x: 565, y: 35 },
  { x: 595, y: 0 },
  { x: 810, y: 45 },
  { x: 1020, y: 210 },
  { x: 1120, y: 420 },
  { x: 1050, y: 465 },
  { x: 1005, y: 520 },
  { x: 960, y: 720 },
  { x: 810, y: 810 },
  { x: 660, y: 745 },
  { x: 580, y: 570 },
  { x: 210, y: 420 },
  { x: 115, y: 470 },
  { x: 45, y: 430 },
  { x: -45, y: 470 },
  { x: -460, y: 465 },
  { x: -640, y: 365 },
  { x: -690, y: 185 },
  { x: -575, y: 35 },
  { x: -340, y: 0 },
];

const TECHNICAL_GP_WAYPOINTS: Vec2[] = [
  { x: 0, y: 0 },
  { x: 440, y: 0 },
  { x: 540, y: 70 },
  { x: 495, y: 165 },
  { x: 590, y: 270 },
  { x: 520, y: 465 },
  { x: 315, y: 520 },
  { x: 185, y: 390 },
  { x: 255, y: 275 },
  { x: 120, y: 215 },
  { x: -10, y: 355 },
  { x: -120, y: 515 },
  { x: -340, y: 530 },
  { x: -510, y: 405 },
  { x: -520, y: 210 },
  { x: -345, y: 175 },
  { x: -295, y: 295 },
  { x: -185, y: 280 },
  { x: -195, y: 115 },
  { x: -360, y: 25 },
  { x: -240, y: 0 },
];

const KARTING_WAYPOINTS: Vec2[] = [
  { x: 0, y: 0 },
  { x: 140, y: 0 },
  { x: 185, y: 45 },
  { x: 155, y: 115 },
  { x: 80, y: 105 },
  { x: 60, y: 55 },
  { x: 5, y: 65 },
  { x: 25, y: 140 },
  { x: 130, y: 185 },
  { x: 120, y: 250 },
  { x: 10, y: 260 },
  { x: -85, y: 215 },
  { x: -50, y: 145 },
  { x: -115, y: 120 },
  { x: -145, y: 180 },
  { x: -195, y: 135 },
  { x: -175, y: 35 },
  { x: -95, y: 0 },
];

export const TRACK_PRESETS: TrackPreset[] = [
  {
    id: 'albert-park',
    label: 'Albert Park Circuit',
    subtitle: 'F1 · ~5 278 м · Смешанная',
    metadata: {
      name: 'Albert Park Circuit',
      disciplines: ['f1'],
      status: 'active',
    },
    closed: true,
    buildNodes: () => buildPresetFromWaypoints(ALBERT_PARK_WAYPOINTS, 5278, 0.32, true),
  },
  {
    id: 'temple-of-speed',
    label: 'Autodromo Veloce',
    subtitle: 'F1 / WEC · ~5 793 м · Скоростная',
    metadata: {
      name: 'Autodromo Veloce',
      disciplines: ['f1', 'gt3', 'wec'],
      status: 'active',
    },
    closed: true,
    buildNodes: () => buildPresetFromWaypoints(MONZA_STYLE_WAYPOINTS, 5793, 0.3, true),
  },
  {
    id: 'technical-gp',
    label: 'Catalonia Technical GP',
    subtitle: 'MotoGP / F1 · ~4 657 м · Техничная',
    metadata: {
      name: 'Catalonia Technical GP',
      disciplines: ['f1', 'motogp'],
      status: 'active',
    },
    closed: true,
    buildNodes: () => buildPresetFromWaypoints(TECHNICAL_GP_WAYPOINTS, 4657, 0.32, true),
  },
  {
    id: 'karting-arena',
    label: 'Apex Karting Arena',
    subtitle: 'Karting · ~1 180 м · Компактная',
    metadata: {
      name: 'Apex Karting Arena',
      disciplines: ['karting', 'drift'],
      status: 'active',
    },
    closed: true,
    buildNodes: () => buildPresetFromWaypoints(KARTING_WAYPOINTS, 1180, 0.3, true),
  },
];
