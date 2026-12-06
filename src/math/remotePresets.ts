import type { AnchorNode, TrackMetadata } from '../types/track';
import { importedPointsToNodes, parseTrackJsonString } from './serialization';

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
const CACHE_KEY = 'tjb:circuits-index:v1';
export const INDEX_TTL_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 12_000;

const GROUP_META: Record<string, { label: string; order: number }> = {
  'f1/active': { label: 'F1 · Активные', order: 0 },
  'f1/historic': { label: 'F1 · Исторические', order: 1 },
  motogp: { label: 'MotoGP', order: 2 },
  indycar: { label: 'IndyCar', order: 3 },
  wec: { label: 'WEC', order: 4 },
  other: { label: 'Другие серии', order: 5 },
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

function toRemoteCircuit(path: string): RemoteCircuit | null {
  if (!path.toLowerCase().endsWith('.json')) return null;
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
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedIndex;
    if (!parsed || !Array.isArray(parsed.circuits) || typeof parsed.fetchedAt !== 'number') {
      return null;
    }
    return { fetchedAt: parsed.fetchedAt, circuits: parsed.circuits };
  } catch {
    return null;
  }
}

export function writeCachedIndex(circuits: RemoteCircuit[]): void {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ fetchedAt: Date.now(), circuits } satisfies CachedIndex)
    );
  } catch {
    /* storage full / disabled — caching is best effort only */
  }
}

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

function describeFetchError(err: unknown): string {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return 'GitHub не ответил вовремя';
  }
  if (err instanceof TypeError) {
    return 'Нет соединения с GitHub';
  }
  return err instanceof Error ? err.message : 'Неизвестная ошибка сети';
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
      throw new Error('Лимит запросов GitHub API — попробуйте позже');
    }
    if (res.status === 404) {
      throw new Error('Каталог трасс не найден в репозитории');
    }
    throw new Error(`GitHub API вернул ${res.status}`);
  }

  const data = (await res.json()) as { tree?: { path?: string; type?: string }[] };
  const circuits = sortRemoteCircuits(
    (data.tree ?? [])
      .filter((entry) => entry.type === 'blob' && typeof entry.path === 'string')
      .map((entry) => toRemoteCircuit(entry.path as string))
      .filter((entry): entry is RemoteCircuit => entry !== null)
  );

  if (circuits.length === 0) {
    throw new Error('В репозитории не найдено ни одной трассы');
  }

  writeCachedIndex(circuits);
  return circuits;
}

/**
 * Downloads a circuit file.
 * `raw.githubusercontent.com` is the fast CDN path; the GitHub contents API is
 * used as a fallback for networks where the raw host is blocked.
 */
async function fetchCircuitText(circuit: RemoteCircuit): Promise<string> {
  let rawError: string | null = null;
  try {
    const res = await fetchWithTimeout(`${RAW_BASE}/${circuit.path}`, { cache: 'no-cache' });
    if (res.ok) return await res.text();
    rawError = `raw ${res.status}`;
  } catch (err) {
    rawError = describeFetchError(err);
  }

  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${CIRCUITS_REPO.owner}/${CIRCUITS_REPO.repo}/contents/${circuit.path}?ref=${CIRCUITS_REPO.branch}`,
      { headers: { Accept: 'application/vnd.github.raw' }, cache: 'no-cache' }
    );
    if (res.ok) return await res.text();
    throw new Error(
      res.status === 403 || res.status === 429
        ? 'Лимит запросов GitHub API — попробуйте позже'
        : `файл недоступен (${res.status})`
    );
  } catch (err) {
    const apiMessage = err instanceof Error ? err.message : describeFetchError(err);
    throw new Error(`Не удалось скачать файл трассы: ${apiMessage}${rawError ? ` · ${rawError}` : ''}`);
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
    throw new Error('В файле трассы слишком мало точек');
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
