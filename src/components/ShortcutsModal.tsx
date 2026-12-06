import React, { useId } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useI18n, type TKey } from '../i18n';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutGroup {
  titleKey: TKey;
  items: { keysKey: TKey | string; descKey: TKey }[];
}

const GROUPS: ShortcutGroup[] = [
  {
    titleKey: 'shortcuts.tools',
    items: [
      { keysKey: 'P', descKey: 'shortcuts.pen' },
      { keysKey: 'F', descKey: 'shortcuts.freehand' },
      { keysKey: 'V', descKey: 'shortcuts.nodes' },
      { keysKey: 'G', descKey: 'shortcuts.snap' },
      { keysKey: 'R', descKey: 'shortcuts.reverse' },
    ],
  },
  {
    titleKey: 'shortcuts.camera',
    items: [
      { keysKey: 'key.rmbDrag', descKey: 'shortcuts.panRmb' },
      { keysKey: 'key.spaceDrag', descKey: 'shortcuts.panSpace' },
      { keysKey: 'key.mmbDrag', descKey: 'shortcuts.panMmb' },
      { keysKey: 'key.wheel', descKey: 'shortcuts.zoom' },
      { keysKey: 'H', descKey: 'shortcuts.fit' },
    ],
  },
  {
    titleKey: 'shortcuts.editing',
    items: [
      { keysKey: 'Ctrl + Z', descKey: 'shortcuts.undo' },
      { keysKey: 'Ctrl + Shift + Z', descKey: 'shortcuts.redo' },
      { keysKey: 'key.del', descKey: 'shortcuts.deleteNode' },
      { keysKey: 'key.doubleClick', descKey: 'shortcuts.toggleMode' },
      { keysKey: 'key.altDrag', descKey: 'shortcuts.breakTangent' },
      { keysKey: 'Esc', descKey: 'shortcuts.escape' },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  const { t } = useI18n();
  const titleId = useId();
  const panelRef = useDialogA11y<HTMLDivElement>(open, onClose);

  if (!open) return null;

  const label = (key: TKey | string) =>
    key.includes('.') ? t(key as TKey) : key;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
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
        className="w-full max-w-md overflow-hidden rounded-xl border border-slate-700/80 bg-[#121722] shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Keyboard className="h-4 w-4 text-sky-400" />
            <span id={titleId}>{t('shortcuts.title')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-4 space-y-4">
          {GROUPS.map((group) => (
            <div key={group.titleKey}>
              <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                {t(group.titleKey)}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.descKey}
                    className="flex items-center justify-between gap-3 rounded-md bg-[#0d111a] px-2.5 py-1.5 border border-slate-800/70"
                  >
                    <span className="text-xs text-slate-300">{t(item.descKey)}</span>
                    <kbd className="shrink-0 rounded border border-slate-700 bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                      {label(item.keysKey)}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
