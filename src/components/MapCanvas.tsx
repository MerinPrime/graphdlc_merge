import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { CHUNK_SIZE, type CompositeScene, type SceneLayer } from '../core/mapCodec';
import type { ClipOverlay, ParsedArrow, RegionOverlay, ThemeMode } from '../types/merge';

interface MapCanvasProps {
  scene: CompositeScene;
  activeTab: string;
  selectedMergeUid: string | null;
  theme: ThemeMode;
  showRegions: boolean;
  onSelectMerge: (uid: string | null) => void;
  onOpenMergeTab: (uid: string) => void;
  onUpdateMergeOffset: (uid: string, offsetX: number, offsetY: number) => void;
  onUpdateClipCoords: (
    ownerUid: 'main' | string,
    clipUid: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ) => void;
}

interface Camera {
  x: number;
  y: number;
  cellPx: number;
}

interface HoverInfo {
  screenX: number;
  screenY: number;
  cellX: number;
  cellY: number;
  regions: RegionOverlay[];
}

interface ChunkBucket {
  cx: number;
  cy: number;
  cells: ParsedArrow[];
}

const CHUNK_TILE_CELL_PX = 32;
const CHUNK_TILE_SIZE = CHUNK_SIZE * CHUNK_TILE_CELL_PX;

// Persistent per-array spatial index & per-theme offscreen chunk tile cache
const layerChunkIndexCache = new WeakMap<ParsedArrow[], Map<string, ChunkBucket>>();
const darkTileCache = new WeakMap<ParsedArrow[], Map<string, HTMLCanvasElement>>();
const lightTileCache = new WeakMap<ParsedArrow[], Map<string, HTMLCanvasElement>>();

function getLayerChunkIndex(arrows: ParsedArrow[]): Map<string, ChunkBucket> {
  const cached = layerChunkIndexCache.get(arrows);
  if (cached) return cached;

  const map = new Map<string, ChunkBucket>();
  for (const cell of arrows) {
    const cx = Math.floor(cell.x / CHUNK_SIZE);
    const cy = Math.floor(cell.y / CHUNK_SIZE);
    const key = `${cx},${cy}`;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { cx, cy, cells: [] };
      map.set(key, bucket);
    }
    bucket.cells.push(cell);
  }
  layerChunkIndexCache.set(arrows, map);
  return map;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(76, 112, 224, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const MapCanvas: React.FC<MapCanvasProps> = ({
  scene,
  activeTab,
  selectedMergeUid,
  theme,
  showRegions,
  onSelectMerge,
  onOpenMergeTab,
  onUpdateMergeOffset,
  onUpdateClipCoords,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<Map<number, HTMLImageElement>>(new Map());
  const darkAtlasRef = useRef<HTMLImageElement | null>(null);
  const [spritesLoaded, setSpritesLoaded] = useState(0);

  const [camera, setCamera] = useState<Camera>({ x: 4, y: 1, cellPx: 34 });
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const [hoveredRegionKey, setHoveredRegionKey] = useState<string>('');

  const dragStateRef = useRef<{
    active: boolean;
    mode: 'pan' | 'move-merge' | 'move-clip';
    startX: number;
    startY: number;
    startCamX: number;
    startCamY: number;
    targetUid: string | null;
    startOffsetX: number;
    startOffsetY: number;
    clipUid: string | null;
    clipLocalX1: number;
    clipLocalY1: number;
    clipLocalX2: number;
    clipLocalY2: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const base = import.meta.env.BASE_URL || './';
    for (let type = 1; type <= 26; type++) {
      if (spritesRef.current.has(type)) continue;
      const img = new Image();
      img.src = `${base}sprites/arrow${type}.png`;
      img.onload = () => {
        spritesRef.current.set(type, img);
        setSpritesLoaded((c) => c + 1);
      };
    }

    if (!darkAtlasRef.current) {
      const atlas = new Image();
      atlas.src = `${base}sprites/dark-atlas.png`;
      atlas.onload = () => {
        darkAtlasRef.current = atlas;
        setSpritesLoaded((c) => c + 1);
      };
    }
  }, []);

  const getLayerTile = useCallback(
    (arrows: ParsedArrow[], key: string, bucket: ChunkBucket): HTMLCanvasElement => {
      const rootCache = theme === 'dark' ? darkTileCache : lightTileCache;
      let perLayer = rootCache.get(arrows);
      if (!perLayer) {
        perLayer = new Map();
        rootCache.set(arrows, perLayer);
      }

      const cached = perLayer.get(key);
      if (cached) return cached;

      const tile = document.createElement('canvas');
      tile.width = CHUNK_TILE_SIZE;
      tile.height = CHUNK_TILE_SIZE;
      const tctx = tile.getContext('2d');
      if (!tctx) return tile;

      const isDark = theme === 'dark';
      const darkAtlas = darkAtlasRef.current;
      const baseCellX = bucket.cx * CHUNK_SIZE;
      const baseCellY = bucket.cy * CHUNK_SIZE;

      for (const cell of bucket.cells) {
        const lx = (cell.x - baseCellX) * CHUNK_TILE_CELL_PX;
        const ly = (cell.y - baseCellY) * CHUNK_TILE_CELL_PX;
        const pad = 1;

        if (isDark && darkAtlas) {
          const idx = Math.max(0, Math.min(25, cell.type - 1));
          const col = idx % 8;
          const row = Math.floor(idx / 8);
          tctx.save();
          tctx.translate(lx + CHUNK_TILE_CELL_PX / 2, ly + CHUNK_TILE_CELL_PX / 2);
          tctx.rotate((cell.rotation * Math.PI) / 2);
          if (cell.flipped) tctx.scale(-1, 1);
          tctx.drawImage(
            darkAtlas,
            col * 256,
            row * 256,
            256,
            256,
            -CHUNK_TILE_CELL_PX / 2 + pad,
            -CHUNK_TILE_CELL_PX / 2 + pad,
            CHUNK_TILE_CELL_PX - pad * 2,
            CHUNK_TILE_CELL_PX - pad * 2,
          );
          tctx.restore();
        } else {
          const sprite = spritesRef.current.get(cell.type);
          if (sprite) {
            tctx.save();
            tctx.translate(lx + CHUNK_TILE_CELL_PX / 2, ly + CHUNK_TILE_CELL_PX / 2);
            tctx.rotate((cell.rotation * Math.PI) / 2);
            if (cell.flipped) tctx.scale(-1, 1);
            tctx.drawImage(
              sprite,
              -CHUNK_TILE_CELL_PX / 2 + pad,
              -CHUNK_TILE_CELL_PX / 2 + pad,
              CHUNK_TILE_CELL_PX - pad * 2,
              CHUNK_TILE_CELL_PX - pad * 2,
            );
            tctx.restore();
          }
        }
      }

      // Only cache once sprites are loaded
      if ((isDark && darkAtlas) || (!isDark && spritesRef.current.size >= 26)) {
        perLayer.set(key, tile);
      }
      return tile;
    },
    [theme, spritesLoaded],
  );

  const fitToBounds = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const bounds = scene.totalBounds;
    if (!bounds) {
      setCamera({ x: 0, y: 0, cellPx: 36 });
      return;
    }

    const widthCells = Math.max(1, bounds.maxX - bounds.minX + 1);
    const heightCells = Math.max(1, bounds.maxY - bounds.minY + 1);
    const pad = 80;
    const pxX = (rect.width - pad) / widthCells;
    const pxY = (rect.height - pad) / heightCells;
    const cellPx = Math.max(2, Math.min(64, Math.min(pxX, pxY)));

    setCamera({
      x: (bounds.minX + bounds.maxX + 1) / 2,
      y: (bounds.minY + bounds.maxY + 1) / 2,
      cellPx,
    });
  }, [scene.totalBounds]);

  const prevTabRef = useRef<string>(activeTab);
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      prevTabRef.current = activeTab;
      fitToBounds();
    }
  }, [activeTab, fitToBounds]);

  useEffect(() => {
    const timer = requestAnimationFrame(() => fitToBounds());
    return () => cancelAnimationFrame(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { wx: 0, wy: 0, sx: 0, sy: 0 };
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const wx = camera.x + (sx - rect.width / 2) / camera.cellPx;
      const wy = camera.y + (sy - rect.height / 2) / camera.cellPx;
      return { wx, wy, sx, sy };
    },
    [camera],
  );

  const findRegionsAt = useCallback(
    (cellX: number, cellY: number): RegionOverlay[] => {
      const hits: RegionOverlay[] = [];
      for (let i = scene.regions.length - 1; i >= 0; i--) {
        const r = scene.regions[i];
        if (
          cellX >= r.bounds.minX &&
          cellX <= r.bounds.maxX &&
          cellY >= r.bounds.minY &&
          cellY <= r.bounds.maxY
        ) {
          hits.push(r);
        }
      }
      return hits;
    },
    [scene.regions],
  );

  const findClipAt = useCallback(
    (cellX: number, cellY: number): ClipOverlay | null => {
      for (let i = scene.clipOverlays.length - 1; i >= 0; i--) {
        const c = scene.clipOverlays[i];
        if (
          cellX >= c.bounds.minX &&
          cellX <= c.bounds.maxX &&
          cellY >= c.bounds.minY &&
          cellY <= c.bounds.maxY
        ) {
          return c;
        }
      }
      return null;
    },
    [scene.clipOverlays],
  );

  const hoveredSet = useMemo(
    () => new Set(hoveredRegionKey ? hoveredRegionKey.split(',') : []),
    [hoveredRegionKey],
  );

  const drawLayer = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      layer: SceneLayer,
      minCellX: number,
      maxCellX: number,
      minCellY: number,
      maxCellY: number,
      worldToScreenX: (wx: number) => number,
      worldToScreenY: (wy: number) => number,
      cellPx: number,
    ) => {
      if (layer.arrows.length === 0) return;
      const index = getLayerChunkIndex(layer.arrows);

      const minChunkX = Math.floor((minCellX - layer.offsetX) / CHUNK_SIZE);
      const maxChunkX = Math.floor((maxCellX - layer.offsetX) / CHUNK_SIZE);
      const minChunkY = Math.floor((minCellY - layer.offsetY) / CHUNK_SIZE);
      const maxChunkY = Math.floor((maxCellY - layer.offsetY) / CHUNK_SIZE);

      const chunkPixelSize = CHUNK_SIZE * cellPx;
      for (let cy = minChunkY; cy <= maxChunkY; cy++) {
        for (let cx = minChunkX; cx <= maxChunkX; cx++) {
          const key = `${cx},${cy}`;
          const bucket = index.get(key);
          if (!bucket) continue;
          const tile = getLayerTile(layer.arrows, key, bucket);
          const sx = worldToScreenX(cx * CHUNK_SIZE + layer.offsetX);
          const sy = worldToScreenY(cy * CHUNK_SIZE + layer.offsetY);
          ctx.drawImage(tile, sx, sy, chunkPixelSize, chunkPixelSize);
        }
      }
    },
    [getLayerTile],
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const isDark = theme === 'dark';
    ctx.fillStyle = isDark ? '#1e2030' : '#f1f5f9';
    ctx.fillRect(0, 0, width, height);

    const { x: camX, y: camY, cellPx } = camera;
    const halfW = width / 2;
    const halfH = height / 2;

    const minCellX = Math.floor(camX - halfW / cellPx) - 1;
    const maxCellX = Math.ceil(camX + halfW / cellPx) + 1;
    const minCellY = Math.floor(camY - halfH / cellPx) - 1;
    const maxCellY = Math.ceil(camY + halfH / cellPx) + 1;

    const worldToScreenX = (wx: number) => halfW + (wx - camX) * cellPx;
    const worldToScreenY = (wy: number) => halfH + (wy - camY) * cellPx;

    // Grid
    if (cellPx >= 6) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.045)' : 'rgba(15,23,42,0.06)';
      ctx.beginPath();
      for (let gx = minCellX; gx <= maxCellX; gx++) {
        const sx = Math.round(worldToScreenX(gx)) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, height);
      }
      for (let gy = minCellY; gy <= maxCellY; gy++) {
        const sy = Math.round(worldToScreenY(gy)) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(width, sy);
      }
      ctx.stroke();
    }

    // Chunk grid (16x16)
    const minChunkX = Math.floor(minCellX / CHUNK_SIZE);
    const maxChunkX = Math.floor(maxCellX / CHUNK_SIZE);
    const minChunkY = Math.floor(minCellY / CHUNK_SIZE);
    const maxChunkY = Math.floor(maxCellY / CHUNK_SIZE);

    if (cellPx >= 2) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.14)';
      ctx.beginPath();
      for (let cx = minChunkX; cx <= maxChunkX + 1; cx++) {
        const sx = Math.round(worldToScreenX(cx * CHUNK_SIZE)) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, height);
      }
      for (let cy = minChunkY; cy <= maxChunkY + 1; cy++) {
        const sy = Math.round(worldToScreenY(cy * CHUNK_SIZE)) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(width, sy);
      }
      ctx.stroke();
    }

    // Origin axes (0, 0)
    const originX = Math.round(worldToScreenX(0)) + 0.5;
    const originY = Math.round(worldToScreenY(0)) + 0.5;
    ctx.strokeStyle = isDark ? 'rgba(76, 112, 224, 0.35)' : 'rgba(59, 130, 246, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(originX, 0);
    ctx.lineTo(originX, height);
    ctx.moveTo(0, originY);
    ctx.lineTo(width, originY);
    ctx.stroke();

    // Region backgrounds
    if (showRegions) {
      for (const region of scene.regions) {
        const rx = worldToScreenX(region.bounds.minX);
        const ry = worldToScreenY(region.bounds.minY);
        const rw = (region.bounds.maxX - region.bounds.minX + 1) * cellPx;
        const rh = (region.bounds.maxY - region.bounds.minY + 1) * cellPx;

        const isHovered = hoveredSet.has(region.uid);
        const isSelected = selectedMergeUid === region.uid;

        if (region.innerBounds) {
          ctx.fillStyle = hexToRgba(region.color, isHovered || isSelected ? 0.08 : 0.04);
          ctx.fillRect(rx, ry, rw, rh);

          const ix = worldToScreenX(region.innerBounds.minX);
          const iy = worldToScreenY(region.innerBounds.minY);
          const iw = (region.innerBounds.maxX - region.innerBounds.minX + 1) * cellPx;
          const ih = (region.innerBounds.maxY - region.innerBounds.minY + 1) * cellPx;
          ctx.fillStyle = hexToRgba(region.color, isHovered || isSelected ? 0.2 : 0.12);
          ctx.fillRect(ix, iy, iw, ih);
        } else {
          ctx.fillStyle = hexToRgba(region.color, isHovered || isSelected ? 0.16 : 0.08);
          ctx.fillRect(rx, ry, rw, rh);
        }
      }
    }

    // Ghost clipped-out arrows for current widget
    if (scene.clippedOutLayers.length > 0) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      for (const layer of scene.clippedOutLayers) {
        drawLayer(
          ctx,
          layer,
          minCellX,
          maxCellX,
          minCellY,
          maxCellY,
          worldToScreenX,
          worldToScreenY,
          cellPx,
        );
      }
      ctx.restore();
    }

    // Visible layers in merge order
    for (const layer of scene.layers) {
      drawLayer(
        ctx,
        layer,
        minCellX,
        maxCellX,
        minCellY,
        maxCellY,
        worldToScreenX,
        worldToScreenY,
        cellPx,
      );
    }

    // Region borders & labels
    if (showRegions) {
      for (const region of scene.regions) {
        const rx = worldToScreenX(region.bounds.minX);
        const ry = worldToScreenY(region.bounds.minY);
        const rw = (region.bounds.maxX - region.bounds.minX + 1) * cellPx;
        const rh = (region.bounds.maxY - region.bounds.minY + 1) * cellPx;

        const isHovered = hoveredSet.has(region.uid);
        const isSelected = selectedMergeUid === region.uid;

        ctx.save();
        ctx.strokeStyle = region.color;
        ctx.lineWidth = isSelected ? 3 : isHovered ? 2.5 : 2;
        if (!isSelected && !isHovered) {
          ctx.setLineDash([6, 4]);
        }
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();

        if (region.innerBounds) {
          const ix = worldToScreenX(region.innerBounds.minX);
          const iy = worldToScreenY(region.innerBounds.minY);
          const iw = (region.innerBounds.maxX - region.innerBounds.minX + 1) * cellPx;
          const ih = (region.innerBounds.maxY - region.innerBounds.minY + 1) * cellPx;
          ctx.save();
          ctx.strokeStyle = region.color;
          ctx.lineWidth = 2;
          ctx.strokeRect(ix, iy, iw, ih);
          ctx.restore();
        }

        const label = `${region.name} (${region.offsetX}:${region.offsetY})`;
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const textWidth = ctx.measureText(label).width;
        const pillW = textWidth + 10;
        const pillH = 18;
        const pillX = rx;
        const pillY = ry - pillH - 2;

        ctx.fillStyle = isDark ? 'rgba(26, 27, 41, 0.92)' : 'rgba(255, 255, 255, 0.94)';
        ctx.strokeStyle = region.color;
        ctx.lineWidth = 2;
        ctx.fillRect(pillX, pillY, pillW, pillH);
        ctx.strokeRect(pillX, pillY, pillW, pillH);

        ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, pillX + 5, pillY + pillH / 2 + 0.5);
      }
    }

    // Clip / Cut zone overlays
    for (const clip of scene.clipOverlays) {
      const cx = worldToScreenX(clip.bounds.minX);
      const cy = worldToScreenY(clip.bounds.minY);
      const cw = (clip.bounds.maxX - clip.bounds.minX + 1) * cellPx;
      const ch = (clip.bounds.maxY - clip.bounds.minY + 1) * cellPx;

      ctx.save();
      if (clip.mode === 'cut') {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
        ctx.fillRect(cx, cy, cw, ch);
        ctx.strokeStyle = '#ef4444';
      } else {
        ctx.strokeStyle = '#22c55e';
      }
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(cx, cy, cw, ch);
      ctx.restore();
    }

    ctx.restore();
  }, [
    camera,
    drawLayer,
    hoveredSet,
    scene.clipOverlays,
    scene.clippedOutLayers,
    scene.layers,
    scene.regions,
    selectedMergeUid,
    showRegions,
    theme,
  ]);

  useEffect(() => {
    const id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [draw]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(container);
    return () => ro.disconnect();
  }, [draw]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();

    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    const nextPx = Math.max(1.5, Math.min(96, camera.cellPx * factor));
    const nextX = wx - (sx - rect.width / 2) / nextPx;
    const nextY = wy - (sy - rect.height / 2) / nextPx;

    setCamera({ x: nextX, y: nextY, cellPx: nextPx });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const cellX = Math.floor(wx);
    const cellY = Math.floor(wy);

    if (e.altKey && e.button === 0) {
      const hitClip =
        findClipAt(cellX, cellY) ??
        scene.clipOverlays[scene.clipOverlays.length - 1] ??
        null;
      if (hitClip) {
        dragStateRef.current = {
          active: true,
          mode: 'move-clip',
          startX: e.clientX,
          startY: e.clientY,
          startCamX: camera.x,
          startCamY: camera.y,
          targetUid: hitClip.ownerUid,
          startOffsetX: 0,
          startOffsetY: 0,
          clipUid: hitClip.uid,
          clipLocalX1: hitClip.bounds.minX - hitClip.ownerOffsetX,
          clipLocalY1: hitClip.bounds.minY - hitClip.ownerOffsetY,
          clipLocalX2: hitClip.bounds.maxX - hitClip.ownerOffsetX,
          clipLocalY2: hitClip.bounds.maxY - hitClip.ownerOffsetY,
          moved: false,
        };
        return;
      }
    }

    const hits = findRegionsAt(cellX, cellY);

    if ((e.ctrlKey || e.metaKey) && activeTab === 'main' && e.button === 0) {
      const targetRegion =
        hits.find((h) => h.uid === selectedMergeUid) ??
        hits[0] ??
        scene.regions.find((r) => r.uid === selectedMergeUid);
      if (targetRegion) {
        onSelectMerge(targetRegion.uid);
        dragStateRef.current = {
          active: true,
          mode: 'move-merge',
          startX: e.clientX,
          startY: e.clientY,
          startCamX: camera.x,
          startCamY: camera.y,
          targetUid: targetRegion.uid,
          startOffsetX: targetRegion.offsetX,
          startOffsetY: targetRegion.offsetY,
          clipUid: null,
          clipLocalX1: 0,
          clipLocalY1: 0,
          clipLocalX2: 0,
          clipLocalY2: 0,
          moved: false,
        };
        return;
      }
    }

    dragStateRef.current = {
      active: true,
      mode: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      startCamX: camera.x,
      startCamY: camera.y,
      targetUid: null,
      startOffsetX: 0,
      startOffsetY: 0,
      clipUid: null,
      clipLocalX1: 0,
      clipLocalY1: 0,
      clipLocalX2: 0,
      clipLocalY2: 0,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (drag && drag.active) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        drag.moved = true;
      }

      if (drag.mode === 'pan') {
        setCamera((prev) => ({
          ...prev,
          x: drag.startCamX - dx / prev.cellPx,
          y: drag.startCamY - dy / prev.cellPx,
        }));
      } else if (drag.mode === 'move-merge' && drag.targetUid) {
        const dCellsX = Math.round(dx / camera.cellPx);
        const dCellsY = Math.round(dy / camera.cellPx);
        onUpdateMergeOffset(
          drag.targetUid,
          drag.startOffsetX + dCellsX,
          drag.startOffsetY + dCellsY,
        );
      } else if (drag.mode === 'move-clip' && drag.targetUid && drag.clipUid) {
        const dCellsX = Math.round(dx / camera.cellPx);
        const dCellsY = Math.round(dy / camera.cellPx);
        onUpdateClipCoords(
          drag.targetUid,
          drag.clipUid,
          drag.clipLocalX1 + dCellsX,
          drag.clipLocalY1 + dCellsY,
          drag.clipLocalX2 + dCellsX,
          drag.clipLocalY2 + dCellsY,
        );
      }
    }

    const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);
    const cellX = Math.floor(wx);
    const cellY = Math.floor(wy);
    const regions = showRegions ? findRegionsAt(cellX, cellY) : [];
    const nextRegKey = regions.map((r) => r.uid).join(',');
    if (nextRegKey !== hoveredRegionKey) {
      setHoveredRegionKey(nextRegKey);
    }
    setHoverInfo({ screenX: sx, screenY: sy, cellX, cellY, regions });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (drag && !drag.moved && e.button === 0) {
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      const hits = findRegionsAt(Math.floor(wx), Math.floor(wy));
      if (hits.length > 0) {
        onSelectMerge(hits[0].uid);
      } else if (activeTab === 'main') {
        onSelectMerge(null);
      }
    }
    dragStateRef.current = null;
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTab !== 'main') return;
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const hits = findRegionsAt(Math.floor(wx), Math.floor(wy));
    if (hits.length > 0) {
      onOpenMergeTab(hits[0].uid);
    }
  };

  const zoomPercent = Math.round((camera.cellPx / 32) * 100);

  const tooltipPosition = useMemo(() => {
    if (!hoverInfo || !containerRef.current) return { left: 0, top: 0 };
    const rect = containerRef.current.getBoundingClientRect();
    const left = Math.min(rect.width - 240, Math.max(10, hoverInfo.screenX + 14));
    const top = Math.min(rect.height - 100, Math.max(10, hoverInfo.screenY + 14));
    return { left, top };
  }, [hoverInfo]);

  const showTooltip = showRegions && hoverInfo !== null && hoverInfo.regions.length > 0;

  return (
    <div ref={containerRef} className="canvas-wrapper">
      <canvas
        ref={canvasRef}
        className="map-canvas"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragStateRef.current = null;
          setHoverInfo(null);
          if (hoveredRegionKey !== '') setHoveredRegionKey('');
        }}
        onDoubleClick={handleDoubleClick}
      />

      <div className="canvas-controls">
        <div className="control-group">
          <button
            type="button"
            className="ctrl-btn"
            onClick={() =>
              setCamera((c) => ({ ...c, cellPx: Math.min(96, c.cellPx * 1.25) }))
            }
          >
            <ZoomIn size={14} />
          </button>
          <span className="zoom-readout">{zoomPercent}%</span>
          <button
            type="button"
            className="ctrl-btn"
            onClick={() =>
              setCamera((c) => ({ ...c, cellPx: Math.max(1.5, c.cellPx / 1.25) }))
            }
          >
            <ZoomOut size={14} />
          </button>
          <button type="button" className="ctrl-btn" onClick={fitToBounds}>
            <Maximize2 size={14} />
          </button>
        </div>
      </div>

      <div className="canvas-hud">
        <span>{hoverInfo ? `${hoverInfo.cellX}, ${hoverInfo.cellY}` : '—'}</span>
        <span>{scene.totalCellsCount} шт.</span>
      </div>

      {showTooltip && hoverInfo && (
        <div
          className="canvas-tooltip"
          style={{ left: tooltipPosition.left, top: tooltipPosition.top }}
        >
          {hoverInfo.regions.map((reg) => (
            <div key={reg.uid} className="tooltip-row">
              <span className="color-dot" style={{ backgroundColor: reg.color }} />
              <strong>{reg.name}</strong>
              <span className="tooltip-meta">
                {reg.mapId} ({reg.offsetX}:{reg.offsetY})
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
