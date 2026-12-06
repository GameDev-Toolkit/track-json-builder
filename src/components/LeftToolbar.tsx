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
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { TRACK_PRESETS, type TrackPreset } from '../math/presets';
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
  onLoadPreset: (preset: TrackPreset) => void;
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

const GENERATOR_STYLES: { id: GeneratorStyle; label: string }[] = [
  { id: 'gp', label: 'Гран-при' },
  { id: 'technical', label: 'Техничная' },
  { id: 'highspeed', label: 'Скоростная' },
  { id: 'street', label: 'Городская' },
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
  onLoadPreset,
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
      label: 'Перо',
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
      title: 'Перо / Сплайн Безье (P) — клик ставит точку, drag вытягивает касательные',
    },
    {
      id: 'freehand',
      label: 'Кисть',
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
      title: 'Свободное рисование (F) — RDP + сглаживание Чайкина',
    },
    {
      id: 'edit',
      label: 'Узлы',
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
      title: 'Редактирование точек (V) — сдвиг, добавление на сегмент, удаление, угол/дуга',
    },
    {
      id: 'generator',
      label: 'Генер.',
      icon: Sparkles,
      isActive: activeDrawer === 'generator',
      onClick: () => onToggleDrawer(activeDrawer === 'generator' ? null : 'generator'),
      title: 'Процедурный генератор случайных гоночных трасс',
    },
    {
      id: 'reference',
      label: 'Карта',
      icon: ImagePlus,
      isActive: activeDrawer === 'reference',
      hasBadge: Boolean(referenceImage?.visible),
      onClick: () => onToggleDrawer(activeDrawer === 'reference' ? null : 'reference'),
      title: 'Подложка (Reference Image Overlay) — PNG / JPG / SVG',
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
        aria-label="Инструменты редактора"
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
              {activeDrawer === 'pen' && 'Перо / Сплайн Безье'}
              {activeDrawer === 'freehand' && 'Свободное рисование'}
              {activeDrawer === 'edit' && 'Редактирование точек'}
              {activeDrawer === 'generator' && 'Процедурный генератор'}
              {activeDrawer === 'reference' && 'Фоновая подложка'}
            </span>
            <button
              type="button"
              onClick={() => onToggleDrawer(null)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              title="Свернуть панель"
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
                    <span className="font-semibold text-sky-300">Клик</span> — добавить угловой узел.
                  </p>
                  <p>
                    <span className="font-semibold text-sky-300">Клик + Drag</span> — вытянуть касательные для плавной дуги.
                  </p>
                  <p>
                    <span className="font-semibold text-sky-300">Alt + Drag</span> — независимая касательная.
                  </p>
                  <p>
                    <span className="font-semibold text-emerald-300">Клик по S/F (0,0)</span> — замкнуть круг.
                  </p>
                </div>

                {closed && nodes.length >= 3 && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-2 text-[11px] text-emerald-200">
                    Текущий контур замкнут. Кликните по любому сегменту, чтобы вставить точку, или начните новый контур.
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={onStartNewContour}
                    className="flex items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer"
                  >
                    <PenTool className="h-3 w-3" />
                    Новый контур
                  </button>
                  <button
                    type="button"
                    onClick={onToggleClosed}
                    disabled={nodes.length < 3}
                    className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {closed ? 'Разомкнуть' : 'Замкнуть'}
                  </button>
                </div>

                {!closed && nodes.length > 0 && (
                  <button
                    type="button"
                    onClick={onPopLastNode}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0d111a] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Убрать последнюю точку ({nodes.length})
                  </button>
                )}

                {nodes.length >= 3 && (
                  <button
                    type="button"
                    onClick={onSmoothAllNodes}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0d111a] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-sky-200 cursor-pointer"
                  >
                    <Spline className="h-3 w-3" />
                    Авто-сгладить все углы
                  </button>
                )}
              </>
            )}

            {/* 2. FREEHAND */}
            {activeDrawer === 'freehand' && (
              <>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Зажмите ЛКМ и нарисуйте трассу одним движением. Автоматически применяются алгоритмы{' '}
                  <span className="text-slate-200">Рамера–Дугласа–Пекера</span> и{' '}
                  <span className="text-slate-200">Чайкина</span>.
                </p>

                {hasRecentFreehandStroke && (
                  <div className="rounded-md border border-sky-500/30 bg-sky-950/35 px-2.5 py-1.5 text-[10.5px] text-sky-200">
                    Живая настройка: двигайте ползунки ниже, чтобы пересчитать только что нарисованный штрих!
                  </div>
                )}

                <div className="space-y-2.5">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-400">Упрощение RDP (ε)</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {freehandConfig.rdpEpsilon} м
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
                      <span className="text-slate-400">Сглаживание Чайкина</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {freehandConfig.chaikinIterations} итер.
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
                    <span>Подогнать касательные Безье</span>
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
                    <span>Авто-замыкание у старта</span>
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
                        Узел #{selectedIndex}{' '}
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
                          X (м)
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
                          Y (м)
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
                        Тип вершины (или 2× клик)
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['corner', 'Угол', CornerDownRight],
                            ['smooth', 'Дуга', Spline],
                            ['symmetric', 'Симм.', Move],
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
                          title="Назначить этот узел точкой старта (0, 0)"
                        >
                          <Flag className="h-3 w-3" />
                          Старт (0,0)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteNode(selectedNode.id)}
                        className="flex flex-1 items-center justify-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 py-1.5 text-[10.5px] font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        title="Удалить узел (Del)"
                      >
                        <Trash2 className="h-3 w-3" />
                        Удалить
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-800 bg-[#0d111a] p-2.5 text-[11px] text-slate-400 leading-relaxed">
                    Выберите опорную точку на холсте для точной правки, перетащите сегмент или кликните по кривой, чтобы вставить новый узел.
                  </div>
                )}

                {/* Track-wide utilities */}
                <div className="border-t border-slate-800 pt-2.5 space-y-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Масштаб всей трассы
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
                        м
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
                      title="Пропорционально подогнать длину трассы в метрах"
                    >
                      <Scale className="h-3 w-3 text-sky-400" />
                      Задать
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={nodes.length < 3}
                    onClick={onSmoothAllNodes}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0d111a] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-sky-200 disabled:opacity-40 cursor-pointer"
                  >
                    <Spline className="h-3 w-3" />
                    Сгладить все углы (Catmull-Rom)
                  </button>
                </div>
              </>
            )}

            {/* 4. PROCEDURAL TRACK GENERATOR */}
            {activeDrawer === 'generator' && (
              <>
                <div>
                  <span className="block text-[10.5px] text-slate-400 mb-1.5">
                    Характер автодрома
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
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Поворотов (опорных)</span>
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
                    <span className="text-slate-400">Сложность / извилистость</span>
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
                    <span className="text-slate-400">Целевая длина круга</span>
                    <span className="font-mono text-slate-100 tabular-nums">
                      {generatorConfig.targetLength.toLocaleString('ru-RU')} м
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
                        {(lenM / 1000).toFixed(1)}к
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Seed (детерминированный)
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
                      title="Случайный Seed и генерация"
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
                    Сгенерировать
                  </button>
                  <button
                    type="button"
                    onClick={() => onGenerateTrack(true)}
                    className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-2 text-[11px] font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
                    title="Новый случайный трек"
                  >
                    Новый
                  </button>
                </div>

                <div className="border-t border-slate-800 pt-2.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Готовые пресеты
                  </div>
                  {TRACK_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onLoadPreset(preset)}
                      className="flex w-full items-center justify-between rounded-md border border-slate-800/80 bg-[#0d111a] px-2.5 py-1.5 text-left hover:border-slate-700 hover:bg-slate-800/70 transition-colors cursor-pointer"
                    >
                      <span className="text-[11px] font-medium text-slate-200 truncate">
                        {preset.label}
                      </span>
                      <span className="ml-2 shrink-0 font-mono text-[9.5px] text-slate-500">
                        {preset.subtitle.split('·')[1]?.trim()}
                      </span>
                    </button>
                  ))}
                  <a
                    href={CIRCUITS_REPO.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 flex items-center justify-between gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-[10.5px] font-medium text-emerald-300 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                    title="Полный каталог готовых трасс в JSON на GitHub"
                  >
                    <span className="flex items-center gap-1.5">
                      <FolderGit2 className="h-3 w-3" />
                      Готовые трассы на GitHub
                    </span>
                    <span className="font-mono text-[9px] text-emerald-400/70">↗</span>
                  </a>
                  <p className="px-0.5 pt-1 text-[9.5px] leading-snug text-slate-500">
                    Полный каталог (239+ трасс) подгружается в меню «Трек» → «Каталог с GitHub».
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
                      Загрузите схему или спутниковый снимок автодрома (PNG, JPG, SVG), откалибруйте масштаб под реальные метры и обводите инструментом <span className="text-sky-300">Перо</span>.
                    </p>
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-[#0d111a] py-6 px-3 text-slate-300 hover:border-sky-500/60 hover:bg-sky-500/5 transition-colors cursor-pointer"
                    >
                      <Upload className="h-5 w-5 text-sky-400" />
                      <span className="text-xs font-medium">Загрузить изображение</span>
                      <span className="text-[10px] text-slate-500">
                        или перетащите файл на холст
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
                          {referenceImage.naturalWidth}×{referenceImage.naturalHeight} px ·{' '}
                          {Math.round(referenceImage.naturalWidth * referenceImage.metersPerPixel)} м
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateReference({ visible: !referenceImage.visible })}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                          title={referenceImage.visible ? 'Скрыть' : 'Показать'}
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
                          title={referenceImage.locked ? 'Разблокировать' : 'Заблокировать позицию'}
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
                      {isMovingReference ? 'Завершить перемещение' : 'Двигать на холсте'}
                    </button>

                    {/* Opacity */}
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-slate-400">Прозрачность (Opacity)</span>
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
                        <span className="text-slate-400">Масштаб (м/пикс)</span>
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
                        <span className="text-[10px] text-slate-500 shrink-0">Ширина (м):</span>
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
                          Калибровка по 2 точкам
                        </span>
                        {!calibration.active ? (
                          <button
                            type="button"
                            onClick={onStartCalibration}
                            className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                          >
                            Начать
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onCancelCalibration}
                            className="text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            Отмена
                          </button>
                        )}
                      </div>

                      {calibration.active && (
                        <div className="space-y-1.5 text-[10.5px]">
                          <div className="text-amber-200/80">
                            {!calibration.pointA
                              ? '1. Кликните точку A на линейке карты'
                              : !calibration.pointB
                                ? '2. Кликните точку B на карте'
                                : `Отрезок: ${calibMeasured?.toFixed(1)} м → задайте реальную длину:`}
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
                                ОК
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Rotation */}
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-slate-400">Поворот</span>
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
                          Сдвиг X (м)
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
                          Сдвиг Y (м)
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
                        Заменить
                      </button>
                      <button
                        type="button"
                        onClick={onRemoveReference}
                        className="flex items-center justify-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        Удалить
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
