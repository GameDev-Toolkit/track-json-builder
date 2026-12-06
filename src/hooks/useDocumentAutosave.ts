import { useEffect } from 'react';
import { TIMING } from '../config';
import { t } from '../i18n';
import { STORAGE_KEYS, readJson, removeKey, writeJson } from '../lib/storage';
import { sanitizeDocument } from '../math/document';
import type { TrackDocument } from '../types/track';

/**
 * The working document is mirrored into `localStorage` so a reload — or a
 * browser crash — never loses what the user was drawing.
 *
 * Writes are debounced and skipped for an empty canvas: an empty document is
 * the absence of a snapshot, not a snapshot to restore.
 */

/** Reads the last working document, or `null` when nothing usable is stored. */
export function loadStoredDocument(): TrackDocument | null {
  return sanitizeDocument(readJson(STORAGE_KEYS.workingDocument), t('app.defaultTrackName'));
}

export function clearStoredDocument(): void {
  removeKey(STORAGE_KEYS.workingDocument);
}

export function useDocumentAutosave(doc: TrackDocument): void {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (doc.nodes.length === 0) {
        clearStoredDocument();
        return;
      }
      // Storage may be full or disabled; autosave is best effort by design and
      // the explicit "save preset" action reports failures to the user.
      writeJson(STORAGE_KEYS.workingDocument, doc);
    }, TIMING.autosaveMs);

    return () => window.clearTimeout(timer);
  }, [doc]);
}
