import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  CloudDownload,
  Download,
  ExternalLink,
  FilePlus2,
  FolderGit2,
  Github,
  Globe,
  Grid3x3,
  Keyboard,
  Layers,
  LoaderCircle,
  Magnet,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { LANGUAGES, useI18n, type LangCode } from '../i18n';
import { useRemoteCircuits } from '../hooks/useRemoteCircuits';
import type { SavedPreset } from '../hooks/useSavedPresets';
import { APP_REPO_URL, CIRCUITS_REPO, type RemoteCircuit } from '../math/remotePresets';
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
  savedPresets: SavedPreset[];
  onLoadSavedPreset: (preset: SavedPreset) => void;
  onSavePreset: () => void;
  onDeleteSavedPreset: (id: string) => void;
  onLoadRemoteCircuit: (circuit: RemoteCircuit) => Promise<boolean>;
  onOpenImport: () => void;
  onDownloadJson: () => void;
  onOpenShortcuts: () => void;
  hasPoints: boolean;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
}

const TopBarView: React.FC<TopBarProps> = ({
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
  savedPresets,
  onLoadSavedPreset,
  onSavePreset,
  onDeleteSavedPreset,
  onLoadRemoteCircuit,
  onOpenImport,
  onDownloadJson,
  onOpenShortcuts,
  hasPoints,
  rightPanelOpen,
  onToggleRightPanel,
}) => {
  const { t, lang, setLang, locale, formatNumber } = useI18n();
  const [openMenu, setOpenMenu] = useState<'presets' | 'layers' | null>(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const langWrapRef = useRef<HTMLDivElement | null>(null);

  // Live catalog of ready-made circuits hosted on GitHub
  const {
    circuits: remoteCircuits,
    status: remoteStatus,
    error: remoteError,
    updatedAt,
    reload,
  } = useRemoteCircuits();
  const [circuitQuery, setCircuitQuery] = useState('');
  const [loadingPath, setLoadingPath] = useState<string | null>(null);

  const seriesLabel = (circuit: RemoteCircuit): string => {
    switch (circuit.group) {
      case 'f1/active':
        return t('series.f1Active');
      case 'f1/historic':
        return t('series.f1Historic');
      case 'motogp':
        return t('series.motogp');
      case 'indycar':
        return t('series.indycar');
      case 'wec':
        return t('series.wec');
      case 'other':
        return t('series.other');
      default:
        return circuit.groupLabel;
    }
  };

  const remoteGroups = useMemo(() => {
    const query = circuitQuery.trim().toLowerCase();
    const filtered = query
      ? remoteCircuits.filter(
          (c) =>
            c.label.toLowerCase().includes(query) ||
            c.path.toLowerCase().includes(query) ||
            seriesLabel(c).toLowerCase().includes(query)
        )
      : remoteCircuits;

    const map = new Map<
      string,
      { key: string; label: string; order: number; items: RemoteCircuit[] }
    >();
    for (const circuit of filtered) {
      const group = map.get(circuit.group);
      if (group) {
        group.items.push(circuit);
      } else {
        map.set(circuit.group, {
          key: circuit.group,
          label: seriesLabel(circuit),
          order: circuit.groupOrder,
          items: [circuit],
        });
      }
    }
    return [...map.values()].sort((a, b) => a.order - b.order);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circuitQuery, remoteCircuits, lang]);

  const handlePickRemoteCircuit = async (circuit: RemoteCircuit) => {
    setLoadingPath(circuit.path);
    try {
      const loaded = await onLoadRemoteCircuit(circuit);
      if (loaded) setOpenMenu(null);
    } finally {
      setLoadingPath(null);
    }
  };

  useEffect(() => {
    if (!openMenu && !langMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
      if (langWrapRef.current && !langWrapRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setLangMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu, langMenuOpen]);

  const activeLanguage = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];

  return (
    <header className="relative z-30 flex h-11 shrink-0 items-center justify-between border-b border-slate-800/90 bg-[#111620] px-2.5 select-none">
      {/* Brand (GitHub) + Track menu */}
      <div className="flex items-center gap-2" ref={menuWrapRef}>
        <a
          href={APP_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          title={t('topbar.brandTitle')}
          aria-label={t('topbar.brandTitle')}
          className="group flex shrink-0 items-center gap-2 rounded-md border border-transparent py-1 pl-1 pr-1.5 transition-colors hover:border-slate-700/70 hover:bg-slate-800/50 cursor-pointer"
        >
          <Github className="h-5 w-5 shrink-0 text-slate-300 transition-colors group-hover:text-white" />
          <div className="hidden sm:flex flex-col leading-none">
            <span className="text-[12.5px] font-semibold tracking-tight text-slate-100">
              Track JSON Builder
            </span>
            <span className="text-[9.5px] font-mono text-slate-500 tracking-wide">
              2D CIRCUIT CAD
            </span>
          </div>
        </a>

        <div className="hidden sm:block h-5 w-px bg-slate-800" />

        {/* Track / presets menu */}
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
            <span>{t('menu.track')}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {openMenu === 'presets' && (
            <div className="absolute left-0 top-full mt-1.5 w-80 max-w-[calc(100vw-1rem)] max-h-[calc(100vh-4rem)] overflow-y-auto rounded-lg border border-slate-700/80 bg-[#141a26] p-1.5 shadow-2xl">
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
                  <div>{t('topbar.newCanvas')}</div>
                  <div className="text-[10px] font-normal text-slate-400">
                    {t('topbar.newCanvasHint')}
                  </div>
                </div>
              </button>

              <div className="my-1 border-t border-slate-800" />

              {/* User presets (saved locally in this browser) */}
              <div className="flex items-center justify-between gap-2 px-2.5 py-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {t('topbar.myPresets')}
                </span>
                <button
                  type="button"
                  onClick={onSavePreset}
                  className="flex h-5 items-center gap-1 rounded border border-slate-700/70 bg-slate-800/70 px-1.5 text-[10px] font-medium text-slate-200 hover:bg-slate-800 hover:text-sky-300 transition-colors cursor-pointer"
                  title={t('topbar.saveCurrentHint')}
                >
                  <Save className="h-2.5 w-2.5" />
                  {t('common.save')}
                </button>
              </div>

              {savedPresets.length === 0 ? (
                <p className="px-2.5 pb-2 text-[10.5px] leading-snug text-slate-500">
                  {t('topbar.presetsEmpty')}
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto">
                  {savedPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="group flex items-stretch rounded-md hover:bg-slate-800/80 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onLoadSavedPreset(preset);
                          setOpenMenu(null);
                        }}
                        className="flex min-w-0 flex-1 flex-col px-2.5 py-1.5 text-left cursor-pointer"
                      >
                        <span className="truncate text-xs font-medium text-slate-100">
                          {preset.name}
                        </span>
                        <span className="truncate text-[10px] text-slate-400 font-mono">
                          {t('presets.subtitle', {
                            discipline: preset.discipline.toUpperCase(),
                            nodes: preset.nodeCount,
                            length: `${formatNumber(Math.round(preset.lengthMeters))} ${t('common.m')}`,
                          })}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedPreset(preset.id)}
                        className="flex w-7 shrink-0 items-center justify-center text-slate-600 opacity-0 transition-all hover:text-rose-300 group-hover:opacity-100 cursor-pointer"
                        title={t('presets.delete', { name: preset.name })}
                        aria-label={t('presets.delete', { name: preset.name })}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Live catalog from the GitHub circuits repo */}
              <div className="my-1 border-t border-slate-800" />

              <div className="flex items-center justify-between gap-2 px-2.5 py-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {t('topbar.catalog')}
                  </span>
                  {remoteStatus === 'loading' && (
                    <LoaderCircle className="h-3 w-3 shrink-0 animate-spin text-sky-400" />
                  )}
                  {remoteStatus === 'stale' && (
                    <span
                      className="shrink-0 rounded bg-amber-500/15 px-1 text-[9px] font-semibold text-amber-300"
                      title={remoteError ?? t('topbar.cacheBadge')}
                    >
                      {t('topbar.cacheBadge')}
                    </span>
                  )}
                  {remoteStatus === 'ready' && remoteCircuits.length > 0 && (
                    <span className="shrink-0 font-mono text-[9.5px] text-slate-500">
                      {remoteCircuits.length}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    reload();
                  }}
                  disabled={remoteStatus === 'loading'}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-800 hover:text-sky-300 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  title={t('topbar.catalogRefresh')}
                  aria-label={t('topbar.catalogRefresh')}
                >
                  <RefreshCw className={`h-3 w-3 ${remoteStatus === 'loading' ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {remoteCircuits.length > 0 && (
                <div className="px-1.5 pb-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                    <input
                      value={circuitQuery}
                      onChange={(e) => setCircuitQuery(e.target.value)}
                      placeholder={t('topbar.searchPlaceholder')}
                      className="h-7 w-full rounded-md border border-slate-700/70 bg-[#0d1119] pl-7 pr-2 text-[11px] text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500/60"
                    />
                  </div>
                </div>
              )}

              {remoteStatus === 'error' && (
                <div className="mx-1.5 mb-1.5 flex items-start gap-2 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-1.5 text-[10.5px] leading-snug text-amber-200">
                  <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium">{t('topbar.catalogError')}</div>
                    <div className="text-amber-200/70">
                      {t('topbar.catalogErrorHint', {
                        error: remoteError ?? t('err.unknownNetwork'),
                      })}
                    </div>
                  </div>
                </div>
              )}

              {remoteStatus === 'loading' && remoteCircuits.length === 0 && (
                <div className="flex items-center gap-2 px-2.5 py-2 text-[10.5px] text-slate-400">
                  <LoaderCircle className="h-3 w-3 animate-spin text-sky-400" />
                  {t('topbar.catalogLoading')}
                </div>
              )}

              {remoteCircuits.length > 0 && remoteGroups.length === 0 && (
                <div className="px-2.5 py-2 text-[10.5px] text-slate-500">
                  {t('topbar.catalogEmpty', { query: circuitQuery.trim() })}
                </div>
              )}

              <div className="max-h-64 overflow-y-auto">
                {remoteGroups.map((group) => (
                  <div key={group.key} className="mb-0.5">
                    <div className="px-2.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                      {group.label}
                    </div>
                    {group.items.map((circuit) => {
                      const isLoading = loadingPath === circuit.path;
                      return (
                        <button
                          key={circuit.path}
                          type="button"
                          disabled={loadingPath !== null}
                          onClick={() => void handlePickRemoteCircuit(circuit)}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1 text-left text-xs text-slate-200 hover:bg-slate-800/80 disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-progress"
                          title={circuit.path}
                        >
                          {isLoading ? (
                            <LoaderCircle className="h-3 w-3 shrink-0 animate-spin text-sky-400" />
                          ) : (
                            <CloudDownload className="h-3 w-3 shrink-0 text-slate-500" />
                          )}
                          <span className="truncate">{circuit.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              <div className="mt-1 border-t border-slate-800 pt-1">
                <a
                  href={CIRCUITS_REPO.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpenMenu(null)}
                  className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[10.5px] font-medium text-emerald-300 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <FolderGit2 className="h-3 w-3" />
                    {t('topbar.catalogFooter')}
                  </span>
                  <ExternalLink className="h-3 w-3 opacity-70" />
                </a>
                {updatedAt && (
                  <div className="px-2.5 pb-1 text-[9.5px] font-mono text-slate-600">
                    {t('topbar.updatedAt', {
                      time: new Date(updatedAt).toLocaleString(locale, {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      }),
                    })}
                  </div>
                )}
              </div>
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
            title={t('topbar.layersTitle')}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t('topbar.layers')}</span>
          </button>

          {openMenu === 'layers' && (
            <div className="absolute left-0 top-full mt-1.5 w-60 rounded-lg border border-slate-700/80 bg-[#141a26] p-2.5 shadow-2xl space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {t('layers.title')}
              </div>
              {(
                [
                  ['showGrid', 'layers.grid'],
                  ['showDirectionArrows', 'layers.arrows'],
                  ['showKerbs', 'layers.kerbs'],
                  ['showNodes', 'layers.nodes'],
                  ['showSamplePoints', 'layers.samples'],
                ] as const
              ).map(([key, labelKey]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer py-0.5 hover:text-white"
                >
                  <span>{t(labelKey)}</span>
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
                  <span className="text-slate-400">{t('layers.trackWidth')}</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {overlays.trackWidthMeters} {t('common.m')}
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
            title={t('topbar.undo')}
            aria-label={t('topbar.undo')}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="flex h-6 w-7 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
            title={t('topbar.redo')}
            aria-label={t('topbar.redo')}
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
          title={t('topbar.snapTitle')}
        >
          {snapToGrid ? (
            <Magnet className="h-3.5 w-3.5 text-sky-400" />
          ) : (
            <Grid3x3 className="h-3.5 w-3.5" />
          )}
          <span className="hidden lg:inline">{t('topbar.snap')}</span>
        </button>

        <button
          type="button"
          onClick={onReverse}
          disabled={!hasPoints}
          className="flex h-7 items-center gap-1.5 rounded-md border border-slate-800 bg-[#0d1119] px-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
          title={t('topbar.reverseTitle')}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">{t('topbar.reverse')}</span>
        </button>

        <button
          type="button"
          onClick={onFitCamera}
          className="hidden sm:flex h-7 items-center gap-1.5 rounded-md border border-slate-800 bg-[#0d1119] px-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          title={t('topbar.centerTitle')}
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">{t('topbar.center')}</span>
        </button>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1.5">
        <a
          href={CIRCUITS_REPO.url}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden lg:flex h-7 items-center gap-1.5 rounded-md border border-slate-800 bg-[#0d1119] px-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          title={`${CIRCUITS_REPO.label} — ${t('topbar.readyTracksTitle')}`}
          aria-label={t('topbar.readyTracks')}
        >
          <FolderGit2 className="h-3.5 w-3.5 text-emerald-400/80" />
          <span className="hidden xl:inline">{t('topbar.readyTracks')}</span>
        </a>

        <button
          type="button"
          onClick={onOpenShortcuts}
          className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
          title={t('topbar.shortcutsTitle')}
          aria-label={t('topbar.shortcutsTitle')}
        >
          <Keyboard className="h-3.5 w-3.5" />
        </button>

        {/* Language switcher */}
        <div className="relative" ref={langWrapRef}>
          <button
            type="button"
            onClick={() => {
              setLangMenuOpen((open) => !open);
              setOpenMenu(null);
            }}
            className={`flex h-7 items-center gap-1 rounded-md border px-1.5 text-xs font-medium transition-colors cursor-pointer ${
              langMenuOpen
                ? 'border-sky-500/50 bg-sky-500/10 text-sky-200'
                : 'border-slate-800 bg-[#0d1119] text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
            title={t('common.language')}
            aria-label={t('common.language')}
            aria-haspopup="listbox"
            aria-expanded={langMenuOpen}
          >
            <Globe className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-mono text-[10px] tracking-wide">{activeLanguage.short}</span>
            <ChevronDown className="h-3 w-3 text-slate-500" />
          </button>

          {langMenuOpen && (
            <div
              role="listbox"
              className="absolute right-0 top-full mt-1.5 w-44 overflow-hidden rounded-lg border border-slate-700/80 bg-[#141a26] p-1 shadow-2xl"
            >
              <div className="px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                {t('common.language')}
              </div>
              {LANGUAGES.map((option) => {
                const isActive = option.code === lang;
                return (
                  <button
                    key={option.code}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onClick={() => {
                      setLang(option.code as LangCode);
                      setLangMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-sky-500/15 text-sky-200'
                        : 'text-slate-200 hover:bg-slate-800/80'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-5 font-mono text-[9.5px] text-slate-500">
                        {option.short}
                      </span>
                      {option.native}
                    </span>
                    {isActive && <Check className="h-3 w-3 text-sky-300" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenImport}
          className="flex h-7 items-center gap-1.5 rounded-md border border-slate-700/70 bg-slate-800/50 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
          title={t('topbar.importTitle')}
        >
          <Upload className="h-3.5 w-3.5 text-slate-400" />
          <span className="hidden sm:inline">{t('topbar.import')}</span>
        </button>

        <button
          type="button"
          onClick={onDownloadJson}
          disabled={!hasPoints}
          className="flex h-7 items-center gap-1.5 rounded-md bg-sky-500 px-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 active:bg-sky-600 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed shadow-sm shadow-sky-500/20"
          title={t('topbar.exportTitle')}
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t('topbar.export')}</span>
        </button>

        <button
          type="button"
          onClick={onToggleRightPanel}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
          title={t(rightPanelOpen ? 'topbar.hidePanel' : 'topbar.showPanel')}
          aria-label={t('topbar.togglePanel')}
          aria-pressed={rightPanelOpen}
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

/**
 * Memoised on purpose: the header owns the catalog menus and the language
 * picker, none of which change while the canvas streams live drag geometry.
 */
export const TopBar = React.memo(TopBarView);
TopBar.displayName = 'TopBar';
