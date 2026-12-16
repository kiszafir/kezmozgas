/**
 * Orchestration: runs the full analysis pipeline end to end.
 *
 *   HandFrameSample[]  ->  kinematics  ->  touch detection  ->  zone mapping
 *                      ->  sequence ranking (PIN) / pattern analysis (3x3)
 *                      ->  AnalysisReport
 */

import {
  AnalysisReport,
  HandFrameSample,
  InputMode,
  PatternCandidate,
  SequenceCandidate,
  TouchCandidateEvent,
  ViewpointConfig,
} from '../types/analysis';
import { computeKinematics } from './kinematics';
import { detectTouches } from './touchDetector';
import { mapZones } from './zoneMapper';
import { rankSequences } from './sequenceRanker';
import { analyzePattern } from './patternAnalyzer';
import { computeDiagnostics } from './diagnostics';

function expectedCountForMode(mode: InputMode): number | undefined {
  if (mode === 'PIN_4') return 4;
  if (mode === 'PIN_6') return 6;
  return undefined; // pattern length is variable (>= 4 nodes)
}

/**
 * Analyze a recording and produce a full {@link AnalysisReport}.
 *
 * @param samples Frame samples (from the synthetic generator or an external
 *                hand-tracking adapter).
 * @param config  Viewpoint / calibration configuration.
 * @param mode    The input mode to reason about.
 */
export function analyze(
  samples: HandFrameSample[],
  config: ViewpointConfig,
  mode: InputMode
): AnalysisReport {
  const warnings: string[] = [];

  const durationMs =
    samples.length > 0
      ? samples[samples.length - 1].timestampMs - samples[0].timestampMs
      : 0;

  const kinematics = computeKinematics(samples);
  const expected = expectedCountForMode(mode);
  const detection = detectTouches(kinematics, config, expected);
  warnings.push(...detection.warnings);

  // Attach a zone distribution to every detected touch.
  const touches: TouchCandidateEvent[] = detection.touches.map((t) => ({
    ...t,
    zoneWeights: mapZones(t.position, mode, config),
  }));

  let sequenceCandidates: SequenceCandidate[] = [];
  let patternCandidates: PatternCandidate[] = [];

  if (mode === 'PATTERN_3X3') {
    patternCandidates = analyzePattern(touches, config);
    if (patternCandidates.length === 0) {
      warnings.push('No valid 3x3 pattern (>= 4 distinct nodes) could be recovered.');
    }
  } else {
    sequenceCandidates = rankSequences(touches, mode, config);
    if (sequenceCandidates.length === 0) {
      warnings.push('No numeric sequence candidates could be recovered.');
    }
  }

  const diagnostics = computeDiagnostics(touches, samples);

  return {
    mode,
    durationMs,
    kinematics,
    touches,
    sequenceCandidates,
    patternCandidates,
    warnings,
    diagnostics,
  };
}
