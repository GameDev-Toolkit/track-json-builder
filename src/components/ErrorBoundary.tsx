import React from 'react';
import { AlertOctagon, RotateCcw, Trash2 } from 'lucide-react';
import { clearStoredDocument } from '../hooks/useDocumentAutosave';
import { t } from '../i18n';

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Last line of defence for the editor shell.
 *
 * A rendering exception in the canvas or a panel used to unmount the whole tree
 * and leave a blank page behind. The boundary keeps the failure contained,
 * tells the user that the autosaved document is intact, and offers the two
 * recovery paths that actually help: reload, or discard the autosave and start
 * from an empty canvas.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Keep the details in the console for bug reports; never in the UI.
    console.error('Track JSON Builder crashed:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleReset = (): void => {
    clearStoredDocument();
    window.location.reload();
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#0b0e14] p-6 text-slate-100">
        <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#111725] p-6 shadow-2xl">
          <div className="mb-3 flex items-center gap-2 text-amber-300">
            <AlertOctagon className="h-5 w-5" />
            <h1 className="text-sm font-semibold">{t('app.crashTitle')}</h1>
          </div>

          <p className="mb-4 text-xs leading-relaxed text-slate-400">{t('app.crashBody')}</p>

          <pre className="mb-4 max-h-28 overflow-auto rounded-md border border-slate-800 bg-[#0b0f17] p-2 text-[10.5px] leading-relaxed text-slate-500 whitespace-pre-wrap">
            {error.message}
          </pre>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('app.crashReload')}
            </button>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('app.crashReset')}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
