import { readCachedMap, writeCachedMap } from './mapCacheDb';
import type {
  CellBounds,
  ClipOverlay,
  ClipZone,
  MainMapState,
  MergeLayer,
  ParsedArrow,
  RegionOverlay,
} from '../types/merge';

export const CHUNK_SIZE = 16;

export interface ExtractedMapMeta {
  data: string;
  id?: string;
  name?: string;
}

export function extractMapMeta(text: string): ExtractedMapMeta {
  const clean = text.trim();
  if (!clean) return { data: '' };

  if (clean.startsWith('{')) {
    try {
      const json = JSON.parse(clean) as Record<string, unknown>;
      if (typeof json.data === 'string') {
        return {
          data: json.data.trim(),
          id: typeof json.id === 'string' ? json.id : undefined,
          name: typeof json.name === 'string' ? json.name : undefined,
        };
      }
    } catch {
      // fall through as raw text
    }
  }

  return { data: clean };
}

export function decodeBase64ToBytes(text: string): Uint8Array {
  const { data } = extractMapMeta(text);
  if (!data) return new Uint8Array(0);

  const binary = atob(data.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function parseMapData(rawData: string): ParsedArrow[] {
  const trimmed = rawData.trim();
  if (!trimmed) return [];

  const buffer = decodeBase64ToBytes(trimmed);
  if (buffer.length < 4) {
    throw new Error('Payload too small (expected at least 4 bytes)');
  }

  let index = 0;
  let version = buffer[index++];
  version |= buffer[index++] << 8;

  if (version !== 0) {
    throw new Error(`Unsupported save version: ${version}`);
  }

  let chunksCount = buffer[index++];
  chunksCount |= buffer[index++] << 8;

  const arrows: ParsedArrow[] = [];

  for (let i = 0; i < chunksCount; i++) {
    let chunkX = buffer[index++];
    chunkX |= (buffer[index++] & 0x7f) << 8;
    if ((buffer[index - 1] & 0x80) !== 0) chunkX = -chunkX;

    let chunkY = buffer[index++];
    chunkY |= (buffer[index++] & 0x7f) << 8;
    if ((buffer[index - 1] & 0x80) !== 0) chunkY = -chunkY;

    const arrowsTypesCount = buffer[index++] + 1;

    for (let j = 0; j < arrowsTypesCount; j++) {
      const type = buffer[index++];
      const typeCount = buffer[index++] + 1;

      for (let k = 0; k < typeCount; k++) {
        const position = buffer[index++];
        const rotByte = buffer[index++];

        const localX = position & 0xf;
        const localY = position >> 4;

        const globalX = chunkX * CHUNK_SIZE + localX;
        const globalY = chunkY * CHUNK_SIZE + localY;

        if (type !== 0) {
          arrows.push({
            x: globalX,
            y: globalY,
            type,
            rotation: rotByte & 0x3,
            flipped: (rotByte & 0x4) !== 0,
          });
        }
      }
    }
  }

  return arrows;
}

export function encodeMapData(arrows: ParsedArrow[]): string {
  const chunks = new Map<string, { cx: number; cy: number; items: ParsedArrow[] }>();

  for (const arrow of arrows) {
    if (arrow.type === 0) continue;
    const cx = Math.floor(arrow.x / CHUNK_SIZE);
    const cy = Math.floor(arrow.y / CHUNK_SIZE);
    const key = `${cx},${cy}`;
    let entry = chunks.get(key);
    if (!entry) {
      entry = { cx, cy, items: [] };
      chunks.set(key, entry);
    }
    entry.items.push(arrow);
  }

  const buffer: number[] = [];
  buffer.push(0, 0); // version 0
  buffer.push(chunks.size & 0xff, (chunks.size >> 8) & 0xff);

  for (const { cx, cy, items } of chunks.values()) {
    const chunkBytesX = [Math.abs(cx) & 0xff, (Math.abs(cx) >> 8) & 0x7f];
    const chunkBytesY = [Math.abs(cy) & 0xff, (Math.abs(cy) >> 8) & 0x7f];
    if (cx < 0) chunkBytesX[1] |= 0x80;
    if (cy < 0) chunkBytesY[1] |= 0x80;

    buffer.push(...chunkBytesX, ...chunkBytesY);

    const byType = new Map<number, ParsedArrow[]>();
    for (const item of items) {
      let list = byType.get(item.type);
      if (!list) {
        list = [];
        byType.set(item.type, list);
      }
      list.push(item);
    }

    buffer.push(byType.size - 1);
    for (const [type, list] of byType.entries()) {
      buffer.push(type);
      buffer.push(list.length - 1);
      for (const arrow of list) {
        const localX = arrow.x - cx * CHUNK_SIZE;
        const localY = arrow.y - cy * CHUNK_SIZE;
        const position = localX | (localY << 4);
        const rotByte = (arrow.rotation & 0x3) | ((arrow.flipped ? 1 : 0) << 2);
        buffer.push(position, rotByte);
      }
    }
  }

  return encodeBytesToBase64(Uint8Array.from(buffer));
}

export function computeBounds(
  arrows: ParsedArrow[],
  offsetX = 0,
  offsetY = 0,
): CellBounds | null {
  if (arrows.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const a of arrows) {
    const gx = a.x + offsetX;
    const gy = a.y + offsetY;
    if (gx < minX) minX = gx;
    if (gy < minY) minY = gy;
    if (gx > maxX) maxX = gx;
    if (gy > maxY) maxY = gy;
  }

  return { minX, minY, maxX, maxY };
}

export function mergeBounds(a: CellBounds | null, b: CellBounds | null): CellBounds | null {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

export function isInsideClip(x: number, y: number, clip: ClipZone): boolean {
  const minX = Math.min(clip.x1, clip.x2);
  const maxX = Math.max(clip.x1, clip.x2);
  const minY = Math.min(clip.y1, clip.y2);
  const maxY = Math.max(clip.y1, clip.y2);
  return x >= minX && x <= maxX && y >= minY && y <= maxY;
}

export function applyClips(arrows: ParsedArrow[], clips: ClipZone[]): ParsedArrow[] {
  if (!clips || clips.length === 0) return arrows;

  const keepZones = clips.filter((c) => c.mode === 'keep');
  const cutZones = clips.filter((c) => c.mode === 'cut');

  return arrows.filter((a) => {
    if (keepZones.length > 0 && !keepZones.some((z) => isInsideClip(a.x, a.y, z))) {
      return false;
    }
    if (cutZones.length > 0 && cutZones.some((z) => isInsideClip(a.x, a.y, z))) {
      return false;
    }
    return true;
  });
}

export interface SceneLayer {
  uid: string;
  arrows: ParsedArrow[];
  offsetX: number;
  offsetY: number;
}

export interface CompositeScene {
  layers: SceneLayer[];
  clippedOutLayers: SceneLayer[];
  regions: RegionOverlay[];
  clipOverlays: ClipOverlay[];
  totalBounds: CellBounds | null;
  totalCellsCount: number;
}

const filteredArrowsCache = new WeakMap<
  ParsedArrow[],
  { clips: ClipZone[]; result: ParsedArrow[]; bounds: CellBounds | null }
>();

function getFilteredWithBounds(
  arrows: ParsedArrow[],
  clips: ClipZone[],
): { result: ParsedArrow[]; bounds: CellBounds | null } {
  const cached = filteredArrowsCache.get(arrows);
  if (cached && cached.clips === clips) {
    return { result: cached.result, bounds: cached.bounds };
  }
  const result = applyClips(arrows, clips);
  const bounds = result === arrows ? computeBounds(arrows) : computeBounds(result);
  filteredArrowsCache.set(arrows, { clips, result, bounds });
  return { result, bounds };
}

export function buildCompositeScene(
  main: MainMapState,
  merges: MergeLayer[],
  activeTab: string, // 'main' or MergeLayer.uid
  selectedMergeUid: string | null = null,
): CompositeScene {
  const layers: SceneLayer[] = [];
  const clippedOutLayers: SceneLayer[] = [];
  const regions: RegionOverlay[] = [];
  const clipOverlays: ClipOverlay[] = [];
  let totalBounds: CellBounds | null = null;
  let totalCellsCount = 0;

  if (activeTab === 'main') {
    if (main.visible !== false) {
      const { result: mainFiltered, bounds: mainBounds } = getFilteredWithBounds(
        main.arrows,
        main.clips,
      );
      layers.push({
        uid: 'main',
        arrows: mainFiltered,
        offsetX: 0,
        offsetY: 0,
      });
      totalCellsCount += mainFiltered.length;
      totalBounds = mergeBounds(totalBounds, mainBounds);

      if (selectedMergeUid === null && main.clips.length > 0) {
        const keptSet = new Set(mainFiltered);
        const out = main.arrows.filter((a) => !keptSet.has(a));
        if (out.length > 0) {
          clippedOutLayers.push({ uid: 'main-out', arrows: out, offsetX: 0, offsetY: 0 });
        }
      }
    }

    for (const clip of main.clips) {
      clipOverlays.push({
        uid: clip.uid,
        ownerUid: 'main',
        ownerOffsetX: 0,
        ownerOffsetY: 0,
        mode: clip.mode,
        bounds: {
          minX: Math.min(clip.x1, clip.x2),
          minY: Math.min(clip.y1, clip.y2),
          maxX: Math.max(clip.x1, clip.x2),
          maxY: Math.max(clip.y1, clip.y2),
        },
      });
    }

    for (const layer of merges) {
      if (!layer.visible) continue;

      const { result: filteredArrows, bounds: localFilteredBounds } =
        getFilteredWithBounds(layer.arrows, layer.clips);

      layers.push({
        uid: layer.uid,
        arrows: filteredArrows,
        offsetX: layer.offsetX,
        offsetY: layer.offsetY,
      });
      totalCellsCount += filteredArrows.length;

      const fullLocalBounds = layer.bounds;
      const fullGlobalBounds: CellBounds | null = fullLocalBounds
        ? {
            minX: fullLocalBounds.minX + layer.offsetX,
            minY: fullLocalBounds.minY + layer.offsetY,
            maxX: fullLocalBounds.maxX + layer.offsetX,
            maxY: fullLocalBounds.maxY + layer.offsetY,
          }
        : null;
      const filteredGlobalBounds: CellBounds | null = localFilteredBounds
        ? {
            minX: localFilteredBounds.minX + layer.offsetX,
            minY: localFilteredBounds.minY + layer.offsetY,
            maxX: localFilteredBounds.maxX + layer.offsetX,
            maxY: localFilteredBounds.maxY + layer.offsetY,
          }
        : null;

      const fallbackBounds: CellBounds = fullGlobalBounds ?? {
        minX: layer.offsetX,
        minY: layer.offsetY,
        maxX: layer.offsetX + 3,
        maxY: layer.offsetY + 3,
      };
      const innerBounds = layer.clips.length > 0 ? filteredGlobalBounds : null;

      regions.push({
        uid: layer.uid,
        mapId: layer.mapId,
        name: layer.name || layer.mapId || 'Merge',
        color: layer.color,
        offsetX: layer.offsetX,
        offsetY: layer.offsetY,
        bounds: fallbackBounds,
        innerBounds,
        arrowCount: filteredArrows.length,
        overlapCount: 0,
      });

      if (selectedMergeUid === layer.uid) {
        if (layer.clips.length > 0) {
          const keptSet = new Set(filteredArrows);
          const out = layer.arrows.filter((a) => !keptSet.has(a));
          if (out.length > 0) {
            clippedOutLayers.push({
              uid: `${layer.uid}-out`,
              arrows: out,
              offsetX: layer.offsetX,
              offsetY: layer.offsetY,
            });
          }
        }
        for (const clip of layer.clips) {
          clipOverlays.push({
            uid: clip.uid,
            ownerUid: layer.uid,
            ownerOffsetX: layer.offsetX,
            ownerOffsetY: layer.offsetY,
            mode: clip.mode,
            bounds: {
              minX: Math.min(clip.x1, clip.x2) + layer.offsetX,
              minY: Math.min(clip.y1, clip.y2) + layer.offsetY,
              maxX: Math.max(clip.x1, clip.x2) + layer.offsetX,
              maxY: Math.max(clip.y1, clip.y2) + layer.offsetY,
            },
          });
        }
      }

      totalBounds = mergeBounds(totalBounds, fallbackBounds);
    }
  } else {
    const target = merges.find((m) => m.uid === activeTab);
    if (target) {
      const { result: filteredArrows, bounds: localFilteredBounds } =
        getFilteredWithBounds(target.arrows, target.clips);

      layers.push({
        uid: target.uid,
        arrows: filteredArrows,
        offsetX: target.offsetX,
        offsetY: target.offsetY,
      });
      totalCellsCount += filteredArrows.length;

      const fullLocalBounds = target.bounds;
      const fullGlobalBounds: CellBounds | null = fullLocalBounds
        ? {
            minX: fullLocalBounds.minX + target.offsetX,
            minY: fullLocalBounds.minY + target.offsetY,
            maxX: fullLocalBounds.maxX + target.offsetX,
            maxY: fullLocalBounds.maxY + target.offsetY,
          }
        : null;
      const filteredGlobalBounds: CellBounds | null = localFilteredBounds
        ? {
            minX: localFilteredBounds.minX + target.offsetX,
            minY: localFilteredBounds.minY + target.offsetY,
            maxX: localFilteredBounds.maxX + target.offsetX,
            maxY: localFilteredBounds.maxY + target.offsetY,
          }
        : null;

      const fallbackBounds: CellBounds = fullGlobalBounds ?? {
        minX: target.offsetX,
        minY: target.offsetY,
        maxX: target.offsetX + 3,
        maxY: target.offsetY + 3,
      };
      const innerBounds = target.clips.length > 0 ? filteredGlobalBounds : null;

      regions.push({
        uid: target.uid,
        mapId: target.mapId,
        name: target.name || target.mapId || 'Merge',
        color: target.color,
        offsetX: target.offsetX,
        offsetY: target.offsetY,
        bounds: fallbackBounds,
        innerBounds,
        arrowCount: filteredArrows.length,
        overlapCount: 0,
      });

      if (target.clips.length > 0) {
        const keptSet = new Set(filteredArrows);
        const out = target.arrows.filter((a) => !keptSet.has(a));
        if (out.length > 0) {
          clippedOutLayers.push({
            uid: `${target.uid}-out`,
            arrows: out,
            offsetX: target.offsetX,
            offsetY: target.offsetY,
          });
        }
      }

      for (const clip of target.clips) {
        clipOverlays.push({
          uid: clip.uid,
          ownerUid: target.uid,
          ownerOffsetX: target.offsetX,
          ownerOffsetY: target.offsetY,
          mode: clip.mode,
          bounds: {
            minX: Math.min(clip.x1, clip.x2) + target.offsetX,
            minY: Math.min(clip.y1, clip.y2) + target.offsetY,
            maxX: Math.max(clip.x1, clip.x2) + target.offsetX,
            maxY: Math.max(clip.y1, clip.y2) + target.offsetY,
          },
        });
      }

      totalBounds = fallbackBounds;
    }
  }

  return {
    layers,
    clippedOutLayers,
    regions,
    clipOverlays,
    totalBounds,
    totalCellsCount,
  };
}

export function parseClipParam(clipStr?: string | null): ClipZone[] {
  if (!clipStr) return [];
  const zones: ClipZone[] = [];
  const parts = clipStr.split('~').filter((p) => p.trim().length > 0);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    const prefix = part[0]?.toLowerCase();
    if (prefix !== 'k' && prefix !== 'c') continue;
    const coords = part.slice(1).split(',');
    if (coords.length !== 4) continue;
    const x1 = Number.parseInt(coords[0], 10);
    const y1 = Number.parseInt(coords[1], 10);
    const x2 = Number.parseInt(coords[2], 10);
    const y2 = Number.parseInt(coords[3], 10);
    if ([x1, y1, x2, y2].some(Number.isNaN)) continue;
    zones.push({
      uid: `url_c_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      mode: prefix === 'k' ? 'keep' : 'cut',
      x1,
      y1,
      x2,
      y2,
    });
  }
  return zones;
}

export function encodeClipParam(clips?: ClipZone[]): string {
  if (!clips || clips.length === 0) return '';
  return clips
    .map((c) => `${c.mode === 'keep' ? 'k' : 'c'}${c.x1},${c.y1},${c.x2},${c.y2}`)
    .join('~');
}

export interface ParsedGraphDlcUrl {
  mainId: string;
  mainClips: ClipZone[];
  merges: Array<{ mapId: string; offsetX: number; offsetY: number; clips: ClipZone[] }>;
}

export function parseGraphDlcUrl(input: string): ParsedGraphDlcUrl {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Empty URL');
  }

  let url: URL;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    url = new URL(trimmed);
  } else if (trimmed.startsWith('/')) {
    url = new URL(`https://logic-arrows.io${trimmed}`);
  } else if (trimmed.startsWith('?')) {
    url = new URL(`https://logic-arrows.io/map-unknown${trimmed}`);
  } else {
    url = new URL(`https://logic-arrows.io/${trimmed}`);
  }

  let mainId = '';
  if (url.pathname.startsWith('/map-')) {
    mainId = url.pathname.slice(5);
  } else {
    mainId = url.pathname.replace(/^\/+/, '');
  }

  const mainClips = parseClipParam(url.searchParams.get('clip'));

  const mergeParams = url.searchParams.getAll('merge');
  const merges = mergeParams
    .filter((p) => p.trim().length > 0)
    .map((param) => {
      const [id, xStr, yStr, clipStr] = param.split(':');
      return {
        mapId: (id ?? '').trim(),
        offsetX: Number.parseInt(xStr || '0', 10) || 0,
        offsetY: Number.parseInt(yStr || '0', 10) || 0,
        clips: parseClipParam(clipStr),
      };
    })
    .filter((m) => m.mapId.length > 0);

  return { mainId, mainClips, merges };
}

export function buildGraphDlcUrl(
  mainId: string,
  merges: Array<{
    mapId: string;
    offsetX: number;
    offsetY: number;
    visible?: boolean;
    clips?: ClipZone[];
  }>,
  onlyVisible = false,
  mainClips: ClipZone[] = [],
): string {
  const cleanMain = (mainId || 'your-map-id').trim();
  const activeMerges = merges.filter(
    (m) => m.mapId.trim().length > 0 && (!onlyVisible || m.visible !== false),
  );
  const queryParts: string[] = [];

  const mainClipStr = encodeClipParam(mainClips);
  if (mainClipStr) {
    queryParts.push(`clip=${mainClipStr}`);
  }

  for (const m of activeMerges) {
    const clipStr = encodeClipParam(m.clips);
    const suffix = clipStr ? `:${clipStr}` : '';
    queryParts.push(
      `merge=${encodeURIComponent(m.mapId.trim())}:${m.offsetX}:${m.offsetY}${suffix}`,
    );
  }

  if (queryParts.length === 0) {
    return `https://logic-arrows.io/map-${cleanMain}`;
  }
  return `https://logic-arrows.io/map-${cleanMain}?${queryParts.join('&')}`;
}

export interface FetchedMapInfo {
  id: string;
  name?: string;
  data: string;
}

export async function fetchMapById(
  mapId: string,
  signal?: AbortSignal,
): Promise<FetchedMapInfo> {
  const cleanId = mapId.trim().replace(/^map-/, '');
  if (!cleanId) {
    throw new Error('Empty Map ID');
  }

  const cached = await readCachedMap(cleanId);
  if (cached) {
    return cached;
  }

  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  const endpoint = isLocal ? '/api/mapguest' : 'https://logic-arrows.io/api/mapguest';

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: cleanId }),
    signal,
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const json = (await res.json()) as Partial<FetchedMapInfo> | null;
  if (!json || typeof json.data !== 'string') {
    throw new Error('Карта не найдена');
  }

  const info: FetchedMapInfo = {
    id: json.id || cleanId,
    name: json.name,
    data: json.data,
  };
  await writeCachedMap(info);
  return info;
}
