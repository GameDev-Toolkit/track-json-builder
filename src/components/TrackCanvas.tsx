import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Crosshair,
  Maximize2,
  Minus,
  Plus,
  Upload,
} from 'lucide-react';
import {
  fitCameraToBounds,
  renderTrackCanvas,
  screenToWorld,
  worldToScreen,
  type PenPreviewState,
  type RenderHoverState,
} from '../canvas/renderer';
import {
  buildArcLengthLut,
  computeSmoothHandlesForVertex,
  findClosestPointOnTrack,
  insertNodeOnSegment,
  rebaseNodesToOrigin,
  sampleTrackWorld,
} from '../math/bezier';
import { processFreehandStroke } from '../math/smoothing';
import { findSelfIntersections } from '../math/telemetry';
import {
  clamp,
  computeAdaptiveGridStep,
  createNodeId,
  dist,
  len,
  normalize,
  scale,
  snapPoint,
  sub,
} from '../math/vector';
import { useI18n, t as globalT } from '../i18n';
import type {
  AnchorNode,
  CalibrationState,
  CameraState,
  CanvasOverlayOptions,
  FreehandConfig,
  ReferenceImage,
  SamplingConfig,
  ToolMode,
  Vec2,
} from '../types/track';

export interface TrackCanvasHandle {
  fitToTrack: (overrideNodes?: AnchorNode[], overrideClosed?: boolean) => void;
  zoomBy: (factor: number) => void;
  centerOnOrigin: () => void;
  getViewportMetrics: () => { width: number; height: number; camera: CameraState };
}

interface TrackCanvasProps {
  nodes: AnchorNode[];
  closed: boolean;
  renderPolyline: Vec2[];
  sampledPoints: Vec2[];
  intersectionPoints: Vec2[];
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
  tool: ToolMode;
  snapToGrid: boolean;
  overlays: CanvasOverlayOptions;
  sampling: SamplingConfig;
  freehandConfig: FreehandConfig;
  referenceImage: ReferenceImage | null;
  isMovingReference: boolean;
  onUpdateReferencePos: (x: number, y: number) => void;
  onShiftReference: (dx: number, dy: number) => void;
  calibration: CalibrationState;
  onCalibrationPoint: (worldPt: Vec2) => void;
  /** Atomic commit to Undo history */
  onCommitTrack: (nodes: AnchorNode[], closed: boolean, baselineNodes?: AnchorNode[], baselineClosed?: boolean) => void;
  /** Live throttled draft sync for stats/JSON during drag */
  onLiveNodesChange: (nodes: AnchorNode[]) => void;
  /** Store raw freehand stroke for post-draw slider live tuning */
  onFreehandStrokeComplete: (rawStroke: Vec2[], closed: boolean) => void;
  onDropJsonFile: (file: File) => void;
  onDropImageFile: (file: File, viewportMetersWidth: number, centerWorld: Vec2) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warn') => void;
  hasCustomDrawerOpen: boolean;
}

type DragAction =
  | { type: 'none' }
  | { type: 'pan'; startScreen: Vec2; startCam: CameraState }
  | { type: 'node'; nodeIndex: number; baselineNodes: AnchorNode[]; startOffset: Vec2; moved: boolean }
  | { type: 'handle'; nodeIndex: number; which: 'in' | 'out'; baselineNodes: AnchorNode[]; moved: boolean }
  | { type: 'pen-handle'; nodeIndex: number; baselineNodes: AnchorNode[]; isClosing: boolean }
  | { type: 'freehand'; rawPoints: Vec2[]; baselineNodes: AnchorNode[]; baselineClosed: boolean }
  | { type: 'reference'; startWorld: Vec2; startRefX: number; startRefY: number };

const NODE_HIT_RADIUS_PX = 11;
const HANDLE_HIT_RADIUS_PX = 10;
const SEGMENT_HIT_RADIUS_PX = 10;
const CLOSE_LOOP_RADIUS_PX = 16;
const MIN_ZOOM = 0.03;
const MAX_ZOOM = 30;

function pickNiceScaleBar(zoom: number): { meters: number; px: number; label: string } {
  const candidates = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  let best = candidates[0];
  let bestDiff = Infinity;
  for (const m of candidates) {
    const px = m * zoom;
    if (px >= 48 && px <= 135) {
      const diff = Math.abs(px - 88);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = m;
      }
    }
  }
  if (bestDiff === Infinity) {
    best = zoom > 1 ? 1 : 5000;
  }
  const label = best >= 1000 ? `${best / 1000} ${globalT('common.km')}` : `${best} ${globalT('common.m')}`;
  return { meters: best, px: clamp(best * zoom, 32, 150), label };
}

export const TrackCanvas = forwardRef<TrackCanvasHandle, TrackCanvasProps>(
  function TrackCanvas(props, ref) {
    const { t } = useI18n();
    const {
      nodes,
      closed,
      renderPolyline,
      sampledPoints,
      intersectionPoints,
      selectedNodeId,
      onSelectNode,
      tool,
      snapToGrid,
      overlays,
      freehandConfig,
      referenceImage,
      isMovingReference,
      onUpdateReferencePos,
      onShiftReference,
      calibration,
      onCalibrationPoint,
      onCommitTrack,
      onFreehandStrokeComplete,
      onDropJsonFile,
      onDropImageFile,
      onNotify,
    } = props;

    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const sizeRef = useRef({ width: 960, height: 640 });
    const cameraRef = useRef<CameraState>({ x: 240, y: 310, zoom: 0.45 });
    const hasInitialFitRef = useRef(false);

    // High-frequency mutable state (never forces React re-renders per mouse pixel!)
    const dragRef = useRef<DragAction>({ type: 'none' });
    const draftNodesRef = useRef<AnchorNode[] | null>(null);
    const draftGeometryRef = useRef<{
      renderPolyline: Vec2[];
      sampledPoints: Vec2[];
      intersectionPoints: Vec2[];
    } | null>(null);
    const spaceHeldRef = useRef(false);
    const [spaceHeld, setSpaceHeld] = useState(false);
    // True while the canvas is being grabbed with RMB / MMB / Space+LMB (cursor feedback)
    const [panActive, setPanActive] = useState(false);
    const [isDraggingFile, setIsDraggingFile] = useState(false);

    const hoverRef = useRef<RenderHoverState>({
      nodeId: null,
      handleType: null,
      segmentHit: null,
      closeLoopSnap: false,
      cursorWorld: null,
      snappedWorld: null,
    });
    const freehandCloseSnapRef = useRef(false);
    const penPreviewRef = useRef<PenPreviewState>({
      isDraggingHandle: false,
      anchorWorld: null,
      handleOut: { x: 0, y: 0 },
    });

    // Loaded HTMLImageElement cache for reference overlay
    const refImgElRef = useRef<HTMLImageElement | null>(null);
    const refImgSrcRef = useRef<string | null>(null);

    // Lightweight throttled HUD state
    const [hudState, setHudState] = useState({
      cursorX: 0,
      cursorY: 0,
      hasCursor: false,
      zoom: 0.45,
      majorStep: 250,
    });
    const hudTimerRef = useRef<number>(0);
    const liveSyncTimerRef = useRef<number>(0);
    const rafIdRef = useRef<number>(0);

    // Keep latest props in a ref so the RAF renderer always sees fresh values
    const latestPropsRef = useRef(props);
    latestPropsRef.current = props;

    const scheduleHudUpdate = useCallback(() => {
      if (hudTimerRef.current) return;
      hudTimerRef.current = window.setTimeout(() => {
        hudTimerRef.current = 0;
        const cam = cameraRef.current;
        const { majorStep } = computeAdaptiveGridStep(cam.zoom);
        const h = hoverRef.current;
        const activeNodes = draftNodesRef.current ?? latestPropsRef.current.nodes;
        const origin = activeNodes.length > 0 ? activeNodes[0] : { x: 0, y: 0 };
        const pt = latestPropsRef.current.snapToGrid && h.snappedWorld ? h.snappedWorld : h.cursorWorld;
        setHudState({
          cursorX: pt ? pt.x - origin.x : 0,
          cursorY: pt ? pt.y - origin.y : 0,
          hasCursor: Boolean(pt),
          zoom: cam.zoom,
          majorStep,
        });
      }, 45);
    }, []);

    const drawNow = useCallback(() => {
      rafIdRef.current = 0;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { width, height } = sizeRef.current;
      if (width <= 0 || height <= 0) return;

      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const p = latestPropsRef.current;
      const activeNodes = draftNodesRef.current ?? p.nodes;
      const geom = draftGeometryRef.current;
      const activeFreehand =
        dragRef.current.type === 'freehand' ? dragRef.current.rawPoints : null;

      renderTrackCanvas({
        ctx,
        width,
        height,
        camera: cameraRef.current,
        nodes: activeNodes,
        closed: p.closed,
        renderPolyline: geom ? geom.renderPolyline : p.renderPolyline,
        sampledPoints: geom ? geom.sampledPoints : p.sampledPoints,
        intersectionPoints: geom ? geom.intersectionPoints : p.intersectionPoints,
        selectedNodeId: p.selectedNodeId,
        tool: p.tool,
        snapToGrid: p.snapToGrid,
        overlays: p.overlays,
        referenceImage: p.referenceImage,
        referenceImgEl: refImgElRef.current,
        isMovingReference: p.isMovingReference,
        hover: hoverRef.current,
        freehandStroke: activeFreehand,
        freehandCloseSnap: freehandCloseSnapRef.current,
        penPreview: penPreviewRef.current,
        calibration: p.calibration,
        isSpacePanning: spaceHeldRef.current || dragRef.current.type === 'pan',
      });
    }, []);

    const scheduleDraw = useCallback(() => {
      if (!rafIdRef.current) {
        rafIdRef.current = window.requestAnimationFrame(drawNow);
      }
    }, [drawNow]);

    // Sync reference HTMLImageElement whenever src changes
    useEffect(() => {
      const src = referenceImage?.src ?? null;
      if (src === refImgSrcRef.current) {
        scheduleDraw();
        return;
      }
      refImgSrcRef.current = src;
      if (!src) {
        refImgElRef.current = null;
        scheduleDraw();
        return;
      }
      const img = new Image();
      img.onload = () => {
        refImgElRef.current = img;
        scheduleDraw();
      };
      img.src = src;
    }, [referenceImage?.src, scheduleDraw]);

    // Redraw when React props change
    useEffect(() => {
      scheduleDraw();
    }, [
      nodes,
      closed,
      renderPolyline,
      sampledPoints,
      intersectionPoints,
      selectedNodeId,
      tool,
      snapToGrid,
      overlays,
      referenceImage,
      isMovingReference,
      calibration,
      scheduleDraw,
    ]);

    const fitToTrack = useCallback(
      (overrideNodes?: AnchorNode[], overrideClosed?: boolean) => {
        const targetNodes = overrideNodes ?? latestPropsRef.current.nodes;
        const targetClosed = overrideClosed ?? latestPropsRef.current.closed;
        const { width, height } = sizeRef.current;
        if (width <= 0 || height <= 0) return;

        if (targetNodes.length === 0) {
          cameraRef.current = { x: 0, y: 0, zoom: 0.65 };
          scheduleDraw();
          scheduleHudUpdate();
          return;
        }

        const lut = buildArcLengthLut(targetNodes, targetClosed && targetNodes.length >= 3, 20);
        const pts = lut.samples.length > 0 ? lut.samples : targetNodes;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const pt of pts) {
          if (pt.x < minX) minX = pt.x;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.y < minY) minY = pt.y;
          if (pt.y > maxY) maxY = pt.y;
        }

        const drawerOpen = latestPropsRef.current.hasCustomDrawerOpen;
        const leftPad = drawerOpen && width > 780 ? 290 : 95;
        const baseCam = fitCameraToBounds(minX, maxX, minY, maxY, width - (leftPad - 95), height, 92);
        // Slightly shift center if floating left drawer covers left edge
        if (leftPad > 95) {
          baseCam.x -= ((leftPad - 95) * 0.5) / baseCam.zoom;
        }
        cameraRef.current = baseCam;
        scheduleDraw();
        scheduleHudUpdate();
      },
      [scheduleDraw, scheduleHudUpdate]
    );

    const zoomBy = useCallback(
      (factor: number) => {
        const cam = cameraRef.current;
        cameraRef.current = {
          ...cam,
          zoom: clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM),
        };
        scheduleDraw();
        scheduleHudUpdate();
      },
      [scheduleDraw, scheduleHudUpdate]
    );

    const centerOnOrigin = useCallback(() => {
      cameraRef.current = { ...cameraRef.current, x: 0, y: 0 };
      scheduleDraw();
      scheduleHudUpdate();
    }, [scheduleDraw, scheduleHudUpdate]);

    useImperativeHandle(
      ref,
      () => ({
        fitToTrack,
        zoomBy,
        centerOnOrigin,
        getViewportMetrics: () => ({
          width: sizeRef.current.width,
          height: sizeRef.current.height,
          camera: { ...cameraRef.current },
        }),
      }),
      [fitToTrack, zoomBy, centerOnOrigin]
    );

    // ResizeObserver for crisp responsive full-height canvas
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const updateSize = () => {
        const rect = el.getBoundingClientRect();
        const nextSize = { width: rect.width, height: rect.height };
        const prevSize = sizeRef.current;

        // Keep the world point at the top-left corner of the viewport anchored,
        // so the track neither drifts nor visually "stretches" while the right
        // properties panel slides open/closed (the canvas resizes smoothly).
        if (
          prevSize.width > 50 &&
          prevSize.height > 50 &&
          (Math.abs(prevSize.width - nextSize.width) > 0.5 ||
            Math.abs(prevSize.height - nextSize.height) > 0.5)
        ) {
          const cam = cameraRef.current;
          cameraRef.current = {
            ...cam,
            x: cam.x + (nextSize.width - prevSize.width) / (2 * cam.zoom),
            y: cam.y + (nextSize.height - prevSize.height) / (2 * cam.zoom),
          };
        }

        sizeRef.current = nextSize;
        if (!hasInitialFitRef.current && rect.width > 50 && rect.height > 50) {
          hasInitialFitRef.current = true;
          fitToTrack();
        } else {
          scheduleDraw();
        }
      };
      updateSize();
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }, [fitToTrack, scheduleDraw]);

    // Non-passive mouse wheel zoom toward cursor
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const { width, height } = sizeRef.current;
        const cam = cameraRef.current;

        const beforeWorld = screenToWorld({ x: sx, y: sy }, cam, width, height);
        const delta = e.ctrlKey ? -e.deltaY * 0.012 : -e.deltaY * 0.0016;
        const factor = Math.exp(clamp(delta, -0.45, 0.45));
        const nextZoom = clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);

        // Keep world point under cursor fixed
        const nextCam: CameraState = {
          x: beforeWorld.x - (sx - width * 0.5) / nextZoom,
          y: beforeWorld.y + (sy - height * 0.5) / nextZoom,
          zoom: nextZoom,
        };
        cameraRef.current = nextCam;
        hoverRef.current.cursorWorld = screenToWorld({ x: sx, y: sy }, nextCam, width, height);
        scheduleDraw();
        scheduleHudUpdate();
      };

      canvas.addEventListener('wheel', onWheel, { passive: false });
      return () => canvas.removeEventListener('wheel', onWheel);
    }, [scheduleDraw, scheduleHudUpdate]);

    // Spacebar pan listener
    useEffect(() => {
      const isEditableTarget = (target: EventTarget | null) => {
        if (!(target instanceof HTMLElement)) return false;
        const tag = target.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.code === 'Space' && !e.repeat && !isEditableTarget(e.target)) {
          e.preventDefault();
          spaceHeldRef.current = true;
          setSpaceHeld(true);
          scheduleDraw();
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'Space') {
          spaceHeldRef.current = false;
          setSpaceHeld(false);
          scheduleDraw();
        }
      };
      const onBlur = () => {
        spaceHeldRef.current = false;
        setSpaceHeld(false);
        if (dragRef.current.type === 'pan') {
          dragRef.current = { type: 'none' };
        }
        setPanActive(false);
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
      };
    }, [scheduleDraw]);

    // Cleanup pending timers / RAF
    useEffect(() => {
      return () => {
        if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
        if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
        if (liveSyncTimerRef.current) clearTimeout(liveSyncTimerRef.current);
      };
    }, []);

    const getLocalScreen = (e: React.PointerEvent<HTMLCanvasElement>): Vec2 => {
      const rect = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const getSnappedWorld = (world: Vec2): Vec2 => {
      if (!latestPropsRef.current.snapToGrid) return world;
      const { snapStep } = computeAdaptiveGridStep(cameraRef.current.zoom);
      return snapPoint(world, snapStep);
    };

    const updateDraftGeometry = (draft: AnchorNode[], isClosed: boolean) => {
      draftNodesRef.current = draft;
      const p = latestPropsRef.current;
      const { points, renderPolyline: poly } = sampleTrackWorld(draft, isClosed, p.sampling);
      const hits = findSelfIntersections(poly, isClosed && draft.length >= 3, 180);
      draftGeometryRef.current = {
        renderPolyline: poly,
        sampledPoints: points,
        intersectionPoints: hits,
      };
      scheduleDraw();

      // Throttled telemetry/JSON sync so right panel updates smoothly without dragging down FPS
      if (!liveSyncTimerRef.current) {
        liveSyncTimerRef.current = window.setTimeout(() => {
          liveSyncTimerRef.current = 0;
          if (draftNodesRef.current) {
            latestPropsRef.current.onLiveNodesChange(draftNodesRef.current);
          }
        }, 70);
      }
    };

    const clearDraft = () => {
      draftNodesRef.current = null;
      draftGeometryRef.current = null;
      if (liveSyncTimerRef.current) {
        clearTimeout(liveSyncTimerRef.current);
        liveSyncTimerRef.current = 0;
      }
    };

    /** Hit-test handles & anchor nodes in screen pixels */
    const hitTestNodesAndHandles = (
      screen: Vec2,
      activeNodes: AnchorNode[],
      selectedId: string | null,
      allowAllHandles: boolean
    ): { nodeIndex: number; nodeId: string; handleType: 'in' | 'out' | null } | null => {
      const cam = cameraRef.current;
      const { width, height } = sizeRef.current;

      // Priority 1: selected node handles
      if (selectedId) {
        const idx = activeNodes.findIndex((n) => n.id === selectedId);
        if (idx !== -1) {
          const n = activeNodes[idx];
          for (const which of ['out', 'in'] as const) {
            const h = which === 'out' ? n.handleOut : n.handleIn;
            if (Math.hypot(h.x, h.y) < 1e-3) continue;
            const hs = worldToScreen({ x: n.x + h.x, y: n.y + h.y }, cam, width, height);
            if (dist(screen, hs) <= HANDLE_HIT_RADIUS_PX) {
              return { nodeIndex: idx, nodeId: n.id, handleType: which };
            }
          }
        }
      }

      // Priority 2: anchor nodes themselves
      let closestIdx = -1;
      let closestDist = NODE_HIT_RADIUS_PX;
      for (let i = 0; i < activeNodes.length; i++) {
        const ns = worldToScreen(activeNodes[i], cam, width, height);
        const d = dist(screen, ns);
        if (d <= closestDist) {
          closestDist = d;
          closestIdx = i;
        }
      }
      if (closestIdx !== -1) {
        return { nodeIndex: closestIdx, nodeId: activeNodes[closestIdx].id, handleType: null };
      }

      // Priority 3: visible non-selected node handles (when <= 60 nodes)
      if (allowAllHandles && activeNodes.length <= 60) {
        for (let i = 0; i < activeNodes.length; i++) {
          const n = activeNodes[i];
          for (const which of ['out', 'in'] as const) {
            const h = which === 'out' ? n.handleOut : n.handleIn;
            if (Math.hypot(h.x, h.y) < 1e-3) continue;
            const hs = worldToScreen({ x: n.x + h.x, y: n.y + h.y }, cam, width, height);
            if (dist(screen, hs) <= HANDLE_HIT_RADIUS_PX - 1) {
              return { nodeIndex: i, nodeId: n.id, handleType: which };
            }
          }
        }
      }

      return null;
    };

    const cloneNodes = (list: AnchorNode[]): AnchorNode[] =>
      list.map((n) => ({
        ...n,
        handleIn: { ...n.handleIn },
        handleOut: { ...n.handleOut },
      }));

    /**
     * Rebase node[0] to exact (0,0) while shifting camera & reference image identically
     * so NOTHING jumps visually on screen!
     */
    const rebaseSilently = (list: AnchorNode[]): AnchorNode[] => {
      const { nodes: rebased, delta } = rebaseNodesToOrigin(list);
      if (Math.abs(delta.x) > 1e-6 || Math.abs(delta.y) > 1e-6) {
        cameraRef.current = {
          ...cameraRef.current,
          x: cameraRef.current.x + delta.x,
          y: cameraRef.current.y + delta.y,
        };
        onShiftReference(delta.x, delta.y);
      }
      return rebased;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture(e.pointerId);

      const screen = getLocalScreen(e);
      const { width, height } = sizeRef.current;
      const cam = cameraRef.current;
      const world = screenToWorld(screen, cam, width, height);
      const snapped = getSnappedWorld(world);

      // Right / middle mouse button, or Space+Drag → grab and pan the map
      if (e.button === 2 || e.button === 1 || (e.button === 0 && spaceHeldRef.current)) {
        e.preventDefault();
        dragRef.current = { type: 'pan', startScreen: screen, startCam: { ...cam } };
        setPanActive(true);
        scheduleDraw();
        return;
      }

      if (e.button !== 0) return;

      // Mode: 2-point Reference Image scale calibration
      if (calibration.active) {
        onCalibrationPoint(world);
        return;
      }

      // Mode: Direct dragging of reference map overlay
      if (isMovingReference && referenceImage && !referenceImage.locked) {
        dragRef.current = {
          type: 'reference',
          startWorld: world,
          startRefX: referenceImage.x,
          startRefY: referenceImage.y,
        };
        return;
      }

      // Tool: FREEHAND
      if (tool === 'freehand') {
        const baselineNodes = cloneNodes(nodes);
        dragRef.current = {
          type: 'freehand',
          rawPoints: [world],
          baselineNodes,
          baselineClosed: closed,
        };
        freehandCloseSnapRef.current = false;
        onSelectNode(null);
        scheduleDraw();
        return;
      }

      // Tool: PEN / BEZIER
      if (tool === 'pen') {
        const baselineNodes = cloneNodes(nodes);
        const effectiveClosed = closed && nodes.length >= 3;

        // If track is already closed, allow selecting/dragging nodes OR clicking a segment to insert!
        if (effectiveClosed) {
          const hit = hitTestNodesAndHandles(screen, nodes, selectedNodeId, true);
          if (hit) {
            onSelectNode(hit.nodeId);
            if (hit.handleType) {
              dragRef.current = {
                type: 'handle',
                nodeIndex: hit.nodeIndex,
                which: hit.handleType,
                baselineNodes,
                moved: false,
              };
            } else {
              const target = nodes[hit.nodeIndex];
              dragRef.current = {
                type: 'node',
                nodeIndex: hit.nodeIndex,
                baselineNodes,
                startOffset: { x: target.x - world.x, y: target.y - world.y },
                moved: false,
              };
            }
            return;
          }

          const segHit = findClosestPointOnTrack(nodes, true, world);
          if (segHit && segHit.distance * cam.zoom <= SEGMENT_HIT_RADIUS_PX) {
            const { nodes: updated, insertedId } = insertNodeOnSegment(
              nodes,
              true,
              segHit.segIndex,
              segHit.t
            );
            onSelectNode(insertedId);
            onCommitTrack(updated, true, baselineNodes, true);
            onNotify(t('canvas.notifyNodeAdded'), 'info');
            return;
          }

          onNotify(t('canvas.notifyTrackClosed'), 'info');
          return;
        }

        // Check if clicking back on node[0] to close an open contour
        if (nodes.length >= 3) {
          const s0 = worldToScreen(nodes[0], cam, width, height);
          if (dist(screen, s0) <= CLOSE_LOOP_RADIUS_PX) {
            const next = cloneNodes(nodes);
            updateDraftGeometry(next, true);
            dragRef.current = {
              type: 'pen-handle',
              nodeIndex: 0,
              baselineNodes,
              isClosing: true,
            };
            penPreviewRef.current = {
              isDraggingHandle: true,
              anchorWorld: { x: next[0].x, y: next[0].y },
              handleOut: { ...next[0].handleOut },
            };
            onSelectNode(next[0].id);
            return;
          }
        }

        // First node ever placed → anchor coordinate origin silently right under cursor!
        let next = cloneNodes(nodes);
        const newId = createNodeId();
        let insertPt = snapped;

        if (next.length === 0) {
          const dx = -snapped.x;
          const dy = -snapped.y;
          cameraRef.current = {
            ...cam,
            x: cam.x + dx,
            y: cam.y + dy,
          };
          onShiftReference(dx, dy);
          insertPt = { x: 0, y: 0 };
        }

        next = [
          ...next,
          {
            id: newId,
            x: insertPt.x,
            y: insertPt.y,
            handleIn: { x: 0, y: 0 },
            handleOut: { x: 0, y: 0 },
            mode: 'corner',
          },
        ];

        const newIndex = next.length - 1;
        onSelectNode(newId);
        updateDraftGeometry(next, false);
        dragRef.current = {
          type: 'pen-handle',
          nodeIndex: newIndex,
          baselineNodes,
          isClosing: false,
        };
        penPreviewRef.current = {
          isDraggingHandle: true,
          anchorWorld: { x: insertPt.x, y: insertPt.y },
          handleOut: { x: 0, y: 0 },
        };
        return;
      }

      // Tool: NODE EDIT
      if (tool === 'edit') {
        const baselineNodes = cloneNodes(nodes);
        const hit = hitTestNodesAndHandles(screen, nodes, selectedNodeId, true);

        if (hit) {
          onSelectNode(hit.nodeId);
          if (hit.handleType) {
            dragRef.current = {
              type: 'handle',
              nodeIndex: hit.nodeIndex,
              which: hit.handleType,
              baselineNodes,
              moved: false,
            };
          } else {
            const target = nodes[hit.nodeIndex];
            dragRef.current = {
              type: 'node',
              nodeIndex: hit.nodeIndex,
              baselineNodes,
              startOffset: { x: target.x - world.x, y: target.y - world.y },
              moved: false,
            };
          }
          return;
        }

        // Click on curve segment → insert new anchor node via De Casteljau split
        const segHit = findClosestPointOnTrack(nodes, closed, world);
        if (segHit && segHit.distance * cam.zoom <= SEGMENT_HIT_RADIUS_PX) {
          const { nodes: updated, insertedId } = insertNodeOnSegment(
            nodes,
            closed,
            segHit.segIndex,
            segHit.t
          );
          const insertedIdx = updated.findIndex((n) => n.id === insertedId);
          onSelectNode(insertedId);
          updateDraftGeometry(updated, closed);
          dragRef.current = {
            type: 'node',
            nodeIndex: insertedIdx,
            baselineNodes,
            startOffset: {
              x: segHit.point.x - world.x,
              y: segHit.point.y - world.y,
            },
            moved: true,
          };
          return;
        }

        // Clicked empty space → deselect node
        onSelectNode(null);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const screen = getLocalScreen(e);
      const { width, height } = sizeRef.current;
      const cam = cameraRef.current;
      const world = screenToWorld(screen, cam, width, height);
      const snapped = getSnappedWorld(world);

      hoverRef.current.cursorWorld = world;
      hoverRef.current.snappedWorld = snapped;

      const drag = dragRef.current;

      if (drag.type === 'pan') {
        const dx = (screen.x - drag.startScreen.x) / drag.startCam.zoom;
        const dy = (screen.y - drag.startScreen.y) / drag.startCam.zoom;
        cameraRef.current = {
          ...drag.startCam,
          x: drag.startCam.x - dx,
          y: drag.startCam.y + dy,
        };
        scheduleDraw();
        scheduleHudUpdate();
        return;
      }

      if (drag.type === 'reference') {
        const dx = world.x - drag.startWorld.x;
        const dy = world.y - drag.startWorld.y;
        onUpdateReferencePos(drag.startRefX + dx, drag.startRefY + dy);
        scheduleDraw();
        scheduleHudUpdate();
        return;
      }

      if (drag.type === 'freehand') {
        const last = drag.rawPoints[drag.rawPoints.length - 1];
        const minWorldStep = Math.max(1.5, 4.5 / cam.zoom);
        if (!last || dist(last, world) >= minWorldStep) {
          drag.rawPoints.push(world);
        }
        // Check snap-to-close onto stroke origin
        if (freehandConfig.autoClose && drag.rawPoints.length >= 12) {
          const s0 = worldToScreen(drag.rawPoints[0], cam, width, height);
          freehandCloseSnapRef.current = dist(screen, s0) <= 26;
        } else {
          freehandCloseSnapRef.current = false;
        }
        scheduleDraw();
        scheduleHudUpdate();
        return;
      }

      if (drag.type === 'pen-handle') {
        const current = cloneNodes(draftNodesRef.current ?? nodes);
        const node = current[drag.nodeIndex];
        if (!node) return;
        const rawOut = sub(world, node);
        const dragPx = len(rawOut) * cam.zoom;
        if (dragPx >= 4) {
          node.handleOut = rawOut;
          if (!e.altKey) {
            node.handleIn = { x: -rawOut.x, y: -rawOut.y };
            node.mode = 'symmetric';
          } else {
            node.mode = 'corner';
          }
          penPreviewRef.current.handleOut = rawOut;
        } else if (!drag.isClosing) {
          node.handleOut = { x: 0, y: 0 };
          node.handleIn = { x: 0, y: 0 };
          node.mode = 'corner';
        }
        updateDraftGeometry(current, drag.isClosing);
        scheduleHudUpdate();
        return;
      }

      if (drag.type === 'node') {
        const current = cloneNodes(draftNodesRef.current ?? nodes);
        const node = current[drag.nodeIndex];
        if (!node) return;
        const rawTarget = {
          x: world.x + drag.startOffset.x,
          y: world.y + drag.startOffset.y,
        };
        const finalTarget = getSnappedWorld(rawTarget);
        if (dist(node, finalTarget) > 1e-4) {
          drag.moved = true;
          node.x = finalTarget.x;
          node.y = finalTarget.y;
          updateDraftGeometry(current, closed);
        }
        scheduleHudUpdate();
        return;
      }

      if (drag.type === 'handle') {
        const current = cloneNodes(draftNodesRef.current ?? nodes);
        const node = current[drag.nodeIndex];
        if (!node) return;
        const rel = sub(world, node);
        drag.moved = true;

        if (e.altKey) {
          // Break handle coupling on Alt
          node.mode = 'corner';
        }

        if (drag.which === 'out') {
          node.handleOut = rel;
          if (node.mode === 'symmetric') {
            node.handleIn = { x: -rel.x, y: -rel.y };
          } else if (node.mode === 'smooth') {
            const inLen = len(node.handleIn);
            const dir = normalize(rel);
            if (inLen > 1e-4 && len(rel) > 1e-4) {
              node.handleIn = scale(dir, -inLen);
            }
          }
        } else {
          node.handleIn = rel;
          if (node.mode === 'symmetric') {
            node.handleOut = { x: -rel.x, y: -rel.y };
          } else if (node.mode === 'smooth') {
            const outLen = len(node.handleOut);
            const dir = normalize(rel);
            if (outLen > 1e-4 && len(rel) > 1e-4) {
              node.handleOut = scale(dir, -outLen);
            }
          }
        }
        updateDraftGeometry(current, closed);
        scheduleHudUpdate();
        return;
      }

      // Passive hover detection (no active drag)
      const effectiveClosed = closed && nodes.length >= 3;
      hoverRef.current.closeLoopSnap = false;
      hoverRef.current.segmentHit = null;
      hoverRef.current.nodeId = null;
      hoverRef.current.handleType = null;

      if (!calibration.active && !isMovingReference && !spaceHeldRef.current) {
        if (tool === 'pen' && !effectiveClosed && nodes.length >= 3) {
          const s0 = worldToScreen(nodes[0], cam, width, height);
          if (dist(screen, s0) <= CLOSE_LOOP_RADIUS_PX) {
            hoverRef.current.closeLoopSnap = true;
            hoverRef.current.nodeId = nodes[0].id;
          }
        }

        if (tool === 'edit' || (tool === 'pen' && effectiveClosed)) {
          const hit = hitTestNodesAndHandles(screen, nodes, selectedNodeId, true);
          if (hit) {
            hoverRef.current.nodeId = hit.nodeId;
            hoverRef.current.handleType = hit.handleType;
          } else {
            const segHit = findClosestPointOnTrack(nodes, closed, world);
            if (segHit && segHit.distance * cam.zoom <= SEGMENT_HIT_RADIUS_PX) {
              hoverRef.current.segmentHit = {
                segIndex: segHit.segIndex,
                t: segHit.t,
                point: segHit.point,
              };
            }
          }
        }
      }

      scheduleDraw();
      scheduleHudUpdate();
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (canvas && canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }

      const drag = dragRef.current;
      dragRef.current = { type: 'none' };

      if (drag.type === 'pan') {
        setPanActive(false);
        scheduleDraw();
        return;
      }

      if (drag.type === 'reference') {
        scheduleDraw();
        return;
      }

      if (drag.type === 'pen-handle') {
        const finalDraft = draftNodesRef.current;
        penPreviewRef.current = {
          isDraggingHandle: false,
          anchorWorld: null,
          handleOut: { x: 0, y: 0 },
        };
        clearDraft();
        if (finalDraft) {
          const nextClosed = drag.isClosing ? true : false;
          onCommitTrack(finalDraft, nextClosed, drag.baselineNodes, closed);
          if (drag.isClosing) {
            onNotify(t('canvas.notifyContourClosed'), 'success');
          }
        }
        scheduleDraw();
        return;
      }

      if (drag.type === 'node' || drag.type === 'handle') {
        const finalDraft = draftNodesRef.current;
        clearDraft();
        if (finalDraft && drag.moved) {
          // If node[0] was moved, silently shift nodes + camera + ref image so node[0] stays at exact (0,0)
          const rebased = drag.type === 'node' && drag.nodeIndex === 0
            ? rebaseSilently(finalDraft)
            : finalDraft;
          onCommitTrack(rebased, closed, drag.baselineNodes, closed);
        }
        scheduleDraw();
        return;
      }

      if (drag.type === 'freehand') {
        const shouldClose = freehandCloseSnapRef.current;
        freehandCloseSnapRef.current = false;
        const raw = drag.rawPoints;

        if (raw.length < 4) {
          scheduleDraw();
          return;
        }

        // Convert raw stroke with RDP + Chaikin + Bezier handle fitting
        const built = processFreehandStroke(raw, shouldClose, freehandConfig);
        if (built.length >= 2) {
          const rebased = rebaseSilently(built);
          // Also rebase raw stroke so live slider re-smoothing keeps node[0] pinned at (0,0)
          const rawDx = -built[0].x;
          const rawDy = -built[0].y;
          const rebasedRaw = raw.map((p) => ({ x: p.x + rawDx, y: p.y + rawDy }));

          onCommitTrack(rebased, shouldClose, drag.baselineNodes, drag.baselineClosed);
          onFreehandStrokeComplete(rebasedRaw, shouldClose);
          onNotify(
            shouldClose
              ? t('canvas.notifySmoothedClosed', { from: raw.length, to: rebased.length })
              : t('canvas.notifySmoothed', { from: raw.length, to: rebased.length }),
            'success'
          );
        }
        scheduleDraw();
      }
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (tool !== 'edit' || calibration.active || isMovingReference) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const hit = hitTestNodesAndHandles(screen, nodes, selectedNodeId, false);
      if (!hit || hit.handleType !== null) return;

      const idx = hit.nodeIndex;
      const baseline = cloneNodes(nodes);
      const next = cloneNodes(nodes);
      const target = next[idx];
      const n = next.length;
      const effectiveClosed = closed && n >= 3;

      if (target.mode === 'corner') {
        const prev = effectiveClosed ? next[(idx - 1 + n) % n] : idx > 0 ? next[idx - 1] : null;
        const nxt = effectiveClosed ? next[(idx + 1) % n] : idx < n - 1 ? next[idx + 1] : null;
        const { handleIn, handleOut } = computeSmoothHandlesForVertex(prev, target, nxt, 0.34);
        target.handleIn = handleIn;
        target.handleOut = handleOut;
        target.mode = 'smooth';
        onNotify(t('canvas.notifyArc'), 'info');
      } else {
        target.handleIn = { x: 0, y: 0 };
        target.handleOut = { x: 0, y: 0 };
        target.mode = 'corner';
        onNotify(t('canvas.notifyCorner'), 'info');
      }

      onSelectNode(target.id);
      onCommitTrack(next, closed, baseline, closed);
    };

    const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();
    };

    const handlePointerLeave = () => {
      if (dragRef.current.type === 'none') {
        hoverRef.current = {
          nodeId: null,
          handleType: null,
          segmentHit: null,
          closeLoopSnap: false,
          cursorWorld: null,
          snappedWorld: null,
        };
        scheduleDraw();
        scheduleHudUpdate();
      }
    };

    // Drag & Drop JSON / Reference images right onto canvas
    const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (!isDraggingFile) setIsDraggingFile(true);
    };

    const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
      if (e.currentTarget === e.target) {
        setIsDraggingFile(false);
      }
    };

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDraggingFile(false);
      const file = e.dataTransfer.files?.[0];
      if (!file) return;
      if (file.name.toLowerCase().endsWith('.json') || file.type === 'application/json') {
        onDropJsonFile(file);
      } else if (file.type.startsWith('image/') || /\.(png|jpe?g|svg|webp)$/i.test(file.name)) {
        const cam = cameraRef.current;
        const vwMeters = sizeRef.current.width / cam.zoom;
        onDropImageFile(file, vwMeters, { x: cam.x, y: cam.y });
      } else {
        onNotify(t('canvas.notifyUnsupported'), 'warn');
      }
    };

    // Dynamic cursor style
    let cursorClass = 'cursor-default';
    if (panActive) {
      cursorClass = 'cursor-grabbing';
    } else if (spaceHeld) {
      cursorClass = 'cursor-grab';
    } else if (calibration.active) {
      cursorClass = 'cursor-crosshair';
    } else if (isMovingReference && referenceImage && !referenceImage.locked) {
      cursorClass = 'cursor-move';
    } else if (tool === 'pen' || tool === 'freehand') {
      cursorClass = 'cursor-crosshair';
    }

    const scaleBar = pickNiceScaleBar(hudState.zoom);

    const activeHint = calibration.active
      ? !calibration.pointA
        ? t('canvas.calibA')
        : !calibration.pointB
          ? t('canvas.calibB')
          : t('canvas.calibApply')
      : isMovingReference && referenceImage && !referenceImage.locked
        ? t('canvas.moveRef')
        : tool === 'pen'
          ? closed && nodes.length >= 3
            ? t('canvas.hintPenClosed')
            : nodes.length === 0
              ? t('canvas.hintPenEmpty')
              : t('canvas.hintPen')
          : tool === 'freehand'
            ? t('canvas.hintFreehand')
            : t('canvas.hintEdit');

    return (
      <div
        ref={containerRef}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="relative flex-1 h-full w-full overflow-hidden bg-[#0b0e14] select-none"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          onDoubleClick={handleDoubleClick}
          onContextMenu={handleContextMenu}
          className={`block h-full w-full touch-none ${cursorClass}`}
        />

        {/* Drag-and-drop overlay indicator */}
        {isDraggingFile && (
          <div className="pointer-events-none absolute inset-4 z-30 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-sky-400/80 bg-[#0b0e14]/85 backdrop-blur-sm">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-500/20 text-sky-300 mb-3">
              <Upload className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-100">
              {t('canvas.dropTitle')}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {t('canvas.dropHint')}
            </p>
          </div>
        )}

        {/* Active Calibration / Image Move floating banner at top center */}
        {(calibration.active || (isMovingReference && referenceImage && !referenceImage.locked)) && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2">
            <div
              className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md ${
                calibration.active
                  ? 'border-amber-400/40 bg-amber-950/80 text-amber-200'
                  : 'border-sky-400/40 bg-sky-950/80 text-sky-200'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full animate-pulse ${
                  calibration.active ? 'bg-amber-400' : 'bg-sky-400'
                }`}
              />
              <span>{activeHint}</span>
            </div>
          </div>
        )}

        {/* Bottom Empty Canvas gentle prompt (never intrusive) */}
        {nodes.length === 0 && !calibration.active && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-xl border border-slate-700/50 bg-[#111620]/75 px-5 py-3.5 text-center backdrop-blur-md shadow-xl">
              <p className="text-xs font-medium text-slate-200">
                {t('canvas.emptyTitle')}{' '}
                <span className="text-sky-300 font-semibold">
                  {tool === 'freehand' ? t('canvas.emptyToolFreehand') : t('canvas.emptyToolPen')}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {t('canvas.emptyHint')}
              </p>
            </div>
          </div>
        )}

        {/* Bottom CAD Status & Scale Bar HUD */}
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2">
          {/* Left cluster: Hint pill (hidden on small screens) */}
          <div className="hidden xl:flex items-center gap-2 rounded-lg border border-slate-700/50 bg-[#0f141e]/85 px-2.5 py-1.5 text-[11px] text-slate-400 backdrop-blur-md shadow-md">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-sky-400/80" />
            <span>{activeHint}</span>
          </div>

          {/* Right/Center cluster: Coordinates + Scale bar + Grid step + Zoom */}
          <div className="pointer-events-auto ml-auto flex items-center gap-2.5 rounded-lg border border-slate-700/60 bg-[#0f141e]/90 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur-md shadow-lg">
            {/* Cursor world coordinates */}
            <div className="flex items-center gap-1.5 font-mono tabular-nums text-[11px] min-w-[148px]">
              <Crosshair className="h-3 w-3 text-slate-500 shrink-0" />
              {hudState.hasCursor ? (
                <>
                  <span className="text-rose-300/90">X</span>
                  <span className="text-slate-100 w-[52px] text-right">
                    {hudState.cursorX.toFixed(1)}
                  </span>
                  <span className="text-emerald-300/90 ml-1">Y</span>
                  <span className="text-slate-100 w-[52px] text-right">
                    {hudState.cursorY.toFixed(1)}
                  </span>
                </>
              ) : (
                <span className="text-slate-500">X 0.0 · Y 0.0 {t('common.m')}</span>
              )}
            </div>

            <div className="hidden sm:block h-3.5 w-px bg-slate-700/70" />

            {/* Graphic metric scale bar */}
            <div className="hidden sm:flex items-center gap-1.5">
              <div className="flex flex-col items-center">
                <span className="font-mono text-[9px] leading-none text-slate-400 mb-0.5 tabular-nums">
                  {scaleBar.label}
                </span>
                <div
                  className="h-1.5 border-x border-b border-slate-400/80 transition-[width] duration-75"
                  style={{ width: `${Math.round(scaleBar.px)}px` }}
                />
              </div>
            </div>

            <div className="hidden md:block h-3.5 w-px bg-slate-700/70" />

            {/* Adaptive grid step */}
            <div
              className="hidden md:flex items-center gap-1 font-mono text-[10px] text-slate-400 tabular-nums"
              title={t('canvas.gridStepTitle')}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  snapToGrid ? 'bg-sky-400' : 'bg-slate-600'
                }`}
              />
              <span>
                {hudState.majorStep >= 1000
                  ? `${hudState.majorStep / 1000} ${t('common.km')}`
                  : `${hudState.majorStep} ${t('common.m')}`}
              </span>
            </div>

            <div className="h-3.5 w-px bg-slate-700/70" />

            {/* Zoom controls */}
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => zoomBy(0.8)}
                className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-700/60 hover:text-slate-100 transition-colors cursor-pointer"
                title={t('canvas.zoomOut')}
                aria-label={t('canvas.zoomOutAria')}
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => fitToTrack()}
                className="px-1.5 py-0.5 rounded font-mono text-[10px] tabular-nums text-slate-200 hover:bg-slate-700/60 transition-colors cursor-pointer min-w-[46px] text-center"
                title={t('canvas.center')}
              >
                {hudState.zoom >= 1
                  ? `${hudState.zoom.toFixed(1)}×`
                  : `${Math.round(hudState.zoom * 100)}%`}
              </button>
              <button
                type="button"
                onClick={() => zoomBy(1.25)}
                className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-700/60 hover:text-slate-100 transition-colors cursor-pointer"
                title={t('canvas.zoomIn')}
                aria-label={t('canvas.zoomInAria')}
              >
                <Plus className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => fitToTrack()}
                className="ml-0.5 flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-700/60 hover:text-sky-300 transition-colors cursor-pointer"
                title={t('canvas.center')}
                aria-label={t('canvas.centerAria')}
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
