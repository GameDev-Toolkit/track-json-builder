import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warn';
}

interface ToastProps {
  toast: ToastMessage | null;
}

export const Toast: React.FC<ToastProps> = ({ toast }) => {
  if (!toast) return null;

  const styles =
    toast.tone === 'success'
      ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
      : toast.tone === 'warn'
        ? 'border-amber-500/40 bg-amber-950/90 text-amber-100'
        : 'border-slate-700/80 bg-[#141a26]/95 text-slate-100';

  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'warn'
        ? AlertTriangle
        : Info;

  const iconClass =
    toast.tone === 'success'
      ? 'text-emerald-400'
      : toast.tone === 'warn'
        ? 'text-amber-400'
        : 'text-sky-400';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed top-14 left-1/2 z-50 -translate-x-1/2 animate-fade-in motion-reduce:animate-none"
    >
      <div
        className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-xl backdrop-blur-md ${styles}`}
      >
        <Icon className={`h-3.5 w-3.5 shrink-0 ${iconClass}`} />
        <span>{toast.text}</span>
      </div>
    </div>
  );
};
