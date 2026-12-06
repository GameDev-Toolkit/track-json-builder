import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImportModal } from './components/ImportModal';
import { LeftToolbar } from './components/LeftToolbar';
import { RightPanel } from './components/RightPanel';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Toast, type ToastMessage } from './components/Toast';
import { TopBar } from './components/TopBar';
import { TrackCanvas, type TrackCanvasHandle } from './components/TrackCanvas';
import { loadStoredDocument, useDocumentAutosave } from './hooks/useDocumentAutosave';
import { useHistory } from './hooks/useHistory';
import { useSavedPresets, type SavedPreset } from './hooks/useSavedPresets';
import { t, useI18n } from './i18n';
import {
  catmullRomToBezierNodes,
  computeSmoothHandlesForVertex,
  rebaseNodesToOrigin,
  reverseTrackNodes,
  sampleTrackWorld,
  scaleTrackToLength,
  setStartNode,
} from './math/bezier';
import { generateProceduralTrack, generateTrackName } from './math/generator';
import { loadRemoteCircuit, type RemoteCircuit } from './math/remotePresets';
import {
  buildTrackJsonObject,
  formatTrackJson,
  toTrackSlug,
} from './math/serialization';
import { processFreehandStroke } from './math/smoothing';
import { computeTrackStats } from './math/telemetry';
import { dist, len, normalize, scale } from './math/vector';
import type {
  AnchorNode,
  CalibrationState,
  CanvasOverlayOptions,
  FreehandConfig,
  GeneratorConfig,
  HandleMode,
  LeftDrawerTab,
  ReferenceImage,
  SamplingConfig,
  ToolMode,
  TrackDocument,
  TrackMetadata,
  Vec2,
} from './types/track';

function createInitialDocument(): TrackDocument {
  // Restore the work in progress, otherwise start from a clean canvas:
  // there are no built-in circuits any more, the user's own saved presets
  // live in the "Track" menu.
  const stored = loadStoredDocument();
  if (stored) return stored;
  return {
    nodes: [],
    closed: false,
    metadata: {
      name: t('app.defaultTrackName'),
      disciplines: ['f1'],
      status: 'proposed',
    },
  };
}

export const App: React.FC = () => {
  const { t } = useI18n();
  const history = useHistory<TrackDocument>(createInitialDocument);
  const doc = history.present;
  const { presets: savedPresets, savePreset, deletePreset } = useSavedPresets();
  useDocumentAutosave(doc);

  // Live draft nodes during smooth 60 FPS canvas drag (syncs telemetry/JSON cleanly without polluting history)
  const [liveNodes, setLiveNodes] = useState<AnchorNode[] | null>(null);
  const activeNodes = liveNodes ?? doc.nodes;

  const [tool, setTool] = useState<ToolMode>('pen');
  const [activeDrawer, setActiveDrawer] = useState<LeftDrawerTab>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [snapToGrid, setSnapToGrid] = useState(false);

  const [rightPanelOpen, setRightPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const [sampling, setSampling] = useState<SamplingConfig>({
    mode: 'step',
    stepMeters: 20,
    targetCount: 300,
    addClosingPoint: true,
  });

  const [overlays, setOverlays] = useState<CanvasOverlayOptions>({
    showSamplePoints: false,
    showDirectionArrows: true,
    showKerbs: true,
    showNodes: true,
    showGrid: true,
    trackWidthMeters: 14,
  });

  const [freehandConfig, setFreehandConfig] = useState<FreehandConfig>({
    rdpEpsilon: 14,
    chaikinIterations: 2,
    smoothHandles: true,
    autoClose: true,
  });

  // Keep last raw freehand stroke temporarily so user can tune RDP/Chaikin sliders live!
  const recentFreehandRef = useRef<{ raw: Vec2[]; closed: boolean } | null>(null);
  const [hasRecentFreehand, setHasRecentFreehand] = useState(false);

  const [generatorConfig, setGeneratorConfig] = useState<GeneratorConfig>({
    turns: 14,
    complexity: 0.55,
    targetLength: 5200,
    seed: 2026,
    style: 'gp',
  });

  // Reference image overlay
  const [referenceImage, setReferenceImage] = useState<ReferenceImage | null>(null);
  const [isMovingReference, setIsMovingReference] = useState(false);
  const [calibration, setCalibration] = useState<CalibrationState>({
    active: false,
    pointA: null,
    pointB: null,
    knownMeters: 500,
  });
  const refUrlRef = useRef<string | null>(null);

  // Modals & toast
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importInitialText, setImportInitialText] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number>(0);

  const canvasRef = useRef<TrackCanvasHandle | null>(null);

  const notify = useCallback((text: string, tone: 'info' | 'success' | 'warn' = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = 0;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (refUrlRef.current) URL.revokeObjectURL(refUrlRef.current);
    };
  }, []);

  // Derived sampled geometry, strict JSON object, formatted string, and telemetry stats
  const effectiveClosed = doc.closed && activeNodes.length >= 3;
  const hasClosingPoint = effectiveClosed && sampling.addClosingPoint;

  const { points: sampledPoints, totalLength, renderPolyline } = useMemo(
    () => sampleTrackWorld(activeNodes, doc.closed, sampling),
    [activeNodes, doc.closed, sampling]
  );

  const trackJson = useMemo(
    () => buildTrackJsonObject(doc.metadata, sampledPoints, hasClosingPoint),
    [doc.metadata, sampledPoints, hasClosingPoint]
  );

  const jsonString = useMemo(() => formatTrackJson(trackJson), [trackJson]);

  const stats = useMemo(
    () =>
      computeTrackStats(
        trackJson.points,
        renderPolyline,
        activeNodes.length,
        totalLength,
        doc.closed
      ),
    [trackJson.points, renderPolyline, activeNodes.length, totalLength, doc.closed]
  );

  const clearRecentFreehand = useCallback(() => {
    if (recentFreehandRef.current) {
      recentFreehandRef.current = null;
      setHasRecentFreehand(false);
    }
  }, []);

  // Commit edited track nodes & closed flag atomically into Undo history
  const handleCommitTrack = useCallback(
    (
      nextNodes: AnchorNode[],
      nextClosed: boolean,
      baselineNodes?: AnchorNode[],
      baselineClosed?: boolean
    ) => {
      setLiveNodes(null);
      clearRecentFreehand();
      if (baselineNodes !== undefined) {
        history.commitFromBaseline(
          {
            nodes: baselineNodes,
            closed: baselineClosed ?? doc.closed,
            metadata: doc.metadata,
          },
          {
            nodes: nextNodes,
            closed: nextClosed,
            metadata: doc.metadata,
          }
        );
      } else {
        history.push((prev) => ({
          ...prev,
          nodes: nextNodes,
          closed: nextClosed,
        }));
      }
    },
    [clearRecentFreehand, doc.closed, doc.metadata, history]
  );

  const handleChangeMetadata = useCallback(
    (patch: Partial<TrackMetadata>) => {
      history.replace((prev) => ({
        ...prev,
        metadata: { ...prev.metadata, ...patch },
      }));
    },
    [history]
  );

  const handleShiftReference = useCallback((dx: number, dy: number) => {
    setReferenceImage((prev) => (prev ? { ...prev, x: prev.x + dx, y: prev.y + dy } : null));
  }, []);

  const handleSelectTool = useCallback((nextTool: ToolMode, openDrawer = false) => {
    setTool(nextTool);
    setIsMovingReference(false);
    setCalibration((c) => (c.active ? { ...c, active: false, pointA: null, pointB: null } : c));
    if (openDrawer) {
      setActiveDrawer(nextTool);
    } else if (activeDrawer === 'generator' || activeDrawer === 'reference') {
      setActiveDrawer(null);
    }
  }, [activeDrawer]);

  const handleToggleDrawer = useCallback((tab: LeftDrawerTab) => {
    setActiveDrawer(tab);
    if (tab !== 'reference') {
      setIsMovingReference(false);
      setCalibration((c) => (c.active ? { ...c, active: false, pointA: null, pointB: null } : c));
    }
  }, []);

  const handleReverseTrack = useCallback(() => {
    if (doc.nodes.length < 2) return;
    clearRecentFreehand();
    const reversed = reverseTrackNodes(doc.nodes, doc.closed);
    history.push((prev) => ({ ...prev, nodes: reversed }));
    notify(t('toast.reversed'), 'info');
  }, [clearRecentFreehand, doc.closed, doc.nodes, history, notify]);

  const handleToggleClosed = useCallback(() => {
    if (!doc.closed && doc.nodes.length < 3) {
      notify(t('toast.needThreeNodes'), 'warn');
      return;
    }
    clearRecentFreehand();
    history.push((prev) => ({ ...prev, closed: !prev.closed }));
  }, [clearRecentFreehand, doc.closed, doc.nodes.length, history, notify]);

  const handleStartNewContour = useCallback(() => {
    clearRecentFreehand();
    setSelectedNodeId(null);
    setTool('pen');
    history.push((prev) => ({
      ...prev,
      nodes: [],
      closed: false,
    }));
    canvasRef.current?.centerOnOrigin();
    notify(t('toast.canvasCleared'), 'info');
  }, [clearRecentFreehand, history, notify]);

  const handleNewTrack = useCallback(() => {
    clearRecentFreehand();
    setSelectedNodeId(null);
    setTool('pen');
    setActiveDrawer('pen');
    history.push({
      nodes: [],
      closed: false,
      metadata: {
        name: 'Custom Circuit',
        disciplines: ['f1'],
        status: 'proposed',
      },
    });
    canvasRef.current?.fitToTrack([], false);
    notify(t('toast.newTrack'), 'info');
  }, [clearRecentFreehand, history, notify]);

  const handleLoadSavedPreset = useCallback(
    (preset: SavedPreset) => {
      clearRecentFreehand();
      setSelectedNodeId(null);
      const nextNodes = preset.nodes.map((node) => ({
        ...node,
        handleIn: { ...node.handleIn },
        handleOut: { ...node.handleOut },
      }));
      history.push({
        nodes: nextNodes,
        closed: preset.closed,
        metadata: {
          name: preset.metadata.name,
          disciplines: [...preset.metadata.disciplines],
          status: preset.metadata.status,
        },
      });
      setTimeout(() => canvasRef.current?.fitToTrack(nextNodes, preset.closed), 0);
      notify(t('toast.presetLoaded', { name: preset.name }), 'success');
    },
    [clearRecentFreehand, history, notify, t]
  );

  const handleSavePreset = useCallback(() => {
    if (doc.nodes.length === 0) {
      notify(t('toast.presetEmpty'), 'warn');
      return;
    }
    const { result, name } = savePreset({
      metadata: doc.metadata,
      nodes: doc.nodes,
      closed: doc.closed,
      lengthMeters: stats.lengthMeters,
    });
    if (result === 'skipped') {
      notify(t('toast.presetEmpty'), 'warn');
      return;
    }
    notify(
      t(result === 'created' ? 'toast.presetSaved' : 'toast.presetUpdated', { name }),
      'success'
    );
  }, [doc.closed, doc.metadata, doc.nodes, notify, savePreset, stats.lengthMeters, t]);

  const handleDeletePreset = useCallback(
    (id: string) => {
      const target = savedPresets.find((preset) => preset.id === id);
      deletePreset(id);
      if (target) notify(t('toast.presetDeleted', { name: target.name }), 'info');
    },
    [deletePreset, notify, savedPresets, t]
  );

  /**
   * Pulls a circuit JSON straight from the community GitHub repo and loads it
   * as an editable document (same smooth import pipeline as the Import dialog).
   */
  const handleLoadRemoteCircuit = useCallback(
    async (circuit: RemoteCircuit): Promise<boolean> => {
      try {
        const loaded = await loadRemoteCircuit(circuit);
        clearRecentFreehand();
        setSelectedNodeId(null);
        history.push({
          nodes: loaded.nodes,
          closed: loaded.closed,
          metadata: {
            name: loaded.metadata.name,
            disciplines: [...loaded.metadata.disciplines],
            status: loaded.metadata.status,
          },
        });
        setTool('edit');
        setTimeout(() => canvasRef.current?.fitToTrack(loaded.nodes, loaded.closed), 0);
        notify(
          t('toast.remoteLoaded', {
            name: loaded.metadata.name,
            nodes: loaded.nodes.length,
            meters: Math.round(loaded.approxLengthMeters),
          }),
          'success'
        );
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : t('toast.remoteErrorGeneric');
        notify(t('toast.remoteError', { error: message }), 'warn');
        return false;
      }
    },
    [clearRecentFreehand, history, notify]
  );

  const handlePopLastNode = useCallback(() => {
    if (doc.nodes.length === 0) return;
    clearRecentFreehand();
    const next = doc.nodes.slice(0, -1);
    setSelectedNodeId(next.length > 0 ? next[next.length - 1].id : null);
    history.push((prev) => ({
      ...prev,
      nodes: next,
      closed: next.length >= 3 ? prev.closed : false,
    }));
  }, [clearRecentFreehand, doc.nodes, history]);

  const handleDeleteNode = useCallback(
    (id: string) => {
      const idx = doc.nodes.findIndex((n) => n.id === id);
      if (idx === -1) return;
      clearRecentFreehand();
      const remaining = doc.nodes.filter((n) => n.id !== id);
      const { nodes: rebased, delta } = rebaseNodesToOrigin(remaining);
      if (idx === 0 && (Math.abs(delta.x) > 1e-6 || Math.abs(delta.y) > 1e-6)) {
        handleShiftReference(delta.x, delta.y);
      }
      const nextClosed = rebased.length >= 3 ? doc.closed : false;
      const nextSelected =
        rebased.length > 0 ? rebased[Math.min(idx, rebased.length - 1)].id : null;
      setSelectedNodeId(nextSelected);
      history.push((prev) => ({ ...prev, nodes: rebased, closed: nextClosed }));
      notify(t('toast.nodeDeleted'), 'info');
    },
    [clearRecentFreehand, doc.closed, doc.nodes, handleShiftReference, history, notify]
  );

  const handleUpdateNodeCoords = useCallback(
    (id: string, x: number, y: number) => {
      const idx = doc.nodes.findIndex((n) => n.id === id);
      if (idx <= 0) return; // node[0] stays anchored strictly at (0,0)
      clearRecentFreehand();
      const next = doc.nodes.map((n) => (n.id === id ? { ...n, x, y } : n));
      history.push((prev) => ({ ...prev, nodes: next }));
    },
    [clearRecentFreehand, doc.nodes, history]
  );

  const handleSetNodeMode = useCallback(
    (id: string, mode: HandleMode) => {
      const idx = doc.nodes.findIndex((n) => n.id === id);
      if (idx === -1) return;
      clearRecentFreehand();
      const n = doc.nodes.length;
      const isClosedLoop = doc.closed && n >= 3;
      const next = doc.nodes.map((node, i) => {
        if (i !== idx) return node;
        if (mode === 'corner') {
          return {
            ...node,
            mode: 'corner' as const,
            handleIn: { x: 0, y: 0 },
            handleOut: { x: 0, y: 0 },
          };
        }
        const prev = isClosedLoop ? doc.nodes[(i - 1 + n) % n] : i > 0 ? doc.nodes[i - 1] : null;
        const nxt = isClosedLoop ? doc.nodes[(i + 1) % n] : i < n - 1 ? doc.nodes[i + 1] : null;
        const auto = computeSmoothHandlesForVertex(prev, node, nxt, 0.34);

        if (mode === 'symmetric') {
          const avgLen =
            len(node.handleIn) > 1e-2 || len(node.handleOut) > 1e-2
              ? (len(node.handleIn) + len(node.handleOut)) * 0.5
              : (len(auto.handleIn) + len(auto.handleOut)) * 0.5;
          const dir =
            len(node.handleOut) > 1e-2
              ? normalize(node.handleOut)
              : normalize(auto.handleOut);
          return {
            ...node,
            mode: 'symmetric' as const,
            handleIn: scale(dir, -avgLen),
            handleOut: scale(dir, avgLen),
          };
        }

        return {
          ...node,
          mode: 'smooth' as const,
          handleIn: auto.handleIn,
          handleOut: auto.handleOut,
        };
      });
      history.push((prev) => ({ ...prev, nodes: next }));
    },
    [clearRecentFreehand, doc.closed, doc.nodes, history]
  );

  const handleMakeStartNode = useCallback(
    (id: string) => {
      const idx = doc.nodes.findIndex((n) => n.id === id);
      if (idx <= 0 || !doc.closed) return;
      clearRecentFreehand();
      const { nodes: rotated, delta } = setStartNode(doc.nodes, idx);
      handleShiftReference(delta.x, delta.y);
      history.push((prev) => ({ ...prev, nodes: rotated }));
      setTimeout(() => canvasRef.current?.fitToTrack(rotated, true), 0);
      notify(t('toast.startMoved'), 'success');
    },
    [clearRecentFreehand, doc.closed, doc.nodes, handleShiftReference, history, notify]
  );

  const handleSmoothAllNodes = useCallback(() => {
    if (doc.nodes.length < 3) return;
    clearRecentFreehand();
    const pts = doc.nodes.map((n) => ({ x: n.x, y: n.y }));
    const smoothed = catmullRomToBezierNodes(pts, doc.closed, 0.33);
    setSelectedNodeId(null);
    history.push((prev) => ({ ...prev, nodes: smoothed }));
    notify(t('toast.smoothed'), 'success');
  }, [clearRecentFreehand, doc.closed, doc.nodes, history, notify]);

  const handleScaleTrackToLength = useCallback(
    (meters: number) => {
      if (doc.nodes.length < 2) return;
      clearRecentFreehand();
      const scaled = scaleTrackToLength(doc.nodes, doc.closed, meters);
      history.push((prev) => ({ ...prev, nodes: scaled }));
      setTimeout(() => canvasRef.current?.fitToTrack(scaled, doc.closed), 0);
      notify(t('toast.scaled', { meters: Math.round(meters) }), 'success');
    },
    [clearRecentFreehand, doc.closed, doc.nodes, history, notify]
  );

  // Freehand live re-smoothing when slider moves right after sketching
  const handleFreehandStrokeComplete = useCallback((raw: Vec2[], isClosed: boolean) => {
    recentFreehandRef.current = { raw, closed: isClosed };
    setHasRecentFreehand(true);
  }, []);

  const handleChangeFreehandConfig = useCallback(
    (patch: Partial<FreehandConfig>) => {
      setFreehandConfig((prev) => {
        const next = { ...prev, ...patch };
        const recent = recentFreehandRef.current;
        if (recent) {
          const rebuilt = processFreehandStroke(recent.raw, recent.closed, next);
          if (rebuilt.length >= 2) {
            const rebased = rebaseNodesToOrigin(rebuilt).nodes;
            history.replace((curr) => ({ ...curr, nodes: rebased, closed: recent.closed }));
          }
        }
        return next;
      });
    },
    [history]
  );

  // Procedural Track Generator
  const handleGenerateTrack = useCallback(
    (randomizeSeed = false, overrideCfg?: GeneratorConfig) => {
      clearRecentFreehand();
      const baseCfg = overrideCfg ?? generatorConfig;
      const nextSeed = randomizeSeed
        ? Math.floor(1 + Math.random() * 999999)
        : baseCfg.seed;
      const finalCfg: GeneratorConfig = { ...baseCfg, seed: nextSeed };
      if (randomizeSeed) {
        setGeneratorConfig(finalCfg);
      }

      const generatedNodes = generateProceduralTrack(finalCfg);
      const generatedName = generateTrackName(nextSeed, finalCfg.style);
      const disc =
        finalCfg.targetLength <= 1800
          ? ['karting']
          : finalCfg.style === 'highspeed'
            ? ['f1', 'wec']
            : ['f1'];

      setSelectedNodeId(null);
      history.push({
        nodes: generatedNodes,
        closed: true,
        metadata: {
          name: generatedName,
          disciplines: disc,
          status: 'proposed',
        },
      });
      setTimeout(() => canvasRef.current?.fitToTrack(generatedNodes, true), 0);
      notify(t('toast.generated', { seed: nextSeed, length: finalCfg.targetLength }), 'success');
    },
    [clearRecentFreehand, generatorConfig, history, notify]
  );

  // Reference Image loader
  const loadReferenceImageFile = useCallback(
    (file: File, viewportMetersWidth?: number, centerWorld?: Vec2) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        if (refUrlRef.current) URL.revokeObjectURL(refUrlRef.current);
        refUrlRef.current = url;

        const metrics = canvasRef.current?.getViewportMetrics();
        const vwMeters =
          viewportMetersWidth ??
          (metrics ? metrics.width / metrics.camera.zoom : 1600);
        const center = centerWorld ?? (metrics ? { x: metrics.camera.x, y: metrics.camera.y } : { x: 0, y: 0 });
        const targetWidthMeters = Math.max(200, Math.min(vwMeters * 0.72, 2400));
        const mpp = targetWidthMeters / Math.max(img.naturalWidth, 1);

        setReferenceImage({
          src: url,
          name: file.name,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          x: center.x,
          y: center.y,
          metersPerPixel: mpp,
          rotationDeg: 0,
          opacity: 0.45,
          visible: true,
          locked: false,
        });
        setActiveDrawer('reference');
        notify(t('toast.referenceLoaded', { name: file.name }), 'success');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        notify(t('toast.referenceError'), 'warn');
      };
      img.src = url;
    },
    [notify]
  );

  const handleRemoveReference = useCallback(() => {
    if (refUrlRef.current) {
      URL.revokeObjectURL(refUrlRef.current);
      refUrlRef.current = null;
    }
    setReferenceImage(null);
    setIsMovingReference(false);
    setCalibration({ active: false, pointA: null, pointB: null, knownMeters: 500 });
    notify(t('toast.referenceRemoved'), 'info');
  }, [notify]);

  const handleCalibrationPoint = useCallback((worldPt: Vec2) => {
    setCalibration((prev) => {
      if (!prev.pointA) return { ...prev, pointA: worldPt };
      if (!prev.pointB) return { ...prev, pointB: worldPt };
      return { ...prev, pointA: worldPt, pointB: null };
    });
  }, []);

  const handleApplyCalibration = useCallback(() => {
    if (!referenceImage || !calibration.pointA || !calibration.pointB) return;
    const measured = dist(calibration.pointA, calibration.pointB);
    if (measured < 0.01 || calibration.knownMeters <= 0) return;
    const factor = calibration.knownMeters / measured;
    setReferenceImage((prev) =>
      prev ? { ...prev, metersPerPixel: prev.metersPerPixel * factor } : null
    );
    setCalibration((prev) => ({ ...prev, active: false, pointA: null, pointB: null }));
    notify(t('toast.calibrated', { factor: factor.toFixed(2) }), 'success');
  }, [calibration, notify, referenceImage]);

  // JSON Copy / Download / Import
  const handleCopyJson = useCallback(async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(jsonString);
      notify(t('toast.copied'), 'success');
      return true;
    } catch {
      // Fallback textarea copy for restricted iframe contexts
      try {
        const ta = document.createElement('textarea');
        ta.value = jsonString;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        notify(t('toast.copied'), 'success');
        return true;
      } catch {
        notify(t('toast.copyError'), 'warn');
        return false;
      }
    }
  }, [jsonString, notify]);

  const handleDownloadJson = useCallback(() => {
    const slug = toTrackSlug(doc.metadata.name);
    const filename = `${slug}.json`;
    const blob = new Blob([jsonString + '\n'], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify(t('toast.fileSaved', { name: filename }), 'success');
  }, [doc.metadata.name, jsonString, notify]);

  const handleDropJsonFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportInitialText(reader.result);
        setImportModalOpen(true);
      }
    };
    reader.readAsText(file);
  }, []);

  const handleConfirmImport = useCallback(
    (payload: {
      metadata: TrackMetadata;
      nodes: AnchorNode[];
      closed: boolean;
      addClosingPoint: boolean;
    }) => {
      clearRecentFreehand();
      setSelectedNodeId(null);
      setSampling((prev) => ({ ...prev, addClosingPoint: payload.addClosingPoint }));
      history.push({
        metadata: payload.metadata,
        nodes: payload.nodes,
        closed: payload.closed,
      });
      setTool('edit');
      setTimeout(() => canvasRef.current?.fitToTrack(payload.nodes, payload.closed), 0);
      notify(t('toast.imported', { name: payload.metadata.name, nodes: payload.nodes.length }), 'success');
    },
    [clearRecentFreehand, history, notify]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (importModalOpen || shortcutsOpen) return;
      const mod = e.ctrlKey || e.metaKey;

      // Undo / Redo works anytime outside text editing (supports EN & RU/UA layouts via e.code)
      if (mod && !isEditable(e.target)) {
        const key = e.key.toLowerCase();
        const isZ = key === 'z' || e.code === 'KeyZ';
        const isY = key === 'y' || e.code === 'KeyY';
        if (isZ && !e.shiftKey) {
          e.preventDefault();
          clearRecentFreehand();
          setLiveNodes(null);
          history.undo();
          return;
        }
        if ((isZ && e.shiftKey) || isY) {
          e.preventDefault();
          clearRecentFreehand();
          setLiveNodes(null);
          history.redo();
          return;
        }
      }

      if (isEditable(e.target) || mod || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'p' || e.code === 'KeyP') {
        e.preventDefault();
        handleSelectTool('pen');
      } else if (key === 'f' || e.code === 'KeyF') {
        e.preventDefault();
        handleSelectTool('freehand', true);
      } else if (key === 'v' || e.code === 'KeyV') {
        e.preventDefault();
        handleSelectTool('edit');
      } else if (key === 'h' || e.code === 'KeyH') {
        e.preventDefault();
        canvasRef.current?.fitToTrack();
      } else if (key === 'g' || e.code === 'KeyG') {
        e.preventDefault();
        setSnapToGrid((s) => {
          notify(t(!s ? 'toast.snapOn' : 'toast.snapOff'), 'info');
          return !s;
        });
      } else if (key === 'r' || e.code === 'KeyR') {
        e.preventDefault();
        handleReverseTrack();
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (tool === 'edit' && selectedNodeId) {
          e.preventDefault();
          handleDeleteNode(selectedNodeId);
        } else if (tool === 'pen' && !doc.closed && doc.nodes.length > 0) {
          e.preventDefault();
          handlePopLastNode();
        } else if (tool === 'pen' && doc.closed && selectedNodeId) {
          e.preventDefault();
          handleDeleteNode(selectedNodeId);
        }
      } else if (e.key === 'Escape') {
        if (calibration.active) {
          setCalibration((c) => ({ ...c, active: false, pointA: null, pointB: null }));
        } else if (isMovingReference) {
          setIsMovingReference(false);
        } else if (selectedNodeId) {
          setSelectedNodeId(null);
        } else if (activeDrawer) {
          setActiveDrawer(null);
        }
      } else if (
        tool === 'edit' &&
        selectedNodeId &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        const idx = doc.nodes.findIndex((n) => n.id === selectedNodeId);
        if (idx > 0) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const node = doc.nodes[idx];
          const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
          const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
          handleUpdateNodeCoords(node.id, node.x + dx, node.y + dy);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeDrawer,
    calibration.active,
    clearRecentFreehand,
    doc.closed,
    doc.nodes,
    handleDeleteNode,
    handlePopLastNode,
    handleReverseTrack,
    handleSelectTool,
    handleUpdateNodeCoords,
    history,
    importModalOpen,
    isMovingReference,
    notify,
    selectedNodeId,
    shortcutsOpen,
    tool,
  ]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b0e14] text-slate-100">
      <TopBar
        trackName={doc.metadata.name}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={() => {
          clearRecentFreehand();
          setLiveNodes(null);
          history.undo();
        }}
        onRedo={() => {
          clearRecentFreehand();
          setLiveNodes(null);
          history.redo();
        }}
        onReverse={handleReverseTrack}
        snapToGrid={snapToGrid}
        onToggleSnap={() => {
          setSnapToGrid((s) => {
            notify(t(!s ? 'toast.snapOn' : 'toast.snapOff'), 'info');
            return !s;
          });
        }}
        overlays={overlays}
        onChangeOverlays={(patch) => setOverlays((prev) => ({ ...prev, ...patch }))}
        onFitCamera={() => canvasRef.current?.fitToTrack()}
        onNewTrack={handleNewTrack}
        savedPresets={savedPresets}
        onLoadSavedPreset={handleLoadSavedPreset}
        onSavePreset={handleSavePreset}
        onDeleteSavedPreset={handleDeletePreset}
        onLoadRemoteCircuit={handleLoadRemoteCircuit}
        onOpenImport={() => {
          setImportInitialText('');
          setImportModalOpen(true);
        }}
        onDownloadJson={handleDownloadJson}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        hasPoints={doc.nodes.length > 0}
        rightPanelOpen={rightPanelOpen}
        onToggleRightPanel={() => setRightPanelOpen((o) => !o)}
      />

      <main className="relative flex flex-1 min-h-0 w-full overflow-hidden">
        <LeftToolbar
          tool={tool}
          activeDrawer={activeDrawer}
          onSelectTool={handleSelectTool}
          onToggleDrawer={handleToggleDrawer}
          nodes={activeNodes}
          closed={doc.closed}
          totalLengthMeters={totalLength}
          selectedNodeId={selectedNodeId}
          onStartNewContour={handleStartNewContour}
          onToggleClosed={handleToggleClosed}
          onPopLastNode={handlePopLastNode}
          onUpdateNodeCoords={handleUpdateNodeCoords}
          onSetNodeMode={handleSetNodeMode}
          onMakeStartNode={handleMakeStartNode}
          onDeleteNode={handleDeleteNode}
          onSmoothAllNodes={handleSmoothAllNodes}
          onScaleTrackToLength={handleScaleTrackToLength}
          freehandConfig={freehandConfig}
          onChangeFreehandConfig={handleChangeFreehandConfig}
          hasRecentFreehandStroke={hasRecentFreehand}
          generatorConfig={generatorConfig}
          onChangeGeneratorConfig={(patch) =>
            setGeneratorConfig((prev) => ({ ...prev, ...patch }))
          }
          onGenerateTrack={handleGenerateTrack}
          savedPresets={savedPresets}
          onLoadSavedPreset={handleLoadSavedPreset}
          onSavePreset={handleSavePreset}
          onDeleteSavedPreset={handleDeletePreset}
          referenceImage={referenceImage}
          onUploadReferenceFile={(file) => loadReferenceImageFile(file)}
          onUpdateReference={(patch) =>
            setReferenceImage((prev) => (prev ? { ...prev, ...patch } : null))
          }
          onRemoveReference={handleRemoveReference}
          isMovingReference={isMovingReference}
          onToggleMoveReference={() => setIsMovingReference((m) => !m)}
          calibration={calibration}
          onStartCalibration={() => {
            setIsMovingReference(false);
            setCalibration((c) => ({ ...c, active: true, pointA: null, pointB: null }));
          }}
          onCancelCalibration={() =>
            setCalibration((c) => ({ ...c, active: false, pointA: null, pointB: null }))
          }
          onChangeCalibrationMeters={(knownMeters) =>
            setCalibration((c) => ({ ...c, knownMeters }))
          }
          onApplyCalibration={handleApplyCalibration}
        />

        <TrackCanvas
          ref={canvasRef}
          nodes={doc.nodes}
          closed={doc.closed}
          renderPolyline={renderPolyline}
          sampledPoints={sampledPoints}
          intersectionPoints={stats.intersectionPoints}
          selectedNodeId={selectedNodeId}
          onSelectNode={setSelectedNodeId}
          tool={tool}
          snapToGrid={snapToGrid}
          overlays={overlays}
          sampling={sampling}
          freehandConfig={freehandConfig}
          referenceImage={referenceImage}
          isMovingReference={isMovingReference}
          onUpdateReferencePos={(x, y) =>
            setReferenceImage((prev) => (prev ? { ...prev, x, y } : null))
          }
          onShiftReference={handleShiftReference}
          calibration={calibration}
          onCalibrationPoint={handleCalibrationPoint}
          onCommitTrack={handleCommitTrack}
          onLiveNodesChange={setLiveNodes}
          onFreehandStrokeComplete={handleFreehandStrokeComplete}
          onDropJsonFile={handleDropJsonFile}
          onDropImageFile={loadReferenceImageFile}
          onNotify={notify}
          hasCustomDrawerOpen={activeDrawer !== null}
        />

        <RightPanel
          open={rightPanelOpen}
          metadata={doc.metadata}
          onChangeMetadata={handleChangeMetadata}
          closed={doc.closed}
          onToggleClosed={handleToggleClosed}
          sampling={sampling}
          onChangeSampling={(patch) => setSampling((prev) => ({ ...prev, ...patch }))}
          trackWidthMeters={overlays.trackWidthMeters}
          onChangeTrackWidth={(w) =>
            setOverlays((prev) => ({ ...prev, trackWidthMeters: w }))
          }
          stats={stats}
          trackJson={trackJson}
          jsonString={jsonString}
          onCopyJson={handleCopyJson}
          onDownloadJson={handleDownloadJson}
          onOpenImport={() => {
            setImportInitialText('');
            setImportModalOpen(true);
          }}
          canClose={doc.nodes.length >= 3}
        />
      </main>

      <ImportModal
        open={importModalOpen}
        initialText={importInitialText}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={handleConfirmImport}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <Toast toast={toast} />
    </div>
  );
};

export default App;
