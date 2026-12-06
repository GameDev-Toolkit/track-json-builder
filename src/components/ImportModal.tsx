import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileJson, Upload, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useI18n } from '../i18n';
import {
  importedPointsToNodes,
  parseTrackJsonString,
  type ParsedTrackImport,
} from '../math/serialization';
import type { AnchorNode, TrackMetadata } from '../types/track';

interface ImportModalProps {
  open: boolean;
  initialText?: string;
  onClose: () => void;
  onConfirmImport: (payload: {
    metadata: TrackMetadata;
    nodes: AnchorNode[];
    closed: boolean;
    addClosingPoint: boolean;
  }) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  initialText = '',
  onClose,
  onConfirmImport,
}) => {
  const { t, formatNumber } = useI18n();
  const titleId = useId();
  const panelRef = useDialogA11y<HTMLDivElement>(open, onClose);
  const [text, setText] = useState(initialText);
  const [mode, setMode] = useState<'smooth' | 'exact'>('smooth');
  const [epsilon, setEpsilon] = useState(2.0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setText(initialText);
    }
  }, [open, initialText]);

  const parsedResult = useMemo(() => {
    if (!text.trim()) return null;
    return parseTrackJsonString(text);
  }, [text]);

  const previewNodeCount = useMemo(() => {
    if (!parsedResult || !parsedResult.ok) return 0;
    const data = parsedResult.data;
    return importedPointsToNodes(data.rawPoints, data.detectedClosed, mode, epsilon).length;
  }, [parsedResult, mode, epsilon]);

  if (!open) return null;

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleConfirm = (data: ParsedTrackImport) => {
    const nodes = importedPointsToNodes(data.rawPoints, data.detectedClosed, mode, epsilon);
    onConfirmImport({
      metadata: data.metadata,
      nodes,
      closed: data.detectedClosed,
      addClosingPoint: data.hasClosingPoint,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-700/80 bg-[#121722] shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <FileJson className="h-4 w-4 text-sky-400" />
            <span id={titleId}>{t('import.title')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* File upload drop zone */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-slate-700 bg-[#0d111a] px-3.5 py-2.5">
            <div className="text-xs text-slate-400">
              {t('import.hintBefore')} <span className="font-mono text-slate-200">.json</span>{' '}
              {t('import.hintAfter')}
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex shrink-0 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              {t('import.chooseFile')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`{\n  "name": "Albert Park Circuit",\n  "disciplines": ["f1"],\n  "status": "active",\n  "points": [\n    {"x": 0.0, "y": 0.0},\n    {"x": -16.17, "y": 16.59}\n  ]\n}`}
            spellCheck={false}
            className="h-48 w-full resize-none rounded-lg border border-slate-700/80 bg-[#090c12] p-3 font-mono text-[11px] leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-sky-500/70 focus:outline-none"
          />

          {/* Conversion mode */}
          <div className="rounded-lg border border-slate-800 bg-[#0d111a] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-200">
                {t('import.convert')}
              </span>
              <div className="inline-flex rounded-md border border-slate-700/80 bg-[#090c12] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMode('smooth')}
                  className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    mode === 'smooth'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t('import.smooth')}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('exact')}
                  className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    mode === 'exact'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t('import.exact')}
                </button>
              </div>
            </div>

            {mode === 'smooth' && (
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-slate-400">{t('import.rdp')}</span>
                  <span className="font-mono text-slate-200 tabular-nums">{epsilon.toFixed(1)} {t('common.m')}</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={epsilon}
                  onChange={(e) => setEpsilon(Number(e.target.value))}
                  className="cad-slider"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  {t('import.rdpHint')}
                </p>
              </div>
            )}
          </div>

          {/* Live Validation Summary */}
          {parsedResult && !parsedResult.ok && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{parsedResult.error}</span>
            </div>
          )}

          {parsedResult && parsedResult.ok && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-2.5 text-xs space-y-1.5">
              <div className="flex items-center gap-2 font-medium text-emerald-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>{parsedResult.data.metadata.name}</span>
                <span className="ml-auto font-mono text-[10px] text-emerald-300/80">
                  {parsedResult.data.detectedClosed ? t('import.closed') : t('import.open')}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-slate-300 tabular-nums">
                <span>{t('import.inPoints', { count: parsedResult.data.rawPoints.length })}</span>
                <span>{t('import.outNodes', { count: previewNodeCount })}</span>
                <span>{t('import.length', { meters: formatNumber(Math.round(parsedResult.data.approxLengthMeters)) })}</span>
              </div>
              {parsedResult.data.warnings.length > 0 && (
                <ul className="list-disc pl-4 text-[10.5px] text-amber-300/90 space-y-0.5 pt-0.5">
                  {parsedResult.data.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 bg-[#0e131d] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={!parsedResult || !parsedResult.ok}
            onClick={() => {
              if (parsedResult?.ok) handleConfirm(parsedResult.data);
            }}
            className="rounded-md bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {t('import.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
