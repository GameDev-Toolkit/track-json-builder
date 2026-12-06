import { CAMERA_LIMITS } from '../config';
import { evalCubic, getTrackSegments } from '../math/bezier';
import { computeAdaptiveGridStep, dist, normalize, perp } from '../math/vector';
import type {
  AnchorNode,
  CalibrationState,
  CameraState,
  CanvasOverlayOptions,
  ReferenceImage,
  ToolMode,
  Vec2,
} from '../types/track';

export interface RenderHoverState {
  nodeId: string | null;
  handleType: 'in' | 'out' | null;
  segmentHit: {
    segIndex: number;
    t: number;
    point: Vec2;
  } | null;
  closeLoopSnap: boolean;
  cursorWorld: Vec2 | null;
  snappedWorld: Vec2 | null;
}

export interface PenPreviewState {
  isDraggingHandle: boolean;
  anchorWorld: Vec2 | null;
  handleOut: Vec2;
}

export interface CanvasRenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  camera: CameraState;
  nodes: AnchorNode[];
  closed: boolean;
  renderPolyline: Vec2[];
  sampledPoints: Vec2[];
  intersectionPoints: Vec2[];
  selectedNodeId: string | null;
  tool: ToolMode;
  snapToGrid: boolean;
  overlays: CanvasOverlayOptions;
  referenceImage: ReferenceImage | null;
  referenceImgEl: HTMLImageElement | null;
  isMovingReference: boolean;
  hover: RenderHoverState;
  freehandStroke: Vec2[] | null;
  freehandCloseSnap: boolean;
  penPreview: PenPreviewState;
  calibration: CalibrationState;
  isSpacePanning: boolean;
}

export function worldToScreen(
  world: Vec2,
  camera: CameraState,
  width: number,
  height: number
): Vec2 {
  return {
    x: width * 0.5 + (world.x - camera.x) * camera.zoom,
    y: height * 0.5 - (world.y - camera.y) * camera.zoom,
  };
}

export function screenToWorld(
  screen: Vec2,
  camera: CameraState,
  width: number,
  height: number
): Vec2 {
  return {
    x: camera.x + (screen.x - width * 0.5) / camera.zoom,
    y: camera.y - (screen.y - height * 0.5) / camera.zoom,
  };
}

export function fitCameraToBounds(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  width: number,
  height: number,
  paddingPx = 90
): CameraState {
  const spanX = Math.max(maxX - minX, 120);
  const spanY = Math.max(maxY - minY, 120);
  const availW = Math.max(width - paddingPx * 2, 160);
  const availH = Math.max(height - paddingPx * 2, 160);
  const zoom = Math.min(availW / spanX, availH / spanY);
  return {
    x: (minX + maxX) * 0.5,
    y: (minY + maxY) * 0.5,
    zoom: Math.min(Math.max(zoom, CAMERA_LIMITS.minZoom), CAMERA_LIMITS.maxZoom),
  };
}

function formatGridLabel(val: number): string {
  const rounded = Math.abs(val) < 1e-6 ? 0 : Math.round(val * 100) / 100;
  if (Math.abs(rounded) >= 1000 && rounded % 1000 === 0) {
    return `${rounded / 1000}km`;
  }
  return `${rounded}m`;
}

function drawGridAndAxes(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraState,
  showGrid: boolean
): void {
  const leftWorld = camera.x - (width * 0.5) / camera.zoom;
  const rightWorld = camera.x + (width * 0.5) / camera.zoom;
  const bottomWorld = camera.y - (height * 0.5) / camera.zoom;
  const topWorld = camera.y + (height * 0.5) / camera.zoom;

  const { majorStep, minorStep } = computeAdaptiveGridStep(camera.zoom);

  if (showGrid) {
    // Minor grid
    const minorPx = minorStep * camera.zoom;
    if (minorPx >= 8) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
      ctx.lineWidth = 1;

      const startX = Math.floor(leftWorld / minorStep) * minorStep;
      for (let x = startX; x <= rightWorld + minorStep * 0.5; x += minorStep) {
        const sx = Math.round(width * 0.5 + (x - camera.x) * camera.zoom) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, height);
      }
      const startY = Math.floor(bottomWorld / minorStep) * minorStep;
      for (let y = startY; y <= topWorld + minorStep * 0.5; y += minorStep) {
        const sy = Math.round(height * 0.5 - (y - camera.y) * camera.zoom) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(width, sy);
      }
      ctx.stroke();
    }

    // Major grid
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.115)';
    ctx.lineWidth = 1;

    const majorStartX = Math.floor(leftWorld / majorStep) * majorStep;
    for (let x = majorStartX; x <= rightWorld + majorStep * 0.5; x += majorStep) {
      if (Math.abs(x) < majorStep * 1e-4) continue;
      const sx = Math.round(width * 0.5 + (x - camera.x) * camera.zoom) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }

    const majorStartY = Math.floor(bottomWorld / majorStep) * majorStep;
    for (let y = majorStartY; y <= topWorld + majorStep * 0.5; y += majorStep) {
      if (Math.abs(y) < majorStep * 1e-4) continue;
      const sy = Math.round(height * 0.5 - (y - camera.y) * camera.zoom) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
  }

  // Origin X / Y axes at (0, 0)
  const origin = worldToScreen({ x: 0, y: 0 }, camera, width, height);

  if (origin.y >= -2 && origin.y <= height + 2) {
    const oy = Math.round(origin.y) + 0.5;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.42)';
    ctx.lineWidth = 1.25;
    ctx.moveTo(0, oy);
    ctx.lineTo(width, oy);
    ctx.stroke();

    // Subtle +X label at right edge
    ctx.fillStyle = 'rgba(251, 113, 133, 0.72)';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('+X', width - 12, oy - 4);
  }

  if (origin.x >= -2 && origin.x <= width + 2) {
    const ox = Math.round(origin.x) + 0.5;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.42)';
    ctx.lineWidth = 1.25;
    ctx.moveTo(ox, 0);
    ctx.lineTo(ox, height);
    ctx.stroke();

    // Subtle +Y label near top edge
    ctx.fillStyle = 'rgba(52, 211, 153, 0.72)';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('+Y', ox + 6, 10);
  }

  // Origin crosshair dot at (0, 0)
  if (origin.x >= -20 && origin.x <= width + 20 && origin.y >= -20 && origin.y <= height + 20) {
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 1;
    ctx.arc(origin.x, origin.y, 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Major axis coordinate tick labels (pinned nicely near axes or viewport edge)
  if (showGrid) {
    ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.46)';

    const labelY = Math.min(Math.max(origin.y + 4, 8), height - 20);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const majorStartX = Math.floor(leftWorld / majorStep) * majorStep;
    for (let x = majorStartX; x <= rightWorld + majorStep * 0.5; x += majorStep) {
      if (Math.abs(x) < majorStep * 1e-4) continue;
      const sx = width * 0.5 + (x - camera.x) * camera.zoom;
      if (sx < 36 || sx > width - 48) continue;
      ctx.fillText(formatGridLabel(x), sx + 4, labelY);
    }

    const labelX = Math.min(Math.max(origin.x + 6, 8), width - 54);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const majorStartY = Math.floor(bottomWorld / majorStep) * majorStep;
    for (let y = majorStartY; y <= topWorld + majorStep * 0.5; y += majorStep) {
      if (Math.abs(y) < majorStep * 1e-4) continue;
      const sy = height * 0.5 - (y - camera.y) * camera.zoom;
      if (sy < 24 || sy > height - 48) continue;
      ctx.fillText(formatGridLabel(y), labelX, sy - 3);
    }
  }
}

function drawReferenceOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraState,
  ref: ReferenceImage,
  imgEl: HTMLImageElement,
  highlightFrame: boolean
): void {
  if (!ref.visible || !imgEl.complete || imgEl.naturalWidth === 0) return;
  const center = worldToScreen({ x: ref.x, y: ref.y }, camera, width, height);
  const drawW = ref.naturalWidth * ref.metersPerPixel * camera.zoom;
  const drawH = ref.naturalHeight * ref.metersPerPixel * camera.zoom;

  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate((-ref.rotationDeg * Math.PI) / 180);
  ctx.globalAlpha = ref.opacity;
  ctx.drawImage(imgEl, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

  if (highlightFrame) {
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(-drawW * 0.5, -drawH * 0.5, drawW, drawH);
    ctx.setLineDash([]);

    // Center pivot crosshair
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(8, 0);
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 8);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Builds the screen-space outline once and reuses it for every track layer.
 *
 * The ribbon is painted five times (shadow, edge, asphalt, grip, centreline);
 * re-tracing the polyline for each layer meant five full passes of object
 * allocation per frame. A single `Path2D` keeps a steady 60 FPS on long tracks.
 */
function buildTrackPath(
  poly: Vec2[],
  closed: boolean,
  camera: CameraState,
  width: number,
  height: number
): Path2D | null {
  if (poly.length === 0) return null;
  const originX = width * 0.5 - camera.x * camera.zoom;
  const originY = height * 0.5 + camera.y * camera.zoom;
  const zoom = camera.zoom;

  const path = new Path2D();
  path.moveTo(originX + poly[0].x * zoom, originY - poly[0].y * zoom);
  for (let i = 1; i < poly.length; i++) {
    path.lineTo(originX + poly[i].x * zoom, originY - poly[i].y * zoom);
  }
  if (closed && poly.length >= 3) {
    path.closePath();
  }
  return path;
}

/**
 * Render alternating FIA-style red & white apex kerbs along high-curvature bends.
 */
function drawApexKerbs(
  ctx: CanvasRenderingContext2D,
  poly: Vec2[],
  closed: boolean,
  camera: CameraState,
  width: number,
  height: number,
  trackWidthPx: number
): void {
  if (poly.length < 10 || trackWidthPx < 7) return;
  const n = closed ? poly.length - 1 : poly.length;
  if (n < 8) return;

  const kerbPx = Math.max(trackWidthPx + Math.min(Math.max(trackWidthPx * 0.34, 3), 8), trackWidthPx + 3);
  const step = Math.max(1, Math.floor(n / 180));
  const win = Math.max(2, step * 3);

  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.lineWidth = kerbPx;

  const redSegments: [number, number][] = [];
  let inKerb = false;
  let segStart = 0;

  for (let i = 0; i < n; i += step) {
    if (!closed && (i < win || i + win >= n)) continue;
    const prev = poly[(i - win + n) % n];
    const curr = poly[i];
    const next = poly[(i + win) % n];
    const v1 = normalize({ x: curr.x - prev.x, y: curr.y - prev.y });
    const v2 = normalize({ x: next.x - curr.x, y: next.y - curr.y });
    const d1 = dist(prev, curr);
    const d2 = dist(curr, next);
    const turnAngle = Math.acos(Math.max(-1, Math.min(1, v1.x * v2.x + v1.y * v2.y)));
    const curvature = turnAngle / Math.max((d1 + d2) * 0.5, 1);

    if (curvature > 0.011) {
      if (!inKerb) {
        inKerb = true;
        segStart = i;
      }
    } else if (inKerb) {
      redSegments.push([segStart, i]);
      inKerb = false;
    }
  }
  if (inKerb) {
    redSegments.push([segStart, n - 1]);
  }

  const dashLen = Math.max(4, Math.min(10, trackWidthPx * 0.45));
  for (const [s, e] of redSegments) {
    if (e - s < step) continue;
    ctx.beginPath();
    const p0 = worldToScreen(poly[s % n], camera, width, height);
    ctx.moveTo(p0.x, p0.y);
    for (let k = s + 1; k <= e; k++) {
      const pk = worldToScreen(poly[k % n], camera, width, height);
      ctx.lineTo(pk.x, pk.y);
    }
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.8)';
    ctx.setLineDash([]);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(220, 38, 38, 0.88)';
    ctx.setLineDash([dashLen, dashLen]);
    ctx.stroke();
  }

  ctx.restore();
}

function drawDirectionChevrons(
  ctx: CanvasRenderingContext2D,
  poly: Vec2[],
  camera: CameraState,
  width: number,
  height: number,
  trackWidthPx: number
): void {
  if (poly.length < 3) return;
  const spacingPx = 115;
  let accum = spacingPx * 0.45;
  const arrowSize = Math.min(Math.max(trackWidthPx * 0.34, 4.2), 9.5);

  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
  ctx.lineWidth = Math.max(1.3, Math.min(2.1, arrowSize * 0.25));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const originX = width * 0.5 - camera.x * camera.zoom;
  const originY = height * 0.5 + camera.y * camera.zoom;
  const zoom = camera.zoom;

  let prevX = originX + poly[0].x * zoom;
  let prevY = originY - poly[0].y * zoom;
  const startX = prevX;
  const startY = prevY;

  ctx.beginPath();
  for (let i = 1; i < poly.length; i++) {
    const currX = originX + poly[i].x * zoom;
    const currY = originY - poly[i].y * zoom;
    const dx = currX - prevX;
    const dy = currY - prevY;
    const segPx = Math.hypot(dx, dy);
    if (segPx < 0.01) continue;

    let remaining = segPx;
    let offset = 0;
    while (accum + remaining >= spacingPx) {
      const needed = spacingPx - accum;
      offset += needed;
      const t = offset / segPx;
      const ax = prevX + dx * t;
      const ay = prevY + dy * t;

      // Skip right on top of Start/Finish badge
      if (Math.hypot(ax - startX, ay - startY) > 34) {
        if (ax >= -20 && ax <= width + 20 && ay >= -20 && ay <= height + 20) {
          const ux = dx / segPx;
          const uy = dy / segPx;
          const px = -uy;
          const py = ux;

          ctx.moveTo(ax - ux * arrowSize + px * arrowSize * 0.72, ay - uy * arrowSize + py * arrowSize * 0.72);
          ctx.lineTo(ax + ux * arrowSize * 0.45, ay + uy * arrowSize * 0.45);
          ctx.lineTo(ax - ux * arrowSize - px * arrowSize * 0.72, ay - uy * arrowSize - py * arrowSize * 0.72);
        }
      }

      remaining -= needed;
      accum = 0;
    }
    accum += remaining;
    prevX = currX;
    prevY = currY;
  }
  ctx.stroke();
  ctx.restore();
}

function drawStartFinishGate(
  ctx: CanvasRenderingContext2D,
  nodes: AnchorNode[],
  renderPolyline: Vec2[],
  camera: CameraState,
  width: number,
  height: number,
  trackWidthPx: number
): void {
  if (nodes.length === 0) return;
  const startWorld = { x: nodes[0].x, y: nodes[0].y };
  const sf = worldToScreen(startWorld, camera, width, height);

  // Determine forward direction in screen space
  let dirScreen: Vec2 = { x: 1, y: 0 };
  if (renderPolyline.length >= 2) {
    for (let i = 1; i < renderPolyline.length; i++) {
      const p = worldToScreen(renderPolyline[i], camera, width, height);
      const d = Math.hypot(p.x - sf.x, p.y - sf.y);
      if (d > 4) {
        dirScreen = { x: (p.x - sf.x) / d, y: (p.y - sf.y) / d };
        break;
      }
    }
  } else if (nodes.length >= 2) {
    const p = worldToScreen(nodes[1], camera, width, height);
    const d = Math.hypot(p.x - sf.x, p.y - sf.y);
    if (d > 1) dirScreen = { x: (p.x - sf.x) / d, y: (p.y - sf.y) / d };
  }

  const angle = Math.atan2(dirScreen.y, dirScreen.x);

  // Checkered strip perpendicular to track across the asphalt width
  if (nodes.length >= 2) {
    const stripW = Math.max(trackWidthPx * 1.15, 14);
    const rows = 2;
    const cols = Math.max(4, Math.min(10, Math.round(stripW / 3.8) * 2));
    const cellW = stripW / cols;
    const cellH = Math.max(2.6, Math.min(5, cellW * 0.85));

    ctx.save();
    ctx.translate(sf.x, sf.y);
    ctx.rotate(angle + Math.PI * 0.5);

    // Subtle dark backing border
    ctx.fillStyle = '#090d14';
    ctx.fillRect(-stripW * 0.5 - 1, -cellH * rows * 0.5 - 1, stripW + 2, cellH * rows + 2);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(
          -stripW * 0.5 + c * cellW,
          -cellH * rows * 0.5 + r * cellH,
          cellW + 0.15,
          cellH + 0.15
        );
      }
    }
    ctx.restore();

    // Forward direction launch arrow slightly ahead of Start/Finish line
    const arrowOffset = Math.max(16, cellH * 2 + 10);
    const ax = sf.x + dirScreen.x * arrowOffset;
    const ay = sf.y + dirScreen.y * arrowOffset;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-4, -5.5);
    ctx.lineTo(-1.5, 0);
    ctx.lineTo(-4, 5.5);
    ctx.closePath();
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // S/F Badge offset cleanly beside the track
  const normal = perp(dirScreen);
  const badgeDist = Math.max(trackWidthPx * 0.65 + 20, 28);
  const bx = sf.x + normal.x * badgeDist;
  const by = sf.y + normal.y * badgeDist;

  // Connecting thin tick
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
  ctx.lineWidth = 1;
  ctx.moveTo(sf.x, sf.y);
  ctx.lineTo(bx, by);
  ctx.stroke();

  const label = 'S/F (0,0)';
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  const textW = ctx.measureText(label).width;
  const pillW = textW + 18;
  const pillH = 19;
  const rx = bx - pillW * 0.5;
  const ry = by - pillH * 0.5;

  ctx.save();
  ctx.fillStyle = 'rgba(11, 16, 26, 0.92)';
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(rx, ry, pillW, pillH, 5);
  ctx.fill();
  ctx.stroke();

  // Emerald status dot
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(rx + 7, by, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#d1fae5';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rx + 13, by + 0.5);
  ctx.restore();
}

function drawNodesAndHandles(
  ctx: CanvasRenderingContext2D,
  params: CanvasRenderParams
): void {
  const { nodes, camera, width, height, selectedNodeId, hover, tool, overlays } = params;
  if (!overlays.showNodes || nodes.length === 0) return;

  const isInteractive = tool === 'edit' || tool === 'pen';
  const showAllSubtleHandles = tool === 'edit' || tool === 'pen';

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const isSelected = n.id === selectedNodeId;
    const isHovered = hover.nodeId === n.id;
    const isStart = i === 0;
    const ns = worldToScreen(n, camera, width, height);

    const hasIn = Math.hypot(n.handleIn.x, n.handleIn.y) > 1e-3;
    const hasOut = Math.hypot(n.handleOut.x, n.handleOut.y) > 1e-3;

    // Draw Bezier tangent handles
    const emphasizeHandles = isSelected || isHovered || (tool === 'pen' && i === nodes.length - 1);
    if (emphasizeHandles || (showAllSubtleHandles && nodes.length <= 60)) {
      const alpha = emphasizeHandles ? 0.92 : 0.24;
      const drawHandle = (h: Vec2, type: 'in' | 'out') => {
        const hs = worldToScreen({ x: n.x + h.x, y: n.y + h.y }, camera, width, height);
        const hHovered = isHovered && hover.handleType === type;

        ctx.beginPath();
        ctx.strokeStyle = hHovered
          ? '#7dd3fc'
          : emphasizeHandles
            ? 'rgba(56, 189, 248, 0.85)'
            : `rgba(56, 189, 248, ${alpha})`;
        ctx.lineWidth = emphasizeHandles ? 1.35 : 1;
        ctx.moveTo(ns.x, ns.y);
        ctx.lineTo(hs.x, hs.y);
        ctx.stroke();

        const r = hHovered ? 4.8 : emphasizeHandles ? 3.8 : 2.3;
        ctx.beginPath();
        ctx.arc(hs.x, hs.y, r, 0, Math.PI * 2);
        ctx.fillStyle = hHovered ? '#e0f2fe' : emphasizeHandles ? '#0b0e14' : 'rgba(56, 189, 248, 0.45)';
        ctx.fill();
        if (emphasizeHandles) {
          ctx.strokeStyle = hHovered ? '#38bdf8' : '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      };

      if (hasIn) drawHandle(n.handleIn, 'in');
      if (hasOut) drawHandle(n.handleOut, 'out');
    }

    // Draw anchor point itself
    if (ns.x < -24 || ns.x > width + 24 || ns.y < -24 || ns.y > height + 24) continue;

    // Outer glow ring for selected / hovered / close-loop snap target
    if (isStart && hover.closeLoopSnap) {
      ctx.beginPath();
      ctx.arc(ns.x, ns.y, 12, 0, Math.PI * 2);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fill();
      ctx.stroke();
    } else if (isSelected) {
      ctx.beginPath();
      ctx.arc(ns.x, ns.y, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    } else if (isHovered && hover.handleType === null) {
      ctx.beginPath();
      ctx.arc(ns.x, ns.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fill();
    }

    const size = isStart
      ? 5.5
      : isSelected
        ? 5.2
        : isHovered && hover.handleType === null
          ? 4.9
          : isInteractive
            ? 3.8
            : 2.6;

    ctx.beginPath();
    if (n.mode === 'corner') {
      // Crisp rotated diamond/square for sharp corners
      ctx.rect(ns.x - size, ns.y - size, size * 2, size * 2);
    } else {
      ctx.arc(ns.x, ns.y, size, 0, Math.PI * 2);
    }

    if (isStart) {
      ctx.fillStyle = '#10b981';
      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 1.8;
    } else if (isSelected) {
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#f0f9ff';
      ctx.lineWidth = 1.8;
    } else {
      ctx.fillStyle = isInteractive ? '#0f172a' : 'rgba(15, 23, 42, 0.7)';
      ctx.strokeStyle =
        isHovered && hover.handleType === null
          ? '#7dd3fc'
          : isInteractive
            ? 'rgba(226, 232, 240, 0.88)'
            : 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1.5;
    }
    ctx.fill();
    ctx.stroke();
  }
}

function drawPenRubberBand(
  ctx: CanvasRenderingContext2D,
  params: CanvasRenderParams
): void {
  const { tool, closed, nodes, hover, penPreview, camera, width, height, isSpacePanning } = params;
  if (tool !== 'pen' || closed || isSpacePanning) return;

  const targetWorld = hover.closeLoopSnap && nodes.length >= 3
    ? { x: nodes[0].x, y: nodes[0].y }
    : hover.snappedWorld ?? hover.cursorWorld;

  // Rubber-band curve from last node to cursor (when not currently pulling handles on the new node)
  if (nodes.length >= 1 && targetWorld && !penPreview.isDraggingHandle) {
    const last = nodes[nodes.length - 1];
    const p0 = { x: last.x, y: last.y };
    const p1 = { x: last.x + last.handleOut.x, y: last.y + last.handleOut.y };
    const p3 = targetWorld;
    const p2 =
      hover.closeLoopSnap && nodes.length >= 3
        ? { x: nodes[0].x + nodes[0].handleIn.x, y: nodes[0].y + nodes[0].handleIn.y }
        : p3;

    ctx.save();
    ctx.beginPath();
    const s0 = worldToScreen(p0, camera, width, height);
    ctx.moveTo(s0.x, s0.y);
    const steps = 28;
    for (let i = 1; i <= steps; i++) {
      const pt = evalCubic(p0, p1, p2, p3, i / steps);
      const sp = worldToScreen(pt, camera, width, height);
      ctx.lineTo(sp.x, sp.y);
    }
    ctx.strokeStyle = hover.closeLoopSnap
      ? 'rgba(16, 185, 129, 0.85)'
      : 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Segment length pill near midpoint
    const midPt = evalCubic(p0, p1, p2, p3, 0.5);
    const midScreen = worldToScreen(midPt, camera, width, height);
    const segDist = dist(p0, p3);
    if (segDist >= 2) {
      const text = hover.closeLoopSnap ? `Замкнуть · ${Math.round(segDist)} м` : `${Math.round(segDist)} м`;
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = 'rgba(11, 16, 26, 0.85)';
      ctx.beginPath();
      ctx.roundRect(midScreen.x - tw * 0.5 - 5, midScreen.y - 18, tw + 10, 16, 4);
      ctx.fill();
      ctx.fillStyle = hover.closeLoopSnap ? '#6ee7b7' : '#bae6fd';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, midScreen.x, midScreen.y - 10);
    }
    ctx.restore();
  }
}

function drawCalibrationOverlay(
  ctx: CanvasRenderingContext2D,
  calibration: CalibrationState,
  cursorWorld: Vec2 | null,
  camera: CameraState,
  width: number,
  height: number
): void {
  if (!calibration.active) return;
  const a = calibration.pointA;
  const b = calibration.pointB ?? cursorWorld;

  ctx.save();
  if (a && b) {
    const sa = worldToScreen(a, camera, width, height);
    const sb = worldToScreen(b, camera, width, height);
    ctx.beginPath();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.moveTo(sa.x, sa.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const currentDist = dist(a, b);
    const midX = (sa.x + sb.x) * 0.5;
    const midY = (sa.y + sb.y) * 0.5;
    const text = `Сейчас: ${currentDist.toFixed(1)} м`;
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(24, 18, 8, 0.92)';
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(midX - tw * 0.5 - 7, midY - 24, tw + 14, 20, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, midX, midY - 14);
  }

  for (const [pt, lbl] of [
    [calibration.pointA, 'A'],
    [calibration.pointB, 'B'],
  ] as const) {
    if (!pt) continue;
    const s = worldToScreen(pt, camera, width, height);
    ctx.beginPath();
    ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#0b0e14';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0b0e14';
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, s.x, s.y + 0.5);
  }
  ctx.restore();
}

/**
 * Main 60 FPS Canvas 2D render entrypoint.
 */
export function renderTrackCanvas(params: CanvasRenderParams): void {
  const {
    ctx,
    width,
    height,
    camera,
    nodes,
    closed,
    renderPolyline,
    sampledPoints,
    intersectionPoints,
    overlays,
    referenceImage,
    referenceImgEl,
    isMovingReference,
    hover,
    freehandStroke,
    freehandCloseSnap,
    snapToGrid,
    tool,
    calibration,
    isSpacePanning,
  } = params;

  // 1. Deep CAD void background
  ctx.fillStyle = '#0b0e14';
  ctx.fillRect(0, 0, width, height);

  // Subtle radial vignette glow centered on canvas for crisp depth
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.1,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  grad.addColorStop(0, 'rgba(30, 41, 59, 0.12)');
  grad.addColorStop(1, 'rgba(2, 6, 14, 0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 2. Reference map overlay (under grid so CAD measurements stay readable!)
  if (referenceImage && referenceImgEl) {
    drawReferenceOverlay(
      ctx,
      width,
      height,
      camera,
      referenceImage,
      referenceImgEl,
      isMovingReference && !referenceImage.locked
    );
  }

  // 3. Adaptive CAD metric grid & X/Y axes crossing at (0, 0)
  drawGridAndAxes(ctx, width, height, camera, overlays.showGrid);

  // 4. Track asphalt ribbon layers
  const effectiveClosed = closed && nodes.length >= 3;
  const trueWidthPx = overlays.trackWidthMeters * camera.zoom;
  const trackWidthPx = Math.max(trueWidthPx, 5.5);

  if (renderPolyline.length >= 2) {
    const trackPath = buildTrackPath(renderPolyline, effectiveClosed, camera, width, height);

    if (trackPath) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = effectiveClosed ? 'round' : 'butt';

      // 4a. Subtle runoff / ambient drop shadow
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.65)';
      ctx.lineWidth = trackWidthPx + Math.max(8, trackWidthPx * 0.65);
      ctx.stroke(trackPath);

      // 4b. FIA apex red/white kerbs (toggleable)
      if (overlays.showKerbs) {
        drawApexKerbs(ctx, renderPolyline, effectiveClosed, camera, width, height, trackWidthPx);
      }

      // 4c. Outer white/slate track limits edge
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
      ctx.lineWidth = trackWidthPx + Math.max(2, Math.min(3.4, trackWidthPx * 0.18));
      ctx.stroke(trackPath);

      // 4d. Main dark asphalt ribbon
      ctx.strokeStyle = '#2a3242';
      ctx.lineWidth = trackWidthPx;
      ctx.stroke(trackPath);

      // 4e. Subtle rubbered-in inner grip surface
      if (trackWidthPx >= 8) {
        ctx.strokeStyle = '#333d51';
        ctx.lineWidth = trackWidthPx * 0.62;
        ctx.stroke(trackPath);
      }

      // 4f. Crisp thin dashed centerline
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.58)';
      ctx.lineWidth = Math.max(1, Math.min(1.6, trackWidthPx * 0.08));
      ctx.setLineDash([7, 7]);
      ctx.stroke(trackPath);
      ctx.setLineDash([]);

      ctx.restore();
    }

    // 4g. Direction chevrons
    if (overlays.showDirectionArrows) {
      drawDirectionChevrons(ctx, renderPolyline, camera, width, height, trackWidthPx);
    }
  } else if (nodes.length >= 2) {
    // Fallback segment draw
    const segs = getTrackSegments(nodes, effectiveClosed);
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    for (const s of segs) {
      const a = worldToScreen(s.p0, camera, width, height);
      const b = worldToScreen(s.p3, camera, width, height);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Optional exported JSON sample point markers
  if (overlays.showSamplePoints && sampledPoints.length > 0) {
    ctx.save();
    const r = Math.max(1.8, Math.min(3.2, camera.zoom * 1.4 + 1.4));
    ctx.fillStyle = '#38bdf8';
    const originX = width * 0.5 - camera.x * camera.zoom;
    const originY = height * 0.5 + camera.y * camera.zoom;
    const zoom = camera.zoom;
    for (let i = 1; i < sampledPoints.length; i++) {
      const pt = sampledPoints[i];
      const sx = originX + pt.x * zoom;
      const sy = originY - pt.y * zoom;
      if (sx < -8 || sx > width + 8 || sy < -8 || sy > height + 8) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. Self-intersection warning markers
  if (intersectionPoints.length > 0) {
    ctx.save();
    for (const hit of intersectionPoints) {
      const hs = worldToScreen(hit, camera, width, height);
      ctx.beginPath();
      ctx.arc(hs.x, hs.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
      ctx.fill();
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#fecaca';
      ctx.font = '800 11px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', hs.x, hs.y + 0.5);
    }
    ctx.restore();
  }

  // 7. Start / Finish checkered gate at node[0] (0, 0)
  if (nodes.length >= 1) {
    drawStartFinishGate(ctx, nodes, renderPolyline, camera, width, height, trackWidthPx);
  }

  // 8. Hover-on-segment insert (+) preview indicator
  if (
    hover.segmentHit &&
    !hover.nodeId &&
    !isSpacePanning &&
    !calibration.active &&
    (tool === 'edit' || (tool === 'pen' && effectiveClosed))
  ) {
    const sp = worldToScreen(hover.segmentHit.point, camera, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(14, 165, 233, 0.9)';
    ctx.strokeStyle = '#f0f9ff';
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = '#0b0e14';
    ctx.lineWidth = 1.8;
    ctx.moveTo(sp.x - 3.5, sp.y);
    ctx.lineTo(sp.x + 3.5, sp.y);
    ctx.moveTo(sp.x, sp.y - 3.5);
    ctx.lineTo(sp.x, sp.y + 3.5);
    ctx.stroke();
    ctx.restore();
  }

  // 9. Pen tool rubber-band preview curve
  drawPenRubberBand(ctx, params);

  // 10. Bezier anchor nodes & tangent handles
  drawNodesAndHandles(ctx, params);

  // 11. Active freehand raw stroke preview
  if (freehandStroke && freehandStroke.length >= 2) {
    ctx.save();
    ctx.beginPath();
    const s0 = worldToScreen(freehandStroke[0], camera, width, height);
    ctx.moveTo(s0.x, s0.y);
    for (let i = 1; i < freehandStroke.length; i++) {
      const si = worldToScreen(freehandStroke[i], camera, width, height);
      ctx.lineTo(si.x, si.y);
    }
    if (freehandCloseSnap) {
      ctx.lineTo(s0.x, s0.y);
    }
    ctx.strokeStyle = freehandCloseSnap ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // Start snap circle
    ctx.beginPath();
    ctx.arc(s0.x, s0.y, freehandCloseSnap ? 12 : 6, 0, Math.PI * 2);
    ctx.fillStyle = freehandCloseSnap ? 'rgba(16, 185, 129, 0.28)' : 'rgba(56, 189, 248, 0.25)';
    ctx.strokeStyle = freehandCloseSnap ? '#10b981' : '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.fill();
    ctx.stroke();

    if (freehandCloseSnap) {
      const txt = 'Замкнуть';
      ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
      const tw = ctx.measureText(txt).width;
      ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
      ctx.beginPath();
      ctx.roundRect(s0.x - tw * 0.5 - 6, s0.y - 30, tw + 12, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#a7f3d0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, s0.x, s0.y - 21);
    }
    ctx.restore();
  }

  // 12. Snap-to-grid subtle reticle when active
  if (
    snapToGrid &&
    hover.snappedWorld &&
    !isSpacePanning &&
    !isMovingReference &&
    !calibration.active &&
    (tool === 'pen' || tool === 'edit')
  ) {
    const ss = worldToScreen(hover.snappedWorld, camera, width, height);
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ss.x - 6, ss.y);
    ctx.lineTo(ss.x + 6, ss.y);
    ctx.moveTo(ss.x, ss.y - 6);
    ctx.lineTo(ss.x, ss.y + 6);
    ctx.stroke();
    ctx.restore();
  }

  // 13. Scale calibration pins A-B
  drawCalibrationOverlay(ctx, calibration, hover.cursorWorld, camera, width, height);
}
