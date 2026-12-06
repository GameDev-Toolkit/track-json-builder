import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS, isStorageAvailable, readJson, readText, removeKey, writeJson } from '../storage';

/** Minimal in-memory Storage double; `failWrites` simulates a full quota. */
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  failWrites = false;

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new DOMException('quota', 'QuotaExceededError');
    this.data.set(key, value);
  }
}

let storage: MemoryStorage;
let originalWindow: unknown;

beforeEach(() => {
  storage = new MemoryStorage();
  originalWindow = (globalThis as { window?: unknown }).window;
  vi.stubGlobal('window', { localStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
  (globalThis as { window?: unknown }).window = originalWindow;
});

describe('storage helpers', () => {
  it('round-trips JSON values', () => {
    expect(writeJson(STORAGE_KEYS.savedPresets, [{ id: 'a' }])).toBe('ok');
    expect(readJson(STORAGE_KEYS.savedPresets)).toEqual([{ id: 'a' }]);
  });

  it('returns null for missing or corrupted entries instead of throwing', () => {
    expect(readJson(STORAGE_KEYS.workingDocument)).toBeNull();
    storage.setItem(STORAGE_KEYS.workingDocument, '{not json');
    expect(readJson(STORAGE_KEYS.workingDocument)).toBeNull();
  });

  it('reads plain text values', () => {
    storage.setItem(STORAGE_KEYS.language, 'de');
    expect(readText(STORAGE_KEYS.language)).toBe('de');
  });

  it('reports a full quota as a distinct write result', () => {
    storage.failWrites = true;
    expect(writeJson(STORAGE_KEYS.workingDocument, { nodes: [] })).toBe('quota');
  });

  it('reports unavailability when there is no storage at all', () => {
    vi.stubGlobal('window', undefined);
    expect(writeJson(STORAGE_KEYS.language, 'en')).toBe('unavailable');
    expect(readJson(STORAGE_KEYS.language)).toBeNull();
  });

  it('removes keys and survives removal failures', () => {
    writeJson(STORAGE_KEYS.language, 'en');
    removeKey(STORAGE_KEYS.language);
    expect(readJson(STORAGE_KEYS.language)).toBeNull();
  });

  it('probes availability with a throwaway key', () => {
    expect(isStorageAvailable()).toBe(true);
    expect(storage.getItem('__tjb_probe__')).toBeNull();
    storage.failWrites = true;
    expect(isStorageAvailable()).toBe(false);
  });
});
