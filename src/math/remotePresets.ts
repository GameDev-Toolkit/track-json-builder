import { DOCUMENT_LIMITS, TIMING } from '../config';
import { t } from '../i18n';
import { STORAGE_KEYS, readJson, writeJson } from '../lib/storage';
import type { AnchorNode, TrackMetadata } from '../types/track';
import { formatMegabytes, importedPointsToNodes, parseTrackJsonString } from './serialization';

/** Public repo of this very editor (top-left GitHub logo). */
export const APP_REPO_URL = 'https://github.com/GameDev-Toolkit/track-json-builder';

/**
 * Community catalog of ready-made circuits (JSON). The editor pulls it live,
 * so any push to that repo shows up here after a refresh — no redeploy needed.
 */
export const CIRCUITS_REPO = {
  owner: 'GameDev-Toolkit',
  repo: 'global-motorsport-circuits-json',
  branch: 'main',
  url: 'https://github.com/GameDev-Toolkit/global-motorsport-circuits-json',
  label: 'Global Motorsport Circuits',
} as const;

const TREE_API = `https://api.github.com/repos/${CIRCUITS_REPO.owner}/${CIRCUITS_REPO.repo}/git/trees/${CIRCUITS_REPO.branch}?recursive=1`;
const RAW_BASE = `https://raw.githubusercontent.com/${CIRCUITS_REPO.owner}/${CIRCUITS_REPO.repo}/${CIRCUITS_REPO.branch}`;

export interface RemoteCircuit {
  /** Repository path, e.g. `f1/active/albert_park_circuit.json` */
  path: string;
  /** Human readable name derived from the file name */
  label: string;
  /** Folder key, e.g. `f1/active`, `motogp` */
  group: string;
  groupLabel: string;
  groupOrder: number;
  /** Discipline folder (`f1`, `motogp`, …) */
  discipline: string;
}

export interface LoadedRemoteCircuit {
  circuit: RemoteCircuit;
  metadata: TrackMetadata;
  nodes: AnchorNode[];
  closed: boolean;
  pointCount: number;
  approxLengthMeters: number;
}

interface CachedIndex {
  fetchedAt: number;
  circuits: RemoteCircuit[];
}

/** Cached tree listing – GitHub's unauthenticated API allows 60 req/h per IP. */
export const INDEX_TTL_MS = 30 * 60 * 1000;

const GROUP_META: Record<string, { label: string; order: number }> = {
  'f1/active': { label: 'F1 · Active', order: 0 },
  'f1/historic': { label: 'F1 · Historic', order: 1 },
  motogp: { label: 'MotoGP', order: 2 },
  indycar: { label: 'IndyCar', order: 3 },
  wec: { label: 'WEC', order: 4 },
  other: { label: 'Other series', order: 5 },
};

/** Folders that never contain circuits (keeps the catalog clean & future-proof). */
const IGNORED_FOLDERS = new Set(['node_modules', '.github', 'docs', 'assets', 'scripts']);

const WORD_FIXES: Record<string, string> = {
  tt: 'TT',
  gp: 'GP',
  f1: 'F1',
  motogp: 'MotoGP',
  wec: 'WEC',
  indycar: 'IndyCar',
  gt3: 'GT3',
  fia: 'FIA',
  ims: 'IMS',
  nascar: 'NASCAR',
  wtcc: 'WTCC',
};

const LOWERCASE_WORDS = new Set([
  'de',
  'del',
  'della',
  'di',
  'da',
  'do',
  'dos',
  'du',
  'la',
  'le',
  'les',
  'van',
  'von',
  'of',
  'the',
  'and',
  'el',
]);

function prettifyFileName(fileName: string): string {
  const words = fileName
    .replace(/\.json$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      const fixed = WORD_FIXES[lower];
      if (fixed) return fixed;
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function resolveGroup(folder: string): { groupLabel: string; groupOrder: number } {
  const meta = GROUP_META[folder];
  if (meta) return { groupLabel: meta.label, groupOrder: meta.order };
  return {
    groupLabel: folder
      .split('/')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' · '),
    groupOrder: 50,
  };
}

/**
 * Repository paths are used to build request URLs, so they are validated
 * against a strict allow-list: no `..`, no absolute paths, no query strings.
 */
const SAFE_PATH = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.json$/;

function isSafeCircuitPath(path: string): boolean {
  if (!SAFE_PATH.test(path)) return false;
  return !path.split('/').some((segment) => segment === '.' || segment === '..');
}

function toRemoteCircuit(path: string): RemoteCircuit | null {
  if (!isSafeCircuitPath(path)) return null;
  const parts = path.split('/');
  // Root-level JSON files are repository metadata, not circuits
  if (parts.length < 2) return null;
  const discipline = parts[0];
  if (!discipline || discipline.startsWith('.') || IGNORED_FOLDERS.has(discipline)) return null;

  const folder = parts.slice(0, -1).join('/');
  const fileName = parts[parts.length - 1];
  const { groupLabel, groupOrder } = resolveGroup(folder);

  return {
    path,
    label: prettifyFileName(fileName) || fileName,
    group: folder,
    groupLabel,
    groupOrder,
    discipline,
  };
}

export function sortRemoteCircuits(circuits: RemoteCircuit[]): RemoteCircuit[] {
  return [...circuits].sort((a, b) => {
    if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
    if (a.group !== b.group) return a.group.localeCompare(b.group);
    return a.label.localeCompare(b.label);
  });
}

export function readCachedIndex(): CachedIndex | null {
  const parsed = readJson(STORAGE_KEYS.circuitsIndex) as Partial<CachedIndex> | null;
  if (!parsed || !Array.isArray(parsed.circuits) || typeof parsed.fetchedAt !== 'number') {
    return null;
  }

  // Cached entries were written by this app, but storage is still a trust
  // boundary: rebuild each row instead of handing the parsed object to the UI.
  const circuits: RemoteCircuit[] = [];
  for (const entry of parsed.circuits) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Partial<RemoteCircuit>;
    if (typeof row.path !== 'string' || !isSafeCircuitPath(row.path)) continue;
    if (typeof row.label !== 'string' || row.label.length === 0) continue;
    const rebuilt = toRemoteCircuit(row.path);
    if (rebuilt) circuits.push(rebuilt);
  }

  return circuits.length > 0 ? { fetchedAt: parsed.fetchedAt, circuits } : null;
}

export function writeCachedIndex(circuits: RemoteCircuit[]): void {
  // Caching is best effort: a full or disabled storage must never break loading.
  writeJson(STORAGE_KEYS.circuitsIndex, { fetchedAt: Date.now(), circuits } satisfies CachedIndex);
}

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMING.requestTimeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

function describeFetchError(err: unknown): string {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return t('net.timeout');
  }
  if (err instanceof TypeError) {
    return t('net.offline');
  }
  return err instanceof Error ? err.message : t('err.unknownNetwork');
}

/** Loads the catalog listing straight from the repository tree. */
export async function fetchCircuitIndex(force = false): Promise<RemoteCircuit[]> {
  let res: Response;
  try {
    res = await fetchWithTimeout(TREE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: force ? 'no-store' : 'default',
    });
  } catch (err) {
    throw new Error(describeFetchError(err));
  }

  if (!res.ok) {
    if (res.status === 403 || res.status === 429) {
      throw new Error(t('net.rateLimit'));
    }
    if (res.status === 404) {
      throw new Error(t('net.catalogNotFound'));
    }
    throw new Error(t('net.apiStatus', { status: res.status }));
  }

  const data = (await res.json()) as { tree?: { path?: string; type?: string }[] };
  const circuits = sortRemoteCircuits(
    (data.tree ?? [])
      .filter((entry) => entry.type === 'blob' && typeof entry.path === 'string')
      .map((entry) => toRemoteCircuit(entry.path as string))
      .filter((entry): entry is RemoteCircuit => entry !== null)
  );

  if (circuits.length === 0) {
    throw new Error(t('net.emptyRepo'));
  }

  writeCachedIndex(circuits);
  return circuits;
}

/**
 * Downloads a circuit file.
 * `raw.githubusercontent.com` is the fast CDN path; the GitHub contents API is
 * used as a fallback for networks where the raw host is blocked.
 */
function assertPayloadSize(text: string): string {
  if (text.length <= DOCUMENT_LIMITS.maxRemoteBytes) return text;
  throw new Error(
    t('err.importTooLarge', {
      limit: formatMegabytes(DOCUMENT_LIMITS.maxRemoteBytes),
      size: formatMegabytes(text.length),
    })
  );
}

async function fetchCircuitText(circuit: RemoteCircuit): Promise<string> {
  if (!isSafeCircuitPath(circuit.path)) {
    throw new Error(t('net.fileUnavailable', { status: 'invalid path' }));
  }

  try {
    const res = await fetchWithTimeout(`${RAW_BASE}/${circuit.path}`, { cache: 'no-cache' });
    if (res.ok) return assertPayloadSize(await res.text());
  } catch {
    /* raw host blocked or unreachable — fall through to the Contents API */
  }

  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${CIRCUITS_REPO.owner}/${CIRCUITS_REPO.repo}/contents/${circuit.path}?ref=${CIRCUITS_REPO.branch}`,
      { headers: { Accept: 'application/vnd.github.raw' }, cache: 'no-cache' }
    );
    if (res.ok) return assertPayloadSize(await res.text());
    throw new Error(
      res.status === 403 || res.status === 429
        ? t('net.rateLimit')
        : t('net.fileUnavailable', { status: res.status })
    );
  } catch (err) {
    const apiMessage = err instanceof Error ? err.message : describeFetchError(err);
    throw new Error(t('net.downloadFailed', { error: apiMessage }));
  }
}

/** Downloads one circuit JSON and converts it into editable Bezier nodes. */
export async function loadRemoteCircuit(
  circuit: RemoteCircuit,
  simplifyEpsilon = 2
): Promise<LoadedRemoteCircuit> {
  const text = await fetchCircuitText(circuit);
  const parsed = parseTrackJsonString(text);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }

  const nodes = importedPointsToNodes(
    parsed.data.rawPoints,
    parsed.data.detectedClosed,
    'smooth',
    simplifyEpsilon
  );
  if (nodes.length < 2) {
    throw new Error(t('net.tooFewPoints'));
  }

  return {
    circuit,
    metadata: {
      ...parsed.data.metadata,
      name: parsed.data.metadata.name || circuit.label,
    },
    nodes,
    closed: parsed.data.detectedClosed,
    pointCount: parsed.data.rawPoints.length,
    approxLengthMeters: parsed.data.approxLengthMeters,
  };
}
