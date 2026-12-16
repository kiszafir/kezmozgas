import { rankSequences } from '../src/pipeline/sequenceRanker';
import { analyze } from '../src/pipeline/analyzerEngine';
import {
  TouchCandidateEvent,
  ViewpointConfig,
  ZoneWeight,
} from '../src/types/analysis';
import { getSyntheticCase } from '../src/simulation/syntheticCases';

const CONFIG: ViewpointConfig = {
  mirrorHorizontal: false,
  tiltAngleDeg: 0,
  occlusionWeight: 0.2,
  minTouchConfidence: 0.3,
  topK: 10,
};

/** Build a touch whose digit distribution is dominated by `topDigit`. */
function makeTouch(
  id: string,
  startTimeMs: number,
  topDigit: string,
  secondDigit: string,
  confidence = 0.9
): TouchCandidateEvent {
  const zoneWeights: ZoneWeight[] = [
    { key: topDigit, weight: 0.7, distance: 0.01 },
    { key: secondDigit, weight: 0.2, distance: 0.08 },
    { key: '0', weight: 0.1, distance: 0.15 },
  ];
  return {
    id,
    startTimeMs,
    endTimeMs: startTimeMs + 40,
    peakTimeMs: startTimeMs + 20,
    position: { x: 0.5, y: 0.5 },
    confidence,
    triggers: ['SPEED_MINIMUM'],
    zoneWeights,
  };
}

describe('rankSequences', () => {
  it('ranks the ground-truth PIN first and returns normalized probabilities', () => {
    const touches = [
      makeTouch('t0', 0, '1', '2'),
      makeTouch('t1', 100, '5', '6'),
      makeTouch('t2', 200, '9', '8'),
      makeTouch('t3', 300, '3', '2'),
    ];
    const candidates = rankSequences(touches, 'PIN_4', CONFIG);

    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].sequence).toBe('1593');
    expect(candidates[0].sequence).toHaveLength(4);

    const sum = candidates.reduce((a, c) => a + c.probability, 0);
    expect(sum).toBeCloseTo(1, 5);

    // Probabilities are sorted descending.
    for (let i = 1; i < candidates.length; i++) {
      expect(candidates[i - 1].probability).toBeGreaterThanOrEqual(
        candidates[i].probability
      );
    }

    const b = candidates[0].breakdown;
    for (const v of [b.zoneScore, b.timingScore, b.motionConsistencyScore]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('selects the most-confident expected touches when too many are detected', () => {
    const touches = [
      makeTouch('t0', 0, '1', '2', 0.9),
      makeTouch('t1', 100, '5', '6', 0.9),
      makeTouch('spurious', 200, '0', '7', 0.2), // low-confidence noise
      makeTouch('t2', 300, '9', '8', 0.9),
      makeTouch('t3', 400, '3', '2', 0.9),
    ];
    const candidates = rankSequences(touches, 'PIN_4', CONFIG);
    expect(candidates[0].sequence).toBe('1593');
    expect(candidates[0].sequence).toHaveLength(4);
  });

  it('produces 6-digit candidates in PIN_6 mode', () => {
    const touches = [
      makeTouch('t0', 0, '1', '2'),
      makeTouch('t1', 100, '2', '3'),
      makeTouch('t2', 200, '3', '6'),
      makeTouch('t3', 300, '4', '5'),
      makeTouch('t4', 400, '5', '6'),
      makeTouch('t5', 500, '6', '9'),
    ];
    const candidates = rankSequences(touches, 'PIN_6', CONFIG);
    expect(candidates[0].sequence).toBe('123456');
    expect(candidates[0].sequence).toHaveLength(6);
  });

  it('returns an empty list for a non-PIN mode', () => {
    const touches = [makeTouch('t0', 0, '1', '2')];
    expect(rankSequences(touches, 'PATTERN_3X3', CONFIG)).toEqual([]);
  });

  it('recovers the ground-truth PIN end-to-end from a synthetic recording', () => {
    const c = getSyntheticCase('case1-pin4')!;
    const report = analyze(c.samples, c.config, c.mode);
    expect(report.sequenceCandidates[0].sequence).toBe(c.groundTruth);
  });
});
