export const enum ArrowType {
  EMPTY = 0,
  ARROW = 1,
  SOURCE = 2,
  BLOCKER = 3,
  DELAY = 4,
  DETECTOR = 5,
  SPLITTER_UP_DOWN = 6,
  SPLITTER_UP_RIGHT = 7,
  SPLITTER_UP_RIGHT_LEFT = 8,
  IMPULSE = 9,
  BLUE_ARROW = 10,
  DIAGONAL_ARROW = 11,
  SPLITTER_UP_UP = 12,
  SPLITTER_RIGHT_UP = 13,
  SPLITTER_UP_DIAGONAL = 14,
  LOGIC_NOT = 15,
  LOGIC_AND = 16,
  LOGIC_XOR = 17,
  LATCH = 18,
  FLIP_FLOP = 19,
  RANDOM = 20,
  BUTTON = 21,
  LEVEL_SOURCE = 22,
  LEVEL_TARGET = 23,
  DIRECTIONAL_BUTTON = 24,
  WALL = 25,
  QUESTION = 26,
}

export const ARROW_TYPE_NAMES: Record<number, string> = {
  [ArrowType.EMPTY]: 'Empty',
  [ArrowType.ARROW]: 'Arrow',
  [ArrowType.SOURCE]: 'Source',
  [ArrowType.BLOCKER]: 'Blocker',
  [ArrowType.DELAY]: 'Delay',
  [ArrowType.DETECTOR]: 'Detector',
  [ArrowType.SPLITTER_UP_DOWN]: 'Splitter Up-Down',
  [ArrowType.SPLITTER_UP_RIGHT]: 'Splitter Up-Right',
  [ArrowType.SPLITTER_UP_RIGHT_LEFT]: 'Splitter 3-Way',
  [ArrowType.IMPULSE]: 'Impulse',
  [ArrowType.BLUE_ARROW]: 'Blue Arrow',
  [ArrowType.DIAGONAL_ARROW]: 'Diagonal Arrow',
  [ArrowType.SPLITTER_UP_UP]: 'Splitter Up-Up',
  [ArrowType.SPLITTER_RIGHT_UP]: 'Splitter Right-Up',
  [ArrowType.SPLITTER_UP_DIAGONAL]: 'Splitter Up-Diagonal',
  [ArrowType.LOGIC_NOT]: 'NOT Gate',
  [ArrowType.LOGIC_AND]: 'AND Gate',
  [ArrowType.LOGIC_XOR]: 'XOR Gate',
  [ArrowType.LATCH]: 'Latch',
  [ArrowType.FLIP_FLOP]: 'Flip-Flop',
  [ArrowType.RANDOM]: 'Random',
  [ArrowType.BUTTON]: 'Button',
  [ArrowType.LEVEL_SOURCE]: 'Level Source',
  [ArrowType.LEVEL_TARGET]: 'Level Target',
  [ArrowType.DIRECTIONAL_BUTTON]: 'Directional Button',
  [ArrowType.WALL]: 'Wall',
  [ArrowType.QUESTION]: 'Question',
};

export const MERGE_PALETTE = [
  '#4c70e0',
  '#22c55e',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#a855f7',
  '#ef4444',
  '#84cc16',
];

export function pickLeastUsedColor(existingColors: string[]): string {
  const counts = new Map<string, number>();
  for (const c of MERGE_PALETTE) {
    counts.set(c, 0);
  }
  for (const c of existingColors) {
    if (counts.has(c)) {
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
  }

  let minCount = Infinity;
  for (const count of counts.values()) {
    if (count < minCount) minCount = count;
  }

  const candidates = MERGE_PALETTE.filter((c) => (counts.get(c) ?? 0) === minCount);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function getArrowName(type: number): string {
  return ARROW_TYPE_NAMES[type] ?? `Type #${type}`;
}
