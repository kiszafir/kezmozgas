/**
 * Touch detection stage.
 *
 * Finds candidate "press" events in the kinematics stream. A touch is modelled
 * as a short dwell where the fingertip slows to a local speed minimum, often
 * accompanied by a direction reversal, a depth (z) approach toward the screen
 * and positional stabilization.
 *
 * Near-duplicate candidates whose peaks fall within 120 ms are merged, and a
 * warning is emitted when the number of detected events differs from the
 * expected step count (4 or 6).
 */

import {
  KinematicsSample,
  Point2D,
  TouchCandidateEvent,
  TouchTrigger,
  ViewpointConfig,
} from '../types/analysis';

export interface TouchDetectionResult {
  touches: TouchCandidateEvent[];
  warnings: string[];
}

/** Merge window for duplicate candidate peaks, in milliseconds. */
export const MERGE_WINDOW_MS = 120;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[idx];
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Positional spread of a frame window (mean distance from its centroid). */
function positionalSpread(points: Point2D[]): number {
  if (points.length === 0) return 0;
  const cx = mean(points.map((p) => p.x));
  const cy = mean(points.map((p) => p.y));
  return mean(points.map((p) => Math.hypot(p.x - cx, p.y - cy)));
}

interface Segment {
  startIdx: number;
  endIdx: number;
}

function buildCandidate(
  kin: KinematicsSample[],
  seg: Segment,
  speedRef: number,
  globalMeanZ: number,
  stabRef: number,
  index: number
): TouchCandidateEvent {
  const slice = kin.slice(seg.startIdx, seg.endIdx + 1);

  // Peak = frame with the minimum speed inside the dwell.
  let peakIdx = seg.startIdx;
  let minSpeed = Infinity;
  for (let i = seg.startIdx; i <= seg.endIdx; i++) {
    if (kin[i].speed < minSpeed) {
      minSpeed = kin[i].speed;
      peakIdx = i;
    }
  }

  const positions = slice.map((k) => k.pos);
  const centroid: Point2D = {
    x: mean(positions.map((p) => p.x)),
    y: mean(positions.map((p) => p.y)),
  };

  const meanSpeed = mean(slice.map((k) => k.speed));
  const spread = positionalSpread(positions);
  const meanZ = mean(slice.map((k) => k.zDepthProxy));

  // Direction reversal: largest turn angle at or around the dwell.
  const before = kin[Math.max(0, seg.startIdx - 1)];
  const after = kin[Math.min(kin.length - 1, seg.endIdx + 1)];
  const maxTurn = Math.max(
    ...slice.map((k) => k.turnAngleDeg),
    before.turnAngleDeg,
    after.turnAngleDeg
  );

  const triggers: TouchTrigger[] = ['SPEED_MINIMUM'];
  if (spread < stabRef) triggers.push('STABILIZATION');
  if (meanZ > globalMeanZ + 0.05) triggers.push('Z_APPROACH');
  if (maxTurn > 90) triggers.push('DIRECTION_REVERSAL');

  // Confidence components (each roughly 0..1).
  const slowness = 1 - Math.min(1, speedRef > 0 ? meanSpeed / speedRef : 0);
  const stability = Math.max(0, Math.min(1, stabRef > 0 ? 1 - spread / stabRef : 0));
  const zApproach = Math.max(0, Math.min(1, (meanZ - globalMeanZ) / 0.4));
  const reversal = maxTurn > 90 ? 1 : maxTurn / 90;

  const confidence = Math.max(
    0,
    Math.min(1, 0.4 * slowness + 0.3 * stability + 0.2 * zApproach + 0.1 * reversal)
  );

  return {
    id: `touch_${index}`,
    startTimeMs: kin[seg.startIdx].timestampMs,
    endTimeMs: kin[seg.endIdx].timestampMs,
    peakTimeMs: kin[peakIdx].timestampMs,
    position: centroid,
    confidence,
    triggers,
    zoneWeights: [],
  };
}

function mergeCandidate(
  a: TouchCandidateEvent,
  b: TouchCandidateEvent
): TouchCandidateEvent {
  const wa = a.confidence;
  const wb = b.confidence;
  const wsum = wa + wb || 1;
  const keep = wa >= wb ? a : b;
  const triggers = Array.from(new Set([...a.triggers, ...b.triggers])) as TouchTrigger[];
  return {
    id: keep.id,
    startTimeMs: Math.min(a.startTimeMs, b.startTimeMs),
    endTimeMs: Math.max(a.endTimeMs, b.endTimeMs),
    peakTimeMs: keep.peakTimeMs,
    position: {
      x: (a.position.x * wa + b.position.x * wb) / wsum,
      y: (a.position.y * wa + b.position.y * wb) / wsum,
    },
    confidence: Math.max(a.confidence, b.confidence),
    triggers,
    zoneWeights: [],
  };
}

/**
 * Detect candidate touch events from a kinematics series.
 *
 * @param kin           Kinematics stream from {@link computeKinematics}.
 * @param config        Viewpoint / calibration config (confidence gate).
 * @param expectedCount Optional expected number of steps (4 or 6). When
 *                      provided and the detected count differs, a warning is
 *                      added to the result.
 */
export function detectTouches(
  kin: KinematicsSample[],
  config: ViewpointConfig,
  expectedCount?: number
): TouchDetectionResult {
  const warnings: string[] = [];

  if (kin.length < 3) {
    warnings.push('Too few kinematic samples to detect touches.');
    return { touches: [], warnings };
  }

  const speeds = kin.map((k) => k.speed);
  const sortedSpeeds = [...speeds].sort((a, b) => a - b);
  // Reference speed = upper-quartile speed of the recording.
  const speedRef = Math.max(percentile(sortedSpeeds, 0.75), 1e-9);
  const slowThreshold = speedRef * 0.5;
  const globalMeanZ = mean(kin.map((k) => k.zDepthProxy));
  // Stabilization reference derived from overall motion scale.
  const stabRef = Math.max(0.02, positionalSpread(kin.map((k) => k.pos)) * 0.25);

  // Group consecutive "slow" frames into dwell segments.
  const segments: Segment[] = [];
  let runStart = -1;
  for (let i = 0; i < kin.length; i++) {
    const isSlow = kin[i].speed <= slowThreshold;
    if (isSlow && runStart === -1) {
      runStart = i;
    } else if (!isSlow && runStart !== -1) {
      segments.push({ startIdx: runStart, endIdx: i - 1 });
      runStart = -1;
    }
  }
  if (runStart !== -1) {
    segments.push({ startIdx: runStart, endIdx: kin.length - 1 });
  }

  // A genuine dwell must span at least two frames.
  const dwellSegments = segments.filter((s) => s.endIdx - s.startIdx >= 1);

  let raw: TouchCandidateEvent[] = dwellSegments.map((seg, idx) =>
    buildCandidate(kin, seg, speedRef, globalMeanZ, stabRef, idx)
  );

  // Merge near-duplicate peaks (< MERGE_WINDOW_MS apart).
  raw.sort((a, b) => a.peakTimeMs - b.peakTimeMs);
  const merged: TouchCandidateEvent[] = [];
  for (const cand of raw) {
    const last = merged[merged.length - 1];
    if (last && cand.peakTimeMs - last.peakTimeMs < MERGE_WINDOW_MS) {
      merged[merged.length - 1] = mergeCandidate(last, cand);
    } else {
      merged.push(cand);
    }
  }

  // Confidence gate, then re-id in chronological order.
  const kept = merged
    .filter((t) => t.confidence >= config.minTouchConfidence)
    .sort((a, b) => a.peakTimeMs - b.peakTimeMs)
    .map((t, i) => ({ ...t, id: `touch_${i}` }));

  if (typeof expectedCount === 'number' && kept.length !== expectedCount) {
    warnings.push(
      `Detected ${kept.length} touch event(s) but expected ${expectedCount}.`
    );
  }

  return { touches: kept, warnings };
}
