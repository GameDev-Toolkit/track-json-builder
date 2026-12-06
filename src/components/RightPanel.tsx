import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  Plus,
  SlidersHorizontal,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { formatCoord, toTrackSlug } from '../math/serialization';
import {
  DISCIPLINE_PRESETS,
  TRACK_STATUS_OPTIONS,
  type SamplingConfig,
  type TrackJson,
  type TrackMetadata,
  type TrackStats,
  type TrackStatus,
} from '../types/track';

interface RightPanelProps {
  open: boolean;
  metadata: TrackMetadata;
  onChangeMetadata: (patch: Partial<TrackMetadata>) => void;
  closed: boolean;
  onToggleClosed: () => void;
  sampling: SamplingConfig;
  onChangeSampling: (patch: Partial<SamplingConfig>) => void;
  trackWidthMeters: number;
  onChangeTrackWidth: (w: number) => void;
  stats: TrackStats;
  trackJson: TrackJson;
  jsonString: string;
  onCopyJson: () => Promise<boolean>;
  onDownloadJson: () => void;
  onOpenImport: () => void;
  canClose: boolean;
}

const PREVIEW_LIMIT = 80;

function formatBytes(str: string): string {
  const bytes = new Blob([str]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

const RightPanelView: React.FC<RightPanelProps> = ({
  open,
  metadata,
  onChangeMetadata,
  closed,
  onToggleClosed,
  sampling,
  onChangeSampling,
  trackWidthMeters,
  onChangeTrackWidth,
  stats,
  trackJson,
  jsonString,
  onCopyJson,
  onDownloadJson,
  onOpenImport,
  canClose,
}) => {
  const { t, formatNumber } = useI18n();
  const [customTag, setCustomTag] = useState('');
  const [copied, setCopied] = useState(false);
  const [expandAllJson, setExpandAllJson] = useState(false);

  const fileName = useMemo(() => `${toTrackSlug(metadata.name)}.json`, [metadata.name]);

  // Encoding the full export just to print its size is expensive, so it runs
  // on a deferred value: the panel stays responsive while the canvas streams
  // drag updates, and the byte count catches up a frame later.
  const deferredJson = useDeferredValue(jsonString);
  const sizeLabel = useMemo(() => formatBytes(deferredJson), [deferredJson]);

  const statusLabel: Record<TrackStatus, string> = {
    active: t('status.active'),
    historic: t('status.historic'),
    proposed: t('status.proposed'),
    under_construction: t('status.under_construction'),
  };

  const toggleDiscipline = (tag: string) => {
    const exists = metadata.disciplines.includes(tag);
    if (exists) {
      onChangeMetadata({
        disciplines: metadata.disciplines.filter((d) => d !== tag),
      });
    } else {
      onChangeMetadata({
        disciplines: [...metadata.disciplines, tag],
      });
    }
  };

  const addCustomDiscipline = () => {
    const cleaned = customTag
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    if (!cleaned) return;
    if (!metadata.disciplines.includes(cleaned)) {
      onChangeMetadata({
        disciplines: [...metadata.disciplines, cleaned],
      });
    }
    setCustomTag('');
  };

  const customTags = metadata.disciplines.filter(
    (d) => !(DISCIPLINE_PRESETS as readonly string[]).includes(d)
  );

  // Confirmation badge on the copy button; the timer is cleaned up on unmount.
  const copiedTimerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(copiedTimerRef.current), []);

  const handleCopy = async () => {
    const ok = await onCopyJson();
    if (!ok) return;
    setCopied(true);
    window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1_800);
  };

  const totalPts = trackJson.points.length;
  const shouldTruncate = !expandAllJson && totalPts > PREVIEW_LIMIT + 4;
  const headPoints = shouldTruncate
    ? trackJson.points.slice(0, PREVIEW_LIMIT)
    : trackJson.points;
  const tailPoints = shouldTruncate ? trackJson.points.slice(-3) : [];
  const hiddenCount = shouldTruncate ? totalPts - headPoints.length - tailPoints.length : 0;

  return (
    <aside
      aria-hidden={!open}
      inert={!open}
      className={`fixed right-0 top-11 bottom-0 z-20 flex shrink-0 justify-end overflow-hidden border-l bg-[#111620] shadow-2xl transition-[width,opacity,transform] duration-300 ease-in-out motion-reduce:transition-none lg:static lg:shadow-none ${
        open
          ? 'w-[312px] translate-x-0 opacity-100 border-slate-800/90'
          : 'w-0 translate-x-full opacity-0 border-transparent lg:translate-x-0'
      }`}
    >
      {/* Fixed-width content so nothing reflows while the panel slides */}
      <div
        className={`flex h-full w-[312px] shrink-0 flex-col ${
          open ? '' : 'pointer-events-none'
        }`}
      >
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/90">
        {/* 1. METADATA */}
        <section className="p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
            <Tag className="h-3.5 w-3.5 text-sky-400" />
            <span>{t('panel.title')}</span>
          </div>

          {/* name */}
          <div>
            <label
              htmlFor="track-name-input"
              className="flex items-center justify-between text-[11px] text-slate-400 mb-1"
            >
              <span>{t('panel.name')}</span>
              <span className="font-mono text-[9.5px] text-slate-600">name</span>
            </label>
            <input
              id="track-name-input"
              type="text"
              value={metadata.name}
              onChange={(e) => onChangeMetadata({ name: e.target.value })}
              placeholder="Albert Park Circuit"
              className="w-full rounded-md border border-slate-700/80 bg-[#0b0f17] px-2.5 py-1.5 text-xs font-medium text-slate-100 placeholder:text-slate-600 focus:border-sky-500/80 focus:outline-none transition-colors"
            />
          </div>

          {/* disciplines */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
              <span>{t('panel.disciplines')}</span>
              <span className="font-mono text-[9.5px] text-slate-600">disciplines[]</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {DISCIPLINE_PRESETS.map((tag) => {
                const active = metadata.disciplines.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleDiscipline(tag)}
                    className={`rounded border px-2 py-0.5 font-mono text-[10.5px] font-medium transition-all cursor-pointer ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                        : 'border-slate-800 bg-[#0b0f17] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}

              {customTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-emerald-200"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => toggleDiscipline(tag)}
                    className="text-emerald-300/70 hover:text-emerald-100 cursor-pointer"
                    aria-label={t('panel.removeTag', { tag })}
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>

            <div className="mt-1.5 flex gap-1">
              <input
                type="text"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomDiscipline();
                  }
                }}
                placeholder={t('panel.customTag')}
                className="flex-1 rounded-md border border-slate-800 bg-[#0b0f17] px-2 py-1 font-mono text-[10.5px] text-slate-200 placeholder:text-slate-600 focus:border-sky-500/70 focus:outline-none"
              />
              <button
                type="button"
                onClick={addCustomDiscipline}
                disabled={!customTag.trim()}
                className="flex items-center justify-center rounded-md border border-slate-700 bg-slate-800 px-2 text-slate-200 hover:bg-slate-700 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                title={t('panel.addDiscipline')}
                aria-label={t('panel.addDiscipline')}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* status */}
          <div>
            <label
              htmlFor="track-status-select"
              className="flex items-center justify-between text-[11px] text-slate-400 mb-1"
            >
              <span>{t('panel.status')}</span>
              <span className="font-mono text-[9.5px] text-slate-600">status</span>
            </label>
            <select
              id="track-status-select"
              value={metadata.status}
              onChange={(e) => onChangeMetadata({ status: e.target.value as TrackStatus })}
              className="w-full rounded-md border border-slate-700/80 bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500/80 focus:outline-none cursor-pointer"
            >
              {TRACK_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-[#111620]">
                  {statusLabel[opt.value]}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* 2. SAMPLING & LOOP */}
        <section className="p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
              <span>{t('panel.sampling')}</span>
            </div>
            <div className="inline-flex rounded-md border border-slate-800 bg-[#0b0f17] p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => onChangeSampling({ mode: 'step' })}
                className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                  sampling.mode === 'step'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t('panel.stepMode')}
              </button>
              <button
                type="button"
                onClick={() => onChangeSampling({ mode: 'count' })}
                className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                  sampling.mode === 'count'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t('panel.countMode')}
              </button>
            </div>
          </div>

          {sampling.mode === 'step' ? (
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-slate-400">{t('panel.density')}</span>
                <span className="font-mono font-semibold text-sky-300 tabular-nums">
                  {sampling.stepMeters} {t('common.m')}
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={60}
                step={1}
                value={sampling.stepMeters}
                onChange={(e) =>
                  onChangeSampling({ stepMeters: Number(e.target.value) })
                }
                className="cad-slider"
              />
              <div className="mt-1.5 flex gap-1">
                {[5, 10, 15, 20, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeSampling({ stepMeters: m })}
                    className={`flex-1 rounded border py-0.5 font-mono text-[10px] tabular-nums cursor-pointer transition-colors ${
                      sampling.stepMeters === m
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-[#0b0f17] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m}{t('common.m')}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-slate-400">{t('panel.pointsPerLap')}</span>
                <span className="font-mono font-semibold text-sky-300 tabular-nums">
                  {sampling.targetCount}
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={1000}
                step={10}
                value={sampling.targetCount}
                onChange={(e) =>
                  onChangeSampling({ targetCount: Number(e.target.value) })
                }
                className="cad-slider"
              />
              <div className="mt-1.5 flex gap-1">
                {[100, 250, 500, 750, 1000].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => onChangeSampling({ targetCount: cnt })}
                    className={`flex-1 rounded border py-0.5 font-mono text-[10px] tabular-nums cursor-pointer transition-colors ${
                      sampling.targetCount === cnt
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-[#0b0f17] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Loop & Closing Point switches */}
          <div className="space-y-1.5 pt-1">
            <label className="flex items-center justify-between gap-2 text-[11.5px] text-slate-200 cursor-pointer">
              <span>{t('panel.closedTrack')}</span>
              <button
                type="button"
                role="switch"
                aria-checked={closed}
                disabled={!canClose && !closed}
                onClick={onToggleClosed}
                className={`relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 ${
                  closed ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    closed ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </label>

            <label
              className={`flex items-center justify-between gap-2 text-[11.5px] cursor-pointer ${
                closed ? 'text-slate-200' : 'text-slate-500'
              }`}
              title={t('panel.closingPointTitle')}
            >
              <span className="leading-tight">
                {t('panel.addClosingPoint')}{' '}
                <span className="font-mono text-[10px] text-slate-500">(0.0, 0.0)</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={sampling.addClosingPoint && closed}
                disabled={!closed}
                onClick={() =>
                  onChangeSampling({ addClosingPoint: !sampling.addClosingPoint })
                }
                className={`relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-35 ${
                  sampling.addClosingPoint && closed ? 'bg-sky-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    sampling.addClosingPoint && closed ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </label>
          </div>

          {/* Visual track ribbon width */}
          <div className="pt-0.5">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-slate-400">{t('panel.trackWidth')}</span>
              <span className="font-mono text-slate-300 tabular-nums">{trackWidthMeters} {t('common.m')}</span>
            </div>
            <input
              type="range"
              min={6}
              max={24}
              step={1}
              value={trackWidthMeters}
              onChange={(e) => onChangeTrackWidth(Number(e.target.value))}
              className="cad-slider"
            />
          </div>
        </section>

        {/* 3. LIVE TELEMETRY STATS */}
        <section className="p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <span>{t('panel.telemetry')}</span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div className="rounded-lg border border-slate-800/90 bg-[#0b0f17] px-2.5 py-2">
              <div className="text-[10px] text-slate-500">{t('panel.length')}</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                {stats.lengthMeters >= 1000
                  ? `${(stats.lengthMeters / 1000).toFixed(2)} ${t('common.km')}`
                  : `${formatNumber(Math.round(stats.lengthMeters))} ${t('common.m')}`}
              </div>
              <div className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                {`${formatNumber(Math.round(stats.lengthMeters))} ${t('common.m')}`}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800/90 bg-[#0b0f17] px-2.5 py-2">
              <div className="text-[10px] text-slate-500">{t('panel.jsonPoints')}</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-sky-300 tabular-nums">
                {stats.pointCount}
              </div>
              <div className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                {t('panel.nodeCount', { count: stats.nodeCount })}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800/90 bg-[#0b0f17] px-2.5 py-2">
              <div className="text-[10px] text-slate-500">{t('panel.bbox')}</div>
              <div className="mt-0.5 font-mono text-[11.5px] font-semibold text-slate-200 tabular-nums leading-snug">
                {formatNumber(Math.round(stats.widthMeters))} × {formatNumber(Math.round(stats.heightMeters))} {t('common.m')}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800/90 bg-[#0b0f17] px-2.5 py-2">
              <div className="text-[10px] text-slate-500">{t('panel.minRadius')}</div>
              <div className="mt-0.5 font-mono text-[11.5px] font-semibold text-slate-200 tabular-nums leading-snug">
                {stats.minRadiusMeters !== null
                  ? `${formatNumber(Math.round(stats.minRadiusMeters))} ${t('common.m')}`
                  : '—'}
                {stats.sharpCorners > 0 && (
                  <span className="ml-1 text-[9.5px] font-normal text-amber-400">
                    {t('panel.sharpCorners', { count: stats.sharpCorners })}
                  </span>
                )}
              </div>
            </div>
          </div>

          {stats.hasSelfIntersection && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
              <span>
                {t('panel.intersections', { count: stats.intersectionPoints.length })}
              </span>
            </div>
          )}
        </section>

        {/* 4. REAL-TIME JSON PREVIEW & EXPORT */}
        <section className="p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              <FileCode2 className="h-3.5 w-3.5 text-sky-400" />
              <span>{t('panel.jsonPreview')}</span>
            </div>
            <span className="font-mono text-[9.5px] text-slate-500 tabular-nums">
              {sizeLabel}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-t-lg border border-b-0 border-slate-800 bg-[#0d121c] px-2.5 py-1">
            <span className="truncate font-mono text-[10px] text-slate-300" title={fileName}>
              {fileName}
            </span>
            <span className="ml-2 shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
              2 dec
            </span>
          </div>

          {/* Fast Syntax-Highlighted JSON Code Viewer */}
          <div className="max-h-56 overflow-auto rounded-b-lg border border-slate-800 bg-[#080b11] p-2.5 font-mono text-[10.5px] leading-[1.45] tabular-nums select-text">
            <div>
              <span className="text-slate-500">{'{'}</span>
            </div>
            <div className="pl-3">
              <span className="text-sky-300">&quot;name&quot;</span>
              <span className="text-slate-500">: </span>
              <span className="text-emerald-300">{JSON.stringify(trackJson.name)}</span>
              <span className="text-slate-500">,</span>
            </div>
            <div className="pl-3">
              <span className="text-sky-300">&quot;disciplines&quot;</span>
              <span className="text-slate-500">: [</span>
              {trackJson.disciplines.map((d, i) => (
                <React.Fragment key={`${d}-${i}`}>
                  <span className="text-emerald-300">{JSON.stringify(d)}</span>
                  {i < trackJson.disciplines.length - 1 && (
                    <span className="text-slate-500">, </span>
                  )}
                </React.Fragment>
              ))}
              <span className="text-slate-500">],</span>
            </div>
            <div className="pl-3">
              <span className="text-sky-300">&quot;status&quot;</span>
              <span className="text-slate-500">: </span>
              <span className="text-emerald-300">{JSON.stringify(trackJson.status)}</span>
              <span className="text-slate-500">,</span>
            </div>
            <div className="pl-3">
              <span className="text-sky-300">&quot;points&quot;</span>
              <span className="text-slate-500">
                : {totalPts === 0 ? '[]' : '['}
              </span>
            </div>

            {headPoints.map((pt, idx) => {
              const isLastOverall = !shouldTruncate && idx === totalPts - 1;
              return (
                <div key={idx} className="pl-6 whitespace-nowrap">
                  <span className="text-slate-500">{'{'}</span>
                  <span className="text-sky-300/90">&quot;x&quot;</span>
                  <span className="text-slate-500">: </span>
                  <span className="text-amber-300">
                    {idx === 0 ? '0.0' : formatCoord(pt.x)}
                  </span>
                  <span className="text-slate-500">, </span>
                  <span className="text-sky-300/90">&quot;y&quot;</span>
                  <span className="text-slate-500">: </span>
                  <span className="text-amber-300">
                    {idx === 0 ? '0.0' : formatCoord(pt.y)}
                  </span>
                  <span className="text-slate-500">
                    {'}'}
                    {isLastOverall ? '' : ','}
                  </span>
                </div>
              );
            })}

            {shouldTruncate && (
              <div className="pl-6 py-1">
                <button
                  type="button"
                  onClick={() => setExpandAllJson(true)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-slate-800/70 px-1.5 py-0.5 text-[9.5px] text-sky-300 hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronDown className="h-2.5 w-2.5" />
                  {t('panel.morePoints', { count: hiddenCount })}
                </button>
              </div>
            )}

            {tailPoints.map((pt, idx) => {
              const realIdx = totalPts - tailPoints.length + idx;
              const isLast = realIdx === totalPts - 1;
              return (
                <div key={realIdx} className="pl-6 whitespace-nowrap">
                  <span className="text-slate-500">{'{'}</span>
                  <span className="text-sky-300/90">&quot;x&quot;</span>
                  <span className="text-slate-500">: </span>
                  <span className="text-amber-300">{formatCoord(pt.x)}</span>
                  <span className="text-slate-500">, </span>
                  <span className="text-sky-300/90">&quot;y&quot;</span>
                  <span className="text-slate-500">: </span>
                  <span className="text-amber-300">{formatCoord(pt.y)}</span>
                  <span className="text-slate-500">
                    {'}'}
                    {isLast ? '' : ','}
                  </span>
                </div>
              );
            })}

            {expandAllJson && totalPts > PREVIEW_LIMIT + 4 && (
              <div className="pl-6 py-1">
                <button
                  type="button"
                  onClick={() => setExpandAllJson(false)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-slate-800/70 px-1.5 py-0.5 text-[9.5px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronUp className="h-2.5 w-2.5" />
                  {t('panel.collapsePreview')}
                </button>
              </div>
            )}

            {totalPts > 0 && (
              <div className="pl-3">
                <span className="text-slate-500">]</span>
              </div>
            )}
            <div>
              <span className="text-slate-500">{'}'}</span>
            </div>
          </div>

          {/* Export / Import buttons */}
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              disabled={totalPts === 0}
              onClick={handleCopy}
              className={`flex items-center justify-center gap-1.5 rounded-md border py-1.5 px-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                copied
                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-800'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  {t('panel.copied')}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                  {t('panel.copy')}
                </>
              )}
            </button>

            <button
              type="button"
              disabled={totalPts === 0}
              onClick={onDownloadJson}
              className="flex items-center justify-center gap-1.5 rounded-md bg-sky-500 py-1.5 px-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 active:bg-sky-600 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Download className="h-3.5 w-3.5" />
              {t('panel.download')}
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenImport}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-800 bg-[#0b0f17] py-1.5 px-2 text-xs font-medium text-slate-300 hover:border-slate-700 hover:bg-slate-800/70 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-slate-400" />
            {t('panel.import')}
          </button>
        </section>
      </div>
      </div>
    </aside>
  );
};

/**
 * Memoised: the panel re-renders on live geometry updates only through props
 * that actually changed (stats, JSON), not on every parent state change.
 */
export const RightPanel = React.memo(RightPanelView);
RightPanel.displayName = 'RightPanel';
