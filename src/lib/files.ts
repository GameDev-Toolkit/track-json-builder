import { DOCUMENT_LIMITS, TIMING } from '../config';

/**
 * Browser file helpers.
 *
 * Downloading and clipboard access both have sharp edges (Safari aborts a
 * download whose object URL is revoked too early, `execCommand` is the only
 * fallback inside sandboxed iframes), so the quirks live here instead of being
 * repeated in components.
 */

const JSON_MIME = 'application/json;charset=utf-8';

/** Triggers a client-side download for text content. */
export function downloadTextFile(
  fileName: string,
  content: string,
  mimeType: string = JSON_MIME
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';

  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  // Revoking the URL in the same tick cancels the transfer in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), TIMING.downloadUrlTtlMs);
}

/** Copies text, falling back to a hidden textarea when the async API is blocked. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* permission denied or insecure context — try the legacy path */
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

export type ReadTextFileResult = { ok: true; text: string } | { ok: false; reason: 'tooLarge' | 'unreadable' };

/**
 * Reads a text file after checking its size, so a 500 MB drag-and-drop cannot
 * freeze the tab. The caller owns the user-facing message.
 */
export async function readTextFile(file: File): Promise<ReadTextFileResult> {
  if (file.size > DOCUMENT_LIMITS.maxImportBytes) {
    return { ok: false, reason: 'tooLarge' };
  }

  try {
    const text = await file.text();
    return { ok: true, text };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}
