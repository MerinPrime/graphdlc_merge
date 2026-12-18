export type ThemeMode = 'dark' | 'light';

export type ClipMode = 'keep' | 'cut';

export interface ClipZone {
  uid: string;
  mode: ClipMode;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ParsedArrow {
  x: number;
  y: number;
  type: number;
  rotation: number; // 0..3
  flipped: boolean;
}

export interface CellBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type MapLoadStatus = 'idle' | 'loading' | 'loaded' | 'error';

export interface MainMapState {
  mapId: string;
  name: string;
  visible: boolean;
  rawData: string;
  arrows: ParsedArrow[];
  bounds: CellBounds | null;
  clips: ClipZone[];
  isDemo?: boolean;
  loadStatus?: MapLoadStatus;
  loadError?: string;
}

export interface MergeLayer {
  uid: string;
  mapId: string;
  name: string;
  offsetX: number;
  offsetY: number;
  color: string;
  visible: boolean;
  rawData: string;
  arrows: ParsedArrow[];
  bounds: CellBounds | null;
  clips: ClipZone[];
  isDemo?: boolean;
  loadStatus?: MapLoadStatus;
  loadError?: string;
}

export interface RenderedCell {
  x: number;
  y: number;
  type: number;
  rotation: number;
  flipped: boolean;
  sourceUid: string;
  sourceName: string;
  overwrittenCount: number;
}

export interface RegionOverlay {
  uid: string;
  mapId: string;
  name: string;
  color: string;
  offsetX: number;
  offsetY: number;
  bounds: CellBounds;
  innerBounds: CellBounds | null;
  arrowCount: number;
  overlapCount: number;
}

export interface ClipOverlay {
  uid: string;
  ownerUid: 'main' | string;
  ownerOffsetX: number;
  ownerOffsetY: number;
  mode: ClipMode;
  bounds: CellBounds;
}

export interface WorkspaceState {
  version: number;
  main: MainMapState;
  merges: MergeLayer[];
}
