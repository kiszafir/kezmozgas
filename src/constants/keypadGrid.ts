/**
 * Normalized grid geometry and coordinate helpers for the numeric keypad
 * (3 columns x 4 rows) and the 3x3 pattern lock grid.
 *
 * All coordinates are normalized to [0..1] on the estimated screen plane.
 */

import { Point2D, ViewpointConfig } from '../types/analysis';

/** Clamp a value into the [0..1] range. */
export function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/** Euclidean distance between two normalized points. */
export function distance2D(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

// ---------------------------------------------------------------------------
// Numeric keypad (3 x 4): 1 2 3 / 4 5 6 / 7 8 9 / * 0 #
// ---------------------------------------------------------------------------

export const NUMERIC_COLS = 3;
export const NUMERIC_ROWS = 4;

export const NUMERIC_LAYOUT: ReadonlyArray<ReadonlyArray<string>> = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['*', '0', '#'],
];

/** The ten digit keys only, in natural order. */
export const DIGIT_KEYS: ReadonlyArray<string> = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
];

// ---------------------------------------------------------------------------
// 3x3 pattern grid, nodes numbered 1..9 row-major.
// ---------------------------------------------------------------------------

export const PATTERN_COLS = 3;
export const PATTERN_ROWS = 3;

export const PATTERN_NODES: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Compute the center of a grid cell given its row/col and grid dimensions. */
function cellCenter(row: number, col: number, rows: number, cols: number): Point2D {
  return {
    x: (col + 0.5) / cols,
    y: (row + 0.5) / rows,
  };
}

/** Return the normalized center of a numeric key ('0'..'9', '*', '#'). */
export function getNumericKeyCenter(key: string): Point2D {
  for (let row = 0; row < NUMERIC_LAYOUT.length; row++) {
    const cols = NUMERIC_LAYOUT[row];
    for (let col = 0; col < cols.length; col++) {
      if (cols[col] === key) {
        return cellCenter(row, col, NUMERIC_ROWS, NUMERIC_COLS);
      }
    }
  }
  throw new Error(`Unknown numeric key: "${key}"`);
}

/** Map of every numeric key to its normalized center. */
export function getNumericKeyCenters(): Record<string, Point2D> {
  const out: Record<string, Point2D> = {};
  for (let row = 0; row < NUMERIC_LAYOUT.length; row++) {
    const cols = NUMERIC_LAYOUT[row];
    for (let col = 0; col < cols.length; col++) {
      out[cols[col]] = cellCenter(row, col, NUMERIC_ROWS, NUMERIC_COLS);
    }
  }
  return out;
}

/** Row (0..2) and column (0..2) of a 1..9 pattern node. */
export function patternNodeRowCol(node: number): { row: number; col: number } {
  if (node < 1 || node > 9) {
    throw new Error(`Pattern node out of range: ${node}`);
  }
  const idx = node - 1;
  return { row: Math.floor(idx / PATTERN_COLS), col: idx % PATTERN_COLS };
}

/** Return the normalized center of a 1..9 pattern node. */
export function getPatternNodeCenter(node: number): Point2D {
  const { row, col } = patternNodeRowCol(node);
  return cellCenter(row, col, PATTERN_ROWS, PATTERN_COLS);
}

/** Map of every pattern node (1..9) to its normalized center. */
export function getPatternNodeCenters(): Record<number, Point2D> {
  const out: Record<number, Point2D> = {};
  for (const node of PATTERN_NODES) {
    out[node] = getPatternNodeCenter(node);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Viewpoint transform
// ---------------------------------------------------------------------------

/**
 * Map a canonical screen-plane point into the observed (camera) frame given a
 * viewpoint configuration. The same transform is applied to key centers so
 * observed touch positions can be matched against them.
 *
 *  - `mirrorHorizontal` flips the x axis (reflected / rear view).
 *  - `tiltAngleDeg` applies a mild, bounded vertical perspective warp around
 *    the vertical center.
 */
export function applyViewpointTransform(p: Point2D, config: ViewpointConfig): Point2D {
  let x = p.x;
  if (config.mirrorHorizontal) {
    x = 1 - x;
  }
  const rad = (config.tiltAngleDeg * Math.PI) / 180;
  // Bounded scale factor: positive tilt compresses the vertical axis a little.
  const scale = 1 + Math.sin(rad) * 0.2;
  const y = 0.5 + (p.y - 0.5) / scale;
  return { x: clamp01(x), y: clamp01(y) };
}

// ---------------------------------------------------------------------------
// Intermediate-node inference for the 3x3 pattern grid.
// ---------------------------------------------------------------------------

/**
 * If the straight segment between two distinct nodes crosses exactly one other
 * grid node, return that node; otherwise return null.
 *
 * Covers horizontal (1-3 -> 2, 7-9 -> 8), vertical (1-7 -> 4, 3-9 -> 6),
 * main diagonal (1-9 -> 5), anti-diagonal (3-7 -> 5), center lines
 * (2-8 -> 5, 4-6 -> 5) and all of their reversed forms.
 */
export function getIntermediateNode(a: number, b: number): number | null {
  if (a === b) return null;
  const pa = patternNodeRowCol(a);
  const pb = patternNodeRowCol(b);
  const rowSum = pa.row + pb.row;
  const colSum = pa.col + pb.col;
  // A crossed node exists only if the midpoint lands exactly on a grid cell.
  if (rowSum % 2 !== 0 || colSum % 2 !== 0) {
    return null;
  }
  const midRow = rowSum / 2;
  const midCol = colSum / 2;
  const midNode = midRow * PATTERN_COLS + midCol + 1;
  if (midNode === a || midNode === b) {
    return null;
  }
  return midNode;
}
