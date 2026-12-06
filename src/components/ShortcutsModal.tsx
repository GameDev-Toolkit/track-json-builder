import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const GROUPS: { title: string; items: { keys: string; desc: string }[] }[] = [
  {
    title: 'Инструменты',
    items: [
      { keys: 'P', desc: 'Перо / Сплайн Безье (Pen Tool)' },
      { keys: 'F', desc: 'Свободное рисование (Freehand)' },
      { keys: 'V', desc: 'Редактирование точек (Node Edit)' },
      { keys: 'G', desc: 'Привязка к сетке (Snap to Grid)' },
      { keys: 'R', desc: 'Инвертировать направление трассы' },
    ],
  },
  {
    title: 'Камера и навигация',
    items: [
      { keys: 'ПКМ + Drag', desc: 'Панорамирование «с захватом» правой кнопкой' },
      { keys: 'Space + Drag', desc: 'Панорамирование холста' },
      { keys: 'СКМ + Drag', desc: 'Панорамирование средней кнопкой' },
      { keys: 'Колесо мыши', desc: 'Зум к положению курсора' },
      { keys: 'H', desc: 'Центрировать камеру на трассе' },
    ],
  },
  {
    title: 'Правка и история',
    items: [
      { keys: 'Ctrl + Z', desc: 'Отменить действие (Undo)' },
      { keys: 'Ctrl + Shift + Z', desc: 'Повторить действие (Redo)' },
      { keys: 'Del / Backspace', desc: 'Удалить выбранный узел / последний узел' },
      { keys: '2× клик по узлу', desc: 'Переключить угол ↔ плавная дуга' },
      { keys: 'Alt + Drag ручки', desc: 'Сломать симметрию касательной' },
      { keys: 'Esc', desc: 'Снять выделение / закрыть окно' },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#121722] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Keyboard className="h-4 w-4 text-sky-400" />
            <span>Горячие клавиши</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-4 space-y-4">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 rounded-md bg-[#0d111a] px-2.5 py-1.5 border border-slate-800/70"
                  >
                    <span className="text-xs text-slate-300">{item.desc}</span>
                    <kbd className="shrink-0 rounded border border-slate-700 bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                      {item.keys}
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
