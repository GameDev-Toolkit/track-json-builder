import { useEffect, useRef } from 'react';
import { isEditableElement } from '../lib/dom';

/** Arrow-key nudge distance in meters, coarse step when Shift is held. */
const NUDGE_STEP_M = 1;
const NUDGE_STEP_COARSE_M = 10;

/**
 * Editor-wide keyboard shortcuts.
 *
 * All decisions live in the handlers the caller supplies; this hook only owns
 * the mapping from key presses to those handlers. Handlers are read through a
 * ref, so the listener is registered once and never re-subscribed as editor
 * state changes — which used to happen on every selection or tool switch.
 */
export interface EditorShortcutHandlers {
  /** Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z / Ctrl+Y. */
  undo: () => void;
  redo: () => void;
  /** Tool switches: P, F, V. */
  selectPen: () => void;
  selectFreehand: () => void;
  selectNodes: () => void;
  /** H — fit the camera to the whole track. */
  fitCamera: () => void;
  /** G — toggle grid snapping. */
  toggleSnap: () => void;
  /** R — reverse the driving direction. */
  reverseTrack: () => void;
  /** ? — open the shortcut cheat sheet. */
  showShortcuts: () => void;
  /** Delete / Backspace — remove the current selection. Returns false when nothing was removed. */
  deleteSelection: () => boolean;
  /** Escape — leave the innermost active mode. */
  escape: () => void;
  /** Arrow keys — move the selected node by `dx`/`dy` meters. Returns false when it does not apply. */
  nudgeSelection: (dx: number, dy: number) => boolean;
}

export function useEditorShortcuts(
  /** Shortcuts are suspended while a modal owns the keyboard. */
  active: boolean,
  handlers: EditorShortcutHandlers
): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!activeRef.current) return;

      const handlersNow = handlersRef.current;
      const editable = isEditableElement(event.target);
      const mod = event.ctrlKey || event.metaKey;

      // Undo / redo stay available outside text fields and work on any layout
      // (e.key is 'z' or 'я' depending on the keyboard, e.code does not change).
      if (mod && !editable) {
        const key = event.key.toLowerCase();
        const isUndo = !event.shiftKey && (key === 'z' || event.code === 'KeyZ');
        const isRedo =
          (event.shiftKey && (key === 'z' || event.code === 'KeyZ')) ||
          key === 'y' ||
          event.code === 'KeyY';
        if (isUndo) {
          event.preventDefault();
          handlersNow.undo();
          return;
        }
        if (isRedo) {
          event.preventDefault();
          handlersNow.redo();
          return;
        }
      }

      if (editable || mod || event.altKey) return;

      const key = event.key.toLowerCase();

      if (key === 'p' || event.code === 'KeyP') {
        event.preventDefault();
        handlersNow.selectPen();
      } else if (key === 'f' || event.code === 'KeyF') {
        event.preventDefault();
        handlersNow.selectFreehand();
      } else if (key === 'v' || event.code === 'KeyV') {
        event.preventDefault();
        handlersNow.selectNodes();
      } else if (key === 'h' || event.code === 'KeyH') {
        event.preventDefault();
        handlersNow.fitCamera();
      } else if (key === 'g' || event.code === 'KeyG') {
        event.preventDefault();
        handlersNow.toggleSnap();
      } else if (key === 'r' || event.code === 'KeyR') {
        event.preventDefault();
        handlersNow.reverseTrack();
      } else if (event.key === '?') {
        event.preventDefault();
        handlersNow.showShortcuts();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        // Only swallow Backspace when it actually deleted something, so the
        // browser keeps its own behaviour everywhere else.
        if (handlersNow.deleteSelection()) event.preventDefault();
      } else if (event.key === 'Escape') {
        handlersNow.escape();
      } else if (
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown' ||
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight'
      ) {
        const step = event.shiftKey ? NUDGE_STEP_COARSE_M : NUDGE_STEP_M;
        const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
        const dy = event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0;
        if (handlersNow.nudgeSelection(dx, dy)) event.preventDefault();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
