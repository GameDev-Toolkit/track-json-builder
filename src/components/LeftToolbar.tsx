import React, { useRef, useState } from 'react';
import {
  Brush,
  Check,
  CornerDownRight,
  Dices,
  Eye,
  EyeOff,
  Flag,
  FolderGit2,
  ImagePlus,
  Lock,
  MousePointer2,
  Move,
  PenTool,
  RotateCcw,
  Ruler,
  Scale,
  Sparkles,
  Spline,
  Save,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import type { SavedPreset } from '../hooks/useSavedPresets';
import { useI18n, type TKey } from '../i18n';
import { CIRCUITS_REPO } from '../math/remotePresets';
import { dist } from '../math/vector';
import type {
  AnchorNode,
  CalibrationState,
  FreehandConfig,
  GeneratorConfig,
  GeneratorStyle,
  HandleMode,
  LeftDrawerTab,
  ReferenceImage,
  ToolMode,
} from '../types/track';

interface LeftToolbarProps {
  tool: ToolMode;
  activeDrawer: LeftDrawerTab;
  onSelectTool: (tool: ToolMode, openDrawer?: boolean) => void;
  onToggleDrawer: (tab: LeftDrawerTab) => void;
  // Track state for Pen & Node Edit
  nodes: AnchorNode[];
  closed: boolean;
  totalLengthMeters: number;
  selectedNodeId: string | null;
  onStartNewContour: () => void;
  onToggleClosed: () => void;
  onPopLastNode: () => void;
  onUpdateNodeCoords: (id: string, x: number, y: number) => void;
  onSetNodeMode: (id: string, mode: HandleMode) => void;
  onMakeStartNode: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onSmoothAllNodes: () => void;
  onScaleTrackToLength: (meters: number) => void;
  // Freehand
  freehandConfig: FreehandConfig;
  onChangeFreehandConfig: (patch: Partial<FreehandConfig>) => void;
  hasRecentFreehandStroke: boolean;
  // Generator
  generatorConfig: GeneratorConfig;
  onChangeGeneratorConfig: (patch: Partial<GeneratorConfig>) => void;
  onGenerateTrack: (randomizeSeed?: boolean, overrideCfg?: GeneratorConfig) => void;
  savedPresets: SavedPreset[];
  onLoadSavedPreset: (preset: SavedPreset) => void;
  onSavePreset: () => void;
  onDeleteSavedPreset: (id: string) => void;
  // Reference Image Overlay
  referenceImage: ReferenceImage | null;
  onUploadReferenceFile: (file: File) => void;
  onUpdateReference: (patch: Partial<ReferenceImage>) => void;
  onRemoveReference: () => void;
  isMovingReference: boolean;
  onToggleMoveReference: () => void;
  calibration: CalibrationState;
  onStartCalibration: () => void;
  onCancelCalibration: () => void;
  onChangeCalibrationMeters: (m: number) => void;
  onApplyCalibration: () => void;
}

const GENERATOR_STYLES: { id: GeneratorStyle; labelKey: TKey }[] = [
  { id: 'gp', labelKey: 'gen.gp' },
  { id: 'technical', labelKey: 'gen.technical' },
  { id: 'highspeed', labelKey: 'gen.highspeed' },
  { id: 'street', labelKey: 'gen.street' },
];

export const LeftToolbar: React.FC<LeftToolbarProps> = ({
  tool,
  activeDrawer,
  onSelectTool,
  onToggleDrawer,
  nodes,
  closed,
  totalLengthMeters,
  selectedNodeId,
  onStartNewContour,
  onToggleClosed,
  onPopLastNode,
  onUpdateNodeCoords,
  onSetNodeMode,
  onMakeStartNode,
  onDeleteNode,
  onSmoothAllNodes,
  onScaleTrackToLength,
  freehandConfig,
  onChangeFreehandConfig,
  hasRecentFreehandStroke,
  generatorConfig,
  onChangeGeneratorConfig,
  onGenerateTrack,
  savedPresets,
  onLoadSavedPreset,
  onSavePreset,
  onDeleteSavedPreset,
  referenceImage,
  onUploadReferenceFile,
  onUpdateReference,
  onRemoveReference,
  isMovingReference,
  onToggleMoveReference,
  calibration,
  onStartCalibration,
  onCancelCalibration,
  onChangeCalibrationMeters,
  onApplyCalibration,
}) => {
  const { t, formatNumber } = useI18n();
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [scaleTargetInput, setScaleTargetInput] = useState('5000');

  const selectedIndex = selectedNodeId
    ? nodes.findIndex((n) => n.id === selectedNodeId)
    : -1;
  const selectedNode = selectedIndex >= 0 ? nodes[selectedIndex] : null;
  const origin = nodes.length > 0 ? nodes[0] : { x: 0, y: 0 };

  const railButtons: {
    id: Exclude<LeftDrawerTab, null>;
    label: string;
    shortcut?: string;
    icon: React.FC<{ className?: string }>;
    isActive: boolean;
    hasBadge?: boolean;
    onClick: () => void;
    title: string;
  }[] = [
    {
      id: 'pen',
      label: t('rail.pen'),
      shortcut: 'P',
      icon: PenTool,
      isActive: tool === 'pen' && activeDrawer !== 'generator' && activeDrawer !== 'reference',
      onClick: () => {
        if (tool === 'pen') {
          onToggleDrawer(activeDrawer === 'pen' ? null : 'pen');
        } else {
          onSelectTool('pen', true);
        }
      },
      title: t('rail.penTitle'),
    },
    {
      id: 'freehand',
      label: t('rail.freehand'),
      shortcut: 'F',
      icon: Brush,
      isActive: tool === 'freehand' && activeDrawer !== 'generator' && activeDrawer !== 'reference',
      onClick: () => {
        if (tool === 'freehand') {
          onToggleDrawer(activeDrawer === 'freehand' ? null : 'freehand');
        } else {
          onSelectTool('freehand', true);
        }
      },
      title: t('rail.freehandTitle'),
    },
    {
      id: 'edit',
      label: t('rail.nodes'),
      shortcut: 'V',
      icon: MousePointer2,
      isActive: tool === 'edit' && activeDrawer !== 'generator' && activeDrawer !== 'reference',
      onClick: () => {
        if (tool === 'edit') {
          onToggleDrawer(activeDrawer === 'edit' ? null : 'edit');
        } else {
          onSelectTool('edit', true);
        }
      },
      title: t('rail.nodesTitle'),
    },
    {
      id: 'generator',
      label: t('rail.generator'),
      icon: Sparkles,
      isActive: activeDrawer === 'generator',
      onClick: () => onToggleDrawer(activeDrawer === 'generator' ? null : 'generator'),
      title: t('rail.generatorTitle'),
    },
    {
      id: 'reference',
      label: t('rail.map'),
      icon: ImagePlus,
      isActive: activeDrawer === 'reference',
      hasBadge: Boolean(referenceImage?.visible),
      onClick: () => onToggleDrawer(activeDrawer === 'reference' ? null : 'reference'),
      title: t('rail.mapTitle'),
    },
  ];

  const calibMeasured =
    calibration.pointA && calibration.pointB
      ? dist(calibration.pointA, calibration.pointB)
      : null;

  return (
    <aside className="relative z-20 flex h-full shrink-0 select-none">
      {/* Slim 62px Vertical Tool Rail */}
      <nav
        aria-label={t('rail.label')}
        className="flex w-[62px] flex-col items-center gap-1 border-r border-slate-800/90 bg-[#111620] px-1.5 py-2.5"
      >
        {railButtons.slice(0, 3).map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={btn.onClick}
              title={btn.title}
              className={`group relative flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2 px-1 transition-all cursor-pointer ${
                btn.isActive
                  ? 'bg-sky-500/18 text-sky-300 ring-1 ring-sky-400/45 shadow-sm'
                  : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-100'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span className="text-[10px] font-medium leading-none">{btn.label}</span>
              {btn.shortcut && (
                <span
                  className={`absolute top-1 right-1 font-mono text-[8px] leading-none ${
                    btn.isActive ? 'text-sky-300/80' : 'text-slate-600 group-hover:text-slate-400'
                  }`}
                >
                  {btn.shortcut}
                </span>
              )}
            </button>
          );
        })}

        <div className="my-1.5 h-px w-8 bg-slate-800" />

        {railButtons.slice(3).map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={btn.onClick}
              title={btn.title}
              className={`group relative flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2 px-1 transition-all cursor-pointer ${
                btn.isActive
                  ? 'bg-sky-500/18 text-sky-300 ring-1 ring-sky-400/45 shadow-sm'
                  : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-100'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span className="text-[10px] font-medium leading-none">{btn.label}</span>
              {btn.hasBadge && (
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Sleek Floating Contextual Tool Drawer (keeps canvas wide ~80%!) */}
      {activeDrawer && (
        <div className="absolute left-[70px] top-2.5 z-30 flex max-h-[calc(100%-64px)] w-[264px] flex-col rounded-xl border border-slate-700/75 bg-[#121722]/96 shadow-2xl backdrop-blur-md overflow-hidden">
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
            <span className="text-xs font-semibold text-slate-100">
              {activeDrawer === 'pen' && t('drawer.pen')}
              {activeDrawer === 'freehand' && t('drawer.freehand')}
              {activeDrawer === 'edit' && t('drawer.nodes')}
              {activeDrawer === 'generator' && t('drawer.generator')}
              {activeDrawer === 'reference' && t('drawer.reference')}
            </span>
            <button
              type="button"
              onClick={() => onToggleDrawer(null)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              title={t('drawer.collapse')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-y-auto p-3 space-y-3 text-xs">
            {/* 1. PEN / BEZIER */}
            {activeDrawer === 'pen' && (
              <>
                <div className="rounded-lg border border-slate-800 bg-[#0d111a] p-2.5 space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
                  <p>
                    <span className="font-semibold text-sky-300">{t('pen.hintClick')}</span> {t('pen.hintClickText')}
                  </p>
                  <p>
                    <span className="font-semibold text-sky-300">{t('pen.hintDrag')}</span> {t('pen.hintDragText')}
                  </p>
                  <p>
                    <span className="font-semibold text-sky-300">{t('pen.hintAlt')}</span> {t('pen.hintAltText')}
                  </p>
                  <p>
                    <span className="font-semibold text-emerald-300">{t('pen.hintSf')}</span> {t('pen.hintSfText')}
                  </p>
                </div>

                {closed && nodes.length >= 3 && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-2 text-[11px] text-emerald-200">
                    {t('pen.closedNotice')}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={onStartNewContour}
                    className="flex items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer"
                  >
                    <PenTool className="h-3 w-3" />
                    {t('pen.newContour')}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleClosed}
                    disabled={nodes.length < 3}
                    className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {closed ? t('pen.unclose') : t('pen.close')}
                  </button>
                </div>

                {!closed && nodes.length > 0 && (
                  <button
                    type="button"
                    onClick={onPopLastNode}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0d111a] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {t('pen.popLast', { count: nodes.length })}
                  </button>
                )}

                {nodes.length >= 3 && (
                  <button
                    type="button"
                    onClick={onSmoothAllNodes}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0d111a] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-sky-200 cursor-pointer"
                  >
                    <Spline className="h-3 w-3" />
                    {t('pen.smoothAll')}
                  </button>
                )}
              </>
            )}

            {/* 2. FREEHAND */}
            {activeDrawer === 'freehand' && (
              <>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t('freehand.introBefore')}{' '}
                  <span className="text-slate-200">{t('freehand.introRdp')}</span>{' '}
                  {t('freehand.introAnd')}{' '}
                  <span className="text-slate-200">{t('freehand.introChaikin')}</span>.
                </p>

                {hasRecentFreehandStroke && (
                  <div className="rounded-md border border-sky-500/30 bg-sky-950/35 px-2.5 py-1.5 text-[10.5px] text-sky-200">
                    {t('freehand.live')}
                  </div>
                )}

                <div className="space-y-2.5">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-400">{t('freehand.rdp')}</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {freehandConfig.rdpEpsilon} {t('common.m')}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={60}
                      step={1}
                      value={freehandConfig.rdpEpsilon}
                      onChange={(e) =>
                        onChangeFreehandConfig({ rdpEpsilon: Number(e.target.value) })
                      }
                      className="cad-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-400">{t('freehand.chaikin')}</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {t('freehand.iterations', { count: freehandConfig.chaikinIterations })}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      step={1}
                      value={freehandConfig.chaikinIterations}
                      onChange={(e) =>
                        onChangeFreehandConfig({ chaikinIterations: Number(e.target.value) })
                      }
                      className="cad-slider"
                    />
                  </div>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-slate-200 cursor-pointer pt-0.5">
                    <span>{t('freehand.fitHandles')}</span>
                    <input
                      type="checkbox"
                      checked={freehandConfig.smoothHandles}
                      onChange={(e) =>
                        onChangeFreehandConfig({ smoothHandles: e.target.checked })
                      }
                      className="h-3.5 w-3.5 accent-sky-400 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-slate-200 cursor-pointer">
                    <span>{t('freehand.autoClose')}</span>
                    <input
                      type="checkbox"
                      checked={freehandConfig.autoClose}
                      onChange={(e) =>
                        onChangeFreehandConfig({ autoClose: e.target.checked })
                      }
                      className="h-3.5 w-3.5 accent-sky-400 cursor-pointer"
                    />
                  </label>
                </div>
              </>
            )}

            {/* 3. NODE EDIT */}
            {activeDrawer === 'edit' && (
              <>
                {selectedNode ? (
                  <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0d111a] p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-100">
                        {t('nodes.selected', { index: selectedIndex })}{' '}
                        {selectedIndex === 0 && (
                          <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9.5px] text-emerald-300">
                            START
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {selectedNode.mode}
                      </span>
                    </div>

                    {/* Editable relative coords */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-mono text-rose-300/80 mb-0.5">
                          {t('nodes.x')}
                        </label>
                        <input
                          type="number"
                          step={1}
                          disabled={selectedIndex === 0}
                          value={Number((selectedNode.x - origin.x).toFixed(2))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              onUpdateNodeCoords(selectedNode.id, origin.x + val, selectedNode.y);
                            }
                          }}
                          className="w-full rounded border border-slate-700/80 bg-[#090c12] px-2 py-1 font-mono text-[11px] text-slate-100 tabular-nums disabled:opacity-50 focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-mono text-emerald-300/80 mb-0.5">
                          {t('nodes.y')}
                        </label>
                        <input
                          type="number"
                          step={1}
                          disabled={selectedIndex === 0}
                          value={Number((selectedNode.y - origin.y).toFixed(2))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              onUpdateNodeCoords(selectedNode.id, selectedNode.x, origin.y + val);
                            }
                          }}
                          className="w-full rounded border border-slate-700/80 bg-[#090c12] px-2 py-1 font-mono text-[11px] text-slate-100 tabular-nums disabled:opacity-50 focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Node curve mode */}
                    <div>
                      <span className="block text-[10px] text-slate-400 mb-1">
                        {t('nodes.modeTitle')}
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['corner', t('nodes.corner'), CornerDownRight],
                            ['smooth', t('nodes.smooth'), Spline],
                            ['symmetric', t('nodes.symmetric'), Move],
                          ] as const
                        ).map(([mode, label, Icon]) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => onSetNodeMode(selectedNode.id, mode)}
                            className={`flex flex-col items-center gap-0.5 rounded border py-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                              selectedNode.mode === mode
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-slate-700/70 bg-[#090c12] text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <Icon className="h-3 w-3" />
                            <span>{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex gap-1.5 pt-0.5">
                      {closed && selectedIndex > 0 && (
                        <button
                          type="button"
                          onClick={() => onMakeStartNode(selectedNode.id)}
                          className="flex flex-1 items-center justify-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 py-1.5 text-[10.5px] font-medium text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                          title={t('nodes.makeStartTitle')}
                        >
                          <Flag className="h-3 w-3" />
                          {t('nodes.makeStart')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteNode(selectedNode.id)}
                        className="flex flex-1 items-center justify-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 py-1.5 text-[10.5px] font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        title={t('nodes.deleteTitle')}
                      >
                        <Trash2 className="h-3 w-3" />
                        {t('common.delete')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-800 bg-[#0d111a] p-2.5 text-[11px] text-slate-400 leading-relaxed">
                    {t('nodes.emptyHint')}
                  </div>
                )}

                {/* Track-wide utilities */}
                <div className="border-t border-slate-800 pt-2.5 space-y-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {t('nodes.scale')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min={200}
                        max={25000}
                        step={50}
                        value={scaleTargetInput}
                        onChange={(e) => setScaleTargetInput(e.target.value)}
                        placeholder={String(Math.round(totalLengthMeters || 5000))}
                        className="w-full rounded-md border border-slate-700/80 bg-[#090c12] px-2 py-1 pr-7 font-mono text-[11px] text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
                        {t('common.m')}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={nodes.length < 2}
                      onClick={() => {
                        const target = parseFloat(scaleTargetInput);
                        if (Number.isFinite(target) && target >= 100) {
                          onScaleTrackToLength(target);
                        }
                      }}
                      className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      title={t('nodes.scaleApplyTitle')}
                    >
                      <Scale className="h-3 w-3 text-sky-400" />
                      {t('nodes.scaleSet')}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={nodes.length < 3}
                    onClick={onSmoothAllNodes}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0d111a] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-sky-200 disabled:opacity-40 cursor-pointer"
                  >
                    <Spline className="h-3 w-3" />
                    {t('nodes.smoothAll')}
                  </button>
                </div>
              </>
            )}

            {/* 4. PROCEDURAL TRACK GENERATOR */}
            {activeDrawer === 'generator' && (
              <>
                <div>
                  <span className="block text-[10.5px] text-slate-400 mb-1.5">
                    {t('gen.style')}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {GENERATOR_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          const next = { ...generatorConfig, style: st.id };
                          onChangeGeneratorConfig({ style: st.id });
                          onGenerateTrack(false, next);
                        }}
                        className={`rounded-md border py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          generatorConfig.style === st.id
                            ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                            : 'border-slate-800 bg-[#0d111a] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {t(st.labelKey)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">{t('gen.turns')}</span>
                    <span className="font-mono text-slate-100 tabular-nums">
                      {generatorConfig.turns}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={26}
                    step={1}
                    value={generatorConfig.turns}
                    onChange={(e) =>
                      onChangeGeneratorConfig({ turns: Number(e.target.value) })
                    }
                    className="cad-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">{t('gen.complexity')}</span>
                    <span className="font-mono text-slate-100 tabular-nums">
                      {Math.round(generatorConfig.complexity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.12}
                    max={0.9}
                    step={0.02}
                    value={generatorConfig.complexity}
                    onChange={(e) =>
                      onChangeGeneratorConfig({ complexity: Number(e.target.value) })
                    }
                    className="cad-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">{t('gen.targetLength')}</span>
                    <span className="font-mono text-slate-100 tabular-nums">
                      {formatNumber(generatorConfig.targetLength)} {t('common.m')}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={800}
                    max={8500}
                    step={100}
                    value={generatorConfig.targetLength}
                    onChange={(e) =>
                      onChangeGeneratorConfig({ targetLength: Number(e.target.value) })
                    }
                    className="cad-slider"
                  />
                  <div className="mt-1.5 flex gap-1">
                    {[1200, 3500, 5200, 7000].map((lenM) => (
                      <button
                        key={lenM}
                        type="button"
                        onClick={() => onChangeGeneratorConfig({ targetLength: lenM })}
                        className={`flex-1 rounded border py-0.5 font-mono text-[10px] tabular-nums cursor-pointer transition-colors ${
                          generatorConfig.targetLength === lenM
                            ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                            : 'border-slate-800 bg-[#0d111a] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {formatNumber(lenM / 1000, 1)}k
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    {t('gen.seed')}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={9999999}
                      value={generatorConfig.seed}
                      onChange={(e) => {
                        const s = Math.max(1, Math.floor(Number(e.target.value) || 1));
                        onChangeGeneratorConfig({ seed: s });
                      }}
                      className="flex-1 rounded-md border border-slate-700/80 bg-[#090c12] px-2.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onGenerateTrack(true)}
                      className="flex items-center justify-center rounded-md border border-slate-700 bg-slate-800 px-2.5 text-slate-200 hover:bg-slate-700 hover:text-sky-300 cursor-pointer"
                      title={t('gen.randomSeed')}
                    >
                      <Dices className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onGenerateTrack(false)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer shadow-sm shadow-sky-500/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {t('gen.generate')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onGenerateTrack(true)}
                    className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-2 text-[11px] font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
                    title={t('gen.newTitle')}
                  >
                    {t('gen.new')}
                  </button>
                </div>

                <div className="border-t border-slate-800 pt-2.5 space-y-1">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      {t('gen.presetsTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={onSavePreset}
                      className="flex items-center gap-1 rounded border border-slate-700/70 bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-200 hover:bg-slate-800 hover:text-sky-300 transition-colors cursor-pointer"
                      title={t('topbar.saveCurrentHint')}
                    >
                      <Save className="h-2.5 w-2.5" />
                      {t('common.save')}
                    </button>
                  </div>
                  {savedPresets.length === 0 && (
                    <p className="px-0.5 pb-1 text-[9.5px] leading-snug text-slate-500">
                      {t('gen.presetsEmpty')}
                    </p>
                  )}
                  {savedPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="group flex items-stretch rounded-md border border-slate-800/80 bg-[#0d111a] hover:border-slate-700 hover:bg-slate-800/70 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onLoadSavedPreset(preset)}
                        className="flex min-w-0 flex-1 items-center justify-between px-2.5 py-1.5 text-left cursor-pointer"
                      >
                        <span className="truncate text-[11px] font-medium text-slate-200">
                          {preset.name}
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-[9.5px] text-slate-500">
                          {t('common.nodesShort')} {preset.nodeCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedPreset(preset.id)}
                        className="flex w-6 shrink-0 items-center justify-center text-slate-600 opacity-0 transition-all hover:text-rose-300 group-hover:opacity-100 cursor-pointer"
                        title={t('presets.delete', { name: preset.name })}
                        aria-label={t('presets.delete', { name: preset.name })}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  <a
                    href={CIRCUITS_REPO.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 flex items-center justify-between gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-[10.5px] font-medium text-emerald-300 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                    title={t('topbar.readyTracksTitle')}
                  >
                    <span className="flex items-center gap-1.5">
                      <FolderGit2 className="h-3 w-3" />
                      {t('topbar.catalogFooter')}
                    </span>
                    <span className="font-mono text-[9px] text-emerald-400/70">↗</span>
                  </a>
                  <p className="px-0.5 pt-1 text-[9.5px] leading-snug text-slate-500">
                    {t('gen.githubHint')}
                  </p>
                </div>
              </>
            )}

            {/* 5. REFERENCE IMAGE OVERLAY */}
            {activeDrawer === 'reference' && (
              <>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.svg,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUploadReferenceFile(f);
                    e.target.value = '';
                  }}
                />

                {!referenceImage ? (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {t('ref.introBefore')} <span className="text-sky-300">{t('ref.introTool')}</span>.
                    </p>
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-[#0d111a] py-6 px-3 text-slate-300 hover:border-sky-500/60 hover:bg-sky-500/5 transition-colors cursor-pointer"
                    >
                      <Upload className="h-5 w-5 text-sky-400" />
                      <span className="text-xs font-medium">{t('ref.upload')}</span>
                      <span className="text-[10px] text-slate-500">
                        {t('ref.dropHint')}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* File header + visibility / lock */}
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#0d111a] px-2.5 py-1.5">
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-medium text-slate-200">
                          {referenceImage.name}
                        </div>
                        <div className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                          {referenceImage.naturalWidth}×{referenceImage.naturalHeight} {t('common.px')} ·{' '}
                          {formatNumber(Math.round(referenceImage.naturalWidth * referenceImage.metersPerPixel))} {t('common.m')}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateReference({ visible: !referenceImage.visible })}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                          title={referenceImage.visible ? t('ref.hide') : t('ref.show')}
                        >
                          {referenceImage.visible ? (
                            <Eye className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateReference({ locked: !referenceImage.locked })}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                          title={referenceImage.locked ? t('ref.unlock') : t('ref.lock')}
                        >
                          {referenceImage.locked ? (
                            <Lock className="h-3.5 w-3.5 text-amber-400" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Drag on canvas button */}
                    <button
                      type="button"
                      disabled={referenceImage.locked}
                      onClick={onToggleMoveReference}
                      className={`flex w-full items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                        isMovingReference
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      <Move className="h-3.5 w-3.5" />
                      {isMovingReference ? t('ref.finishMove') : t('ref.moveOnCanvas')}
                    </button>

                    {/* Opacity */}
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-slate-400">{t('ref.opacity')}</span>
                        <span className="font-mono text-slate-100 tabular-nums">
                          {Math.round(referenceImage.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={referenceImage.opacity}
                        onChange={(e) =>
                          onUpdateReference({ opacity: Number(e.target.value) })
                        }
                        className="cad-slider"
                      />
                    </div>

                    {/* Scale (meters per pixel + width in meters) */}
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-slate-400">{t('ref.scale')}</span>
                        <span className="font-mono text-slate-100 tabular-nums">
                          {referenceImage.metersPerPixel.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={10}
                        step={0.05}
                        value={Math.min(referenceImage.metersPerPixel, 10)}
                        onChange={(e) =>
                          onUpdateReference({ metersPerPixel: Number(e.target.value) })
                        }
                        className="cad-slider"
                      />
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-500 shrink-0">{t('ref.widthLabel')}</span>
                        <input
                          type="number"
                          min={50}
                          max={30000}
                          step={50}
                          value={Math.round(referenceImage.naturalWidth * referenceImage.metersPerPixel)}
                          onChange={(e) => {
                            const w = parseFloat(e.target.value);
                            if (Number.isFinite(w) && w >= 20 && referenceImage.naturalWidth > 0) {
                              onUpdateReference({ metersPerPixel: w / referenceImage.naturalWidth });
                            }
                          }}
                          className="w-full rounded border border-slate-700/80 bg-[#090c12] px-2 py-0.5 font-mono text-[11px] text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* 2-point Scale Calibration */}
                    <div className="rounded-lg border border-amber-500/25 bg-amber-950/20 p-2 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-[10.5px] font-medium text-amber-200">
                          <Ruler className="h-3 w-3" />
                          {t('ref.calibrate')}
                        </span>
                        {!calibration.active ? (
                          <button
                            type="button"
                            onClick={onStartCalibration}
                            className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                          >
                            {t('ref.start')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onCancelCalibration}
                            className="text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            {t('common.cancel')}
                          </button>
                        )}
                      </div>

                      {calibration.active && (
                        <div className="space-y-1.5 text-[10.5px]">
                          <div className="text-amber-200/80">
                            {!calibration.pointA
                              ? t('ref.stepA')
                              : !calibration.pointB
                                ? t('ref.stepB')
                                : t('ref.segment', {
                                    meters: Number(calibMeasured?.toFixed(1)),
                                  })}
                          </div>
                          {calibMeasured !== null && calibMeasured > 0.1 && (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={20000}
                                value={calibration.knownMeters}
                                onChange={(e) =>
                                  onChangeCalibrationMeters(Number(e.target.value) || 0)
                                }
                                className="flex-1 rounded border border-amber-500/40 bg-[#090c12] px-2 py-1 font-mono text-[11px] text-amber-100 tabular-nums focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={onApplyCalibration}
                                className="flex items-center gap-1 rounded bg-amber-500 px-2 py-1 text-[10.5px] font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer"
                              >
                                <Check className="h-3 w-3" />
                                {t('ref.ok')}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Rotation */}
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-slate-400">{t('ref.rotation')}</span>
                        <span className="font-mono text-slate-100 tabular-nums">
                          {referenceImage.rotationDeg.toFixed(0)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={referenceImage.rotationDeg}
                        onChange={(e) =>
                          onUpdateReference({ rotationDeg: Number(e.target.value) })
                        }
                        className="cad-slider"
                      />
                      <div className="mt-1 flex gap-1">
                        {[-90, 0, 90].map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            onClick={() => onUpdateReference({ rotationDeg: deg })}
                            className="flex-1 rounded border border-slate-800 bg-[#0d111a] py-0.5 font-mono text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            {deg > 0 ? `+${deg}°` : `${deg}°`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Offset X / Y */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-mono text-slate-500 mb-0.5">
                          {t('ref.shiftX')}
                        </label>
                        <input
                          type="number"
                          step={10}
                          value={Math.round(referenceImage.x)}
                          onChange={(e) =>
                            onUpdateReference({ x: Number(e.target.value) || 0 })
                          }
                          className="w-full rounded border border-slate-700/80 bg-[#090c12] px-2 py-1 font-mono text-[11px] text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-mono text-slate-500 mb-0.5">
                          {t('ref.shiftY')}
                        </label>
                        <input
                          type="number"
                          step={10}
                          value={Math.round(referenceImage.y)}
                          onChange={(e) =>
                            onUpdateReference({ y: Number(e.target.value) || 0 })
                          }
                          className="w-full rounded border border-slate-700/80 bg-[#090c12] px-2 py-1 font-mono text-[11px] text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Replace / Remove */}
                    <div className="flex gap-1.5 border-t border-slate-800 pt-2">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="flex-1 rounded-md border border-slate-700 bg-slate-800/80 py-1.5 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
                      >
                        {t('ref.replace')}
                      </button>
                      <button
                        type="button"
                        onClick={onRemoveReference}
                        className="flex items-center justify-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        {t('common.delete')}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
