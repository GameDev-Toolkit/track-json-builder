import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { isStorageAvailable } from '../lib/storage';
import {
  INDEX_TTL_MS,
  fetchCircuitIndex,
  readCachedIndex,
  sortRemoteCircuits,
  type RemoteCircuit,
} from '../math/remotePresets';

export type RemoteCatalogStatus = 'loading' | 'ready' | 'stale' | 'error';

interface UseRemoteCircuitsResult {
  circuits: RemoteCircuit[];
  status: RemoteCatalogStatus;
  error: string | null;
  /** Timestamp of the listing currently on screen */
  updatedAt: number | null;
  reload: () => void;
}

/**
 * Loads the community circuit catalog from GitHub.
 * - served instantly from localStorage when cached (< 30 min)
 * - network errors fall back to stale cache, so the editor keeps working offline
 */
export function useRemoteCircuits(): UseRemoteCircuitsResult {
  // The cache is read once during the first render instead of three times.
  const [initial] = useState(() => readCachedIndex());

  const [circuits, setCircuits] = useState<RemoteCircuit[]>(() =>
    initial ? sortRemoteCircuits(initial.circuits) : []
  );
  const [status, setStatus] = useState<RemoteCatalogStatus>(() =>
    initial ? 'ready' : 'loading'
  );
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(() => initial?.fetchedAt ?? null);

  const inFlightRef = useRef(false);
  const lastFailureRef = useRef(0);
  const mountedRef = useRef(true);
  // Without storage the catalog still works, it just cannot be cached.
  // Probed lazily inside the loader so no side effect runs during render.
  const cacheableRef = useRef<boolean | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async (force: boolean) => {
    if (inFlightRef.current) return;
    // Back off for 2 minutes after a network failure so tab switching cannot
    // burn through GitHub's unauthenticated rate limit.
    if (!force && Date.now() - lastFailureRef.current < 2 * 60 * 1000) return;
    inFlightRef.current = true;

    if (cacheableRef.current === null) cacheableRef.current = isStorageAvailable();
    const cached = cacheableRef.current ? readCachedIndex() : null;
    const cacheFresh = Boolean(cached && Date.now() - cached.fetchedAt < INDEX_TTL_MS);
    if (!force && cacheFresh && cached) {
      setCircuits(sortRemoteCircuits(cached.circuits));
      setUpdatedAt(cached.fetchedAt);
      setStatus('ready');
      setError(null);
      inFlightRef.current = false;
      return;
    }

    setStatus('loading');

    try {
      const next = await fetchCircuitIndex(force);
      if (!mountedRef.current) return;
      setCircuits(next);
      setUpdatedAt(Date.now());
      setStatus('ready');
      setError(null);
      lastFailureRef.current = 0;
    } catch (err) {
      if (!mountedRef.current) return;
      const message = err instanceof Error ? err.message : t('net.catalogErrorGeneric');
      lastFailureRef.current = Date.now();
      setError(message);
      if (cached && cached.circuits.length > 0) {
        // Offline / rate-limited: keep the previously downloaded listing usable.
        setCircuits(sortRemoteCircuits(cached.circuits));
        setUpdatedAt(cached.fetchedAt);
        setStatus('stale');
      } else {
        setStatus('error');
      }
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  // Coming back to the tab with an outdated cache quietly pulls fresh circuits
  useEffect(() => {
    const onFocus = () => {
      const cached = readCachedIndex();
      if (!cached || Date.now() - cached.fetchedAt >= INDEX_TTL_MS) {
        void load(false);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [load]);

  const reload = useCallback(() => {
    setError(null);
    void load(true);
  }, [load]);

  return { circuits, status, error, updatedAt, reload };
}
