/**
 * Diagnostics stage.
 *
 * Summarizes where an estimate is least reliable: per-touch zone uncertainty
 * (normalized entropy of the zone distribution and the top/second margin) and
 * occlusion risk (how occluded the frames spanning each touch were). Flags the
 * weakest step and adds human-readable notes for the UI / JSON export.
 */

import {
  HandFrameSample,
  ReportDiagnostics,
  TouchCandidateEvent,
  TouchDiagnostic,
} from '../types/analysis';

/** Normalized Shannon entropy (0..1) of a weight distribution. */
function normalizedEntropy(weights: number[]): number {
  const positive = weights.filter((w) => w > 0);
  if (positive.length <= 1) return 0;
  const sum = positive.reduce((a, w) => a + w, 0) || 1;
  let h = 0;
  for (const w of positive) {
    const p = w / sum;
    h -= p * Math.log(p);
  }
  return h / Math.log(positive.length);
}

/** Mean occlusion of the frames whose timestamps span a touch. */
function occlusionRiskFor(
  touch: TouchCandidateEvent,
  samples: HandFrameSample[]
): number {
  const within = samples.filter(
    (s) => s.timestampMs >= touch.startTimeMs && s.timestampMs <= touch.endTimeMs
  );
  const pool =
    within.length > 0
      ? within
      : samples.length > 0
        ? [
            samples.reduce((best, s) =>
              Math.abs(s.timestampMs - touch.peakTimeMs) <
              Math.abs(best.timestampMs - touch.peakTimeMs)
                ? s
                : best
            ),
          ]
        : [];
  if (pool.length === 0) return 0;
  return pool.reduce((a, s) => a + s.occlusionScore, 0) / pool.length;
}

/**
 * Compute recording-level diagnostics from the detected touches and the raw
 * frame samples (for occlusion).
 */
export function computeDiagnostics(
  touches: TouchCandidateEvent[],
  samples: HandFrameSample[]
): ReportDiagnostics {
  const perTouch: TouchDiagnostic[] = touches.map((t, i) => {
    const weights = t.zoneWeights.map((z) => z.weight);
    const zoneEntropy = normalizedEntropy(weights);
    const topZoneMargin =
      weights.length >= 2 ? Math.max(0, weights[0] - weights[1]) : weights[0] ?? 0;
    const occlusionRisk = occlusionRiskFor(t, samples);
    const uncertainty = Math.max(
      0,
      Math.min(1, 0.5 * zoneEntropy + 0.3 * (1 - topZoneMargin) + 0.2 * occlusionRisk)
    );
    return {
      step: i + 1,
      touchId: t.id,
      topKey: t.zoneWeights[0]?.key ?? '?',
      zoneEntropy,
      topZoneMargin,
      occlusionRisk,
      uncertainty,
    };
  });

  const notes: string[] = [];
  let worstStep = -1;
  if (perTouch.length > 0) {
    const worst = perTouch.reduce((a, b) => (b.uncertainty > a.uncertainty ? b : a));
    worstStep = worst.step;
    notes.push(
      `Step ${worst.step} is the least certain (top key "${worst.topKey}", ` +
        `margin ${(worst.topZoneMargin * 100).toFixed(0)}%, ` +
        `zone entropy ${(worst.zoneEntropy * 100).toFixed(0)}%).`
    );
    const highOcc = perTouch.filter((p) => p.occlusionRisk >= 0.4);
    if (highOcc.length > 0) {
      notes.push(
        `Elevated occlusion risk at step(s) ${highOcc.map((p) => p.step).join(', ')}.`
      );
    }
  }

  const mean = (xs: number[]): number =>
    xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;

  return {
    perTouch,
    worstStep,
    meanZoneEntropy: mean(perTouch.map((p) => p.zoneEntropy)),
    meanOcclusionRisk: mean(perTouch.map((p) => p.occlusionRisk)),
    notes,
  };
}
