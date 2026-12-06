/**
 * Typed, failure-tolerant access to `localStorage`.
 *
 * The editor persists three independent things (language, saved presets and the
 * working document) plus a catalog cache. `localStorage` can throw at any time
 * — disabled in private mode, over quota, blocked by an embedding page — so
 * every call site goes through this module instead of touching the global.
 */

export const STORAGE_KEYS = {
  language: 'tjb:lang:v1',
  savedPresets: 'tjb:saved-presets:v1',
  workingDocument: 'tjb:document:v1',
  circuitsIndex: 'tjb:circuits-index:v1',
  overlays: 'tjb:overlays:v1',
  sampling: 'tjb:sampling:v1',
  panelOpen: 'tjb:panel:v1',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/** Outcome of a write: callers only surface a warning for `quota`. */
export type StorageWriteResult = 'ok' | 'quota' | 'unavailable';

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    // Accessing the property itself throws when storage is blocked.
    return null;
  }
}

export function isStorageAvailable(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    const probe = '__tjb_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

/** Reads and parses a JSON value; returns `null` for anything unexpected. */
export function readJson(key: string): unknown {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/** Reads a plain string value; returns `null` when missing or unreadable. */
export function readText(key: string): string | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown): StorageWriteResult {
  return writeText(key, JSON.stringify(value));
}

export function writeText(key: string, value: string): StorageWriteResult {
  const storage = getStorage();
  if (!storage) return 'unavailable';
  try {
    storage.setItem(key, value);
    return 'ok';
  } catch (error) {
    return isQuotaError(error) ? 'quota' : 'unavailable';
  }
}

export function removeKey(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* nothing to do — the value simply stays behind */
  }
}

function isQuotaError(error: unknown): boolean {
  if (!(error instanceof DOMException)) return false;
  // Chrome/Safari raise QuotaExceededError, Firefox raises NS_ERROR_DOM_QUOTA_REACHED.
  return (
    error.name === 'QuotaExceededError' ||
    error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    error.code === 22 ||
    error.code === 1014
  );
}
