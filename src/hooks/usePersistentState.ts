import { useCallback, useEffect, useRef, useState } from 'react';
import { readJson, writeJson } from '../lib/storage';

/**
 * `useState` whose value survives a reload.
 *
 * The stored value goes through a reviver instead of a cast: a preference file
 * written by an older version, or edited by hand, must never be able to put the
 * editor into an invalid state.
 */
export function usePersistentState<T>(
  storageKey: string,
  fallback: T,
  revive: (raw: unknown) => T | null
): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => revive(readJson(storageKey)) ?? fallback);

  // Skip the write that would otherwise run for the initial value.
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    writeJson(storageKey, value);
  }, [storageKey, value]);

  const update = useCallback((next: T | ((prev: T) => T)) => {
    setValue((prev) => (typeof next === 'function' ? (next as (p: T) => T)(prev) : next));
  }, []);

  return [value, update];
}
