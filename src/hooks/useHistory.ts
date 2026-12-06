import { useCallback, useState } from 'react';

interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

const MAX_HISTORY = 60;

export function useHistory<T>(initial: T | (() => T)) {
  const [state, setState] = useState<HistoryState<T>>(() => ({
    past: [],
    present: typeof initial === 'function' ? (initial as () => T)() : initial,
    future: [],
  }));

  const push = useCallback((next: T | ((prev: T) => T)) => {
    setState((curr) => {
      const resolved = typeof next === 'function' ? (next as (p: T) => T)(curr.present) : next;
      const past = [...curr.past, curr.present];
      if (past.length > MAX_HISTORY) past.shift();
      return {
        past,
        present: resolved,
        future: [],
      };
    });
  }, []);

  /** Update current snapshot WITHOUT adding a history entry (e.g. during live drag). */
  const replace = useCallback((next: T | ((prev: T) => T)) => {
    setState((curr) => ({
      ...curr,
      present: typeof next === 'function' ? (next as (p: T) => T)(curr.present) : next,
    }));
  }, []);

  /** Commit a previously saved baseline snapshot + final state as one atomic Undo step. */
  const commitFromBaseline = useCallback((baseline: T, finalValue: T) => {
    setState((curr) => {
      const past = [...curr.past, baseline];
      if (past.length > MAX_HISTORY) past.shift();
      return {
        past,
        present: finalValue,
        future: [],
      };
    });
  }, []);

  const undo = useCallback(() => {
    setState((curr) => {
      if (curr.past.length === 0) return curr;
      const previous = curr.past[curr.past.length - 1];
      return {
        past: curr.past.slice(0, -1),
        present: previous,
        future: [curr.present, ...curr.future].slice(0, MAX_HISTORY),
      };
    });
  }, []);

  const redo = useCallback(() => {
    setState((curr) => {
      if (curr.future.length === 0) return curr;
      const next = curr.future[0];
      return {
        past: [...curr.past, curr.present].slice(-MAX_HISTORY),
        present: next,
        future: curr.future.slice(1),
      };
    });
  }, []);

  return {
    present: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    historyDepth: state.past.length,
    push,
    replace,
    commitFromBaseline,
    undo,
    redo,
  };
}
