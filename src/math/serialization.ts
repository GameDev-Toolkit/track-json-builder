import type { AnchorNode, TrackJson, TrackMetadata, TrackStatus, Vec2 } from '../types/track';
import {
  catmullRomToBezierNodes,
  polylineToCornerNodes,
  rebaseAndRoundPoints,
  rebaseNodesToOrigin,
} from './bezier';
import { deduplicatePolyline, rdpSimplify, rdpSimplifyClosed } from './smoothing';
import { dist, round2 } from './vector';

const CYRILLIC_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ґ: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  є: 'ye',
  ж: 'zh',
  з: 'z',
  и: 'i',
  і: 'i',
  ї: 'yi',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

/**
 * Convert track name (Latin, Cyrillic, accented characters) into a clean filename slug.
 * Example: "Albert Park Circuit" -> "albert-park-circuit"
 * Example: "Сочи Автодром" -> "sochi-avtodrom"
 */
export function toTrackSlug(name: string): string {
  const lowered = name.trim().toLowerCase();

  // Transliterate Cyrillic before NFKD so composed letters like й, ё, ї keep exact mappings
  let transliterated = '';
  for (const ch of lowered) {
    if (ch in CYRILLIC_MAP) {
      transliterated += CYRILLIC_MAP[ch];
    } else {
      transliterated += ch;
    }
  }

  const normalized = transliterated
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

  const slug = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  return slug || 'custom-track';
}

/**
 * Format numeric coordinate to valid RFC 8259 JSON with max 2 decimal places.
 * Whole numbers get ".0" so {"x": 0.0, "y": 0.0} matches the exact required format.
 */
export function formatCoord(value: number): string {
  const r = round2(value);
  if (r === 0) return '0.0';
  if (Number.isInteger(r)) return `${r}.0`;
  return String(r);
}

/**
 * Build the strict target JSON object (guaranteeing points[0] = { x: 0, y: 0 }).
 */
export function buildTrackJsonObject(
  metadata: TrackMetadata,
  worldPoints: Vec2[],
  isClosedWithClosingPoint: boolean
): TrackJson {
  const rebased = rebaseAndRoundPoints(worldPoints, isClosedWithClosingPoint);
  return {
    name: metadata.name.trim() || 'Untitled Circuit',
    disciplines: metadata.disciplines.map((d) => d.trim()).filter(Boolean),
    status: metadata.status,
    points: rebased,
  };
}

/**
 * Serialize TrackJson into clean, readable, strictly valid JSON matching:
 * {
 *   "name": "Albert Park Circuit",
 *   "disciplines": ["f1"],
 *   "status": "active",
 *   "points": [
 *     {"x": 0.0, "y": 0.0},
 *     {"x": -16.17, "y": 16.59}
 *   ]
 * }
 */
export function formatTrackJson(track: TrackJson): string {
  const nameJson = JSON.stringify(track.name);
  const discJson = `[${track.disciplines.map((d) => JSON.stringify(d)).join(', ')}]`;
  const statusJson = JSON.stringify(track.status);

  if (track.points.length === 0) {
    return `{\n  "name": ${nameJson},\n  "disciplines": ${discJson},\n  "status": ${statusJson},\n  "points": []\n}`;
  }

  const pointLines = track.points.map((pt, idx) => {
    const comma = idx < track.points.length - 1 ? ',' : '';
    const xStr = idx === 0 ? '0.0' : formatCoord(pt.x);
    const yStr = idx === 0 ? '0.0' : formatCoord(pt.y);
    return `    {"x": ${xStr}, "y": ${yStr}}${comma}`;
  });

  return (
    `{\n` +
    `  "name": ${nameJson},\n` +
    `  "disciplines": ${discJson},\n` +
    `  "status": ${statusJson},\n` +
    `  "points": [\n` +
    `${pointLines.join('\n')}\n` +
    `  ]\n` +
    `}`
  );
}

const VALID_STATUSES: TrackStatus[] = [
  'active',
  'historic',
  'proposed',
  'under_construction',
];

export interface ParsedTrackImport {
  metadata: TrackMetadata;
  rawPoints: Vec2[];
  detectedClosed: boolean;
  hasClosingPoint: boolean;
  approxLengthMeters: number;
  warnings: string[];
}

export function parseTrackJsonString(input: string):
  | { ok: true; data: ParsedTrackImport }
  | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Синтаксическая ошибка JSON';
    return { ok: false, error: `Невалидный JSON: ${msg}` };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Корневой элемент должен быть JSON-объектом { ... }.' };
  }

  const obj = raw as Record<string, unknown>;
  const warnings: string[] = [];

  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim()
      : 'Imported Circuit';
  if (typeof obj.name !== 'string') {
    warnings.push('Поле "name" отсутствует — установлено значение по умолчанию.');
  }

  let disciplines: string[] = [];
  if (Array.isArray(obj.disciplines)) {
    disciplines = obj.disciplines
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim());
  } else {
    warnings.push('Поле "disciplines" отсутствует — задано ["f1"].');
    disciplines = ['f1'];
  }

  let status: TrackStatus = 'active';
  if (typeof obj.status === 'string' && VALID_STATUSES.includes(obj.status as TrackStatus)) {
    status = obj.status as TrackStatus;
  } else if (obj.status !== undefined) {
    warnings.push(`Неизвестный status "${String(obj.status)}" — приведён к "active".`);
  }

  if (!Array.isArray(obj.points)) {
    return { ok: false, error: 'Отсутствует обязательный массив "points".' };
  }

  const parsedPoints: Vec2[] = [];
  for (let i = 0; i < obj.points.length; i++) {
    const p = obj.points[i] as Record<string, unknown> | null;
    if (
      !p ||
      typeof p !== 'object' ||
      typeof p.x !== 'number' ||
      typeof p.y !== 'number' ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y)
    ) {
      return {
        ok: false,
        error: `Некорректная точка points[${i}]: ожидается объект {"x": number, "y": number}.`,
      };
    }
    parsedPoints.push({ x: p.x, y: p.y });
  }

  if (parsedPoints.length < 2) {
    return { ok: false, error: 'Массив "points" должен содержать минимум 2 точки.' };
  }

  // Rebase relative to first point if non-zero
  const origin = parsedPoints[0];
  if (Math.abs(origin.x) > 1e-4 || Math.abs(origin.y) > 1e-4) {
    warnings.push(
      `Первая точка (${round2(origin.x)}, ${round2(origin.y)}) перенесена в (0.0, 0.0).`
    );
  }
  const rebased = parsedPoints.map((p, idx) =>
    idx === 0 ? { x: 0, y: 0 } : { x: p.x - origin.x, y: p.y - origin.y }
  );

  // Detect closing point and whether circuit forms a loop
  const first = rebased[0];
  const last = rebased[rebased.length - 1];
  const endGap = dist(first, last);

  // Estimate average segment length
  let totalLen = 0;
  for (let i = 1; i < rebased.length; i++) {
    totalLen += dist(rebased[i - 1], rebased[i]);
  }
  const avgSeg = totalLen / Math.max(rebased.length - 1, 1);

  const hasClosingPoint = rebased.length >= 4 && endGap <= Math.max(0.5, avgSeg * 0.25);
  const detectedClosed =
    hasClosingPoint || (rebased.length >= 6 && endGap <= Math.max(35, avgSeg * 3.5));

  const cleanPoints = hasClosingPoint ? rebased.slice(0, -1) : rebased;
  const loopLength = detectedClosed
    ? totalLen + (hasClosingPoint ? 0 : dist(cleanPoints[cleanPoints.length - 1], cleanPoints[0]))
    : totalLen;

  return {
    ok: true,
    data: {
      metadata: { name, disciplines, status },
      rawPoints: cleanPoints,
      detectedClosed,
      hasClosingPoint,
      approxLengthMeters: loopLength,
      warnings,
    },
  };
}

/**
 * Convert imported points into editable AnchorNodes.
 * - mode 'smooth': simplifies dense tracks via RDP + fits Catmull-Rom Bezier handles
 * - mode 'exact': preserves every imported vertex as a corner node (ideal for small counts / lossless edit)
 */
export function importedPointsToNodes(
  rawPoints: Vec2[],
  closed: boolean,
  mode: 'smooth' | 'exact',
  simplifyEpsilon = 2.0
): AnchorNode[] {
  const deduped = deduplicatePolyline(rawPoints, 0.05, closed);
  if (deduped.length === 0) return [];

  if (mode === 'exact') {
    return rebaseNodesToOrigin(polylineToCornerNodes(deduped)).nodes;
  }

  const effectiveClosed = closed && deduped.length >= 3;
  const shouldSimplify = deduped.length > 42 && simplifyEpsilon > 0;
  const pts = shouldSimplify
    ? effectiveClosed
      ? rdpSimplifyClosed(deduped, simplifyEpsilon)
      : rdpSimplify(deduped, simplifyEpsilon)
    : deduped;

  const nodes = catmullRomToBezierNodes(pts, effectiveClosed, 0.32);
  return rebaseNodesToOrigin(nodes).nodes;
}
