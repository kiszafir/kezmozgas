/**
 * Heuristic: decide whether a recording looks like a 4- or 6-digit PIN
 * (discrete taps, finger lifts between presses) or a 3x3 pattern (one
 * continuous stroke, finger stays down).
 */

import { HandFrameSample, InputMode } from '../../src/types/analysis';

export interface DetectedGesture {
  mode: InputMode;
  /** Approximate number of discrete presses. */
  taps: number;
  /** Fraction of frames the finger appeared "pressed" (0..1). */
  pressRatio: number;
}

const PRESS_THRESHOLD = 0.5;

export function detectGesture(samples: HandFrameSample[]): DetectedGesture {
  const n = samples.length;
  if (n === 0) return { mode: 'PIN_4', taps: 0, pressRatio: 0 };

  const pressed = samples.map((s) => s.zDepthProxy >= PRESS_THRESHOLD);
  const pressRatio = pressed.filter(Boolean).length / n;

  // Count "lift gaps": released stretches that occur between two pressed ones.
  let gaps = 0;
  let sawPress = false;
  let inGap = false;
  for (let i = 0; i < n; i++) {
    if (pressed[i]) {
      if (inGap) gaps++;
      inGap = false;
      sawPress = true;
    } else if (sawPress) {
      inGap = true;
    }
  }
  const taps = gaps + 1;

  let mode: InputMode;
  if (pressRatio >= 0.68 && gaps <= 2) {
    // Finger mostly down with few lifts -> continuous pattern stroke.
    mode = 'PATTERN_3X3';
  } else if (taps >= 5) {
    mode = 'PIN_6';
  } else {
    mode = 'PIN_4';
  }

  return { mode, taps, pressRatio };
}

/** Human-readable Hungarian label for a detected mode. */
export function modeLabel(mode: InputMode): string {
  switch (mode) {
    case 'PIN_4':
      return '4 jegyű PIN';
    case 'PIN_6':
      return '6 jegyű PIN';
    case 'PATTERN_3X3':
      return 'Minta (3×3)';
  }
}
