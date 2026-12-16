/**
 * Sequence ranking stage (numeric PIN modes).
 *
 * Given the per-touch zone distributions, produces a normalized Top-K list of
 * candidate PIN sequences using a bounded beam search, together with a score
 * breakdown (zone / timing / motion / calibration) and a short explanation.
 *
 * Handles the degenerate cases where fewer or more touches were detected than
 * the expected step count.
 */

import {
  InputMode,
  SequenceCandidate,
  TouchCandidateEvent,
  ViewpointConfig,
} from '../types/analysis';
import { DIGIT_KEYS } from '../constants/keypadGrid';

const EPS = 1e-9;

interface DigitOption {
  digit: string;
  weight: number;
}

interface BeamEntry {
  digits: string;
  logp: number;
  zoneLogSum: number;
  count: number;
}

function expectedLength(mode: InputMode): number {
  if (mode === 'PIN_4') return 4;
  if (mode === 'PIN_6') return 6;
  return 0;
}

/** Extract a normalized digit-only distribution from a touch's zone weights. */
function digitDistribution(touch: TouchCandidateEvent): DigitOption[] {
  const digitSet = new Set(DIGIT_KEYS);
  const digits = touch.zoneWeights.filter((z) => digitSet.has(z.key));
  const total = digits.reduce((acc, z) => acc + z.weight, 0);
  if (total <= 0) return [];
  return digits
    .map((z) => ({ digit: z.key, weight: z.weight / total }))
    .sort((a, b) => b.weight - a.weight || a.digit.localeCompare(b.digit));
}

/** Coefficient of variation of inter-touch intervals -> 0..1 regularity score. */
function timingRegularity(touches: TouchCandidateEvent[]): number {
  if (touches.length < 3) return 1;
  const intervals: number[] = [];
  for (let i = 1; i < touches.length; i++) {
    intervals.push(touches[i].startTimeMs - touches[i - 1].startTimeMs);
  }
  const m = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  if (m <= 0) return 0.5;
  const variance =
    intervals.reduce((a, b) => a + (b - m) * (b - m), 0) / intervals.length;
  const cv = Math.sqrt(variance) / m;
  return Math.max(0, Math.min(1, 1 - cv));
}

function selectWorkingTouches(
  touches: TouchCandidateEvent[],
  expected: number
): TouchCandidateEvent[] {
  if (expected > 0 && touches.length > expected) {
    // Keep the most confident `expected` touches, in chronological order.
    return [...touches]
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, expected)
      .sort((a, b) => a.startTimeMs - b.startTimeMs);
  }
  return [...touches].sort((a, b) => a.startTimeMs - b.startTimeMs);
}

/**
 * Rank candidate numeric sequences for a PIN recording.
 * Returns an empty list for non-PIN modes.
 */
export function rankSequences(
  touches: TouchCandidateEvent[],
  mode: InputMode,
  config: ViewpointConfig
): SequenceCandidate[] {
  const expected = expectedLength(mode);
  if (expected === 0) return [];

  const working = selectWorkingTouches(touches, expected);
  if (working.length === 0) return [];

  const perTouch = working.map(digitDistribution);
  if (perTouch.some((d) => d.length === 0)) {
    // A touch with no usable digit zones makes the sequence unrecoverable.
    return [];
  }

  const beamWidth = Math.max(config.topK * 2, 20);
  const optionsPerTouch = 4;

  let beam: BeamEntry[] = [{ digits: '', logp: 0, zoneLogSum: 0, count: 0 }];
  for (const dist of perTouch) {
    const options = dist.slice(0, optionsPerTouch);
    const next: BeamEntry[] = [];
    for (const entry of beam) {
      for (const opt of options) {
        const w = Math.max(opt.weight, EPS);
        next.push({
          digits: entry.digits + opt.digit,
          logp: entry.logp + Math.log(w),
          zoneLogSum: entry.zoneLogSum + Math.log(w),
          count: entry.count + 1,
        });
      }
    }
    next.sort((a, b) => b.logp - a.logp || a.digits.localeCompare(b.digits));
    beam = next.slice(0, beamWidth);
  }

  // Shared (sequence-independent) score components.
  const timingScore = timingRegularity(working);
  const motionConsistencyScore =
    working.reduce((a, t) => a + t.confidence, 0) / working.length;
  const calibrationAdjustment = Number(
    (((1 - config.occlusionWeight) - 0.5) * 0.1).toFixed(4)
  );

  const scored = beam.map((entry) => {
    const zoneScore = Math.exp(entry.zoneLogSum / Math.max(1, entry.count));
    const rawScore =
      zoneScore *
      (0.5 + 0.5 * timingScore) *
      (0.5 + 0.5 * motionConsistencyScore) *
      (1 + calibrationAdjustment);
    const explanation =
      `Digits "${entry.digits}": zone ${zoneScore.toFixed(2)}, ` +
      `timing ${timingScore.toFixed(2)}, motion ${motionConsistencyScore.toFixed(2)}` +
      (working.length !== expected
        ? ` (based on ${working.length}/${expected} detected touches)`
        : '');
    return {
      sequence: entry.digits,
      rawScore,
      breakdown: {
        zoneScore,
        timingScore,
        motionConsistencyScore,
        calibrationAdjustment,
      },
      explanation,
    };
  });

  scored.sort((a, b) => b.rawScore - a.rawScore || a.sequence.localeCompare(b.sequence));
  const topK = scored.slice(0, config.topK);
  const sumRaw = topK.reduce((acc, c) => acc + c.rawScore, 0) || 1;

  return topK.map((c) => ({
    sequence: c.sequence,
    probability: c.rawScore / sumRaw,
    rawScore: c.rawScore,
    breakdown: c.breakdown,
    explanation: c.explanation,
  }));
}
