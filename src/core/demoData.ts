import { ArrowType, pickLeastUsedColor } from './arrowTypes';
import { computeBounds, encodeMapData } from './mapCodec';
import type { ParsedArrow, WorkspaceState } from '../types/merge';

function createMainArrows(): ParsedArrow[] {
  const arrows: ParsedArrow[] = [];
  for (let x = -2; x <= 14; x++) {
    arrows.push({ x, y: 0, type: ArrowType.ARROW, rotation: 1, flipped: false });
  }
  for (let y = 1; y <= 6; y++) {
    arrows.push({ x: 6, y, type: ArrowType.ARROW, rotation: 2, flipped: false });
  }
  arrows.push({ x: -3, y: 0, type: ArrowType.SOURCE, rotation: 1, flipped: false });
  arrows.push({ x: 6, y: 0, type: ArrowType.SPLITTER_UP_RIGHT, rotation: 1, flipped: false });
  arrows.push({ x: 15, y: 0, type: ArrowType.DETECTOR, rotation: 1, flipped: false });
  arrows.push({ x: 6, y: 7, type: ArrowType.LEVEL_TARGET, rotation: 2, flipped: false });
  return arrows;
}

function createClockModuleArrows(): ParsedArrow[] {
  return [
    { x: 0, y: 0, type: ArrowType.IMPULSE, rotation: 1, flipped: false },
    { x: 1, y: 0, type: ArrowType.ARROW, rotation: 1, flipped: false },
    { x: 2, y: 0, type: ArrowType.DELAY, rotation: 1, flipped: false },
    { x: 3, y: 0, type: ArrowType.SPLITTER_UP_RIGHT, rotation: 2, flipped: false },
    { x: 3, y: 1, type: ArrowType.ARROW, rotation: 2, flipped: false },
    { x: 3, y: 2, type: ArrowType.ARROW, rotation: 3, flipped: false },
    { x: 2, y: 2, type: ArrowType.ARROW, rotation: 3, flipped: false },
    { x: 1, y: 2, type: ArrowType.ARROW, rotation: 3, flipped: false },
    { x: 0, y: 2, type: ArrowType.ARROW, rotation: 0, flipped: false },
    { x: 0, y: 1, type: ArrowType.ARROW, rotation: 0, flipped: false },
    { x: 4, y: 0, type: ArrowType.BLUE_ARROW, rotation: 1, flipped: false },
  ];
}

function createLogicDecoderArrows(): ParsedArrow[] {
  return [
    { x: 0, y: 0, type: ArrowType.LOGIC_AND, rotation: 1, flipped: false },
    { x: 1, y: 0, type: ArrowType.ARROW, rotation: 1, flipped: false },
    { x: 2, y: 0, type: ArrowType.LOGIC_NOT, rotation: 1, flipped: false },
    { x: 3, y: 0, type: ArrowType.ARROW, rotation: 1, flipped: false },
    { x: 4, y: 0, type: ArrowType.FLIP_FLOP, rotation: 1, flipped: false },
    { x: 0, y: 1, type: ArrowType.ARROW, rotation: 0, flipped: false },
    { x: 0, y: 2, type: ArrowType.BUTTON, rotation: 0, flipped: false },
    { x: 2, y: 1, type: ArrowType.BLOCKER, rotation: 0, flipped: false },
    { x: 4, y: 1, type: ArrowType.ARROW, rotation: 2, flipped: false },
    { x: 4, y: 2, type: ArrowType.DETECTOR, rotation: 2, flipped: false },
  ];
}

function createMemoryBankArrows(): ParsedArrow[] {
  const arrows: ParsedArrow[] = [];
  for (let row = 0; row < 3; row++) {
    arrows.push({ x: 0, y: row * 2, type: ArrowType.LATCH, rotation: 1, flipped: false });
    arrows.push({ x: 1, y: row * 2, type: ArrowType.ARROW, rotation: 1, flipped: false });
    arrows.push({ x: 2, y: row * 2, type: ArrowType.DELAY, rotation: 1, flipped: false });
    arrows.push({ x: 3, y: row * 2, type: ArrowType.ARROW, rotation: 1, flipped: false });
  }
  arrows.push({ x: 4, y: 0, type: ArrowType.LOGIC_XOR, rotation: 2, flipped: false });
  arrows.push({ x: 4, y: 2, type: ArrowType.LOGIC_XOR, rotation: 2, flipped: false });
  arrows.push({ x: 4, y: 4, type: ArrowType.LEVEL_SOURCE, rotation: 1, flipped: false });
  return arrows;
}

export function createDemoWorkspace(): WorkspaceState {
  const mainArrows = createMainArrows();
  const clockArrows = createClockModuleArrows();
  const decoderArrows = createLogicDecoderArrows();
  const memoryArrows = createMemoryBankArrows();

  const usedColors: string[] = [];
  const c1 = pickLeastUsedColor(usedColors);
  usedColors.push(c1);
  const c2 = pickLeastUsedColor(usedColors);
  usedColors.push(c2);
  const c3 = pickLeastUsedColor(usedColors);

  return {
    version: 1,
    main: {
      mapId: 'main_bus_01',
      name: 'Main Bus',
      visible: true,
      rawData: encodeMapData(mainArrows),
      arrows: mainArrows,
      bounds: computeBounds(mainArrows),
      clips: [],
      isDemo: true,
    },
    merges: [
      {
        uid: 'demo-clock',
        mapId: 'clk_gen_7a2f',
        name: 'Генератор тактов',
        offsetX: -8,
        offsetY: -1,
        color: c1,
        visible: true,
        rawData: encodeMapData(clockArrows),
        arrows: clockArrows,
        bounds: computeBounds(clockArrows),
        clips: [],
        isDemo: true,
      },
      {
        uid: 'demo-decoder',
        mapId: 'dec_alu_91bc',
        name: 'Декодер',
        offsetX: 5,
        offsetY: -5,
        color: c2,
        visible: true,
        rawData: encodeMapData(decoderArrows),
        arrows: decoderArrows,
        bounds: computeBounds(decoderArrows),
        clips: [],
        isDemo: true,
      },
      {
        uid: 'demo-memory',
        mapId: 'mem_3bit_x8k2',
        name: 'Регистр памяти',
        offsetX: 10,
        offsetY: 3,
        color: c3,
        visible: true,
        rawData: encodeMapData(memoryArrows),
        arrows: memoryArrows,
        bounds: computeBounds(memoryArrows),
        clips: [],
        isDemo: true,
      },
    ],
  };
}
