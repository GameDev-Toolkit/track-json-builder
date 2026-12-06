import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  Download,
  FilePlus2,
  Grid3x3,
  Keyboard,
  Layers,
  Magnet,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  Undo2,
  Upload,
} from 'lucide-react';
import { TRACK_PRESETS, type TrackPreset } from '../math/presets';
import type { CanvasOverlayOptions } from '../types/track';

interface TopBarProps {
  trackName: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReverse: () => void;
  snapToGrid: boolean;
  onToggleSnap: () => void;
  overlays: CanvasOverlayOptions;
  onChangeOverlays: (patch: Partial<CanvasOverlayOptions>) => void;
  onFitCamera: () => void;
  onNewTrack: () => void;
  onLoadPreset: (preset: TrackPreset) => void;
  onOpenImport: () => void;
  onDownloadJson: () => void;
  onOpenShortcuts: () => void;
  hasPoints: boolean;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onReverse,
  snapToGrid,
  onToggleSnap,
  overlays,
  onChangeOverlays,
  onFitCamera,
  onNewTrack,
  onLoadPreset,
  onOpenImport,
  onDownloadJson,
  onOpenShortcuts,
  hasPoints,
  rightPanelOpen,
  onToggleRightPanel,
}) => {
  const [openMenu, setOpenMenu] = useState<'presets' | 'layers' | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  return (
    <header className="relative z-30 flex h-11 shrink-0 items-center justify-between border-b border-slate-800/90 bg-[#111620] px-2.5 select-none">
      {/* Brand + File/Presets */}
      <div className="flex items-center gap-2" ref={menuWrapRef}>
        <div className="flex items-center gap-2 pr-1.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-sky-500/20 to-emerald-500/20 border border-sky-400/30">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
              <path
                d="M5 17.5C3.5 12.5 6.8 6.5 12.6 6.5c4 0 5.6 3.2 3.2 5.4-1.8 1.6-1 5 2.7 5.2"
                stroke="#38bdf8"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="5.2" cy="17.5" r="2.3" fill="#10b981" />
            </svg>
          </div>
          <div className="hidden sm:flex flex-col leading-none">
            <span className="text-[12.5px] font-semibold tracking-tight text-slate-100">
              Track JSON Builder
            </span>
            <span className="text-[9.5px] font-mono text-slate-500 tracking-wide">
              2D CIRCUIT CAD
            </span>
          </div>
        </div>

        <div className="hidden sm:block h-5 w-px bg-slate-800" />

        {/* Presets / New menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'presets' ? null : 'presets')}
            className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors cursor-pointer ${
              openMenu === 'presets'
                ? 'border-sky-500/50 bg-sky-500/10 text-sky-200'
                : 'border-slate-700/60 bg-slate-800/50 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <span>Трек</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {openMenu === 'presets' && (
            <div className="absolute left-0 top-full mt-1.5 w-64 rounded-lg border border-slate-700/80 bg-[#141a26] p-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  onNewTrack();
                  setOpenMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-sky-300 hover:bg-sky-500/15 transition-colors cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
                <div>
                  <div>Новый пустой холст</div>
                  <div className="text-[10px] font-normal text-slate-400">
                    Очистить точки и начать с (0, 0)
                  </div>
                </div>
              </button>

              <div className="my-1 border-t border-slate-800" />
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Пресеты трасс
              </div>

              {TRACK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onLoadPreset(preset);
                    setOpenMenu(null);
                  }}
                  className="flex w-full flex-col rounded-md px-2.5 py-1.5 text-left hover:bg-slate-800/80 transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-slate-100">{preset.label}</span>
                  <span className="text-[10px] text-slate-400 font-mono">{preset.subtitle}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Layers / Overlays popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'layers' ? null : 'layers')}
            className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors cursor-pointer ${
              openMenu === 'layers'
                ? 'border-sky-500/50 bg-sky-500/10 text-sky-200'
                : 'border-transparent text-slate-300 hover:bg-slate-800/80 hover:text-slate-100'
            }`}
            title="Слои отображения на холсте"
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Вид</span>
          </button>

          {openMenu === 'layers' && (
            <div className="absolute left-0 top-full mt-1.5 w-60 rounded-lg border border-slate-700/80 bg-[#141a26] p-2.5 shadow-2xl space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Отображение холста
              </div>
              {(
                [
                  ['showGrid', 'Координатная сетка'],
                  ['showDirectionArrows', 'Стрелки направления'],
                  ['showKerbs', 'Поребрики (апексы)'],
                  ['showNodes', 'Опорные узлы сплайна'],
                  ['showSamplePoints', 'Точки выборки JSON'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer py-0.5 hover:text-white"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={overlays[key]}
                    onChange={(e) => onChangeOverlays({ [key]: e.target.checked })}
                    className="h-3.5 w-3.5 accent-sky-400 rounded cursor-pointer"
                  />
                </label>
              ))}
              <div className="border-t border-slate-800 pt-2">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Ширина полотна</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {overlays.trackWidthMeters} м
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={24}
                  step={1}
                  value={overlays.trackWidthMeters}
                  onChange={(e) =>
                    onChangeOverlays({ trackWidthMeters: Number(e.target.value) })
                  }
                  className="cad-slider"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center CAD quick controls */}
      <div className="flex items-center gap-1">
        <div className="flex items-center rounded-md border border-slate-800 bg-[#0d1119] p-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="flex h-6 w-7 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
            title="Отменить (Ctrl+Z)"
            aria-label="Отменить"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="flex h-6 w-7 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
            title="Повторить (Ctrl+Shift+Z)"
            aria-label="Повторить"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleSnap}
          className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors cursor-pointer ${
            snapToGrid
              ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
              : 'border-slate-800 bg-[#0d1119] text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
          title="Привязка к сетке (G)"
        >
          {snapToGrid ? (
            <Magnet className="h-3.5 w-3.5 text-sky-400" />
          ) : (
            <Grid3x3 className="h-3.5 w-3.5" />
          )}
          <span className="hidden lg:inline">Привязка</span>
        </button>

        <button
          type="button"
          onClick={onReverse}
          disabled={!hasPoints}
          className="flex h-7 items-center gap-1.5 rounded-md border border-slate-800 bg-[#0d1119] px-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
          title="Инвертировать направление движения (R)"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Реверс</span>
        </button>

        <button
          type="button"
          onClick={onFitCamera}
          className="hidden sm:flex h-7 items-center gap-1.5 rounded-md border border-slate-800 bg-[#0d1119] px-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          title="Центрировать камеру на трассе (H)"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Центр</span>
        </button>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="hidden md:flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
          title="Горячие клавиши (?)"
          aria-label="Горячие клавиши"
        >
          <Keyboard className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenImport}
          className="flex h-7 items-center gap-1.5 rounded-md border border-slate-700/70 bg-slate-800/50 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
          title="Импортировать JSON файл"
        >
          <Upload className="h-3.5 w-3.5 text-slate-400" />
          <span className="hidden sm:inline">Импорт</span>
        </button>

        <button
          type="button"
          onClick={onDownloadJson}
          disabled={!hasPoints}
          className="flex h-7 items-center gap-1.5 rounded-md bg-sky-500 px-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 active:bg-sky-600 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed shadow-sm shadow-sky-500/20"
          title="Скачать .json"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Экспорт</span>
        </button>

        <button
          type="button"
          onClick={onToggleRightPanel}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
          title={rightPanelOpen ? 'Скрыть панель свойств' : 'Показать панель свойств'}
          aria-label="Переключить правую панель"
        >
          {rightPanelOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" />
          ) : (
            <PanelRightOpen className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </header>
  );
};
