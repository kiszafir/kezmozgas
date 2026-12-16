/**
 * Reproducible synthetic recordings.
 *
 * These deterministic cases let the pipeline (and the unit tests) run without
 * any real camera input. Each case builds an observed index-fingertip
 * trajectory that visits a list of target key/node centers with a short dwell
 * at each, plus the companion landmarks (wrist, palm, other fingertips).
 *
 * The targets are pre-transformed into the observed camera frame using the
 * case's {@link ViewpointConfig}, exactly as a real recording would appear, so
 * the zone mapper recovers the ground-truth keys by applying the same
 * transform to its reference grid.
 */

import { HandFrameSample, InputMode, Point2D, ViewpointConfig } from '../types/analysis';
import {
  applyViewpointTransform,
  clamp01,
  getNumericKeyCenter,
  getPatternNodeCenter,
} from '../constants/keypadGrid';

export interface SyntheticCase {
  id: string;
  label: string;
  description: string;
  mode: InputMode;
  config: ViewpointConfig;
  /** Ground-truth sequence ("1593") or pattern path ("1-2-3-6-9-8-7"). */
  groundTruth: string;
  samples: HandFrameSample[];
}

interface TrajectoryOptions {
  dtMs?: number;
  approachFrames?: number;
  dwellFrames?: number;
  dwellZ?: number;
  travelZ?: number;
  occlusionScore?: number;
  /** Deterministic jitter amplitude (normalized units). */
  noiseAmp?: number;
}

/** Deterministic pseudo-noise (no RNG) so cases are fully reproducible. */
function noise(frame: number, channel: number, amp: number): number {
  if (amp === 0) return 0;
  return (
    amp *
    (Math.sin(frame * 1.7 + channel * 2.3) * 0.6 +
      Math.sin(frame * 0.53 + channel * 5.1) * 0.4)
  );
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smoothstep easing for natural approach velocity profiles. */
function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function makeFrame(
  frameIndex: number,
  timestampMs: number,
  indexTip: Point2D,
  z: number,
  occlusion: number
): HandFrameSample {
  // Companion landmarks offset from the index fingertip in a plausible pose.
  const wrist: Point2D = { x: clamp01(indexTip.x - 0.04), y: clamp01(indexTip.y + 0.22) };
  const palmCenter: Point2D = { x: clamp01(indexTip.x - 0.02), y: clamp01(indexTip.y + 0.12) };
  const middleTip: Point2D = { x: clamp01(indexTip.x + 0.03), y: clamp01(indexTip.y + 0.01) };
  const thumbTip: Point2D = { x: clamp01(indexTip.x - 0.06), y: clamp01(indexTip.y + 0.05) };
  return {
    frameIndex,
    timestampMs,
    wrist,
    indexTip: { x: clamp01(indexTip.x), y: clamp01(indexTip.y) },
    middleTip,
    thumbTip,
    palmCenter,
    zDepthProxy: z,
    occlusionScore: occlusion,
  };
}

/**
 * Build an observed trajectory visiting a list of (already observed-frame)
 * target points, with an approach move and a dwell at each.
 */
function buildTrajectory(
  observedTargets: Point2D[],
  opts: TrajectoryOptions = {}
): HandFrameSample[] {
  const dtMs = opts.dtMs ?? 33;
  const approachFrames = opts.approachFrames ?? 6;
  const dwellFrames = opts.dwellFrames ?? 6;
  const dwellZ = opts.dwellZ ?? 0.85;
  const travelZ = opts.travelZ ?? 0.3;
  const occlusion = opts.occlusionScore ?? 0.1;
  const noiseAmp = opts.noiseAmp ?? 0;

  const samples: HandFrameSample[] = [];
  let frame = 0;

  // The finger starts resting on the first target, so the opening dwell is the
  // first touch (this avoids a false touch from the zero-velocity first frame).
  let prev: Point2D = observedTargets[0];

  for (let tIdx = 0; tIdx < observedTargets.length; tIdx++) {
    const target = observedTargets[tIdx];

    // Approach move (fast): ease from prev to target (skipped for the first).
    if (tIdx > 0) {
      for (let a = 1; a <= approachFrames; a++) {
        const t = ease(a / approachFrames);
        const x = lerp(prev.x, target.x, t) + noise(frame, 0, noiseAmp);
        const y = lerp(prev.y, target.y, t) + noise(frame, 1, noiseAmp);
        const z = lerp(travelZ, dwellZ, t);
        samples.push(makeFrame(frame, frame * dtMs, { x, y }, z, occlusion));
        frame++;
      }
    }

    // Dwell (slow): hover at the target with small jitter and higher depth.
    for (let d = 0; d < dwellFrames; d++) {
      const x = target.x + noise(frame, 2, noiseAmp * 0.4);
      const y = target.y + noise(frame, 3, noiseAmp * 0.4);
      samples.push(makeFrame(frame, frame * dtMs, { x, y }, dwellZ, occlusion));
      frame++;
    }

    prev = target;
  }

  return samples;
}

function observedNumericTargets(digits: string, config: ViewpointConfig): Point2D[] {
  return digits
    .split('')
    .map((d) => applyViewpointTransform(getNumericKeyCenter(d), config));
}

function observedPatternTargets(vertices: number[], config: ViewpointConfig): Point2D[] {
  return vertices.map((n) => applyViewpointTransform(getPatternNodeCenter(n), config));
}

// ---------------------------------------------------------------------------
// Case definitions
// ---------------------------------------------------------------------------

const CLEAN_CONFIG: ViewpointConfig = {
  mirrorHorizontal: false,
  tiltAngleDeg: 0,
  occlusionWeight: 0.2,
  minTouchConfidence: 0.3,
  topK: 10,
};

const TILTED_MIRRORED_CONFIG: ViewpointConfig = {
  mirrorHorizontal: true,
  tiltAngleDeg: 12,
  occlusionWeight: 0.6,
  minTouchConfidence: 0.25,
  topK: 10,
};

function buildCase1(): SyntheticCase {
  const groundTruth = '1593';
  return {
    id: 'case1-pin4',
    label: 'Case 1 — 4-digit PIN',
    description: 'Clean frontal view, 4-digit PIN "1593". Baseline accuracy case.',
    mode: 'PIN_4',
    config: CLEAN_CONFIG,
    groundTruth,
    samples: buildTrajectory(observedNumericTargets(groundTruth, CLEAN_CONFIG)),
  };
}

function buildCase2(): SyntheticCase {
  const groundTruth = '135790';
  return {
    id: 'case2-pin6',
    label: 'Case 2 — 6-digit PIN',
    description: 'Clean frontal view, 6-digit PIN "135790" spanning the whole keypad.',
    mode: 'PIN_6',
    config: CLEAN_CONFIG,
    groundTruth,
    samples: buildTrajectory(observedNumericTargets(groundTruth, CLEAN_CONFIG)),
  };
}

function buildCase3(): SyntheticCase {
  // Corners visited: 1 -> 3 -> 9 -> 7. Intermediates 2, 6, 8 are inferred.
  const vertices = [1, 3, 9, 7];
  return {
    id: 'case3-pattern',
    label: 'Case 3 — 3x3 pattern',
    description:
      'Clean view, pattern visiting corners 1-3-9-7; expected full path 1-2-3-6-9-8-7.',
    mode: 'PATTERN_3X3',
    config: CLEAN_CONFIG,
    groundTruth: '1-2-3-6-9-8-7',
    samples: buildTrajectory(observedPatternTargets(vertices, CLEAN_CONFIG), {
      // Pattern = continuous contact: finger stays pressed, slowing at corners.
      dwellFrames: 4,
      approachFrames: 7,
      dwellZ: 0.8,
      travelZ: 0.78,
    }),
  };
}

function buildCase4(): SyntheticCase {
  const groundTruth = '2580';
  return {
    id: 'case4-noisy',
    label: 'Case 4 — noisy / occluded PIN',
    description:
      'Partially occluded, mirrored and tilted view with tracking noise; 4-digit PIN "2580".',
    mode: 'PIN_4',
    config: TILTED_MIRRORED_CONFIG,
    groundTruth,
    samples: buildTrajectory(observedNumericTargets(groundTruth, TILTED_MIRRORED_CONFIG), {
      occlusionScore: 0.55,
      noiseAmp: 0.012,
      dwellFrames: 6,
      approachFrames: 6,
    }),
  };
}

/** All reproducible synthetic cases. */
export const SYNTHETIC_CASES: SyntheticCase[] = [
  buildCase1(),
  buildCase2(),
  buildCase3(),
  buildCase4(),
];

/** Look up a synthetic case by id. */
export function getSyntheticCase(id: string): SyntheticCase | undefined {
  return SYNTHETIC_CASES.find((c) => c.id === id);
}
